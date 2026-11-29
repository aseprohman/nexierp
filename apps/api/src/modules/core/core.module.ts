/**
 * Modul CORE modul system — SATU wiring untuk seluruh fitur administrasi
 * sistem (konsolidasi 5 module bentuk lama: iam, rbac, security, files,
 * tenants):
 *
 *  - iam           — registry endpoint (`core_routes` + reload RouteRegistry),
 *                    katalog permission + REPLACE junction routes, menus +
 *                    REPLACE junction roles, features/tiers, user-overrides,
 *                    datascope dinamis (ddl/50);
 *  - rbac          — users & roles (multi-role junction), permission role
 *                    (REPLACE), overview, enable/disable modul, health;
 *  - wilayah       — lookup referensi wilayah Indonesia (read-only) + CRUD
 *                    admin referensi (SET system.wilayah_admin);
 *  - security      — sesi & revoke, MFA, password history, IP allowlist,
 *                    audit trail (+ ekspor CSV), environment/logos/smtp-test;
 *  - files         — media library terpusat (`core_files`, fisik di MinIO
 *                    via kernel StorageModule);
 *  - tenants       — manajemen tenant platform (ddl/22): registry
 *                    core_tenants, keanggotaan, set modul/fitur/settings,
 *                    event (ddl/22);
 *  - cluster       — konfigurasi Cluster Modul CORE (ddl/55): CRUD master
 *                    core_cluster + sinkronisasi junction modul/fitur;
 *  - agama         — kosakata agama resmi (ddl/72): CRUD master core_agama
 *                    (konsumen biodata calon siswa PPDB & siswa AKD).
 *
 * Kernel yang dipakai:
 *  - `JwtAuthGuard` + `PermissionsGuard` — guard per controller; TANPA
 *    @RequirePermission (kecuali `system.iam.routes.findmap`): penegakan
 *    permission ROUTE-CENTRIC via registry `core_routes`
 *    (deny-by-default, PermissionsGuard v2);
 *  - `PermissionCompilerService` — set permission efektif user; mutasi
 *    grant/override → invalidateUser/All (posisi verbatim pra-refactor);
 *  - `RouteRegistryService` — mutasi core_routes → invalidate();
 *  - `UnitOfWork` + `AuditService.append` — mutasi + audit satu transaksi.
 *
 * Konvensi scaffold kind-folder: controller di `controllers/<fitur>/`,
 * service di `services/<fitur>/`, repository (SATU-SATUNYA pengguna schema
 * Drizzle) di `repositories/<fitur>/`, tipe lokal di `types/`, util
 * lintas-fitur di `shared/`, aturan murni di `domain/`. Sub-folder fitur
 * DIPERTAHANHAKAN di dalam folder kind — derivasi `permission_code`
 * `podman/scanroutes.sh` rev.6 (fitur = folder setelah folder kind
 * di-strip) menghasilkan kode yang IDENTIK dengan pra-migrasi
 * (`system.iam.*`, `system.rbac.*`, `system.security.*`, `system.wilayah.*`,
 * `system.wilayah_admin.*`, fallback segmen-2 untuk files/tenants). Setelah
 * migrasi ini: wajib re-run `podman/scanroutes.sh` (idempoten, verifikasi
 * 0 drift) + restart API (registry in-memory).
 *
 * Terpasang oleh integrator di app.module (menggantikan SystemRbacModule,
 * SystemSecurityModule, SystemFilesModule, SystemTenantsModule).
 */
import { Module } from "@nestjs/common";

import { AuthModule } from "@/core/auth";
import { StorageModule } from "@/core/storage/storage.module";

