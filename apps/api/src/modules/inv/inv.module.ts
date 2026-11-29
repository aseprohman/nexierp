/**
 * Modul domain INVENTORY (Nest) — kernel yang dipakai:
 *  - DrizzleModule & RbacModule GLOBAL (DB/UnitOfWork + PermissionsGuard);
 *  - AuthModule (JwtAuthGuard), AuditModule, OutboxModule, NumberingModule,
 *    ModuleConfigModule — kernel lintas modul (import eksplisit).
 *
 * Permission penegakan ROUTE-CENTRIC (PermissionsGuard via core_routes) —
 * TANPA @RequirePermission; derivasi kode oleh `podman/scanroutes.sh` rev.6:
 * `inventory.<fitur>.<action>` dengan fitur = sub-folder di dalam folder kind
 * (folder `controllers` di-strip). Scaffold kind-folder mempertahankan
 * sub-folder fitur di `controllers/<fitur>/` sehingga kode `inventory.*`
 * tetap IDENTIK pra-vs-pasca migrasi (120/120) — setelah migrasi wajib
 * re-run scanroutes (idempoten) + restart API (registry in-memory).
 *
 * Scaffold kind-folder: controller tipis di `controllers/<fitur>/`, service
 * orkestrasi murni di `services/<fitur>/` (tanpa query), SEMUA query Drizzle
 * di `repositories/<fitur>/` (method `exec: Db | Tx`), aturan murni di
 * `domain/` (valuasi AVCO/FIFO, rules, errors), tipe lokal di `types/`,
 * util wire lintas-fitur di `shared/` (inv.views, spec valuasi ikut domain).
 */
import { Module } from "@nestjs/common";

import { AuditModule } from "@/core/audit";
import { AuthModule } from "@/core/auth";
import { ModuleConfigModule } from "@/core/config";
import { NumberingModule } from "@/core/numbering";
import { OutboxModule } from "@/core/outbox";

// ---- controllers/<fitur> ----
import { KategoriController } from "@/modules/inv/controllers/master/kategori.controller";
import { UnitController } from "@/modules/inv/controllers/master/unit.controller";
import { UnitKonversiController } from "@/modules/inv/controllers/master/unit-konversi.controller";
import { ProdukController } from "@/modules/inv/controllers/master/produk.controller";
import { ProdukIndukController } from "@/modules/inv/controllers/master/produk-induk.controller";
import { AtributController, NilaiAtributController } from "@/modules/inv/controllers/master/atribut.controller";
import { GudangController } from "@/modules/inv/controllers/master/gudang.controller";
import { LokasiController } from "@/modules/inv/controllers/master/lokasi.controller";
import { LotController } from "@/modules/inv/controllers/master/lot.controller";
import { JenisOperasiController } from "@/modules/inv/controllers/master/jenis-operasi.controller";
import { KemasanController } from "@/modules/inv/controllers/master/kemasan.controller";
import { GerakanController } from "@/modules/inv/controllers/operasi/gerakan.controller";
import { PenyesuaianController } from "@/modules/inv/controllers/operasi/penyesuaian.controller";
import { PickingController } from "@/modules/inv/controllers/operasi/picking.controller";
import { JadwalHitungController } from "@/modules/inv/controllers/operasi/jadwal-hitung.controller";
import { MutasiController } from "@/modules/inv/controllers/operasi/mutasi.controller";
import { SaldoController } from "@/modules/inv/controllers/stok/saldo.controller";
import { LaporanController } from "@/modules/inv/controllers/laporan/laporan.controller";
import { DashboardController } from "@/modules/inv/controllers/dashboard/dashboard.controller";
import { PengaturanController } from "@/modules/inv/controllers/pengaturan/pengaturan.controller";

// ---- repositories/<fitur> — SATU-SATUNYA pengguna schema Drizzle ----
import { KategoriRepository } from "@/modules/inv/repositories/master/kategori.repository";
import { UnitRepository } from "@/modules/inv/repositories/master/unit.repository";
import { UnitKonversiRepository } from "@/modules/inv/repositories/master/unit-konversi.repository";
import { ProdukRepository } from "@/modules/inv/repositories/master/produk.repository";
import { ProdukIndukRepository } from "@/modules/inv/repositories/master/produk-induk.repository";
import { AtributRepository } from "@/modules/inv/repositories/master/atribut.repository";
import { GudangRepository } from "@/modules/inv/repositories/master/gudang.repository";
import { LokasiRepository } from "@/modules/inv/repositories/master/lokasi.repository";
import { LotRepository } from "@/modules/inv/repositories/master/lot.repository";
import { JenisOperasiRepository } from "@/modules/inv/repositories/master/jenis-operasi.repository";
import { KemasanRepository } from "@/modules/inv/repositories/master/kemasan.repository";
import { GerakanRepository } from "@/modules/inv/repositories/operasi/gerakan.repository";
import { PenyesuaianRepository } from "@/modules/inv/repositories/operasi/penyesuaian.repository";
import { PickingRepository } from "@/modules/inv/repositories/operasi/picking.repository";
import { JadwalHitungRepository } from "@/modules/inv/repositories/operasi/jadwal-hitung.repository";
import { MutasiRepository } from "@/modules/inv/repositories/operasi/mutasi.repository";
import { SaldoRepository } from "@/modules/inv/repositories/stok/saldo.repository";
import { LaporanRepository } from "@/modules/inv/repositories/laporan/laporan.repository";
import { DashboardRepository } from "@/modules/inv/repositories/dashboard/dashboard.repository";
import { PengaturanRepository } from "@/modules/inv/repositories/pengaturan/pengaturan.repository";

