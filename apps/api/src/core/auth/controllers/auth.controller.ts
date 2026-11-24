/**
 * Controller auth — TIPIS: parse body → AuthService → bentuk respons
 * `{ data, meta? }` (meta absent untuk auth).
 *
 * POST /v1/auth/login    (publik)
 * POST /v1/auth/refresh  (publik)
 * POST /v1/auth/logout   (guard)
 * GET  /v1/auth/me       (guard)
 *
 * Refactor kind-folder: import absolut ke folder kind; definisi level-modul
 * pindah ke tempat sah (`ReplyLike` + skema zod → types/, `parseBody` →
 * shared/parse-body.ts). Route/dekorator/HttpCode/pesan VERBATIM.
 */
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import {
  ApiProblem400,
  ApiProblem401,
  ApiProblem409,
  ApiZodBody,
  ApiZodOk,
} from "@/core/common";

import { CurrentUser } from "@/core/auth/current-user";
import {
  AuthService,
  type RegisterResultView,
  type TokenPairResult,
  type MeView,
} from "@/core/auth/services/auth.service";
import { JwtAuthGuard } from "@/core/auth/guards/jwt-auth.guard";
import {
  aktivasiBodySchema,
  changePasswordBodySchema,
  kirimUlangAktivasiBodySchema,
  loginBodySchema,
  meViewSchema,
  refreshBodySchema,
  registerResultSchema,
  tokenPairResultSchema,
  type ReplyLike,
} from "@/core/auth/types/auth-types";
import { parseBody } from "@/core/auth/shared/parse-body";
import { registerSchema } from "@nexierp/schemas";
import {
  clearedSessionCookies,
  cookieRefreshOf,
  sessionCookies,
} from "@/core/auth/shared/cookies";
import { ipOf, type RequestLike, userAgentOf } from "@/core/auth/shared/request-like";

