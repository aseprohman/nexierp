import { Module } from "@nestjs/common";
import { HealthController } from "./health/health.controller";
import { ValidatedConfigModule } from "./core/config";
import {
  ApiThrottlerModule,
  CommonModule,
  LoggerModule,
} from "./core/common";
import { DrizzleModule } from "./core/database";
import {
  AuditModule,
  AuthModule,
  ModuleConfigModule,
  NumberingModule,
  OutboxModule,
  RbacModule,
} from "./core";
import { StorageModule } from "./core/storage/storage.module";
import { MailerModule } from "./core/mailer/mailer.module";
import { RealtimeModule } from "./core/realtime";
import { CoreModule } from "./modules/core/core.module";
import { InvModule } from "./modules/inv/inv.module";
import { AiModule } from "./modules/ai/ai.module";
import { EcomModule } from "./modules/ecom/ecom.module";

/**
 * Modular monolith NexiERP (ARSITEKTUR-BACKEND-NESTJS.md §4):
 * kernel global (config, logger, filter problem+json, database, audit,
 * outbox, rbac, auth, numbering) + modul domain (core —
 * system & authorization).
 */
@Module({
  imports: [
    // kernel
    ValidatedConfigModule,
    LoggerModule(),
    CommonModule, // APP_FILTER → RFC 7807 problem+json global
    DrizzleModule,
    AuditModule,
    OutboxModule,
    StorageModule, // object storage S3/MinIO — registry core_files (ddl/01c)
    MailerModule, // pengiriman email SMTP — jejak core_mail_log (ddl/81)
    RbacModule,
    AuthModule,
    RealtimeModule, // Socket.IO — rbac.changed → refreshPermissions klien
    NumberingModule, // penomoran anti-race core_sequences (§7.2)
    ModuleConfigModule, // konfigurasi parameter bisnis per modul core_module_configs (ddl/35)
    // rate-limit per-IP (ThrottlerModule @Global, TANPA APP_GUARD) — dipakai
    // controller yang opt-in via @UseGuards(ThrottlerGuard). Storage in-memory —
    // Redis utk >1 instance.
    ApiThrottlerModule,
    // modul domain
    // core (system & authorization) — SATU modul konsolidasi: iam, rbac,
    // wilayah (lookup read-only)
    CoreModule,
    // modul INVENTORY — mirror ddl/02+03, seed potret, endpoint operasi/
    // stok (route-centric permission)
    InvModule,
    // modul E-COMMERCE — klaster showcase: alur belanja (keranjang/checkout/
    // ongkir) + mesin status pesanan (portal pesanan + transisi), storefront
    // publik & member; integrasi asinkron via outbox + ModuleConfig
    // (tarif FLAT/GRATIS, channel bayar TRANSFER manual) — permission
    // route-centric `ecom.*`
    EcomModule,
    // modul AI (AI LLM PROVIDER) — provider LLM multi-vendor, model +
    // budget bulanan, harga resmi historis, ledger biaya pemakaian,
    // panggilan LLM via adapter ANTHROPIC / OPENAI-COMPATIBLE (registry
    // statis) — permission route-centric `ai.*`
    AiModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
