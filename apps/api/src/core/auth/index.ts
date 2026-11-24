/**
 * Barrel modul auth — permukaan ekspor TIDAK berubah (refactor kind-folder:
 * hanya jalur import yang pindah ke folder kind, semua simbol kontrak tetap).
 */
export { AuthController } from "@/core/auth/controllers/auth.controller";
export {
  DEFAULT_SECURITY_SETTINGS,
  AuthService,
  type LogoutActor,
  type MeView,
  type MenuItemView,
  type RegisterResultView,
  type SecuritySettings,
  type SessionUserRoleInfo,
  type SessionView,
  type TokenPairResult,
} from "@/core/auth/services/auth.service";
export { CurrentUser } from "@/core/auth/current-user";
export {
  aktivasiBodySchema,
  kirimUlangAktivasiBodySchema,
  loginBodySchema,
  refreshBodySchema,
  registerResultSchema,
  type AccessTokenPayload,
  type AktivasiBody,
  type KirimUlangAktivasiBody,
  type LoginBody,
  type RefreshBody,
} from "@/core/auth/types/auth-types";
export {
  jwtAccessSecret,
  jwtAccessTtl,
  jwtRefreshSecret,
  DEFAULT_ACCESS_TTL,
} from "@/core/auth/shared/jwt-secrets";
export { JwtAuthGuard } from "@/core/auth/guards/jwt-auth.guard";
export { AuthModule } from "@/core/auth/auth.module";
export { type RequestLike, ipOf, userAgentOf } from "@/core/auth/shared/request-like";
