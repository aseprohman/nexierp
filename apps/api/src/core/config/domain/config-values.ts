/**
 * Aturan serialisasi/parse nilai `core_module_configs` — FUNGSI MURNI
 * (tanpa Nest, tanpa Drizzle; unit-testable).
 *
 * Kontrak tafsir nilai (header ModuleConfigService):
 * nilai terserialisasi TEXT di `param_value`; tafsir via `value_type`
 * ('string' apa adanya, 'number' cast, 'boolean' 'true'/'false', 'json'
 * JSON.parse) — serialisasi dibalikkan di sini.
 */
import type {
  ModuleConfigValue,
  ModuleConfigValueType,
} from "@/core/config/types/module-config-types";

/** Serialisasi nilai → pasangan (value_type, param_value). Murni (unit-testable). */
export function serializeConfigValue(value: ModuleConfigValue): {
  valueType: ModuleConfigValueType;
  raw: string;
} {
  if (typeof value === "string") return { valueType: "string", raw: value };
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error(`[module-config] nilai number tidak valid: ${String(value)}`);
    }
    return { valueType: "number", raw: String(value) };
  }
  if (typeof value === "boolean") return { valueType: "boolean", raw: value ? "true" : "false" };
  if (value === null) return { valueType: "json", raw: "null" };
  return { valueType: "json", raw: JSON.stringify(value) };
}

/** Parse `param_value` sesuai value_type. Murni (unit-testable). */
export function parseConfigValue(valueType: string, raw: string): ModuleConfigValue {
  switch (valueType) {
    case "string":
      return raw;
    case "number": {
      const n = Number(raw);
      if (Number.isNaN(n)) {
        throw new Error(
          `[module-config] param_value '${raw}' bukan number valid (value_type=number).`,
        );
      }
      return n;
    }
    case "boolean": {
      if (raw === "true") return true;
      if (raw === "false") return false;
      throw new Error(
        `[module-config] param_value '${raw}' bukan boolean valid ('true'/'false' diharapkan).`,
      );
    }
    case "json":
      try {
        return JSON.parse(raw) as ModuleConfigValue;
      } catch {
        throw new Error(`[module-config] param_value bukan JSON valid (value_type=json): ${raw}`);
      }
    default:
      throw new Error(`[module-config] value_type '${valueType}' tidak dikenal.`);
  }
}
