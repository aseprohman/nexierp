/**
 * RolesRepository — SATU-SATUNYA pengguna schema Drizzle fitur ROLES modul
 * CORE (tabel `core_roles` + `core_users_roles` + `core_role_permissions` +
 * `core_permissions` + `core_permissions_routes` + `core_routes`) + mapping
 * BARIS → VIEW (kontrak VIEW = `@nexierp/schemas` core/roles.ts).
 *
 * Query diambil VERBATIM dari `rbac/roles.service.ts` (refactor gelombang 2 —
 * service tinggal orkestrasi UoW + audit + compiler); mapper `roleToView`
 * disalin dari `rbac/rbac.views.ts` dan memakai util `iso/isoRequired` dari
 * `shared/views`.
 *
 * Semua method menerima executor `exec: Db | Tx` — pemanggil (service)
 * meneruskan `tx` transaksi bisnis yang sama (audit + grant REPLACE dalam
 * SATU tx) atau `this.db` untuk baca non-transaksi. Nilai INSERT/UPDATE
 * (kolom bisnis) dibangun service — query & row→View di sini. Guard 404/409
 * (DomainError) tetap di service — repo mengembalikan null/row mentah.
 */
import { Inject, Injectable } from "@nestjs/common";
import { asc, count, eq, inArray } from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import {
  corePermissions,
  corePermissionsRoutes,
  coreRolePermissions,
  coreRoles,
  coreRoutes,
  coreUsersRoles,
} from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type { RoleView } from "@nexierp/schemas";

import { isoRequired } from "@/modules/core/shared/views";

/** Baris mentah core_roles (dipakai service via type import). */
export type RoleRow = typeof coreRoles.$inferSelect;
/** Nilai insert core_roles (dibangun service). */
export type RoleBaru = typeof coreRoles.$inferInsert;
/** Nilai update core_roles (dibangun service — set parsial). */
export type RoleUbahSet = Partial<typeof coreRoles.$inferInsert>;
/** Nilai insert junction core_role_permissions (REPLACE grant role). */
export type RoleGrantBaru = {
  idCoreRoles: number;
  idCorePermissions: number;
};

/** Mapper baris core_roles → RoleView v2 (`role` = label; memberCount via
 *  junction core_users_roles — disalin dari rbac/rbac.views.ts). */
export function roleToView(r: RoleRow, memberCount = 0) {
  return {
    id: r.id,
    code: r.code,
    role: r.role,
    description: r.description,
    isSystem: r.isSystem,
    createdAt: isoRequired(r.createdAt),
    updatedAt: isoRequired(r.updatedAt),
    memberCount,
  };
}

