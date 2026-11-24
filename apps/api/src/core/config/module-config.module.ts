/**
 * Modul konfigurasi parameter bisnis per-modul — kernel lintas modul.
 *
 * Global agar semua AppModule domain bisa inject `ModuleConfigService`
 * (parameter bisnis `core_module_configs`, ddl/35) tanpa import manual —
 * pola persis `NumberingModule`.
 */
import { Global, Module } from "@nestjs/common";

import { DrizzleModule } from "@/core/database";
import { ModuleConfigRepository } from "@/core/config/repositories/module-config.repository";
import { ModuleConfigService } from "@/core/config/services/module-config.service";

@Global()
@Module({
  imports: [DrizzleModule],
  providers: [ModuleConfigRepository, ModuleConfigService],
  exports: [ModuleConfigService],
})
export class ModuleConfigModule {}
