/**
 * KeranjangRepository — SATU-SATUNYA pengguna schema Drizzle fitur KERANJANG
 * modul ECOM (F03/F04/F13): `ecom_keranjang` + `ecom_keranjang_item`
 * (session-like — hold CFG-ECOM-10; satu AKTIF per member/perangkat tamu).
 * Mapping BARIS → VIEW kontrak `@nexierp/schemas` ecom/views.ts (G8) persis.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, eq, isNotNull, isNull, lte, or, sql } from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import {
  ecomKatalogOnline,
  ecomKategori,
  ecomKeranjang,
  ecomKeranjangItem,
  ecomKupon,
} from "@/core/database/schema/ecom";
import { coreFiles } from "@/core/database/schema/core";
import { invProduk } from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import { newEntityId } from "@/core/numbering";
import { type EcomKeranjangView } from "@nexierp/schemas";

import { angka0, iso } from "@/modules/ecom/shared/views";
import { errKeranjangTidakAktif, errTidakAdaData } from "@/modules/ecom/domain/errors";

/* ------------------------------------------------------------------ */
/* Baris mentah                                                        */
/* ------------------------------------------------------------------ */

export type KeranjangRow = typeof ecomKeranjang.$inferSelect;
export type KeranjangItemRow = typeof ecomKeranjangItem.$inferSelect;
export type KeranjangBaru = typeof ecomKeranjang.$inferInsert;
export type KeranjangUbahSet = Partial<typeof ecomKeranjang.$inferInsert>;
export type KeranjangItemBaru = typeof ecomKeranjangItem.$inferInsert;

/** Baris item + katalog (judul/slug/cover) + berat master INV utk view & recompute. */
export interface ItemJoin {
  i: KeranjangItemRow;
  slug: string | null;
  judul: string | null;
  fileEntityId: string | null;
  /** inv_produk.berat_gram — SKU item, fallback SKU katalog; NULL = master tanpa berat. */
  beratGram: number | null;
}

/** Mapper keranjang + items + kupon → EcomKeranjangView (G8 persis). */
function toKeranjangView(
  row: KeranjangRow,
  items: ItemJoin[],
  kuponKode: string | null,
): EcomKeranjangView {
  const subtotal = items.reduce((acc, it) => acc + Number(it.i.subtotal), 0);
  return {
    id: row.id,
    entityId: row.entityId,
    status: row.status,
    items: items.map((it) => ({
      id: it.i.id,
      slug: it.slug,
      judul: it.judul,
      qty: it.i.qty,
      hargaSatuan: Number(it.i.hargaSatuan),
      subtotal: Number(it.i.subtotal),
      varianLabel: it.i.varianLabel,
      coverUrl: it.fileEntityId ? `/ecom/portal/media/${it.fileEntityId}` : null,
      stokTersedia: null, // diisi service dari cache katalog (CFG-ECOM-04)
      beratGram: it.beratGram,
    })),
    subtotal: Math.round(subtotal),
    diskonKupon: angka0(row.diskonKupon),
    kuponKode,
    holdBerakhirAt: iso(row.holdBerakhirAt),
    nilaiBayar: Math.max(0, Math.round(subtotal) - angka0(row.diskonKupon)),
  };
}

/* ------------------------------------------------------------------ */
/* Repository                                                          */
/* ------------------------------------------------------------------ */

