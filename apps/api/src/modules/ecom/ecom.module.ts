/**
 * Modul domain ECOM (E-COMMERCE — Portal Toko Online) — ROOT tunggal pola
 * kind-folder (controllers/services/repositories/domain/types/shared).
 * Mirror tabel `ecom_*` (ddl/36+50+65+67 — `core/database/schema/ecom.ts`,
 * SATU-SATUNYA pengguna di repositories/).
 *
 * KLASTER SHOWCASE (portofolio):
 *  a. Alur belanja  — keranjang + checkout + ongkir (tarif fallback
 *     CFG-ECOM-15 FLAT/GRATIS via ModuleConfigService).
 *  b. Mesin status pesanan — portal pesanan + transisi (peta §4.2) +
 *     domain/transisi-rules.
 *  SUPPORTING — storefront publik & media, member/wishlist (portal),
 *  repository master (baca master ecom_* untuk kebutuhan belanja).
 *
 * Kernel: DrizzleModule & RbacModule GLOBAL (DB/UnitOfWork +
 * PermissionsGuard); AuthModule (JwtAuthGuard), AuditModule, OutboxModule
 * (keluar `acc.pembayaran.manual` — dokumentasi integrasi asinkron),
 * NumberingModule (WO- via core_sequences module "ecom"),
 * ModuleConfigModule (CFG-ECOM-01..15).
 *
 * Facade lintas modul (in-process, Symbol token pemilik):
 *  - `INV_ATP_SERVICE` (inv) — ketersediaan M22 read-through cache;
 *  - `CORE_WILAYAH_SERVICE` (core) — kaskade wilayah portal.
 *  Facade PGW (M50), SLS (M14), SHP (M55/M58) dihapus bersama modul
 *  bisnisnya — pembayaran transfer manual & tarif fallback CFG-ECOM-15.
 *
 * Endpoint PUBLIK (tanpa guards — pola webhook): /ecom/portal/* storefront.
 * Portal member/tamu: /ecom/me|keranjang|pesanan|ongkir|checkout|wishlist —
 * JwtAuthGuard penuh utk member-only; PortalAuthGuard (JWT opsional) utk
 * jalur tamu x-device-key (CFG-ECOM-01). Admin: /ecom/admin/member —
 * JwtAuthGuard + PermissionsGuard ROUTE-CENTRIC (TANPA @RequirePermission).
 *
 * Permission code: `ecom.controllers.<ControllerName>.<handler>` — wajib
 * re-sync `podman/scanroutes.sh` pasca deploy (admin di-grant ulang otomatis).
 */
import { Module } from "@nestjs/common";

import { AuditModule } from "@/core/audit/audit.module";
import { AuthModule } from "@/core/auth";
import { ModuleConfigModule } from "@/core/config/module-config.module";
import { NumberingModule } from "@/core/numbering/numbering.module";
import { OutboxModule } from "@/core/outbox/outbox.module";
// Facade lintas modul — modul pemilik mengekspor token aliasnya.
import { InvModule } from "@/modules/inv/inv.module";
import { CoreModule } from "@/modules/core/core.module";

// repositories (SATU-SATUNYA pengguna schema Drizzle)
import { MasterRepository } from "@/modules/ecom/repositories/master.repository";
import { StorefrontRepository } from "@/modules/ecom/repositories/storefront.repository";
import { KeranjangRepository } from "@/modules/ecom/repositories/keranjang.repository";
import { PesananRepository } from "@/modules/ecom/repositories/pesanan.repository";
import { MemberRepository } from "@/modules/ecom/repositories/member.repository";
import { ReviewRepository } from "@/modules/ecom/repositories/review.repository";
import { RefundRepository } from "@/modules/ecom/repositories/refund.repository";

// controllers — portal publik & member/tamu
import { StorefrontController } from "@/modules/ecom/controllers/storefront.controller";
import { StorefrontMediaController } from "@/modules/ecom/controllers/storefront-media.controller";
import { KeranjangController } from "@/modules/ecom/controllers/keranjang.controller";
import { CheckoutController } from "@/modules/ecom/controllers/checkout.controller";
import { PortalPesananController } from "@/modules/ecom/controllers/portal-pesanan.controller";
import { MemberController, WishlistPortalController } from "@/modules/ecom/controllers/member.controller";
// controllers — admin
import { MemberAdminController } from "@/modules/ecom/controllers/member/member-admin.controller";

// services
import { StorefrontService } from "@/modules/ecom/services/storefront.service";
import { StorefrontMediaService } from "@/modules/ecom/services/storefront-media.service";
import { KeranjangService } from "@/modules/ecom/services/keranjang.service";
import { OngkirService } from "@/modules/ecom/services/ongkir.service";
import { CheckoutService } from "@/modules/ecom/services/checkout.service";
import { PesananService } from "@/modules/ecom/services/pesanan.service";
import { TransisiService } from "@/modules/ecom/services/transisi.service";
import { MemberService } from "@/modules/ecom/services/member.service";

@Module({
  imports: [
    AuditModule,
    AuthModule,
    ModuleConfigModule,
    NumberingModule,
    OutboxModule,
    // facade token pemilik modul lain (M22 ATP + wilayah CORE)
    InvModule,
    CoreModule,
  ],
  controllers: [
    // portal publik & member/tamu
    StorefrontController,
    StorefrontMediaController,
    KeranjangController,
    CheckoutController,
    PortalPesananController,
    MemberController,
    WishlistPortalController,
    // admin
    MemberAdminController,
  ],
  providers: [
    // repositories — SATU-SATUNYA pengguna schema Drizzle
    MasterRepository,
    StorefrontRepository,
    KeranjangRepository,
    PesananRepository,
    MemberRepository,
    ReviewRepository, // persistence pesanan (riwayat ulasan pesanan — dibaca pesanan.service)
    RefundRepository, // persistence refund pesanan — dibaca pesanan.service
    // services — orkestrasi (UoW + audit + outbox + numbering)
    StorefrontService,
    StorefrontMediaService,
    KeranjangService,
    OngkirService,
    CheckoutService,
    PesananService,
    TransisiService,
    MemberService,
  ],
})
export class EcomModule {}
