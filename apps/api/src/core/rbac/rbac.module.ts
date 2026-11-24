/**
 * Modul RBAC v2 — kernel keamanan route-centric, lintas modul.
 *
 * Menyediakan:
 *  - `RouteRegistryService`      — memori `core_routes` (method+uri_pattern
 *    → permission_code), fail-closed;
 *  - `PermissionCompilerService` — set permission efektif per user
 *    (union multi-role + override per-user, cache TTL);
 *  - `PermissionsGuard`          — guard route-centric (pasang sebagai
 *    `@UseGuards(JwtAuthGuard, PermissionsGuard)` di controller).
 *
 * Global agar semua AppModule domain bisa inject tanpa import manual
 * (dipasang sekali oleh integrator di app.module). Saat bootstrap registry
 * sudah di-preload — bila DB belum siap, error ditangkap + log dan load
 * di-retry lazy pada resolve pertama.
 */
import { Global, Injectable, Logger, Module, type OnModuleInit } from "@nestjs/common";

import { PermissionsGuard } from "@/core/rbac/guards/permissions.guard";
import { DataScopeRepository } from "@/core/rbac/repositories/data-scope.repository";
import { PermissionCompilerRepository } from "@/core/rbac/repositories/permission-compiler.repository";
import { RouteRegistryRepository } from "@/core/rbac/repositories/route-registry.repository";
import { DataScopeService } from "@/core/rbac/services/data-scope.service";
import { PermissionCompilerService } from "@/core/rbac/services/permission-compiler.service";
import { RouteRegistryService } from "@/core/rbac/services/route-registry.service";

@Injectable()
export class RbacRegistryInit implements OnModuleInit {
  private readonly logger = new Logger(RbacModule.name);

  constructor(private readonly registry: RouteRegistryService) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.registry.load();
      this.logger.log(
        `RouteRegistry siap — ${this.registry.size()} route ter-load dari core_routes.`,
      );
    } catch (error) {
      // DB belum siap → registry kosong (fail-closed); resolve berikutnya
      // otomatis me-retry lazy load.
      this.logger.error(
        `RouteRegistry gagal preload core_routes saat bootstrap — retry lazy saat resolve. ${(error as Error).message}`,
      );
    }
  }
}

@Global()
@Module({
  providers: [
    RouteRegistryRepository,
    PermissionCompilerRepository,
    DataScopeRepository,
    RouteRegistryService,
    PermissionCompilerService,
    DataScopeService,
    PermissionsGuard,
    RbacRegistryInit,
  ],
  exports: [RouteRegistryService, PermissionCompilerService, DataScopeService, PermissionsGuard],
})
export class RbacModule {}
