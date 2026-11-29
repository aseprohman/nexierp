/**
 * PenyesuaianRepository — SATU-SATUNYA pengguna schema Drizzle fitur
 * PENYESUAIAN STOK modul INV (INV-F08/F12 — dokumen penyesuaian/cycle count/
 * scrap): `inv_penyesuaian_stok` + `inv_penyesuaian_stok_items` (CRUD +
 * REPLACE items satu UoW), posting `inv_gerakan_header`/`inv_gerakan_stok`
 * (konvensi lokasi ADJ-VIRTUAL — kode lokasi dikirim pemanggil), lapisan FIFO
 * `inv_lapisan_biaya` (D-27: plus melahirkan lapisan, minus konsumsi tertua —
 * SELECT … FOR UPDATE), master gudang/produk/kategori/kemasan/lokasi/lot/unit
 * (snapshot & resolusi barcode D-37) dan `core_users` (penyusun/penyetuju).
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama (mutasi: repo + audit + outbox dalam SATU
 * tx) atau `this.db` untuk baca non-transaksi. Nilai INSERT/UPDATE (kolom
 * bisnis — status transisi, version +1, snapshot nama produk, otoritas
 * konversi kemasan ddl/54, dsb.) dibangun service; query verbatim dari
 * operasi/penyesuaian.service.ts + mapping BARIS → VIEW (kontrak VIEW =
 * `@nexierp/schemas` inv/views) di sini.
 *
 * Tidak ikut pindah ke repo (milik service):
 *  - `withTransaction` (5× alur mutasi — orkestrasi UoW + audit + outbox
 *    M16 + numbering + config CFG-INV-08/09);
 *  - `KODE_LOKASI_ADJ` — tetap di service (konvensi seed + pesan error
 *    INV-006); repo menerima kode lokasi sebagai parameter
 *    (`findLokasiHidupByKode`);
 *  - fungsi murni domain (`hitungSelisih`, `lewatiAmbangApproval` dari
 *    `@nexierp/schemas`; `konsumsiLapisanFifo`/`nilaiPersatuanFifo` —
 *    valuasi; `recomputeSaldoStok`) dan pemetaan 409 ck_inv_saldo_on_hand;
 *  - otoritas konversi kemasan & validasi sisipItems (bisnis) — repo hanya
 *    menyediakan query master + insert baris per item.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq, ilike, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import {
  buildPage,
  DomainError,
  drizzlePageBounds,
  PageRequest,
  type Page,
  type SortColumnMap,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { coreUsers } from "@/core/database/schema/core";
import {
  invGerakanHeader,
  invGerakanStok,
  invGudang,
  invKategoriProduk,
  invKemasan,
  invLapisanBiaya,
  invLokasiStok,
  invLotSerial,
  invPenyesuaianStok,
  invPenyesuaianStokItems,
  invProduk,
  invUnitUkur,
} from "@/core/database/schema/inv";
import type { Db, Tx } from "@/core/database/unit-of-work";
import {
  KODE_ERROR_INV,
  type PenyesuaianView,
  type ProdukLookupView,
} from "@nexierp/schemas";

import { angka, isoRequired } from "@/modules/inv/shared/inv.views";

/* ------------------------------------------------------------------ */
/* Tipe baris & input (dipakai service via type import)                */
/* ------------------------------------------------------------------ */

/** Baris mentah inv_penyesuaian_stok (header dokumen). */
export type InvPenyesuaianStokRow = typeof invPenyesuaianStok.$inferSelect;
/** Baris mentah inv_penyesuaian_stok_items (snapshot beku). */
export type InvPenyesuaianItemsRow = typeof invPenyesuaianStokItems.$inferSelect;
/** Baris mentah inv_gudang. */
export type InvGudangRow = typeof invGudang.$inferSelect;
/** Baris mentah inv_lokasi_stok (lokasi ADJ-VIRTUAL posting). */
export type InvLokasiStokRow = typeof invLokasiStok.$inferSelect;
/** Baris mentah inv_gerakan_header (posting PENYESUAIAN SELESAI). */
export type InvGerakanHeaderRow = typeof invGerakanHeader.$inferSelect;
/** Baris mentah inv_gerakan_stok (posting per item). */
export type InvGerakanStokRow = typeof invGerakanStok.$inferSelect;
/** Baris mentah inv_lapisan_biaya (FIFO D-27). */
export type InvLapisanBiayaRow = typeof invLapisanBiaya.$inferSelect;

