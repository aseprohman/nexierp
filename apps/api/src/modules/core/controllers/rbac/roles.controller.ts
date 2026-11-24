/**
 * Controller Peran — TIPIS.
 *
 * GET   /system/roles                 — daftar role + memberCount
 * GET   /system/roles/public          — ringkas untuk dropdown
 * PATCH /system/roles/:id             — update role (label/description)
 * GET   /system/roles/:id/permissions     — permission code milik role (via SET)
 * GET   /system/roles/:id/permission-sets — id SET yang di-grant (junction)
 * PUT   /system/roles/:id/permissions     — REPLACE grant `{ permissionIds }` (id SET)
 * GET   /system/roles/:id/menus/ids   — id menu milik role (junction core_roles_menus)
 *
 * Penegakan permission = ROUTE-CENTRIC (PermissionsGuard v2 via core_routes):
 * TANPA @RequirePermission.
 *
 * Catatan route: `roles/public` dideklarasikan SEBELUM `roles/:id` (Fastify
 * find-my-way: statis menang, eksplisit lebih aman).
 */
import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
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
  ApiProblem400,
  ApiProblem404,
  ApiZodBody,
  ApiZodOk,
  parseWith,
} from "@/core/common";
import {
  createRoleSchema,
  replaceRolePermissionsSchema,
  roleViewSchema,
  updateRoleSchema,
} from "@nexierp/schemas";
import type { RoleView } from "@nexierp/schemas";

import { mutationCtx } from "@/modules/core/shared/views";
import { SystemRolesService } from "@/modules/core/services/rbac/roles.service";
import { IamMenusService } from "@/modules/core/services/iam/menus.service";

@ApiTags("system")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("system/roles")
export class SystemRolesController {
  constructor(
    private readonly roles: SystemRolesService,
    private readonly menus: IamMenusService,
  ) {}

  /** Daftar role + memberCount — port `fetchRoles`. */
  @Get()
  @ApiZodOk({
    data: z.array(roleViewSchema),
    description: "Semua role + jumlah member.",
  })
  @ApiAuthProblems()
  async list(): Promise<{ data: RoleView[] }> {
    return { data: await this.roles.list() };
  }

  /** Ringkas untuk dropdown — port `fetchRolesPublic`. */
  @Get("public")
  @ApiZodOk({
    data: z.array(roleViewSchema),
    description: "Role ringkas untuk dropdown.",
  })
  @ApiAuthProblems()
  async listPublic(): Promise<{ data: RoleView[] }> {
    return { data: await this.roles.listPublic() };
  }

  /** Buat role — zod `createRoleSchema` v2 (code/role/description). */
  @Post()
  @ApiZodBody(createRoleSchema)
  @ApiZodOk({ data: roleViewSchema, status: 201, description: "Role dibuat." })
  @ApiProblem400()
  @ApiAuthProblems()
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: RoleView }> {
    const dto = await parseWith(createRoleSchema, body);
    const data = await this.roles.create(dto, mutationCtx(user, req));
    return { data };
  }

  /** Update role — zod `updateRoleSchema` (id diambil dari path). */
  @Patch(":id")
  @ApiIdParam()
  @ApiZodBody(
    updateRoleSchema,
    "Field opsional; `id` pada schema diisi backend dari path.",
  )
  @ApiZodOk({ data: roleViewSchema, description: "Role ter-update." })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Role tidak ditemukan.")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: RoleView }> {
    const parsed = await parseWith(updateRoleSchema, {
      ...(body as object),
      id: Number(id),
    });
    const data = await this.roles.update(
      id,
      { role: parsed.role, description: parsed.description },
      mutationCtx(user, req),
    );
    return { data };
  }

  /** Permission milik role — DISTINCT permission code via grant SET → junction → core_routes. */
  @Get(":id/permissions")
  @ApiIdParam()
  @ApiZodOk({
    data: z.array(z.string().min(1)),
    description: "Permission code yang efektif disandang role (via SET).",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Role tidak ditemukan.")
  async permissions(@Param("id") id: string): Promise<{ data: string[] }> {
    return { data: await this.roles.getPermissions(id) };
  }

  /** Id SET permission yang di-grant role — baca junction core_role_permissions. */
  @Get(":id/permission-sets")
  @ApiIdParam()
  @ApiZodOk({
    data: z.array(z.number().int().positive()),
    description: "Id SET permission (core_permissions) yang di-grant role.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Role tidak ditemukan.")
  async permissionSetIds(@Param("id") id: string): Promise<{ data: number[] }> {
    return { data: await this.roles.getPermissionSetIds(id) };
  }

  /** REPLACE grant role BY SET — `{ permissionIds }` menggantikan seluruh grant. */
  @Put(":id/permissions")
  @ApiIdParam()
  @ApiZodBody(
    replaceRolePermissionsSchema,
    "`permissionIds` = id SET permission (core_permissions).",
  )
  @ApiZodOk({
    data: z.object({ granted: z.array(z.string().min(1)) }),
    description: "Kode permission hasil REPLACE grant.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Role tidak ditemukan.")
  async replacePermissions(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: { granted: string[] } }> {
    const dto = await parseWith(replaceRolePermissionsSchema, body);
    const data = await this.roles.replacePermissions(
      id,
      dto,
      mutationCtx(user, req),
    );
    return { data };
  }

  /** Id menu milik role — baca junction core_roles_menus (pasangan PUT /system/menus/:roleId/roles). */
  @Get(":id/menus/ids")
  @ApiIdParam()
  @ApiZodOk({
    data: z.array(z.number().int().positive()),
    description: "Id menu (numerik) yang dipegang role.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Role tidak ditemukan.")
  async menuIds(@Param("id") id: string): Promise<{ data: number[] }> {
    return { data: await this.menus.findMenuIdsByRole(id) };
  }
}
