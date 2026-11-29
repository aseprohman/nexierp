/**
 * Controller ENVIRONMENT — TIPIS.
 *
 *  GET  /v1/system/environment            — seluruh kategori + logo (port fetchEnvironment)
 *  POST /v1/system/environment            — simpan perubahan satu kategori (port saveEnvironmentCategory)
 *  POST /v1/system/environment/logo       — update logo perusahaan (port updateCompanyLogo)
 *  POST /v1/system/environment/smtp-test  — uji SMTP NYATA nodemailer verify()
 *                                           (port testSmtp; gagal koneksi →
 *                                           { ok:false } 200, bukan 500)
 *
 * Penegakan permission = ROUTE-CENTRIC (PermissionsGuard v2 via core_routes).
 */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { JwtAuthGuard } from "@/core/auth";
import type { RequestLike } from "@/core/auth";
import {
  CurrentUser,
  PermissionsGuard,
  type AuthenticatedUser,
} from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiProblem400,
  ApiZodBody,
  ApiZodOk,
  parseWith,
} from "@/core/common";
import {
  companyLogoSchema,
  environmentConfigSchema,
  saveEnvironmentCategorySchema,
  smtpTestSchema,
  okDataSchema,
} from "@nexierp/schemas";

import { auditActor } from "@/modules/core/shared/audit-actor";
import { EnvironmentService } from "@/modules/core/services/security/environment.service";

@ApiTags("system/environment")
@ApiBearerAuth()
@Controller("system/environment")
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class EnvironmentController {
  constructor(private readonly environmentService: EnvironmentService) {}

  /** Port `fetchEnvironment`. */
  @Get()
  @ApiZodOk({
    data: environmentConfigSchema,
    description: "Kategori environment + logo perusahaan.",
  })
  @ApiAuthProblems()
  async environment() {
    return { data: await this.environmentService.getEnvironment() };
  }

  /** Port `saveEnvironmentCategory` — body { category, values }. */
  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiZodBody(
    saveEnvironmentCategorySchema,
    "`values` dipetakan ke field kategori.",
  )
  @ApiZodOk({ data: okDataSchema, description: "Kategori tersimpan." })
  @ApiProblem400()
  @ApiAuthProblems()
  async saveCategory(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const input = await parseWith(saveEnvironmentCategorySchema, body);
    await this.environmentService.saveEnvironmentCategory(
      input,
      auditActor(user!, req),
    );
    return { data: { ok: true } };
  }

  /** Port `updateCompanyLogo` — body `companyLogoSchema`. */
  @Post("logo")
  @HttpCode(HttpStatus.OK)
  @ApiZodBody(
    companyLogoSchema,
    "`logoDataUrl` = data URL gambar (null = hapus logo).",
  )
  @ApiZodOk({ data: okDataSchema, description: "Logo ter-update." })
  @ApiProblem400()
  @ApiAuthProblems()
  async updateLogo(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const logo = await parseWith(companyLogoSchema, body);
    await this.environmentService.updateCompanyLogo(
      logo,
      auditActor(user!, req),
    );
    return { data: { ok: true } };
  }

  /**
   * Port `testSmtp` — HASIL uji dikembalikan apa adanya (ok true/false);
   * kegagalan SMTP BUKAN error server (200).
   */
  @Post("smtp-test")
  @HttpCode(HttpStatus.OK)
  @ApiZodOk({
    data: smtpTestSchema,
    description: "Hasil uji SMTP — `ok` false tetap 200.",
  })
  @ApiAuthProblems()
  async smtpTest(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const data = await this.environmentService.testSmtp(auditActor(user!, req));
    return { data };
  }
}
