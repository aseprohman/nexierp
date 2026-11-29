/**
 * MutasiRepository — SATU-SATUNYA pengguna schema Drizzle fitur MUTASI BARANG
 * modul INV (dokumen mutasi patch 07/D-45 + generate dari GR PUR patch 59):
 * `inv_mutasi_dokumen` + `inv_mutasi_items` (CRUD + REPLACE items satu UoW),
 * posting `inv_gerakan_header`/`inv_gerakan_stok` (idempoten
 * uq_inv_gerakan_idempoten), mirror PUR read-only (`pur_penerimaan`,
 * `pur_penerimaan_item`, `pur_pesanan`, `pur_pesanan_item`, `pur_pemasok` —
 * BACA SAJA, tidak ada tulisan ke tabel PUR), lokasi/gudang/produk/unit/lot
 * (master INV) dan `core_users` (penyusun/penyetuju).
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama (mutasi: repo + audit dalam SATU tx) atau
 * `this.db` untuk baca non-transaksi. Nilai INSERT/UPDATE (kolom bisnis —
 * status, version +1, snapshot nama produk, entityId, dsb.) dibangun
 * service; query verbatim dari operasi/mutasi.service.ts + mapping BARIS →
 * VIEW (kontrak VIEW = `@nexierp/schemas` inv/views) di sini.
 *
 * Tidak ikut pindah ke repo (milik service):
 *  - `withTransaction` (7× alur mutasi — orkestrasi UoW + audit + numbering);
 *  - logika data-scope 'storages' (evaluasi DataScopeService core/rbac) —
 *    repo hanya menyediakan query lokasi→gudang (`listGudangLokasiPasangan`)
 *    dan predicate whitelist gudang via opsi `idsGudangCakupan`;
 *  - `errDokumenTersembunyi` (sudah di `@/modules/inv/domain/errors`);
 *  - `kodePg` (pemetaan 23505 → 409 INV-022 di catch insert service);
 *  - `hargaSatuanPoByItemId` bagian hitung (putus4) — repo menyediakan query
 *    mentahnya (`listHargaSatuanPoBaris`), pembentukan Map tetap service
 *    (SUMBER TUNGGAL view & posting — formula harga PO net ÷ faktor).
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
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
  invLokasiStok,
  invLotSerial,
  invMutasiDokumen,
  invMutasiItems,
  invProduk,
  invUnitKonversi,
  invUnitUkur,
} from "@/core/database/schema/inv";
// Cross-module PUR — MIRROR SAJA, baca-saja (pola acc/faktur-pemasok.service).
import {
  purPemasok,
  purPenerimaan,
  purPenerimaanItem,
  purPesanan,
  purPesananItem,
} from "@/core/database/schema/purchasing";
import type { Db, Tx } from "@/core/database/unit-of-work";
import {
  KODE_ERROR_INV,
  type GrEligibleView,
  type MutasiDokumenView,
} from "@nexierp/schemas";

import { iso, isoRequired } from "@/modules/inv/shared/inv.views";

/* ------------------------------------------------------------------ */
/* Tipe baris & input (dipakai service via type import)                */
/* ------------------------------------------------------------------ */

/** Baris mentah inv_mutasi_dokumen (header dokumen mutasi). */
export type InvMutasiDokumenRow = typeof invMutasiDokumen.$inferSelect;
/** Baris mentah inv_mutasi_items (snapshot nama produk + jejak GR). */
export type InvMutasiItemsRow = typeof invMutasiItems.$inferSelect;
/** Baris mentah inv_gerakan_header (posting mutasi). */
export type InvGerakanHeaderRow = typeof invGerakanHeader.$inferSelect;
/** Baris mentah pur_penerimaan (mirror PUR — baca-saja). */
export type PurPenerimaanRow = typeof purPenerimaan.$inferSelect;
/** Baris mentah pur_penerimaan_item (mirror PUR — baca-saja). */
export type PurPenerimaanItemRow = typeof purPenerimaanItem.$inferSelect;
/** Baris mentah pur_pesanan_item (mirror PUR — baca-saja). */
export type PurPesananItemRow = typeof purPesananItem.$inferSelect;

