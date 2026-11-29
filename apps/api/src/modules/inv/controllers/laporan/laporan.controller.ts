/**
 * Controller Laporan Persediaan (INV-F14 + patch 04).
 *
 * GET /inventory/laporan/kartu-stok    — Page<KartuStokRowView> (idProduk wajib)
 * GET /inventory/laporan/expiring      — ExpiringRowView[] (≤ CFG-INV-12 hari)
 * GET /inventory/laporan/nilai         — NilaiPersediaanRowView[] (kelompok kategori|gudang)
 * GET /inventory/laporan/backlog       — BacklogRowView[] (gerakan terbuka)
 * GET /inventory/laporan/reorder       — ReorderRowView[] (saldo efektif < min)
 * GET /inventory/laporan/lapisan-biaya — Page<LapisanBiayaView> (FIFO sisa, idInvProduk wajib)
 * GET /inventory/laporan/kpi           — Page<KpiRowView> (§2.3, periode wajib)
 * GET /inventory/laporan/traceability  — Page<TraceabilityRowView> (produk/lot)
 */
import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { JwtAuthGuard } from "@/core/auth";
import { PermissionsGuard } from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiFilterQuery,
  ApiPageQueries,
  ApiProblem400,
  ApiQueryString,
  ApiZodOk,
  parseWith,
} from "@/core/common";
import {
  backlogRowViewSchema,
  expiringRowViewSchema,
  kartuStokRowViewSchema,
  kpiQuerySchema,
  kpiRowViewSchema,
  lapisanBiayaViewSchema,
  nilaiPersediaanRowViewSchema,
  reorderRowViewSchema,
  traceabilityQuerySchema,
  traceabilityRowViewSchema,
} from "@nexierp/schemas";

import { LaporanService } from "@/modules/inv/services/laporan/laporan.service";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/laporan")
export class LaporanController {
  constructor(private readonly laporan: LaporanService) {}

  /** Kartu stok per produk (opsi lokasi) — saldo berjalan dari awal periode. */
  @Get("kartu-stok")
  @ApiPageQueries()
  @ApiFilterQuery("idProduk", "Id produk (WAJIB).")
  @ApiFilterQuery("idLokasi", "Id lokasi stok (opsional).")
  @ApiFilterQuery("tanggalDari", "Awal periode (yyyy-mm-dd, WAJIB).")
  @ApiFilterQuery("tanggalSampai", "Akhir periode (yyyy-mm-dd, WAJIB).")
  @ApiZodOk({ data: z.array(kartuStokRowViewSchema), meta: true, description: "Mutasi + saldo berjalan." })
  @ApiAuthProblems()
  @ApiProblem400()
  async kartuStok(@Query() query: unknown) {
    return await this.laporan.kartuStok(query);
  }

  /** Lot mendekati/lewat kedaluwarsa — ambang CFG-INV-12. */
  @Get("expiring")
  @ApiFilterQuery("idGudang", "Filter gudang lot.")
  @ApiZodOk({ data: z.array(expiringRowViewSchema), description: "Lot expiring (FEFO, CFG-INV-12)." })
  @ApiAuthProblems()
  @ApiProblem400()
  async expiring(@Query("idGudang") idGudang?: string) {
    const id = idGudang != null && idGudang !== "" ? Number(idGudang) : undefined;
    return { data: await this.laporan.expiring(Number.isInteger(id) ? id : undefined) };
  }

  /** Nilai persediaan per kategori ATAU gudang. */
  @Get("nilai")
  @ApiQueryString("kelompok", "`kategori` (default) | `gudang`.")
  @ApiZodOk({ data: z.array(nilaiPersediaanRowViewSchema), description: "Nilai persediaan per kelompok." })
  @ApiAuthProblems()
  @ApiProblem400()
  async nilai(@Query("kelompok") kelompok?: string) {
    return { data: await this.laporan.nilai(kelompok) };
  }

