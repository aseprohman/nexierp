/**
 * ProdukRepository — SATU-SATUNYA pengguna schema Drizzle fitur PRODUK
 * (kartu induk barang/bahan/jasa + varian D-17) modul INV: `inv_produk`
 * (list paginated + agregat saldo readmodel, lookup ringkas picker M36,
 * guard SKU/barcode, insert/update optimistic locking STD-07, soft delete),
 * junction `inv_produk_atribut` (pasangan varian ↔ nilai atribut — D-20),
 * `inv_produk_varian_konfig` + `inv_atribut` + `inv_nilai_atribut`
 * (validasi entry varian D-38/D-39), readmodel `inv_saldo_stok` (agregat
 * saldoOnHand — READ ONLY), guard hapus `inv_gerakan_stok` + `inv_lot_serial`
 * (INV-002), referensi `inv_kategori_produk` / `inv_unit_ukur` via alias
 * join (kode unit & nama kategori di view/lookup). Mapper BARIS → VIEW
 * (`produkToView`) ikut repo — kontrak VIEW = `@nexierp/schemas` inv/views.ts.
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama atau `this.db` untuk baca non-transaksi
 * (muatAtribut/muatReferensi memakai `this.db` di sumber — pertahankan saat
 * memanggil). Nilai INSERT/UPDATE (kolom bisnis — entityId, version +1,
 * pewarisan harga induk varian) dibangun service; repo terima `$inferInsert`/
 * set parsial. Query verbatim dari master/produk.service.ts — tanpa
 * perubahan semantik.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import {
  DomainError,
  buildPage,
  drizzlePageBounds,
  PageRequest,
  type Page,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import {
  invAtribut,
  invGerakanStok,
  invKategoriProduk as invKategoriRef,
  invLotSerial,
  invNilaiAtribut,
  invProduk,
  invProdukAtribut,
  invProdukVarianKonfig,
  invSaldoStok,
  invUnitUkur as invUnitRef,
} from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import {
  KODE_ERROR_INV,
  type ProdukLookupView,
  type ProdukView,
} from "@nexierp/schemas";

import { angka, isoRequired } from "@/modules/inv/shared/inv.views";

/* ------------------------------------------------------------------ */
/* Tipe baris & input (dipakai service via type import)                */
/* ------------------------------------------------------------------ */

/** Baris mentah inv_produk (dipakai service — guard versi/pewarisan induk). */
export type ProdukRow = typeof invProduk.$inferSelect;
/** Nilai insert inv_produk (dibangun service — entityId/kunci/harga warisan). */
export type ProdukBaru = typeof invProduk.$inferInsert;
/** Nilai update inv_produk (set parsial dibangun service — version +1 di sana). */
export type ProdukUbahSet = Partial<typeof invProduk.$inferInsert>;
/** Nilai insert junction inv_produk_atribut (pasangan varian ↔ nilai — D-20). */
export type ProdukAtributBaru = typeof invProdukAtribut.$inferInsert;

/** Pasangan nilai atribut per produk (varian) — elemen map muatAtribut. */
export interface PasanganAtributProduk {
  kodeAtribut: string;
  namaAtribut: string;
  nilai: string;
}

/** Peta referensi kategori/unit/induk (jarang berubah — muat penuh per call). */
export interface ReferensiProduk {
  kategori: Map<number, string>;
  unit: Map<number, string>;
  induk: Map<number, string>;
}

/** Alias join referensi (kode unit & nama kategori di view/lookup). */
const unitRef = alias(invUnitRef, "unit_ref");
const kategoriRef = alias(invKategoriRef, "kategori_ref");

/* ------------------------------------------------------------------ */
/* Mapper baris → view                                                 */
/* ------------------------------------------------------------------ */