/* ---- controllers/<fitur> ---- */
import { IamRoutesController } from "@/modules/core/controllers/iam/routes.controller";
import { IamPermissionsController } from "@/modules/core/controllers/iam/permissions.controller";
import { IamMenusController } from "@/modules/core/controllers/iam/menus.controller";
import { IamFeaturesController } from "@/modules/core/controllers/iam/features.controller";
import { IamUserOverridesController } from "@/modules/core/controllers/iam/user-overrides.controller";
import { IamDatascopeController } from "@/modules/core/controllers/iam/datascope.controller";
import {
  SystemModulesController,
  SystemHealthController,
} from "@/modules/core/controllers/rbac/modules.controller";
import { SystemOverviewController } from "@/modules/core/controllers/rbac/overview.controller";
import { SystemRolesController } from "@/modules/core/controllers/rbac/roles.controller";
import { SystemUsersController } from "@/modules/core/controllers/rbac/users.controller";
import { SecurityController } from "@/modules/core/controllers/security/security.controller";
import { AuditTrailController } from "@/modules/core/controllers/security/audit-trail.controller";
import { EnvironmentController } from "@/modules/core/controllers/security/environment.controller";
import { WilayahController } from "@/modules/core/controllers/wilayah/wilayah.controller";
import { WilayahAdminController } from "@/modules/core/controllers/wilayah_admin/wilayah-admin.controller";
import { FilesController } from "@/modules/core/controllers/files/files.controller";
import { SystemTenantsController } from "@/modules/core/controllers/tenants/tenants.controller";
import { ClusterController } from "@/modules/core/controllers/cluster/cluster.controller";
import { AgamaController } from "@/modules/core/controllers/agama/agama.controller";

/* ---- repositories/<fitur> — SATU-SATUNYA pengguna schema Drizzle ---- */
import { RoutesRepository } from "@/modules/core/repositories/iam/routes.repository";
import { PermissionsRepository } from "@/modules/core/repositories/iam/permissions.repository";
import { MenusRepository } from "@/modules/core/repositories/iam/menus.repository";
import { FeaturesRepository } from "@/modules/core/repositories/iam/features.repository";
import { UserOverridesRepository } from "@/modules/core/repositories/iam/user-overrides.repository";
import { DatascopeRepository } from "@/modules/core/repositories/iam/datascope.repository";
import { OverviewRepository } from "@/modules/core/repositories/rbac/overview.repository";
import { UsersRepository } from "@/modules/core/repositories/rbac/users.repository";
import { RolesRepository } from "@/modules/core/repositories/rbac/roles.repository";
import { ModulesRegistryRepository } from "@/modules/core/repositories/rbac/modules-registry.repository";
import { SessionsRepository } from "@/modules/core/repositories/security/sessions.repository";
import { SecuritySettingsRepository } from "@/modules/core/repositories/security/security-settings.repository";
import { AuditTrailRepository } from "@/modules/core/repositories/security/audit-trail.repository";
import { EnvironmentRepository } from "@/modules/core/repositories/security/environment.repository";
import { WilayahRepository } from "@/modules/core/repositories/wilayah/wilayah.repository";
import { WilayahAdminRepository } from "@/modules/core/repositories/wilayah_admin/wilayah-admin.repository";
import { TenantsRepository } from "@/modules/core/repositories/tenants/tenants.repository";
import { ClusterRepository } from "@/modules/core/repositories/cluster/cluster.repository";
import { AgamaRepository } from "@/modules/core/repositories/agama/agama.repository";