  /** Backlog picking — gerakan terbuka per jenis×status. */
  @Get("backlog")
  @ApiZodOk({ data: z.array(backlogRowViewSchema), description: "Gerakan terbuka per jenis×status." })
  @ApiAuthProblems()
  async backlog() {
    return { data: await this.laporan.backlog() };
  }

  /** Daftar reorder — produk reorder_aktif dengan saldo efektif < min. */
  @Get("reorder")
  @ApiZodOk({ data: z.array(reorderRowViewSchema), description: "Daftar reorder (qty_saran = maks − efektif)." })
  @ApiAuthProblems()
  async reorder() {
    return { data: await this.laporan.reorder() };
  }

  /** Lapisan biaya FIFO sisa per produk (patch 04 — D-27). */
  @Get("lapisan-biaya")
  @ApiPageQueries()
  @ApiFilterQuery("idInvProduk", "Id produk (WAJIB — konsisten traceability).")
  @ApiZodOk({ data: z.array(lapisanBiayaViewSchema), meta: true, description: "Lapisan biaya FIFO sisa (urut tertua)." })
  @ApiAuthProblems()
  @ApiProblem400()
  async lapisanBiaya(@Query() query: unknown) {
    return await this.laporan.lapisanBiaya(query);
  }

  /** KPI §2.3 — akurasi stok, ketepatan penerimaan/pengiriman, penyesuaian tak terjelaskan. */
  @Get("kpi")
  @ApiPageQueries()
  @ApiFilterQuery("tanggalDari", "Awal periode (yyyy-mm-dd, WAJIB).")
  @ApiFilterQuery("tanggalSampai", "Akhir periode (yyyy-mm-dd, WAJIB).")
  @ApiZodOk({ data: z.array(kpiRowViewSchema), meta: true, description: "4 baris KPI §2.3 (penyebut dihitung)." })
  @ApiAuthProblems()
  @ApiProblem400()
  async kpi(@Query() query: unknown) {
    const parsed = await parseWith(kpiQuerySchema, {
      tanggalDari: (query as Record<string, unknown>)["tanggalDari"],
      tanggalSampai: (query as Record<string, unknown>)["tanggalSampai"],
    });
    const merged = Object.fromEntries(
      Object.entries({ ...(query as object), ...parsed }).filter(([, v]) => v !== undefined),
    );
    return await this.laporan.kpi(merged);
  }

  /** Traceability — jejak produk/lot pada rentang (MASUK/KELUAR + lokasi lawan). */
  @Get("traceability")
  @ApiPageQueries()
  @ApiFilterQuery("idInvProduk", "Id produk (wajib bila tanpa lot).")
  @ApiFilterQuery("idInvLotSerial", "Id lot (menang atas produk).")
  @ApiFilterQuery("tanggalDari", "Awal periode (yyyy-mm-dd, opsional).")
  @ApiFilterQuery("tanggalSampai", "Akhir periode (yyyy-mm-dd, opsional).")
  @ApiZodOk({ data: z.array(traceabilityRowViewSchema), meta: true, description: "Jejak traceability produk/lot." })
  @ApiAuthProblems()
  @ApiProblem400()
  async traceability(@Query() query: unknown) {
    const raw = query as Record<string, unknown>;
    // Query param datang sebagai string — koersi id numerik sebelum zod.
    const coerced = {
      ...raw,
      idInvProduk: raw["idInvProduk"] != null && raw["idInvProduk"] !== "" ? Number(raw["idInvProduk"]) : undefined,
      idInvLotSerial: raw["idInvLotSerial"] != null && raw["idInvLotSerial"] !== "" ? Number(raw["idInvLotSerial"]) : undefined,
    };
    const parsed = await parseWith(traceabilityQuerySchema, coerced);
    // Buang kunci undefined — PageRequest menyerialisasi nilai `undefined`
    // menjadi string "undefined" (filter NaN).
    const merged = Object.fromEntries(
      Object.entries({ ...coerced, ...parsed }).filter(([, v]) => v !== undefined),
    );
    return await this.laporan.traceability(merged);
  }
}
