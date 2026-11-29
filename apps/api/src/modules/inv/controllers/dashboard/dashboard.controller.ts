/**
 * Controller Dashboard Inventory.
 *
 * GET /inventory/dashboard/ringkasan — DashboardRingkasanView (KPI)
 * GET /inventory/dashboard/tren?hari=14 — DashboardTrenRowView[] (masuk vs keluar)
 * GET /inventory/dashboard/nilai?kelompok=kategori|gudang — NilaiPersediaanRowView[]
 * GET /inventory/dashboard/backlog — BacklogRowView[] (gerakan terbuka)
 * GET /inventory/dashboard/reorder — ReorderRowView[] (saldo efektif < min)
 * GET /inventory/dashboard/expiring — ExpiringRowView[] (≤ CFG-INV-12 hari)
 *
 * Semua endpoint ber-prefix /inventory/dashboard → permission
 * `inventory.dashboard` (pemirsa dashboard), derivasi data delegasi
 * LaporanService — satu sumber query dengan halaman Laporan.
 */
import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { JwtAuthGuard } from "@/core/auth";
import { PermissionsGuard } from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiFilterQuery,
  ApiProblem400,
  ApiQueryInt,
  ApiQueryString,
  ApiZodOk,
} from "@/core/common";
import {
  backlogRowViewSchema,
  dashboardRingkasanViewSchema,
  dashboardTrenRowViewSchema,
  expiringRowViewSchema,
  nilaiPersediaanRowViewSchema,
  reorderRowViewSchema,
} from "@nexierp/schemas";

import { DashboardService } from "@/modules/inv/services/dashboard/dashboard.service";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/dashboard")
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get("ringkasan")
  @ApiZodOk({ data: dashboardRingkasanViewSchema, description: "KPI ringkasan inventory." })
  @ApiAuthProblems()
  async ringkasan() {
    return { data: await this.dashboard.ringkasan() };
  }

  @Get("tren")
  @ApiQueryInt("hari", "Rentang hari (default 14, maks 90).", { minimum: 1, maximum: 90, default: 14 })
  @ApiZodOk({ data: z.array(dashboardTrenRowViewSchema), description: "Tren gerakan SELESAI per hari." })
  @ApiAuthProblems()
  @ApiProblem400()
  async tren(@Query("hari") hari?: string) {
    return { data: await this.dashboard.tren(hari) };
  }

  /** Nilai persediaan per kategori ATAU gudang — breakdown kartu KPI nilai. */
  @Get("nilai")
  @ApiQueryString("kelompok", "`kategori` (default) | `gudang`.")
  @ApiZodOk({
    data: z.array(nilaiPersediaanRowViewSchema),
    description: "Nilai persediaan per kelompok (Σ = KPI nilai persediaan).",
  })
  @ApiAuthProblems()
  @ApiProblem400()
  async nilai(@Query("kelompok") kelompok?: string) {
    return { data: await this.dashboard.nilai(kelompok) };
  }

  /** Backlog gerakan terbuka per jenis×status — antrean transaksi. */
  @Get("backlog")
  @ApiZodOk({ data: z.array(backlogRowViewSchema), description: "Gerakan terbuka per jenis×status." })
  @ApiAuthProblems()
  async backlog() {
    return { data: await this.dashboard.backlog() };
  }

  /** Daftar reorder — produk reorder_aktif dengan saldo efektif < min. */
  @Get("reorder")
  @ApiZodOk({ data: z.array(reorderRowViewSchema), description: "Daftar reorder (qty_saran = maks − efektif)." })
  @ApiAuthProblems()
  async reorder() {
    return { data: await this.dashboard.reorder() };
  }

  /** Lot mendekati/lewat kedaluwarsa (FEFO, ambang CFG-INV-12). */
  @Get("expiring")
  @ApiFilterQuery("idGudang", "Filter gudang lot.")
  @ApiZodOk({ data: z.array(expiringRowViewSchema), description: "Lot expiring (FEFO, CFG-INV-12)." })
  @ApiAuthProblems()
  @ApiProblem400()
  async expiring(@Query("idGudang") idGudang?: string) {
    const id = idGudang != null && idGudang !== "" ? Number(idGudang) : undefined;
    return { data: await this.dashboard.expiring(Number.isInteger(id) ? id : undefined) };
  }
}
