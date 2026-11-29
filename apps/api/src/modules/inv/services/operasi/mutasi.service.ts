/**
 * Service Dokumen Mutasi Barang (patch 07, D-45) — pola penyesuaian stok:
 * transaksi berbasis DOKUMEN (header + list item, satu UoW), siap approval.
 *
 *  - create : DRAFT + items (snapshot nama produk);
 *  - update : hanya DRAFT — items REPLACE satu UoW;
 *  - ajukan : config CFG-INV-14 = WAJIB_APPROVAL → MENUNGGU_PERSETUJUAN;
 *             default TANPA_APPROVAL → langsung DISETUJUI + POSTING;
 *  - posting: baris `inv_gerakan_stok` per item (jenis = header.jenis,
 *             status DRAFT — eksekusi tetap via alur konfirmasi gerakan;
 *             jenis_sumber 'MUTASI', entity_id_sumber {dokumen}:{item} —
 *             idempoten via uq_inv_gerakan_idempoten);
 *  - keputusan: SoD penyusun ≠ penyetuju (INV-004); SETUJUI → DISETUJUI +
 *             posting; TOLAK → DITOLAK (alasan wajib);
 *  - batal  : hanya DRAFT/MENUNGGU_PERSETUJUAN, alasan wajib (INV-005);
 *  - dari GR (patch 59, arah TERIMA jalur aktif GR→mutasi):
 *             grEligible — daftar pur_penerimaan DITERIMA yang belum dimutasi
 *             (partial unique uq_inv_mutasi_gr_ref — 1 GR = 1 mutasi hidup)
 *             dan punya minimal 1 baris non-TOLAK; dariGr — bentuk dokumen
 *             mutasi PENERIMAAN (VENDOR→INTERNAL) pull dari GR: konversi
 *             satuan beli→dasar PUR-BR16 dieksekusi INV (inv_unit_konversi,
 *             else 409 INV-016), baris GR TOLAK tidak dimutasi (setara
 *             PUR-BR33), tanggal = tanggal_terima GR, nomor via numbering
 *             "MUT" yang sama; posting baris gerakan membawa nilaiPersatuan
 *             = harga PO net ÷ faktor konversi (jenis_sumber "GR-PO") —
 *             dijonsumsi fallback valuasi konfirmasi (gerakan.service).
 *             PUR dibaca MELALUI MIRROR saja (baca-saja — tidak ada tulisan
 *             ke tabel PUR);
 *  - cakupan: DATA-SCOPE dinamis dimensi 'storages' (core_scope_*, evaluator
 *             core/rbac — wrapper filterStoragesIds): dokumen terlihat/boleh
 *             disusun bila minimal SATU endpoint (sumber ATAU tujuan) berada
 *             di gudang whitelist aktor ("party semantics" — transfer keluar/
 *             masuk gudang aktor tetap terlihat agar stok gudangnya rekonsiliasi;
 *             blueprint inv §3.3/A-05). Tanpa assignment = semua (fail-open);
 *             assignment tanpa nilai = tidak melihat apa pun; baris USER
 *             menimpa union ROLE-nya. Baca di luar cakupan → 404 (paritas
 *             "tidak ada data"); susun di luar cakupan → 409 INV-021.
 *
 * Gelombang 3 (slim in place): semua query Drizzle pindah ke
 * MutasiRepository (repositories/operasi/mutasi.repository.ts — SATU-SATUNYA
 * pengguna schema); service = orkestrasi UoW + audit + numbering + config +
 * keputusan data-scope 'storages' + pembangunan nilai INSERT/UPDATE.
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { ModuleConfigService } from "@/core/config";
import {
  DomainError,
  buildPage,
  PageRequest,
  pkCipher,
  type PkCipher,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import { newEntityId, NumberingService } from "@/core/numbering";
import {
  DataScopeService,
  type AuthenticatedUser,
  type DataScopeDecision,
} from "@/core/rbac";
import {
  KODE_ERROR_INV,
  type GrEligibleView,
  type MutasiDokumenView,
  type MutasiDariGr,
} from "@nexierp/schemas";

import { errDokumenTersembunyi } from "@/modules/inv/domain/errors";
import { putus4 } from "@/modules/inv/domain/valuasi";
import {
  MutasiRepository,
  toItemView,
  toView,
  type InvMutasiDokumenRow,
  type InvMutasiItemsRow,
} from "@/modules/inv/repositories/operasi/mutasi.repository";
import {
  actorIdLonggar,
  mutationActor,
  parseIdPositif,
  type MutationContext,
} from "@/modules/inv/shared/inv.views";

type HeaderRow = InvMutasiDokumenRow;
type ItemRow = InvMutasiItemsRow;

/** Kode error PG dari error drizzle (23505 unique violation — pola shp/pgw). */
function kodePg(err: unknown): string {
  return (
    (err as { code?: string; cause?: { code?: string } })?.code ??
    (err as { cause?: { code?: string } })?.cause?.code ??
    ""
  );
}

