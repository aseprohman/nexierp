/**
 * Pembacaan env JWT — ConfigService bawaan @nestjs/config dengan fallback
 * process.env (kernel tidak bergantung pada core/config milik agent lain).
 */
import type { ConfigService } from "@nestjs/config";

/** TTL access token default (aturan arsitektur: access pendek 15 menit). */
export const DEFAULT_ACCESS_TTL = "15m";

function readEnv(
  config: ConfigService | undefined,
  key: string,
): string | undefined {
  return (config?.get<string>(key) ?? process.env[key]) || undefined;
}

/** Secret penandatanganan access token — gagal cepat bila tidak diset. */
export function jwtAccessSecret(config?: ConfigService): string {
  const secret = readEnv(config, "JWT_ACCESS_SECRET");
  if (!secret) throw new Error("Environment JWT_ACCESS_SECRET tidak diset");
  return secret;
}

/** Secret penandatanganan refresh token — gagal cepat bila tidak diset. */
export function jwtRefreshSecret(config?: ConfigService): string {
  const secret = readEnv(config, "JWT_REFRESH_SECRET");
  if (!secret) throw new Error("Environment JWT_REFRESH_SECRET tidak diset");
  return secret;
}

/** TTL access token, mis. "15m". */
export function jwtAccessTtl(config?: ConfigService): string {
  return readEnv(config, "JWT_ACCESS_TTL") ?? DEFAULT_ACCESS_TTL;
}
