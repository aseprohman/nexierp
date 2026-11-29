/**
 * Helper bootstrap konteks Nest untuk spec integrasi modul System (RBAC v2).
 *
 * Spesifikasi ini dijalankan manual melawan DB test (BUKAN CI global):
 *   export $(grep -v '^#' apps/api/.env.test | xargs) && pnpm --filter api test
 * (DATABASE_URL default menunjuk DB test `nexierp_test`.)
 *
 * Setiap spec WAJIB membersihkan data buatannya sendiri (prefix `f1_spec_` /
 * delete by username/code) di afterAll — helper menyediakan util cleanup.
 *
 * DB test = `nexierp_test` (shard lama `_f1/_f2` di-skip — skema basi;
 * lihat docs/MIGRASI-BACKEND.md).
 */
import { eq, inArray } from "drizzle-orm";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

import { ValidatedConfigModule } from "@/core/config/validated-config.module";
import { DrizzleModule } from "@/core/database/database.module";
import { DB } from "@/core/database/database-tokens";
import { AuditModule } from "@/core/audit/audit.module";
import { RbacModule } from "@/core/rbac";
import { AuthModule } from "@/core/auth/auth.module";
import {
  coreApprovalLimits,
  coreAuditTrail,
  coreDataScopes,
  coreIpAllowlist,
  coreMenus,
  corePasswordHistory,
  coreRolePermissions,
  corePermissions,
  coreRoles,
  coreRolesMenus,
  coreRoutes,
  coreSessions,
  coreUserMfa,
  coreUserPermissions,
  coreUsers,
  coreUsersRoles,
} from "@/core/database/schema/core";
import type { Db } from "@/core/database/unit-of-work";
import { PermissionCompilerService, RouteRegistryService } from "@/core/rbac";

import { CoreModule } from "@/modules/core/core.module";
import { SystemUsersService } from "@/modules/core/services/rbac/users.service";
import { SystemRolesService } from "@/modules/core/services/rbac/roles.service";
import { SystemModulesRegistryService } from "@/modules/core/services/rbac/modules-registry.service";
import { SystemOverviewService } from "@/modules/core/services/rbac/overview.service";
import { IamRoutesService } from "@/modules/core/services/iam/routes.service";
import { IamPermissionsService } from "@/modules/core/services/iam/permissions.service";
import { IamMenusService } from "@/modules/core/services/iam/menus.service";
import { IamFeaturesService } from "@/modules/core/services/iam/features.service";
import { IamUserOverridesService } from "@/modules/core/services/iam/user-overrides.service";

/** Konteks layanan yang dipakai spec. */
export interface RbacTestContext {
  app: Awaited<ReturnType<typeof NestFactory.createApplicationContext>>;
  db: Db;
  compiler: PermissionCompilerService;
  registry: RouteRegistryService;
  users: SystemUsersService;
  roles: SystemRolesService;
  modules: SystemModulesRegistryService;
  overview: SystemOverviewService;
  iam: {
    routes: IamRoutesService;
    permissions: IamPermissionsService;
    menus: IamMenusService;
    features: IamFeaturesService;
    overrides: IamUserOverridesService;
  };
  /** Aktor test (admin seed id 1). */
  ctx: {
    actor: { id: number; username: string; sessionId: number };
    ipAddress: string;
    userAgent: string;
  };
}

/** env default DB test — bisa dioverride lewat DATABASE_URL. */
export function ensureTestEnv(): void {
  process.env.DATABASE_URL =
    process.env.DATABASE_URL ??
    "postgresql://nexierp:9639fce7ac9e246ab1bc3741@localhost:15433/nexierp_test";
  process.env.JWT_ACCESS_SECRET ??= "rbac-spec-secret";
  process.env.JWT_REFRESH_SECRET ??= "rbac-spec-refresh";
  // MinIO podman dev (127.0.0.1:19000->9000) — fitur files ikut di-boot
  // lewat CoreModule, StorageService.onModuleInit melakukan HeadBucket saat
  // bootstrap (pola sama dengan default DATABASE_URL di atas).
  process.env.MINIO_ENDPOINT ??= "127.0.0.1:19000";
  process.env.MINIO_ACCESS_KEY ??= "nexierp";
  process.env.MINIO_SECRET_KEY ??= "7a83686bd9190186c2ab588c";
  process.env.MINIO_BUCKET ??= "nexierp";
}

@Module({
  imports: [
    ValidatedConfigModule,
    DrizzleModule,
    AuditModule,
    RbacModule,
    AuthModule,
    CoreModule,
  ],
})
class RbacSpecModule {}