/** Nilai insert inv_penyesuaian_stok (dibangun service — DRAFT/kode/aktor di sana). */
export type InvPenyesuaianStokBaru = typeof invPenyesuaianStok.$inferInsert;
/** Nilai update inv_penyesuaian_stok (set parsial dibangun service — status/version/alasan). */
export type InvPenyesuaianStokUbahSet = Partial<typeof invPenyesuaianStok.$inferInsert>;
/** Nilai insert inv_penyesuaian_stok_items (dibangun service — entityId + snapshot). */
export type InvPenyesuaianItemsBaru = typeof invPenyesuaianStokItems.$inferInsert;
/** Nilai insert inv_gerakan_header (dibangun service — jenisSumber ADJ di sana). */
export type InvGerakanHeaderBaru = typeof invGerakanHeader.$inferInsert;
/** Nilai insert inv_gerakan_stok (dibangun service — pasangan lokasi ADJ per baris). */
export type InvGerakanStokBaru = typeof invGerakanStok.$inferInsert;
/** Nilai insert inv_lapisan_biaya (dibangun service — biaya fallback harga_biaya di sana). */
export type InvLapisanBiayaBaru = typeof invLapisanBiaya.$inferInsert;

/** Kemasan ringkas pemilik faktor konversi (sisipItems — hidup saja). */
export type KemasanRingkasRow = {
  id: number;
  kode: string;
  idInvProduk: number;
  idInvUnitUkur: number;
  qtyIsi: number;
};

/** Referensi valuasi produk (kategori FIFO? + fallback harga_biaya) — catatLapisanFifo. */
export type RefValuasiProdukRow = {
  metode: (typeof invKategoriProduk.metodeValuasi.enumValues)[number];
  hargaBiaya: string | null;
};

/** Baris mentah lookup produk barcode (produkSelectColumns + saldo on-hand agregat). */
type ProdukBarcodeRawRow = {
  id: number;
  kodeProduk: string;
  nama: string;
  tipe: (typeof invProduk.tipe.enumValues)[number];
  idInvProdukInduk: number | null;
  idInvUnitUkur: number;
  kodeUnit: string;
  hargaJual: string | null;
  saldoOnHand: number;
};

/** Hasil resolusi barcode LOT — produk terpetakan + metadata lot. */
export type LotBarcodeRow = {
  produk: ProdukLookupView;
  lotId: number;
  lotKode: string;
  lotStatus: (typeof invLotSerial.status.enumValues)[number];
  lotSaldo: number;
};

/** Hasil resolusi barcode KEMASAN — produk terpetakan + metadata kemasan. */
export type KemasanBarcodeRow = {
  produk: ProdukLookupView;
  kemasanId: number;
  kemasanKode: string;
  kemasanNama: string;
  kemasanIsi: number;
  idInvUnitUkur: number;
  kodeUnit: string;
};

/* ------------------------------------------------------------------ */
/* Alias tabel & select bersama (pindah dari service — level modul)    */
/* ------------------------------------------------------------------ */

const gudangRef = alias(invGudang, "gudang_ref");
const penyusunRef = alias(coreUsers, "penyusun");
const penyetujuRef = alias(coreUsers, "penyetuju");

/** Kolom lookup produk + saldo on-hand agregat (resolusi barcode D-37). */
const produkSelectColumns = {
  id: invProduk.id,
  kodeProduk: invProduk.kodeProduk,
  nama: invProduk.nama,
  tipe: invProduk.tipe,
  idInvProdukInduk: invProduk.idInvProdukInduk,
  idInvUnitUkur: invProduk.idInvUnitUkur,
  kodeUnit: invUnitUkur.kode,
  hargaJual: invProduk.hargaJual,
  saldoOnHand: sql<number>`(
    SELECT COALESCE(SUM(s.qty_on_hand), 0)::int
    FROM inv_saldo_stok s
    WHERE s.id_inv_produk = ${invProduk.id} AND s.deleted_at IS NULL
  )`,
};

