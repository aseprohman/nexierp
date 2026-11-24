/**
 * Modul AI — AI LLM PROVIDER (infrastruktur LLM multi-vendor platform).
 *
 * Kernel yang dipakai (pola modul domain lain): DrizzleModule & RbacModule
 * GLOBAL (DB/UnitOfWork + PermissionsGuard); AuditModule (STD-01),
 * AuthModule (JwtAuthGuard), ModuleConfigModule (CFG-AI-01/02 di
 * `core_module_configs`).
 *
 * Permission penegakan ROUTE-CENTRIC (PermissionsGuard via core_routes) —
 * TANPA @RequirePermission; kode permission mengikuti URI segmen-2 + nama
 * method handler (`ai.provider.<handler>`, `ai.model.<handler>`, dst.).
 * URI prefix WAJIB `/ai/...`.
 *
 * Fitur (ddl/87 — 6 tabel ai_*): provider (konfigurasi vendor + api_key
 * terenkripsi AES-256-GCM — write-only BR01, uji koneksi probe /models),
 * model & harga (budget bulanan DALAM UANG; harga resmi historis per 1M
 * token), pemakaian (JANTUNG — ledger biaya append-only, biaya = harga
 * resmi × CFG-AI-01 default ×3; token TIDAK pernah diekspos API/FE).
 * Fitur persona, persona-uji dan pengetahuan dipangkas dari portofolio —
 * modul AI TIDAK lagi bergantung ke modul bisnis lain (tanpa EcomModule).
 *
 * Vendor adapter (pola pgw/shp): ANTHROPIC (Messages API) + OPENAI-
 * COMPATIBLE default (openai/deepseek/google/zai + lainnya) di belakang
 * satu antarmuka `LlmAdapter` — registry statis `shared/adapter.registry`;
 * service TIDAK import `integration/` langsung (guard batas lapisan).
 * Facade lintas-modul: `LlmService` + alias token AI_LLM_SERVICE (useExisting)
 * — konsumen in-process (WA chatbot kelak) tanpa import klas konkret.
 */
import { Module } from "@nestjs/common";

import { AuditModule } from "@/core/audit/audit.module";
import { AuthModule } from "@/core/auth";
import { ModuleConfigModule } from "@/core/config/module-config.module";

// controllers — permukaan HTTP murni (guard RBAC route-centric)
import { ProviderController } from "@/modules/ai/controllers/provider.controller";
import { ModelController } from "@/modules/ai/controllers/model.controller";
import { PemakaianController } from "@/modules/ai/controllers/pemakaian.controller";

// repositories — SATU-SATUNYA pengguna schema Drizzle
import { ProviderRepository } from "@/modules/ai/repositories/provider.repository";
import { ModelRepository } from "@/modules/ai/repositories/model.repository";
import { PemakaianRepository } from "@/modules/ai/repositories/pemakaian.repository";

// services — orkestrasi (uow.withTransaction + audit)
import { KriptoService } from "@/modules/ai/services/kripto.service";
import { ProviderService } from "@/modules/ai/services/provider.service";
import { ModelService } from "@/modules/ai/services/model.service";
import { PemakaianService } from "@/modules/ai/services/pemakaian.service";
import { LlmService } from "@/modules/ai/services/llm.service";

// facade lintas-modul (token Symbol stabil — konsumen tanpa import klas)
import { AI_LLM_SERVICE } from "@/modules/ai/shared/ai-tokens";

@Module({
  imports: [
    AuditModule,
    AuthModule,
    ModuleConfigModule,
  ],
  controllers: [
    ProviderController,
    ModelController,
    PemakaianController,
  ],
  providers: [
    // repositories
    ProviderRepository,
    ModelRepository,
    PemakaianRepository,
    // services (kripto dulu — write-only api_key provider)
    KriptoService,
    ProviderService,
    ModelService,
    PemakaianService,
    LlmService,
    // Alias facade lintas-modul — konsumen in-process (WA chatbot kelak).
    { provide: AI_LLM_SERVICE, useExisting: LlmService },
  ],
  exports: [LlmService, AI_LLM_SERVICE],
})
export class AiModule {}
