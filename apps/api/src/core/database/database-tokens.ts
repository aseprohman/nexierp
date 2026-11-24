/**
 * Token injection lapisan database Drizzle.
 * Dipisah dari provider agar UnitOfWork dan modul lain bisa `@Inject(DB)`
 * tanpa import melingkar ke database.module.ts.
 */
export const PG_POOL = Symbol("PG_POOL");
export const DB = Symbol("DB");