/* ------------------------------------------------------------------ */
/* Mapper baris → view                                                 */
/* ------------------------------------------------------------------ */

/** Mapper baris lookup produk → ProdukLookupView (harga numeric → number). */
function toProdukLookup(r: ProdukBarcodeRawRow): ProdukLookupView {
  return {
    id: r.id,
    kodeProduk: r.kodeProduk,
    nama: r.nama,
    tipe: r.tipe,
    idInvProdukInduk: r.idInvProdukInduk,
    idInvUnitUkur: r.idInvUnitUkur,
    kodeUnit: r.kodeUnit,
    hargaJual: r.hargaJual != null ? Number(r.hargaJual) : null,
    saldoOnHand: r.saldoOnHand,
  };
}

@Injectable()
export class PenyesuaianRepository {
  /** Whitelist kolom sort list penyesuaian (default -id). */
  private static readonly SORT_COLUMNS: SortColumnMap = {
    kode: invPenyesuaianStok.kode,
    tanggal_dokumen: invPenyesuaianStok.tanggalDokumen,
    created_at: invPenyesuaianStok.createdAt,
    createdAt: invPenyesuaianStok.createdAt,
    updatedAt: invPenyesuaianStok.updatedAt,
  };

  constructor(@Inject(DB) private readonly db: Db) {}

  /** Cache referensi sementara per instance (kode produk/lot/lokasi/unit/kemasan). */
  private kodeProdukCache = new Map<number, string>();
  private kodeLotCache = new Map<number, string>();
  private kodeLokasiCache = new Map<number, string>();
  private kodeUnitCache = new Map<number, string>();
  private kodeKemasanCache = new Map<number, string>();

  /* ================================================================ */
  /* Baca — list / detail                                             */
  /* ================================================================ */

  /**
   * Daftar penyesuaian paging (filter[status|jenis|search]) — header + items
   * (kelompok kecil) + kode gudang & nama penyusun/penyetuju. Query verbatim
   * PenyesuaianService.list.
   */
  async listPenyesuaian(exec: Db | Tx, query: unknown): Promise<Page<PenyesuaianView>> {
    const req = PageRequest.fromQuery(query);
    const status = req.filters["status"] || undefined;
    const jenis = req.filters["jenis"] || undefined;
    const search = req.filters["search"] || undefined;

    const where = and(
      isNull(invPenyesuaianStok.deletedAt),
      status
        ? eq(
            invPenyesuaianStok.status,
            status as (typeof invPenyesuaianStok.status.enumValues)[number],
          )
        : undefined,
      jenis
        ? eq(
            invPenyesuaianStok.jenis,
            jenis as (typeof invPenyesuaianStok.jenis.enumValues)[number],
          )
        : undefined,
      search ? ilike(invPenyesuaianStok.kode, `%${search}%`) : undefined,
    );

    const bounds = drizzlePageBounds(req, PenyesuaianRepository.SORT_COLUMNS);

    const rows = await exec
      .select({
        h: invPenyesuaianStok,
        kodeGudang: gudangRef.kode,
        namaGudang: gudangRef.nama,
        namaPenyusun: penyusunRef.username,
        namaPenyetuju: penyetujuRef.username,
      })
      .from(invPenyesuaianStok)
      .innerJoin(gudangRef, eq(gudangRef.id, invPenyesuaianStok.idInvGudang))
      .leftJoin(penyusunRef, eq(penyusunRef.id, invPenyesuaianStok.idCoreUsersPenyusun))
      .leftJoin(penyetujuRef, eq(penyetujuRef.id, invPenyesuaianStok.idCoreUsersPenyetuju))
      .where(where)
      .orderBy(...(bounds.orderBy.length > 0 ? bounds.orderBy : [desc(invPenyesuaianStok.id)]))
      .limit(bounds.limit)
      .offset(bounds.offset);

    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invPenyesuaianStok)
      .where(where);

