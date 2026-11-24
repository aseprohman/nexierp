/**
 * Controller Manajemen Modul — TIPIS.
 *
 * GET  /system/modules                — registry modul (ordered module keys)
 * POST /system/modules/:key/enable    — aktifkan modul
 * POST /system/modules/:key/disable   — nonaktifkan (is_core ditolak 409)
 * GET  /system/health                 — health khusus modul system
 *
 * Penegakan permission = ROUTE-CENTRIC (PermissionsGuard v2 via core_routes).
 */
import { Controller, Get, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiParam, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { JwtAuthGuard, type RequestLike } from "@/core/auth";
import {
  CurrentUser,
  PermissionsGuard,
  type AuthenticatedUser,
} from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiProblem400,
  ApiProblem404,
  ApiProblem409,
  ApiZodOk,
} from "@/core/common";

import {
  moduleEnabledResultSchema,
  moduleRegistryViewSchema,
} from "@nexierp/schemas";

import { mutationCtx } from "@/modules/core/shared/views";
import { SystemModulesRegistryService } from "@/modules/core/services/rbac/modules-registry.service";

@ApiTags("system")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("system")
export class SystemModulesController {
  constructor(private readonly registry: SystemModulesRegistryService) {}

  /** Daftar modul — port `listModules` (ordered rank module keys). */
  @Get("modules")
  @ApiZodOk({
    data: z.array(moduleRegistryViewSchema),
    description: "Registry modul ter-urut rank.",
  })
  @ApiAuthProblems()
  async list() {
    return { data: await this.registry.list() };
  }

  /** Aktifkan modul — port `setModuleEnabled(key, true)` + invalidateAll. */
  @Post("modules/:key/enable")
  @ApiParam({
    name: "key",
    description: "ModuleKey (mis. `system`).",
    schema: { type: "string" },
  })
  @ApiZodOk({
    data: moduleEnabledResultSchema,
    description: "Hasil aktivasi (`changed` false = sudah aktif, idempoten).",
  })
  @ApiAuthProblems()
  @ApiProblem404("ModuleKey tidak dikenal.")
  async enable(
    @Param("key") key: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const data = await this.registry.setEnabled(
      key,
      true,
      mutationCtx(user, req),
    );
    return { data };
  }

  /** Nonaktifkan modul — port `setModuleEnabled(key, false)`; core ditolak. */
  @Post("modules/:key/disable")
  @ApiParam({
    name: "key",
    description: "ModuleKey (mis. `system`).",
    schema: { type: "string" },
  })
  @ApiZodOk({
    data: moduleEnabledResultSchema,
    description: "Hasil deaktivasi (`changed` false = sudah nonaktif).",
  })
  @ApiAuthProblems()
  @ApiProblem404("ModuleKey tidak dikenal.")
  @ApiProblem409("Modul core tidak boleh dinonaktifkan.")
  async disable(
    @Param("key") key: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const data = await this.registry.setEnabled(
      key,
      false,
      mutationCtx(user, req),
    );
    return { data };
  }
}

/** Health khusus modul system — terlindungi sesi + registry route-centric. */
@ApiTags("system")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("system")
export class SystemHealthController {
  @Get("health")
  @ApiZodOk({
    data: z.object({ status: z.literal("ok") }),
    description: "Modul system hidup.",
  })
  @ApiAuthProblems()
  check(): { data: { status: "ok" } } {
    return { data: { status: "ok" } };
  }
}

/** Ekspor skema view registry modul untuk kontrak respons (dipakai e2e). */
export { moduleRegistryViewSchema };
