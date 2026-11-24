import { z } from "zod";

/**
 * Schema environment variable apps/api.
 * Diparse sekali saat bootstrap — gagal cepat bila invalid.
 */
const envSchema = z.object({
  /** Koneksi PostgreSQL utama (drizzle). */
  DATABASE_URL: z.string().url(),
  /** Koneksi Redis (BullMQ, cache, rate-limit). */
  REDIS_URL: z.string().url().default("redis://nexierp-redis:6379"),
  /** Secret JWT access & refresh token. */
  JWT_ACCESS_SECRET: z.string().min(1),
  JWT_REFRESH_SECRET: z.string().min(1),
  /** Port HTTP API (Fastify). */
  PORT: z.coerce.number().int().positive().default(3001),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  /** MinIO / S3 untuk lampiran. */
  MINIO_ENDPOINT: z.string().min(1),
  MINIO_ACCESS_KEY: z.string().min(1),
  MINIO_SECRET_KEY: z.string().min(1),
  MINIO_BUCKET: z.string().min(1).default("nexierp"),
  /** Endpoint MinIO yang terjangkau BROWSER (presigned URL <img>/unduh).
   *  Default = MINIO_ENDPOINT (deploy: samakan bila browser di jaringan sama). */
  MINIO_PUBLIC_ENDPOINT: z.string().min(1).optional(),
  /** Gateway WhatsApp (opsional — modul WA). */
  /** URL publik dasar API yang dijangkau Evolution API untuk webhook
   *  (dev podman: http://host.containers.internal:3001/api) — dipakai
   *  modul WA membentuk webhookUrl per instance + display F01. */
  WA_WEBHOOK_URL_PUBLIK: z
    .union([z.string().url(), z.literal("")])
    .optional(),
  /** Token wiring webhook WA dev — segmen URL /wa/webhook/<token>;
   *  instance yang dibuat lewat F01 menyimpan token per-instance di
   *  wa_instance.webhook_token. */
  WA_WEBHOOK_TOKEN: z
    .union([z.string().min(1), z.literal("")])
    .optional(),
  /** Koneksi apps/api → Evolution API (modul WA F01 — uji koneksi, pairing
   *  QR real device, kirim pesan, pasang webhook per instance). Kosong =
   *  pengelola instance mati; webhook tetap bisa diterima. */
  WA_EVOLUTION_BASE_URL: z
    .union([z.string().url(), z.literal("")])
    .optional(),
  WA_EVOLUTION_APIKEY: z
    .union([z.string().min(1), z.literal("")])
    .optional(),
  /** Vendor LLM OpenAI-compatible (modul WA F03/F11 — keputusan A-04):
   *  model "simulator" di CFG-WA-09 memakai adapter tanpa jaringan;
   *  model lain memakai endpoint ini. */
  WA_LLM_BASE_URL: z
    .union([z.string().url(), z.literal("")])
    .optional(),
  WA_LLM_APIKEY: z
    .union([z.string().min(1), z.literal("")])
    .optional(),
  /** SMTP email (core/mailer) — MAIL_HOST kosong/tidak ada = layanan email
   *  mati (kirim email tercatat NONAKTIF di core_mail_log, pemanggil tetap
   *  sukses). PORT 465 implisit secure/implicit TLS; 587 = STARTTLS via
   *  MAIL_ENCRYPTION=tls. */
  MAIL_HOST: z.union([z.string().min(1), z.literal("")]).optional(),
  MAIL_PORT: z.coerce.number().int().positive().default(587),
  MAIL_USERNAME: z.union([z.string().min(1), z.literal("")]).optional(),
  MAIL_PASSWORD: z.union([z.string().min(1), z.literal("")]).optional(),
  MAIL_ENCRYPTION: z.enum(["tls", "ssl", "none"]).default("tls"),
  MAIL_FROM_ADDRESS: z.union([z.string().min(1), z.literal("")]).optional(),
  MAIL_FROM_NAME: z.union([z.string().min(1), z.literal("")]).optional(),
  /** URL publik front shop (apps/portal/ecommerce) — dasar tautan aktivasi
   *  di email registrasi member (<ECOM_PORTAL_URL>/aktivasi?token=…). */
  ECOM_PORTAL_URL: z.string().url().default("http://localhost:3200"),
  /** Interval sweep token auth ([SESSION] core_auth_tokens — ddl/81), ms;
   *  0 = job sweep mati. */
  AUTH_TOKEN_SWEEP_INTERVAL_MS: z.coerce
    .number()
    .int()
    .nonnegative()
    .default(21_600_000),
  /** Interval job kirim status WA (poll wa_status DIANTRIKAN → vendor
   *  status@broadcast), ms; 0 = job mati. */
  WA_STATUS_KIRIM_INTERVAL_MS: z.coerce
    .number()
    .int()
    .nonnegative()
    .default(10_000),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Parse `process.env` dengan zod. Melempar error berisi seluruh variabel
 * yang bermasalah (gagal cepat) bila tidak valid.
 */
export function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Environment variable tidak valid:\n${detail}`);
  }
  return parsed.data;
}