// ---- services/<fitur> — orkestrasi ----
import { KategoriService } from "@/modules/inv/services/master/kategori.service";
import { UnitService } from "@/modules/inv/services/master/unit.service";
import { UnitKonversiService } from "@/modules/inv/services/master/unit-konversi.service";
import { ProdukService } from "@/modules/inv/services/master/produk.service";
import { ProdukIndukService } from "@/modules/inv/services/master/produk-induk.service";
import { AtributService } from "@/modules/inv/services/master/atribut.service";
import { GudangService } from "@/modules/inv/services/master/gudang.service";
import { LokasiService } from "@/modules/inv/services/master/lokasi.service";
import { LotService } from "@/modules/inv/services/master/lot.service";
import { JenisOperasiService } from "@/modules/inv/services/master/jenis-operasi.service";
import { KemasanService } from "@/modules/inv/services/master/kemasan.service";
import { GerakanService } from "@/modules/inv/services/operasi/gerakan.service";
import { PenyesuaianService } from "@/modules/inv/services/operasi/penyesuaian.service";
import { PickingService } from "@/modules/inv/services/operasi/picking.service";
import { JadwalHitungService } from "@/modules/inv/services/operasi/jadwal-hitung.service";
import { MutasiService } from "@/modules/inv/services/operasi/mutasi.service";
import { SaldoService } from "@/modules/inv/services/stok/saldo.service";
import { INV_ATP_SERVICE } from "@/modules/inv/shared/inv-tokens";
import { LaporanService } from "@/modules/inv/services/laporan/laporan.service";
import { DashboardService } from "@/modules/inv/services/dashboard/dashboard.service";
import { PengaturanService } from "@/modules/inv/services/pengaturan/pengaturan.service";

@Module({
  imports: [
    AuthModule,
    AuditModule,
    OutboxModule,
    NumberingModule,
    ModuleConfigModule,
  ],
  controllers: [
    // master
    KategoriController,
    UnitController,
    UnitKonversiController,
    ProdukController,
    ProdukIndukController,
    AtributController,
    NilaiAtributController,
    GudangController,
    LokasiController,
    LotController,
    JenisOperasiController,
    KemasanController,
    // operasi
    GerakanController,
    PenyesuaianController,
    PickingController,
    JadwalHitungController,
    MutasiController,
    // stok
    SaldoController,
    // laporan
    LaporanController,
    // dashboard
    DashboardController,
    // pengaturan
    PengaturanController,
  ],
  providers: [
    // Repository — SATU-SATUNYA pengguna schema Drizzle per fitur.
    KategoriRepository,
    UnitRepository,
    UnitKonversiRepository,
    ProdukRepository,
    ProdukIndukRepository,
    AtributRepository,
    GudangRepository,
    LokasiRepository,
    LotRepository,
    JenisOperasiRepository,
    KemasanRepository,
    GerakanRepository,
    PenyesuaianRepository,
    PickingRepository,
    JadwalHitungRepository,
    MutasiRepository,
    SaldoRepository,
    LaporanRepository,
    DashboardRepository,
    PengaturanRepository,
    // Service — orkestrasi proses bisnis.
    KategoriService,
    UnitService,
    UnitKonversiService,
    ProdukService,
    ProdukIndukService,
    AtributService,
    GudangService,
    LokasiService,
    LotService,
    JenisOperasiService,
    KemasanService,
    GerakanService,
    PenyesuaianService,
    PickingService,
    JadwalHitungService,
    MutasiService,
    SaldoService,
    LaporanService,
    DashboardService,
    PengaturanService,
    // Alias facade ATP lintas-modul (M22) — konsumen ECOM in-process.
    { provide: INV_ATP_SERVICE, useExisting: SaldoService },
  ],
  exports: [INV_ATP_SERVICE],
})
export class InvModule {}
