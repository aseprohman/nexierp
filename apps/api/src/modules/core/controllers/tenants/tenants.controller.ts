/**
 * Controller TENANT (area system, ddl/22-core-tenants) — manajemen tenant
 * platform: CRUD registry `core_tenants`, siklus hidup (suspend/
 * reactivate/close), tier paket, set modul/fitur aktif, settings per
 * kategori, keanggotaan pengguna, dan konteks tenant user saat ini.
 *
 * GET    /system/tenants                          — daftar paging
 *                                                    (?page&limit&search&status&tier)
 * POST   /system/tenants                          — provisio tenant baru
 *                                                    (status PROVISI + preset
 *                                                    modul/fitur global)
 * GET    /system/tenants/context                  — tenant user SAAT INI
 *                                                    (switcher FE)
 * GET    /system/tenants/:id                      — detail tenant
 * PATCH  /system/tenants/:id                      — patch umum
 *                                                    (If-Match version → 412)
 * POST   /system/tenants/:id/suspend              — AKTIF→DITANGGUHKAN
 * POST   /system/tenants/:id/reactivate           — PROVISI|DITANGGUHKAN→AKTIF
 * POST   /system/tenants/:id/close                — →DITUTUP (irreversibel)
 * PUT    /system/tenants/:id/tier                 — ganti tier paket (If-Match)
 * GET    /system/tenants/:id/modules              — katalog modul + flag aktif
 * PUT    /system/tenants/:id/modules              — REPLACE set modul aktif
 * GET    /system/tenants/:id/features             — katalog fitur + flag aktif
 * PUT    /system/tenants/:id/features             — REPLACE set fitur aktif
 * GET    /system/tenants/:id/settings             — daftar setting (?kategori)
 * PUT    /system/tenants/:id/settings             — REPLACE settings per kategori
 * GET    /system/tenants/:id/members              — anggota aktif + jumlah
 * POST   /system/tenants/:id/members              — tambah/reaktivasi anggota
 * PUT    /system/tenants/:id/members/:userId/default — set default tenant user
 * DELETE /system/tenants/:id/members/:userId      — cabut anggota (soft)
 *
 * Penegakan permission = ROUTE-CENTRIC (pola seluruh controller system/):
 * TANPA @RequirePermission — guard mencocokkan (method, path) →
 * permission_code `system.tenants.<action>` di core_routes
 * (isi via podman/scanroutes.sh).
 *
 * Route `context` dideklarasikan SEBELUM route `:id` agar tidak tertelan
 * param dinamis (parseIdParam menolak "context" sebagai angka).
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
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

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
  STATUS_TENANT,
  tenantAksiSchema,
  tenantCreateSchema,
  tenantEventViewSchema,
  tenantFeatureSetSchema,
  tenantMemberViewSchema,
  tenantMembersAddSchema,
  tenantModuleSetSchema,
  tenantSettingsSetSchema,
  tenantUpdateSchema,
  tenantViewSchema,
} from "@nexierp/schemas";
import type {
  PaketTier,
  StatusTenant,
  TenantAksi,
  TenantEventView,
  TenantMemberView,
  TenantSettingsSet,
  TenantView,
} from "@nexierp/schemas";

import {
  ifMatchVersion,
  IfMatchHeader,
  mutationCtx,
  parseIdParam,
} from "@/modules/core/shared/views";
import {
  tenantFeatureRowSchema,
  tenantListEnvelope,
  tenantListQuerySchema,
  tenantModuleRowSchema,
  tenantSettingRowSchema,
  tenantSettingsQuerySchema,
  tenantTierSetSchema,
  type TenantLifecycleAction,
} from "@/modules/core/types/tenants-types";
import { SystemTenantsService } from "@/modules/core/services/tenants/tenants.service";

@ApiTags("system-tenants")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("system/tenants")
export class SystemTenantsController {
  constructor(private readonly tenants: SystemTenantsService) {}

  /** Tenant milik user SAAT INI (JWT) — sumber switcher tenant FE. */
  @Get("context")
  @ApiZodOk({
    data: z.object({
      rows: z.array(
        z.object({
          idTenant: z.number().int().positive(),
          kode: z.string().min(1),
          nama: z.string().min(1),
          status: z.enum(STATUS_TENANT),
          isDefault: z.boolean(),
        }),
      ),
    }),
    description:
      "Keanggotaan aktif user (dicabut_pada NULL) pada tenant hidup (deleted_at NULL) — default user paling atas.",
  })
  @ApiAuthProblems()
  async context(
    @CurrentUser() user: AuthenticatedUser | undefined,
  ): Promise<{
    rows: { idTenant: number; kode: string; nama: string; status: StatusTenant; isDefault: boolean }[];
  }> {
    return this.tenants.context(user?.id ?? 0);
  }

  /** Daftar tenant — paging + filter search (kode/nama)/status/tier. */
  @Get()
  @ApiZodOk({
    data: tenantListEnvelope(tenantViewSchema),
    description: "Hanya tenant hidup (deleted_at IS NULL), urut id.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  async list(
    @Query() query: Record<string, unknown>,
  ): Promise<{ rows: TenantView[]; total: number }> {
    const parsed = await parseWith(tenantListQuerySchema, query);
    return this.tenants.list(parsed);
  }

  /** Provisio tenant baru — status PROVISI + preset modul/fitur global. */
  @Post()
  @ApiZodBody(
    tenantCreateSchema,
    "`kode` lowercase unik; tier default PS2; kuota/kontak opsional.",
  )
  @ApiZodOk({
    data: tenantViewSchema,
    status: 201,
    description:
      "Tenant dibuat (PROVISI) — core_tenant_modules/features terisi snapshot katalog global; event PROVISI dicatat.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem409("Kode tenant sudah dipakai (SYS-409).")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: TenantView }> {
    const dto = await parseWith(tenantCreateSchema, body);
    return { data: await this.tenants.create(dto, mutationCtx(user, req)) };
  }

  /** Detail satu tenant (soft-delete aware). */
  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({ data: tenantViewSchema, description: "Detail tenant hidup." })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Tenant tidak ditemukan (SYS-404).")
  async get(@Param("id") id: string): Promise<{ data: TenantView }> {
    parseIdParam(id);
    return { data: await this.tenants.get(id) };
  }

  /** Patch umum tenant — If-Match / body `version` (412 bila stale). */
  @Patch(":id")
  @ApiIdParam()
  @IfMatchHeader()
  @ApiZodBody(
    tenantUpdateSchema,
    "Semua field opsional kecuali `version` (wajib di body bila tanpa If-Match).",
  )
  @ApiZodOk({
    data: tenantViewSchema,
    description: "Tenant ter-update (version +1) — tanpa event tenant (patch umum).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Tenant tidak ditemukan (SYS-404).")
  @ApiProblem(412, "Tenant sudah diubah pihak lain — If-Match ≠ version (SYS-412).")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: TenantView }> {
    parseIdParam(id);
    const dto = await parseWith(tenantUpdateSchema, body);
    return {
      data: await this.tenants.update(
        id,
        dto,
        mutationCtx(user, req),
        ifMatchVersion(req) ?? dto.version,
      ),
    };
  }

  /* -------------------------------------------------------------- */
  /* Siklus hidup                                                     */
  /* -------------------------------------------------------------- */

  /** Suspend tenant — hanya dari AKTIF (hasil: DITANGGUHKAN). */
  @Post(":id/suspend")
  @ApiIdParam()
  @ApiZodBody(tenantAksiSchema, "`alasan` opsional — masuk payload event SUSPEND.")
  @ApiZodOk({
    data: tenantViewSchema,
    description: "Status AKTIF → DITANGGUHKAN (version +1, event SUSPEND).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Tenant tidak ditemukan (SYS-404).")
  @ApiProblem(409, "Transisi ilegal dari status sekarang (SYS-409).")
  async suspend(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: TenantView }> {
    return { data: await this.aksi(id, "suspend", body, user, req) };
  }

  /** Reactivate tenant — PROVISI/DITANGGUHKAN → AKTIF. */
  @Post(":id/reactivate")
  @ApiIdParam()
  @ApiZodBody(tenantAksiSchema, "`alasan` opsional — masuk payload event REAKTIVASI.")
  @ApiZodOk({
    data: tenantViewSchema,
    description: "Status PROVISI/DITANGGUHKAN → AKTIF (version +1, event REAKTIVASI).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Tenant tidak ditemukan (SYS-404).")
  @ApiProblem(409, "Transisi ilegal — AKTIF tak perlu reaktivasi, DITUTUP irreversibel (SYS-409).")
  async reactivate(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: TenantView }> {
    return { data: await this.aksi(id, "reactivate", body, user, req) };
  }

  /** Close tenant — AKTIF/DITANGGUHKAN → DITUTUP (irreversibel). */
  @Post(":id/close")
  @ApiIdParam()
  @ApiZodBody(tenantAksiSchema, "`alasan` opsional — masuk payload event TUTUP.")
  @ApiZodOk({
    data: tenantViewSchema,
    description: "Status AKTIF/DITANGGUHKAN → DITUTUP (version +1, event TUTUP).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Tenant tidak ditemukan (SYS-404).")
  @ApiProblem(
    409,
    "Sudah DITUTUP (irreversibel) atau masih PROVISI — aktifkan dulu (SYS-409).",
  )
  async close(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: TenantView }> {
    return { data: await this.aksi(id, "close", body, user, req) };
  }

  /** Ganti tier paket (PS1/PS2/PS3) — If-Match/body `version`; event SET_TIER. */
  @Put(":id/tier")
  @ApiIdParam()
  @IfMatchHeader()
  @ApiZodBody(tenantTierSetSchema, "`paketTier` wajib; `version` opsional (fallback If-Match).")
  @ApiZodOk({
    data: tenantViewSchema,
    description: "Tier ter-update (version +1, event SET_TIER).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Tenant tidak ditemukan (SYS-404).")
  @ApiProblem(412, "Tenant sudah diubah pihak lain — If-Match ≠ version (SYS-412).")
  async setTier(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: TenantView }> {
    parseIdParam(id);
    const dto = await parseWith(tenantTierSetSchema, body);
    return {
      data: await this.tenants.setTier(
        id,
        dto.paketTier as PaketTier,
        mutationCtx(user, req),
        ifMatchVersion(req) ?? dto.version,
      ),
    };
  }

  /* -------------------------------------------------------------- */
  /* Modul & fitur tenant                                             */
  /* -------------------------------------------------------------- */

  /** Katalog modul registry + flag aktif tenant. */
  @Get(":id/modules")
  @ApiIdParam()
  @ApiZodOk({
    data: z.object({ idModules: z.array(z.number().int()) }),
    description:
      "Id modul AKTIF tenant (core_tenant_modules) — kontrak klien FE; katalog lengkap + label ada di registry modul.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Tenant tidak ditemukan (SYS-404).")
  async listModules(
    @Param("id") id: string,
  ): Promise<{ idModules: number[] }> {
    parseIdParam(id);
    const { rows } = await this.tenants.listModules(id);
    return { idModules: rows.filter((r) => r.aktif).map((r) => r.id) };
  }

  /** REPLACE set modul aktif tenant (semantik PUT role permissions). */
  @Put(":id/modules")
  @ApiIdParam()
  @ApiZodBody(
    tenantModuleSetSchema,
    "`idModules` = id modul pengganti SELURUH set aktif (dedupe server).",
  )
  @ApiZodOk({
    data: z.object({ rows: z.array(tenantModuleRowSchema) }),
    description: "Set ter-REPLACE — version tenant +1, event SET_MODUL.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Tenant / modul tidak ditemukan (SYS-404).")
  async setModules(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ rows: { id: number; key: string; nama: string; aktif: boolean }[] }> {
    parseIdParam(id);
    const dto = await parseWith(tenantModuleSetSchema, body);
    return this.tenants.setModules(id, dto, mutationCtx(user, req));
  }

  /** Katalog fitur registry + flag aktif tenant. */
  @Get(":id/features")
  @ApiIdParam()
  @ApiZodOk({
    data: z.object({ idFeatures: z.array(z.number().int()) }),
    description:
      "Id fitur AKTIF tenant (core_tenant_features) — kontrak klien FE; katalog lengkap ada di registry fitur.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Tenant tidak ditemukan (SYS-404).")
  async listFeatures(
    @Param("id") id: string,
  ): Promise<{ idFeatures: number[] }> {
    parseIdParam(id);
    const { rows } = await this.tenants.listFeatures(id);
    return { idFeatures: rows.filter((r) => r.aktif).map((r) => r.id) };
  }

  /** REPLACE set fitur aktif tenant (semantik REPLACE set modul). */
  @Put(":id/features")
  @ApiIdParam()
  @ApiZodBody(
    tenantFeatureSetSchema,
    "`idFeatures` = id fitur (core_modules_features) pengganti SELURUH set aktif.",
  )
  @ApiZodOk({
    data: z.object({ rows: z.array(tenantFeatureRowSchema) }),
    description: "Set ter-REPLACE — version tenant +1, event SET_FITUR.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Tenant / fitur tidak ditemukan (SYS-404).")
  async setFeatures(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{
    rows: { id: number; moduleKey: string; key: string; nama: string; aktif: boolean }[];
  }> {
    parseIdParam(id);
    const dto = await parseWith(tenantFeatureSetSchema, body);
    return this.tenants.setFeatures(id, dto, mutationCtx(user, req));
  }

  /* -------------------------------------------------------------- */
  /* Settings per kategori                                            */
  /* -------------------------------------------------------------- */

  /** Daftar setting tenant — opsional filter ?kategori=. */
  @Get(":id/settings")
  @ApiIdParam()
  @ApiZodOk({
    data: z.array(tenantSettingRowSchema),
    description: "Baris flat (kategori, kunci, nilai jsonb) — urut kategori & kunci.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Tenant tidak ditemukan (SYS-404).")
  async listSettings(
    @Param("id") id: string,
    @Query() query: Record<string, unknown>,
  ): Promise<{ kategori: string; kunci: string; nilai: unknown }[]> {
    parseIdParam(id);
    const parsed = await parseWith(tenantSettingsQuerySchema, query);
    const { rows } = await this.tenants.listSettings(id, parsed.kategori);
    return rows;
  }

  /** REPLACE settings satu kategori — hapus entri kategori, sisip payload. */
  @Put(":id/settings")
  @ApiIdParam()
  @ApiZodBody(
    tenantSettingsSetSchema,
    "`kategori` tujuan + `entri` (kunci/nilai) pengganti SELURUH entri kategori itu — kunci duplikat: nilai terakhir menang.",
  )
  @ApiZodOk({
    data: z.object({ rows: z.array(tenantSettingRowSchema) }),
    description: "Entri kategori ter-REPLACE — version tenant +1, event SET_PENGATURAN.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Tenant tidak ditemukan (SYS-404).")
  async setSettings(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ rows: { kategori: string; kunci: string; nilai: unknown }[] }> {
    parseIdParam(id);
    const dto: TenantSettingsSet = await parseWith(tenantSettingsSetSchema, body);
    return this.tenants.setSettings(id, dto, mutationCtx(user, req));
  }

  /* -------------------------------------------------------------- */
  /* Riwayat event                                                    */
  /* -------------------------------------------------------------- */

  /** Riwayat event tenant (append-only, terbaru dulu) — tab Riwayat FE. */
  @Get(":id/events")
  @ApiIdParam()
  @ApiZodOk({
    data: z.array(tenantEventViewSchema),
    description:
      "Riwayat event tenant (PROVISI/SUSPEND/REAKTIVASI/TUTUP/SET_TIER/SET_MODUL/SET_FITUR/SET_ANGGOTA/SET_PENGATURAN) — terbaru dulu.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Tenant tidak ditemukan (SYS-404).")
  async listEvents(
    @Param("id") id: string,
  ): Promise<TenantEventView[]> {
    parseIdParam(id);
    const { rows } = await this.tenants.listEvents(id);
    return rows;
  }

  /* -------------------------------------------------------------- */
  /* Keanggotaan                                                      */
  /* -------------------------------------------------------------- */

  /** Daftar anggota AKTIF tenant + jumlah. */
  @Get(":id/members")
  @ApiIdParam()
  @ApiZodOk({
    data: z.array(tenantMemberViewSchema),
    description:
      "Anggota aktif (dicabut_pada NULL) — default user paling atas.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Tenant tidak ditemukan (SYS-404).")
  async listMembers(
    @Param("id") id: string,
  ): Promise<TenantMemberView[]> {
    parseIdParam(id);
    const { rows } = await this.tenants.listMembers(id);
    return rows;
  }

  /** Tambah anggota — dup aktif 409; keanggotaan ter-cabut diaktifkan ulang. */
  @Post(":id/members")
  @ApiIdParam()
  @ApiZodBody(
    tenantMembersAddSchema,
    "`idCoreUsers` user global; `isDefault` menjadikan tenant ini default user (default lain dikosongkan).",
  )
  @ApiZodOk({
    data: tenantMemberViewSchema,
    status: 201,
    description: "Anggota ditambah/diaktifkan kembali — event SET_ANGGOTA.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Tenant / user tidak ditemukan (SYS-404).")
  @ApiProblem(409, "User sudah anggota aktif tenant ini (SYS-409).")
  async addMember(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: TenantMemberView }> {
    parseIdParam(id);
    const dto = await parseWith(tenantMembersAddSchema, body);
    return { data: await this.tenants.addMember(id, dto, mutationCtx(user, req)) };
  }

  /** Set tenant ini sebagai DEFAULT user :userId — default lain dikosongkan. */
  @Put(":id/members/:userId/default")
  @ApiIdParam()
  @ApiIdParam("userId", "Id user global (core_users) pemilik keanggotaan.")
  @ApiZodOk({
    data: tenantMemberViewSchema,
    description: "Keanggotaan (tenant, user) kini is_default=true — event SET_ANGGOTA.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Tenant tidak ditemukan / user bukan anggota aktif (SYS-404).")
  async setMemberDefault(
    @Param("id") id: string,
    @Param("userId") userId: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: TenantMemberView }> {
    parseIdParam(id);
    parseIdParam(userId, "userId");
    return {
      data: await this.tenants.setMemberDefault(
        id,
        userId,
        mutationCtx(user, req),
      ),
    };
  }

  /** Cabut anggota (SOFT dicabut_pada=now) — 409 bila anggota aktif terakhir. */
  @Delete(":id/members/:userId")
  @ApiIdParam()
  @ApiIdParam("userId", "Id user global (core_users) yang dicabut.")
  @ApiZodOk({
    data: z.object({ ok: z.literal(true) }),
    description: "Keanggotaan ter-cabut (soft) — event SET_ANGGOTA.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Tenant tidak ditemukan / user bukan anggota aktif (SYS-404).")
  @ApiProblem(409, "Tidak bisa mencabut anggota aktif terakhir (SYS-409).")
  async removeMember(
    @Param("id") id: string,
    @Param("userId") userId: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: { ok: true } }> {
    parseIdParam(id);
    parseIdParam(userId, "userId");
    return {
      data: await this.tenants.removeMember(id, userId, mutationCtx(user, req)),
    };
  }

  /* -------------------------------------------------------------- */
  /* Internal                                                         */
  /* -------------------------------------------------------------- */

  /** Gerbang aksi siklus hidup — parse body + delegasi ke service. */
  private async aksi(
    id: string,
    aksi: TenantLifecycleAction,
    body: unknown,
    user: AuthenticatedUser | undefined,
    req: RequestLike,
  ): Promise<TenantView> {
    parseIdParam(id);
    const dto: TenantAksi = await parseWith(tenantAksiSchema, body);
    return this.tenants.setAksi(id, aksi, dto, mutationCtx(user, req));
  }
}