/** Nilai insert inv_mutasi_dokumen (dibangun service — DRAFT/kode/aktor di sana). */
export type InvMutasiDokumenBaru = typeof invMutasiDokumen.$inferInsert;
/** Nilai update inv_mutasi_dokumen (set parsial dibangun service — status/version/lokasi). */
export type InvMutasiDokumenUbahSet = Partial<typeof invMutasiDokumen.$inferInsert>;
/** Nilai insert inv_mutasi_items (dibangun service — entityId + snapshot nama). */
export type InvMutasiItemsBaru = typeof invMutasiItems.$inferInsert;
/** Nilai insert inv_gerakan_header (dibangun service — jenisSumber MUTASI/GR-PO di sana). */
export type InvGerakanHeaderBaru = typeof invGerakanHeader.$inferInsert;
/** Nilai insert inv_gerakan_stok (dibangun service — nilaiPersatuan/entityIdSumber di sana). */
export type InvGerakanStokBaru = typeof invGerakanStok.$inferInsert;

/** Baris header + referensi join (muatSatu) — input mapper toView di service. */
export type DokumenDenganRefRow = {
  dok: InvMutasiDokumenRow;
  penyusun: string | null;
  penyetuju: string | null;
  namaSumber: string;
  namaTujuan: string;
  /** Patch 59 — jejak GR sumber (NULL utk mutasi manual). */
  nomorGr: string | null;
  nomorPo: string | null;
};

/** Baris item + kode referensi join (produk/lot/unit) — input mapper toItemView. */
export type ItemBarisRow = {
  item: InvMutasiItemsRow;
  kodeProduk: string;
  kodeLot: string | null;
  kodeUnit: string;
};

/** Elemen view item MutasiDokumenView (mapper toItemView). */
export type MutasiItemView = MutasiDokumenView["items"][number];

/**
 * Baris mentah harga PO (patch 59) — input perhitungan hargaSatuanPoByItemId
 * di service (putus4); SUMBER TUNGGAL view & posting sehingga nilai
 * inv_gerakan_stok.nilai_persatuan identik dengan yang tampil di view.
 */
export type HargaSatuanPoRow = {
  idItem: number;
  idUnitDasar: number;
  qtyDiminta: number;
  idUnitBeli: number;
  qtyGr: number;
  harga: string;
  diskon: string | null;
};

/** GR PUR + nomor PO + gudang PO (dariGr) — baca mirror PUR. */
export type GrDenganPoRow = {
  gr: PurPenerimaanRow;
  nomorPo: string | null;
  idInvGudangPo: number | null;
};

/** Pasangan konversi satuan beli → dasar (PUR-BR16 dieksekusi INV). */
export type KonversiRow = {
  idUnitDari: number;
  idUnitKe: number;
  faktor: string;
};

/* ------------------------------------------------------------------ */
/* Alias tabel (pindah dari service — const level modul)               */
/* ------------------------------------------------------------------ */

const sumberRef = alias(invLokasiStok, "mut_sumber");
const tujuanRef = alias(invLokasiStok, "mut_tujuan");
const produkRef = alias(invProduk, "mut_produk");
const unitRef = alias(invUnitUkur, "mut_unit");
const lotRef = alias(invLotSerial, "mut_lot");
const penyusunRef = alias(coreUsers, "mut_penyusun");
const penyetujuRef = alias(coreUsers, "mut_penyetuju");

/* ------------------------------------------------------------------ */
/* Mapper baris → view                                                 */
/* ------------------------------------------------------------------ */

/** Mapper baris header → MutasiDokumenView (tanpa item; nama lokasi kosong). */
function toHeaderView(
  row: InvMutasiDokumenRow,
  penyusun: string | null,
  penyetuju: string | null,
  jumlahGerakanDiposting: number,
  nomorGr: string | null = null,
  nomorPo: string | null = null,
): MutasiDokumenView {
  return {
    id: row.id,
    kode: row.kode,
    jenis: row.jenis,
    status: row.status,
    idLokasiSumber: row.idLokasiSumber,
    namaLokasiSumber: "",
    idLokasiTujuan: row.idLokasiTujuan,
    namaLokasiTujuan: "",
    tanggalDokumen: isoRequired(row.tanggalDokumen),
    namaPenyusun: penyusun,
    namaPenyetuju: penyetuju,
    alasan: row.alasan,
    items: [],
    jumlahGerakanDiposting,
    idPurPenerimaan: row.idPurPenerimaan ?? null,
    nomorGr,
    nomorPo,
    version: row.version,
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  };
}

/**
 * Mapper baris header + items → MutasiDokumenView penuh (dipakai service
 * muatSatu — ekspor karena service mengisi nama lokasi + jumlah posting
 * hasil query terpisah).
 */
