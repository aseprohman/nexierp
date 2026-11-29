/**
 * Service Dashboard Inventory (INV-F14) — ringkasan KPI + tren harian.
 * Semua angka dihitung dari sumber yang sama dengan laporan/recompute
 * (gerakan SELESAI + READMODEL saldo) — bisa dijelaskan dari seed.
 *
 * Query/rawSQL/agregat skalar DIPEGANG DashboardRepository
 * (`@/modules/inv/repositories/dashboard/dashboard.repository`) — service
 * tetap pemilik rakitan `DashboardRingkasanView` akhir + lengkapi hari tren
 * via mapper modul repo (hitungBawahMinimum, susunTrenHarian).
 *
 * Breakdown pendalaman (nilai per kelompok, backlog, reorder, expiring)
 * DELEGASI ke LaporanService — derivasi tetap SATU sumber query dengan
 * halaman Laporan (konsistensi total = Σ detail); endpoint-nya hidup di
 * prefix /inventory/dashboard sehingga dijaga permission
 * `inventory.dashboard` (pemirsa dashboard) — bukan `inventory.laporan`.
 * (Coupling dipertahankan via path kind `@/modules/inv/services/laporan`.)
 */
import { Inject, Injectable } from "@nestjs/common";

import { DB } from "@/core/database/database-tokens";
import { type Db } from "@/core/database/unit-of-work";
import {
  type BacklogRowView,
  type DashboardRingkasanView,
  type DashboardTrenRowView,
  type ExpiringRowView,
  type NilaiPersediaanRowView,
  type ReorderRowView,
} from "@nexierp/schemas";

import { LaporanService } from "@/modules/inv/services/laporan/laporan.service";
import {
  DashboardRepository,
  hitungBawahMinimum,
  susunTrenHarian,
} from "@/modules/inv/repositories/dashboard/dashboard.repository";

@Injectable()
export class DashboardService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly laporan: LaporanService,
    private readonly repo: DashboardRepository,
  ) {}

  /** Nilai persediaan per kelompok — delegasi LaporanService.nilai. */
  async nilai(kelompokRaw?: string): Promise<NilaiPersediaanRowView[]> {
    return this.laporan.nilai(kelompokRaw);
  }

  /** Backlog gerakan terbuka — delegasi LaporanService.backlog. */
  async backlog(): Promise<BacklogRowView[]> {
    return this.laporan.backlog();
  }

  /** Daftar reorder (saldo efektif < min) — delegasi LaporanService.reorder. */
  async reorder(): Promise<ReorderRowView[]> {
    return this.laporan.reorder();
  }

  /** Lot mendekati/lewat kedaluwarsa (CFG-INV-12) — delegasi LaporanService.expiring. */
  async expiring(idGudang?: number): Promise<ExpiringRowView[]> {
    return this.laporan.expiring(idGudang);
  }

  /** Ringkasan KPI — total SKU, di bawah min, nilai persediaan, antrian. */
  async ringkasan(): Promise<DashboardRingkasanView> {
    const sekarang = new Date();
    const awalHari = new Date(sekarang);
    awalHari.setHours(0, 0, 0, 0);

    const sku = await this.repo.hitungSku(this.db);
    const nilai = await this.repo.muatTotalNilaiPersediaan(this.db);
    const gerakanHariIni = await this.repo.hitungGerakanSejak(this.db, awalHari);
    const terbuka = await this.repo.hitungGerakanTerbuka(this.db);
    const menunggu = await this.repo.hitungPenyesuaianMenunggu(this.db);
    const lotKedaluwarsa = await this.repo.hitungLotKedaluwarsaBersaldo(this.db);

    // SKU di bawah minimum / reorder tertunda — saldo efektif agregat per produk.
    const bawahMinRows = await this.repo.listProdukBawahMinimum(this.db);
    const { skuDiBawahMin, reorderTertunda } = hitungBawahMinimum(bawahMinRows);

    return {
      totalSku: sku?.total ?? 0,
      skuAktif: sku?.aktif ?? 0,
      skuDiBawahMin,
      totalNilaiPersediaan: Number(nilai?.total ?? 0),
      gerakanHariIni: gerakanHariIni?.n ?? 0,
      gerakanTerbuka: terbuka?.n ?? 0,
      penyesuaianMenungguApproval: menunggu?.n ?? 0,
      lotKedaluwarsa: lotKedaluwarsa?.n ?? 0,
      reorderTertunda,
    };
  }

  /** Tren gerakan SELESAI per hari — masuk (PENERIMAAN) vs keluar (PENGIRIMAN/SCRAP/PRODUKSI). */
  async tren(hariRaw?: string): Promise<DashboardTrenRowView[]> {
    const hari = Math.min(Math.max(Number(hariRaw ?? 14) || 14, 1), 90);
    const awal = new Date();
    awal.setHours(0, 0, 0, 0);
    awal.setDate(awal.getDate() - (hari - 1));

    const rows = await this.repo.listTrenHarian(this.db, awal);
    // Lengkapi hari tanpa mutasi agar grafik kontinu (deterministik).
    return susunTrenHarian(rows, hari, awal);
  }
}
