/**
 * Repository PermissionCompiler — SATU-SATUNYA pengguna schema Drizzle
 * fitur compiler permission RBAC v2.1 SET-based (ddl/21-permission-sets.sql):
 * dua query besar union code route role + override per-user. Cache TTL
 * in-memory dan logika deny-menang-atas-grant tetap di service.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, eq, gt, isNull, or } from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import {
  coreModules,
  corePermissions,
  corePermissionsRoutes,
  coreRolePermissions,
  coreRoutes,
  coreUserPermissions,
  coreUsersRoles,
} from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";

@Injectable()
export class PermissionCompilerRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * (1) UNION code route via SEMUA SET yang di-grant ke role user —
   * hanya SET 'active' dan modulnya enabled (SET tanpa modul tetap
   * dihitung). Modul disabled = seluruh route SET-nya nonaktif.
   */
  async loadRoleRouteCodes(userId: number, exec: Db | Tx = this.db) {
    return exec
      .selectDistinct({ code: coreRoutes.permissionCode })
      .from(coreUsersRoles)
      .innerJoin(
        coreRolePermissions,
        eq(coreRolePermissions.idCoreRoles, coreUsersRoles.idCoreRoles),
      )
      // SET (core_permissions) disaring status/modulnya — grant role = SET.
      .innerJoin(
        corePermissions,
        eq(corePermissions.id, coreRolePermissions.idCorePermissions),
      )
      .innerJoin(
        corePermissionsRoutes,
        eq(corePermissionsRoutes.idCorePermissions, coreRolePermissions.idCorePermissions),
      )
      .innerJoin(coreRoutes, eq(coreRoutes.id, corePermissionsRoutes.idCoreRoutes))
      .leftJoin(coreModules, eq(coreModules.id, corePermissions.idCoreModules))
      .where(
        and(
          eq(coreUsersRoles.idCoreUsers, userId),
          eq(corePermissions.status, "active"),
          or(isNull(corePermissions.idCoreModules), eq(coreModules.enabled, true)),
        ),
      );
  }

  /**
   * (2) Override per-user PER SET PERMISSION — dipancar ke code route via
   * junction core_permissions_routes; hanya baris hidup (soft-delete)
   * yang belum kedaluwarsa.
   */
  async loadUserRouteOverrides(userId: number, exec: Db | Tx = this.db) {
    const now = new Date();
    return exec
      .select({
        granted: coreUserPermissions.granted,
        code: coreRoutes.permissionCode,
      })
      .from(coreUserPermissions)
      .innerJoin(corePermissions, eq(corePermissions.id, coreUserPermissions.idCorePermissions))
      .innerJoin(
        corePermissionsRoutes,
        eq(corePermissionsRoutes.idCorePermissions, corePermissions.id),
      )
      .innerJoin(coreRoutes, eq(coreRoutes.id, corePermissionsRoutes.idCoreRoutes))
      .where(
        and(
          eq(coreUserPermissions.idCoreUsers, userId),
          isNull(coreUserPermissions.deletedAt),
          or(isNull(coreUserPermissions.expiresAt), gt(coreUserPermissions.expiresAt, now)),
        ),
      );
  }
}