export function toView(
  row: InvMutasiDokumenRow,
  penyusun: string | null,
  penyetuju: string | null,
  items: MutasiDokumenView["items"],
  jumlahGerakanDiposting: number,
  nomorGr: string | null = null,
  nomorPo: string | null = null,
): MutasiDokumenView {
  return {
    id: row.id,
    kode: row.kode,
    jenis: row.jenis,
    status: row.status,
    idLokasiSumber: row.idLokasiSumber,
    namaLokasiSumber: "",
    idLokasiTujuan: row.idLokasiTujuan,
    namaLokasiTujuan: "",
    tanggalDokumen: isoRequired(row.tanggalDokumen),
    namaPenyusun: penyusun,
    namaPenyetuju: penyetuju,
    alasan: row.alasan,
    items,
    jumlahGerakanDiposting,
    idPurPenerimaan: row.idPurPenerimaan ?? null,
    nomorGr,
    nomorPo,
    version: row.version,
    createdAt: isoRequired(row.createdAt),
    updatedAt: isoRequired(row.updatedAt),
  };
}

/**
 * Mapper baris item ber-join (produk/lot/unit) → view item — hargaSatuanPo
 * dari map hasil hargaSatuanPoByItemId service (patch 59; item tanpa jejak
 * GR → null, fallback valuasi manual).
 */
export function toItemView(r: ItemBarisRow, hargaPo: Map<number, number>): MutasiItemView {
  return {
    id: r.item.id,
    idInvMutasiDokumen: r.item.idInvMutasiDokumen,
    idInvProduk: r.item.idInvProduk,
    kodeProduk: r.kodeProduk,
    namaProduk: r.item.namaProduk,
    idInvLotSerial: r.item.idInvLotSerial,
    kodeLot: r.kodeLot ?? null,
    idInvUnitUkur: r.item.idInvUnitUkur,
    kodeUnit: r.kodeUnit,
    qtyDiminta: r.item.qtyDiminta,
    hargaSatuanPo: hargaPo.get(r.item.id) ?? null,
    version: r.item.version,
    createdAt: isoRequired(r.item.createdAt),
    updatedAt: isoRequired(r.item.updatedAt),
  };
}

@Injectable()
export class MutasiRepository {
  /** Whitelist kolom sort list dokumen (default -tanggal + kode). */
  private static readonly SORT_COLUMNS: SortColumnMap = {
    kode: invMutasiDokumen.kode,
    createdAt: invMutasiDokumen.createdAt,
    updatedAt: invMutasiDokumen.updatedAt,
    tanggal: invMutasiDokumen.tanggalDokumen,
  };

  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Baca — list / detail dokumen                                     */
  /* ================================================================ */