/** Mapper baris inv_produk → ProdukView (kunci cermin views.ts). */
export function produkToView(
  row: ProdukRow,
  saldoOnHand: number,
  atribut: PasanganAtributProduk[],
  kategori: Map<number, string>,
  unit: Map<number, string>,
  induk: Map<number, string>,
): ProdukView {
  return {
    id: row.id,
    kodeProduk: row.kodeProduk,
    nama: row.nama,
    tipe: row.tipe,
    idInvKategoriProduk: row.idInvKategoriProduk,
    namaKategori: kategori.get(row.idInvKategoriProduk) ?? "",
    idInvUnitUkur: row.idInvUnitUkur,
    kodeUnit: unit.get(row.idInvUnitUkur) ?? "",
    idInvProdukInduk: row.idInvProdukInduk,
    kodeInduk: row.idInvProdukInduk ? (induk.get(row.idInvProdukInduk) ?? null) : null,
    kunciKombinasi: row.kunciKombinasi,
    atribut,
    jejakStok: row.jejakStok,
    barcode: row.barcode,
    hargaJual: angka(row.hargaJual),
    hargaBiaya: angka(row.hargaBiaya),
    stokMinimum: row.stokMinimum,
    stokMaksimum: row.stokMaksimum,
    reorderAktif: row.reorderAktif,
    adalahIndukVarian: row.adalahIndukVarian,
    beratGram: row.beratGram,
    volumeCm3: row.volumeCm3,
    keterangan: row.keterangan,
    status: row.status,
    saldoOnHand,
    version: row.version,
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  };
}

