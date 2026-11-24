import { defineConfig } from "drizzle-kit";

/**
 * Konfigurasi drizzle-kit untuk baseline & migrasi lanjutan.
 * Jalankan dengan env terisi, mis.:
 *   DATABASE_URL=... pnpm --filter api drizzle-kit generate
 *
 * DATABASE_URL diambil dari environment (salin dari podman/backend/.env:
 * POSTGRES_USER/POSTGRES_PASSWORD/PG_PORT/POSTGRES_DB — password sengaja
 * TIDAK di-hardcode di file ini).
 */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/core/database/schema/index.ts",
  out: "./drizzle",
  dbCredentials: {
    // Fallback dev lokal tanpa password — isi DATABASE_URL untuk kredensial asli.
    url: process.env.DATABASE_URL ?? "postgresql://nexierp:@localhost:15432/nexierp",
  },
});
