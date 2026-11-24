/**
 * Modul CORE modul system — SATU wiring untuk fitur administrasi sistem
 * (konsolidasi kind-folder):
 *
 *  - iam           — registry endpoint (`core_routes` + reload RouteRegistry),
 *                    katalog permission + REPLACE junction routes, menus +
 *                    REPLACE junction roles, features/tiers, user-overrides,
 *                    datascope dinamis (ddl/50);
 *  - rbac          — users & roles (multi-role junction), permission role
 *                    (REPLACE), overview, enable/disable modul, health;
 *  - wilayah       — lookup referensi wilayah Indonesia (read-only).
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
 * (`system.iam.*`, `system.rbac.*`, `system.wilayah.*`). Setelah
 * migrasi ini: wajib re-run `podman/scanroutes.sh` (idempoten, verifikasi
 * 0 drift) + restart API (registry in-memory).
 *
 * Terpasang oleh integrator di app.module.
 */
import { Module } from "@nestjs/common";

import { AuthModule } from "@/core/auth";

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
import { WilayahController } from "@/modules/core/controllers/wilayah/wilayah.controller";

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
import { WilayahRepository } from "@/modules/core/repositories/wilayah/wilayah.repository";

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
import { WilayahService } from "@/modules/core/services/wilayah/wilayah.service";
import { CORE_WILAYAH_SERVICE } from "@/modules/core/shared/wilayah-tokens";

@Module({
  // AuthModule menyediakan JwtAuthGuard + JwtModule. Kernel RbacModule,
  // DrizzleModule, AuditModule bersifat @Global — tidak perlu diimpor ulang.
  imports: [AuthModule],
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
    WilayahRepository,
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
    WilayahService,
    { provide: CORE_WILAYAH_SERVICE, useExisting: WilayahService },
  ],
  // Export konsumsi lintas fitur (mis. ecom asal-kirim lookup wilayah).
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
  ],
})
export class CoreModule {}