@Injectable()
export class ProdukRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Baca — list / detail / lookup picker                              */
  /* ================================================================ */

  /** Daftar produk — paginated + filter status/tipe/kategori + search; saldo agregat. */
  async list(exec: Db | Tx, query: unknown): Promise<Page<ProdukView>> {
    const req = PageRequest.fromQuery(query);
    const status = req.filters["status"] || undefined;
    const tipe = req.filters["tipe"] || undefined;
    const search = req.filters["search"] || undefined;
    const idKategori = req.filters["idKategori"]
      ? Number(req.filters["idKategori"])
      : undefined;

    const saldo = sql<number>`COALESCE((
      SELECT SUM(s.qty_on_hand)::int FROM inv_saldo_stok s
      WHERE s.id_inv_produk = ${invProduk.id} AND s.deleted_at IS NULL
    ), 0)`;

    const where = and(
      isNull(invProduk.deletedAt),
      status
        ? eq(invProduk.status, status as (typeof invProduk.status.enumValues)[number])
        : undefined,
      tipe ? eq(invProduk.tipe, tipe as (typeof invProduk.tipe.enumValues)[number]) : undefined,
      idKategori ? eq(invProduk.idInvKategoriProduk, idKategori) : undefined,
      search
        ? or(
            ilike(invProduk.kodeProduk, `%${search}%`),
            ilike(invProduk.nama, `%${search}%`),
          )
        : undefined,
    );

    const bounds = drizzlePageBounds(req, {
      kode_produk: invProduk.kodeProduk,
      kodeProduk: invProduk.kodeProduk, // alias camelCase FE (header sortable SKU)
      nama: invProduk.nama,
      created_at: invProduk.createdAt,
      createdAt: invProduk.createdAt,
      updatedAt: invProduk.updatedAt,
    });

    const rows = await exec
      .select({ produk: invProduk, saldoOnHand: saldo })
      .from(invProduk)
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(invProduk.kodeProduk)]))
      .limit(bounds.limit)
      .offset(bounds.offset);

    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invProduk)
      .where(where);

    const produkIds = rows.map((r) => r.produk.id);
    const atributMap = await this.muatAtribut(exec, produkIds);
    const { kategori, unit, induk } = await this.muatReferensi(exec);

    const data = rows.map((r) =>
      produkToView(r.produk, r.saldoOnHand, atributMap.get(r.produk.id) ?? [], kategori, unit, induk),
    );
    return buildPage<ProdukView>(data, totals?.total ?? 0, req);
  }

  /** Detail produk — 404 INV-018 bila tidak ada / terhapus. */
  async get(exec: Db | Tx, id: number): Promise<ProdukView> {
    const [row] = await exec
      .select()
      .from(invProduk)
      .where(and(eq(invProduk.id, id), isNull(invProduk.deletedAt)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(
        `Produk id ${id} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    const [saldoRow] = await exec
      .select({
        n: sql<number>`COALESCE(SUM(${invSaldoStok.qtyOnHand}), 0)::int`,
      })
      .from(invSaldoStok)
      .where(and(eq(invSaldoStok.idInvProduk, id), isNull(invSaldoStok.deletedAt)));
    const atributMap = await this.muatAtribut(exec, [id]);
    const { kategori, unit, induk } = await this.muatReferensi(exec);
    return produkToView(
      row,
      saldoRow?.n ?? 0,
      atributMap.get(id) ?? [],
      kategori,
      unit,
      induk,
    );
  }

  /**
   * Lookup ringkas utk picker dokumen (M36) — cari kode/nama/barcode,
   * default 20 baris (maks 200 — FE Combobox filter lokal), hanya produk
   * AKTIF; param `idInvKategoriProduk` (additive — layar kasir POS) opsional.
   */
  async lookup(
    exec: Db | Tx,
    search?: string,
    barcode?: string,
    limit?: number,
    idInvKategoriProduk?: number,
  ): Promise<ProdukLookupView[]> {
    const batas = Math.min(Math.max(limit ?? 20, 1), 200);
    const where = and(
      isNull(invProduk.deletedAt),
      eq(invProduk.status, "AKTIF"),
      barcode
        ? eq(invProduk.barcode, barcode) // scan barcode eksak (M15/M36)
        : search
          ? or(
              ilike(invProduk.kodeProduk, `%${search}%`),
              ilike(invProduk.nama, `%${search}%`),
              ilike(invProduk.barcode, `%${search}%`),
            )
          : undefined,
      idInvKategoriProduk ? eq(invProduk.idInvKategoriProduk, idInvKategoriProduk) : undefined,
    );
    const saldo = sql<number>`COALESCE((
      SELECT SUM(s.qty_on_hand)::int FROM inv_saldo_stok s
      WHERE s.id_inv_produk = ${invProduk.id} AND s.deleted_at IS NULL
    ), 0)`;
    const rows = await exec
      .select({
        id: invProduk.id,
        kodeProduk: invProduk.kodeProduk,
        nama: invProduk.nama,
        tipe: invProduk.tipe,
        idInvUnitUkur: invProduk.idInvUnitUkur,
        kodeUnit: unitRef.kode,
        hargaJual: invProduk.hargaJual,
        idInvProdukInduk: invProduk.idInvProdukInduk,
        saldoOnHand: saldo,
      })
      .from(invProduk)
      .innerJoin(unitRef, eq(unitRef.id, invProduk.idInvUnitUkur))
      .where(where)
      .orderBy(asc(invProduk.kodeProduk))
      .limit(batas);
    return rows.map((r) => ({
      id: r.id,
      kodeProduk: r.kodeProduk,
      nama: r.nama,
      tipe: r.tipe,
      idInvProdukInduk: r.idInvProdukInduk,
      idInvUnitUkur: r.idInvUnitUkur,
      kodeUnit: r.kodeUnit,
      hargaJual: angka(r.hargaJual),
      saldoOnHand: r.saldoOnHand,
    }));
  }

  /* ================================================================ */
  /* Guard baris (fail berkode — dipakai service sebelum mutasi)      */
  /* ================================================================ */

  /** Produk hidup wajib ada — fail 404 INV-018 (update/remove). */
  async assertHidup(exec: Db | Tx, id: number): Promise<ProdukRow> {
    const [row] = await exec
      .select()
      .from(invProduk)
      .where(and(eq(invProduk.id, id), isNull(invProduk.deletedAt)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(
        `Produk id ${id} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  /** Produk hidup by id — null bila absen (guard induk varian pada update). */
  async findHidupById(exec: Db | Tx, id: number): Promise<ProdukRow | null> {
    const [row] = await exec
      .select()
      .from(invProduk)
      .where(and(eq(invProduk.id, id), isNull(invProduk.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  /** Induk varian hidup by id (penanda induk aktif, bukan varian) — null bila absen. */
  async cariIndukVarian(exec: Db | Tx, idInvProdukInduk: number): Promise<ProdukRow | null> {
    const [induk] = await exec
      .select()
      .from(invProduk)
      .where(
        and(
          eq(invProduk.id, idInvProdukInduk),
          isNull(invProduk.deletedAt),
          eq(invProduk.adalahIndukVarian, true),
          isNull(invProduk.idInvProdukInduk),
        ),
      )
      .limit(1);
    return induk ?? null;
  }

  /** SKU unik global (numbering — tak pernah dipakai ulang, K-10). */
  async assertSkuBebas(exec: Db | Tx, sku: string): Promise<void> {
    const [dupe] = await exec
      .select({ id: invProduk.id })
      .from(invProduk)
      .where(eq(invProduk.kodeProduk, sku))
      .limit(1);
    if (dupe) {
      throw DomainError.conflict(`SKU '${sku}' sudah dipakai produk lain.`);
    }
  }

  /** Barcode unik di antara baris hidup (partial unique). */
  async assertBarcodeBebas(exec: Db | Tx, barcode: string, kecualiId?: number): Promise<void> {
    const [dupe] = await exec
      .select({ id: invProduk.id })
      .from(invProduk)
      .where(
        and(
          eq(invProduk.barcode, barcode),
          isNull(invProduk.deletedAt),
          kecualiId ? sql`${invProduk.id} <> ${kecualiId}` : undefined,
        ),
      )
      .limit(1);
    if (dupe) {
      throw DomainError.conflict(`Barcode '${barcode}' sudah dipakai produk lain.`);
    }
  }

  /* ================================================================ */
  /* Validasi entry varian (D-38/D-39) — konfigurasi induk & nilai    */
  /* ================================================================ */

  /** Konfigurasi atribut induk (wajib + kode utk kunci kanonik D-19). */
  async listKonfigurasiInduk(
    exec: Db | Tx,
    idInduk: number,
  ): Promise<{ idInvAtribut: number; kodeAtribut: string; wajib: boolean }[]> {
    return exec
      .select({
        idInvAtribut: invProdukVarianKonfig.idInvAtribut,
        kodeAtribut: invAtribut.kode,
        wajib: invProdukVarianKonfig.wajib,
      })
      .from(invProdukVarianKonfig)
      .innerJoin(invAtribut, eq(invAtribut.id, invProdukVarianKonfig.idInvAtribut))
      .where(
        and(
          eq(invProdukVarianKonfig.idInvProduk, idInduk),
          isNull(invProdukVarianKonfig.deletedAt),
        ),
      );
  }

  /** Nilai atribut hidup by ids (validasi pasangan atribut/nilai varian). */
  async listNilaiAtributHidup(
    exec: Db | Tx,
    ids: number[],
  ): Promise<{ id: number; idInvAtribut: number; nilai: string }[]> {
    if (ids.length === 0) return [];
    return exec
      .select({
        id: invNilaiAtribut.id,
        idInvAtribut: invNilaiAtribut.idInvAtribut,
        nilai: invNilaiAtribut.nilai,
      })
      .from(invNilaiAtribut)
      .where(and(inArray(invNilaiAtribut.id, ids), isNull(invNilaiAtribut.deletedAt)));
  }

  /** Varian hidup dengan kunci kombinasi sama per induk — null bila bebas (INV-016). */
  async cariVarianKombinasi(
    exec: Db | Tx,
    idInduk: number,
    kunciKombinasi: string,
  ): Promise<{ id: number } | null> {
    const [sudahAda] = await exec
      .select({ id: invProduk.id })
      .from(invProduk)
      .where(
        and(
          eq(invProduk.idInvProdukInduk, idInduk),
          eq(invProduk.kunciKombinasi, kunciKombinasi),
          isNull(invProduk.deletedAt),
        ),
      )
      .limit(1);
    return sudahAda ?? null;
  }

  /* ================================================================ */
  /* Tulis — produk / junction atribut varian                         */
  /* ================================================================ */

  /** Insert produk baru → baris lengkap (nilai kolom bisnis dibangun service). */
  async insertProduk(exec: Db | Tx, nilai: ProdukBaru): Promise<ProdukRow> {
    const [row] = await exec.insert(invProduk).values(nilai).returning();
    return row;
  }

  /** Update produk hidup by id + predicate version (STD-07) — set dibangun pemanggil. */
  async updateSetVersiHidup(
    exec: Db | Tx,
    id: number,
    set: ProdukUbahSet,
    version: number,
  ): Promise<ProdukRow | null> {
    const [updated] = await exec
      .update(invProduk)
      .set(set)
      .where(
        and(
          eq(invProduk.id, id),
          isNull(invProduk.deletedAt),
          eq(invProduk.version, version),
        ),
      )
      .returning();
    return updated ?? null;
  }

  /** Sisip junction varian ↔ nilai atribut (junction murni — D-20, idempoten). */
  async insertAtributVarian(exec: Db | Tx, nilai: ProdukAtributBaru[]): Promise<void> {
    await exec.insert(invProdukAtribut).values(nilai).onConflictDoNothing();
  }

  /** Hapus lunak produk hidup by id — set (deletedAt/updatedAt) dibangun pemanggil. */
  async softDeleteHidupById(exec: Db | Tx, id: number, set: ProdukUbahSet): Promise<void> {
    await exec
      .update(invProduk)
      .set(set)
      .where(and(eq(invProduk.id, id), isNull(invProduk.deletedAt)));
  }

  /* ================================================================ */
  /* Agregat readmodel & guard referensi hapus (INV-002)              */
  /* ================================================================ */

  /** Jumlah saldo on hand produk hidup dari readmodel inv_saldo_stok (BACA). */
  async jumlahSaldoOnHand(exec: Db | Tx, idProduk: number): Promise<number> {
    const [saldoRow] = await exec
      .select({ n: sql<number>`COALESCE(SUM(${invSaldoStok.qtyOnHand}), 0)::int` })
      .from(invSaldoStok)
      .where(and(eq(invSaldoStok.idInvProduk, idProduk), isNull(invSaldoStok.deletedAt)));
    return saldoRow?.n ?? 0;
  }

  /** Jumlah varian hidup satu induk — guard lepas penanda induk (D-21). */
  async hitungVarianHidup(exec: Db | Tx, idInduk: number): Promise<number> {
    const [varian] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(invProduk)
      .where(and(eq(invProduk.idInvProdukInduk, idInduk), isNull(invProduk.deletedAt)));
    return varian?.n ?? 0;
  }

  /** Jumlah gerakan stok hidup produk — guard hapus INV-002. */
  async hitungGerakanHidup(exec: Db | Tx, idProduk: number): Promise<number> {
    const [gerakan] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(invGerakanStok)
      .where(and(eq(invGerakanStok.idInvProduk, idProduk), isNull(invGerakanStok.deletedAt)));
    return gerakan?.n ?? 0;
  }

  /** Jumlah lot/serial hidup produk — guard hapus INV-002. */
  async hitungLotHidup(exec: Db | Tx, idProduk: number): Promise<number> {
    const [lot] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(invLotSerial)
      .where(and(eq(invLotSerial.idInvProduk, idProduk), isNull(invLotSerial.deletedAt)));
    return lot?.n ?? 0;
  }

  /* ================================================================ */
  /* Referensi view — atribut varian & peta kategori/unit/induk       */
  /* ================================================================ */

  /** Pasangan nilai atribut per produk (varian) — untuk view katalog. */
  async muatAtribut(exec: Db | Tx, ids: number[]): Promise<Map<number, PasanganAtributProduk[]>> {
    const map = new Map<number, PasanganAtributProduk[]>();
    if (ids.length === 0) return map;
    const rows = await exec
      .select({
        idProduk: invProdukAtribut.idInvProduk,
        kodeAtribut: invAtribut.kode,
        namaAtribut: invAtribut.nama,
        nilai: invNilaiAtribut.nilai,
      })
      .from(invProdukAtribut)
      .innerJoin(invNilaiAtribut, eq(invNilaiAtribut.id, invProdukAtribut.idInvNilaiAtribut))
      .innerJoin(invAtribut, eq(invAtribut.id, invNilaiAtribut.idInvAtribut))
      .where(
        and(
          inArray(invProdukAtribut.idInvProduk, ids),
          isNull(invProdukAtribut.deletedAt),
          isNull(invNilaiAtribut.deletedAt),
        ),
      );
    for (const r of rows) {
      const list = map.get(r.idProduk) ?? [];
      list.push({ kodeAtribut: r.kodeAtribut, namaAtribut: r.namaAtribut, nilai: r.nilai });
      map.set(r.idProduk, list);
    }
    return map;
  }

  /** Peta referensi kategori/unit/induk (jarang berubah — muat penuh per call). */
  async muatReferensi(exec: Db | Tx): Promise<ReferensiProduk> {
    const [kategoriRows, unitRows, indukRows] = await Promise.all([
      exec
        .select({ id: kategoriRef.id, nama: kategoriRef.nama })
        .from(kategoriRef)
        .where(isNull(kategoriRef.deletedAt)),
      exec
        .select({ id: unitRef.id, kode: unitRef.kode })
        .from(unitRef)
        .where(isNull(unitRef.deletedAt)),
      exec
        .select({ id: invProduk.id, kode: invProduk.kodeProduk })
        .from(invProduk)
        .where(
          and(
            eq(invProduk.adalahIndukVarian, true),
            isNull(invProduk.deletedAt),
          ),
        ),
    ]);
    return {
      kategori: new Map(kategoriRows.map((r) => [r.id, r.nama])),
      unit: new Map(unitRows.map((r) => [r.id, r.kode])),
      induk: new Map(indukRows.map((r) => [r.id, r.kode])),
    };
  }
}
