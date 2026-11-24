/**
 * Guard JWT CUSTOM (TANPA passport — tidak terpasang di monorepo):
 *   1. ekstrak `Authorization: Bearer <token>`;
 *   2. verifikasi signature access token (JwtService, secret access);
 *   3. muat baris `core_sessions` by `sid` — validasi expiry & status DI
 *      SERVER per request (temuan P1: TTL sesi tidak lagi dihitung client);
 *   4. pasang `req.user = { id, username, sessionId }`.
 *
 * 401 ber-body `{ statusCode: 401, code: 'AUTH-401', message }`.
 *
 * Refactor kind-folder: 2 query validasi (sesi + user aktif) dijalankan via
 * AuthRepository — guard tidak menyentuh schema Drizzle langsung; sisa
 * logika verbatim.
 */
import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";

import { DB } from "@/core/database/database-tokens";
import type { Db } from "@/core/database/unit-of-work";

import { AuthRepository } from "@/core/auth/repositories/auth.repository";
import type { AccessTokenPayload } from "@/core/auth/types/auth-types";
import { cookieAksesOf } from "@/core/auth/shared/cookies";
import { jwtAccessSecret } from "@/core/auth/shared/jwt-secrets";
import {
  type AuthenticatedUser,
  type KernelRequest,
} from "@/core/rbac";

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    @Inject(DB) private readonly db: Db,
    private readonly authRepository: AuthRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<KernelRequest>();
    const user = await this.authenticate(req);
    if (!user) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: "AUTH-401",
        message: "Token akses tidak valid atau kedaluwarsa.",
      });
    }
    req.user = user;
    return true;
  }

  /** Verifikasi token + sesi; null bila tidak sah (dipanggil 401).
   *  Token dari `Authorization: Bearer` ATAU cookie httpOnly `nexierp_at`. */
  async authenticate(req: KernelRequest): Promise<AuthenticatedUser | null> {
    const header = req.headers["authorization"];
    const bearer =
      typeof header === "string"
        ? header
        : Array.isArray(header)
          ? header[0]
          : undefined;
    let token =
      bearer && bearer.toLowerCase().startsWith("bearer ")
        ? bearer.slice(7).trim()
        : "";
    // Cookie RUANG request — portal member (ecom_at) & backoffice
    // (nexierp_at) adalah dua ruang sesi terpisah (isolasi stack).
    if (!token) token = cookieAksesOf(req) ?? "";
    if (!token) return null;

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, {
        secret: jwtAccessSecret(this.config),
      });
    } catch {
      return null;
    }
    if (!payload?.sid || !payload?.sub || !payload?.username) return null;

    return this.loadValidUser(payload);
  }

  /**
   * Muat sesi by sid dan validasi server-side: is_valid, belum revoked/
   * logout, expires_at > now, user masih aktif (port filter
   * `findDeviceSession` + `restoreSession` mockup).
   */
  private async loadValidUser(
    payload: AccessTokenPayload,
  ): Promise<AuthenticatedUser | null> {
    const sid = Number(payload.sid);
    const userId = Number(payload.sub);
    if (!Number.isFinite(sid) || !Number.isFinite(userId)) return null;

    const session = await this.authRepository.cariSesiById(this.db, sid);
    if (!session) return null;
    const nowMs = Date.now();
    if (
      !session.isValid ||
      session.revokedAt != null ||
      session.logoutAt != null ||
      session.expiresAt.getTime() <= nowMs
    ) {
      return null;
    }
    if (session.idCoreUsers !== userId) return null;

    const account = await this.authRepository.cariAktifUserById(
      this.db,
      userId,
    );
    if (!account?.isActive) return null;

    return { id: userId, username: payload.username, sessionId: sid };
  }
}