@Injectable()
export class MutasiService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly numbering: NumberingService,
    private readonly config: ModuleConfigService,
    private readonly dataScope: DataScopeService,
    private readonly repo: MutasiRepository,
  ) {}

  /** Cipher PK bersama per proses (pola pemasok PUR — ddl/55 ronde-4):
   *  view dokumen membawa `token` (PK tersamar) utk URL halaman form. */
  private get cipher(): PkCipher {
    return pkCipher();
  }

  /** Resolusi param `:id` — token dulu, fallback angka positif. */
  private resolusiId(raw: string): number {
    return this.cipher.tryDecryptId(raw) ?? parseIdPositif(raw);
  }

  /** Tempel token PK tersamar ke view (list/get/jalur tulis). */
  private beriToken(v: MutasiDokumenView): MutasiDokumenView {
    return { ...v, token: this.cipher.encryptId(v.id) };
  }

  /* -------------------------------------------------------------- */
  /* Baca                                                            */
  /* -------------------------------------------------------------- */

  async list(query: unknown, user?: AuthenticatedUser | null) {
    // Cakupan gudang aktor (dimensi 'storages') — evaluasi di koneksi utama
    // (konfigurasi scope lambat-berubah). DENY_ALL → halaman kosong (bukan
    // error); DAFTAR → predicate endpoint sumber/tujuan (repo — join PK, tak
    // fan-out).
    const scope = await this.dataScope.filterStoragesIds(this.db, user ?? null);
    if (scope.mode === "DENY_ALL") {
      const req = PageRequest.fromQuery(query);
      return buildPage<MutasiDokumenView>([], 0, req);
    }
    const page = await this.repo.listDokumen(
      this.db,
      query,
      scope.mode === "DAFTAR" ? scope.ids! : undefined,
    );
    // Jumlah gerakan terposting per dokumen (jenis_sumber MUTASI; patch 59
    // mutasi dari GR menulis "GR-PO").
    const kodes = page.data.map((v) => v.kode);
    if (kodes.length > 0) {
      const posting = await this.repo.hitungGerakanDipostingPerKode(this.db, kodes);
      const nByKode = new Map(posting.map((p) => [p.nomor, p.n]));
      page.data = page.data.map((v) => ({
        ...v,
        jumlahGerakanDiposting: nByKode.get(v.kode) ?? 0,
      }));
    }
    // Token PK tersamar per baris (URL halaman form — pola pemasok PUR).
    return { ...page, data: page.data.map((v) => this.beriToken(v)) };
  }

  async get(idRaw: string, user?: AuthenticatedUser | null): Promise<MutasiDokumenView> {
    const id = this.resolusiId(idRaw);
    const scope = await this.dataScope.filterStoragesIds(this.db, user ?? null);
    if (scope.mode === "DENY_ALL") throw errDokumenTersembunyi(id);
    const header = await this.repo.assertDokumenById(this.db, id);
    await this.assertDokumenTerlihat(this.db, header, scope);
    return this.beriToken(await this.muatSatu(id, this.db));
  }

  /* -------------------------------------------------------------- */
  /* Generate dari GR PUR (patch 59 — arah TERIMA jalur aktif)       */
  /* -------------------------------------------------------------- */

  /**
   * Daftar GR PUR eligible untuk generate mutasi penerimaan (arah TERIMA
   * jalur aktif GR→mutasi — pull dari pur_penerimaan, BUKAN konsumen outbox
   * `pur.penerimaan.diterima` yang tetap backlog): GR status DITERIMA, belum
   * punya mutasi hidup (partial unique uq_inv_mutasi_gr_ref — 1 GR = 1
   * mutasi), dan punya minimal satu baris non-TOLAK (baris TOLAK tidak
   * dimutasi — setara PUR-BR33). totalQty/jumlahBaris hanya baris non-TOLAK
   * (qty dalam unit baris PO/satuan beli GR).
   */
  async grEligible(): Promise<GrEligibleView[]> {
    return this.repo.listGrEligible(this.db);
  }

  /**
   * Generate dokumen mutasi PENERIMAAN dari GR PUR (patch 59) — satu UoW:
   *  - GR wajib DITERIMA (else 409 INV-022); belum dimutasi — pre-check +
   *    partial unique uq_inv_mutasi_gr_ref (race generate paralel ditangkap
   *    catch 23505 → 409 INV-022); minimal 1 baris non-TOLAK (baris TOLAK
   *    tidak dimutasi — setara PUR-BR33);
   *  - LOKASI: tujuan = input.idLokasiTujuan ?? lokasi INTERNAL pertama
   *    terikat gudang GR (GR.id_inv_gudang ?? PO.id_inv_gudang) → 400
   *    INV-021 bila tidak ketemu; sumber = lokasi VENDOR pertama → 400
   *    INV-021 bila tidak ada; pasangan tetap melewati gerbang data-scope
   *    'storages' (paritas create manual — 409 INV-021);
   *  - KONVERSI PUR-BR16 (dieksekusi INV): qty unit beli → qty dasar via
   *    inv_unit_konversi (1 unit beli = faktor × unit dasar); tanpa baris
   *    konversi hidup → 409 INV-016; qtyDasar = round(qty × faktor);
   *  - header DRAFT jenis PENERIMAAN + id_pur_penerimaan (soft-id), tanggal
   *    dokumen = tanggal_terima GR ?? now(), penyusun = aktor; items per
   *    baris GR non-TOLAK (snapshot nama produk + id_pur_penerimaan_item);
   *  - nomor via numbering "MUT" prefix MUT/{MMyy} yang sama dengan manual.
   */
  async dariGr(input: MutasiDariGr, ctx: MutationContext): Promise<MutasiDokumenView> {
    return this.uow.withTransaction(async (tx) => {
      const gr = await this.repo.findGrDenganPoById(tx, input.idPurPenerimaan);
      if (!gr) {
        throw DomainError.notFound(
          `GR pur_penerimaan id ${input.idPurPenerimaan} tidak ditemukan.`,
          KODE_ERROR_INV.TIDAK_DITEMUKAN,
        );
      }
      if (gr.gr.status !== "DITERIMA") {
        throw DomainError.conflict(
          `GR ${gr.gr.nomor} bukan status DITERIMA (${gr.gr.status}) — tidak eligible dimutasi (INV-022).`,
          KODE_ERROR_INV.GR_TIDAK_ELIGIBEL,
        );
      }
      // (a) Pre-check 1 GR = 1 mutasi hidup — patungan partial unique.
      const sudah = await this.repo.findMutasiHidupByGrId(tx, gr.gr.id);
      if (sudah) {
        throw DomainError.conflict(
          `GR ${gr.gr.nomor} sudah dimutasi (dokumen ${sudah.kode}) — 1 GR = 1 mutasi (INV-022).`,
          KODE_ERROR_INV.GR_TIDAK_ELIGIBEL,
        );
      }
      // (b) Baris GR non-TOLAK.
      const grItems = await this.repo.listPenerimaanItemsHidup(tx, gr.gr.id);
      const baris = grItems.filter((i) => i.kondisi !== "TOLAK");
      if (baris.length === 0) {
        throw DomainError.conflict(
          `GR ${gr.gr.nomor} tidak memiliki baris non-TOLAK — tidak ada barang masuk stok (INV-022).`,
          KODE_ERROR_INV.GR_TIDAK_ELIGIBEL,
        );
      }

      // (c) LOKASI — sumber VENDOR pertama (paritas PASANGAN_LOKASI_SAH masuk
      // VENDOR→INTERNAL), tujuan INTERNAL gudang GR ?? gudang PO.
      const sumber = await this.repo.findLokasiVendorPertama(tx);
      if (!sumber) {
        throw DomainError.badRequest(
          "Lokasi VENDOR tidak ditemukan — buat/pilih lokasi VENDOR terlebih dahulu (INV-021).",
          KODE_ERROR_INV.LOKASI_TIDAK_DIIZINKAN,
        );
      }
      const idInvGudang = gr.gr.idInvGudang ?? gr.idInvGudangPo;
      let tujuanId: number;
      if (input.idLokasiTujuan != null) {
        const pilihan = await this.repo.findLokasiHidupById(tx, input.idLokasiTujuan);
        if (!pilihan) {
          throw DomainError.badRequest(
            `Lokasi tujuan id ${input.idLokasiTujuan} tidak ditemukan (INV-021).`,
            KODE_ERROR_INV.LOKASI_TIDAK_DIIZINKAN,
          );
        }
        tujuanId = pilihan.id;
      } else {
        const internal = idInvGudang != null
          ? await this.repo.findLokasiInternalPertama(tx, idInvGudang)
          : null;
        if (!internal) {
          const gudang = idInvGudang != null
            ? await this.repo.findKodeGudangById(tx, idInvGudang)
            : null;
          const labelGudang = gudang?.kode ?? (idInvGudang != null ? `id ${idInvGudang}` : "tidak ditentukan");
          throw DomainError.badRequest(
            `Lokasi INTERNAL gudang ${labelGudang} tidak ditemukan — pilih manual (INV-021).`,
            KODE_ERROR_INV.LOKASI_TIDAK_DIIZINKAN,
          );
        }
        tujuanId = internal.id;
      }
      // Gerbang cakupan tulis (paritas create manual — INV-021 di luar scope).
      await this.assertLokasiDalamCakupan(
        tx,
        await this.cakupanGudang(tx, ctx),
        sumber.id,
        tujuanId,
      );

      // (d) KONVERSI PUR-BR16 — satuan beli (baris PO) → unit dasar produk.
      const poItemRows = await this.repo.listPesananItemsByIds(
        tx,
        baris.map((i) => i.idPurPesananItem),
      );
      const poItemById = new Map(poItemRows.map((p) => [p.id, p]));
      const produkRows = await this.repo.listProdukRingkasHidupByIds(
        tx,
        [...new Set(baris.map((i) => i.idInvProduk))],
      );
      const produkById = new Map(produkRows.map((p) => [p.id, p]));
      // Pasangan konversi unik yang dibutuhkan — satu query inv_unit_konversi.
      const butuhKonversi = new Map<string, { dari: number; ke: number }>();
      for (const item of baris) {
        const poItem = poItemById.get(item.idPurPesananItem);
        const produk = produkById.get(item.idInvProduk);
        if (!poItem) {
          throw DomainError.badRequest(
            `Baris PO id ${item.idPurPesananItem} (sumber GR ${gr.gr.nomor}) tidak ditemukan.`,
          );
        }
        if (!produk) {
          throw DomainError.badRequest(
            `Produk id ${item.idInvProduk} pada GR ${gr.gr.nomor} tidak ditemukan / tidak aktif.`,
          );
        }
        if (poItem.idInvUnitUkur !== produk.idInvUnitUkur) {
          butuhKonversi.set(`${poItem.idInvUnitUkur}->${produk.idInvUnitUkur}`, {
            dari: poItem.idInvUnitUkur,
            ke: produk.idInvUnitUkur,
          });
        }
      }
      const faktorByKunci = new Map<string, number>();
      if (butuhKonversi.size > 0) {
        const konversiRows = await this.repo.listFaktorKonversi(tx, [...butuhKonversi.values()]);
        for (const k of konversiRows) {
          faktorByKunci.set(`${k.idUnitDari}->${k.idUnitKe}`, Number(k.faktor));
        }
      }
      const barisKonversi = baris.map((item) => {
        const poItem = poItemById.get(item.idPurPesananItem)!;
        const produk = produkById.get(item.idInvProduk)!;
        let faktor = 1;
        if (poItem.idInvUnitUkur !== produk.idInvUnitUkur) {
          const f = faktorByKunci.get(`${poItem.idInvUnitUkur}->${produk.idInvUnitUkur}`);
          if (f == null) {
            throw DomainError.conflict(
              `Konversi satuan beli→dasar tidak terdaftar untuk produk ${produk.nama} (INV-016).`,
              KODE_ERROR_INV.KOMBINASI_TIDAK_LENGKAP,
            );
          }
          faktor = f;
        }
        const qtyDasar = Math.round(item.qtyDiterima * faktor);
        if (qtyDasar < 1) {
          throw DomainError.conflict(
            `Hasil konversi qty ${item.qtyDiterima} × ${faktor} < 1 untuk produk ${produk.nama} — periksa faktor konversi (INV-016).`,
            KODE_ERROR_INV.KOMBINASI_TIDAK_LENGKAP,
          );
        }
        return { item, produk, qtyDasar };
      });

      // (e) HEADER + ITEMS satu UoW — nomor via numbering "MUT" yang sama.
      const kode = await this.numbering.next(tx, "inventory", "MUT", {
        prefix: "MUT/{MMyy}",
        padding: 4,
      });
      const tanggal = gr.gr.tanggalTerima ?? new Date();
      let header: HeaderRow;
      try {
        header = await this.repo.insertDokumen(tx, {
          entityId: newEntityId(),
          kode,
          jenis: "PENERIMAAN",
          status: "DRAFT",
          idLokasiSumber: sumber.id,
          idLokasiTujuan: tujuanId,
          tanggalDokumen: tanggal,
          idCoreUsersPenyusun: actorIdLonggar(ctx),
          alasan: null,
          // Soft-id GR sumber — TANPA FK (pola PP-02/03).
          idPurPenerimaan: gr.gr.id,
        });
      } catch (err) {
        // Partial unique uq_inv_mutasi_gr_ref — dua generate paralel GR sama:
        // race 23505 → 409 INV-022 (pesan bisnis, bukan 500).
        if (kodePg(err) === "23505") {
          throw DomainError.conflict(
            `GR ${gr.gr.nomor} sudah dimutasi — 1 GR = 1 mutasi (INV-022).`,
            KODE_ERROR_INV.GR_TIDAK_ELIGIBEL,
          );
        }
        throw err;
      }
      await this.sisipItems(
        tx,
        header,
        barisKonversi.map((b) => ({
          idInvProduk: b.produk.id,
          idInvLotSerial: null,
          idInvUnitUkur: b.produk.idInvUnitUkur,
          qtyDiminta: b.qtyDasar,
          idPurPenerimaanItem: b.item.id,
        })),
      );
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_mutasi_dokumen",
          entityId: String(header.id),
          action: "dari_gr",
          afterValue: {
            kode: header.kode,
            gr: gr.gr.nomor,
            nomorPo: gr.nomorPo,
            items: barisKonversi.length,
            totalQtyDasar: barisKonversi.reduce((a, b) => a + b.qtyDasar, 0),
          },
          actor: mutationActor(ctx),
        },
      ]);
      return this.beriToken(await this.muatSatu(header.id, tx));
    });
  }

  /* -------------------------------------------------------------- */
  /* Tulis                                                           */
  /* -------------------------------------------------------------- */

  /** Buat dokumen DRAFT (header + items satu UoW). */
  async create(
    input: {
      jenis: string;
      idLokasiSumber: number;
      idLokasiTujuan: number;
      tanggalDokumen?: string | null;
      alasan?: string | null;
      items: {
        idInvProduk: number;
        idInvLotSerial?: number | null;
        idInvUnitUkur: number;
        qtyDiminta: number;
      }[];
    },
    ctx: MutationContext,
  ): Promise<MutasiDokumenView> {
    return this.uow.withTransaction(async (tx) => {
      // Gerbang cakupan tulis (evaluasi di dalam tx — konsisten dengan insert):
      // minimal satu endpoint di gudang whitelist aktor → 409 INV-021.
      await this.assertLokasiDalamCakupan(
        tx,
        await this.cakupanGudang(tx, ctx),
        input.idLokasiSumber,
        input.idLokasiTujuan,
      );
      const kode = await this.numbering.next(tx, "inventory", "MUT", {
        prefix: "MUT/{MMyy}",
        padding: 4,
      });
      const tanggal = input.tanggalDokumen ? new Date(input.tanggalDokumen) : new Date();
      const header = await this.repo.insertDokumen(tx, {
        entityId: newEntityId(),
        kode,
        jenis: input.jenis as HeaderRow["jenis"],
        status: "DRAFT",
        // PATCH 08 — lokasi milik header (pola DO).
        idLokasiSumber: input.idLokasiSumber,
        idLokasiTujuan: input.idLokasiTujuan,
        tanggalDokumen: tanggal,
        idCoreUsersPenyusun: actorIdLonggar(ctx),
        alasan: input.alasan ?? null,
      });
      await this.sisipItems(tx, header, input.items);
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_mutasi_dokumen",
          entityId: String(header.id),
          action: "create_draft",
          afterValue: { kode: header.kode, jenis: header.jenis, items: input.items.length },
          actor: mutationActor(ctx),
        },
      ]);
      return this.beriToken(await this.muatSatu(header.id, tx));
    });
  }

  /** Ubah DRAFT — items REPLACE satu UoW. */
  async update(
    idRaw: string,
    input: {
      jenis?: string;
      idLokasiSumber?: number;
      idLokasiTujuan?: number;
      tanggalDokumen?: string | null;
      alasan?: string | null;
      items?: {
        idInvProduk: number;
        idInvLotSerial?: number | null;
        idInvUnitUkur: number;
        qtyDiminta: number;
      }[];
      version: number;
    },
    ctx: MutationContext,
  ): Promise<MutasiDokumenView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const scope = await this.cakupanGudang(tx, ctx);
      const header = await this.repo.assertDokumenById(tx, id);
      // Dokumen aktif di luar cakupan → 404 (paritas detail tersembunyi).
      await this.assertDokumenTerlihat(tx, header, scope);
      if (header.version !== input.version) {
        throw DomainError.conflict(
          `Versi dokumen tidak cocok (server ${header.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      if (header.status !== "DRAFT") {
        throw DomainError.conflict(
          `Dokumen ${header.kode} status ${header.status} — hanya DRAFT bisa diubah (INV-012).`,
          KODE_ERROR_INV.GERAKAN_FINAL,
        );
      }
      // Pasangan lokasi FINAL (input menimpa header) wajib dalam cakupan.
      await this.assertLokasiDalamCakupan(
        tx,
        scope,
        input.idLokasiSumber ?? header.idLokasiSumber,
        input.idLokasiTujuan ?? header.idLokasiTujuan,
      );
      const updated = await this.repo.updateDokumenById(tx, id, {
        jenis: (input.jenis ?? header.jenis) as HeaderRow["jenis"],
        idLokasiSumber: input.idLokasiSumber ?? header.idLokasiSumber,
        idLokasiTujuan: input.idLokasiTujuan ?? header.idLokasiTujuan,
        tanggalDokumen: input.tanggalDokumen ? new Date(input.tanggalDokumen) : header.tanggalDokumen,
        alasan: input.alasan !== undefined ? input.alasan : header.alasan,
        version: header.version + 1,
        updatedAt: new Date(),
      });
      if (input.items) {
        await this.gantiItems(tx, header.id, input.items);
      }
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_mutasi_dokumen",
          entityId: String(id),
          action: "update_draft",
          afterValue: { kode: updated.kode, version: updated.version },
          actor: mutationActor(ctx),
        },
      ]);
      return this.beriToken(await this.muatSatu(id, tx));
    });
  }

  /**
   * Ajukan DRAFT — CFG-INV-14 = WAJIB_APPROVAL → MENUNGGU_PERSETUJUAN;
   * default TANPA_APPROVAL → langsung DISETUJUI + posting baris gerakan.
   */
  async ajukan(
    idRaw: string,
    input: { version: number },
    ctx: MutationContext,
  ): Promise<MutasiDokumenView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const header = await this.repo.assertDokumenById(tx, id);
      await this.assertDokumenTerlihat(tx, header, await this.cakupanGudang(tx, ctx));
      if (header.version !== input.version) {
        throw DomainError.conflict(
          `Versi dokumen tidak cocok (server ${header.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      if (header.status !== "DRAFT") {
        throw DomainError.conflict(
          `Dokumen ${header.kode} status ${header.status} — ajukan hanya utk DRAFT (INV-012).`,
          KODE_ERROR_INV.GERAKAN_FINAL,
        );
      }
      const mode = ((await this.config.getString("inventory", "CFG-INV-14", "TANPA_APPROVAL")) ?? "")
        .toUpperCase();
      if (mode === "WAJIB_APPROVAL") {
        await this.repo.updateDokumenById(tx, id, {
          status: "MENUNGGU_PERSETUJUAN",
          version: header.version + 1,
          updatedAt: new Date(),
        });
        await this.audit.append(tx, [
          {
            moduleKey: "inventory",
            entityType: "inv_mutasi_dokumen",
            entityId: String(id),
            action: "ajukan",
            afterValue: { status: "MENUNGGU_PERSETUJUAN" },
            actor: mutationActor(ctx),
          },
        ]);
        return this.beriToken(await this.muatSatu(id, tx));
      }
      const disetujui = await this.repo.updateDokumenById(tx, id, {
        status: "DISETUJUI",
        version: header.version + 1,
        updatedAt: new Date(),
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_mutasi_dokumen",
          entityId: String(id),
          action: "ajukan",
          afterValue: { status: "DISETUJUI" },
          actor: mutationActor(ctx),
        },
      ]);
      const items = await this.repo.listItemsHidupByDokumen(tx, id);
      await this.postingGerakan(tx, disetujui, items, ctx);
      return this.beriToken(await this.muatSatu(id, tx));
    });
  }

  /** Keputusan approval — SoD penyusun ≠ penyetuju (INV-004). */
  async keputusan(
    idRaw: string,
    input: { keputusan: "SETUJUI" | "TOLAK"; alasan?: string | null },
    ctx: MutationContext,
  ): Promise<MutasiDokumenView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const header = await this.repo.assertDokumenById(tx, id);
      // Penyetuju wajib melihat dokumen — di luar cakupan → 404.
      await this.assertDokumenTerlihat(tx, header, await this.cakupanGudang(tx, ctx));
      if (header.status !== "MENUNGGU_PERSETUJUAN") {
        throw DomainError.conflict(
          `Dokumen ${header.kode} status ${header.status} — keputusan hanya utk MENUNGGU_PERSETUJUAN (INV-012).`,
          KODE_ERROR_INV.GERAKAN_FINAL,
        );
      }
      if (header.idCoreUsersPenyusun != null && header.idCoreUsersPenyusun === actorIdLonggar(ctx)) {
        throw DomainError.conflict(
          "SoD: penyusun tidak boleh memutuskan dokumennya sendiri (INV-004).",
          KODE_ERROR_INV.SOD_DILANGGAR,
        );
      }
      if (input.keputusan === "TOLAK") {
        await this.repo.updateDokumenById(tx, id, {
          status: "DITOLAK",
          idCoreUsersPenyetuju: actorIdLonggar(ctx),
          alasan: input.alasan ?? header.alasan,
          version: header.version + 1,
          updatedAt: new Date(),
        });
        await this.audit.append(tx, [
          {
            moduleKey: "inventory",
            entityType: "inv_mutasi_dokumen",
            entityId: String(id),
            action: "keputusan",
            afterValue: { status: "DITOLAK", alasan: input.alasan ?? null },
            severity: "warning",
            actor: mutationActor(ctx),
          },
        ]);
        return this.beriToken(await this.muatSatu(id, tx));
      }
      const disetujui = await this.repo.updateDokumenById(tx, id, {
        status: "DISETUJUI",
        idCoreUsersPenyetuju: actorIdLonggar(ctx),
        version: header.version + 1,
        updatedAt: new Date(),
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_mutasi_dokumen",
          entityId: String(id),
          action: "keputusan",
          afterValue: { status: "DISETUJUI" },
          actor: mutationActor(ctx),
        },
      ]);
      const items = await this.repo.listItemsHidupByDokumen(tx, id);
      await this.postingGerakan(tx, disetujui, items, ctx);
      return this.beriToken(await this.muatSatu(id, tx));
    });
  }

  /** Batal draft/pengajuan — alasan wajib (INV-005). */
  async batal(
    idRaw: string,
    input: { alasan: string },
    ctx: MutationContext,
  ): Promise<MutasiDokumenView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const header = await this.repo.assertDokumenById(tx, id);
      await this.assertDokumenTerlihat(tx, header, await this.cakupanGudang(tx, ctx));
      if (header.status !== "DRAFT" && header.status !== "MENUNGGU_PERSETUJUAN") {
        throw DomainError.conflict(
          `Dokumen ${header.kode} status ${header.status} — batal hanya utk DRAFT/MENUNGGU (INV-012).`,
          KODE_ERROR_INV.GERAKAN_FINAL,
        );
      }
      await this.repo.updateDokumenById(tx, id, {
        status: "DIBATALKAN",
        alasan: input.alasan,
        version: header.version + 1,
        updatedAt: new Date(),
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_mutasi_dokumen",
          entityId: String(id),
          action: "batal",
          beforeValue: { status: header.status },
          afterValue: { status: "DIBATALKAN", alasan: input.alasan },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
      return this.beriToken(await this.muatSatu(id, tx));
    });
  }

  /** Hapus DRAFT lunak (header + items CASCADE soft) — jejak tetap ada. */
  async remove(idRaw: string, ctx: MutationContext): Promise<{ ok: true }> {
    const id = Number(idRaw);
    await this.uow.withTransaction(async (tx) => {
      const header = await this.repo.assertDokumenById(tx, id);
      await this.assertDokumenTerlihat(tx, header, await this.cakupanGudang(tx, ctx));
      if (header.status !== "DRAFT") {
        throw DomainError.conflict(
          `Dokumen ${header.kode} status ${header.status} — hanya DRAFT bisa dihapus (INV-012).`,
          KODE_ERROR_INV.GERAKAN_FINAL,
        );
      }
      await this.repo.softDeleteDokumenById(tx, id);
      await this.repo.softDeleteItemsHidupByDokumen(tx, id);
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_mutasi_dokumen",
          entityId: String(id),
          action: "delete",
          beforeValue: { kode: header.kode },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
    });
    return { ok: true };
  }

  /* -------------------------------------------------------------- */
  /* Posting                                                         */
  /* -------------------------------------------------------------- */

  /**
   * Posting baris `inv_gerakan_stok` per item — status DRAFT (saldo berubah
   * saat konfirmasi SELESAI via alur gerakan yang ada). Kunci idempoten per
   * item: retry posting → kunci sama → unique index menahan duplikat.
   *
   * RF2 — header gerakan kini ber-entity_id_sumber NOMOR DOKUMEN mutasi
   * (header.kode, bukan entity UUID — keputusan 2026-11-28; pre-check
   * idempoten posting + backstop uq_inv_gerakan_header_nomor); baris tetap
   * {entity}:{itemId} (uq_inv_gerakan_idempoten).
   *
   * Patch 59 — mutasi dari GR (header.id_pur_penerimaan terisi): jenis_sumber
   * "GR-PO" (varchar(50) bebas; entity_id_sumber TETAP {mutasiEntityId}:{itemId}
   * — idempoten uq_inv_gerakan_idempoten tetap bekerja) + kolom nilaiPersatuan
   * diisi harga PO net ÷ faktor konversi per satuan dasar (harga ×
   * (1 − diskon_persen/100), join pur_pesanan_item) — dijonsumsi fallback
   * valuasi konfirmasi (gerakan.service: STANDAR/AVCO biayaMasuk). Mutasi
   * manual tidak mengisi nilai (perilaku lama tetap).
   */
  private async postingGerakan(
    tx: Tx,
    header: HeaderRow,
    items: ItemRow[],
    ctx: MutationContext,
  ) {
    // Idempoten posting (RF2): satu dokumen MUTASI/GR-PO = satu header gerakan
    // ber entity_id_sumber = nomor dokumen mutasi (header.kode). Posting ulang
    // (klik dobel / event ulang) = no-op aman + jejak audit; unique DB tetap
    // backstop race (uq_inv_gerakan_header_nomor + uq_inv_gerakan_idempoten baris).
    const sudahDiposting = await this.repo.muatGerakanSumber(tx, header.kode);
    if (sudahDiposting) {
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_mutasi_dokumen_posting",
          entityId: String(header.id),
          action: "posting_dibuang_idempoten",
          afterValue: { kode: header.kode },
          actor: mutationActor(ctx),
        },
      ]);
      return;
    }
    const aktor = actorIdLonggar(ctx);
    const dariGr = header.idPurPenerimaan != null;
    const nilaiByItem = dariGr
      ? await this.hargaSatuanPoByItemId(tx, items.map((i) => i.id))
      : new Map<number, number>();
    // PATCH 09 — posting = HEADER gerakan (nomor = kode dokumen mutasi,
    // lokasi dari dokumen mutasi — pola DO) + baris detail per item polos.
    const gerakanHeader = await this.repo.insertGerakanHeader(tx, {
      entityId: newEntityId(),
      nomorDokumen: header.kode,
      jenis: header.jenis,
      status: "DRAFT",
      tanggalJadwal: header.tanggalDokumen,
      jenisSumber: dariGr ? "GR-PO" : "MUTASI",
      // entity_id_sumber header = nomor dokumen mutasi (MUT/MMyy/seq) — keputusan 2026-11-28.
      entityIdSumber: header.kode,
      idCoreUsers: aktor,
      idCoreUsersPenyusun: aktor,
      idLokasiSumber: header.idLokasiSumber,
      idLokasiTujuan: header.idLokasiTujuan,
    });
    for (const item of items) {
      const nilai = nilaiByItem.get(item.id);
      await this.repo.insertGerakanStokAbaikanDuplikat(tx, {
        entityId: newEntityId(),
        idInvGerakanHeader: gerakanHeader.id,
        idInvProduk: item.idInvProduk,
        idInvLotSerial: item.idInvLotSerial,
        idInvUnitUkur: item.idInvUnitUkur,
        qtyDiminta: item.qtyDiminta,
        qtySelesai: 0,
        // Patch 59 — nilai bawaan GR-PO (harga PO net per satuan dasar);
        // NULL untuk mutasi manual (fallback valuasi harga_biaya tetap).
        nilaiPersatuan: nilai != null ? putus4(nilai).toFixed(4) : null,
        entityIdSumber: `${header.entityId}:${item.id}`,
      });
    }
    await this.audit.append(tx, [
      {
        moduleKey: "inventory",
        entityType: "inv_mutasi_dokumen_posting",
        entityId: String(header.id),
        action: "posting",
        afterValue: { kode: header.kode, items: items.length },
        actor: mutationActor(ctx),
      },
    ]);
  }

  /* -------------------------------------------------------------- */
  /* Cakupan data — dimensi 'storages' (evaluator core/rbac)          */
  /* -------------------------------------------------------------- */

  /** Keputusan scope gudang aktor — evaluasi di executor tsb (tx-aware). */
  private cakupanGudang(
    exec: Db | Tx,
    ctx: MutationContext,
  ): Promise<DataScopeDecision> {
    return this.dataScope.filterStoragesIds(exec, ctx.actor);
  }

  /**
   * Keanggotaan dokumen dalam cakupan ("party semantics"): terlihat bila
   * minimal SATU endpoint (sumber ATAU tujuan) berada di gudang whitelist —
   * transfer keluar/masuk gudang aktor tetap terlihat agar stok gudangnya
   * rekonsiliasi (blueprint inv §3.3/A-05). Lokasi virtual tanpa gudang
   * (id_inv_gudang NULL) tidak pernah masuk whitelist.
   */
  private async dokumenTerlihat(
    exec: Db | Tx,
    scope: DataScopeDecision,
    idLokasiSumber: number,
    idLokasiTujuan: number,
  ): Promise<boolean> {
    if (scope.mode === "SEMUA") return true;
    if (scope.mode === "DENY_ALL") return false;
    const rows = await this.repo.listGudangLokasiPasangan(exec, idLokasiSumber, idLokasiTujuan);
    const whitelist = new Set(scope.ids!);
    return rows.some((r) => r.gudang != null && whitelist.has(r.gudang));
  }

  /** Visibilitas by id — di luar cakupan → 404 (paritas "tidak ada data"). */
  private async assertDokumenTerlihat(
    exec: Db | Tx,
    header: Pick<HeaderRow, "id" | "idLokasiSumber" | "idLokasiTujuan">,
    scope: DataScopeDecision,
  ): Promise<void> {
    if (
      !(await this.dokumenTerlihat(exec, scope, header.idLokasiSumber, header.idLokasiTujuan))
    ) {
      throw errDokumenTersembunyi(header.id);
    }
  }

  /**
   * Gerbang tulis lokasi (create/update): dokumen boleh disusun bila minimal
   * satu endpoint di gudang whitelist aktor — paritas visibilitas list/detail.
   * Di luar cakupan → 409 INV-021 (lokasi adalah master yang aktor ketahui;
   * beda dengan dokumen tersembunyi yang 404).
   */
  private async assertLokasiDalamCakupan(
    exec: Db | Tx,
    scope: DataScopeDecision,
    idLokasiSumber: number,
    idLokasiTujuan: number,
  ): Promise<void> {
    if (scope.mode === "SEMUA") return;
    if (await this.dokumenTerlihat(exec, scope, idLokasiSumber, idLokasiTujuan)) return;
    throw DomainError.conflict(
      "Lokasi sumber/tujuan di luar whitelist data-scope Anda (dimensi 'storages').",
      KODE_ERROR_INV.LOKASI_TIDAK_DIIZINKAN,
    );
  }

  /* -------------------------------------------------------------- */
  /* Internal                                                        */
  /* -------------------------------------------------------------- */

  private async sisipItems(
    tx: Tx,
    header: HeaderRow,
    items: {
      idInvProduk: number;
      idInvLotSerial?: number | null;
      idInvUnitUkur: number;
      qtyDiminta: number;
      /** Patch 59 — soft-id baris GR sumber (NULL = item manual). */
      idPurPenerimaanItem?: number | null;
    }[],
  ) {
    // Snapshot nama produk + validasi referensi hidup.
    const produkIds = [...new Set(items.map((i) => i.idInvProduk))];
    const produkRows = produkIds.length
      ? await this.repo.listNamaProdukHidupByIds(tx, produkIds)
      : [];
    const namaById = new Map(produkRows.map((r) => [r.id, r.nama]));
    for (const item of items) {
      if (!namaById.has(item.idInvProduk)) {
        throw DomainError.badRequest(
          `Produk id ${item.idInvProduk} tidak ditemukan / tidak aktif.`,
        );
      }
    }
    if (items.length > 0) {
      await this.repo.insertItems(
        tx,
        items.map((i) => ({
          entityId: newEntityId(),
          idInvMutasiDokumen: header.id,
          idInvProduk: i.idInvProduk,
          idInvLotSerial: i.idInvLotSerial ?? null,
          idInvUnitUkur: i.idInvUnitUkur,
          qtyDiminta: i.qtyDiminta,
          namaProduk: namaById.get(i.idInvProduk)!,
          idPurPenerimaanItem: i.idPurPenerimaanItem ?? null,
        })),
      );
    }
  }

  /** REPLACE items draft — soft delete lama + sisip baru (satu UoW). */
  private async gantiItems(
    tx: Tx,
    idDokumen: number,
    items: {
      idInvProduk: number;
      idInvLotSerial?: number | null;
      idInvUnitUkur: number;
      qtyDiminta: number;
      /** Patch 59 — soft-id baris GR sumber (NULL = item manual). */
      idPurPenerimaanItem?: number | null;
    }[],
  ) {
    await this.repo.softDeleteItemsHidupByDokumen(tx, idDokumen);
    const header = { id: idDokumen } as HeaderRow;
    await this.sisipItems(tx, header, items);
  }

  private async muatSatu(id: number, exec: Db | Tx): Promise<MutasiDokumenView> {
    const row = await this.repo.findDokumenDenganRefById(exec, id);
    if (!row) throw errDokumenTersembunyi(id);
    const items = await this.muatItemViews(exec, id);
    const posting = await this.repo.hitungGerakanDipostingNomor(exec, row.dok.kode);
    const v = toView(row.dok, row.penyusun, row.penyetuju, items, posting, row.nomorGr, row.nomorPo);
    v.namaLokasiSumber = row.namaSumber;
    v.namaLokasiTujuan = row.namaTujuan;
    return v;
  }

  private async muatItemViews(exec: Db | Tx, idDokumen: number) {
    const rows = await this.repo.listItemBarisByDokumen(exec, idDokumen);
    // Patch 59 — harga PO net per satuan dasar untuk item berjejak GR
    // (recomputasi sama persis dengan posting — sumber helper yang sama).
    const hargaPo = await this.hargaSatuanPoByItemId(exec, rows.map((r) => r.item.id));
    return rows.map((r) => toItemView(r, hargaPo));
  }

  /**
   * Harga PO net per satuan dasar per item mutasi (patch 59) — SUMBER
   * TUNGGAL view (muatItemViews) & posting (postingGerakan) sehingga nilai
   * yang ditulis inv_gerakan_stok.nilai_persatuan identik dengan yang
   * tampil di view: net = pur_pesanan_item.harga × (1 − diskon_persen/100)
   * (formula `nilaiBaris` PUR); dibagi faktor konversi — faktor =
   * qtyDiminta / qtyGR (qty dasar = qty GR × faktor konversi saat
   * generate); bila satuan beli = satuan dasar → faktor 1. Item tanpa
   * jejak GR tidak masuk map (→ null di view, fallback valuasi manual).
   */
  private async hargaSatuanPoByItemId(
    exec: Db | Tx,
    itemIds: number[],
  ): Promise<Map<number, number>> {
    const map = new Map<number, number>();
    if (itemIds.length === 0) return map;
    const rows = await this.repo.listHargaSatuanPoBaris(exec, itemIds);
    for (const r of rows) {
      const satuanSama = r.idUnitBeli === r.idUnitDasar;
      const faktor =
        satuanSama || r.qtyGr <= 0 || r.qtyDiminta <= 0 ? 1 : r.qtyDiminta / r.qtyGr;
      const net = Number(r.harga) * (1 - (r.diskon != null ? Number(r.diskon) : 0) / 100);
      map.set(r.idItem, putus4(net / faktor));
    }
    return map;
  }
}
