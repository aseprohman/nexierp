/**
 * Controller IAM PERMISSIONS — katalog SET permission (core_permissions,
 * tanpa code sejak ddl/21).
 *
 * GET    /system/permissions            — paginated + filter module/status
 * POST   /system/permissions            — tambah SET (nama unik per modul → 409)
 * PATCH  /system/permissions/:id        — ubah name/description/status/module/feature
 * DELETE /system/permissions/:id        — hapus (409 bila dipakai role/route)
 * PUT    /system/permissions/:id/routes — REPLACE junction SET↔route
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
  ApiFilterQuery,
  ApiIdParam,
  ApiPageQueries,
  ApiProblem400,
  ApiProblem404,
  ApiProblem409,
  ApiZodBody,
  ApiZodOk,
  parseWith,
} from "@/core/common";
import {
  assignRoutesSchema,
  createPermissionSchema,
  okDataSchema,
  permissionViewSchema,
  updatePermissionSchema,
} from "@nexierp/schemas";
import type { PermissionView } from "@nexierp/schemas";

import { mutationCtx, parseIdParam } from "@/modules/core/shared/views";
import { IamPermissionsService } from "@/modules/core/services/iam/permissions.service";

@ApiTags("system/iam")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("system/permissions")
export class IamPermissionsController {
  constructor(private readonly permissions: IamPermissionsService) {}

  /** Daftar SET permission — paginated + filter `module` & `status`. */
  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("module", "Filter moduleKey pemilik SET.")
  @ApiFilterQuery("status", "`active` / `disabled`.")
  @ApiZodOk({
    data: z.array(permissionViewSchema),
    meta: true,
    description: "Halaman SET permission.",
  })
  @ApiAuthProblems()
  async list(@Query() query: Record<string, unknown>) {
    return await this.permissions.list(query); // { data, meta }
  }

  /** Tambah SET permission — nama unik per modul; duplikat → 409 SYS-409. */
  @Post()
  @ApiZodBody(
    createPermissionSchema,
    "SET baru TANPA route — diisi via PUT /:id/routes.",
  )
  @ApiZodOk({
    data: permissionViewSchema,
    status: 201,
    description: "SET permission dibuat.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem409("Nama SET sudah dipakai pada modul tsb (SYS-409).")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: PermissionView }> {
    const dto = await parseWith(createPermissionSchema, body);
    const data = await this.permissions.create(
      {
        name: dto.name,
        description: dto.description,
        moduleKey: dto.moduleKey as never,
        featuresFolder: dto.featuresFolder,
      },
      mutationCtx(user, req),
    );
    return { data };
  }

  /** Ubah SET permission — name/description/status/module/feature. */
  @Patch(":id")
  @ApiIdParam()
  @ApiZodBody(
    updatePermissionSchema,
    "Semua opsional; `null` = bersihkan (name/description/module/feature).",
  )
  @ApiZodOk({
    data: permissionViewSchema,
    description: "SET permission ter-update.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("SET permission tidak ditemukan.")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: PermissionView }> {
    parseIdParam(id);
    const dto = await parseWith(updatePermissionSchema, body);
    const data = await this.permissions.update(
      id,
      {
        name: dto.name,
        description: dto.description,
        status: dto.status,
        moduleKey: dto.moduleKey as never,
        featuresFolder: dto.featuresFolder,
      },
      mutationCtx(user, req),
    );
    return { data };
  }

  /** Hapus SET permission — 409 bila masih disandang role / terhubung route. */
  @Delete(":id")
  @ApiIdParam()
  @ApiZodOk({ data: okDataSchema, description: "SET permission terhapus." })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("SET permission tidak ditemukan.")
  @ApiProblem409("SET masih disandang role / terhubung route.")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: { ok: true } }> {
    parseIdParam(id);
    const data = await this.permissions.remove(id, mutationCtx(user, req));
    return { data };
  }

  /** REPLACE junction SET↔route — zod `assignRoutesSchema` { routeIds }. */
  @Put(":id/routes")
  @ApiIdParam()
  @ApiZodBody(assignRoutesSchema)
  @ApiZodOk({
    data: z.object({ routeIds: z.array(z.number().int().positive()) }),
    description: "Junction SET↔route ter-REPLACE.",
  })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("SET permission tidak ditemukan.")
  async assignRoutes(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: { routeIds: number[] } }> {
    parseIdParam(id);
    const dto = await parseWith(assignRoutesSchema, body);
    const data = await this.permissions.assignRoutes(
      id,
      dto,
      mutationCtx(user, req),
    );
    return { data };
  }

  /**
   * Id route ter-junction ke SET ini — centangan awal panel junction FE
   * (registry). Baca murni junction `core_permissions_routes`; 404 bila
   * SET tidak ada.
   */
  @Get(":id/routes")
  @ApiIdParam()
  @ApiZodOk({
    data: z.array(z.number().int().positive()),
    description: "Daftar id core_routes yang ter-junction ke SET.",
  })
  @ApiAuthProblems()
  @ApiProblem404("SET permission tidak ditemukan.")
  async findRoutes(@Param("id") id: string): Promise<{ data: number[] }> {
    return { data: await this.permissions.findRouteIds(id) };
  }
}
