/**
 * LotRepository — SATU-SATUNYA pengguna schema Drizzle fitur LOT/SERIAL
 * (INV-F07 — identitas lot dengan saldo per lot; tabel `inv_lot_serial` +
 * join `inv_produk` + readmodel `inv_saldo_stok` (subquery SUM — FEFO index
 * di DDL); mirror `core/database/schema/inv`) + mapping BARIS → VIEW
 * (kontrak VIEW = `@nexierp/schemas` — LotSerialView).
 *
 * Query dipindah VERBATIM dari `master/lot.service.ts` (gelombang 2 refactor
 * modul inv; subquery saldo + mapper toView ikut ke sini). Semua method
 * menerima executor `Db | Tx` — pemanggil (service) meneruskan `tx` transaksi
 * bisnis yang sama atau `this.db` untuk baca non-transaksi. Nilai INSERT
 * (kolom bisnis — tanggal sudah Date) dibangun service. Keputusan konflik
 * (produk absen 404, lot/barcode duplikat 409) tetap di service — repo
 * mengembalikan baris mentah.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, ilike, isNull, or, sql } from "drizzle-orm";

import {
  buildPage,
  drizzlePageBounds,
  PageRequest,
  type Page,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { invLotSerial, invProduk, invSaldoStok } from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import { type LotSerialView } from "@nexierp/schemas";

import { iso, isoRequired } from "@/modules/inv/shared/inv.views";

/** Baris mentah inv_lot_serial (dipakai service via type import). */
export type LotRow = typeof invLotSerial.$inferSelect;
/** Nilai insert inv_lot_serial (dibangun service). */
export type LotBaru = typeof invLotSerial.$inferInsert;

/** Baris lot + produk ter-join + saldo readmodel (hasil muatDetail). */
export type LotDenganProduk = {
  lot: LotRow;
  kodeProduk: string;
  namaProduk: string;
  saldoOnHand: number;
};

/** Select gabungan lot + produk + saldo readmodel (identik list & detail). */
const pilihLotColumns = {
  lot: invLotSerial,
  kodeProduk: invProduk.kodeProduk,
  namaProduk: invProduk.nama,
  saldoOnHand: sql<number>`COALESCE((
    SELECT SUM(s.qty_on_hand)::int FROM inv_saldo_stok s
    WHERE s.id_inv_lot_serial = ${invLotSerial.id} AND s.deleted_at IS NULL
  ), 0)`,
};

/** Mapper baris → LotSerialView. */
export function toLotView(
  row: LotRow,
  kodeProduk: string,
  namaProduk: string,
  saldoOnHand: number,
): LotSerialView {
  return {
    id: row.id,
    idInvProduk: row.idInvProduk,
    kodeProduk,
    namaProduk,
    kode: row.kode,
    barcode: row.barcode,
    tanggalProdiksi: iso(row.tanggalProdiksi),
    tanggalKedaluwarsa: iso(row.tanggalKedaluwarsa),
    status: row.status,
    saldoOnHand,
    version: row.version,
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  };
}

@Injectable()
export class LotRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* -------------------------------------------------------------- */
  /* Baca                                                            */
  /* -------------------------------------------------------------- */

  /** Daftar lot — paginated + filter produk/status + search kode. */
  async list(exec: Db | Tx, query: unknown): Promise<Page<LotSerialView>> {
    const req = PageRequest.fromQuery(query);
    const status = req.filters["status"] || undefined;
    const idProduk = req.filters["idProduk"] ? Number(req.filters["idProduk"]) : undefined;
    const search = req.filters["search"] || undefined;

    const where = and(
      isNull(invLotSerial.deletedAt),
      status
        ? eq(invLotSerial.status, status as (typeof invLotSerial.status.enumValues)[number])
        : undefined,
      idProduk ? eq(invLotSerial.idInvProduk, idProduk) : undefined,
      search
        ? or(ilike(invLotSerial.kode, `%${search}%`), ilike(invProduk.kodeProduk, `%${search}%`))
        : undefined,
    );

    const bounds = drizzlePageBounds(req, {
      kode: invLotSerial.kode,
      kedaluwarsa: invLotSerial.tanggalKedaluwarsa,
      created_at: invLotSerial.createdAt,
      createdAt: invLotSerial.createdAt,
      updatedAt: invLotSerial.updatedAt,
    });

    const rows = await exec
      .select(pilihLotColumns)
      .from(invLotSerial)
      .innerJoin(invProduk, eq(invProduk.id, invLotSerial.idInvProduk))
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [asc(invLotSerial.kode)]))
      .limit(bounds.limit)
      .offset(bounds.offset);

    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invLotSerial)
      .innerJoin(invProduk, eq(invProduk.id, invLotSerial.idInvProduk))
      .where(where);

    const data = rows.map((r) =>
      toLotView(r.lot, r.kodeProduk, r.namaProduk, r.saldoOnHand),
    );
    return buildPage<LotSerialView>(data, totals?.total ?? 0, req);
  }

  /** Detail lot + produk + saldo — null bila absen/lunak-dihapus. */
  async muatDetail(exec: Db | Tx, id: number): Promise<LotDenganProduk | null> {
    const [row] = await exec
      .select(pilihLotColumns)
      .from(invLotSerial)
      .innerJoin(invProduk, eq(invProduk.id, invLotSerial.idInvProduk))
      .where(and(eq(invLotSerial.id, id), isNull(invLotSerial.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  /* -------------------------------------------------------------- */
  /* Guard baris (keputusan konflik tetap di service)                 */
  /* -------------------------------------------------------------- */

  /** Produk hidup by id (id/kode/nama untuk audit & view) — null bila absen. */
  async muatProduk(
    exec: Db | Tx,
    id: number,
  ): Promise<{ id: number; kodeProduk: string; nama: string } | null> {
    const [produk] = await exec
      .select({ id: invProduk.id, kodeProduk: invProduk.kodeProduk, nama: invProduk.nama })
      .from(invProduk)
      .where(and(eq(invProduk.id, id), isNull(invProduk.deletedAt)))
      .limit(1);
    return produk ?? null;
  }

  /** Kode lot sudah ada untuk produk (uq per produk)? — null bila bebas. */
  async cariDupeKode(
    exec: Db | Tx,
    idProduk: number,
    kode: string,
  ): Promise<{ id: number } | null> {
    const [dupe] = await exec
      .select({ id: invLotSerial.id })
      .from(invLotSerial)
      .where(and(eq(invLotSerial.idInvProduk, idProduk), eq(invLotSerial.kode, kode)))
      .limit(1);
    return dupe ?? null;
  }

  /** Barcode dipakai lot hidup lain (uq_inv_lot_serial_barcode)? — null bila bebas. */
  async cariDupeBarcode(exec: Db | Tx, barcode: string): Promise<{ id: number } | null> {
    const [dupeBc] = await exec
      .select({ id: invLotSerial.id })
      .from(invLotSerial)
      .where(and(eq(invLotSerial.barcode, barcode), isNull(invLotSerial.deletedAt)))
      .limit(1);
    return dupeBc ?? null;
  }

  /* -------------------------------------------------------------- */
  /* Tulis                                                           */
  /* -------------------------------------------------------------- */

  /** Insert lot baru → baris lengkap. */
  async insert(exec: Db | Tx, nilai: LotBaru): Promise<LotRow> {
    const [row] = await exec.insert(invLotSerial).values(nilai).returning();
    return row;
  }
}