  /**
   * List paged dokumen mutasi (filter[status|jenis|search] + cakupan gudang
   * 'storages' via idsGudangCakupan — mode DAFTAR scope aktor; undefined =
   * SEMUA/fail-open, mode DENY_ALL ditangani service sebelum memanggil) —
   * join endpoint sumber/tujuan (PK, tak fan-out) + penyusun/penyetuju +
   * jejak GR (patch 59). Query verbatim MutasiService.list.
   */
  async listDokumen(
    exec: Db | Tx,
    query: unknown,
    idsGudangCakupan?: number[],
  ): Promise<Page<MutasiDokumenView>> {
    const req = PageRequest.fromQuery(query);
    const status = req.filters["status"] || undefined;
    const jenis = req.filters["jenis"] || undefined;
    const search = req.filters["search"] || undefined;
    const where = and(
      isNull(invMutasiDokumen.deletedAt),
      status
        ? eq(invMutasiDokumen.status, status as (typeof invMutasiDokumen.status.enumValues)[number])
        : undefined,
      jenis
        ? // Multi-jenis koma-terpisah (halaman Mutasi InOut: PENERIMAAN,PENGIRIMAN)
          // — nilai tunggal tetap eq (backward compatible).
          inArray(
            invMutasiDokumen.jenis,
            jenis
              .split(",")
              .map((j) => j.trim())
              .filter((j): j is (typeof invMutasiDokumen.jenis.enumValues)[number] =>
                (invMutasiDokumen.jenis.enumValues as readonly string[]).includes(j),
              ),
          )
        : undefined,
      search ? ilike(invMutasiDokumen.kode, `%${search}%`) : undefined,
      idsGudangCakupan
        ? or(
            inArray(sumberRef.idInvGudang, idsGudangCakupan),
            inArray(tujuanRef.idInvGudang, idsGudangCakupan),
          )
        : undefined,
    );
    const bounds = drizzlePageBounds(req, MutasiRepository.SORT_COLUMNS);
    const rows = await exec
      .select({
        dok: invMutasiDokumen,
        penyusun: penyusunRef.username,
        penyetuju: penyetujuRef.username,
        namaSumber: sumberRef.nama,
        namaTujuan: tujuanRef.nama,
        // Patch 59 — jejak GR sumber (bila mutasi di-generate dari GR PUR).
        nomorGr: purPenerimaan.nomor,
        nomorPo: purPesanan.nomor,
      })
      .from(invMutasiDokumen)
      .innerJoin(sumberRef, eq(sumberRef.id, invMutasiDokumen.idLokasiSumber))
      .innerJoin(tujuanRef, eq(tujuanRef.id, invMutasiDokumen.idLokasiTujuan))
      .leftJoin(penyusunRef, eq(penyusunRef.id, invMutasiDokumen.idCoreUsersPenyusun))
      .leftJoin(penyetujuRef, eq(penyetujuRef.id, invMutasiDokumen.idCoreUsersPenyetuju))
      .leftJoin(purPenerimaan, eq(purPenerimaan.id, invMutasiDokumen.idPurPenerimaan))
      .leftJoin(purPesanan, eq(purPesanan.id, purPenerimaan.idPurPesanan))
      .where(where)
      .orderBy(
        ...(bounds.orderBy.length > 0
          ? bounds.orderBy
          : [desc(invMutasiDokumen.tanggalDokumen), asc(invMutasiDokumen.kode)]),
      )
      .limit(bounds.limit)
      .offset(bounds.offset);
    const [totals] = await exec
      .select({ total: sql<number>`count(*)::int` })
      .from(invMutasiDokumen)
      // Join endpoint SAMA dengan query baris — predicate scope merujuk kolom
      // lokasi; join pada PK lokasi → count tak fan-out.
      .innerJoin(sumberRef, eq(sumberRef.id, invMutasiDokumen.idLokasiSumber))
      .innerJoin(tujuanRef, eq(tujuanRef.id, invMutasiDokumen.idLokasiTujuan))
      .where(where);
    const data = rows.map((r) => {
      const v = toHeaderView(
        r.dok,
        r.penyusun ?? null,
        r.penyetuju ?? null,
        0,
        r.nomorGr ?? null,
        r.nomorPo ?? null,
      );
      v.namaLokasiSumber = r.namaSumber;
      v.namaLokasiTujuan = r.namaTujuan;
      return v;
    });
    return buildPage<MutasiDokumenView>(data, totals?.total ?? 0, req);
  }

  /**
   * Jumlah gerakan terposting per dokumen (jenis_sumber MUTASI/GR-PO; patch
   * 59 mutasi dari GR menulis "GR-PO") — pelengkap list (caller menjaga
   * guard daftar tidak kosong). Verbatim MutasiService.list.
   */
  async hitungGerakanDipostingPerKode(
    exec: Db | Tx,
    kodes: string[],
  ): Promise<{ nomor: string; n: number }[]> {
    return exec
      .select({ nomor: invGerakanHeader.nomorDokumen, n: sql<number>`count(*)::int` })
      .from(invGerakanStok)
      .innerJoin(invGerakanHeader, eq(invGerakanHeader.id, invGerakanStok.idInvGerakanHeader))
      .where(
        and(
          inArray(invGerakanHeader.jenisSumber, ["MUTASI", "GR-PO"]),
          inArray(invGerakanHeader.nomorDokumen, kodes),
          isNull(invGerakanStok.deletedAt),
        ),
      )
      .groupBy(invGerakanHeader.nomorDokumen);
  }

  /** Detail dokumen + referensi join (penyusun/penyetuju/nama lokasi/GR) — null bila absen. */
  async findDokumenDenganRefById(exec: Db | Tx, id: number): Promise<DokumenDenganRefRow | null> {
    const [row] = await exec
      .select({
        dok: invMutasiDokumen,
        penyusun: penyusunRef.username,
        penyetuju: penyetujuRef.username,
        namaSumber: sumberRef.nama,
        namaTujuan: tujuanRef.nama,
        // Patch 59 — jejak GR sumber (nomorGr/nomorPo; NULL utk mutasi manual).
        nomorGr: purPenerimaan.nomor,
        nomorPo: purPesanan.nomor,
      })
      .from(invMutasiDokumen)
      .innerJoin(sumberRef, eq(sumberRef.id, invMutasiDokumen.idLokasiSumber))
      .innerJoin(tujuanRef, eq(tujuanRef.id, invMutasiDokumen.idLokasiTujuan))
      .leftJoin(penyusunRef, eq(penyusunRef.id, invMutasiDokumen.idCoreUsersPenyusun))
      .leftJoin(penyetujuRef, eq(penyetujuRef.id, invMutasiDokumen.idCoreUsersPenyetuju))
      .leftJoin(purPenerimaan, eq(purPenerimaan.id, invMutasiDokumen.idPurPenerimaan))
      .leftJoin(purPesanan, eq(purPesanan.id, purPenerimaan.idPurPesanan))
      .where(eq(invMutasiDokumen.id, id))
      .limit(1);
    return row ?? null;
  }

