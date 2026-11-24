/**
 * DrizzleModule — provider database global (pool pg + instance drizzle).
 *
 * - `PG_POOL` : `pg.Pool` koneksi ke PostgreSQL (DATABASE_URL wajib ada —
 *   sudah divalidasi `loadEnv()` di bootstrap, gagal cepat).
 * - `DB`      : drizzle instance dengan registry schema modul yang sudah
 *   dimigrasi (core + inventory).
 * - `UnitOfWork` : pembungkus `db.transaction` (lihat unit-of-work.ts).
 *
 * Global agar semua modul domain bisa inject `DB`/`UnitOfWork` tanpa
 * mengimpor DrizzleModule satu per satu.
 */
import {
  Global,
  Inject,
  Injectable,
  Module,
  type OnModuleDestroy,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { DB, PG_POOL } from "./database-tokens";
import { coreSchema } from "./schema";
import { UnitOfWork } from "./unit-of-work";

/** Menutup pool saat module di-destroy (shutdown graceful). */
@Injectable()
export class PgPoolLifecycle implements OnModuleDestroy {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [ConfigService],
      useFactory: (config: ConfigService): Pool =>
        new Pool({
          connectionString: config.getOrThrow<string>("DATABASE_URL"),
        }),
    },
    {
      provide: DB,
      inject: [PG_POOL],
      useFactory: (pool: Pool) =>
        drizzle(pool, { schema: coreSchema }),
    },
    UnitOfWork,
    PgPoolLifecycle,
  ],
  exports: [PG_POOL, DB, UnitOfWork],
})
export class DrizzleModule {}
