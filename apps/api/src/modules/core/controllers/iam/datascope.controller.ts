/**
 * Controller IAM DATASCOPE — manajemen data scope dinamis (ddl/50).
 *
 * GET    /system/datascope/definitions             — katalog + jumlah assignment
 * POST   /system/datascope/definitions             — buat definisi (dup → 409)
 * PATCH  /system/datascope/definitions/:id         — label/description/is_active
 *                                                    (If-Match version → 412)
 * DELETE /system/datascope/definitions/:id         — SOFT delete (409 bila
 *                                                    masih ada assignment)
 * GET    /system/datascope/definitions/:id/assignments — pemberian + value_count
 * GET    /system/datascope/definitions/:id/options       — opsi nilai generik
 *                                                          (paging/search server)
 * POST   /system/datascope/assignments             — buat pemberian (dup → 409)
 * PATCH  /system/datascope/assignments/:id         — is_active/note (If-Match)
 * DELETE /system/datascope/assignments/:id         — SOFT delete (deleted_at)
 * PUT    /system/datascope/assignments/:id/values  — REPLACE nilai whitelist
 *                                                    (bulk satu tx)
 *
 * Penegakan permission = ROUTE-CENTRIC (pola seluruh controller iam/):
 * TANPA @RequirePermission — guard mencocokkan (method, path) →
 * permission_code `system.iam.datascope.<action>` di core_routes
 * (isi via podman/scanroutes.sh).
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiHeader, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { PageRequest } from "@/core/common";

import { JwtAuthGuard, type RequestLike } from "@/core/auth";
import { CurrentUser, PermissionsGuard, type AuthenticatedUser } from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiIdParam,
  ApiProblem,
  ApiProblem400,
  ApiProblem404,
  ApiProblem409,
  ApiZodBody,
  ApiZodOk,
  parseWith,
} from "@/core/common";
import {
  scopeAssignmentUpdateSchema,
  scopeAssignmentUpsertSchema,
  scopeAssignmentViewSchema,
  scopeDefinitionCreateSchema,
  scopeDefinitionUpdateSchema,
  scopeDefinitionViewSchema,
  scopeValuesSetSchema,
} from "@nexierp/schemas";
import type {
  ScopeAssignmentView,
  ScopeDefinitionView,
} from "@nexierp/schemas";

import {
  ifMatchVersion,
  mutationCtx,
  parseIdParam,
} from "@/modules/core/shared/views";
import { scopeDefinitionSummarySchema } from "@/modules/core/types/datascope-types";
import { IamDatascopeService } from "@/modules/core/services/iam/datascope.service";

@ApiTags("system/iam")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("system/datascope")
export class IamDatascopeController {
  constructor(private readonly datascope: IamDatascopeService) {}

  /** Katalog dimensi scope (semua modul) + ringkasan jumlah assignment. */
  @Get("definitions")
  @ApiZodOk({
    data: z.array(scopeDefinitionSummarySchema),
    description: "Katalog dimensi data-scope per modul.",
  })
  @ApiAuthProblems()
  async listDefinitions(): Promise<{ data: ScopeDefinitionView[] }> {
    return { data: await this.datascope.listDefinitions() };
  }

  /** Buat definisi katalog — modul default 'system' bila module_id absen. */
  @Post("definitions")
  @ApiZodBody(
    scopeDefinitionCreateSchema,
    "`scope_key` kebab-case unik per modul; `target_table`/`target_field` = registry UI (bukan SQL).",
  )
  @ApiZodOk({
    data: scopeDefinitionViewSchema,
    status: 201,
    description: "Definisi dibuat (operator 'in', aktif).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem409("scope_key sudah terdaftar di modul tsb (SYS-409).")
  async createDefinition(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: ScopeDefinitionView }> {
    const dto = await parseWith(scopeDefinitionCreateSchema, body);
    return {
      data: await this.datascope.createDefinition(dto, mutationCtx(user, req)),
    };
  }

  /** Ubah definisi — If-Match `version` (412 bila stale). */
  @Patch("definitions/:id")
  @ApiIdParam()
  @ApiHeader({
    name: "If-Match",
    required: false,
    description: "Nomor `version` hasil GET terakhir — tidak cocok → 412 SYS-412.",
    schema: { type: "string", example: '"1"' },
  })
  @ApiZodBody(scopeDefinitionUpdateSchema, "Semua field opsional.")
  @ApiZodOk({
    data: scopeDefinitionViewSchema,
    description: "Definisi ter-update (version +1).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Definisi tidak ditemukan (SYS-404).")
  @ApiProblem(412, "Definisi sudah diubah pihak lain — If-Match ≠ version (SYS-412).")
  async updateDefinition(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: ScopeDefinitionView }> {
    parseIdParam(id);
    const dto = await parseWith(scopeDefinitionUpdateSchema, body);
    return {
      data: await this.datascope.updateDefinition(
        id,
        dto,
        mutationCtx(user, req),
        ifMatchVersion(req),
      ),
    };
  }

  /** Daftar pemberian satu definisi + jumlah nilai whitelist masing-masing. */
  /**
   * SOFT delete definisi katalog — 409 SYS-409 bila masih ada assignment
   * hidup (kelola pemberiannya dulu).
   */
  @Delete("definitions/:id")
  @ApiIdParam("id", "Id definisi scope (katalog).")
  @ApiZodOk({
    data: z.object({ ok: z.literal(true) }),
    description: "Definisi di-soft-delete — evaluator berhenti membacanya.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Definisi tidak ditemukan (SYS-404).")
  @ApiProblem(409, "Definisi masih dipakai assignment aktif (SYS-409).")
  async deleteDefinition(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: { ok: true } }> {
    parseIdParam(id);
    return {
      data: await this.datascope.deleteDefinition(
        id,
        mutationCtx(user, req),
      ),
    };
  }

  /**
   * OPSI NILAI GENERIK — baris tabel rujukan definisi (target_field
   * `id_<tabel>`), paging/search SERVER (?page&limit&search — aturan
   * live-tabel-server; uniform semua definisi semua modul). `value` = PK
   * yang disimpan ke whitelist.
   */
  @Get("definitions/:id/options")
  @ApiIdParam("id", "Id definisi scope (katalog).")
  @ApiZodOk({
    data: z.object({
      data: z.array(
        z.record(z.string(), z.union([z.string(), z.number(), z.null()])),
      ),
      columns: z.array(
        z.object({ key: z.string(), label: z.string() }),
      ),
      meta: z.object({
        page: z.number(),
        limit: z.number(),
        total: z.number(),
        totalPages: z.number(),
      }),
    }),
    description:
      "Kandidat nilai whitelist — value = PK baris (string); label/hint/parent_label generik dari kolom tabel rujukan.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Definisi / tabel opsi tidak ditemukan (SYS-404).")
  async listOptions(
    @Param("id") id: string,
    @Query() query: Record<string, unknown>,
  ): Promise<{
    data: Record<string, unknown>[];
    columns: { key: string; label: string }[];
    meta: { page: number; limit: number; total: number; totalPages: number };
  }> {
    parseIdParam(id);
    const parsed = PageRequest.fromQuery(query);
    const search =
      typeof query["search"] === "string" && query["search"].trim()
        ? query["search"].trim()
        : undefined;
    return await this.datascope.listOptions(id, parsed, search);
  }

  @Get("definitions/:id/assignments")
  @ApiIdParam("id", "Id definisi scope (katalog).")
  @ApiZodOk({
    data: z.array(scopeAssignmentViewSchema),
    description: "Assignment (role/user) milik definisi + value_count.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Definisi tidak ditemukan (SYS-404).")
  async listAssignments(
    @Param("id") id: string,
  ): Promise<{ data: ScopeAssignmentView[] }> {
    parseIdParam(id);
    return { data: await this.datascope.listAssignments(id) };
  }

  /** Buat pemberian whitelist ke role ATAU user (XOR — schema). */
  @Post("assignments")
  @ApiZodBody(
    scopeAssignmentUpsertSchema,
    "Tepat salah satu `role_id` / `user_id` wajib terisi (XOR).",
  )
  @ApiZodOk({
    data: scopeAssignmentViewSchema,
    status: 201,
    description: "Assignment dibuat (aktif, tanpa nilai = deny-all).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Definisi/role/user tidak ditemukan (SYS-404).")
  @ApiProblem409("Pasangan (definisi, subjek) sudah ada (SYS-409).")
  async createAssignment(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: ScopeAssignmentView }> {
    const dto = await parseWith(scopeAssignmentUpsertSchema, body);
    return {
      data: await this.datascope.createAssignment(dto, mutationCtx(user, req)),
    };
  }

  /** Ubah assignment (is_active/note) — If-Match `version`. */
  @Patch("assignments/:id")
  @ApiIdParam()
  @ApiHeader({
    name: "If-Match",
    required: false,
    description: "Nomor `version` hasil GET terakhir — tidak cocok → 412 SYS-412.",
    schema: { type: "string", example: '"1"' },
  })
  @ApiZodBody(scopeAssignmentUpdateSchema, "Semua field opsional.")
  @ApiZodOk({
    data: scopeAssignmentViewSchema,
    description: "Assignment ter-update (version +1).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Assignment tidak ditemukan (SYS-404).")
  @ApiProblem(412, "Assignment sudah diubah pihak lain — If-Match ≠ version (SYS-412).")
  async updateAssignment(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: ScopeAssignmentView }> {
    parseIdParam(id);
    const dto = await parseWith(scopeAssignmentUpdateSchema, body);
    return {
      data: await this.datascope.updateAssignment(
        id,
        dto,
        mutationCtx(user, req),
        ifMatchVersion(req),
      ),
    };
  }

  /** SOFT delete assignment (deleted_at) — pasangan bebas dibuat lagi. */
  @Delete("assignments/:id")
  @ApiIdParam()
  @ApiZodOk({
    data: z.object({ ok: z.literal(true) }),
    description: "Assignment ter-soft-delete (evaluator berhenti membacanya).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Assignment tidak ditemukan (SYS-404).")
  async deleteAssignment(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: { ok: true } }> {
    parseIdParam(id);
    return {
      data: await this.datascope.deleteAssignment(id, mutationCtx(user, req)),
    };
  }

  /** REPLACE himpunan nilai whitelist (bulk satu tx — delete fisik + insert). */
  @Put("assignments/:id/values")
  @ApiIdParam("id", "Id assignment pemilik nilai.")
  @ApiZodBody(
    scopeValuesSetSchema,
    "`assignment_id` body wajib sama dengan path; `values` = id baris target sebagai teks (maks 500 item).",
  )
  @ApiZodOk({
    data: z.object({
      assignment_id: z.number().int().positive(),
      values: z.array(z.string().min(1).max(50)),
    }),
    description: "Himpunan nilai ter-REPLACE (hasil dedupe payload).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Assignment tidak ditemukan (SYS-404).")
  async setValues(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: { assignment_id: number; values: string[] } }> {
    parseIdParam(id);
    const dto = await parseWith(scopeValuesSetSchema, body);
    return {
      data: await this.datascope.setValues(id, dto, mutationCtx(user, req)),
    };
  }
}