/** Bootstrap konteks aplikasi penuh untuk spec service. */
export async function createRbacTestContext(): Promise<RbacTestContext> {
  ensureTestEnv();
  const app = await NestFactory.createApplicationContext(RbacSpecModule, {
    logger: false,
  });
  return {
    app,
    db: app.get(DB),
    compiler: app.get(PermissionCompilerService),
    registry: app.get(RouteRegistryService),
    users: app.get(SystemUsersService),
    roles: app.get(SystemRolesService),
    modules: app.get(SystemModulesRegistryService),
    overview: app.get(SystemOverviewService),
    iam: {
      routes: app.get(IamRoutesService),
      permissions: app.get(IamPermissionsService),
      menus: app.get(IamMenusService),
      features: app.get(IamFeaturesService),
      overrides: app.get(IamUserOverridesService),
    },
    ctx: {
      actor: { id: 1, username: "rbac_spec_admin", sessionId: 0 },
      ipAddress: "127.0.0.1",
      userAgent: "rbac-spec",
    },
  };
}

/**
 * Hapus user test BESERTA seluruh jejak tabel core terkait (sessions, mfa,
 * overrides, junction, password history). Baris audit TIDAK dihapus
 * (append-only) — FK id_core_users me-SET NULL otomatis.
 */
export async function cleanupTestUser(db: Db, username: string): Promise<void> {
  const [user] = await db
    .select()
    .from(coreUsers)
    .where(eq(coreUsers.username, username))
    .limit(1);
  if (!user) return;
  await db.delete(coreSessions).where(eq(coreSessions.idCoreUsers, user.id));
  await db.delete(coreUserMfa).where(eq(coreUserMfa.idCoreUsers, user.id));
  await db
    .delete(coreUserPermissions)
    .where(eq(coreUserPermissions.idCoreUsers, user.id));
  await db
    .delete(coreUsersRoles)
    .where(eq(coreUsersRoles.idCoreUsers, user.id));
  await db
    .delete(corePasswordHistory)
    .where(eq(corePasswordHistory.idCoreUsers, user.id));
  await db.delete(coreUsers).where(eq(coreUsers.id, user.id));
}

/** Hapus banyak user test by username (varian batch). */
export async function cleanupTestUsers(
  db: Db,
  usernames: string[],
): Promise<void> {
  for (const username of usernames) await cleanupTestUser(db, username);
}

/**
 * Hapus role test by code — SEMUA FK ke core_roles adalah ON DELETE
 * RESTRICT (ddl/01-core-v2), jadi junction & referensi dibersihkan eksplisit
 * sebelum hapus role.
 */
export async function cleanupTestRole(db: Db, code: string): Promise<void> {
  const [role] = await db
    .select()
    .from(coreRoles)
    .where(eq(coreRoles.code, code))
    .limit(1);
  if (!role) return;
  await db
    .delete(coreRolesMenus)
    .where(eq(coreRolesMenus.idCoreRoles, role.id));
  await db
    .delete(coreRolePermissions)
    .where(eq(coreRolePermissions.idCoreRoles, role.id));
  await db
    .delete(coreUsersRoles)
    .where(eq(coreUsersRoles.idCoreRoles, role.id));
  await db
    .delete(coreApprovalLimits)
    .where(eq(coreApprovalLimits.idCoreRoles, role.id));
  await db
    .delete(coreDataScopes)
    .where(eq(coreDataScopes.idCoreRoles, role.id));
  await db
    .delete(coreIpAllowlist)
    .where(eq(coreIpAllowlist.idCoreRoles, role.id));
  await db.delete(coreRoles).where(eq(coreRoles.id, role.id));
}

/**
 * Hapus SET permission test by name — junction core_role_permissions &
 * core_permissions_routes CASCADE otomatis (ddl/21: core_permissions = SET,
 * tanpa kolom code).
 */
export async function cleanupTestPermission(
  db: Db,
  name: string,
): Promise<void> {
  await db.delete(corePermissions).where(eq(corePermissions.name, name));
}

/** Hapus route test by uri_pattern (junction permission CASCADE otomatis). */
export async function cleanupTestRoute(
  db: Db,
  uriPattern: string,
): Promise<void> {
  await db.delete(coreRoutes).where(eq(coreRoutes.uriPattern, uriPattern));
}

/** Hapus menu test by id (junction roles RESTRICT — dibersihkan dulu caller). */
export async function cleanupTestMenus(db: Db, ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  await db
    .delete(coreRolesMenus)
    .where(inArray(coreRolesMenus.idCoreMenus, ids));
  // Child (parent FK CASCADE) — hapus parent dulu, child ikut; urut DESC id
  // agar parent terhapus sebelum child bila parent > child.
  for (const id of [...ids].sort((a, b) => b - a)) {
    await db.delete(coreMenus).where(eq(coreMenus.id, id));
  }
}

/** Tutup konteks (pool ditutup oleh PgPoolLifecycle). */
export async function closeRbacTestContext(
  ctx: RbacTestContext,
): Promise<void> {
  await ctx.app.close();
}

/** Re-ekspor untuk spec yang butuh util schema. */
export { eq, inArray, coreAuditTrail, coreUsers, coreUserPermissions };
