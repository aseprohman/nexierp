/**
 * ProdukIndukRepository — SATU-SATUNYA pengguna schema Drizzle fitur PRODUK
 * INDUK (patch 06 — hierarki mandiri D-42) modul INV: induk = BARIS
 * `inv_produk` sendiri (`adalah_induk_varian = true`, `id_inv_produk_induk`
 * NULL) — list paginated + jumlah varian, guard induk/assertAda, CRUD +
 * optimistic locking STD-07, REPLACE konfigurasi atribut LINE
 * `inv_produk_varian_konfig` (soft delete lama + sisip baru satu UoW),
 * generate varian (`inv_produk` varian + junction `inv_produk_atribut`,
 * kunci kombinasi kanonik dibangun service via susunKunciKombinasi D-19),
 * validasi `inv_atribut` + `inv_nilai_atribut`, referensi
 * `inv_kategori_produk` / `inv_unit_ukur` via alias join. Mapper BARIS →
 * VIEW (`produkIndukToView`) ikut repo — kontrak VIEW = `@nexierp/schemas`
 * inv/views.ts.
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama atau `this.db` untuk baca non-transaksi
 * (assertInduk/hitungVarianMap/muatKonfigurasiAtribut/petaKategori/petaUnit
 * memakai `this.db` di sumber — pertahankan saat memanggil). Nilai
 * INSERT/UPDATE (kolom bisnis — entityId, version +1, soft delete
 * adalahIndukVarian=false) dibangun service; repo terima `$inferInsert`/set
 * parsial. Query verbatim dari master/produk-induk.service.ts — tanpa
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
  invKategoriProduk,
  invNilaiAtribut,
  invProduk,
  invProdukAtribut,
  invProdukVarianKonfig,
  invUnitUkur,
} from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import { KODE_ERROR_INV, type ProdukIndukView } from "@nexierp/schemas";

import { isoRequired } from "@/modules/inv/shared/inv.views";

/* ------------------------------------------------------------------ */
/* Tipe baris & input (dipakai service via type import)                */
/* ------------------------------------------------------------------ */

/** Baris mentah inv_produk (induk/varian satu tabel — patch 06). */
export type ProdukRow = typeof invProduk.$inferSelect;
/** Nilai insert inv_produk (induk/varian — entityId & pewarisan dibangun service). */
export type ProdukBaru = typeof invProduk.$inferInsert;
/** Nilai update inv_produk (set parsial dibangun service — version +1 di sana). */
export type ProdukUbahSet = Partial<typeof invProduk.$inferInsert>;
/** Nilai insert inv_produk_varian_konfig (LINE REPLACE — entityId di service). */
export type KonfigBaru = typeof invProdukVarianKonfig.$inferInsert;
/** Nilai update inv_produk_varian_konfig (soft delete baris lama REPLACE). */
export type KonfigUbahSet = Partial<typeof invProdukVarianKonfig.$inferInsert>;
/** Nilai insert junction inv_produk_atribut (varian ↔ nilai atribut). */
export type ProdukAtributBaru = typeof invProdukAtribut.$inferInsert;

/** Item konfigurasi atribut induk (LINE hidup) — kodeAtribut disertakan. */
export interface KonfigurasiAtributInduk {
  idInvAtribut: number;
  kodeAtribut: string;
  namaAtribut: string;
  wajib: boolean;
  urutan: number;
}

/** Alias join referensi induk (nama kategori & kode unit di view). */
const kategoriRef = alias(invKategoriProduk, "kategori_induk_ref");
const unitRef = alias(invUnitUkur, "unit_induk_ref");

/* ------------------------------------------------------------------ */
/* Mapper baris → view                                                 */
/* ------------------------------------------------------------------ */

