/**
 * Controller AUDIT TRAIL pusat — TIPIS.
 *
 *  GET /v1/system/audit-trail        — paginated + filter moduleKey/severity/
 *                                      action/query/dateFrom/dateTo (port fetchAuditTrail)
 *  GET /v1/system/audit-trail/export — CSV `text/csv` attachment (port
 *                                      exportAuditTrail; deviasi: server CSV,
 *                                      bukan XLSX client-side — job
 *                                      `report.export` → MinIO menyusul)
 *
 * Penegakan permission = ROUTE-CENTRIC (PermissionsGuard v2 via core_routes).
 */
import { Controller, Get, Query, Req, Res, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { JwtAuthGuard } from "@/core/auth";
import type { RequestLike } from "@/core/auth";
import {
  CurrentUser,
  PermissionsGuard,
  type AuthenticatedUser,
} from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiFileResponse,
  ApiPageQueries,
  ApiZodOk,
  ApiZodQueryFields,
  PageRequest,
  parseWith,
  type ParsedPageRequest,
} from "@/core/common";
import {
  auditTrailEntrySchema,
  auditTrailFilterSchema,
} from "@nexierp/schemas";

import { auditActor } from "@/modules/core/shared/audit-actor";
import {
  AuditTrailService,
  type AuditTrailFilter,
} from "@/modules/core/services/security/audit-trail.service";
import type { CsvReply } from "@/modules/core/types/security-types";

@ApiTags("system/audit-trail")
@ApiBearerAuth()
@Controller("system/audit-trail")
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AuditTrailController {
  constructor(private readonly auditTrailService: AuditTrailService) {}

  /** Port `fetchAuditTrail` + pagination & filter (konvensi §6). */
  @Get()
  @ApiPageQueries()
  @ApiZodQueryFields(auditTrailFilterSchema)
  @ApiZodOk({
    data: z.array(auditTrailEntrySchema),
    meta: true,
    description: "Halaman audit trail.",
  })
  @ApiAuthProblems()
  async list(@Query() query: unknown) {
    const { filter, pageReq } = await parseAuditTrailQueryAsync(query);
    return await this.auditTrailService.pageAuditTrail(filter, pageReq);
  }

  /**
   * Opsi dropdown aksi — DISTINCT ringan (maks 200), 1 query; mengganti pola
   * lama fetch-semua-log-di-klien untuk membangun opsi (bloat ~2.4k request,
   * audit 2026-11-25).
   */
  @Get("actions")
  @ApiZodOk({
    data: z.array(z.string()),
    description: "Daftar aksi distinct audit trail (maks 200, urut abjad).",
  })
  @ApiAuthProblems()
  async actions() {
    return { data: await this.auditTrailService.listActions() };
  }

  /**
   * Port `exportAuditTrail` → CSV. Aksi ekspor tercatat di trail (R11).
   * Body mentah CSV + header attachment; guard volume lewat limit baris di
   * service (50.000 baris). Header diset manual di reply — @Res() melewati
   * mekanisme @Header Nest.
   */
  @Get("export")
  @ApiZodQueryFields(auditTrailFilterSchema)
  @ApiFileResponse(
    "text/csv",
    "Berkas CSV audit trail (attachment; maks 50.000 baris).",
  )
  @ApiAuthProblems()
  async exportCsv(
    @Query() query: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
    @Res() reply: CsvReply,
  ) {
    const { filter } = await parseAuditTrailQueryAsync(query);
    const { csv, contentDisposition } = await this.auditTrailService.exportCsv(
      filter,
      auditActor(user!, req),
    );
    reply.header("Content-Type", "text/csv; charset=utf-8");
    reply.header("Content-Disposition", contentDisposition);
    reply.send(csv);
  }
}

/** Versi async dari parser query (zod `safeParseAsync` via parseWith). */
async function parseAuditTrailQueryAsync(query: unknown): Promise<{
  filter: AuditTrailFilter;
  pageReq: ParsedPageRequest;
}> {
  const pageReq = PageRequest.fromQuery(query);
  const q = (query ?? {}) as Record<string, unknown>;
  const filter = await parseWith(auditTrailFilterSchema, {
    moduleKey: q["moduleKey"],
    severity: q["severity"],
    action: q["action"],
    query: q["query"],
    dateFrom: q["dateFrom"],
    dateTo: q["dateTo"],
  });
  return { filter, pageReq };
}
