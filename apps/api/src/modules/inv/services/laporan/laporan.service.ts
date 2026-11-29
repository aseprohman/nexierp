/**
 * Service Laporan Persediaan (INV-F14) — kartu stok, expiring (FEFO),
 * lapisan biaya FIFO, KPI §2.3, traceability, nilai persediaan, backlog
 * picking, daftar reorder. Semua agregat dihitung server-side dari sumber
 * yang sama dengan recompute (gerakan SELESAI + READMODEL saldo) — rekap = Σ
 * detail.
 *
 * Query/rawSQL/mapping baris DIPEGANG LaporanRepository
 * (`@/modules/inv/repositories/laporan/laporan.repository`) — service tetap
 * pemilik orkestrasi: validasi filter (DomainError.validation), baca CFG
 * (CFG-INV-12 utk expiring), rakitan Page KPI, dan pemanggilan mapper modul
 * repo (susunBarisKartuStok, petakanExpiring) sesuai pembagian yang sudah
 * dibuat repo. Semua akses baca non-transaksi meneruskan `this.db`.
 */
import { Inject, Injectable } from "@nestjs/common";

import { ModuleConfigService } from "@/core/config";
import { DB } from "@/core/database/database-tokens";
import { DomainError, buildPage, PageRequest } from "@/core/common";
import { type Db } from "@/core/database/unit-of-work";
import {
  type BacklogRowView,
  type ExpiringRowView,
  type KartuStokRowView,
  type KpiRowView,
  type NilaiPersediaanRowView,
  type ReorderRowView,
} from "@nexierp/schemas";

import { LaporanRepository, petakanExpiring, susunBarisKartuStok } from "@/modules/inv/repositories/laporan/laporan.repository";
import { rentangTanggal } from "@/modules/inv/shared/inv.views";

