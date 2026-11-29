/**
 * Service Penyesuaian Stok (INV-F08/F12) — dokumen penyesuaian/cycle count/
 * scrap (header + LINE, satu UoW).
 *
 * Aturan (INV-BR04/BR05, kartu §4):
 *  - draft dibuat dengan snapshot nama_produk + qty_selisih dihitung app;
 *  - ajukan: lewati ambang CFG-INV-08/09 (lewatiAmbangApproval) →
 *    MENUNGGU_PERSETUJUAN; tanpa ambang → langsung DISETUJUI + posting
 *    gerakan PENYESUAIAN + recompute (aktor sistem);
 *  - keputusan: SoD penyusun ≠ penyetuju (server-side, INV-004); SETUJUI →
 *    gerakan per item selisih ≠ 0 (plus = ADJ-VIRTUAL → lokasi item; minus =
 *    lokasi item → ADJ-VIRTUAL; nilai dari biaya_satuan; SELESAI) + M16 per
 *    gerakan; DITOLAK → simpan alasan di alasan_keputusan;
 *  - batal: hanya DRAFT/MENUNGGU_PERSETUJUAN, alasan wajib (INV-005);
 *  - kemasan (ddl/54): item boleh entry ber-KEMASAN — server OTORITAS
 *    konversi: qty_hitung := qty_kemasan_hitung × kemasan.qty_isi (snapshot
 *    isi_per_kemasan dibekukan di baris) sehingga ledger selalu menerima qty
 *    SATUAN TERKECIL; kemasan wajib milik produk & ber-unit dasar produk
 *    (kemasan ber-unit non-dasar → 400, konversi-chain = rekomendasi
 *    terpisah); resolver barcode terpadu (D-37) PRODUK→LOT→KEMASAN untuk
 *    mode entri scanner.
 *
 * Gelombang 3 (slim in place): semua query Drizzle pindah ke
 * PenyesuaianRepository (repositories/operasi/penyesuaian.repository.ts —
 * SATU-SATUNYA pengguna schema, termasuk mapper view & resolver barcode);
 * service = orkestrasi UoW + audit + outbox M16 + numbering + config
 * CFG-INV-08/09 + otoritas konversi kemasan + valuasi FIFO (D-27) +
 * pemetaan 409 ck_inv_saldo_on_hand.
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { ModuleConfigService } from "@/core/config";
import { DomainError, pkCipher, type PkCipher } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import { newEntityId, NumberingService } from "@/core/numbering";
import { OutboxService } from "@/core/outbox";
import {
  KODE_ERROR_INV,
  hitungSelisih,
  lewatiAmbangApproval,
  type BarcodeResolveView,
  type PenyesuaianView,
} from "@nexierp/schemas";

import { konsumsiLapisanFifo, nilaiPersatuanFifo } from "@/modules/inv/domain/valuasi";
import {
  PenyesuaianRepository,
  type InvGerakanHeaderRow,
  type InvPenyesuaianItemsRow,
  type InvPenyesuaianStokRow,
} from "@/modules/inv/repositories/operasi/penyesuaian.repository";
import { recomputeSaldoStok } from "@/modules/inv/repositories/stok/recompute-saldo.repository";
import {
  actorId,
  mutationActor,
  parseIdPositif,
  type MutationContext,
} from "@/modules/inv/shared/inv.views";
import { KODE_LOKASI_ADJ } from "@/modules/inv/types/penyesuaian-types";

type HeaderRow = InvPenyesuaianStokRow;
type ItemRow = InvPenyesuaianItemsRow;

@Injectable()
export class PenyesuaianService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly numbering: NumberingService,
    private readonly outbox: OutboxService,
    private readonly config: ModuleConfigService,
    private readonly repo: PenyesuaianRepository,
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
  private beriToken(v: PenyesuaianView): PenyesuaianView {
    return { ...v, token: this.cipher.encryptId(v.id) };
  }

  /* -------------------------------------------------------------- */
  /* Baca                                                            */
  /* -------------------------------------------------------------- */

  /** Daftar penyesuaian — header + items (kelompok kecil) + filter status/jenis. */
  async list(query: unknown) {
    const page = await this.repo.listPenyesuaian(this.db, query);
    // Token PK tersamar per baris (URL halaman form — pola pemasok PUR).
    return { ...page, data: page.data.map((v) => this.beriToken(v)) };
  }

  /** Detail penyesuaian — items lengkap; 404 INV-018. */
  async get(idRaw: string): Promise<PenyesuaianView> {
    return this.beriToken(await this.repo.muatSatu(this.db, this.resolusiId(idRaw)));
  }

  /* -------------------------------------------------------------- */
  /* Draft                                                           */
  /* -------------------------------------------------------------- */

  /** Buat draft — header + items SATU UoW; kode ADJ via penomoran. */
  async create(
    input: {
      jenis: "PENYESUAIAN" | "CYCLE_COUNT" | "SCRAP";
      idInvGudang: number;
      tanggalDokumen?: string | null;
      alasan?: string | null;
      items: {
        idInvProduk: number;
        idInvLotSerial?: number | null;
        idInvLokasiStok: number;
        idInvUnitUkur: number;
        idInvKemasan?: number | null;
        qtyKemasanHitung?: number | null;
        qtySistem: number;
        qtyHitung: number;
        qtySelisih: number;
        biayaSatuan?: number | null;
      }[];
    },
    ctx: MutationContext,
  ): Promise<PenyesuaianView> {
    return this.uow.withTransaction(async (tx) => {
      const gudang = await this.repo.findGudangHidupById(tx, input.idInvGudang);
      if (!gudang) {
        throw DomainError.notFound(
          `Gudang id ${input.idInvGudang} tidak ditemukan.`,
          KODE_ERROR_INV.TIDAK_DITEMUKAN,
        );
      }
      const kode = await this.numbering.next(tx, "inventory", "ADJ", {
        prefix: "ADJ/{MMyy}",
        padding: 4,
      });
      const tanggal = input.tanggalDokumen ? new Date(input.tanggalDokumen) : new Date();
      const header = await this.repo.insertPenyesuaian(tx, {
        entityId: newEntityId(),
        kode,
        jenis: input.jenis,
        status: "DRAFT",
        idInvGudang: input.idInvGudang,
        tanggalDokumen: tanggal,
        idCoreUsersPenyusun: actorId(ctx),
        alasan: input.alasan ?? null,
      });
      await this.sisipItems(tx, header.id, header.entityId, input.items);
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_penyesuaian_stok",
          entityId: String(header.id),
          action: "create_draft",
          afterValue: { kode: header.kode, jenis: header.jenis, items: input.items.length },
          actor: mutationActor(ctx),
        },
      ]);
      return this.beriToken(await this.repo.muatSatu(tx, header.id));
    });
  }

  /** Ubah draft — items REPLACE penuh; hanya status DRAFT. */
  async update(
    idRaw: string,
    input: {
      jenis?: "PENYESUAIAN" | "CYCLE_COUNT" | "SCRAP";
      tanggalDokumen?: string | null;
      alasan?: string | null;
      items?: {
        idInvProduk: number;
        idInvLotSerial?: number | null;
        idInvLokasiStok: number;
        idInvUnitUkur: number;
        idInvKemasan?: number | null;
        qtyKemasanHitung?: number | null;
        qtySistem: number;
        qtyHitung: number;
        qtySelisih: number;
        biayaSatuan?: number | null;
      }[];
      version: number;
    },
    ctx: MutationContext,
  ): Promise<PenyesuaianView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const header = await this.repo.assertPenyesuaianById(tx, id);
      if (header.status !== "DRAFT") {
        throw DomainError.conflict(
          `Penyesuaian ${header.kode} status ${header.status} — hanya DRAFT bisa diubah (INV-012).`,
          KODE_ERROR_INV.GERAKAN_FINAL,
        );
      }
      if (header.version !== input.version) {
        throw DomainError.conflict(
          `Versi penyesuaian tidak cocok (server ${header.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      await this.repo.updatePenyesuaianById(tx, id, {
        jenis: input.jenis ?? header.jenis,
        tanggalDokumen: input.tanggalDokumen ? new Date(input.tanggalDokumen) : header.tanggalDokumen,
        alasan: input.alasan !== undefined ? input.alasan : header.alasan,
        version: header.version + 1,
        updatedAt: new Date(),
      });
      if (input.items != null) {
        // Soft delete item lama + sisip item baru (satu UoW).
        await this.repo.softDeleteItemsHidupByHeader(tx, id);
        await this.sisipItems(tx, id, header.entityId, input.items);
      }
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_penyesuaian_stok",
          entityId: String(id),
          action: "update_draft",
          afterValue: { version: header.version + 1 },
          actor: mutationActor(ctx),
        },
      ]);
      return this.beriToken(await this.repo.muatSatu(tx, id));
    });
  }

  /* -------------------------------------------------------------- */
  /* Ajukan & keputusan                                              */
  /* -------------------------------------------------------------- */

  /**
   * Ajukan draft — di atas ambang CFG-INV-08/09 → MENUNGGU_PERSETUJUAN;
   * di bawah ambang → langsung DISETUJUI + posting gerakan (aktor sistem).
   */
  async ajukan(
    idRaw: string,
    input: { version: number },
    ctx: MutationContext,
  ): Promise<PenyesuaianView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const header = await this.repo.assertPenyesuaianById(tx, id);
      if (header.status !== "DRAFT") {
        throw DomainError.conflict(
          `Penyesuaian ${header.kode} status ${header.status} — hanya DRAFT bisa diajukan (INV-012).`,
          KODE_ERROR_INV.GERAKAN_FINAL,
        );
      }
      if (header.version !== input.version) {
        throw DomainError.conflict(
          `Versi penyesuaian tidak cocok (server ${header.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      const items = (await this.repo.muatItems(tx, [id])).get(id) ?? [];
      const mode = ((await this.config.getString("inventory", "CFG-INV-08", "TANPA_APPROVAL")) ??
        "TANPA_APPROVAL") as "TANPA_APPROVAL" | "DI_ATAS_AMBANG" | "SEMUA";
      const ambangJson = await this.config.getJson<{ ambangQty: number | null; ambangNilai: number | null }>(
        "inventory",
        "CFG-INV-09",
        { ambangQty: null, ambangNilai: null },
        tx,
      );
      const lewati = lewatiAmbangApproval(
        mode,
        items.map((i) => ({
          qtySelisih: i.qtySelisih,
          nilaiSelisih: i.qtySelisih * Number(i.biayaSatuan ?? 0),
        })),
        ambangJson?.ambangQty ?? null,
        ambangJson?.ambangNilai ?? null,
      );

      if (lewati) {
        await this.repo.updatePenyesuaianById(tx, id, {
          status: "MENUNGGU_PERSETUJUAN",
          version: header.version + 1,
          updatedAt: new Date(),
        });
        await this.audit.append(tx, [
          {
            moduleKey: "inventory",
            entityType: "inv_penyesuaian_stok",
            entityId: String(id),
            action: "ajukan",
            afterValue: { status: "MENUNGGU_PERSETUJUAN" },
            actor: mutationActor(ctx),
          },
        ]);
        return this.beriToken(await this.repo.muatSatu(tx, id));
      }

      // Tanpa ambang — auto approve (aktor sistem, penyetuju NULL) + posting.
      await this.postingGerakan(tx, header, items, ctx);
      await this.repo.updatePenyesuaianById(tx, id, {
        status: "DISETUJUI",
        version: header.version + 1,
        updatedAt: new Date(),
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_penyesuaian_stok",
          entityId: String(id),
          action: "ajukan_auto_approve",
          afterValue: { status: "DISETUJUI" },
          actor: mutationActor(ctx),
        },
      ]);
      return this.beriToken(await this.repo.muatSatu(tx, id));
    });
  }

  /**
   * Keputusan auditor — SoD penyusun ≠ penyetuju server-side (INV-004);
   * SETUJUI → posting gerakan PENYESUAIAN per item selisih ≠ 0; DITOLAK →
   * simpan alasan (wajib, divalidasi schema).
   */
  async keputusan(
    idRaw: string,
    input: { keputusan: "SETUJUI" | "TOLAK"; alasan?: string | null },
    ctx: MutationContext,
  ): Promise<PenyesuaianView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const header = await this.repo.assertPenyesuaianById(tx, id);
      if (header.status !== "MENUNGGU_PERSETUJUAN") {
        throw DomainError.conflict(
          `Penyesuaian ${header.kode} status ${header.status} — keputusan hanya utk MENUNGGU_PERSETUJUAN (INV-012).`,
          KODE_ERROR_INV.GERAKAN_FINAL,
        );
      }
      // SoD (INV-BR04): penyusun tidak boleh menyetujui dokumennya sendiri.
      const aktor = actorId(ctx);
      if (aktor != null && header.idCoreUsersPenyusun === aktor) {
        throw DomainError.conflict(
          "SoD dilanggar — penyusun penyesuaian tidak boleh menjadi penyetujunya (INV-004).",
          KODE_ERROR_INV.SOD_DILANGGAR,
        );
      }
      const items = (await this.repo.muatItems(tx, [id])).get(id) ?? [];
      if (input.keputusan === "SETUJUI") {
        await this.postingGerakan(tx, header, items, ctx);
        await this.repo.updatePenyesuaianById(tx, id, {
          status: "DISETUJUI",
          idCoreUsersPenyetuju: aktor,
          // Gap kontrak tercatat: DDL tidak punya kolom alasan_keputusan —
          // jejak keputusan disimpan di kolom `alasan` (satu kolom).
          alasan: input.alasan ?? header.alasan,
          version: header.version + 1,
          updatedAt: new Date(),
        });
      } else {
        await this.repo.updatePenyesuaianById(tx, id, {
          status: "DITOLAK",
          idCoreUsersPenyetuju: aktor,
          alasan: input.alasan ?? null,
          version: header.version + 1,
          updatedAt: new Date(),
        });
      }
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_penyesuaian_stok",
          entityId: String(id),
          action: `keputusan_${input.keputusan === "SETUJUI" ? "setujui" : "tolak"}`,
          afterValue: { keputusan: input.keputusan, alasan: input.alasan ?? null },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
      return this.beriToken(await this.repo.muatSatu(tx, id));
    });
  }

  /** Batal draft/pengajuan — alasan wajib (INV-005). */
  async batal(
    idRaw: string,
    input: { alasan: string },
    ctx: MutationContext,
  ): Promise<PenyesuaianView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const header = await this.repo.assertPenyesuaianById(tx, id);
      if (header.status !== "DRAFT" && header.status !== "MENUNGGU_PERSETUJUAN") {
        throw DomainError.conflict(
          `Penyesuaian ${header.kode} status ${header.status} — hanya DRAFT/MENUNGGU_PERSETUJUAN bisa dibatalkan (INV-012).`,
          KODE_ERROR_INV.GERAKAN_FINAL,
        );
      }
      await this.repo.updatePenyesuaianById(tx, id, {
        status: "DIBATALKAN",
        alasan: input.alasan,
        version: header.version + 1,
        updatedAt: new Date(),
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_penyesuaian_stok",
          entityId: String(id),
          action: "batal",
          afterValue: { status: "DIBATALKAN", alasan: input.alasan },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
      return this.beriToken(await this.repo.muatSatu(tx, id));
    });
  }

  /* -------------------------------------------------------------- */
  /* Internal                                                        */
  /* -------------------------------------------------------------- */

  /**
   * Lapisan FIFO utk gerakan PENYESUAIAN SELESAI (D-27):
   *  - plus  → INSERT inv_lapisan_biaya (nomor dokumen ADJ sebagai dokumen masuk);
   *  - minus → konsumsi lapisan tertua (lot dicocokkan bila item berlot);
   *    lapisan kurang → fallback harga_biaya (tidak menggagalkan posting).
   * Hanya produk kategori FIFO yang diproses — kategori lain dilewati.
   */
  private async catatLapisanFifo(
    tx: Tx,
    item: ItemRow,
    plus: boolean,
    qty: number,
    kodeDokumen: string,
    idGerakan: number,
  ): Promise<void> {
    const ref = await this.repo.findRefValuasiProduk(tx, item.idInvProduk);
    if (!ref || ref.metode !== "FIFO") return;
    if (plus) {
      const biaya = Number(item.biayaSatuan ?? ref.hargaBiaya ?? 0);
      await this.repo.insertLapisanBiaya(tx, {
        entityId: newEntityId(),
        idInvProduk: item.idInvProduk,
        idInvLotSerial: item.idInvLotSerial,
        nomorDokumenMasuk: kodeDokumen,
        tanggalMasuk: new Date(),
        qtyMasuk: qty,
        qtyTerpakai: 0,
        biayaPersatuan: biaya.toFixed(4),
      });
      return;
    }
    const lapisanRows = await this.repo.listLapisanFifoTerbuka(
      tx,
      item.idInvProduk,
      item.idInvLotSerial ?? null,
    );
    const hasil = konsumsiLapisanFifo(
      lapisanRows.map((l) => ({
        id: l.id,
        sisa: l.qtyMasuk - l.qtyTerpakai,
        biaya: Number(l.biayaPersatuan),
      })),
      qty,
    );
    for (const p of hasil.pemakaian) {
      await this.repo.tambahQtyTerpakaiLapisan(tx, p.id, p.qty);
    }
    // Fallback lapisan kurang → nilai gerakan tetap biaya_satuan snapshot;
    // catat di audit posting (nilai_persatuan tidak diubah di sini — sudah
    // ditetapkan dari biaya_satuan item).
    if (hasil.fallbackQty > 0) {
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_gerakan_stok",
          entityId: String(idGerakan),
          action: "valuasi_fifo_fallback",
          afterValue: { nomor: kodeDokumen, fallback_qty: hasil.fallbackQty },
          severity: "warning",
          actor: { idCoreUsers: null, actorName: "system" },
        },
      ]);
    }
    // Nilai gerakan minus = rata-rata tertimbang lapisan (konsisten D-27).
    if (hasil.pemakaian.length > 0) {
      const nilai = nilaiPersatuanFifo(hasil, qty, Number(ref.hargaBiaya ?? 0));
      await this.repo.setNilaiPersatuanGerakan(tx, idGerakan, nilai.toFixed(4));
    }
  }

  /**
   * Sisip baris item — snapshot nama produk + qty_selisih hitung app.
   * OTORITAS KONVERSI KEMASAN (ddl/54): baris ber-kemasan dihitung ulang
   * server — qty_hitung := qty_kemasan_hitung × kemasan.qty_isi (satuan
   * terkecil, kontrak readmodel inv_saldo_stok), mismatch kiriman FE → 400;
   * faktor isi dibekukan sebagai snapshot isi_per_kemasan di baris.
   */
  private async sisipItems(
    tx: Tx,
    headerId: number,
    headerEntityId: string,
    items: {
      idInvProduk: number;
      idInvLotSerial?: number | null;
      idInvLokasiStok: number;
      idInvUnitUkur: number;
      idInvKemasan?: number | null;
      qtyKemasanHitung?: number | null;
      qtySistem: number;
      qtyHitung: number;
      qtySelisih: number;
      biayaSatuan?: number | null;
    }[],
  ) {
    if (items.length === 0) return;
    const produkIds = [...new Set(items.map((i) => i.idInvProduk))];
    const produkRows = await this.repo.listProdukDenganUnitHidupByIds(tx, produkIds);
    const produkById = new Map(produkRows.map((p) => [p.id, p]));
    // Master kemasan pemilik faktor konversi (hidup saja).
    const kemasanIds = [
      ...new Set(items.map((i) => i.idInvKemasan).filter((x): x is number => x != null)),
    ];
    const kemasanRows = kemasanIds.length
      ? await this.repo.listKemasanHidupByIds(tx, kemasanIds)
      : [];
    const kemasanById = new Map(kemasanRows.map((k) => [k.id, k]));
    for (const item of items) {
      const produk = produkById.get(item.idInvProduk);
      if (!produk) {
        throw DomainError.notFound(
          `Produk id ${item.idInvProduk} tidak ditemukan.`,
          KODE_ERROR_INV.TIDAK_DITEMUKAN,
        );
      }
      let isiPerKemasan: number | null = null;
      let qtyHitung = item.qtyHitung;
      let qtySelisih = item.qtySelisih;
      if (item.idInvKemasan != null) {
        const kemasan = kemasanById.get(item.idInvKemasan);
        if (!kemasan) {
          throw DomainError.notFound(
            `Kemasan id ${item.idInvKemasan} tidak ditemukan / tidak aktif.`,
            KODE_ERROR_INV.TIDAK_DITEMUKAN,
          );
        }
        if (kemasan.idInvProduk !== item.idInvProduk) {
          throw DomainError.badRequest(
            `Kemasan ${kemasan.kode} bukan milik produk terpilih.`,
          );
        }
        if (kemasan.idInvUnitUkur !== produk.idInvUnitUkur) {
          throw DomainError.badRequest(
            `Kemasan ${kemasan.kode} wajib memakai unit dasar produk — konversi antar unit (unit_konversi) belum didukung pada entry penyesuaian.`,
          );
        }
        if (item.qtyKemasanHitung == null) {
          throw DomainError.badRequest(
            `Baris ber-kemasan ${kemasan.kode} wajib membawa qty kemasan hitung.`,
          );
        }
        isiPerKemasan = kemasan.qtyIsi;
        // Otoritas server — hitung ulang dari master kemasan (satuan terkecil).
        qtyHitung = item.qtyKemasanHitung * kemasan.qtyIsi;
        if (item.qtyHitung !== qtyHitung) {
          throw DomainError.badRequest(
            `Qty hitung tidak cocok: ${item.qtyKemasanHitung} × ${kemasan.qtyIsi} (isi ${kemasan.kode}) = ${qtyHitung}, kiriman ${item.qtyHitung}.`,
          );
        }
        qtySelisih = hitungSelisih(item.qtySistem, qtyHitung);
      }
      await this.repo.insertItem(tx, {
        entityId: newEntityId(),
        idInvPenyesuaianStok: headerId,
        idInvProduk: item.idInvProduk,
        idInvLotSerial: item.idInvLotSerial ?? null,
        idInvLokasiStok: item.idInvLokasiStok,
        idInvUnitUkur: item.idInvUnitUkur,
        idInvKemasan: item.idInvKemasan ?? null,
        isiPerKemasan,
        qtySistem: item.qtySistem,
        qtyHitung,
        qtySelisih,
        biayaSatuan: item.biayaSatuan != null ? item.biayaSatuan.toFixed(4) : null,
        namaProduk: produk.nama,
      });
    }
  }

  /**
   * Posting gerakan PENYESUAIAN per item selisih ≠ 0 (konvensi ADJ-VIRTUAL):
   * plus = sumber ADJ → tujuan lokasi item; minus = sumber lokasi item →
   * tujuan ADJ. Status SELESAI + nilai biaya_satuan; recompute + M16 per gerakan.
   */
  private async postingGerakan(
    tx: Tx,
    header: HeaderRow,
    items: ItemRow[],
    ctx: MutationContext,
  ) {
    // Idempoten posting (RF2): satu dokumen ADJ = satu header gerakan ber
    // entity_id_sumber = nomor dokumen ADJ (header.kode). Posting ulang
    // (klik dobel / event ulang) = no-op aman + jejak audit; unique DB tetap
    // backstop race (uq_inv_gerakan_header_nomor + uq_inv_gerakan_idempoten baris).
    const sudahDiposting = await this.repo.muatGerakanSumber(tx, header.kode);
    if (sudahDiposting) {
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_penyesuaian_stok",
          entityId: String(header.id),
          action: "posting_dibuang_idempoten",
          afterValue: { kode: header.kode },
          actor: mutationActor(ctx),
        },
      ]);
      return;
    }
    const adjLokasi = await this.repo.findLokasiHidupByKode(tx, KODE_LOKASI_ADJ);
    if (!adjLokasi) {
      throw DomainError.badRequest(
        `Lokasi penyesuaian '${KODE_LOKASI_ADJ}' belum terpasang (INV-006).`,
        KODE_ERROR_INV.KONFIGURASI_TIDAK_SAH,
      );
    }
    const aktor = actorId(ctx);
    const gerakanHeaderByDok = new Map<number, InvGerakanHeaderRow>();
    for (const item of items) {
      if (item.qtySelisih === 0) continue; // count tanpa selisih — tanpa gerakan
      const plus = item.qtySelisih > 0;
      const qty = Math.abs(item.qtySelisih);
      // entity_id_sumber per ITEM (bukan per dokumen) — uq_inv_gerakan_idempoten
      // (id_inv_gerakan_header, id_inv_produk, entity_id_sumber) WHERE deleted_at
      // IS NULL (ddl/09) melarang dua baris produk sama dalam satu header;
      // penyesuaian sah punya beberapa item produk sama (lot/lokasi beda — hasil
      // cycle count per lot). Kunci per item tetap idempoten: retry posting item
      // sama → kunci sama.
      // PATCH 09 — posting ADJ = header gerakan (lokasi NULL — D-48, lokasi
      // per baris) SEKALI per dokumen + detail per item (override lokasi).
      if (!gerakanHeaderByDok.has(header.id)) {
        const gh = await this.repo.insertGerakanHeader(tx, {
          entityId: newEntityId(),
          nomorDokumen: header.kode,
          jenis: "PENYESUAIAN",
          status: "SELESAI",
          tanggalJadwal: new Date(),
          tanggalSelesai: new Date(),
          jenisSumber: "ADJ",
          // entity_id_sumber header = nomor dokumen ADJ (ADJ/MMyy/seq) — keputusan 2026-11-28.
          entityIdSumber: header.kode,
          idCoreUsers: aktor,
          idCoreUsersPenyusun: aktor,
        });
        gerakanHeaderByDok.set(header.id, gh);
      }
      const gHeader = gerakanHeaderByDok.get(header.id)!;
      const gerakan = await this.repo.insertGerakanStok(tx, {
        entityId: newEntityId(),
        idInvGerakanHeader: gHeader.id,
        idInvProduk: item.idInvProduk,
        idInvLotSerial: item.idInvLotSerial,
        idInvUnitUkur: item.idInvUnitUkur,
        qtyDiminta: qty,
        qtySelesai: qty,
        // D-48 — override lokasi per baris (plus: ADJ-VIRTUAL→lokasi).
        idLokasiSumber: plus ? adjLokasi.id : item.idInvLokasiStok,
        idLokasiTujuan: plus ? item.idInvLokasiStok : adjLokasi.id,
        nilaiPersatuan: item.biayaSatuan,
        tanggalSelesai: new Date(),
        entityIdSumber: `${header.entityId}:${item.id}`,
      });
      // Patch 04 (D-27): lapisan FIFO — penyesuaian-plus melahirkan lapisan,
      // penyesuaian-minus mengonsumsi lapisan tertua (fallback harga_biaya).
      if (item.biayaSatuan != null || !plus) {
        await this.catatLapisanFifo(tx, item, plus, qty, header.kode, gerakan.id);
      }
      // M16 per gerakan (idempoten per move_id).
      await this.outbox.enqueue(tx, {
        topic: "inventory.move.completed",
        key: `move:${gerakan.id}`,
        payload: {
          moveId: gerakan.id,
          nomorDokumen: gHeader.nomorDokumen,
          jenis: gHeader.jenis,
          qtySelesai: gerakan.qtySelesai,
          nilai: Number(gerakan.nilaiPersatuan ?? 0) * gerakan.qtySelesai,
          gudang: header.idInvGudang,
        },
      });
    }
    if (items.some((i) => i.qtySelisih !== 0)) {
      try {
        await recomputeSaldoStok(tx);
      } catch (err) {
        // Invariant INV-BR03 (ck_inv_saldo_on_hand) — penyesuaian minus
        // melebihi saldo aktual (sheet basi: saldo berubah sejak generate).
        // Gagal keras DB → 500 SYS-000 dipetakan jadi 409 yang jelas.
        const constraint = (err as { cause?: { constraint?: string }; constraint?: string })
          ?.cause?.constraint ??
          (err as { constraint?: string })?.constraint ??
          "";
        if (constraint.includes("ck_inv_saldo_on_hand")) {
          throw DomainError.conflict(
            "Penyesuaian minus melebihi saldo aktual — saldo berubah sejak count sheet dibuat; muat ulang sheet (INV-010/INV-BR03).",
            KODE_ERROR_INV.SALDO_TIDAK_CUKUP,
          );
        }
        throw err;
      }
    }
  }

  /* -------------------------------------------------------------- */
  /* Resolver barcode terpadu (D-37) — mode entri scanner             */
  /* -------------------------------------------------------------- */

  /**
   * Resolve barcode → PRODUK / LOT / KEMASAN (prioritas urut; semua hidup,
   * soft-delete-aware; produk nonaktif tetap cocok demi opname baris lama —
   * draft tetap tervalidasi sisipItems). Kontrak = barcodeResolveViewSchema.
   */
  async resolveBarcode(kodeRaw: string): Promise<BarcodeResolveView> {
    const kode = kodeRaw.trim();
    if (kode === "") {
      throw DomainError.validation([
        { field: "kode", message: "Barcode wajib diisi." },
      ]);
    }

    // 1) PRODUK — barcode kartu induk.
    const produk = await this.repo.findProdukByBarcode(this.db, kode);
    if (produk) {
      return {
        sumber: "PRODUK",
        barcode: kode,
        label: `${produk.kodeProduk} · ${produk.nama}`,
        produk,
        lot: null,
        kemasan: null,
      };
    }

    // 2) LOT — barcode lot/serial (+ saldo lot hidup).
    const lot = await this.repo.findLotByBarcode(this.db, kode);
    if (lot) {
      const produk = lot.produk;
      return {
        sumber: "LOT",
        barcode: kode,
        label: `${produk.kodeProduk} · ${produk.nama} (Lot ${lot.lotKode})`,
        produk,
        lot: {
          id: lot.lotId,
          kode: lot.lotKode,
          status: lot.lotStatus,
          saldoOnHand: lot.lotSaldo,
        },
        kemasan: null,
      };
    }

    // 3) KEMASAN — barcode kemasan (unit isi = unit dasar produk, ddl/54).
    const kemasan = await this.repo.findKemasanByBarcode(this.db, kode);
    if (kemasan) {
      const produk = kemasan.produk;
      return {
        sumber: "KEMASAN",
        barcode: kode,
        label: `${produk.kodeProduk} · ${produk.nama} (${kemasan.kemasanKode} isi ${kemasan.kemasanIsi})`,
        produk,
        lot: null,
        kemasan: {
          id: kemasan.kemasanId,
          kode: kemasan.kemasanKode,
          nama: kemasan.kemasanNama,
          qtyIsi: kemasan.kemasanIsi,
          idInvUnitUkur: kemasan.idInvUnitUkur,
          kodeUnit: kemasan.kodeUnit,
        },
      };
    }

    throw DomainError.notFound(
      `Barcode '${kode}' tidak dikenali pada produk/lot/kemasan manapun.`,
      KODE_ERROR_INV.BARCODE_TIDAK_COCOK,
    );
  }
}