@Injectable()
export class RolesRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Baca — daftar role + member count                                 */
  /* ================================================================ */

  /**
   * Daftar role + memberCount — port `fetchRoles`: anggota dihitung dari
   * junction core_users_roles (MULTI-ROLE — tanpa kolom role primer).
   */
  async list(exec: Db | Tx): Promise<RoleView[]> {
    const [roleRows, memberCounts] = await Promise.all([
      exec.select().from(coreRoles).orderBy(asc(coreRoles.id)),
      exec
        .select({ roleId: coreUsersRoles.idCoreRoles, total: count() })
        .from(coreUsersRoles)
        .groupBy(coreUsersRoles.idCoreRoles),
    ]);
    const members = new Map(
      memberCounts.map((r) => [r.roleId, Number(r.total)] as const),
    );
    return roleRows.map((r) => roleToView(r, members.get(r.id) ?? 0));
  }

  /* ================================================================ */
  /* Guard baris (null → service melempar 404/409 berkode)             */
  /* ================================================================ */

  /** Role id by kode unik (dupe-check create) — null bila bebas dipakai. */
  async cariIdByCode(exec: Db | Tx, code: string): Promise<{ id: number } | null> {
    const [dupe] = await exec
      .select({ id: coreRoles.id })
      .from(coreRoles)
      .where(eq(coreRoles.code, code))
      .limit(1);
    return dupe ?? null;
  }

  /**
   * Resolve param id/kode → id role — null bila tidak ada (service 404
   * SYS-404). Angka positif dicari by id, selain itu by kode (verbatim
   * `resolveRoleId`).
   */
  async cariIdByRef(exec: Db | Tx, idOrCode: string): Promise<number | null> {
    const asNumber = Number(idOrCode);
    const [role] =
      Number.isInteger(asNumber) && asNumber > 0
        ? await exec
            .select({ id: coreRoles.id })
            .from(coreRoles)
            .where(eq(coreRoles.id, asNumber))
            .limit(1)
        : await exec
            .select({ id: coreRoles.id })
            .from(coreRoles)
            .where(eq(coreRoles.code, idOrCode))
            .limit(1);
    return role?.id ?? null;
  }

  /* ================================================================ */
  /* Tulis — role                                                      */
  /* ================================================================ */

  /** Muat satu role by id (pra-update) — null bila tidak ada. */
  async muatById(exec: Db | Tx, id: number): Promise<RoleRow | null> {
    const [role] = await exec
      .select()
      .from(coreRoles)
      .where(eq(coreRoles.id, id))
      .limit(1);
    return role ?? null;
  }

  /** Insert role baru → baris lengkap. */
  async insert(exec: Db | Tx, nilai: RoleBaru): Promise<RoleRow> {
    const [inserted] = await exec.insert(coreRoles).values(nilai).returning();
    return inserted;
  }

  /** Update role by id — set dibangun pemanggil (updatedAt di service). */
  async update(exec: Db | Tx, id: number, set: RoleUbahSet): Promise<RoleRow> {
    const [updated] = await exec
      .update(coreRoles)
      .set(set)
      .where(eq(coreRoles.id, id))
      .returning();
    return updated;
  }

  /* ================================================================ */
  /* Grant permission role (junction core_role_permissions)            */
  /* ================================================================ */

  /**
   * Permission milik role — DISTINCT `core_routes.permission_code` via grant
   * SET role: core_role_permissions → core_permissions_routes → core_routes
   * (urut code). Sumber code untuk grant editor frontend.
   */
  async listPermissionCodes(exec: Db | Tx, roleId: number): Promise<string[]> {
    const rows = await exec
      .selectDistinct({ code: coreRoutes.permissionCode })
      .from(coreRolePermissions)
      .innerJoin(
        corePermissionsRoutes,
        eq(
          corePermissionsRoutes.idCorePermissions,
          coreRolePermissions.idCorePermissions,
        ),
      )
      .innerJoin(
        coreRoutes,
        eq(coreRoutes.id, corePermissionsRoutes.idCoreRoutes),
      )
      .where(eq(coreRolePermissions.idCoreRoles, roleId))
      .orderBy(asc(coreRoutes.permissionCode));
    return rows.map((r) => r.code);
  }

  /**
   * Id SET permission yang di-grant role — baca langsung junction
   * core_role_permissions (urut id). Sumber state checked editor frontend:
   * grant role = id SET, bukan code route.
   */
  async listPermissionSetIds(exec: Db | Tx, roleId: number): Promise<number[]> {
    const rows = await exec
      .select({ id: coreRolePermissions.idCorePermissions })
      .from(coreRolePermissions)
      .where(eq(coreRolePermissions.idCoreRoles, roleId))
      .orderBy(asc(coreRolePermissions.idCorePermissions));
    return rows.map((r) => r.id);
  }

  /**
   * DISTINCT permission code dari grant SET role saat ini (TANPA order SQL —
   * diurut di JS `.sort()`), dipakai audit before/after REPLACE dan respons
   * `{ granted }` (verbatim `codesOfRoleGrants`).
   */
  async codesOfRoleGrants(exec: Db | Tx, roleId: number): Promise<string[]> {
    const rows = await exec
      .selectDistinct({ code: coreRoutes.permissionCode })
      .from(coreRolePermissions)
      .innerJoin(
        corePermissionsRoutes,
        eq(
          corePermissionsRoutes.idCorePermissions,
          coreRolePermissions.idCorePermissions,
        ),
      )
      .innerJoin(
        coreRoutes,
        eq(coreRoutes.id, corePermissionsRoutes.idCoreRoutes),
      )
      .where(eq(coreRolePermissions.idCoreRoles, roleId));
    return rows.map((r) => r.code).sort();
  }

  /** SET permission target REPLACE by ids — {id, name} (name legacy nullable). */
  async listPermissionTargetsByIds(
    exec: Db | Tx,
    ids: number[],
  ): Promise<{ id: number; name: string | null }[]> {
    if (ids.length === 0) return []; // verbatim: uniqueIds.length > 0 ? query : []
    return exec
      .select({ id: corePermissions.id, name: corePermissions.name })
      .from(corePermissions)
      .where(inArray(corePermissions.id, ids));
  }

  /** Hapus SELURUH grant role (semantik REPLACE PUT /:id/permissions). */
  async deleteGrantsByRole(exec: Db | Tx, roleId: number): Promise<void> {
    await exec
      .delete(coreRolePermissions)
      .where(eq(coreRolePermissions.idCoreRoles, roleId));
  }

  /** Sisipkan grant baru (unik pair) — onConflictDoNothing (idempoten). */
  async insertGrants(
    exec: Db | Tx,
    nilai: RoleGrantBaru[],
  ): Promise<void> {
    await exec
      .insert(coreRolePermissions)
      .values(nilai)
      .onConflictDoNothing();
  }
}
