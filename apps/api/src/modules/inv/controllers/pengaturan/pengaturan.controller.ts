/**
 * Controller Pengaturan Modul INV (INV-F03).
 *
 * GET /inventory/pengaturan — CfgInvView (13 param + pertanyaan bisnis + opsi)
 * PUT /inventory/pengaturan — simpan cfgInvValuesSchema (dependensi divalidasi
 *                             schema; perubahan ter-audit — INV-BR06)
 */
import { Body, Controller, Get, Put, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";

import { JwtAuthGuard, type RequestLike } from "@/core/auth";
import { CurrentUser, PermissionsGuard, type AuthenticatedUser } from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiProblem400,
  ApiZodBody,
  ApiZodOk,
  parseWith,
} from "@/core/common";
import { cfgInvViewSchema, cfgInvValuesSchema } from "@nexierp/schemas";

import { mutationCtx } from "@/modules/inv/shared/inv.views";
import { PengaturanService } from "@/modules/inv/services/pengaturan/pengaturan.service";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/pengaturan")
export class PengaturanController {
  constructor(private readonly pengaturan: PengaturanService) {}

  @Get()
  @ApiZodOk({
    data: cfgInvViewSchema,
    description: "Parameter CFG-INV-01..13 + pertanyaan bisnis + opsi label.",
  })
  @ApiAuthProblems()
  async get() {
    return { data: await this.pengaturan.get() };
  }

  @Put()
  @ApiZodBody(cfgInvValuesSchema)
  @ApiZodOk({ data: cfgInvViewSchema, description: "Nilai CFG tersimpan (audit trail tercatat)." })
  @ApiAuthProblems()
  @ApiProblem400("Dependensi antar opsi dilanggar (INV-BR06) — rincian di errors.")
  async put(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(cfgInvValuesSchema, body);
    return { data: await this.pengaturan.put(dto, mutationCtx(user, req)) };
  }
}
