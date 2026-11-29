/**
 * Controller SESI & KEAMANAN — TIPIS: parse query/body (zod kernel) →
 * service → envelope respons.
 *
 *  GET    /v1/system/security/sessions            — halaman sesi, PAGINATED
 *  POST   /v1/system/security/sessions/:id/revoke — cabut sesi (port revokeSession)
 *  GET    /v1/system/security/login-audit         — log login, PAGINATED (port fetchLoginAudit)
 *  GET    /v1/system/security/mfa                 — status MFA per user, PAGINATED (LEFT JOIN users)
 *  POST   /v1/system/security/mfa                 — on/off MFA (port setMfaEnabled)
 *  GET    /v1/system/security/password-history    — riwayat password, PAGINATED
 *  GET    /v1/system/security/ip-allowlist        — allowlist, PAGINATED
 *  POST   /v1/system/security/ip-allowlist        — tambah aturan (port addIpAllowlistRule)
 *  DELETE /v1/system/security/ip-allowlist/:id    — hapus aturan (port removeIpAllowlistRule)
 *
 * Semua endpoint list PAGINATED (konvensi §6: `?page&limit&sort&search&filter[k]`
 * → envelope `Page{data, meta}`); sort di-whitelist peta kolom di service.
 * Penegakan permission = ROUTE-CENTRIC (PermissionsGuard v2 via core_routes).
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";

import { JwtAuthGuard } from "@/core/auth";
import type { RequestLike } from "@/core/auth";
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
  PageRequest,
  parseWith,
} from "@/core/common";
import {
  createIpAllowlistRuleSchema,
  ipAllowlistRuleSchema,
  loginAuditEntrySchema,
  passwordHistoryEntrySchema,
  revokeSessionSchema,
  sessionRowSchema,
  setMfaSchema,
  userMfaStatusSchema,
  numericIdSchema,
  okDataSchema,
} from "@nexierp/schemas";
import { z } from "zod";

import { auditActor } from "@/modules/core/shared/audit-actor";
import { SecuritySettingsService } from "@/modules/core/services/security/security-settings.service";
import { SessionsService } from "@/modules/core/services/security/sessions.service";

@ApiTags("system/security")
@ApiBearerAuth()
@Controller("system/security")
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class SecurityController {
  constructor(
    private readonly sessionsService: SessionsService,
    private readonly settingsService: SecuritySettingsService,
  ) {}

  // -------------------------------------------------------------------------
  // Sesi
  // -------------------------------------------------------------------------

  /** Port `fetchSessions` + pagination; `search` lintas user/IP/agent/device. */
  @Get("sessions")
  @ApiPageQueries()
  @ApiZodOk({
    data: z.array(sessionRowSchema),
    meta: true,
    description: "Halaman sesi aktif/tercatat (core_sessions).",
  })
  @ApiAuthProblems()
  async sessions(@Query() query: unknown) {
    const page = PageRequest.fromQuery(query);
    return await this.sessionsService.pageSessions(page, {
      search: page.filters["search"] || undefined,
    });
  }

  /** Port `revokeSession` — id path divalidasi `revokeSessionSchema`. */
  @Post("sessions/:id/revoke")
  @HttpCode(HttpStatus.OK)
  @ApiIdParam("id", "Id sesi yang dicabut.")
  @ApiZodOk({ data: okDataSchema, description: "Sesi dicabut." })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Sesi tidak ditemukan.")
  async revokeSession(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const { sessionId } = await parseWith(revokeSessionSchema, {
      sessionId: Number(id),
    });
    await this.sessionsService.revokeSession(sessionId, auditActor(user!, req));
    return { data: { ok: true } };
  }

  // -------------------------------------------------------------------------
  // Log login — paginated (konvensi §6)
  // -------------------------------------------------------------------------

  /** Port `fetchLoginAudit` + pagination; filter username/success + search. */
  @Get("login-audit")
  @ApiPageQueries()
  @ApiFilterQuery("username", "Filter percobaan login untuk username tsb.")
  @ApiFilterQuery("success", "`true` / `false` — sukses atau gagal.")
  @ApiZodOk({
    data: z.array(loginAuditEntrySchema),
    meta: true,
    description: "Halaman log login.",
  })
  @ApiAuthProblems()
  async loginAudit(@Query() query: unknown) {
    const page = PageRequest.fromQuery(query);
    const filters = page.filters;
    const success =
      filters["success"] == null || filters["success"] === ""
        ? undefined
        : filters["success"] === "true";
    return await this.sessionsService.pageLoginAudit(page, {
      username: filters["username"] || undefined,
      success,
      search: filters["search"] || undefined,
    });
  }

  // -------------------------------------------------------------------------
  // MFA
  // -------------------------------------------------------------------------

  /** Port `fetchMfa` + pagination — status MFA per PENGGUNA (LEFT JOIN):
   *  pengguna tanpa baris MFA tetap tampil (`mfa: null`). */
  @Get("mfa")
  @ApiPageQueries()
  @ApiZodOk({
    data: z.array(userMfaStatusSchema),
    meta: true,
    description: "Halaman status MFA per pengguna (semua user tampil).",
  })
  @ApiAuthProblems()
  async mfa(@Query() query: unknown) {
    const page = PageRequest.fromQuery(query);
    return await this.settingsService.pageMfaStatus(page, {
      search: page.filters["search"] || undefined,
    });
  }

  /** Port `setMfaEnabled` — body `setMfaSchema` { userId, enabled }. */
  @Post("mfa")
  @HttpCode(HttpStatus.OK)
  @ApiZodBody(setMfaSchema)
  @ApiZodOk({ data: okDataSchema, description: "Status MFA ter-update." })
  @ApiProblem400()
  @ApiAuthProblems()
  async setMfa(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const input = await parseWith(setMfaSchema, body);
    await this.settingsService.setMfaEnabled(
      input.userId,
      input.enabled,
      auditActor(user!, req),
    );
    return { data: { ok: true } };
  }

  // -------------------------------------------------------------------------
  // Password history
  // -------------------------------------------------------------------------

  /** Port `fetchPasswordHistory` + pagination; `search` di kolom user_name. */
  @Get("password-history")
  @ApiPageQueries()
  @ApiZodOk({
    data: z.array(passwordHistoryEntrySchema),
    meta: true,
    description: "Halaman riwayat ganti password semua user.",
  })
  @ApiAuthProblems()
  async passwordHistory(@Query() query: unknown) {
    const page = PageRequest.fromQuery(query);
    return await this.settingsService.pagePasswordHistory(page, {
      search: page.filters["search"] || undefined,
    });
  }

  // -------------------------------------------------------------------------
  // IP allowlist
  // -------------------------------------------------------------------------

  /** Port `fetchIpAllowlist` + pagination; `search` lintas target/cidr/note. */
  @Get("ip-allowlist")
  @ApiPageQueries()
  @ApiZodOk({
    data: z.array(ipAllowlistRuleSchema),
    meta: true,
    description: "Halaman aturan allowlist IP.",
  })
  @ApiAuthProblems()
  async ipAllowlist(@Query() query: unknown) {
    const page = PageRequest.fromQuery(query);
    return await this.settingsService.pageIpAllowlist(page, {
      search: page.filters["search"] || undefined,
    });
  }

  /** Port `addIpAllowlistRule` — refine zod: minimal satu target (CHECK DDL). */
  @Post("ip-allowlist")
  @HttpCode(HttpStatus.CREATED)
  @ApiZodBody(
    createIpAllowlistRuleSchema,
    "Minimal satu target (ip/cidr/roleCode).",
  )
  @ApiZodOk({ data: okDataSchema, description: "Aturan ditambahkan." })
  @ApiProblem400()
  @ApiAuthProblems()
  async addIpAllowlistRule(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const input = await parseWith(createIpAllowlistRuleSchema, body);
    await this.settingsService.addIpAllowlistRule(
      input,
      auditActor(user!, req),
    );
    return { data: { ok: true } };
  }

  /** Port `removeIpAllowlistRule`. */
  @Delete("ip-allowlist/:id")
  @ApiIdParam()
  @ApiZodOk({ data: okDataSchema, description: "Aturan terhapus." })
  @ApiProblem400()
  @ApiAuthProblems()
  @ApiProblem404("Aturan tidak ditemukan.")
  async removeIpAllowlistRule(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const { id: numericId } = await parseWith(numericIdSchema, { id });
    await this.settingsService.removeIpAllowlistRule(
      numericId,
      auditActor(user!, req),
    );
    return { data: { ok: true } };
  }
}