  /** Header dokumen hidup wajib ada — fail 404 INV (verbatim assertAda). */
  async assertDokumenById(exec: Db | Tx, id: number): Promise<InvMutasiDokumenRow> {
    const [row] = await exec
      .select()
      .from(invMutasiDokumen)
      .where(and(eq(invMutasiDokumen.id, id), isNull(invMutasiDokumen.deletedAt)))
      .limit(1);
    if (!row) {
      throw DomainError.notFound(
        `Dokumen mutasi id ${id} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  /**
   * Gudang dari pasangan lokasi (sumber, tujuan) — bahan keputusan cakupan
   * data-scope 'storages' ("party semantics") di service; lokasi virtual
   * tanpa gudang → NULL (tidak pernah masuk whitelist). Verbatim
   * MutasiService.dokumenTerlihat.
   */
  async listGudangLokasiPasangan(
    exec: Db | Tx,
    idLokasiSumber: number,
    idLokasiTujuan: number,
  ): Promise<{ gudang: number | null }[]> {
    return exec
      .select({ gudang: invLokasiStok.idInvGudang })
      .from(invLokasiStok)
      .where(inArray(invLokasiStok.id, [idLokasiSumber, idLokasiTujuan]));
  }

  /* ================================================================ */
  /* Baca — items & posting                                           */
  /* ================================================================ */

  /** Items hidup dokumen (urut id) — bahan posting ajukan/keputusan. */
  async listItemsHidupByDokumen(exec: Db | Tx, idDokumen: number): Promise<InvMutasiItemsRow[]> {
    return exec
      .select()
      .from(invMutasiItems)
      .where(
        and(
          eq(invMutasiItems.idInvMutasiDokumen, idDokumen),
          isNull(invMutasiItems.deletedAt),
        ),
      )
      .orderBy(asc(invMutasiItems.id));
  }

  /**
   * Baris item view ber-join kode produk/lot/unit (detail) — pemetaan ke
   * view via toItemView (service melengkapi hargaSatuanPo dari
   * listHargaSatuanPoBaris). Verbatim MutasiService.muatItemViews (query).
   */
  async listItemBarisByDokumen(exec: Db | Tx, idDokumen: number): Promise<ItemBarisRow[]> {
    return exec
      .select({
        item: invMutasiItems,
        kodeProduk: produkRef.kodeProduk,
        kodeLot: lotRef.kode,
        kodeUnit: unitRef.kode,
      })
      .from(invMutasiItems)
      .innerJoin(produkRef, eq(produkRef.id, invMutasiItems.idInvProduk))
      .innerJoin(unitRef, eq(unitRef.id, invMutasiItems.idInvUnitUkur))
      .leftJoin(lotRef, eq(lotRef.id, invMutasiItems.idInvLotSerial))
      .where(
        and(
          eq(invMutasiItems.idInvMutasiDokumen, idDokumen),
          isNull(invMutasiItems.deletedAt),
        ),
      )
      .orderBy(asc(invMutasiItems.id));
  }

  /**
   * Jumlah gerakan terposting SATU dokumen (nomor = kode dokumen; jenis_
   * sumber MUTASI/GR-PO — patch 59). Verbatim MutasiService.muatSatu.
   */
  async hitungGerakanDipostingNomor(exec: Db | Tx, nomorDokumen: string): Promise<number> {
    const [posting] = await exec
      .select({ n: sql<number>`count(*)::int` })
      .from(invGerakanStok)
      .innerJoin(invGerakanHeader, eq(invGerakanHeader.id, invGerakanStok.idInvGerakanHeader))
      .where(
        and(
          eq(invGerakanHeader.nomorDokumen, nomorDokumen),
          // Patch 59 — posting mutasi dari GR menulis jenis_sumber "GR-PO".
          inArray(invGerakanHeader.jenisSumber, ["MUTASI", "GR-PO"]),
          isNull(invGerakanStok.deletedAt),
        ),
      );
    return posting?.n ?? 0;
  }

  /**
   * Baris mentah harga PO per item mutasi (patch 59) — net = harga ×
   * (1 − diskon/100) dibagi faktor konversi dihitung service (putus4,
   * SUMBER TUNGGAL view & posting). Verbatim MutasiService.hargaSatuanPoByItemId
   * (query).
   */
  async listHargaSatuanPoBaris(exec: Db | Tx, itemIds: number[]): Promise<HargaSatuanPoRow[]> {
    if (itemIds.length === 0) return [];
    return exec
      .select({
        idItem: invMutasiItems.id,
        idUnitDasar: invMutasiItems.idInvUnitUkur,
        qtyDiminta: invMutasiItems.qtyDiminta,
        idUnitBeli: purPesananItem.idInvUnitUkur,
        qtyGr: purPenerimaanItem.qtyDiterima,
        harga: purPesananItem.harga,
        diskon: purPesananItem.diskonPersen,
      })
      .from(invMutasiItems)
      .innerJoin(purPenerimaanItem, eq(purPenerimaanItem.id, invMutasiItems.idPurPenerimaanItem))
      .innerJoin(purPesananItem, eq(purPesananItem.id, purPenerimaanItem.idPurPesananItem))
      .where(inArray(invMutasiItems.id, itemIds));
  }

  /* ================================================================ */
  /* Generate dari GR PUR (patch 59) — mirror PUR baca-saja           */
  /* ================================================================ */

  /**
   * Daftar GR PUR eligible generate mutasi penerimaan (arah TERIMA jalur
   * aktif GR→mutasi): GR DITERIMA, belum dimutasi (partial unique
   * uq_inv_mutasi_gr_ref — 1 GR = 1 mutasi hidup), minimal satu baris
   * non-TOLAK (setara PUR-BR33); totalQty/jumlahBaris hanya baris non-TOLAK.
   * Verbatim MutasiService.grEligible (query + mapper).
   */
  async listGrEligible(exec: Db | Tx): Promise<GrEligibleView[]> {
    const rows = await exec
      .select({
        idPurPenerimaan: purPenerimaan.id,
        nomorGr: purPenerimaan.nomor,
        nomorPo: purPesanan.nomor,
        namaPemasok: purPemasok.nama,
        // Gudang efektif: gudang GR ?? gudang PO (konvensi ddl/57 — diisi app).
        kodeGudang: invGudang.kode,
        tanggalTerima: purPenerimaan.tanggalTerima,
        totalQty: sql<number>`COALESCE(SUM(${purPenerimaanItem.qtyDiterima}), 0)::int`,
        jumlahBaris: sql<number>`count(*)::int`,
      })
      .from(purPenerimaan)
      .innerJoin(purPesanan, eq(purPesanan.id, purPenerimaan.idPurPesanan))
      .innerJoin(purPemasok, eq(purPemasok.id, purPesanan.idPurPemasok))
      .leftJoin(
        invGudang,
        sql`${invGudang.id} = COALESCE(${purPenerimaan.idInvGudang}, ${purPesanan.idInvGudang})`,
      )
      // INNER join baris non-TOLAK = filter "minimal 1 baris non-TOLAK"
      // sekaligus agregasi totalQty/jumlahBaris.
      .innerJoin(
        purPenerimaanItem,
        and(
          eq(purPenerimaanItem.idPurPenerimaan, purPenerimaan.id),
          isNull(purPenerimaanItem.deletedAt),
          sql`${purPenerimaanItem.kondisi} <> 'TOLAK'`,
        ),
      )
      .where(
        and(
          eq(purPenerimaan.status, "DITERIMA"),
          isNull(purPenerimaan.deletedAt),
          // 1 GR = 1 mutasi hidup — partial unique uq_inv_mutasi_gr_ref.
          sql`NOT EXISTS (
            SELECT 1 FROM inv_mutasi_dokumen m
            WHERE m.id_pur_penerimaan = ${purPenerimaan.id}
              AND m.deleted_at IS NULL
          )`,
        ),
      )
      .groupBy(
        purPenerimaan.id,
        purPenerimaan.nomor,
        purPesanan.nomor,
        purPemasok.nama,
        invGudang.kode,
        purPenerimaan.tanggalTerima,
      )
      .orderBy(desc(purPenerimaan.tanggalTerima), asc(purPenerimaan.nomor));
    return rows.map((r) => ({
      idPurPenerimaan: r.idPurPenerimaan,
      nomorGr: r.nomorGr,
      nomorPo: r.nomorPo,
      namaPemasok: r.namaPemasok,
      kodeGudang: r.kodeGudang ?? null,
      tanggalTerima: iso(r.tanggalTerima),
      totalQty: r.totalQty,
      jumlahBaris: r.jumlahBaris,
    }));
  }

  /** GR PUR by id + nomor PO + gudang PO (dariGr) — null bila absen/terhapus. */
  async findGrDenganPoById(exec: Db | Tx, idPurPenerimaan: number): Promise<GrDenganPoRow | null> {
    const [gr] = await exec
      .select({
        gr: purPenerimaan,
        nomorPo: purPesanan.nomor,
        idInvGudangPo: purPesanan.idInvGudang,
      })
      .from(purPenerimaan)
      .innerJoin(purPesanan, eq(purPesanan.id, purPenerimaan.idPurPesanan))
      .where(and(eq(purPenerimaan.id, idPurPenerimaan), isNull(purPenerimaan.deletedAt)))
      .limit(1);
    return gr ?? null;
  }

  /** Mutasi hidup sumber GR (pre-check 1 GR = 1 mutasi — patungan partial unique). */
  async findMutasiHidupByGrId(
    exec: Db | Tx,
    idPurPenerimaan: number,
  ): Promise<{ id: number; kode: string } | null> {
    const [sudah] = await exec
      .select({ id: invMutasiDokumen.id, kode: invMutasiDokumen.kode })
      .from(invMutasiDokumen)
      .where(
        and(
          eq(invMutasiDokumen.idPurPenerimaan, idPurPenerimaan),
          isNull(invMutasiDokumen.deletedAt),
        ),
      )
      .limit(1);
    return sudah ?? null;
  }

  /** Seluruh baris GR hidup (urut id) — filter non-TOLAK keputusan service. */
  async listPenerimaanItemsHidup(exec: Db | Tx, idPurPenerimaan: number): Promise<PurPenerimaanItemRow[]> {
    return exec
      .select()
      .from(purPenerimaanItem)
      .where(
        and(
          eq(purPenerimaanItem.idPurPenerimaan, idPurPenerimaan),
          isNull(purPenerimaanItem.deletedAt),
        ),
      )
      .orderBy(asc(purPenerimaanItem.id));
  }

  /** Lokasi VENDOR pertama (sumber mutasi dari GR — paritas PASANGAN_LOKASI_SAH). */
  async findLokasiVendorPertama(exec: Db | Tx): Promise<{ id: number } | null> {
    const [sumber] = await exec
      .select({ id: invLokasiStok.id })
      .from(invLokasiStok)
      .where(and(eq(invLokasiStok.jenis, "VENDOR"), isNull(invLokasiStok.deletedAt)))
      .orderBy(asc(invLokasiStok.id))
      .limit(1);
    return sumber ?? null;
  }

  /** Lokasi hidup by id (pilihan tujuan manual dariGr) — null bila absen. */
  async findLokasiHidupById(exec: Db | Tx, id: number): Promise<{ id: number } | null> {
    const [pilihan] = await exec
      .select({ id: invLokasiStok.id })
      .from(invLokasiStok)
      .where(and(eq(invLokasiStok.id, id), isNull(invLokasiStok.deletedAt)))
      .limit(1);
    return pilihan ?? null;
  }

  /** Lokasi INTERNAL pertama terikat gudang (tujuan default dariGr — gudang GR ?? PO). */
  async findLokasiInternalPertama(exec: Db | Tx, idInvGudang: number): Promise<{ id: number } | null> {
    const [internal] = await exec
      .select({ id: invLokasiStok.id })
      .from(invLokasiStok)
      .where(
        and(
          eq(invLokasiStok.jenis, "INTERNAL"),
          eq(invLokasiStok.idInvGudang, idInvGudang),
          isNull(invLokasiStok.deletedAt),
        ),
      )
      .orderBy(asc(invLokasiStok.id))
      .limit(1);
    return internal ?? null;
  }

  /** Kode gudang by id (label pesan INV-021 dariGr) — null bila absen. */
  async findKodeGudangById(exec: Db | Tx, id: number): Promise<{ kode: string } | null> {
    const [gudang] = await exec
      .select({ kode: invGudang.kode })
      .from(invGudang)
      .where(eq(invGudang.id, id))
      .limit(1);
    return gudang ?? null;
  }

  /** Baris PO item by set id (konversi satuan beli→dasar PUR-BR16 dariGr). */
  async listPesananItemsByIds(exec: Db | Tx, ids: number[]): Promise<PurPesananItemRow[]> {
    return exec.select().from(purPesananItem).where(inArray(purPesananItem.id, ids));
  }

  /** Produk ringkas hidup by set id (id/nama/unit dasar) — validasi referensi dariGr. */
  async listProdukRingkasHidupByIds(
    exec: Db | Tx,
    ids: number[],
  ): Promise<{ id: number; nama: string; idInvUnitUkur: number }[]> {
    return exec
      .select({
        id: invProduk.id,
        nama: invProduk.nama,
        idInvUnitUkur: invProduk.idInvUnitUkur,
      })
      .from(invProduk)
      .where(
        and(
          inArray(invProduk.id, ids),
          isNull(invProduk.deletedAt),
        ),
      );
  }

  /**
   * Faktor konversi antar unit (PUR-BR16 dieksekusi INV — 1 unit beli =
   * faktor × unit dasar); tanpa baris hidup → INV-016 di service. Verbatim
   * MutasiService.dariGr (konversi).
   */
  async listFaktorKonversi(
    exec: Db | Tx,
    pasangan: { dari: number; ke: number }[],
  ): Promise<KonversiRow[]> {
    return exec
      .select({
        idUnitDari: invUnitKonversi.idUnitDari,
        idUnitKe: invUnitKonversi.idUnitKe,
        faktor: invUnitKonversi.faktor,
      })
      .from(invUnitKonversi)
      .where(
        and(
          isNull(invUnitKonversi.deletedAt),
          or(
            ...pasangan.map((p) =>
              and(
                eq(invUnitKonversi.idUnitDari, p.dari),
                eq(invUnitKonversi.idUnitKe, p.ke),
              ),
            ),
          ),
        ),
      );
  }

  /** Nama produk hidup by set id (snapshot nama + validasi referensi sisipItems). */
  async listNamaProdukHidupByIds(exec: Db | Tx, ids: number[]): Promise<{ id: number; nama: string }[]> {
    if (ids.length === 0) return [];
    return exec
      .select({ id: invProduk.id, nama: invProduk.nama })
      .from(invProduk)
      .where(and(inArray(invProduk.id, ids), isNull(invProduk.deletedAt)));
  }

  /* ================================================================ */
  /* Tulis — dokumen / items / posting gerakan                        */
  /* ================================================================ */

  /** Insert dokumen (DRAFT; nilai dibangun service) → baris lengkap. */
  async insertDokumen(exec: Db | Tx, nilai: InvMutasiDokumenBaru): Promise<InvMutasiDokumenRow> {
    const [row] = await exec.insert(invMutasiDokumen).values(nilai).returning();
    return row;
  }

  /** Update dokumen by id — set dibangun pemanggil (status/version/lokasi). */
  async updateDokumenById(
    exec: Db | Tx,
    id: number,
    set: InvMutasiDokumenUbahSet,
  ): Promise<InvMutasiDokumenRow> {
    const [row] = await exec
      .update(invMutasiDokumen)
      .set(set)
      .where(eq(invMutasiDokumen.id, id))
      .returning();
    return row;
  }

  /** Hapus DRAFT lunak — header (jejak tetap ada; tanpa returning). */
  async softDeleteDokumenById(exec: Db | Tx, id: number): Promise<void> {
    await exec
      .update(invMutasiDokumen)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(invMutasiDokumen.id, id));
  }

  /** Hapus lunak SEMUA items hidup dokumen (CASCADE soft / langkah REPLACE). */
  async softDeleteItemsHidupByDokumen(exec: Db | Tx, idDokumen: number): Promise<void> {
    await exec
      .update(invMutasiItems)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(invMutasiItems.idInvMutasiDokumen, idDokumen), isNull(invMutasiItems.deletedAt)));
  }

  /**
   * Sisip items dokumen (bulk; nilai + snapshot nama dibangun service —
   * validasi referensi hidup di sana). Verbatim MutasiService.sisipItems
   * (insert).
   */
  async insertItems(exec: Db | Tx, nilai: InvMutasiItemsBaru[]): Promise<void> {
    if (nilai.length === 0) return;
    await exec.insert(invMutasiItems).values(nilai);
  }

  /** Gerakan hidup by entity_id_sumber (pre-check idempoten posting MUTASI/GR-PO). */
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

  /** Insert HEADER gerakan (nomor = kode dokumen mutasi, pola DO) → baris lengkap. */
  async insertGerakanHeader(
    exec: Db | Tx,
    nilai: InvGerakanHeaderBaru,
  ): Promise<InvGerakanHeaderRow> {
    const [row] = await exec.insert(invGerakanHeader).values(nilai).returning();
    return row;
  }

  /**
   * Insert baris inv_gerakan_stok — status DRAFT (saldo berubah saat
   * konfirmasi SELESAI via alur gerakan); onConflictDoNothing: retry posting
   * → kunci idempoten sama → unique index menahan duplikat.
   */
  async insertGerakanStokAbaikanDuplikat(exec: Db | Tx, nilai: InvGerakanStokBaru): Promise<void> {
    await exec.insert(invGerakanStok).values(nilai).onConflictDoNothing();
  }
}