/* ---- services/<fitur> — orkestrasi ---- */
import { IamRoutesService } from "@/modules/core/services/iam/routes.service";
import { IamPermissionsService } from "@/modules/core/services/iam/permissions.service";
import { IamMenusService } from "@/modules/core/services/iam/menus.service";
import { IamFeaturesService } from "@/modules/core/services/iam/features.service";
import { IamUserOverridesService } from "@/modules/core/services/iam/user-overrides.service";
import { IamDatascopeService } from "@/modules/core/services/iam/datascope.service";
import { SystemOverviewService } from "@/modules/core/services/rbac/overview.service";
import { SystemUsersService } from "@/modules/core/services/rbac/users.service";
import { SystemRolesService } from "@/modules/core/services/rbac/roles.service";
import { SystemModulesRegistryService } from "@/modules/core/services/rbac/modules-registry.service";
import { SessionsService } from "@/modules/core/services/security/sessions.service";
import { SecuritySettingsService } from "@/modules/core/services/security/security-settings.service";
import { AuditTrailService } from "@/modules/core/services/security/audit-trail.service";
import { EnvironmentService } from "@/modules/core/services/security/environment.service";
import { WilayahService } from "@/modules/core/services/wilayah/wilayah.service";
import { CORE_WILAYAH_SERVICE } from "@/modules/core/shared/wilayah-tokens";
import { WilayahAdminService } from "@/modules/core/services/wilayah_admin/wilayah-admin.service";
import { FilesService } from "@/modules/core/services/files/files.service";
import { SystemTenantsService } from "@/modules/core/services/tenants/tenants.service";
import { ClusterService } from "@/modules/core/services/cluster/cluster.service";
import { AgamaService } from "@/modules/core/services/agama/agama.service";

@Module({
  // AuthModule menyediakan JwtAuthGuard + JwtModule; StorageModule dipakai
  // fitur files (MediaLibraryService). Kernel RbacModule, DrizzleModule,
  // AuditModule bersifat @Global — tidak perlu diimpor ulang.
  imports: [AuthModule, StorageModule],
  controllers: [
    // iam
    IamRoutesController,
    IamPermissionsController,
    IamMenusController,
    IamFeaturesController,
    IamUserOverridesController,
    IamDatascopeController,
    // rbac + wilayah
    SystemOverviewController,
    SystemUsersController,
    SystemRolesController,
    SystemModulesController,
    SystemHealthController,
    WilayahController,
    WilayahAdminController,
    // security
    SecurityController,
    AuditTrailController,
    EnvironmentController,
    // files + tenants
    FilesController,
    SystemTenantsController,
    // cluster (ddl/55 — konfigurasi Cluster Modul CORE)
    ClusterController,
    // agama (ddl/72 — kosakata agama resmi)
    AgamaController,
  ],
  providers: [
    // Repository — SATU-SATUNYA pengguna schema Drizzle per fitur.
    RoutesRepository,
    PermissionsRepository,
    MenusRepository,
    FeaturesRepository,
    UserOverridesRepository,
    DatascopeRepository,
    OverviewRepository,
    UsersRepository,
    RolesRepository,
    ModulesRegistryRepository,
    SessionsRepository,
    SecuritySettingsRepository,
    AuditTrailRepository,
    EnvironmentRepository,
    WilayahRepository,
    WilayahAdminRepository,
    TenantsRepository,
    ClusterRepository,
    AgamaRepository,
    // Service — orkestrasi proses bisnis.
    IamRoutesService,
    IamPermissionsService,
    IamMenusService,
    IamFeaturesService,
    IamUserOverridesService,
    IamDatascopeService,
    SystemOverviewService,
    SystemUsersService,
    SystemRolesService,
    SystemModulesRegistryService,
    SessionsService,
    SecuritySettingsService,
    AuditTrailService,
    EnvironmentService,
    WilayahService,
    { provide: CORE_WILAYAH_SERVICE, useExisting: WilayahService },
    WilayahAdminService,
    FilesService,
    SystemTenantsService,
    // cluster (ddl/55) — service orkestrasi master core_cluster.
    ClusterService,
    // agama (ddl/72) — service orkestrasi master core_agama.
    AgamaService,
  ],
  // Gabungan export 5 module lama (spec integrasi + konsumsi lintas fitur).
  exports: [
    WilayahService,
    CORE_WILAYAH_SERVICE,
    IamRoutesService,
    IamPermissionsService,
    IamMenusService,
    IamFeaturesService,
    IamUserOverridesService,
    IamDatascopeService,
    SystemOverviewService,
    SystemUsersService,
    SystemRolesService,
    SystemModulesRegistryService,
    SessionsService,
    AuditTrailService,
  ],
})
export class CoreModule {}
