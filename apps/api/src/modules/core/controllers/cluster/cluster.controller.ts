/**
 * Controller CLUSTER (area system, ddl/55-core-cluster) — manajemen
 * konfigurasi Cluster Modul CORE: CRUD master `core_cluster` (klasifikasi
 * modul per cluster aplikasi — "SEKOLAH ISLAM TERPADU", "UMKM FOOD") +
 * sinkronisasi assignment `core_cluster_modules` (cluster ↔ modul registry)
 * dan `core_cluster_features` (detail cluster-modul ↔ fitur).
 *
 * GET    /system/cluster                     — daftar paging
 *                                            (?page&limit&sort&search&status)
 * POST   /system/cluster                     — buat cluster (code unik hidup)
 * GET    /system/cluster/modul-options       — katalog modul + fitur aktif
 *                                            (UI assign) — DIDEKLARASIKAN
 *                                            SEBELUM :id agar tidak tertelan
 *                                            param dinamis
 * GET    /system/cluster/:id                 — detail cluster + modul+fitur
 * PATCH  /system/cluster/:id                 — patch umum (If-Match/body
 *                                            version → 409 bila versi beda)
 * DELETE /system/cluster/:id                 — soft delete (set deleted_at)
 * PUT    /system/cluster/:id/modul           — REPLACE set modul hidup
 * PUT    /system/cluster/modul/:idModulCluster/fitur — REPLACE set fitur
 *                                            satu baris cluster-modul
 *
 * Penegakan permission = ROUTE-CENTRIC (pola seluruh controller system/):
 * TANPA @RequirePermission — guard mencocokkan (method, path) →
 * permission_code `system.cluster.<action>` di core_routes (isi via
 * podman/scanroutes.sh — SET `system.cluster`).
 *
 * Kontrak DTO/VIEW hanya dari `@nexierp/schemas` (core/cluster.ts —
 * coreCluster*Schema); parse body/query via parseWith (400 VAL-400
 * problem+json); guard bisnis (dup code, version, kepegangan junction) di
 * ClusterService (SYS-404/SYS-409 — kosakata modul system).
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
  Put,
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
  coreClusterCreateSchema,
  coreClusterDetailSchema,
  coreClusterFiturSyncSchema,
  coreClusterListQuerySchema,
  coreClusterModulOptionSchema,
  coreClusterModulSyncSchema,
  coreClusterModulViewSchema,
  coreClusterUpdateSchema,
  coreClusterViewSchema,
  type CoreClusterCreate,
  type CoreClusterDetail,
  type CoreClusterFiturSync,
  type CoreClusterListQuery,
  type CoreClusterModulOption,
  type CoreClusterModulSync,
  type CoreClusterModulView,
  type CoreClusterUpdate,
  type CoreClusterView,
} from "@nexierp/schemas";

import {
  IfMatchHeader,
  ifMatchVersion,
  mutationCtx,
  parseIdParam,
} from "@/modules/core/shared/views";
import { ClusterService } from "@/modules/core/services/cluster/cluster.service";

@ApiTags("system-cluster")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("system/cluster")
export class ClusterController {
  constructor(private readonly cluster: ClusterService) {}

  /* -------------------------------------------------------------- */
  /* Katalog & CRUD master                                           */
  /* -------------------------------------------------------------- */

  /**
   * Katalog modul registry + fitur aktif per modul (UI assign cluster).
   * Dideklarasikan SEBELUM route ":id" agar tidak tertelan param dinamis.
   */
  @Get("modul-options")
  @ApiZodOk({
    data: z.array(coreClusterModulOptionSchema),
    description:
      "SEMUA modul core_modules (urut key) + fitur aktif (core_modules_features is_active) per modul.",
  })
  @ApiAuthProblems()
  async modulOptions(): Promise<{ data: CoreClusterModulOption[] }> {
    return { data: await this.cluster.modulOptions() };
  }

  /** Daftar cluster — paging + filter search (code/nama)/status + sort. */
  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("status", "AKTIF / NONAKTIF (STATUS_AKTIF).")
  @ApiQueryString("search", "Cari code/nama cluster (ILIKE).")
  @ApiZodOk({
    data: z.array(coreClusterViewSchema),
    meta: true,
    description:
      "Halaman cluster hidup (deleted_at IS NULL) — jumlahModul = count assignment hidup per cluster; default urut urutan, id.",
  })
  @ApiProblem400("Query pagination/filter tidak sah (VAL-400).")
  @ApiAuthProblems()
  async list(@Query() query: Record<string, unknown>): Promise<{
    data: CoreClusterView[];
    meta: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const parsed: CoreClusterListQuery = await parseWith(coreClusterListQuerySchema, query);
    return this.cluster.list(parsed);
  }

  /** Buat cluster baru — code unik di antara baris hidup (409 bila dup). */
  @Post()
  @ApiZodBody(coreClusterCreateSchema, "code lowercase-disarankan unik hidup; urutan & status berdefault.")
  @ApiZodOk({
    data: coreClusterViewSchema,
    status: 201,
    description: "Cluster dibuat (version 1, entity_id uuid acak, jumlahModul 0).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem409("Kode cluster sudah dipakai cluster lain (SYS-409).")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: CoreClusterView }> {
    const dto: CoreClusterCreate = await parseWith(coreClusterCreateSchema, body);
    return { data: await this.cluster.create(dto, mutationCtx(user, req)) };
  }

  /** Detail satu cluster hidup + daftar modul ter-assign beserta fiturnya. */
  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({
    data: coreClusterDetailSchema,
    description:
      "Detail cluster hidup — modul = assignment hidup (join core_modules, urut key) dengan fiturIds hidup per assignment.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Cluster tidak ditemukan (SYS-404).")
  async detail(@Param("id") id: string): Promise<{ data: CoreClusterDetail }> {
    return { data: await this.cluster.get(id) };
  }

  /** Patch umum cluster — If-Match / body `version` (409 bila versi beda). */
  @Patch(":id")
  @ApiIdParam()
  @IfMatchHeader()
  @ApiZodBody(
    coreClusterUpdateSchema,
    "Semua field opsional kecuali `version` (wajib di body bila tanpa If-Match).",
  )
  @ApiZodOk({
    data: coreClusterViewSchema,
    description: "Cluster ter-update (version +1) — jejak lewat audit trail.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Cluster tidak ditemukan (SYS-404).")
  @ApiProblem409("Versi bentrok / kode cluster dipakai cluster lain (SYS-409).")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: CoreClusterView }> {
    parseIdParam(id);
    const dto: CoreClusterUpdate = await parseWith(coreClusterUpdateSchema, body);
    const version = ifMatchVersion(req) ?? dto.version;
    return {
      data: await this.cluster.update(id, dto, mutationCtx(user, req), version),
    };
  }

  /** Soft delete cluster (set deleted_at — JANGAN hard delete). */
  @Delete(":id")
  @HttpCode(200)
  @ApiIdParam()
  @ApiZodOk({
    data: z.object({ id: z.number().int().positive() }),
    description: "Cluster terhapus lunak (deleted_at terisi) — tidak lagi muncul di daftar/detail.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Cluster tidak ditemukan / sudah terhapus (SYS-404).")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: { id: number } }> {
    return { data: await this.cluster.remove(id, mutationCtx(user, req)) };
  }

  /* -------------------------------------------------------------- */
  /* Sinkronisasi modul & fitur                                      */
  /* -------------------------------------------------------------- */

  /** REPLACE set assignment modul hidup cluster (semantik revive/insert). */
  @Put(":id/modul")
  @ApiIdParam()
  @ApiZodBody(
    coreClusterModulSyncSchema,
    "`modulIds` = id core_modules pengganti SELURUH set assignment hidup (dedupe server) — semua id wajib dikenal (400 bila ada yang tak dikenal).",
  )
  @ApiZodOk({
    data: z.array(coreClusterModulViewSchema),
    description:
      "Set ter-REPLACE — baris lama hilang soft-delete, pasangan baru revive/insert; hasil ter-refresh dengan fiturIds (dipakai FE untuk lanjut sync fitur).",
  })
  @ApiProblem400("Payload tidak valid / ada modul tak dikenal (VAL-400).")
  @ApiAuthProblems()
  @ApiProblem404("Cluster tidak ditemukan (SYS-404).")
  async syncModul(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: CoreClusterModulView[] }> {
    parseIdParam(id);
    const dto: CoreClusterModulSync = await parseWith(coreClusterModulSyncSchema, body);
    return { data: await this.cluster.syncModul(id, dto, mutationCtx(user, req)) };
  }

  /** REPLACE set fitur hidup satu baris cluster-modul (parent wajib hidup). */
  @Put("modul/:idModulCluster/fitur")
  @ApiIdParam("idModulCluster", "Id baris core_cluster_modules (PK assignment) — wajib hidup.")
  @ApiZodBody(
    coreClusterFiturSyncSchema,
    "`fiturIds` = id core_modules_features pengganti SELURUH set fitur hidup baris itu — wajib milik modul parent (400 bila bukan).",
  )
  @ApiZodOk({
    data: z.object({
      idModulCluster: z.number().int().positive(),
      fiturIds: z.array(z.number().int().positive()),
    }),
    description: "Set fitur ter-REPLACE — hasil ter-refresh (id fitur hidup, urut).",
  })
  @ApiProblem400("Payload tidak valid / ada fitur bukan milik modul parent (VAL-400).")
  @ApiAuthProblems()
  @ApiProblem404("Assignment cluster-modul tidak ditemukan (SYS-404).")
  async syncFitur(
    @Param("idModulCluster") idModulCluster: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: { idModulCluster: number; fiturIds: number[] } }> {
    const dto: CoreClusterFiturSync = await parseWith(coreClusterFiturSyncSchema, body);
    return { data: await this.cluster.syncFitur(idModulCluster, dto, mutationCtx(user, req)) };
  }
}
