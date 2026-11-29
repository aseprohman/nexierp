/**
 * JenisOperasiRepository — SATU-SATUNYA pengguna schema Drizzle fitur JENIS
 * OPERASI (patch 04 — master alur operasi gudang RCV/DLV/TRF/ADJ/SCR: prefix
 * penomoran + jumlah langkah + lokasi default; tabel `inv_jenis_operasi` +
 * read `inv_lokasi_stok` (alias lokasi default & resolver kode) +
 * `inv_gerakan_header` untuk guard hapus INV-002; mirror
 * `core/database/schema/inv`) + mapping BARIS → VIEW (kontrak VIEW =
 * `@nexierp/schemas` — JenisOperasiView).
 *
 * Query dipindah VERBATIM dari `master/jenis-operasi.service.ts` (gelombang 2
 * refactor modul inv; alias `jo_sumber`/`jo_tujuan` + mapper toView ikut ke
 * sini). Semua method menerima executor `Db | Tx` — pemanggil (service)
 * meneruskan `tx` transaksi bisnis yang sama atau `this.db` untuk baca
 * non-transaksi. Nilai INSERT/UPDATE dibangun service — query & row→View di
 * sini. Keputusan konflik (versi bentrok, hapus diblokir, kode duplikat)
 * tetap di service — repo mengembalikan baris/hitungan mentah. Eksekusi
 * multi-langkah hidup di kolom `langkah/total_langkah` inv_gerakan_stok
 * (D-25) — master ini hanya definisi & label tahap.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import {
  buildPage,
  DomainError,
  drizzlePageBounds,
  PageRequest,
  type Page,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import {
  invGerakanHeader,
  invJenisOperasi,
  invLokasiStok,
} from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import { KODE_ERROR_INV, type JenisOperasiView } from "@nexierp/schemas";

import { isoRequired } from "@/modules/inv/shared/inv.views";

/** Baris mentah inv_jenis_operasi (dipakai service via type import). */
export type JenisOperasiRow = typeof invJenisOperasi.$inferSelect;
/** Nilai insert inv_jenis_operasi (dibangun service). */
export type JenisOperasiBaru = typeof invJenisOperasi.$inferInsert;
/** Nilai update inv_jenis_operasi (dibangun service — set parsial). */
export type JenisOperasiUbahSet = Partial<typeof invJenisOperasi.$inferInsert>;

/** Baris jenis operasi + kode lokasi default ter-join (hasil muatDetail). */
export type JenisOperasiDenganKode = {
  j: JenisOperasiRow;
  kodeSumber: string | null;
  kodeTujuan: string | null;
};

const sumberRef = alias(invLokasiStok, "jo_sumber");
const tujuanRef = alias(invLokasiStok, "jo_tujuan");

/** Select gabungan jenis operasi + kode lokasi default (identik di sumber). */
const pilihJenisOperasiColumns = {
  j: invJenisOperasi,
  kodeSumber: sumberRef.kode,
  kodeTujuan: tujuanRef.kode,
};

/** Mapper baris → JenisOperasiView (kunci cermin views.ts). */
export function toJenisOperasiView(
  row: JenisOperasiRow,
  kodeSumber: string | null,
  kodeTujuan: string | null,
): JenisOperasiView {
  const namaLangkah = [row.namaLangkah1, row.namaLangkah2, row.namaLangkah3]
    .filter((n): n is string => n != null)
    .slice(0, row.jumlahLangkah);
  return {
    id: row.id,
    kode: row.kode,
    nama: row.nama,
    jenisGerakan: row.jenisGerakan,
    prefix: row.prefix,
    jumlahLangkah: row.jumlahLangkah,
    namaLangkah,
    idLokasiSumberDefault: row.idLokasiSumberDefault,
    kodeLokasiSumberDefault: kodeSumber,
    idLokasiTujuanDefault: row.idLokasiTujuanDefault,
    kodeLokasiTujuanDefault: kodeTujuan,
    status: row.status,
    version: row.version,
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  };
}

