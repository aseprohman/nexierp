/**
 * Tipe konfigurasi parameter bisnis per-modul (`core_module_configs`, ddl/35)
 * — murni tipe TS, tanpa Nest/Drizzle (bentuk row internal tetap diturunkan
 * dari schema Drizzle di repositories/module-config.repository.ts).
 */

/** Tipe value_type kolom `core_module_configs.value_type`. */
export type ModuleConfigValueType = "string" | "number" | "boolean" | "json";

/**
 * Nilai yang dapat disimpan — scalar dipetakan ke value_type sesuai typeof;
 * object/array/null diserialisasi JSON (value_type 'json').
 */
export type ModuleConfigValue = string | number | boolean | object | null;

/** Opsi `setValue`. */
export interface SetValueOptions {
  /** User pengubah — dicatat ke `updated_by` (NULL = sistem/seed). */
  actorId?: number | null;
  /**
   * Versi yang dibaca pemanggil (optimistic locking) — bila diberikan dan
   * baris kini punya version lain → 409 `VAL-409`. Abaikan utk last-write-wins.
   */
  expectedVersion?: number;
}
