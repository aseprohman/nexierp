/**
 * SaldoRepository — SATU-SATUNYA pengguna schema Drizzle fitur SALDO STOK
 * (INV-F13/F14) modul INV: READMODEL `inv_saldo_stok` (baca — dibangun
 * recompute; soft-delete aman) + agregat ATP per produk. Query/alias/mapper
 * DI SALIN VERBATIM dari stok/saldo.service.ts — tanpa perubahan semantik.
 * Fungsi recompute TIDAK di class ini — milik
 * `@/modules/inv/repositories/stok/recompute-saldo.repository` (fungsi
 * bersama seed & endpoint, satu-satunya jalur TRUNCATE sah di modul INV).
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama atau `this.db` untuk baca non-transaksi.
 * Nilai insert dibangun service; konfigurasi CFG-INV-13 (mode ATP) dibaca
 * service lalu diteruskan ke petakanAtp.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { buildPage, drizzlePageBounds, type Page, type PageRequest } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import {
  invGudang,
  invLokasiStok,
  invLotSerial,
  invProduk,
  invSaldoStok,
} from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type { AtpItemView, SaldoStokView } from "@nexierp/schemas";

import { iso, isoRequired } from "@/modules/inv/shared/inv.views";

/** Alias join READMODEL saldo — hindari ambigu kolom produk/lot/lokasi/gudang. */
const lokasiRef = alias(invLokasiStok, "lokasi_saldo_ref");
const gudangRef = alias(invGudang, "gudang_saldo_ref");
const produkRef = alias(invProduk, "produk_saldo_ref");
const lotRef = alias(invLotSerial, "lot_saldo_ref");

/* ------------------------------------------------------------------ */
/* Tipe baris & filter (dipakai service via type import)               */
/* ------------------------------------------------------------------ */

/** Filter daftar saldo — parsed service dari filter paging. */
export type SaldoListFilter = {
  idLokasi?: number;
  idProduk?: number;
  idGudang?: number;
  onlyBelowMin?: boolean;
  search?: string;
};

/** Baris daftar saldo (JOIN lokasi/gudang/produk/lot) — input mapper view. */
export type SaldoListRow = {
  s: typeof invSaldoStok.$inferSelect;
  kodeLokasi: string;
  namaLokasi: string;
  kodeGudang: string | null;
  kodeProduk: string;
  namaProduk: string;
  kodeLot: string | null;
  tanggalKedaluwarsa: Date | null;
};

/** Baris agregat ATP per produk (on-hand/dipesan/tersedia dari READMODEL). */
export type AtpSaldoRow = {
  id: number;
  kodeProduk: string;
  namaProduk: string;
  jejakStok: boolean;
  stokMinimum: number;
  onHand: number;
  dipesan: number;
  tersedia: number;
};

/** Mode jawaban ATP sesuai CFG-INV-13. */
export type ModeAtp = "ON_HAND" | "ATP_KETAT" | "ATP_KETAT_BUFFER";

/* ------------------------------------------------------------------ */
/* Mapper baris → view                                                 */
/* ------------------------------------------------------------------ */

/** Mapper baris saldo (JOIN lokasi/gudang/produk/lot) → SaldoStokView. */
export function toSaldoView(r: SaldoListRow): SaldoStokView {
  return {
    id: r.s.id,
    idInvLokasiStok: r.s.idInvLokasiStok,
    kodeLokasi: r.kodeLokasi,
    namaLokasi: r.namaLokasi,
    kodeGudang: r.kodeGudang ?? null,
    idInvProduk: r.s.idInvProduk,
    kodeProduk: r.kodeProduk,
    namaProduk: r.namaProduk,
    idInvLotSerial: r.s.idInvLotSerial,
    kodeLot: r.kodeLot ?? null,
    tanggalKedaluwarsa: iso(r.tanggalKedaluwarsa),
    qtyOnHand: r.s.qtyOnHand,
    qtyDipesan: r.s.qtyDipesan,
    qtyTersedia: r.s.qtyTersedia,
    nilaiPersediaan: Number(r.s.nilaiPersediaan),
    updatedAt: isoRequired(r.s.updatedAt),
  };
}

/**
 * Petakan agregat ATP → AtpItemView — VERBATIM dari SaldoService.atp:
 *   ON_HAND          → qty on-hand fisik;
 *   ATP_KETAT        → on_hand − keluar terjadwal (qty_tersedia);
 *   ATP_KETAT_BUFFER → ATP ketat + buffer (stok_minimum produk).
 * Produk jejakStok=false (jasa) → selaluTersedia=true (INV-BR14).
 */
export function petakanAtp(rows: AtpSaldoRow[], mode: ModeAtp): AtpItemView[] {
  return rows.map((r) => {
    // Jasa / produk tanpa jejak stok → selalu tersedia (konfigurasi katalog).
    const selaluTersedia = !r.jejakStok;
    let qtyTersedia = r.tersedia;
    if (mode === "ON_HAND") qtyTersedia = r.onHand;
    if (mode === "ATP_KETAT_BUFFER") qtyTersedia = r.tersedia + r.stokMinimum;
    return {
      idInvProduk: r.id,
      kodeProduk: r.kodeProduk,
      namaProduk: r.namaProduk,
      qtyOnHand: r.onHand,
      qtyDipesan: r.dipesan,
      qtyTersedia: selaluTersedia ? qtyTersedia : Math.min(qtyTersedia, r.onHand),
      selaluTersedia,
    };
  });
}

