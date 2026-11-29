/**
 * KemasanRepository — SATU-SATUNYA pengguna schema Drizzle fitur KEMASAN
 * (patch 04 — P1 #10) modul INV: `inv_kemasan` (kemasan jual per produk,
 * DUS-12 berisi 12 — list paginated + filter produk/status/search, guard
 * kode unik global & barcode partial-unique hidup, CRUD + optimistic
 * locking STD-07, soft delete), `inv_produk` + `inv_unit_ukur` (join
 * referensi kode/nama produk & kode unit di view; lookup barcode scanner
 * F15 → produk × qty_isi) dan readmodel `inv_saldo_stok` (subquery agregat
 * saldoOnHand produk pada lookup — READ ONLY). Mapper BARIS → VIEW
 * (`kemasanToView`) ikut repo — kontrak VIEW = `@nexierp/schemas`
 * inv/views.ts.
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama atau `this.db` untuk baca non-transaksi.
 * Nilai INSERT/UPDATE (kolom bisnis — entityId, version +1, soft delete)
 * dibangun service; repo terima `$inferInsert`/set parsial. Query verbatim
 * dari master/kemasan.service.ts — tanpa perubahan semantik.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, isNull, sql } from "drizzle-orm";

import {
  DomainError,
  buildPage,
  drizzlePageBounds,
  PageRequest,
  type Page,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { invKemasan, invProduk, invUnitUkur } from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import {
  KODE_ERROR_INV,
  type KemasanView,
  type ProdukLookupView,
} from "@nexierp/schemas";

import { isoRequired } from "@/modules/inv/shared/inv.views";

/* ------------------------------------------------------------------ */
/* Tipe baris & input (dipakai service via type import)                */
/* ------------------------------------------------------------------ */

/** Baris mentah inv_kemasan (dipakai service — guard versi & audit). */
export type KemasanRow = typeof invKemasan.$inferSelect;
/** Nilai insert inv_kemasan (entityId dibangun service). */
export type KemasanBaru = typeof invKemasan.$inferInsert;
/** Nilai update inv_kemasan (set parsial dibangun service — version +1 di sana). */
export type KemasanUbahSet = Partial<typeof invKemasan.$inferInsert>;

/* ------------------------------------------------------------------ */
/* Mapper baris → view                                                 */
/* ------------------------------------------------------------------ */

/** Mapper baris inv_kemasan (+ referensi) → KemasanView (kunci cermin views.ts). */
export function kemasanToView(
  row: KemasanRow,
  kodeProduk: string,
  namaProduk: string,
  kodeUnit: string,
): KemasanView {
  return {
    id: row.id,
    idInvProduk: row.idInvProduk,
    kodeProduk,
    namaProduk,
    kode: row.kode,
    nama: row.nama,
    barcode: row.barcode,
    idInvUnitUkur: row.idInvUnitUkur,
    kodeUnit,
    qtyIsi: row.qtyIsi,
    status: row.status,
    version: row.version,
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  };
}