@Injectable()
export class LaporanService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly config: ModuleConfigService,
    private readonly repo: LaporanRepository,
  ) {}

  /* -------------------------------------------------------------- */
  /* Kartu stok                                                      */
  /* -------------------------------------------------------------- */

  /**
   * Kartu stok per produk (opsi lokasi) pada periode — mutasi gerakan
   * SELESAI yang menyentuh lokasi; saldoBerjalan dimulai dari saldo awal
   * periode (Σ gerakan SELESAI sebelum tanggalDari).
   */
  async kartuStok(query: unknown) {
    const req = PageRequest.fromQuery(query);
    const idProduk = req.filters["idProduk"] ? Number(req.filters["idProduk"]) : undefined;
    const idLokasi = req.filters["idLokasi"] ? Number(req.filters["idLokasi"]) : undefined;
    const dari = req.filters["tanggalDari"] || undefined;
    const sampai = req.filters["tanggalSampai"] || undefined;
    if (idProduk == null || !dari || !sampai) {
      throw DomainError.validation([
        { field: "idProduk", message: "Kartu stok wajib idProduk, tanggalDari, tanggalSampai." },
      ]);
    }
    const { awal, akhir } = rentangTanggal(dari, sampai);
    const filter = { idProduk, idLokasi, awal, akhir };

    // Mutasi periode: gerakan SELESAI hidup yang menyentuh lokasi internal
    // dengan produk tsb (sumber ATAU tujuan) pada rentang tanggal_selesai.
    const rows = await this.repo.listMutasiKartuStok(this.db, filter, req);
    const total = await this.repo.hitungMutasiKartuStok(this.db, filter);

    // Saldo awal periode = Σ gerakan SELESAI sebelum tanggalDari
    // (masuk di tujuan internal, keluar di sumber internal).
    const saldoAwal = await this.repo.muatSaldoAwalKartuStok(this.db, filter);

    // Pra-muat kode lot untuk baris halaman (dipakai sinkron di mapper).
    const lotIds = [...new Set(rows.map((r) => r.g.idInvLotSerial).filter((x): x is number => x != null))];
    const kodeLotById = new Map<number, string>();
    if (lotIds.length > 0) {
      const lotRows = await this.repo.listKodeLot(this.db, lotIds);
      for (const l of lotRows) kodeLotById.set(l.id, l.kode);
    }

    // Susun baris kartu + saldo berjalan (server-side) — mapper modul repo.
    const data = susunBarisKartuStok(rows, kodeLotById, saldoAwal, idLokasi);
    return buildPage<KartuStokRowView>(data, total, req);
  }

  /* -------------------------------------------------------------- */
  /* Expiring (FEFO)                                                 */
  /* -------------------------------------------------------------- */

  /**
   * Lot mendekati/lewat kedaluwarsa — ≤ CFG-INV-12 hari dari sekarang
   * (atau sudah lewat); filter gudang; qty & nilai dari READMODEL saldo.
   */
  async expiring(idGudang?: number): Promise<ExpiringRowView[]> {
    const ambangHari = await this.config.getNumber("inventory", "CFG-INV-12", 0);
    const batas = new Date();
    batas.setDate(batas.getDate() + (ambangHari ?? 0));

    const rows = await this.repo.listLotExpiring(this.db, { batas, idGudang });
    return petakanExpiring(rows, new Date());
  }

  /* -------------------------------------------------------------- */
  /* Lapisan biaya FIFO (patch 04 — D-27)                            */
  /* -------------------------------------------------------------- */

  /**
   * Lapisan biaya FIFO sisa per produk (qty_terpakai < qty_masuk), urut
   * tertua dulu — untuk inspeksi konsumsi FEFO biaya. idInvProduk wajib
   * (konsisten traceability).
   */
  async lapisanBiaya(query: unknown) {
    const req = PageRequest.fromQuery(query);
    const idProdukRaw = req.filters["idInvProduk"];
    if (!idProdukRaw) {
      throw DomainError.validation([
        { field: "idInvProduk", message: "Wajib filter idInvProduk (lapisan biaya per produk)." },
      ]);
    }
    const idProduk = Number(idProdukRaw);
    if (!Number.isInteger(idProduk) || idProduk < 1) {
      throw DomainError.validation([
        { field: "idInvProduk", message: `Id produk tidak valid (${idProdukRaw}).` },
      ]);
    }
    return this.repo.listLapisanBiaya(this.db, idProduk, req);
  }

  /* -------------------------------------------------------------- */
  /* KPI §2.3 (patch 04)                                             */
  /* -------------------------------------------------------------- */

  /**
   * KPI §2.3 — Page<KpiRowView> 4 baris, semua angka dari query agregat
   * (penyebut dihitung, bukan hardcode):
   *  - AKURASI_STOK = 1 − Σ|selisih×biaya penyesuaian DISETUJUI| / nilai
   *    persediaan akhir (READMODEL), PERSEN, target "≤ 99%";
   *  - KETEPATAN_PENERIMAAN = RCV SELESAI selesai ≤ jadwal+1 hari / total
   *    RCV SELESAI periode, PERSEN, target "≥ 95%";
   *  - KETEPATAN_PENGIRIMAN = DLV SELESAI pada hari jadwalnya / total DLV
   *    SELESAI periode, PERSEN, target "≥ 95%";
   *  - PENYESUAIAN_TAK_TERJELASKAN = Σ|nilai selisih DISETUJUI| / nilai
   *    persediaan akhir, PERSEN, target "≤ 0,5%".
   */
  async kpi(query: unknown) {
    const req = PageRequest.fromQuery(query);
    const dari = req.filters["tanggalDari"] || undefined;
    const sampai = req.filters["tanggalSampai"] || undefined;
    if (!dari || !sampai) {
      throw DomainError.validation([
        { field: "tanggalDari", message: "KPI wajib tanggalDari & tanggalSampai." },
      ]);
    }
    const rentang = rentangTanggal(dari, sampai);

    // --- Pembilang penyesuaian DISETUJUI (|selisih × biaya|) pada periode ---
    const adj = await this.repo.muatSelisihPenyesuaianDisetujui(this.db, rentang);
    const selisihNilai = Number(adj?.selisihNilai ?? 0);

    // --- Penyebut: nilai persediaan akhir (READMODEL saldo) ---
    const nilaiAkhir = await this.repo.muatTotalNilaiPersediaan(this.db);
    const totalNilaiPersediaan = Number(nilaiAkhir?.total ?? 0);

    // --- Ketepatan penerimaan (RCV SELESAI, selesai ≤ jadwal+1 hari) ---
    const rcv = await this.repo.muatKetepatanPenerimaan(this.db, rentang);

    // --- Ketepatan pengiriman (DLV SELESAI pada hari jadwalnya) ---
    const dlv = await this.repo.muatKetepatanPengiriman(this.db, rentang);

    const persen = (jumlah: number, penyebut: number) =>
      penyebut > 0 ? Math.round((jumlah / penyebut) * 10000) / 100 : 0;
    const akurasi = totalNilaiPersediaan > 0
      ? Math.round((1 - selisihNilai / totalNilaiPersediaan) * 10000) / 100
      : 0;

    const data: KpiRowView[] = [
      {
        kpi: "AKURASI_STOK",
        label: "Akurasi Stok",
        nilai: akurasi,
        satuan: "PERSEN",
        target: "≤ 99%",
        jumlah: selisihNilai,
        penyebut: totalNilaiPersediaan,
      },
      {
        kpi: "KETEPATAN_PENERIMAAN",
        label: "Ketepatan Penerimaan",
        nilai: persen(rcv?.tepat ?? 0, rcv?.total ?? 0),
        satuan: "PERSEN",
        target: "≥ 95%",
        jumlah: rcv?.tepat ?? 0,
        penyebut: rcv?.total ?? 0,
      },
      {
        kpi: "KETEPATAN_PENGIRIMAN",
        label: "Ketepatan Pengiriman",
        nilai: persen(dlv?.tepat ?? 0, dlv?.total ?? 0),
        satuan: "PERSEN",
        target: "≥ 95%",
        jumlah: dlv?.tepat ?? 0,
        penyebut: dlv?.total ?? 0,
      },
      {
        kpi: "PENYESUAIAN_TAK_TERJELASKAN",
        label: "Penyesuaian Tak Terjelaskan",
        nilai: persen(selisihNilai, totalNilaiPersediaan),
        satuan: "PERSEN",
        target: "≤ 0,5%",
        jumlah: selisihNilai,
        penyebut: totalNilaiPersediaan,
      },
    ];
    return buildPage<KpiRowView>(data, data.length, req);
  }

  /* -------------------------------------------------------------- */
  /* Traceability (patch 04)                                         */
  /* -------------------------------------------------------------- */

  /**
   * Traceability — jejak naik-turun produk/lot pada rentang (gerakan SELESAI):
   * arah MASUK untuk PENERIMAAN / gerakan bertujuan lokasi internal
   * (penyesuaian-plus); KELUAR untuk keluar/transfer/penyesuaian-minus.
   * kodeLokasiLawan = sumber (MASUK) atau tujuan (KELUAR). Filter minimal
   * satu id (produk/lot) — divalidasi traceabilityQuerySchema.
   */
  async traceability(query: unknown) {
    const req = PageRequest.fromQuery(query);
    const idProduk = req.filters["idInvProduk"] ? Number(req.filters["idInvProduk"]) : undefined;
    const idLot = req.filters["idInvLotSerial"] ? Number(req.filters["idInvLotSerial"]) : undefined;
    const dari = req.filters["tanggalDari"] || undefined;
    const sampai = req.filters["tanggalSampai"] || undefined;
    if (idProduk == null && idLot == null) {
      throw DomainError.validation([
        { field: "idInvProduk", message: "Pilih minimal satu filter: produk atau lot." },
      ]);
    }
    const rentang = dari && sampai ? rentangTanggal(dari, sampai) : undefined;

    return this.repo.listTraceability(this.db, { idProduk, idLot, rentang }, req);
  }

  /* -------------------------------------------------------------- */
  /* Nilai persediaan                                                */
  /* -------------------------------------------------------------- */

  /** Nilai persediaan per KATEGORI atau GUDANG (query kelompok). */
  async nilai(kelompokRaw?: string): Promise<NilaiPersediaanRowView[]> {
    const kelompok = kelompokRaw === "gudang" ? "gudang" : "kategori";
    if (kelompok === "gudang") {
      return this.repo.agregatNilaiPerGudang(this.db);
    }
    return this.repo.agregatNilaiPerKategori(this.db);
  }

  /* -------------------------------------------------------------- */
  /* Backlog & reorder                                               */
  /* -------------------------------------------------------------- */

  /** Backlog picking — gerakan terbuka (bukan SELESAI/BATAL) per jenis×status. */
  async backlog(): Promise<BacklogRowView[]> {
    return this.repo.agregatBacklog(this.db);
  }

  /** Daftar reorder — produk reorder_aktif dengan saldo efektif < minimum. */
  async reorder(): Promise<ReorderRowView[]> {
    return this.repo.listReorder(this.db);
  }
}