@Injectable()
export class SaldoRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Baca — READMODEL saldo                                           */
  /* ================================================================ */

  /** Daftar saldo paging — filter lokasi/produk/gudang/onlyBelowMin + search. */
  async listSaldo(
    exec: Db | Tx,
    filter: SaldoListFilter,
    req: PageRequest,
  ): Promise<Page<SaldoStokView>> {
    const { idLokasi, idProduk, idGudang, onlyBelowMin, search } = filter;
    const where = and(
      isNull(invSaldoStok.deletedAt),
      idLokasi ? eq(invSaldoStok.idInvLokasiStok, idLokasi) : undefined,
      idProduk ? eq(invSaldoStok.idInvProduk, idProduk) : undefined,
      idGudang ? eq(lokasiRef.idInvGudang, idGudang) : undefined,
      // Di bawah minimum: tersedia (on_hand − dipesan) < stok_minimum produk.
      onlyBelowMin
        ? sql`(${invSaldoStok.qtyOnHand} - ${invSaldoStok.qtyDipesan}) < ${produkRef.stokMinimum} AND ${produkRef.stokMinimum} > 0`
        : undefined,
      search
        ? or(
            ilike(produkRef.kodeProduk, `%${search}%`),
            ilike(produkRef.nama, `%${search}%`),
          )
        : undefined,
    );

    const bounds = drizzlePageBounds(req, {
      kode_produk: produkRef.kodeProduk,
      kode_lokasi: lokasiRef.kode,
      qty_on_hand: invSaldoStok.qtyOnHand,
      qtyOnHand: invSaldoStok.qtyOnHand, // alias camelCase FE (header sortable On-Hand)
      updated_at: invSaldoStok.updatedAt,
      createdAt: invSaldoStok.createdAt,
      updatedAt: invSaldoStok.updatedAt,
    });

    const rows = await exec
      .select({
        s: invSaldoStok,
        kodeLokasi: lokasiRef.kode,
        namaLokasi: lokasiRef.nama,
        kodeGudang: gudangRef.kode,
        kodeProduk: produkRef.kodeProduk,
        namaProduk: produkRef.nama,
        kodeLot: lotRef.kode,
        tanggalKedaluwarsa: lotRef.tanggalKedaluwarsa,
      })
      .from(invSaldoStok)
      .innerJoin(lokasiRef, eq(lokasiRef.id, invSaldoStok.idInvLokasiStok))
      .leftJoin(gudangRef, eq(gudangRef.id, lokasiRef.idInvGudang))
      .innerJoin(produkRef, eq(produkRef.id, invSaldoStok.idInvProduk))
      .leftJoin(lotRef, eq(lotRef.id, invSaldoStok.idInvLotSerial))
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(produkRef.kodeProduk)]))
      .limit(bounds.limit)
      .offset(bounds.offset);

    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invSaldoStok)
      .innerJoin(lokasiRef, eq(lokasiRef.id, invSaldoStok.idInvLokasiStok))
      .innerJoin(produkRef, eq(produkRef.id, invSaldoStok.idInvProduk))
      .leftJoin(lotRef, eq(lotRef.id, invSaldoStok.idInvLotSerial))
      .where(where);

    const data = rows.map((r) => toSaldoView(r));
    return buildPage<SaldoStokView>(data, totals?.total ?? 0, req);
  }

  /* ================================================================ */
  /* ATP — agregat per produk                                         */
  /* ================================================================ */

  /**
   * Agregat saldo per produk (on-hand/dipesan/tersedia) — sumber
   * petakanAtp; mode CFG-INV-13 dibaca service.
   */
  async listSaldoAtp(exec: Db | Tx, produkIds: number[]): Promise<AtpSaldoRow[]> {
    return exec
      .select({
        id: invProduk.id,
        kodeProduk: invProduk.kodeProduk,
        namaProduk: invProduk.nama,
        jejakStok: invProduk.jejakStok,
        stokMinimum: invProduk.stokMinimum,
        onHand: sql<number>`COALESCE(SUM(${invSaldoStok.qtyOnHand}), 0)::int`,
        dipesan: sql<number>`COALESCE(SUM(${invSaldoStok.qtyDipesan}), 0)::int`,
        tersedia: sql<number>`COALESCE(SUM(${invSaldoStok.qtyTersedia}), 0)::int`,
      })
      .from(invProduk)
      .leftJoin(
        invSaldoStok,
        and(eq(invSaldoStok.idInvProduk, invProduk.id), isNull(invSaldoStok.deletedAt)),
      )
      .where(and(inArray(invProduk.id, produkIds), isNull(invProduk.deletedAt)))
      .groupBy(
        invProduk.id,
        invProduk.kodeProduk,
        invProduk.nama,
        invProduk.jejakStok,
        invProduk.stokMinimum,
      )
      .orderBy(asc(invProduk.kodeProduk));
  }
}
