/**
 * Controller AGAMA (area system, ddl/72-core-agama) — manajemen kosakata
 * agama resmi `core_agama`: CRUD master pola cluster.
 *
 * GET    /system/agama        — daftar paging (?page&limit&sort&search&status)
 * POST   /system/agama        — buat agama (code unik hidup)
 * GET    /system/agama/:id    — detail agama hidup
 * PATCH  /system/agama/:id    — patch umum (If-Match/body version → 409
 *                               bila versi beda)
 * DELETE /system/agama/:id    — soft delete (set deleted_at; 409 bila masih
 *                               dirujuk pendaftaran/siswa — FK RESTRICT)
 *
 * Penegakan permission = ROUTE-CENTRIC (pola seluruh controller system/):
 * TANPA @RequirePermission — guard mencocokkan (method, path) →
 * permission_code `system.agama.<action>` di core_routes (isi via
 * podman/scanroutes.sh — SET `system.agama`).
 *
 * Kontrak DTO/VIEW hanya dari `@nexierp/schemas` (core/agama.ts —
 * coreAgama*Schema); parse body/query via parseWith (400 VAL-400
 * problem+json); guard bisnis (dup code, version, rujukan FK) di
 * AgamaService (SYS-404/SYS-409 — kosakata modul system).
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { JwtAuthGuard, type RequestLike } from "@/core/auth";
import { CurrentUser, PermissionsGuard, type AuthenticatedUser } from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiFilterQuery,
  ApiIdParam,
  ApiPageQueries,
  ApiProblem400,
  ApiProblem404,
  ApiProblem409,
  ApiQueryString,
  ApiZodBody,
  ApiZodOk,
  parseWith,
} from "@/core/common";
import {
  coreAgamaCreateSchema,
  coreAgamaListQuerySchema,
  coreAgamaUpdateSchema,
  coreAgamaViewSchema,
  type CoreAgamaCreate,
  type CoreAgamaListQuery,
  type CoreAgamaUpdate,
  type CoreAgamaView,
} from "@nexierp/schemas";

import {
  IfMatchHeader,
  ifMatchVersion,
  mutationCtx,
  parseIdParam,
} from "@/modules/core/shared/views";
import { AgamaService } from "@/modules/core/services/agama/agama.service";

@ApiTags("system-agama")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("system/agama")
export class AgamaController {
  constructor(private readonly agama: AgamaService) {}

  /** Daftar agama — paging + filter search (code/nama)/status + sort. */
  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("status", "AKTIF / NONAKTIF (STATUS_AKTIF).")
  @ApiQueryString("search", "Cari code/nama agama (ILIKE).")
  @ApiZodOk({
    data: z.array(coreAgamaViewSchema),
    meta: true,
    description:
      "Halaman agama hidup (deleted_at IS NULL) — default urut urutan, id (uratan dropdown FE).",
  })
  @ApiProblem400("Query pagination/filter tidak sah (VAL-400).")
  @ApiAuthProblems()
  async list(@Query() query: Record<string, unknown>): Promise<{
    data: CoreAgamaView[];
    meta: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const parsed: CoreAgamaListQuery = await parseWith(coreAgamaListQuerySchema, query);
    return this.agama.list(parsed);
  }

  /** Buat agama baru — code unik di antara baris hidup (409 bila dup). */
  @Post()
  @ApiZodBody(coreAgamaCreateSchema, "code UPPERCASE-disarankan unik hidup; urutan & status berdefault.")
  @ApiZodOk({
    data: coreAgamaViewSchema,
    status: 201,
    description: "Agama dibuat (version 1, entity_id uuid acak).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem409("Kode agama sudah dipakai agama lain (SYS-409).")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: CoreAgamaView }> {
    const dto: CoreAgamaCreate = await parseWith(coreAgamaCreateSchema, body);
    return { data: await this.agama.create(dto, mutationCtx(user, req)) };
  }

  /** Detail satu agama hidup. */
  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({
    data: coreAgamaViewSchema,
    description: "Detail agama hidup (soft delete aware).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Agama tidak ditemukan (SYS-404).")
  async detail(@Param("id") id: string): Promise<{ data: CoreAgamaView }> {
    return { data: await this.agama.get(id) };
  }

  /** Patch umum agama — If-Match / body `version` (409 bila versi beda). */
  @Patch(":id")
  @ApiIdParam()
  @IfMatchHeader()
  @ApiZodBody(
    coreAgamaUpdateSchema,
    "Semua field opsional kecuali `version` (wajib di body bila tanpa If-Match).",
  )
  @ApiZodOk({
    data: coreAgamaViewSchema,
    description: "Agama ter-update (version +1) — jejak lewat audit trail.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Agama tidak ditemukan (SYS-404).")
  @ApiProblem409("Versi bentrok / kode agama dipakai agama lain (SYS-409).")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: CoreAgamaView }> {
    parseIdParam(id);
    const dto: CoreAgamaUpdate = await parseWith(coreAgamaUpdateSchema, body);
    const version = ifMatchVersion(req) ?? dto.version;
    return {
      data: await this.agama.update(id, dto, mutationCtx(user, req), version),
    };
  }

  /** Soft delete agama (set deleted_at — JANGAN hard delete). */
  @Delete(":id")
  @HttpCode(200)
  @ApiIdParam()
  @ApiZodOk({
    data: z.object({ id: z.number().int().positive() }),
    description:
      "Agama terhapus lunak (deleted_at terisi) — 409 bila masih dirujuk ppdb_pendaftaran / akd_siswa (FK RESTRICT; pakai status NONAKTIF).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Agama tidak ditemukan / sudah terhapus (SYS-404).")
  @ApiProblem409("Masih dirujuk data calon siswa/siswa (SYS-409).")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: { id: number } }> {
    return { data: await this.agama.remove(id, mutationCtx(user, req)) };
  }
}
