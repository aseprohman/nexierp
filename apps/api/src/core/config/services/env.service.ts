import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Env } from "@/core/config/env";

/**
 * ConfigService yang sudah terikat pada hasil `loadEnv()` (zod).
 *
 * Instance yang di-DI-kan adalah instance `ConfigService` yang dibuat
 * `ConfigModule.forRoot` (memuat internal config dari factory `loadEnv`),
 * di-alias ke token `EnvService` lewat `useExisting` di
 * `ValidatedConfigModule` — sehingga getter di bawah selalu membaca
 * env yang sudah tervalidasi, bukan `process.env` mentah.
 */
@Injectable()
export class EnvService extends ConfigService<Env, true> {
  constructor(internalConfig?: Record<string, any>) {
    super(internalConfig);
  }

  /** Koneksi PostgreSQL utama (drizzle). */
  get databaseUrl(): string {
    return this.get("DATABASE_URL", { infer: true });
  }

  /** Koneksi Redis (BullMQ, cache, rate-limit). */
  get redisUrl(): string {
    return this.get("REDIS_URL", { infer: true });
  }

  /** Secret JWT access token (15 menit). */
  get jwtAccessSecret(): string {
    return this.get("JWT_ACCESS_SECRET", { infer: true });
  }

  /** Secret JWT refresh token (→ baris core_sessions). */
  get jwtRefreshSecret(): string {
    return this.get("JWT_REFRESH_SECRET", { infer: true });
  }

  /** Port HTTP API (Fastify). */
  get port(): number {
    return this.get("PORT", { infer: true });
  }

  get isProd(): boolean {
    return this.get("NODE_ENV", { infer: true }) === "production";
  }

  /** MinIO / S3 untuk lampiran. */
  get minioEndpoint(): string {
    return this.get("MINIO_ENDPOINT", { infer: true });
  }

  get minioAccessKey(): string {
    return this.get("MINIO_ACCESS_KEY", { infer: true });
  }

  get minioSecretKey(): string {
    return this.get("MINIO_SECRET_KEY", { infer: true });
  }

  get minioBucket(): string {
    return this.get("MINIO_BUCKET", { infer: true });
  }

  /** Endpoint MinIO untuk presigned URL (dari browser) — fallback endpoint API. */
  get minioPublicEndpoint(): string {
    return this.get("MINIO_PUBLIC_ENDPOINT", { infer: true }) ?? this.minioEndpoint;
  }

  /** URL publik dasar API utk webhook Evolution (modul WA) — kosong = off. */
  get waWebhookUrlPublik(): string | undefined {
    const v = this.get("WA_WEBHOOK_URL_PUBLIK", { infer: true });
    return v && v.trim() ? v : undefined;
  }

  /** Token wiring webhook WA dev (segmen URL /wa/webhook/<token>) — kosong = off. */
  get waWebhookToken(): string | undefined {
    const v = this.get("WA_WEBHOOK_TOKEN", { infer: true });
    return v && v.trim() ? v : undefined;
  }

  /** Koneksi apps/api → Evolution API (modul WA F01) — kosong = pengelola
   *  instance/pairing QR mati (webhook masuk tetap bisa diterima). */
  get waEvolutionBaseUrl(): string | undefined {
    const v = this.get("WA_EVOLUTION_BASE_URL", { infer: true });
    return v && v.trim() ? v : undefined;
  }

  get waEvolutionApikey(): string | undefined {
    const v = this.get("WA_EVOLUTION_APIKEY", { infer: true });
    return v && v.trim() ? v : undefined;
  }

  /** Vendor LLM OpenAI-compatible (modul WA) — kosong = belum dikonfigurasi. */
  get waLlmBaseUrl(): string | undefined {
    const v = this.get("WA_LLM_BASE_URL", { infer: true });
    return v && v.trim() ? v : undefined;
  }

  get waLlmApiKey(): string | undefined {
    const v = this.get("WA_LLM_APIKEY", { infer: true });
    return v && v.trim() ? v : undefined;
  }

  /* SMTP email (core/mailer — ddl/81) — kosong = layanan email mati.
   * CATATAN TOTALITAS: instance EnvService di-factory TANPA store (getter
   * membaca process.env LANGSUNG) — default zod env.ts HANYA berlaku di
   * validasi bootstrap, tidak terlihat di sini. Getter bertipe non-nullable
   * WAJIB membawa fallback default zod-nya sendiri (bukti: 500 register
   * produksi 2026-11-22 — ECOM_PORTAL_URL tak di-set → undefined.replace). */

  /** Host SMTP; null/kosong = layanan email NONAKTIF. */
  get mailHost(): string | undefined {
    const v = this.get("MAIL_HOST", { infer: true });
    return v && v.trim() ? v : undefined;
  }

  /** Port SMTP — fallback default zod (587). */
  get mailPort(): number {
    return this.get("MAIL_PORT", { infer: true }) ?? 587;
  }

  get mailUsername(): string | undefined {
    const v = this.get("MAIL_USERNAME", { infer: true });
    return v && v.trim() ? v : undefined;
  }

  get mailPassword(): string | undefined {
    const v = this.get("MAIL_PASSWORD", { infer: true });
    return v && v.trim() ? v : undefined;
  }

  /** tls (STARTTLS — port 587) | ssl (implicit TLS — port 465) | none —
   *  fallback default zod (tls). */
  get mailEncryption(): "tls" | "ssl" | "none" {
    return this.get("MAIL_ENCRYPTION", { infer: true }) ?? "tls";
  }

  get mailFromAddress(): string | undefined {
    const v = this.get("MAIL_FROM_ADDRESS", { infer: true });
    return v && v.trim() ? v : undefined;
  }

  get mailFromName(): string | undefined {
    const v = this.get("MAIL_FROM_NAME", { infer: true });
    return v && v.trim() ? v : undefined;
  }

  /** URL publik front shop — dasar tautan aktivasi email registrasi member;
   *  fallback default zod (http://localhost:3200) — produksi wajib set
   *  eksplisit di api.env (tautan localhost tak berguna ke penerima). */
  get ecomPortalUrl(): string {
    return (
      this.get("ECOM_PORTAL_URL", { infer: true }) ?? "http://localhost:3200"
    );
  }

  /** Interval sweep token auth (ms; 0 = job sweep mati) — fallback default
   *  zod (6 jam); tanpa ini job loop ~1ms diam (bukti produksi 2026-11-22). */
  get authTokenSweepIntervalMs(): number {
    return this.get("AUTH_TOKEN_SWEEP_INTERVAL_MS", { infer: true }) ?? 21_600_000;
  }

  /** Interval job kirim status WA (ms; 0 = mati) — fallback default zod 10 dtk. */
  get waStatusKirimIntervalMs(): number {
    return this.get("WA_STATUS_KIRIM_INTERVAL_MS", { infer: true }) ?? 10_000;
  }
}
