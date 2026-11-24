/**
 * Controller Pengguna modul System — TIPIS: parse (zod) → service → envelope
 * `{ data, meta? }`.
 *
 * GET   /system/users                    — paginated + filter `q`
 * GET   /system/users/:id                — detail berelasi (UserDetail)
 * POST  /system/users                    — buat user (multi-role roleIds)
 * PATCH /system/users/:id/active         — aktif/nonaktif (+cabut sesi)
 * POST  /system/users/:id/password-reset — reset password (tampil sekali)
 * POST  /system/users/:id/unlock         — buka kunci
 *
 * Penegakan permission = ROUTE-CENTRIC (PermissionsGuard v2 via core_routes):
 * TANPA @RequirePermission — guard mencocokkan (method, path) → permission_code.
 */
import {
  Body,
  Controller,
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
import {
  CurrentUser,
  PermissionsGuard,
  type AuthenticatedUser,
} from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiFilterQuery,
  ApiIdParam,
  ApiPageQueries,
  ApiProblem400,
  ApiProblem404,
  ApiZodBody,
  ApiZodOk,
  parseWith,
} from "@/core/common";
import {
  assignUserRolesSchema,
  createUserSchema,
  okDataSchema,
  passwordResetResultSchema,
  resetPasswordBodySchema,
  setUserActiveBodySchema,
  userDetailSchema,
  userViewSchema,
} from "@nexierp/schemas";
import type { UserDetail, UserView } from "@nexierp/schemas";

import { mutationCtx, parseIdParam } from "@/modules/core/shared/views";
import { SystemUsersService } from "@/modules/core/services/rbac/users.service";

@ApiTags("system")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("system/users")
export class SystemUsersController {
  constructor(private readonly users: SystemUsersService) {}

  /** Daftar user — port `fetchUsers`, paginated + filter q. */
  @Get()
  @ApiPageQueries()
  @ApiFilterQuery(
    "q",
    "Pencarian (ILIKE) atas username/name/email — `?q=adi` atau `?filter[q]=adi`.",
  )
  @ApiFilterQuery(
    "role",
    "Filter user PEMEGANG role berkode tsb (role utama/extra) — `?filter[role]=admin`.",
  )
  @ApiZodOk({
    data: z.array(userViewSchema),
    meta: true,
    description: "Halaman user (multi-role per user).",
  })
  @ApiAuthProblems()
  async list(@Query() query: Record<string, unknown>) {
    return await this.users.list(query); // { data, meta }
  }

  /** Detail berelasi — port `fetchUserDetail`. */
  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({
    data: userDetailSchema,
    description: "Detail user: roles, overrides, sesi, MFA.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("User tidak ditemukan.")
  async detail(@Param("id") id: string): Promise<{ data: UserDetail }> {
    return { data: await this.users.getDetail(id) };
  }

  /** Buat user — zod `createUserSchema`; semua roleIds masuk junction. */
  @Post()
  @ApiZodBody(createUserSchema)
  @ApiZodOk({ data: userViewSchema, status: 201, description: "User dibuat." })
  @ApiProblem400()
  @ApiAuthProblems()
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: UserView }> {
    const dto = await parseWith(createUserSchema, body);
    const data = await this.users.create(dto, mutationCtx(user, req));
    return { data };
  }

  /** Aktif/nonaktif — port `setUserActive` (deaktivasi mencabut sesi). */
  @Patch(":id/active")
  @ApiIdParam()
  @ApiZodBody(setUserActiveBodySchema)
  @ApiZodOk({ data: okDataSchema, description: "Status aktif ter-update." })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("User tidak ditemukan.")
  async setActive(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: { ok: true } }> {
    const { isActive } = await parseWith(setUserActiveBodySchema, body);
    parseIdParam(id);
    const data = await this.users.setActive(
      id,
      isActive,
      mutationCtx(user, req),
    );
    return { data };
  }

  /**
   * Reset password — port `resetUserPassword`. Body `resetPasswordBodySchema`
   * (temporaryPassword opsional) — password tampil SEKALI.
   */
  @Post(":id/password-reset")
  @ApiIdParam()
  @ApiZodBody(
    resetPasswordBodySchema,
    "Kosongkan `temporaryPassword` agar digenerate backend.",
  )
  @ApiZodOk({
    data: passwordResetResultSchema,
    description: "Password sementara — TAMPIL SEKALI di respons ini.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("User tidak ditemukan.")
  async resetPassword(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: { temporaryPassword: string } }> {
    const dto = await parseWith(resetPasswordBodySchema, body);
    const data = await this.users.resetPassword(
      id,
      dto.temporaryPassword,
      mutationCtx(user, req),
    );
    return { data };
  }

  /** Buka kunci — port `unlockUser`. */
  @Post(":id/unlock")
  @ApiIdParam()
  @ApiZodOk({
    data: okDataSchema,
    description: "Kunci login dibuka (failed attempts direset).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("User tidak ditemukan.")
  async unlock(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: { ok: true } }> {
    const data = await this.users.unlock(id, mutationCtx(user, req));
    return { data };
  }

  /**
   * Assign MULTI-ROLE user — REPLACE junction core_users_roles (v2:
   * multi-role; minimal 1 role). Menggantikan kolom id_core_roles lama.
   */
  @Put(":id/roles")
  @ApiIdParam()
  @ApiZodBody(assignUserRolesSchema)
  @ApiZodOk({
    data: z.object({
      roles: z.array(z.object({ code: z.string(), role: z.string() })),
    }),
    description: "Junction role user ter-REPLACE.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("User/role tidak ditemukan.")
  async assignRoles(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{
    data: { roles: { code: string; role: string }[] };
  }> {
    const { roleIds } = await parseWith(assignUserRolesSchema, body);
    parseIdParam(id);
    const data = await this.users.assignRoles(
      id,
      roleIds,
      mutationCtx(user, req),
    );
    return { data };
  }
}