/** Mapper baris inv_produk (induk) → ProdukIndukView (kunci cermin views.ts). */
export function produkIndukToView(
  row: ProdukRow,
  jumlahVarian: number,
  atribut: KonfigurasiAtributInduk[],
  kategori: Map<number, string>,
  unit: Map<number, string>,
): ProdukIndukView {
  return {
    id: row.id,
    kode: row.kodeProduk,
    nama: row.nama,
    // deskripsi induk kini hidup di kolom `keterangan` produk (patch 06).
    deskripsi: row.keterangan,
    idInvKategoriProduk: row.idInvKategoriProduk,
    namaKategori: kategori.get(row.idInvKategoriProduk) ?? "",
    idInvUnitUkur: row.idInvUnitUkur,
    kodeUnit: unit.get(row.idInvUnitUkur) ?? "",
    hargaJual: row.hargaJual != null ? Number(row.hargaJual) : null,
    hargaBiaya: row.hargaBiaya != null ? Number(row.hargaBiaya) : null,
    stokMinimum: row.stokMinimum,
    status: row.status,
    jumlahVarian,
    atribut: atribut.map((a) => ({
      idInvAtribut: a.idInvAtribut,
      kodeAtribut: a.kodeAtribut,
      namaAtribut: a.namaAtribut,
      wajib: a.wajib,
      urutan: a.urutan,
    })),
    version: row.version,
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  };
}

