/**
 * Controller IAM USER-OVERRIDES — pengecualian permission per-USER berbasis
 * PERMISSION (SET) (core_user_permissions, granularitas PER SET — ddl/52).
 *
 * GET    /system/user-overrides?userId=  — daftar override milik user
 *        (WAJIB `?userId=`, opsional `?search=` ILIKE nama SET) — paginated
 *        STD-04 (`page`/`limit`/`sort`, amplop { data, meta }).
 * POST   /system/user-overrides          — tambah/upsert (zod
 *        userOverrideBuatSchema: userId, permissionId, granted, expiresAt?)
 * DELETE /system/user-overrides/:id      — SOFT delete baris override
 *
 * Setiap mutasi → audit `user_permission` + `compiler.invalidateUser`.
 * Penegakan permission = ROUTE-CENTRIC: TANPA @RequirePermission.
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { JwtAuthGuard, type RequestLike } from "@/core/auth";
import {
  CurrentUser,
  PermissionsGuard,
  type AuthenticatedUser,
} from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiIdParam,
  ApiPageQueries,
  ApiProblem400,
  ApiProblem404,
  ApiQueryInt,
  ApiQueryString,
  ApiZodBody,
  ApiZodOk,
  DomainError,
  parseWith,
  type Page,
} from "@/core/common";
import {
  okDataSchema as okData,
  userOverrideBuatSchema,
  userOverrideViewSchema,
} from "@nexierp/schemas";
import type { UserOverrideView } from "@nexierp/schemas";

import { mutationCtx, parseIdParam } from "@/modules/core/shared/views";
import { IamUserOverridesService } from "@/modules/core/services/iam/user-overrides.service";

/**
 * Parse query `userId` WAJIB — bilangan bulat >= 1 (kosong/bukan angka →
 * 400 VAL-400, pola error existing modul iam).
 */
function parseUserIdQuery(raw: unknown): number {
  if (raw == null || String(raw).trim() === "") {
    throw DomainError.validation([
      { field: "userId", message: "Query `userId` wajib diisi." },
    ]);
  }
  const userId = Number(raw);
  if (!Number.isInteger(userId) || userId < 1) {
    throw DomainError.validation([
      {
        field: "userId",
        message: `Harus bilangan bulat >= 1 (diterima: ${String(raw)}).`,
      },
    ]);
  }
  return userId;
}

/** Query `search` opsional — string tak kosong atau undefined. */
function parseSearchQuery(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const search = raw.trim();
  return search === "" ? undefined : search;
}

@ApiTags("system/iam")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("system/user-overrides")
export class IamUserOverridesController {
  constructor(private readonly overrides: IamUserOverridesService) {}

  /** Daftar override milik satu user — WAJIB `?userId=`, paginated STD-04. */
  @Get()
  @ApiPageQueries()
  @ApiQueryInt("userId", "WAJIB — override milik user id tsb.")
  @ApiQueryString("search", "Filter ILIKE nama SET permission.")
  @ApiZodOk({
    data: z.array(userOverrideViewSchema),
    meta: true,
    description: "Halaman override per-user (per SET permission).",
  })
  @ApiAuthProblems()
  async list(
    @Query() query: Record<string, unknown>,
  ): Promise<Page<UserOverrideView>> {
    return await this.overrides.list({
      query,
      userId: parseUserIdQuery(query["userId"]),
      search: parseSearchQuery(query["search"]),
    });
  }

  /** Tambah/upsert override — pemberi (granted_by) dari JWT. */
  @Post()
  @ApiZodBody(
    userOverrideBuatSchema,
    "Target = `permissionId` (id baris core_permissions). `granted=false` = deny; `expiresAt` null/tidak dikirim = permanen.",
  )
  @ApiZodOk({
    data: userOverrideViewSchema,
    description: "Baris override hidup hasil upsert.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("User atau SET permission target tidak ditemukan.")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: UserOverrideView }> {
    const dto = await parseWith(userOverrideBuatSchema, body);
    const data = await this.overrides.create(dto, mutationCtx(user, req));
    return { data };
  }

  /** Hapus override by id baris (SOFT delete) — 404 bila tidak ada. */
  @Delete(":id")
  @ApiIdParam()
  @ApiZodOk({ data: okData, description: "Override terhapus (soft delete)." })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Override tidak ditemukan.")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: { ok: true } }> {
    const data = await this.overrides.remove(
      parseIdParam(id),
      mutationCtx(user, req),
    );
    return { data };
  }
}