@Injectable()
export class KemasanRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Baca — list / detail / lookup barcode                            */
  /* ================================================================ */

  /** Daftar kemasan — filter produk/status + search kode/nama/barcode. */
  async list(exec: Db | Tx, query: unknown): Promise<Page<KemasanView>> {
    const req = PageRequest.fromQuery(query);
    const idProduk = req.filters["idProduk"] ? Number(req.filters["idProduk"]) : undefined;
    const status = req.filters["status"] || undefined;
    const search = req.filters["search"] || undefined;

    const where = and(
      isNull(invKemasan.deletedAt),
      idProduk ? eq(invKemasan.idInvProduk, idProduk) : undefined,
      status
        ? eq(invKemasan.status, status as (typeof invKemasan.status.enumValues)[number])
        : undefined,
      search
        ? sql`(${invKemasan.kode} ILIKE ${`%${search}%`} OR ${invKemasan.nama} ILIKE ${`%${search}%`} OR ${invKemasan.barcode} ILIKE ${`%${search}%`})`
        : undefined,
    );

    const bounds = drizzlePageBounds(req, {
      kode: invKemasan.kode,
      created_at: invKemasan.createdAt,
      createdAt: invKemasan.createdAt,
      updatedAt: invKemasan.updatedAt,
    });

    const rows = await exec
      .select({
        k: invKemasan,
        kodeProduk: invProduk.kodeProduk,
        namaProduk: invProduk.nama,
        kodeUnit: invUnitUkur.kode,
      })
      .from(invKemasan)
      .innerJoin(invProduk, eq(invProduk.id, invKemasan.idInvProduk))
      .innerJoin(invUnitUkur, eq(invUnitUkur.id, invKemasan.idInvUnitUkur))
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(invKemasan.kode)]))
      .limit(bounds.limit)
      .offset(bounds.offset);

    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invKemasan)
      .where(where);

    const data = rows.map((r) => kemasanToView(r.k, r.kodeProduk, r.namaProduk, r.kodeUnit));
    return buildPage<KemasanView>(data, totals?.total ?? 0, req);
  }

  /** Detail kemasan (join referensi) — null bila tidak ada / terhapus. */
  async muatViewHidupById(exec: Db | Tx, id: number): Promise<KemasanView | null> {
    const [row] = await exec
      .select({
        k: invKemasan,
        kodeProduk: invProduk.kodeProduk,
        namaProduk: invProduk.nama,
        kodeUnit: invUnitUkur.kode,
      })
      .from(invKemasan)
      .innerJoin(invProduk, eq(invProduk.id, invKemasan.idInvProduk))
      .innerJoin(invUnitUkur, eq(invUnitUkur.id, invKemasan.idInvUnitUkur))
      .where(and(eq(invKemasan.id, id), isNull(invKemasan.deletedAt)))
      .limit(1);
    if (!row) return null;
    return kemasanToView(row.k, row.kodeProduk, row.namaProduk, row.kodeUnit);
  }

  /** Muat satu baris + referensi pasca-insert/update dalam tx (wajib ada). */
  async muatViewBaris(exec: Db | Tx, id: number): Promise<KemasanView> {
    const [row] = await exec
      .select({
        k: invKemasan,
        kodeProduk: invProduk.kodeProduk,
        namaProduk: invProduk.nama,
        kodeUnit: invUnitUkur.kode,
      })
      .from(invKemasan)
      .innerJoin(invProduk, eq(invProduk.id, invKemasan.idInvProduk))
      .innerJoin(invUnitUkur, eq(invUnitUkur.id, invKemasan.idInvUnitUkur))
      .where(and(eq(invKemasan.id, id), isNull(invKemasan.deletedAt)))
      .limit(1);
    return kemasanToView(row.k, row.kodeProduk, row.namaProduk, row.kodeUnit);
  }

  /**
   * Lookup barcode (scanner F15) — barcode kemasan hidup + produk hidup →
   * { kemasan, produk, qtyIsi }; null bila barcode tak terdaftar (404
   * INV-015 BARCODE_TIDAK_COCOK dilempar service).
   */
  async cariBarcodeView(
    exec: Db | Tx,
    barcode: string,
  ): Promise<{ kemasan: KemasanView; produk: ProdukLookupView; qtyIsi: number } | null> {
    const [row] = await exec
      .select({
        k: invKemasan,
        kodeProduk: invProduk.kodeProduk,
        namaProduk: invProduk.nama,
        tipeProduk: invProduk.tipe,
        idIndukProduk: invProduk.idInvProdukInduk,
        idUnitProduk: invProduk.idInvUnitUkur,
        kodeUnitProduk: invUnitUkur.kode,
        hargaJual: invProduk.hargaJual,
        kodeUnitKemasan: invUnitUkur.kode,
        saldoOnHand: sql<number>`(
          SELECT COALESCE(SUM(s.qty_on_hand), 0)::int
          FROM inv_saldo_stok s WHERE s.id_inv_produk = ${invProduk.id} AND s.deleted_at IS NULL
        )`,
      })
      .from(invKemasan)
      .innerJoin(invProduk, eq(invProduk.id, invKemasan.idInvProduk))
      .innerJoin(invUnitUkur, eq(invUnitUkur.id, invKemasan.idInvUnitUkur))
      .where(
        and(
          eq(invKemasan.barcode, barcode),
          isNull(invKemasan.deletedAt),
          isNull(invProduk.deletedAt),
        ),
      )
      .limit(1);
    if (!row) return null;
    const produk: ProdukLookupView = {
      id: row.k.idInvProduk,
      kodeProduk: row.kodeProduk,
      nama: row.namaProduk,
      tipe: row.tipeProduk,
      idInvProdukInduk: row.idIndukProduk,
      idInvUnitUkur: row.idUnitProduk,
      kodeUnit: row.kodeUnitProduk,
      hargaJual: row.hargaJual != null ? Number(row.hargaJual) : null,
      saldoOnHand: row.saldoOnHand,
    };
    return {
      kemasan: kemasanToView(row.k, row.kodeProduk, row.namaProduk, row.kodeUnitKemasan),
      produk,
      qtyIsi: row.k.qtyIsi,
    };
  }

  /* ================================================================ */
  /* Guard baris (fail berkode — dipakai service sebelum mutasi)      */
  /* ================================================================ */

  /** Kemasan hidup wajib ada — fail 404 INV-018 (update/remove). */
  async assertKemasan(exec: Db | Tx, id: number): Promise<KemasanRow> {
    const [row] = await exec
      .select()
      .from(invKemasan)
      .where(and(eq(invKemasan.id, id), isNull(invKemasan.deletedAt)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(
        `Kemasan id ${id} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  /** Produk referensi wajib hidup — fail 404 INV-018. */
  async assertProdukAda(exec: Db | Tx, idProduk: number): Promise<void> {
    const [row] = await exec
      .select({ id: invProduk.id })
      .from(invProduk)
      .where(and(eq(invProduk.id, idProduk), isNull(invProduk.deletedAt)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(
        `Produk id ${idProduk} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
  }

  /** Kode kemasan unik di antara baris hidup (uq_inv_kemasan_kode). */
  async assertKodeBebas(exec: Db | Tx, kode: string, kecualiId?: number): Promise<void> {
    const [dupe] = await exec
      .select({ id: invKemasan.id })
      .from(invKemasan)
      .where(
        and(
          eq(invKemasan.kode, kode),
          isNull(invKemasan.deletedAt),
          kecualiId ? sql`${invKemasan.id} <> ${kecualiId}` : undefined,
        ),
      )
      .limit(1);
    if (dupe) {
      throw DomainError.conflict(`Kode kemasan '${kode}' sudah dipakai.`);
    }
  }

  /** Barcode unik di antara baris hidup (uq_inv_kemasan_barcode partial). */
  async assertBarcodeBebas(exec: Db | Tx, barcode: string, kecualiId?: number): Promise<void> {
    const [dupe] = await exec
      .select({ id: invKemasan.id })
      .from(invKemasan)
      .where(
        and(
          eq(invKemasan.barcode, barcode),
          isNull(invKemasan.deletedAt),
          kecualiId ? sql`${invKemasan.id} <> ${kecualiId}` : undefined,
        ),
      )
      .limit(1);
    if (dupe) {
      throw DomainError.conflict(
        `Barcode '${barcode}' sudah dipakai kemasan lain.`,
        KODE_ERROR_INV.BARCODE_TIDAK_COCOK,
      );
    }
  }

  /* ================================================================ */
  /* Tulis — kemasan                                                  */
  /* ================================================================ */

  /** Insert kemasan baru → baris lengkap (entityId/status dibangun service). */
  async insertKemasan(exec: Db | Tx, nilai: KemasanBaru): Promise<KemasanRow> {
    const [row] = await exec.insert(invKemasan).values(nilai).returning();
    return row;
  }

  /**
   * Update kemasan hidup by id + predicate version (STD-07) — set dibangun
   * pemanggil; returning ringkas {id} verbatim sumber (null = kalah balapan).
   */
  async updateSetVersiHidup(
    exec: Db | Tx,
    id: number,
    set: KemasanUbahSet,
    version: number,
  ): Promise<{ id: number } | null> {
    const [ubah] = await exec
      .update(invKemasan)
      .set(set)
      .where(
        and(
          eq(invKemasan.id, id),
          isNull(invKemasan.deletedAt),
          eq(invKemasan.version, version),
        ),
      )
      .returning({ id: invKemasan.id });
    return ubah ?? null;
  }

  /** Hapus lunak kemasan hidup by id — set (deletedAt/updatedAt) dibangun pemanggil. */
  async softDeleteHidupById(exec: Db | Tx, id: number, set: KemasanUbahSet): Promise<void> {
    await exec
      .update(invKemasan)
      .set(set)
      .where(and(eq(invKemasan.id, id), isNull(invKemasan.deletedAt)));
  }
}
