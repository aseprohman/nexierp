/**
 * Controller IAM ROUTES — registry endpoint API (core_routes).
 *
 * GET  /system/routes          — paginated + filter method/module
 * GET  /system/routes/map      — peta registry (butuh permission findmap)
 * GET  /system/routes/:id      — detail
 * POST /system/routes/reload   — paksa registry muat ulang → { total }
 *
 * Penegakan permission = ROUTE-CENTRIC: TANPA @RequirePermission — guard
 * mencocokkan (method, path) terhadap core_routes via RouteRegistry.
 */
import { Controller, Get, Param, Post, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { JwtAuthGuard } from "@/core/auth";
import { PermissionsGuard } from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiFilterQuery,
  ApiIdParam,
  ApiPageQueries,
  ApiProblem400,
  ApiProblem404,
  ApiQueryString,
  ApiZodOk,
} from "@/core/common";
import { routeViewSchema } from "@nexierp/schemas";

import { IamRoutesService } from "@/modules/core/services/iam/routes.service";

@ApiTags("system/iam")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("system/routes")
export class IamRoutesController {
  constructor(private readonly routes: IamRoutesService) {}

  /** Daftar route — paginated + filter `method` & `module` (segmen kode). */
  @Get()
  @ApiPageQueries()
  @ApiQueryString("search", "Cari uri pattern / permission code.")
  @ApiFilterQuery("method", "`get` / `post` / `patch` / `put` / `delete`.")
  @ApiFilterQuery(
    "module",
    "Filter modul pemilik route (prefix kode permission).",
  )
  @ApiZodOk({
    data: z.array(routeViewSchema),
    meta: true,
    description: "Halaman route registry.",
  })
  @ApiAuthProblems()
  async list(@Query() query: Record<string, unknown>) {
    return await this.routes.list(query); // { data, meta }
  }

  /**
   * Peta route → permission code untuk guard UI frontend (PATCH ddl-20 era):
   * `{ "GET /hr/employees": "hr.masters.masters.findemployees", ... }`.
   * Satu request, tanpa pagination — dipakai `useApiPermission` (lib/ui-guard)
   * agar komponen memetakan panggilan API-nya ke permission code nyata.
   * Route statis "map" didaftarkan SEBELUM ":id".
   */
  @Get("map")
  @ApiZodOk({
    data: z.record(z.string(), z.string()),
    description: 'Peta "METHOD /uri" → permission code.',
  })
  @ApiAuthProblems()
  async findmap(): Promise<{ data: Record<string, string> }> {
    return { data: await this.routes.map() };
  }

  /** Paksa reload registry — POST /reload SEBELUM /:id (path statis). */
  @Post("reload")
  @ApiZodOk({
    data: z.object({ total: z.number().int().min(0) }),
    description: "Jumlah route ter-muat ulang.",
  })
  @ApiAuthProblems()
  async reload(): Promise<{ data: { total: number } }> {
    return { data: await this.routes.reload() };
  }

  /** Detail satu route. */
  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({ data: routeViewSchema, description: "Detail route." })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Route tidak ditemukan.")
  async get(@Param("id") id: string) {
    return { data: await this.routes.get(id) };
  }
}
