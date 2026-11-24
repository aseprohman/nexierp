/**
 * Controller IAM FEATURES.
 *
 * GET   /system/features         — moduleFeatureView + filter `module`
 * PATCH /system/features/:id     — aktifkan/nonaktifkan fitur
 *                                 (aktor id_core_users_activated/deactivated)
 *
 * Penegakan permission = ROUTE-CENTRIC: TANPA @RequirePermission.
 */
import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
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
  ApiQueryString,
  ApiZodBody,
  ApiZodOk,
  parseWith,
} from "@/core/common";
import {
  moduleFeatureViewSchema,
  setFeatureActiveBodySchema,
} from "@nexierp/schemas";
import type { ModuleFeatureView } from "@nexierp/schemas";

import { mutationCtx, parseIdParam } from "@/modules/core/shared/views";
import { IamFeaturesService } from "@/modules/core/services/iam/features.service";

@ApiTags("system/iam")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("system")
export class IamFeaturesController {
  constructor(private readonly features: IamFeaturesService) {}

  /** Daftar fitur per modul — filter `?module=<key>`. */
  @Get("features")
  @ApiQueryString(
    "module",
    "Filter fitur milik modul (moduleKey), mis. `system`.",
  )
  @ApiZodOk({
    data: z.array(moduleFeatureViewSchema),
    description: "Daftar fitur per modul.",
  })
  @ApiAuthProblems()
  async list(
    @Query() query: Record<string, unknown>,
  ): Promise<{ data: ModuleFeatureView[] }> {
    return { data: await this.features.list(query) };
  }

  /** Aktifkan/nonaktifkan fitur — aktor siklus dari JWT. */
  @Patch("features/:id")
  @ApiIdParam()
  @ApiZodBody(setFeatureActiveBodySchema)
  @ApiZodOk({ data: moduleFeatureViewSchema, description: "Fitur ter-update." })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Fitur tidak ditemukan.")
  async setActive(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ): Promise<{ data: ModuleFeatureView }> {
    parseIdParam(id);
    const dto = await parseWith(setFeatureActiveBodySchema, body);
    const data = await this.features.setActive(
      id,
      dto.isActive,
      mutationCtx(user, req),
    );
    return { data };
  }
}
