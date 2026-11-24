/**
 * Barrel lapisan database core — satu pintu import untuk modul domain:
 * `import { DrizzleModule, UnitOfWork, type Tx, coreUsers } from "@/core/database";`
 */
export { DrizzleModule, PgPoolLifecycle } from "./database.module";
export { DB, PG_POOL } from "./database-tokens";
export * from "./unit-of-work";
export * from "./schema";