@Injectable()
export class JenisOperasiRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* -------------------------------------------------------------- */
  /* Baca                                                            */
  /* -------------------------------------------------------------- */

  /** Daftar jenis operasi — filter jenisGerakan/status + search kode/nama. */
  async list(exec: Db | Tx, query: unknown): Promise<Page<JenisOperasiView>> {
    const req = PageRequest.fromQuery(query);
    const jenis = req.filters["jenisGerakan"] || req.filters["jenis"] || undefined;
    const status = req.filters["status"] || undefined;
    const search = req.filters["search"] || undefined;

    const where = and(
      isNull(invJenisOperasi.deletedAt),
      jenis
        ? eq(
            invJenisOperasi.jenisGerakan,
            jenis as (typeof invJenisOperasi.jenisGerakan.enumValues)[number],
          )
        : undefined,
      status
        ? eq(
            invJenisOperasi.status,
            status as (typeof invJenisOperasi.status.enumValues)[number],
          )
        : undefined,
      search
        ? sql`(${invJenisOperasi.kode} ILIKE ${`%${search}%`} OR ${invJenisOperasi.nama} ILIKE ${`%${search}%`})`
        : undefined,
    );

    const bounds = drizzlePageBounds(req, {
      kode: invJenisOperasi.kode,
      nama: invJenisOperasi.nama,
      created_at: invJenisOperasi.createdAt,
      createdAt: invJenisOperasi.createdAt,
      updatedAt: invJenisOperasi.updatedAt,
    });

    const rows = await exec
      .select(pilihJenisOperasiColumns)
      .from(invJenisOperasi)
      .leftJoin(sumberRef, eq(sumberRef.id, invJenisOperasi.idLokasiSumberDefault))
      .leftJoin(tujuanRef, eq(tujuanRef.id, invJenisOperasi.idLokasiTujuanDefault))
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(invJenisOperasi.kode)]))
      .limit(bounds.limit)
      .offset(bounds.offset);

    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invJenisOperasi)
      .where(where);

    const data = rows.map((r) => toJenisOperasiView(r.j, r.kodeSumber, r.kodeTujuan));
    return buildPage<JenisOperasiView>(data, totals?.total ?? 0, req);
  }

  /** Detail jenis operasi + kode lokasi default — null bila absen. */
  async muatDetail(exec: Db | Tx, id: number): Promise<JenisOperasiDenganKode | null> {
    const [row] = await exec
      .select(pilihJenisOperasiColumns)
      .from(invJenisOperasi)
      .leftJoin(sumberRef, eq(sumberRef.id, invJenisOperasi.idLokasiSumberDefault))
      .leftJoin(tujuanRef, eq(tujuanRef.id, invJenisOperasi.idLokasiTujuanDefault))
      .where(and(eq(invJenisOperasi.id, id), isNull(invJenisOperasi.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  /* -------------------------------------------------------------- */
  /* Guard baris & hitungan (keputusan konflik tetap di service)      */
  /* -------------------------------------------------------------- */

  /** Jenis operasi hidup by id — 404 INV-018 bila tidak ada. */
  async assertAda(exec: Db | Tx, id: number): Promise<JenisOperasiRow> {
    const [row] = await exec
      .select()
      .from(invJenisOperasi)
      .where(and(eq(invJenisOperasi.id, id), isNull(invJenisOperasi.deletedAt)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(
        `Jenis operasi id ${id} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  /** Kode sudah dipakai jenis operasi hidup lain? — null bila bebas. */
  async cariDupeKode(
    exec: Db | Tx,
    kode: string,
    kecualiId?: number,
  ): Promise<{ id: number } | null> {
    const [dupe] = await exec
      .select({ id: invJenisOperasi.id })
      .from(invJenisOperasi)
      .where(
        and(
          eq(invJenisOperasi.kode, kode),
          isNull(invJenisOperasi.deletedAt),
          kecualiId ? sql`${invJenisOperasi.id} <> ${kecualiId}` : undefined,
        ),
      )
      .limit(1);
    return dupe ?? null;
  }

  /** Jumlah gerakan hidup pemakai kode jenis operasi ini (guard hapus INV-002). */
  async hitungGerakanPakai(exec: Db | Tx, kode: string): Promise<number> {
    const [dipakai] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(invGerakanHeader)
      .where(
        and(
          eq(invGerakanHeader.kodeJenisOperasi, kode),
          isNull(invGerakanHeader.deletedAt),
        ),
      );
    return dipakai?.n ?? 0;
  }

  /**
   * Kode lokasi default satu baris jenis operasi (resolver batch inArray —
   * post-mutasi read; tanpa baris default → kedua kode null).
   */
  async kodeLokasiDefault(
    exec: Db | Tx,
    row: JenisOperasiRow,
  ): Promise<{ kodeSumber: string | null; kodeTujuan: string | null }> {
    const ids = [row.idLokasiSumberDefault, row.idLokasiTujuanDefault].filter(
      (x): x is number => x != null,
    );
    if (ids.length === 0) return { kodeSumber: null, kodeTujuan: null };
    const rows = await exec
      .select({ id: invLokasiStok.id, kode: invLokasiStok.kode })
      .from(invLokasiStok)
      .where(inArray(invLokasiStok.id, ids));
    return {
      kodeSumber:
        row.idLokasiSumberDefault != null
          ? (rows.find((r) => r.id === row.idLokasiSumberDefault)?.kode ?? null)
          : null,
      kodeTujuan:
        row.idLokasiTujuanDefault != null
          ? (rows.find((r) => r.id === row.idLokasiTujuanDefault)?.kode ?? null)
          : null,
    };
  }

  /* -------------------------------------------------------------- */
  /* Tulis                                                           */
  /* -------------------------------------------------------------- */

  /** Insert jenis operasi baru → baris lengkap. */
  async insert(exec: Db | Tx, nilai: JenisOperasiBaru): Promise<JenisOperasiRow> {
    const [row] = await exec.insert(invJenisOperasi).values(nilai).returning();
    return row;
  }

  /**
   * Update jenis operasi hidup — predicate version di WHERE (optimistic
   * locking atomik STD-07; konkuren yang kalah balapan → null → 409 INV-017
   * di service). Set dibangun pemanggil.
   */
  async update(
    exec: Db | Tx,
    id: number,
    versiHarap: number,
    set: JenisOperasiUbahSet,
  ): Promise<JenisOperasiRow | null> {
    const [updated] = await exec
      .update(invJenisOperasi)
      .set(set)
      .where(
        and(
          eq(invJenisOperasi.id, id),
          isNull(invJenisOperasi.deletedAt),
          eq(invJenisOperasi.version, versiHarap),
        ),
      )
      .returning();
    return updated ?? null;
  }

  /** Hapus lunak — set (deletedAt/updatedAt) dibangun pemanggil. */
  async hapusLunak(exec: Db | Tx, id: number, set: JenisOperasiUbahSet): Promise<void> {
    await exec
      .update(invJenisOperasi)
      .set(set)
      .where(and(eq(invJenisOperasi.id, id), isNull(invJenisOperasi.deletedAt)));
  }
}
