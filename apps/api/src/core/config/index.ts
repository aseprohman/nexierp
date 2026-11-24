/**
 * Barrel kernel `core/config` — env tervalidasi + konfigurasi parameter
 * bisnis per-modul (`core_module_configs`). Simbol publik TIDAK berubah.
 */
export { EnvService } from "@/core/config/services/env.service";
export { ValidatedConfigModule } from "@/core/config/validated-config.module";
export { ModuleConfigModule } from "@/core/config/module-config.module";
export { ModuleConfigService } from "@/core/config/services/module-config.service";
export {
  parseConfigValue,
  serializeConfigValue,
} from "@/core/config/domain/config-values";
export type {
  ModuleConfigValue,
  ModuleConfigValueType,
  SetValueOptions,
} from "@/core/config/types/module-config-types";
export { loadEnv, type Env } from "@/core/config/env";