@Injectable()
export class KeranjangRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** Keranjang AKTIF milik member/perangkat (uq partial hidup — 0..1 baris). */
  async keranjangAktif(exec: Db | Tx, idEcomMember: number | null, sesiRef: string | null): Promise<KeranjangRow | null> {
    const where =
      idEcomMember != null
        ? and(isNull(ecomKeranjang.deletedAt), eq(ecomKeranjang.idEcomMember, idEcomMember), eq(ecomKeranjang.status, "AKTIF"))
        : and(isNull(ecomKeranjang.deletedAt), eq(ecomKeranjang.sesiRef, sesiRef ?? ""), eq(ecomKeranjang.status, "AKTIF"));
    const [row] = await exec.select().from(ecomKeranjang).where(where).limit(1);
    return row ?? null;
  }

  /** Keranjang hidup by id (termasuk status DIPESAN dsb.). */
  async keranjangById(exec: Db | Tx, id: number): Promise<KeranjangRow | null> {
    const [row] = await exec
      .select()
      .from(ecomKeranjang)
      .where(and(isNull(ecomKeranjang.deletedAt), eq(ecomKeranjang.id, id)))
      .limit(1);
    return row ?? null;
  }

  /** Assert keranjang milik pemilik & AKTIF (ECOM-006/BR03) — kunci utk update. */
  async assertKeranjangAktif(
    exec: Db | Tx,
    idEcomMember: number | null,
    sesiRef: string | null,
    kunci: boolean,
  ): Promise<KeranjangRow> {
    const where =
      idEcomMember != null
        ? and(isNull(ecomKeranjang.deletedAt), eq(ecomKeranjang.idEcomMember, idEcomMember), eq(ecomKeranjang.status, "AKTIF"))
        : and(isNull(ecomKeranjang.deletedAt), eq(ecomKeranjang.sesiRef, sesiRef ?? ""), eq(ecomKeranjang.status, "AKTIF"));
    const q = exec.select().from(ecomKeranjang).where(where).limit(1);
    const [row] = kunci ? await q.for("update") : await q;
    if (!row) {
      throw errKeranjangTidakAktif("belum ada keranjang aktif — tambah produk dahulu.");
    }
    return row;
  }

  /** Insert keranjang (pemilik member ATAU tamu; entity_id dibangun service). */
  async insertKeranjang(exec: Db | Tx, values: KeranjangBaru): Promise<KeranjangRow> {
    const [row] = await exec.insert(ecomKeranjang).values(values).returning();
    return row;
  }

  /** Update keranjang by id (status/subtotal/diskon/hold). */
  async updateKeranjang(exec: Db | Tx, id: number, set: KeranjangUbahSet): Promise<KeranjangRow> {
    const [row] = await exec
      .update(ecomKeranjang)
      .set(set)
      .where(and(isNull(ecomKeranjang.deletedAt), eq(ecomKeranjang.id, id)))
      .returning();
    if (!row) throw errTidakAdaData(`Keranjang id ${id} tidak ditemukan.`);
    return row;
  }

  /** Item keranjang hidup satu keranjang + join katalog + berat master INV. */
  async itemsKeranjang(exec: Db | Tx, idKeranjang: number): Promise<ItemJoin[]> {
    const rows = await exec
      .select({
        i: ecomKeranjangItem,
        slug: ecomKatalogOnline.slug,
        judul: ecomKatalogOnline.judul,
        fileEntityId: coreFiles.entityId,
        beratGram: invProduk.beratGram,
      })
      .from(ecomKeranjangItem)
      .leftJoin(ecomKatalogOnline, eq(ecomKatalogOnline.id, ecomKeranjangItem.idEcomKatalogOnline))
      // Berat per SKU: FK item langsung, fallback FK katalog (item tanpa SKU eksplisit).
      .leftJoin(
        invProduk,
        or(
          eq(invProduk.id, ecomKeranjangItem.idInvProduk),
          and(isNull(ecomKeranjangItem.idInvProduk), eq(invProduk.id, ecomKatalogOnline.idInvProduk)),
        ),
      )
      .leftJoin(coreFiles, eq(coreFiles.id, ecomKatalogOnline.idCoreFiles))
      .where(and(isNull(ecomKeranjangItem.deletedAt), eq(ecomKeranjangItem.idEcomKeranjang, idKeranjang)))
      .orderBy(ecomKeranjangItem.id);
    return rows;
  }

  /** Baris item hidup tertentu (by id + keranjang — milik BR03). */
  async itemById(exec: Db | Tx, idKeranjang: number, idItem: number): Promise<KeranjangItemRow | null> {
    const [row] = await exec
      .select()
      .from(ecomKeranjangItem)
      .where(
        and(
          isNull(ecomKeranjangItem.deletedAt),
          eq(ecomKeranjangItem.idEcomKeranjang, idKeranjang),
          eq(ecomKeranjangItem.id, idItem),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  /** Insert item (qty/harga snapshot; uq hidup anti duplikat — service merge). */
  async insertItem(exec: Db | Tx, values: KeranjangItemBaru): Promise<KeranjangItemRow> {
    const [row] = await exec.insert(ecomKeranjangItem).values(values).returning();
    return row;
  }

  /** Update item qty/subtotal by id. */
  async updateItem(exec: Db | Tx, idItem: number, set: Partial<typeof ecomKeranjangItem.$inferInsert>): Promise<KeranjangItemRow> {
    const [row] = await exec
      .update(ecomKeranjangItem)
      .set(set)
      .where(and(isNull(ecomKeranjangItem.deletedAt), eq(ecomKeranjangItem.id, idItem)))
      .returning();
    if (!row) throw errTidakAdaData(`Item keranjang id ${idItem} tidak ditemukan.`);
    return row;
  }

  /** Soft-delete item by id. */
  async hapusItem(exec: Db | Tx, idItem: number): Promise<void> {
    await exec
      .update(ecomKeranjangItem)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(and(isNull(ecomKeranjangItem.deletedAt), eq(ecomKeranjangItem.id, idItem)));
  }

  /**
   * Sweep keranjang hold berakhir (CFG-ECOM-10): kosong → KADALUARSA
   * (terminal); isi masih ada → lepas hold (bisa di-checkout ulang).
   */
  async sweepHoldBerakhir(exec: Db | Tx, sekarang: Date, limit: number): Promise<number> {
    const rows = await exec
      .select({ id: ecomKeranjang.id, version: ecomKeranjang.version })
      .from(ecomKeranjang)
      .where(
        and(
          isNull(ecomKeranjang.deletedAt),
          eq(ecomKeranjang.status, "AKTIF"),
          isNotNull(ecomKeranjang.holdBerakhirAt),
          lte(ecomKeranjang.holdBerakhirAt, sekarang),
        ),
      )
      .limit(limit);
    let jumlah = 0;
    for (const k of rows) {
      const items = await this.itemsKeranjang(exec, k.id);
      if (items.length === 0) {
        await this.updateKeranjang(exec, k.id, { status: "KADALUARSA", version: k.version + 1, updatedAt: sekarang });
        jumlah += 1;
      } else {
        await this.updateKeranjang(exec, k.id, { holdBerakhirAt: null, version: k.version + 1, updatedAt: sekarang });
      }
    }
    return jumlah;
  }

  /** Recompute subtotal header dari items hidup (ECOM-BR05 cache server-side). */
  async recomputeSubtotal(exec: Db | Tx, idKeranjang: number): Promise<number> {
    const [row] = await exec
      .select({ total: sql<string>`COALESCE(SUM(${ecomKeranjangItem.subtotal}), 0)` })
      .from(ecomKeranjangItem)
      .where(and(isNull(ecomKeranjangItem.deletedAt), eq(ecomKeranjangItem.idEcomKeranjang, idKeranjang)));
    return Number(row?.total ?? 0);
  }

  /** View keranjang penuh (items + kupon) — satu panggilan render. */
  async view(exec: Db | Tx, row: KeranjangRow): Promise<EcomKeranjangView> {
    const items = await this.itemsKeranjang(exec, row.id);
    const kupon = row.idEcomKupon != null
      ? (await exec
          .select({ kode: ecomKupon.kode })
          .from(ecomKupon)
          .where(eq(ecomKupon.id, row.idEcomKupon))
          .limit(1))[0]?.kode ?? null
      : null;
    return toKeranjangView(row, items, kupon);
  }

  /** Id entity natural baru (helper service). */
  entityId(): string {
    return newEntityId();
  }

  /** Mapper view eksplisit (dipakai service render setelah mutasi). */
  mapView(exec: Db | Tx, row: KeranjangRow, stokTersediaById: Map<number, number | null> = new Map()): Promise<EcomKeranjangView> {
    return this.mapViewInternal(exec, row, stokTersediaById);
  }

  private async mapViewInternal(exec: Db | Tx, row: KeranjangRow, stok: Map<number, number | null>): Promise<EcomKeranjangView> {
    const view = await this.view(exec, row);
    if (stok.size > 0) {
      view.items = view.items.map((it) => ({ ...it, stokTersedia: stok.get(it.id) ?? it.stokTersedia }));
    }
    return view;
  }
}
