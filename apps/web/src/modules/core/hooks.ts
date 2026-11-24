/**
 * Hooks modul CORE — barrel akar modul.
 *
 * - Hook data & HOOK AKSI per fitur hidup di `hooks/<fitur>-hooks.ts`.
 * - File ini re-ekspor seluruh hook fitur (barrel) — diisi saat kind
 *   fitur lahir (migrasi scaffold frontend-scaffold-implementator).
 */

/* Barrel fitur */
export * from "@/modules/core/hooks/data-scope-hooks";
export * from "@/modules/core/hooks/data-scope-aksi-hooks";
export * from "@/modules/core/hooks/katalog-hooks";
export * from "@/modules/core/hooks/menus-hooks";
export * from "@/modules/core/hooks/module-manager-hooks";
export * from "@/modules/core/hooks/overview-hooks";
export * from "@/modules/core/hooks/registry-hooks";
export * from "@/modules/core/hooks/roles-hooks";
export * from "@/modules/core/hooks/user-overrides-hooks";
export * from "@/modules/core/hooks/users-hooks";
export * from "@/modules/core/hooks/wilayah-hooks";
