/**
 * Controller IAM MENUS — menu tree data-driven (core_menus).
 *
 * GET    /system/menus           — flat (default) atau `?tree=1` nested;
 *                                  `?module=<key>` filter milik modul
 * POST   /system/menus           — tambah menu (parent divalidasi)
 * PATCH  /system/menus/:id       — ubah menu
 * DELETE /system/menus/:id       — hapus (409 bila junction role terpakai)
 * PUT    /system/menus/:id/roles — REPLACE menu milik role `:id`
 *                                  (assignMenusSchema; roleId body = path)
 *
 * Penegakan permission = ROUTE-CENTRIC: TANPA @RequirePermission.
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
  ApiProblem409,
  ApiQueryString,
  ApiZodBody,
  ApiZodOk,
  parseWith,
} from "@/core/common";
import {
  assignMenusSchema,
  createMenuSchema,
  menuSchema,
  menuTreeNodeSchema,
  updateMenuSchema,
} from "@nexierp/schemas";
import type { Menu, MenuTreeNode } from "@nexierp/schemas";

import { mutationCtx, parseIdParam } from "@/modules/core/shared/views";
import { IamMenusService } from "@/modules/core/services/iam/menus.service";
import type { MenuInput } from "@/modules/core/types/menus-types";

@ApiTags("system/iam")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("system/menus")
export class IamMenusController {
  constructor(private readonly menus: IamMenusService) {}

  /** Daftar menu — `?tree=1` → nested (menuTreeNodeSchema); default flat.
   *  `?module=<key>` — hanya menu milik modul tsb (JOIN core_modules.key). */
  @Get()
  @ApiQueryString("tree", "`1` → nested tree (children), default datar.")
  @ApiZodOk({
    data: z.union([z.array(menuSchema), z.array(menuTreeNodeSchema)]),
    description: "Menu datar atau nested (bila `tree=1`).",
  })
  @ApiAuthProblems()
  async list(
    @Query() query: Record<string, unknown>,
  ): Promise<{ data: Menu[] | MenuTreeNode[] }> {
    const tree = String(query["tree"] ?? "") === "1";
    const moduleKeyRaw = String(query["module"] ?? "").trim();
    const moduleKey = moduleKeyRaw.length > 0 ? moduleKeyRaw : undefined;
    return {
      data: tree
        ? await this.menus.listTree(moduleKey)
        : await this.menus.listFlat(moduleKey),
    };
  }

  /** Tambah menu. */
  @Post()
  @ApiZodBody(
    createMenuSchema,
    "`urlPath` null = grup/heading; `externalHref` = link eksternal.",
  )
  @ApiZodOk({ data: menuSchema, status: 201, description: "Menu dibuat." })
  @ApiProblem400()
  @ApiAuthProblems()
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: Menu }> {
    const dto = await parseWith(createMenuSchema, body);
    const data = await this.menus.create(
      dto as MenuInput,
      mutationCtx(user, req),
    );
    return { data };
  }

  /** Ubah menu. */
  @Patch(":id")
  @ApiIdParam()
  @ApiZodBody(updateMenuSchema, "Semua field opsional.")
  @ApiZodOk({ data: menuSchema, description: "Menu ter-update." })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Menu tidak ditemukan.")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: Menu }> {
    parseIdParam(id);
    const dto = await parseWith(updateMenuSchema, body);
    const data = await this.menus.update(id, dto, mutationCtx(user, req));
    return { data };
  }

  /** Hapus menu — 409 bila masih dipegang role. */
  @Delete(":id")
  @ApiIdParam()
  @ApiZodOk({
    data: z.object({ ok: z.literal(true) }),
    description: "Menu terhapus.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Menu tidak ditemukan.")
  @ApiProblem409("Menu masih dipegang role (junction core_roles_menus).")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: { ok: true } }> {
    parseIdParam(id);
    const data = await this.menus.remove(id, mutationCtx(user, req));
    return { data };
  }

  /**
   * REPLACE menu milik role `:id` — body `assignMenusSchema`
   * (roleId wajib sama dengan path). Audit + compiler.invalidateAll().
   */
  @Put(":id/roles")
  @ApiIdParam("id", "Id ROLE yang daftar menu-nya akan di-REPLACE.")
  @ApiZodBody(assignMenusSchema, "`roleId` body wajib sama dengan path.")
  @ApiZodOk({
    data: z.object({ menuIds: z.array(z.number().int().positive()) }),
    description: "Daftar menu role ter-REPLACE.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Role tidak ditemukan.")
  async assignRoles(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: { menuIds: number[] } }> {
    parseIdParam(id);
    const dto = await parseWith(assignMenusSchema, body);
    const data = await this.menus.assignMenusToRole(
      id,
      dto,
      mutationCtx(user, req),
    );
    return { data };
  }
}
