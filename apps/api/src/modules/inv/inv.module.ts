/**
 * Modul domain INVENTORY (Nest) — kernel yang dipakai:
 *  - DrizzleModule & RbacModule GLOBAL (DB/UnitOfWork + PermissionsGuard);
 *  - AuthModule (JwtAuthGuard), AuditModule, OutboxModule, NumberingModule,
 *    ModuleConfigModule — kernel lintas modul (import eksplisit).
 *
 * KLASTER SHOWCASE (portofolio): operasi/gerakan (kartu stok) + stok/saldo
 * (saldo & ATP) — fitur master/laporan/dashboard/penyesuaian/mutasi/picking/
 * landed/jadwal-hitung/pengaturan dipangkas dari portofolio.
 *
 * Permission penegakan ROUTE-CENTRIC (PermissionsGuard via core_routes) —
 * TANPA @RequirePermission; derivasi kode oleh `podman/scanroutes.sh` rev.6:
 * `inventory.<fitur>.<action>` dengan fitur = sub-folder di dalam folder kind
 * (folder `controllers` di-strip).
 *
 * Scaffold kind-folder: controller tipis di `controllers/<fitur>/`, service
 * orkestrasi murni di `services/<fitur>/` (tanpa query), SEMUA query Drizzle
 * di `repositories/<fitur>/` (method `exec: Db | Tx`), aturan murni di
 * `domain/` (valuasi AVCO/FIFO, rules, errors), util wire lintas-fitur di
 * `shared/` (inv.views, inv-tokens).
 */
import { Module } from "@nestjs/common";

import { AuditModule } from "@/core/audit";
import { AuthModule } from "@/core/auth";
import { ModuleConfigModule } from "@/core/config";
import { NumberingModule } from "@/core/numbering";
import { OutboxModule } from "@/core/outbox";

// ---- controllers/<fitur> ----
import { GerakanController } from "@/modules/inv/controllers/operasi/gerakan.controller";
import { SaldoController } from "@/modules/inv/controllers/stok/saldo.controller";

// ---- repositories/<fitur> — SATU-SATUNYA pengguna schema Drizzle ----
import { GerakanRepository } from "@/modules/inv/repositories/operasi/gerakan.repository";
import { SaldoRepository } from "@/modules/inv/repositories/stok/saldo.repository";

// ---- services/<fitur> — orkestrasi ----
import { GerakanService } from "@/modules/inv/services/operasi/gerakan.service";
import { SaldoService } from "@/modules/inv/services/stok/saldo.service";
import { INV_ATP_SERVICE } from "@/modules/inv/shared/inv-tokens";

@Module({
  imports: [
    AuthModule,
    AuditModule,
    OutboxModule,
    NumberingModule,
    ModuleConfigModule,
  ],
  controllers: [
    // operasi
    GerakanController,
    // stok
    SaldoController,
  ],
  providers: [
    // Repository — SATU-SATUNYA pengguna schema Drizzle per fitur.
    GerakanRepository,
    SaldoRepository,
    // Service — orkestrasi proses bisnis (recompute saldo = fungsi bersama
    // repositories/stok/recompute-saldo.repository — diimpor langsung seed
    // kernel & SaldoService; bukan provider DI).
    GerakanService,
    SaldoService,
    // Alias facade ATP lintas-modul (M22) — konsumen ECOM in-process.
    { provide: INV_ATP_SERVICE, useExisting: SaldoService },
  ],
  exports: [INV_ATP_SERVICE],
})
export class InvModule {}
