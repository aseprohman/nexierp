import { Global, Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { loadEnv } from "@/core/config/env";
import { EnvService } from "@/core/config/services/env.service";

/**
 * Modul konfigurasi global dengan env tervalidasi zod.
 *
 * - `load: [loadEnv]` — `process.env` diparse sekali oleh `loadEnv()` dari
 *   `src/core/config/env.ts` (sumber tunggal, TIDAK diduplikasi di sini); hasil
 *   parse disimpan sebagai internal config `ConfigService`.
 * - Env invalid → `loadEnv()` melempar → bootstrap gagal cepat.
 * - `ignoreEnvFile` — sumber env hanyalah `process.env` (konsisten dengan
 *   `loadEnv` yang hanya membaca `process.env`; deploy via env asli).
 * - Token `EnvService` di-factory `new EnvService()` — BUKAN `useExisting`
 *   ke `ConfigService`: alias mengembalikan instance ConfigService DASAR
 *   (prototype tanpa getter kustom EnvService) sehingga semua getter
 *   (`minioEndpoint`, `waWebhookToken`, …) bernilai undefined di runtime —
 *   bug yang dulu dimask fallback `process.env` di StorageService. Validasi
 *   tetap fail-fast di bootstrap via `load: [loadEnv]`; getter membaca
 *   `process.env` (nilai sama yang sudah tervalidasi).
 */
@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      cache: true,
      load: [loadEnv],
    }),
  ],
  providers: [{ provide: EnvService, useFactory: () => new EnvService() }],
  exports: [EnvService],
})
export class ValidatedConfigModule {}