    const headerIds = rows.map((r) => r.h.id);
    const itemMap = await this.muatItems(exec, headerIds);
    const data = rows.map((r) => this.toView(r.h, itemMap.get(r.h.id) ?? [], r));
    return buildPage<PenyesuaianView>(data, totals?.total ?? 0, req);
  }

  /**
   * Muat SATU penyesuaian lewat executor tertentu — WAJIB tx pada jalur
   * mutasi (baris baru belum terlihat dari this.db sebelum commit); 404
   * INV-018 bila absen/terhapus. Verbatim PenyesuaianService.muatSatu.
   */
  async muatSatu(exec: Db | Tx, id: number): Promise<PenyesuaianView> {
    const [row] = await exec
      .select({
        h: invPenyesuaianStok,
        kodeGudang: gudangRef.kode,
        namaGudang: gudangRef.nama,
        namaPenyusun: penyusunRef.username,
        namaPenyetuju: penyetujuRef.username,
      })
      .from(invPenyesuaianStok)
      .innerJoin(gudangRef, eq(gudangRef.id, invPenyesuaianStok.idInvGudang))
      .leftJoin(penyusunRef, eq(penyusunRef.id, invPenyesuaianStok.idCoreUsersPenyusun))
      .leftJoin(penyetujuRef, eq(penyetujuRef.id, invPenyesuaianStok.idCoreUsersPenyetuju))
      .where(and(eq(invPenyesuaianStok.id, id), isNull(invPenyesuaianStok.deletedAt)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(
        `Penyesuaian id ${id} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    const itemMap = await this.muatItems(exec, [id]);
    return this.toView(row.h, itemMap.get(id) ?? [], row);
  }

  /** Header penyesuaian hidup wajib ada — fail 404 INV (verbatim assertAda). */
  async assertPenyesuaianById(exec: Db | Tx, id: number): Promise<InvPenyesuaianStokRow> {
    const [row] = await exec
      .select()
      .from(invPenyesuaianStok)
      .where(and(eq(invPenyesuaianStok.id, id), isNull(invPenyesuaianStok.deletedAt)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(
        `Penyesuaian id ${id} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  /**
   * Muat items untuk sekumpulan header + isi cache kode referensi (bahan
   * mapper view; cache instance di repo ini). Verbatim PenyesuaianService.muatItems.
   */
  async muatItems(exec: Db | Tx, headerIds: number[]): Promise<Map<number, InvPenyesuaianItemsRow[]>> {
    const map = new Map<number, InvPenyesuaianItemsRow[]>();
    if (headerIds.length === 0) return map;
    const rows = await exec
      .select()
      .from(invPenyesuaianStokItems)
      .where(
        and(
          inArray(invPenyesuaianStokItems.idInvPenyesuaianStok, headerIds),
          isNull(invPenyesuaianStokItems.deletedAt),
        ),
      )
      .orderBy(asc(invPenyesuaianStokItems.id));
    for (const r of rows) {
      const list = map.get(r.idInvPenyesuaianStok) ?? [];
      list.push(r);
      map.set(r.idInvPenyesuaianStok, list);
    }
    // Isi cache kode referensi utk mapper view (produk/lot/lokasi/unit/kemasan).
    const produkIds = [...new Set(rows.map((r) => r.idInvProduk))];
    const lotIds = [...new Set(rows.map((r) => r.idInvLotSerial).filter((x): x is number => x != null))];
    const lokasiIds = [...new Set(rows.map((r) => r.idInvLokasiStok))];
    const unitIds = [...new Set(rows.map((r) => r.idInvUnitUkur))];
    const kemasanIds = [...new Set(rows.map((r) => r.idInvKemasan).filter((x): x is number => x != null))];
    if (produkIds.length > 0) {
      const pr = await exec
        .select({ id: invProduk.id, kode: invProduk.kodeProduk })
        .from(invProduk)
        .where(inArray(invProduk.id, produkIds));
      this.kodeProdukCache = new Map(pr.map((p) => [p.id, p.kode]));
    }
    if (lotIds.length > 0) {
      const lr = await exec
        .select({ id: invLotSerial.id, kode: invLotSerial.kode })
        .from(invLotSerial)
        .where(inArray(invLotSerial.id, lotIds));
      this.kodeLotCache = new Map(lr.map((l) => [l.id, l.kode]));
    }
    if (lokasiIds.length > 0) {
      const lk = await exec
        .select({ id: invLokasiStok.id, kode: invLokasiStok.kode })
        .from(invLokasiStok)
        .where(inArray(invLokasiStok.id, lokasiIds));
      this.kodeLokasiCache = new Map(lk.map((l) => [l.id, l.kode]));
    }
    if (unitIds.length > 0) {
      const ur = await exec
        .select({ id: invUnitUkur.id, kode: invUnitUkur.kode })
        .from(invUnitUkur)
        .where(inArray(invUnitUkur.id, unitIds));
      this.kodeUnitCache = new Map(ur.map((u) => [u.id, u.kode]));
    }
    if (kemasanIds.length > 0) {
      const kr = await exec
        .select({ id: invKemasan.id, kode: invKemasan.kode })
        .from(invKemasan)
        .where(inArray(invKemasan.id, kemasanIds));
      this.kodeKemasanCache = new Map(kr.map((k) => [k.id, k.kode]));
    }
    return map;
  }

  /** Gudang hidup by id (validasi create draft) — null bila absen/terhapus. */
  async findGudangHidupById(exec: Db | Tx, id: number): Promise<InvGudangRow | null> {
    const [gudang] = await exec
      .select()
      .from(invGudang)
      .where(and(eq(invGudang.id, id), isNull(invGudang.deletedAt)))
      .limit(1);
    return gudang ?? null;
  }

  /* ================================================================ */
  /* Master pendukung sisipItems                                      */
  /* ================================================================ */

  /** Produk hidup by set id (id/nama/unit dasar) — snapshot & validasi kemasan. */
  async listProdukDenganUnitHidupByIds(
    exec: Db | Tx,
    ids: number[],
  ): Promise<{ id: number; nama: string; idInvUnitUkur: number }[]> {
    return exec
      .select({ id: invProduk.id, nama: invProduk.nama, idInvUnitUkur: invProduk.idInvUnitUkur })
      .from(invProduk)
      .where(and(inArray(invProduk.id, ids), isNull(invProduk.deletedAt)));
  }

  /** Master kemasan pemilik faktor konversi by set id (hidup saja — ddl/54). */
  async listKemasanHidupByIds(exec: Db | Tx, ids: number[]): Promise<KemasanRingkasRow[]> {
    return exec
      .select({
        id: invKemasan.id,
        kode: invKemasan.kode,
        idInvProduk: invKemasan.idInvProduk,
        idInvUnitUkur: invKemasan.idInvUnitUkur,
        qtyIsi: invKemasan.qtyIsi,
      })
      .from(invKemasan)
      .where(and(inArray(invKemasan.id, ids), isNull(invKemasan.deletedAt)));
  }

  /* ================================================================ */
  /* Tulis — dokumen / items                                          */
  /* ================================================================ */

  /** Insert penyesuaian DRAFT (nilai dibangun service) → baris lengkap. */
  async insertPenyesuaian(
    exec: Db | Tx,
    nilai: InvPenyesuaianStokBaru,
  ): Promise<InvPenyesuaianStokRow> {
    const [row] = await exec.insert(invPenyesuaianStok).values(nilai).returning();
    return row;
  }

  /** Update penyesuaian by id — set dibangun pemanggil (transisi status/version). */
  async updatePenyesuaianById(
    exec: Db | Tx,
    id: number,
    set: InvPenyesuaianStokUbahSet,
  ): Promise<void> {
    await exec.update(invPenyesuaianStok).set(set).where(eq(invPenyesuaianStok.id, id));
  }

  /** Soft delete SEMUA items hidup header (langkah REPLACE draft). */
  async softDeleteItemsHidupByHeader(exec: Db | Tx, idHeader: number): Promise<void> {
    await exec
      .update(invPenyesuaianStokItems)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(
        and(
          eq(invPenyesuaianStokItems.idInvPenyesuaianStok, idHeader),
          isNull(invPenyesuaianStokItems.deletedAt),
        ),
      );
  }

  /**
   * Sisip SATU baris item (nilai + snapshot nama dibangun service — otoritas
   * konversi kemasan ddl/54 dihitung di sana). Verbatim sisipItems (insert
   * per baris di dalam loop).
   */
  async insertItem(exec: Db | Tx, nilai: InvPenyesuaianItemsBaru): Promise<void> {
    await exec.insert(invPenyesuaianStokItems).values(nilai);
  }

  /* ================================================================ */
  /* Posting gerakan PENYESUAIAN + lapisan FIFO (D-27)                */
  /* ================================================================ */

  /** Lokasi hidup by kode (konvensi ADJ-VIRTUAL — kode dikirim pemanggil). */
  async findLokasiHidupByKode(exec: Db | Tx, kode: string): Promise<InvLokasiStokRow | null> {
    const [lokasi] = await exec
      .select()
      .from(invLokasiStok)
      .where(and(eq(invLokasiStok.kode, kode), isNull(invLokasiStok.deletedAt)))
      .limit(1);
    return lokasi ?? null;
  }

  /** Gerakan hidup by entity_id_sumber (pre-check idempoten posting ADJ). */
  async muatGerakanSumber(
    exec: Db | Tx,
    entityIdSumber: string,
  ): Promise<InvGerakanHeaderRow | null> {
    const [row] = await exec
      .select()
      .from(invGerakanHeader)
      .where(
        and(
          eq(invGerakanHeader.entityIdSumber, entityIdSumber),
          isNull(invGerakanHeader.deletedAt),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  /**
   * Insert HEADER gerakan PENYESUAIAN (status SELESAI; sekali per dokumen).
   * Idempoten (RF2): entity_id_sumber = entity dokumen — satu dokumen ADJ =
   * satu header; nomor unik via uq_inv_gerakan_header_nomor (backstop race).
   */
  async insertGerakanHeader(
    exec: Db | Tx,
    nilai: InvGerakanHeaderBaru,
  ): Promise<InvGerakanHeaderRow> {
    const [row] = await exec.insert(invGerakanHeader).values(nilai).returning();
    return row;
  }

  /**
   * Insert gerakan per item selisih ≠ 0 (override lokasi per baris D-48) →
   * baris lengkap. Idempoten (RF2): entity_id_sumber = {entity dokumen}:{itemId}
   * per item — unik via uq_inv_gerakan_idempoten.
   */
  async insertGerakanStok(exec: Db | Tx, nilai: InvGerakanStokBaru): Promise<InvGerakanStokRow> {
    const [row] = await exec.insert(invGerakanStok).values(nilai).returning();
    return row;
  }

  /**
   * Referensi valuasi produk (metode kategori + fallback harga_biaya) —
   * hanya produk kategori FIFO diproses catatLapisanFifo. Verbatim
   * PenyesuaianService.catatLapisanFifo (lookup).
   */
  async findRefValuasiProduk(exec: Db | Tx, idProduk: number): Promise<RefValuasiProdukRow | null> {
    const [ref] = await exec
      .select({ metode: invKategoriProduk.metodeValuasi, hargaBiaya: invProduk.hargaBiaya })
      .from(invProduk)
      .innerJoin(invKategoriProduk, eq(invKategoriProduk.id, invProduk.idInvKategoriProduk))
      .where(and(eq(invProduk.id, idProduk), isNull(invProduk.deletedAt)))
      .limit(1);
    return ref ?? null;
  }

  /** INSERT lapisan biaya (penyesuaian-plus melahirkan lapisan — nomor ADJ). */
  async insertLapisanBiaya(exec: Db | Tx, nilai: InvLapisanBiayaBaru): Promise<void> {
    await exec.insert(invLapisanBiaya).values(nilai);
  }

  /**
   * Lapisan FIFO terbuka (qtyTerpakai < qtyMasuk) produk/lot — TERLAMA dulu,
   * SELECT … FOR UPDATE (konsumsi tertua D-27; lot dicocokkan bila item
   * berlot, tanpa lot → lapisan tanpa lot). Verbatim catatLapisanFifo (minus).
   */
  async listLapisanFifoTerbuka(
    exec: Db | Tx,
    idProduk: number,
    idLot: number | null,
  ): Promise<InvLapisanBiayaRow[]> {
    return exec
      .select()
      .from(invLapisanBiaya)
      .where(
        and(
          eq(invLapisanBiaya.idInvProduk, idProduk),
          idLot != null
            ? eq(invLapisanBiaya.idInvLotSerial, idLot)
            : isNull(invLapisanBiaya.idInvLotSerial),
          isNull(invLapisanBiaya.deletedAt),
          sql`${invLapisanBiaya.qtyTerpakai} < ${invLapisanBiaya.qtyMasuk}`,
        ),
      )
      .orderBy(asc(invLapisanBiaya.tanggalMasuk), asc(invLapisanBiaya.id))
      .for("update");
  }

  /** Konsumsi lapisan FIFO — tambah qtyTerpakai + version (id lapisan hasil konsumsi). */
  async tambahQtyTerpakaiLapisan(exec: Db | Tx, idLapisan: number, qty: number): Promise<void> {
    await exec
      .update(invLapisanBiaya)
      .set({
        qtyTerpakai: sql`${invLapisanBiaya.qtyTerpakai} + ${qty}`,
        version: sql`${invLapisanBiaya.version} + 1`,
        updatedAt: new Date(),
      })
      .where(and(eq(invLapisanBiaya.id, idLapisan), isNull(invLapisanBiaya.deletedAt)));
  }

  /** Nilai gerakan minus = rata-rata tertimbang lapisan (dihitung service, D-27). */
  async setNilaiPersatuanGerakan(exec: Db | Tx, idGerakan: number, nilai: string): Promise<void> {
    await exec
      .update(invGerakanStok)
      .set({ nilaiPersatuan: nilai })
      .where(eq(invGerakanStok.id, idGerakan));
  }

  /* ================================================================ */
  /* Mapper header + items → PenyesuaianView (kunci cermin views.ts)  */
  /* ================================================================ */

  /** Mapper header + items + referensi join → PenyesuaianView. */
  private toView(
    header: InvPenyesuaianStokRow,
    items: InvPenyesuaianItemsRow[],
    ref: { kodeGudang: string; namaGudang: string; namaPenyusun: string | null; namaPenyetuju: string | null },
  ): PenyesuaianView {
    const produkIds = [...new Set(items.map((i) => i.idInvProduk))];
    const lotIds = items.map((i) => i.idInvLotSerial).filter((x): x is number => x != null);
    return {
      id: header.id,
      kode: header.kode,
      jenis: header.jenis,
      status: header.status,
      idInvGudang: header.idInvGudang,
      kodeGudang: ref.kodeGudang,
      namaGudang: ref.namaGudang,
      tanggalDokumen: isoRequired(header.tanggalDokumen),
      namaPenyusun: ref.namaPenyusun ?? null,
      namaPenyetuju: ref.namaPenyetuju ?? null,
      alasan: header.alasan,
      // Gap kontrak: kolom alasan_keputusan tidak ada di DDL — jejak
      // keputusan (tolak/batal) menempati kolom `alasan` yang sama.
      alasanKeputusan:
        header.status === "DITOLAK" || header.status === "DIBATALKAN"
          ? header.alasan
          : null,
      items: items.map((i) => ({
        id: i.id,
        idInvProduk: i.idInvProduk,
        kodeProduk: this.kodeProdukCache.get(i.idInvProduk) ?? "",
        namaProduk: i.namaProduk,
        idInvLotSerial: i.idInvLotSerial,
        kodeLot: i.idInvLotSerial ? (this.kodeLotCache.get(i.idInvLotSerial) ?? null) : null,
        idInvLokasiStok: i.idInvLokasiStok,
        kodeLokasi: this.kodeLokasiCache.get(i.idInvLokasiStok) ?? "",
        idInvUnitUkur: i.idInvUnitUkur,
        kodeUnit: this.kodeUnitCache.get(i.idInvUnitUkur) ?? "",
        idInvKemasan: i.idInvKemasan,
        kodeKemasan: i.idInvKemasan ? (this.kodeKemasanCache.get(i.idInvKemasan) ?? null) : null,
        isiPerKemasan: i.isiPerKemasan,
        qtySistem: i.qtySistem,
        qtyHitung: i.qtyHitung,
        qtySelisih: i.qtySelisih,
        biayaSatuan: angka(i.biayaSatuan),
        nilaiSelisih: i.qtySelisih * Number(i.biayaSatuan ?? 0),
      })),
      totalNilaiSelisih: items.reduce(
        (a, i) => a + i.qtySelisih * Number(i.biayaSatuan ?? 0),
        0,
      ),
      version: header.version,
      createdAt: isoRequired(header.createdAt),
      updatedAt: isoRequired(header.updatedAt),
    };
  }

  /* ================================================================ */
  /* Resolver barcode terpadu (D-37) — mode entri scanner              */
  /* ================================================================ */

  /**
   * Resolve barcode → PRODUK (kartu induk; hidup, soft-delete-aware).
   * Verbatim PenyesuaianService.resolveBarcode (cabang 1).
   */
  async findProdukByBarcode(exec: Db | Tx, kode: string): Promise<ProdukLookupView | null> {
    const [produkRow] = await exec
      .select(produkSelectColumns)
      .from(invProduk)
      .innerJoin(invUnitUkur, eq(invUnitUkur.id, invProduk.idInvUnitUkur))
      .where(and(eq(invProduk.barcode, kode), isNull(invProduk.deletedAt)))
      .limit(1);
    return produkRow ? toProdukLookup(produkRow) : null;
  }

  /**
   * Resolve barcode → LOT/serial (+ saldo lot hidup; produk nonaktif tetap
   * cocok demi opname baris lama). Verbatim resolveBarcode (cabang 2).
   */
  async findLotByBarcode(exec: Db | Tx, kode: string): Promise<LotBarcodeRow | null> {
    const [lotRow] = await exec
      .select({
        ...produkSelectColumns,
        lotId: invLotSerial.id,
        lotKode: invLotSerial.kode,
        lotStatus: invLotSerial.status,
        lotSaldo: sql<number>`(
          SELECT COALESCE(SUM(s.qty_on_hand), 0)::int
          FROM inv_saldo_stok s
          WHERE s.id_inv_lot_serial = ${invLotSerial.id} AND s.deleted_at IS NULL
        )`,
      })
      .from(invLotSerial)
      .innerJoin(invProduk, eq(invProduk.id, invLotSerial.idInvProduk))
      .innerJoin(invUnitUkur, eq(invUnitUkur.id, invProduk.idInvUnitUkur))
      .where(and(eq(invLotSerial.barcode, kode), isNull(invLotSerial.deletedAt)))
      .limit(1);
    if (!lotRow) return null;
    return {
      produk: toProdukLookup(lotRow),
      lotId: lotRow.lotId,
      lotKode: lotRow.lotKode,
      lotStatus: lotRow.lotStatus,
      lotSaldo: lotRow.lotSaldo,
    };
  }

  /**
   * Resolve barcode → KEMASAN (unit isi = unit dasar produk, ddl/54).
   * Verbatim resolveBarcode (cabang 3).
   */
  async findKemasanByBarcode(exec: Db | Tx, kode: string): Promise<KemasanBarcodeRow | null> {
    const [kemasanRow] = await exec
      .select({
        ...produkSelectColumns,
        kemasanId: invKemasan.id,
        kemasanKode: invKemasan.kode,
        kemasanNama: invKemasan.nama,
        kemasanIsi: invKemasan.qtyIsi,
      })
      .from(invKemasan)
      .innerJoin(invProduk, eq(invProduk.id, invKemasan.idInvProduk))
      .innerJoin(invUnitUkur, eq(invUnitUkur.id, invKemasan.idInvUnitUkur))
      .where(and(eq(invKemasan.barcode, kode), isNull(invKemasan.deletedAt)))
      .limit(1);
    if (!kemasanRow) return null;
    return {
      produk: toProdukLookup(kemasanRow),
      kemasanId: kemasanRow.kemasanId,
      kemasanKode: kemasanRow.kemasanKode,
      kemasanNama: kemasanRow.kemasanNama,
      kemasanIsi: kemasanRow.kemasanIsi,
      idInvUnitUkur: kemasanRow.idInvUnitUkur,
      kodeUnit: kemasanRow.kodeUnit,
    };
  }
}