@ApiTags("auth")
@ApiBearerAuth()
@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /** Login — publik. Body invalid = 400 (zod), kredensial salah = 401.
   *  Token juga di-set sebagai cookie httpOnly (frontend tanpa localStorage). */
  @Post("login")
  @HttpCode(HttpStatus.OK)
  @ApiZodBody(loginBodySchema, "Kredensial login.")
  @ApiZodOk({
    data: tokenPairResultSchema,
    description:
      "Login sukses — pasangan token; access/refresh di-set sebagai cookie httpOnly sesuai ruang stack: portal member `ecom_at`/`ecom_rt`, backoffice `nexierp_at`/`nexierp_rt`.",
  })
  @ApiProblem400()
  @ApiProblem401("Username/password salah atau user nonaktif.")
  async login(
    @Body() body: unknown,
    @Req() req: RequestLike,
    @Res({ passthrough: true }) reply: ReplyLike,
  ): Promise<{ data: TokenPairResult }> {
    const { username, password } = parseBody(loginBodySchema, body);
    const data = await this.authService.login(
      username,
      password,
      ipOf(req),
      userAgentOf(req),
    );
    reply.header(
      "set-cookie",
      sessionCookies(req, data.accessToken, data.refreshToken),
    );
    return { data };
  }

  /** Registrasi member portal — publik. Akun dibuat NONAKTIF + tautan
   *  aktivasi dikirim ke email (ddl/81); TANPA cookie sesi — login ditolak
   *  sampai POST /auth/aktivasi sukses. */
  @Post("register")
  @HttpCode(HttpStatus.CREATED)
  @ApiZodBody(
    registerSchema,
    "Registrasi member portal (D-16 + ddl/81): akun core_users (username = email, is_active=false) + role ecom_member + token aktivasi — tautan dikirim ke email.",
  )
  @ApiZodOk({
    data: registerResultSchema,
    status: 201,
    description:
      "Registrasi sukses — akun menunggu aktivasi; tautan <ECOM_PORTAL_URL>/aktivasi?token=… dikirim ke email (kegagalan SMTP tetap 201 — pemulihan via kirim-ulang).",
  })
  @ApiProblem400("Payload tidak valid (schema register).")
  @ApiProblem409("Email sudah terdaftar (uq core_users.username).")
  async register(
    @Body() body: unknown,
    @Req() req: RequestLike,
  ): Promise<{ data: RegisterResultView }> {
    const input = parseBody(registerSchema, body);
    return {
      data: await this.authService.register(input, ipOf(req), userAgentOf(req)),
    };
  }

  /** Aktivasi akun via token email — publik, one-time + TTL 24 jam.
   *  Idempoten untuk klik ganda; sukses → akun AKTIF (login dibuka). */
  @Post("aktivasi")
  @HttpCode(HttpStatus.OK)
  @ApiZodBody(aktivasiBodySchema, "Token mentah dari tautan aktivasi email.")
  @ApiZodOk({
    data: z.object({ ok: z.literal(true) }),
    description: "Akun diaktivasi — silakan masuk dengan kredensial registrasi.",
  })
  @ApiProblem400("Token tidak valid / sudah terpakai / kedaluwarsa (minta tautan baru).")
  async aktivasi(@Body() body: unknown): Promise<{ data: { ok: true } }> {
    const { token } = parseBody(aktivasiBodySchema, body);
    return { data: await this.authService.aktivasi(token) };
  }

  /** Kirim ulang tautan aktivasi — publik, SELALU ok (anti-enumerasi email). */
  @Post("aktivasi/kirim-ulang")
  @HttpCode(HttpStatus.OK)
  @ApiZodBody(
    kirimUlangAktivasiBodySchema,
    "Email registrasi — jawaban selalu ok tanpa membocorkan keberadaan akun.",
  )
  @ApiZodOk({
    data: z.object({ ok: z.literal(true) }),
    description:
      "Permintaan diterima — bila akun menunggu aktivasi, tautan baru dikirim (token lama dicabut).",
  })
  @ApiProblem400("Body tidak valid (schema email).")
  async kirimUlangAktivasi(@Body() body: unknown): Promise<{ data: { ok: true } }> {
    const { email } = parseBody(kirimUlangAktivasiBodySchema, body);
    return { data: await this.authService.kirimUlangAktivasi(email) };
  }

  /** Refresh — publik; refresh token dari body ATAU cookie ruang request.
   *  Rotasi: pasangan token baru di-set ulang sebagai cookie. */
  @Post("refresh")
  @HttpCode(HttpStatus.OK)
  @ApiZodBody(
    refreshBodySchema,
    "Opsional — tanpa body, refresh token diambil dari cookie ruang request (`nexierp_rt` backoffice / `ecom_rt` portal).",
  )
  @ApiZodOk({
    data: tokenPairResultSchema,
    description:
      "Rotasi sukses — pasangan token baru + cookie httpOnly ter-update.",
  })
  @ApiProblem400("Refresh token tidak ada (body atau cookie `nexierp_rt`).")
  @ApiProblem401("Refresh token invalid/kedaluwarsa atau sesi sudah dicabut.")
  async refresh(
    @Body() body: unknown,
    @Req() req: RequestLike,
    @Res({ passthrough: true }) reply: ReplyLike,
  ): Promise<{ data: TokenPairResult }> {
    const fromBody = refreshBodySchema.safeParse(body);
    const refreshToken = fromBody.success
      ? fromBody.data.refreshToken
      : cookieRefreshOf(req);
    if (!refreshToken) {
      throw new BadRequestException({
        statusCode: 400,
        message: "Refresh token tidak ada (body atau cookie ruang request).",
      });
    }
    const data = await this.authService.refresh(
      refreshToken,
      ipOf(req),
      userAgentOf(req),
    );
    reply.header(
      "set-cookie",
      sessionCookies(req, data.accessToken, data.refreshToken),
    );
    return { data };
  }

  /** Logout sesi milik JWT — aktor dari req.user (bukan payload client). */
  @Post("logout")
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiZodOk({
    data: z.object({ ok: z.boolean() }),
    description: "Sesi dicabut + cookie dibersihkan.",
  })
  @ApiProblem401()
  async logout(
    @Req() req: RequestLike,
    @Res({ passthrough: true }) reply: ReplyLike,
  ): Promise<{ data: { ok: boolean } }> {
    const user = req.user;
    if (user) {
      await this.authService.logout(user.sessionId, {
        idCoreUsers: user.id,
        actorName: user.username,
        ipAddress: ipOf(req),
        userAgent: userAgentOf(req),
      });
    }
    reply.header("set-cookie", clearedSessionCookies(req));
    return { data: { ok: true } };
  }

  /** Profil + roles + permission efektif sesi aktif. */
  @Get("me")
  @UseGuards(JwtAuthGuard)
  @ApiZodOk({
    data: meViewSchema,
    description: "Konteks sesi: user, roles, permission efektif, menu.",
  })
  @ApiProblem401()
  async me(
    @CurrentUser() user: { id: number } | undefined,
  ): Promise<{ data: MeView }> {
    return { data: await this.authService.me(user!.id) };
  }

  /** Ganti password MANDIRI (wajib sesi) — verifikasi password saat ini,
   *  argon2 password baru, catat password_history, reset must_change_password. */
  @Post("change-password")
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiZodOk({
    data: z.object({ ok: z.literal(true) }),
    description: "Password diganti.",
  })
  @ApiProblem400()
  @ApiProblem401()
  async changePassword(
    @Body() body: unknown,
    @Req() req: RequestLike,
    @CurrentUser() user: { id: number } | undefined,
  ): Promise<{ data: { ok: true } }> {
    const parsed = changePasswordBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        statusCode: 400,
        code: "VAL-400",
        message: "Body tidak valid (newPassword minimal 6 karakter).",
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      });
    }
    const data = await this.authService.changePassword(
      user!.id,
      parsed.data.currentPassword,
      parsed.data.newPassword,
      ipOf(req),
      userAgentOf(req),
    );
    return { data };
  }
}