@Injectable()
export class ProdukIndukRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Baca — list / detail                                             */
  /* ================================================================ */

  /** Daftar induk (produk template) — paginated + search + jumlah varian. */
  async list(exec: Db | Tx, query: unknown): Promise<Page<ProdukIndukView>> {
    const req = PageRequest.fromQuery(query);
    const search = req.filters["search"] || undefined;
    const where = and(
      eq(invProduk.adalahIndukVarian, true),
      isNull(invProduk.deletedAt),
      search
        ? or(ilike(invProduk.kodeProduk, `%${search}%`), ilike(invProduk.nama, `%${search}%`))
        : undefined,
    );
    const bounds = drizzlePageBounds(req, {
      kode: invProduk.kodeProduk,
      nama: invProduk.nama,
      created_at: invProduk.createdAt,
      createdAt: invProduk.createdAt,
      updatedAt: invProduk.updatedAt,
    });
    const rows = await exec
      .select({ induk: invProduk })
      .from(invProduk)
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(invProduk.kodeProduk)]))
      .limit(bounds.limit)
      .offset(bounds.offset);
    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invProduk)
      .where(where);
    const ids = rows.map((r) => r.induk.id);
    const [varianMap, atributMap, kategoriMap, unitMap] = await Promise.all([
      this.hitungVarianMap(exec, ids),
      this.muatKonfigurasiAtribut(exec, ids),
      this.petaKategori(exec),
      this.petaUnit(exec),
    ]);
    const data = rows.map((r) =>
      produkIndukToView(
        r.induk,
        varianMap.get(r.induk.id) ?? 0,
        atributMap.get(r.induk.id) ?? [],
        kategoriMap,
        unitMap,
      ),
    );
    return buildPage<ProdukIndukView>(data, totals?.total ?? 0, req);
  }

  /** Detail induk — 404 INV-018 bila bukan induk hidup. */
  async get(exec: Db | Tx, id: number): Promise<ProdukIndukView> {
    const row = await this.assertInduk(exec, id);
    const [varianMap, atributMap, kategoriMap, unitMap] = await Promise.all([
      this.hitungVarianMap(exec, [id]),
      this.muatKonfigurasiAtribut(exec, [id]),
      this.petaKategori(exec),
      this.petaUnit(exec),
    ]);
    return produkIndukToView(
      row,
      varianMap.get(id) ?? 0,
      atributMap.get(id) ?? [],
      kategoriMap,
      unitMap,
    );
  }

  /* ================================================================ */
  /* Guard baris (fail berkode — dipakai service sebelum mutasi)      */
  /* ================================================================ */

  /** Induk wajib: baris produk hidup, penanda induk aktif, bukan varian. */
  async assertInduk(exec: Db | Tx, id: number): Promise<ProdukRow> {
    const [row] = await exec
      .select()
      .from(invProduk)
      .where(and(eq(invProduk.id, id), isNull(invProduk.deletedAt)))
      .limit(1);
    if (!row || !row.adalahIndukVarian || row.idInvProdukInduk != null) {
      throw DomainError.notFound(
        `Produk induk id ${id} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  /** Kode induk unik global (assertKodeBebas). */
  async assertKodeIndukBebas(exec: Db | Tx, kode: string): Promise<void> {
    const [dupe] = await exec
      .select({ id: invProduk.id })
      .from(invProduk)
      .where(eq(invProduk.kodeProduk, kode))
      .limit(1);
    if (dupe) {
      throw DomainError.conflict(`Kode induk '${kode}' sudah dipakai.`);
    }
  }

  /** SKU varian unik global (assertSkuVarianBebas — INV-016). */
  async assertSkuVarianBebas(exec: Db | Tx, sku: string): Promise<void> {
    const [dupe] = await exec
      .select({ id: invProduk.id })
      .from(invProduk)
      .where(eq(invProduk.kodeProduk, sku))
      .limit(1);
    if (dupe) {
      throw DomainError.conflict(`SKU varian '${sku}' sudah dipakai (INV-016).`);
    }
  }

  /* ================================================================ */
  /* Agregat varian & konfigurasi atribut induk (LINE)                */
  /* ================================================================ */

  /** Jumlah varian hidup per induk (map groupBy) — list/get/update/remove. */
  async hitungVarianMap(exec: Db | Tx, ids: number[]): Promise<Map<number, number>> {
    const map = new Map<number, number>();
    if (ids.length === 0) return map;
    const rows = await exec
      .select({ idInduk: invProduk.idInvProdukInduk, n: sql<number>`count(*)::int` })
      .from(invProduk)
      .where(
        and(inArray(invProduk.idInvProdukInduk, ids), isNull(invProduk.deletedAt)),
      )
      .groupBy(invProduk.idInvProdukInduk);
    for (const r of rows) {
      if (r.idInduk != null) map.set(r.idInduk, r.n);
    }
    return map;
  }

  /** Jumlah varian hidup satu induk (count tunggal dalam tx) — guard D-21/D-39. */
  async hitungVarianHidup(exec: Db | Tx, idInduk: number): Promise<number> {
    const [varian] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(invProduk)
      .where(and(eq(invProduk.idInvProdukInduk, idInduk), isNull(invProduk.deletedAt)));
    return varian?.n ?? 0;
  }

  /** Konfigurasi atribut induk (LINE hidup) — kodeAtribut disertakan, urut urutan. */
  async muatKonfigurasiAtribut(
    exec: Db | Tx,
    ids: number[],
  ): Promise<Map<number, KonfigurasiAtributInduk[]>> {
    const map = new Map<number, KonfigurasiAtributInduk[]>();
    if (ids.length === 0) return map;
    const rows = await exec
      .select({
        idInduk: invProdukVarianKonfig.idInvProduk,
        idInvAtribut: invProdukVarianKonfig.idInvAtribut,
        kodeAtribut: invAtribut.kode,
        namaAtribut: invAtribut.nama,
        wajib: invProdukVarianKonfig.wajib,
        urutan: invProdukVarianKonfig.urutan,
      })
      .from(invProdukVarianKonfig)
      .innerJoin(invAtribut, eq(invAtribut.id, invProdukVarianKonfig.idInvAtribut))
      .where(
        and(
          inArray(invProdukVarianKonfig.idInvProduk, ids),
          isNull(invProdukVarianKonfig.deletedAt),
        ),
      )
      .orderBy(asc(invProdukVarianKonfig.urutan));
    for (const r of rows) {
      const list = map.get(r.idInduk) ?? [];
      list.push({
        idInvAtribut: r.idInvAtribut,
        kodeAtribut: r.kodeAtribut,
        namaAtribut: r.namaAtribut,
        wajib: r.wajib,
        urutan: r.urutan,
      });
      map.set(r.idInduk, list);
    }
    return map;
  }

  /** Peta referensi kategori (nama by id) — input mapper view. */
  async petaKategori(exec: Db | Tx): Promise<Map<number, string>> {
    const rows = await exec
      .select({ id: kategoriRef.id, nama: kategoriRef.nama })
      .from(kategoriRef)
      .where(isNull(kategoriRef.deletedAt));
    return new Map(rows.map((r) => [r.id, r.nama]));
  }

  /** Peta referensi unit ukur (kode by id) — input mapper view. */
  async petaUnit(exec: Db | Tx): Promise<Map<number, string>> {
    const rows = await exec
      .select({ id: unitRef.id, kode: unitRef.kode })
      .from(unitRef)
      .where(isNull(unitRef.deletedAt));
    return new Map(rows.map((r) => [r.id, r.kode]));
  }

  /* ================================================================ */
  /* Validasi REPLACE konfigurasi & generate varian                   */
  /* ================================================================ */

  /** Atribut hidup by ids — validasi REPLACE konfigurasi (absen = 404 di service). */
  async listAtributHidupByIds(exec: Db | Tx, ids: number[]): Promise<{ id: number }[]> {
    if (ids.length === 0) return [];
    return exec
      .select({ id: invAtribut.id })
      .from(invAtribut)
      .where(and(inArray(invAtribut.id, ids), isNull(invAtribut.deletedAt)));
  }

  /** Id baris konfigurasi hidup satu induk — hitungan lama utk audit REPLACE. */
  async listIdKonfigHidup(exec: Db | Tx, idInduk: number): Promise<{ id: number }[]> {
    return exec
      .select({ id: invProdukVarianKonfig.id })
      .from(invProdukVarianKonfig)
      .where(
        and(
          eq(invProdukVarianKonfig.idInvProduk, idInduk),
          isNull(invProdukVarianKonfig.deletedAt),
        ),
      );
  }

  /** Nilai atribut hidup by ids (validasi pasangan kombinasi varian). */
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
  /* Tulis — produk / konfigurasi LINE / junction varian              */
  /* ================================================================ */

  /** Insert baris produk (induk maupun varian) → baris lengkap (nilai di service). */
  async insertProduk(exec: Db | Tx, nilai: ProdukBaru): Promise<ProdukRow> {
    const [row] = await exec.insert(invProduk).values(nilai).returning();
    return row;
  }

  /** Insert varian → ringkas {id, kodeProduk} (returning verbatim sumber). */
  async insertVarian(
    exec: Db | Tx,
    nilai: ProdukBaru,
  ): Promise<{ id: number; kodeProduk: string }> {
    const [varian] = await exec
      .insert(invProduk)
      .values(nilai)
      .returning({ id: invProduk.id, kodeProduk: invProduk.kodeProduk });
    return varian;
  }

  /** Update induk hidup by id + predicate version (STD-07) — set dibangun pemanggil. */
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

  /**
   * Update induk by id + predicate version TANPA filter hidup (langkah bump
   * version REPLACE konfigurasi — verbatim sumber: hanya id + version di WHERE).
   */
  async updateSetVersi(
    exec: Db | Tx,
    id: number,
    set: ProdukUbahSet,
    version: number,
  ): Promise<ProdukRow | null> {
    const [updated] = await exec
      .update(invProduk)
      .set(set)
      .where(and(eq(invProduk.id, id), eq(invProduk.version, version)))
      .returning();
    return updated ?? null;
  }

  /** Hapus lunak induk hidup by id — set (deletedAt/updatedAt/adalahIndukVarian) di service. */
  async softDeleteHidupById(exec: Db | Tx, id: number, set: ProdukUbahSet): Promise<void> {
    await exec
      .update(invProduk)
      .set(set)
      .where(and(eq(invProduk.id, id), isNull(invProduk.deletedAt)));
  }

  /** Hapus lunak seluruh baris konfigurasi hidup satu induk (langkah REPLACE). */
  async softDeleteKonfigHidupByProduk(
    exec: Db | Tx,
    idInduk: number,
    set: KonfigUbahSet,
  ): Promise<void> {
    await exec
      .update(invProdukVarianKonfig)
      .set(set)
      .where(
        and(
          eq(invProdukVarianKonfig.idInvProduk, idInduk),
          isNull(invProdukVarianKonfig.deletedAt),
        ),
      );
  }

  /** Sisip baris konfigurasi atribut induk (LINE — nilai item di service). */
  async insertKonfigBanyak(exec: Db | Tx, nilai: KonfigBaru[]): Promise<void> {
    await exec.insert(invProdukVarianKonfig).values(nilai);
  }

  /** Sisip junction varian ↔ nilai atribut (idempoten — onConflictDoNothing). */
  async insertAtributVarian(exec: Db | Tx, nilai: ProdukAtributBaru[]): Promise<void> {
    await exec.insert(invProdukAtribut).values(nilai).onConflictDoNothing();
  }
}
