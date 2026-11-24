// Muat .env SEBELUM loadEnv() memvalidasi process.env — dev di HOST tidak
// punya env injector seperti runtime container (deploy: env asli menang).
import "dotenv/config";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { FastifyAdapter } from "@nestjs/platform-fastify";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import helmet from "@fastify/helmet";
import { Logger } from "nestjs-pino";
import { AppModule } from "./app.module";
import { loadEnv } from "@/core/config/env";
import { RealtimeIoAdapter } from "./core/realtime";

async function bootstrap(): Promise<void> {
  // Gagal cepat bila environment tidak lengkap/invalid.
  loadEnv();

  // rawBody: true (NestApplicationOptions) — dibutuhkan webhook marketplace
  // (verify signature atas bytes PERSIS dari platform, bukan re-stringify).
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    // bodyLimit 16 MB — unggah lampiran base64 (cap file 8 MB → ±10,7 MB body).
    new FastifyAdapter({ bodyLimit: 16 * 1024 * 1024 }),
    {
      bufferLogs: true,
      rawBody: true,
    },
  );

  // Pino logger (nestjs-pino).
  app.useLogger(app.get(Logger));

  // Realtime Socket.IO — adapter custom agar CORS WS terbaca RUNTIME
  // (loadEnv baru selesai; allowlist WEB_ORIGIN sama dengan enableCors REST).
  app.useWebSocketAdapter(new RealtimeIoAdapter(app));

  // Security headers + CORS (credentials: cookie sesi httpOnly nexgea_*).
  await app.register(helmet);
  // Origin dinormalisasi: buang trailing slash (WEB_ORIGIN produksi bisa
  // ditulis dengan "/" — origin browser tidak pernah memakai trailing slash).
  const webOrigins = (process.env.WEB_ORIGIN
    ?? "http://localhost:3000,http://localhost:3100,http://localhost:3200")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  app.enableCors({
    origin: webOrigins,
    credentials: true,
    // Default Fastify hanya GET,HEAD,POST — PATCH/PUT (optimistic locking
    // If-Match di seluruh modul transaksional) akan gagal preflight dari web.
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    // ETag TIDAK termasuk CORS-safelisted response headers — tanpa ini,
    // client JS lintas-origin tak bisa membaca ETag untuk If-Match.
    exposedHeaders: ["ETag"],
    // Cache preflight 10 menit — kurangi OPTIONS request di produksi.
    maxAge: 600,
  });
  // Log origin CORS aktif — mempermudah diagnosa blocked CORS di produksi.
  app.get(Logger).log(`CORS origins aktif: ${webOrigins.join(", ")}`, "Bootstrap");

  // Semua route: /api/... — TANPA URI versioning (konsep v2: core_routes
  // adalah inventory endpoint; uri_pattern tanpa prefix /api).
  app.setGlobalPrefix("api");

  // Swagger UI di /api/docs (JSON di /api/docs-json).
  // CATATAN: @fastify/static WAJIB terpasang — SwaggerModule.setup di
  // Fastify mati diam tanpa paket itu (proses tidak pernah listen).
  const config = new DocumentBuilder()
    .setTitle("NexiERP API")
    .setDescription("Backend NestJS NexiERP")
    .setVersion("0.1")
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup("api/docs", app, document);

  await app.listen(process.env.PORT ?? 3001, "0.0.0.0");
}

void bootstrap();
