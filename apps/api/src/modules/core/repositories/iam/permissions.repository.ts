/**
 * PermissionsRepository — SATU-SATUNYA pengguna schema Drizzle fitur IAM
 * PERMISSIONS v2.1 (katalog SET `core_permissions` TANPA kolom code sejak
 * ddl/21 + junction SET↔route `core_permissions_routes`; join `core_modules`
 * & `core_modules_features`; `core_role_permissions` untuk guard DELETE)
 * + mapper BARIS → VIEW `permissionToView` (kontrak VIEW =
 * `@nexierp/schemas` core/iam.ts — permissionViewSchema).
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama (create/update/remove/assign + audit dalam
 * SATU tx) atau `this.db` untuk baca non-transaksi. Nilai INSERT/UPDATE
 * (kolom bisnis) dibangun service — query & row→View di sini.
 *
 * Sumber query: iam/permissions.service.ts (VERBATIM — tabel, operator
 * drizzle, where, order, onConflict, subquery routeCount persis sumber).
 */
import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  count,
  eq,
  inArray,
  isNull,
  sql,
  type SQL,
} from "drizzle-orm";

import {
  buildPage,
  drizzlePageBounds,
  PageRequest,
  type Page,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import {
  coreModules,
  coreModulesFeatures,
  corePermissions,
  corePermissionsRoutes,
  coreRolePermissions,
  coreRoutes,
  type corePermissionStatus,
} from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type { ModuleKey, PermissionView } from "@nexierp/schemas";

import { isoRequired } from "@/modules/core/shared/views";

/** Baris mentah core_permissions (dipakai service via type import). */
export type CorePermissionsRow = typeof corePermissions.$inferSelect;
/** Nilai insert core_permissions (dibangun service). */
export type CorePermissionsBaru = typeof corePermissions.$inferInsert;
/** Nilai update core_permissions (dibangun service — set parsial). */
export type CorePermissionsUbahSet = Partial<typeof corePermissions.$inferInsert>;
/** Nilai insert junction core_permissions_routes (REPLACE per SET). */
export type CorePermissionsRoutesBaru = typeof corePermissionsRoutes.$inferInsert;

/** Status SET permission (enum pg core_permission_status). */
export type PermissionStatus = (typeof corePermissionStatus.enumValues)[number];

/**
 * permissionToView v2.1 — SET permission (core_permissions TANPA code sejak
 * ddl/21; satu sumber code = core_routes.permission_code) + moduleKey hasil
 * JOIN core_modules + routeCount junction. name NULL di DB (kolom legacy
 * nullable) → fallback id agar kontrak view `name: string` terpenuhi.
 * Disalin verbatim dari rbac/rbac.views.ts.
 */
export function permissionToView(
  p: CorePermissionsRow,
  moduleKey: ModuleKey | null,
  routeCount = 0,
) {
  return {
    id: p.id,
    name: p.name ?? `set#${p.id}`,
    description: p.description,
    moduleKey,
    status: p.status,
    isSystem: p.isSystem,
    routeCount,
    createdAt: isoRequired(p.createdAt),
  };
}

@Injectable()
export class PermissionsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Baca — list & detail                                             */
  /* ================================================================ */

  /** Daftar SET permission — paginated + filter `module` (key) & `status`. */
  async list(exec: Db | Tx, query: unknown): Promise<Page<PermissionView>> {
    const req = PageRequest.fromQuery(query);
    const conds: SQL[] = [];
    const moduleKey = req.filters["module"] ?? req.filters["moduleKey"];
    if (moduleKey) {
      conds.push(eq(coreModules.key, moduleKey as ModuleKey));
    }
    const status = req.filters["status"];
    if (status === "active" || status === "disabled") {
      conds.push(eq(corePermissions.status, status));
    }
    const where = conds.length > 0 ? and(...conds) : undefined;

    const bounds = drizzlePageBounds(req, {
      id: corePermissions.id,
      name: corePermissions.name,
      status: corePermissions.status,
      created_at: corePermissions.createdAt,
    });

    // routeCount = jumlah route pada SET (subquery scalar — aman utk pagination).
    const routeCountSql =
      sql<number>`(SELECT count(*) FROM ${corePermissionsRoutes} pr WHERE pr.id_core_permissions = ${corePermissions.id})`.mapWith(
        Number,
      );

    const [rows, totals] = await Promise.all([
      exec
        .select({
          perm: corePermissions,
          moduleKey: coreModules.key,
          routeCount: routeCountSql,
        })
        .from(corePermissions)
        .leftJoin(
          coreModules,
          eq(corePermissions.idCoreModules, coreModules.id),
        )
        .where(where)
        .orderBy(
          ...(bounds.orderBy.length > 0
            ? bounds.orderBy
            : [asc(corePermissions.name)]),
        )
        .limit(bounds.limit)
        .offset(bounds.offset),
      exec
        .select({ total: count() })
        .from(corePermissions)
        .leftJoin(
          coreModules,
          eq(corePermissions.idCoreModules, coreModules.id),
        )
        .where(where),
    ]);
    const data: PermissionView[] = rows.map((r) =>
      permissionToView(r.perm, r.moduleKey ?? null, Number(r.routeCount ?? 0)),
    );
    return buildPage<PermissionView>(data, Number(totals[0]?.total ?? 0), req);
  }

  /** SET permission by id (baris PENUH — audit before/after) — null bila absen. */
  async findById(exec: Db | Tx, id: number): Promise<CorePermissionsRow | null> {
    const [row] = await exec
      .select()
      .from(corePermissions)
      .where(eq(corePermissions.id, id))
      .limit(1);
    return row ?? null;
  }

  /** Id SET by id (guard junction GET /:id/routes) — null bila tidak ada. */
  async findIdById(exec: Db | Tx, id: number): Promise<{ id: number } | null> {
    const [perm] = await exec
      .select({ id: corePermissions.id })
      .from(corePermissions)
      .where(eq(corePermissions.id, id))
      .limit(1);
    return perm ?? null;
  }

  /**
   * Duplikat nama SET pada modul (unique index core_permissions_name_module_
   * uk) — idCoreModules null → bandingkan baris TANPA modul (isNull).
   */
  async findDuplicateByName(
    exec: Db | Tx,
    name: string,
    idCoreModules: number | null,
  ): Promise<{ id: number } | null> {
    const [dupe] = await exec
      .select({ id: corePermissions.id })
      .from(corePermissions)
      .where(
        and(
          eq(corePermissions.name, name),
          idCoreModules != null
            ? eq(corePermissions.idCoreModules, idCoreModules)
            : isNull(corePermissions.idCoreModules),
        ),
      )
      .limit(1);
    return dupe ?? null;
  }

  /** moduleKey by id modul (null id → null; modul absen → null). */
  async findModuleKeyById(
    exec: Db | Tx,
    id: number | null,
  ): Promise<ModuleKey | null> {
    if (id == null) return null;
    const [mod] = await exec
      .select({ key: coreModules.key })
      .from(coreModules)
      .where(eq(coreModules.id, id))
      .limit(1);
    return mod?.key ?? null;
  }

  /** Id modul by key (resolveModuleRefs — moduleKey → FK) — null bila absen. */
  async findModuleIdByKey(
    exec: Db | Tx,
    moduleKey: ModuleKey,
  ): Promise<{ id: number } | null> {
    const [mod] = await exec
      .select({ id: coreModules.id })
      .from(coreModules)
      .where(eq(coreModules.key, moduleKey))
      .limit(1);
    return mod ?? null;
  }

  /** Id fitur (modul + featuresFolder) (resolveModuleRefs) — null bila absen. */
  async findFeatureIdByModuleAndFolder(
    exec: Db | Tx,
    idCoreModules: number,
    featuresFolder: string,
  ): Promise<{ id: number } | null> {
    const [feat] = await exec
      .select({ id: coreModulesFeatures.id })
      .from(coreModulesFeatures)
      .where(
        and(
          eq(coreModulesFeatures.idCoreModules, idCoreModules),
          eq(coreModulesFeatures.featuresFolder, featuresFolder),
        ),
      )
      .limit(1);
    return feat ?? null;
  }

  /* ================================================================ */
  /* Baca — guard DELETE & junction SET↔route                         */
  /* ================================================================ */

  /** SET masih disandang role? (junction core_role_permissions — DELETE guard). */
  async findRoleUsageId(
    exec: Db | Tx,
    permissionId: number,
  ): Promise<{ id: number } | null> {
    const [roleUse] = await exec
      .select({ id: coreRolePermissions.id })
      .from(coreRolePermissions)
      .where(eq(coreRolePermissions.idCorePermissions, permissionId))
      .limit(1);
    return roleUse ?? null;
  }

  /** SET masih terhubung route? (junction core_permissions_routes — DELETE guard). */
  async findRouteUsageId(
    exec: Db | Tx,
    permissionId: number,
  ): Promise<{ id: number } | null> {
    const [routeUse] = await exec
      .select({ id: corePermissionsRoutes.id })
      .from(corePermissionsRoutes)
      .where(eq(corePermissionsRoutes.idCorePermissions, permissionId))
      .limit(1);
    return routeUse ?? null;
  }

  /** Id route ter-junction ke SET ini (centangan awal panel junction FE). */
  async listRouteIdsByPermission(
    exec: Db | Tx,
    permissionId: number,
  ): Promise<{ idCoreRoutes: number }[]> {
    return exec
      .select({ idCoreRoutes: corePermissionsRoutes.idCoreRoutes })
      .from(corePermissionsRoutes)
      .where(eq(corePermissionsRoutes.idCorePermissions, permissionId));
  }

  /** Route id yang ada di antara kandidat (validasi routeIds assign) — verbatim. */
  async findExistingRouteIds(
    exec: Db | Tx,
    ids: number[],
  ): Promise<{ id: number }[]> {
    return exec
      .select({ id: coreRoutes.id })
      .from(coreRoutes)
      .where(inArray(coreRoutes.id, ids));
  }

  /** Jumlah route pada SET (junction) — count() persis sumber. */
  async countRoutesByPermission(
    exec: Db | Tx,
    permissionId: number,
  ): Promise<number> {
    const [{ routeCount }] = await exec
      .select({ routeCount: count() })
      .from(corePermissionsRoutes)
      .where(eq(corePermissionsRoutes.idCorePermissions, permissionId));
    return Number(routeCount);
  }

  /* ================================================================ */
  /* Tulis — SET permission & junction                                */
  /* ================================================================ */

  /** Insert SET permission → baris lengkap (audit + view oleh service). */
  async insertPermission(
    exec: Db | Tx,
    nilai: CorePermissionsBaru,
  ): Promise<CorePermissionsRow> {
    const [inserted] = await exec
      .insert(corePermissions)
      .values(nilai)
      .returning();
    return inserted;
  }

  /** Update SET permission by id — set dibangun pemanggil → baris terbaru. */
  async updatePermission(
    exec: Db | Tx,
    id: number,
    set: CorePermissionsUbahSet,
  ): Promise<CorePermissionsRow> {
    const [updated] = await exec
      .update(corePermissions)
      .set(set)
      .where(eq(corePermissions.id, id))
      .returning();
    return updated;
  }

  /** Hapus SET permission fisik by id (guard role/route oleh service). */
  async deletePermissionById(exec: Db | Tx, id: number): Promise<void> {
    await exec.delete(corePermissions).where(eq(corePermissions.id, id));
  }

  /**
   * REPLACE junction SET↔route: hapus seluruh baris junction milik SET
   * (semantik PUT /:id/routes — array kosong = lepas semua).
   */
  async deleteRoutesByPermission(
    exec: Db | Tx,
    permissionId: number,
  ): Promise<void> {
    await exec
      .delete(corePermissionsRoutes)
      .where(eq(corePermissionsRoutes.idCorePermissions, permissionId));
  }

  /** Sisip pasangan junction SET↔route — unik pair, idempoten (DO NOTHING). */
  async insertPermissionRoutes(
    exec: Db | Tx,
    nilai: CorePermissionsRoutesBaru[],
  ): Promise<void> {
    await exec
      .insert(corePermissionsRoutes)
      .values(nilai)
      .onConflictDoNothing();
  }
}
