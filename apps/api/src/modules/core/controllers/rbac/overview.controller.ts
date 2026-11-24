/**
 * Controller Overview modul System — TIPIS: parse → service → envelope
 * `{ data, meta? }` (konvensi §6 arsitektur).
 *
 * GET /system/overview        — statistik kesehatan akses (+ routes & permissions)
 * GET /system/overview/audit  — N audit trail terbaru (read-only;
 *                               audit-trail penuh di modul security)
 *
 * Penegakan permission = ROUTE-CENTRIC (PermissionsGuard v2 via core_routes).
 */
import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { JwtAuthGuard } from "@/core/auth";
import { PermissionsGuard } from "@/core/rbac";
import { ApiAuthProblems, ApiQueryInt, ApiZodOk } from "@/core/common";
import { auditTrailEntrySchema, overviewStatsV2Schema } from "@nexierp/schemas";

import { SystemOverviewService } from "@/modules/core/services/rbac/overview.service";

@ApiTags("system")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("system/overview")
export class SystemOverviewController {
  constructor(private readonly overview: SystemOverviewService) {}

  /** Statistik Overview — port `fetchOverviewStats` (+ registry IAM v2). */
  @Get()
  @ApiZodOk({
    data: overviewStatsV2Schema,
    description:
      "Statistik kesehatan akses + registry IAM (routes & permissions).",
  })
  @ApiAuthProblems()
  async stats() {
    return { data: await this.overview.stats() };
  }

  /** N baris audit terbaru (default 8, maks 100) — port `fetchRecentAudit`. */
  @Get("audit")
  @ApiQueryInt("limit", "Jumlah baris terbaru.", {
    minimum: 1,
    maximum: 100,
    default: 8,
  })
  @ApiZodOk({
    data: z.array(auditTrailEntrySchema),
    description: "Audit trail terbaru.",
  })
  @ApiAuthProblems()
  async recentAudit(@Query() query: Record<string, unknown>) {
    const limitRaw = Number(query["limit"] ?? 8);
    const limit = Number.isInteger(limitRaw) && limitRaw > 0 ? limitRaw : 8;
    return { data: await this.overview.recentAudit(limit) };
  }
}
