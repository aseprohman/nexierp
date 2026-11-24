/**
 * UsersRepository — SATU-SATUNYA pengguna schema Drizzle fitur USERS modul
 * CORE (tabel `core_users` + `core_users_roles` + `core_roles` + join +
 * `core_user_permissions` (override) + `core_sessions` + `core_user_mfa` +
 * `core_password_history` + `core_role_permissions`) + mapping BARIS → VIEW
 * (kontrak VIEW = `@nexierp/schemas` core/users.ts).
 *
 * Query diambil VERBATIM dari `rbac/users.service.ts` (refactor gelombang 2 —
 * service tinggal orkestrasi UoW + audit + compiler + PageRequest); mapper
 * `userToView` & `mfaToView` disalin dari `rbac/rbac.views.ts` dan memakai
 * util `iso/isoRequired` dari `shared/views`.
 *
 * Semua method menerima executor `exec: Db | Tx` — pemanggil (service)
 * meneruskan `tx` transaksi bisnis yang sama (audit + mutasi dalam SATU tx)
 * atau `this.db` untuk baca non-transaksi. Nilai INSERT/UPDATE (kolom
 * bisnis) dibangun service — query & row→View di sini. Guard 404/409
 * (DomainError) tetap di service — repo mengembalikan null/row mentah.
 */
import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  or,
  sql,
  type AnyColumn,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { DB } from "@/core/database/database-tokens";
import {
  corePasswordHistory,
  corePermissions,
  coreRolePermissions,
  coreRoles,
  coreSessions,
  coreUserMfa,
  coreUserPermissions,
  coreUsers,
  coreUsersRoles,
} from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";

import { iso, isoRequired } from "@/modules/core/shared/views";

/** Baris mentah core_users (dipakai service via type import). */
export type UserRow = typeof coreUsers.$inferSelect;
/** Baris mentah core_roles (join role user). */
export type RoleRow = typeof coreRoles.$inferSelect;
/** Baris mentah junction core_users_roles. */
export type UserRoleRow = typeof coreUsersRoles.$inferSelect;
/** Baris mentah core_sessions. */
export type SessionRow = typeof coreSessions.$inferSelect;
/** Baris mentah core_user_mfa. */
export type MfaRow = typeof coreUserMfa.$inferSelect;
/** Nilai insert core_users (dibangun service). */
export type UserBaru = typeof coreUsers.$inferInsert;
/** Nilai update core_users (dibangun service — set parsial). */
export type UserUbahSet = Partial<typeof coreUsers.$inferInsert>;
/** Nilai insert junction core_users_roles (dibangun service). */
export type UserRoleBaru = typeof coreUsersRoles.$inferInsert;
/** Nilai insert core_password_history (dibangun service). */
export type PasswordHistoryBaru = typeof corePasswordHistory.$inferInsert;

/**
 * Baris flat hasil JOIN override per-user (core_user_permissions ×
 * core_users × core_permissions × alias core_users pemberi) — bentuknya
 * sama dengan `OverrideJoinRow` rbac.views (input mapper `overrideToView`
 * yang tetap di service).
 */
export interface UserOverrideJoinRow {
  id: number;
  userId: number;
  userName: string;
  permissionId: number;
  permissionName: string | null;
  granted: boolean;
  grantedByName: string | null;
  grantedAt: Date;
  expiresAt: Date | null;
}

/** Filter list user — hasil parse PageRequest di service (`q` + `filter[role]`). */
export interface UserListFilter {
  q: string;
  roleCode?: string;
}

/**
 * Parameter list user terpagi — `limit/offset/orderBy` dari
 * `drizzlePageBounds` (service memakai peta `USERS_SORT_COLUMNS` di bawah).
 */
export interface UserListParams extends UserListFilter {
  limit: number;
  offset: number;
  orderBy: SQL[];
}

/** Whitelist kolom sort list user (dipakai service via drizzlePageBounds). */
export const USERS_SORT_COLUMNS: Record<string, AnyColumn> = {
  username: coreUsers.username,
  name: coreUsers.name,
  created_at: coreUsers.createdAt,
  updated_at: coreUsers.updatedAt,
};

/** Alias core_users pemberi override (granted_by) — untuk LEFT JOIN nama. */
const grantedByUsers = alias(coreUsers, "granted_by_user_overrides");

/** Mapper baris user (+ role junction) → UserView v2 MULTI-ROLE (salinan
 *  rbac/rbac.views.ts). */
export function userToView(u: UserRow, roles: RoleRow[]) {
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    email: u.email,
    roles: roles.map((r) => ({ code: r.code, role: r.role })),
    // Nullable sejak ddl/65 D-16 (user portal non-staf) — kontrak UserView
    // tetap string: NULL dirender kosong.
    department: u.department ?? "",
    isActive: u.isActive,
    passwordChangedAt: iso(u.passwordChangedAt),
    mustChangePassword: u.mustChangePassword,
    failedLoginAttempts: u.failedLoginAttempts,
    lockedUntil: iso(u.lockedUntil),
    mfaEnabled: u.mfaEnabled,
    lastLoginAt: iso(u.lastLoginAt),
    createdAt: isoRequired(u.createdAt),
  };
}

/** Mapper baris MFA → view (salinan rbac/rbac.views.ts). */
export function mfaToView(r: MfaRow) {
  return {
    userId: r.idCoreUsers,
    userName: r.userName,
    method: r.method,
    confirmedAt: iso(r.confirmedAt),
    enabled: r.enabled,
    lastUsedAt: iso(r.lastUsedAt),
    recoveryCodesLeft: r.recoveryCodesLeft,
  };
}

@Injectable()
export class UsersRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Baca — list terpagi                                               */
  /* ================================================================ */

  /**
   * Where list user — filter `q` atas username/name/email + `filter[role]`:
   * user PEMEGANG role tsb (role utama maupun extra) via EXISTS junction
   * core_users_roles (verbatim list()).
   */
  private whereList(filter: UserListFilter): SQL | undefined {
    const conds: (SQL | undefined)[] = [
      filter.q
        ? or(
            ilike(coreUsers.username, `%${filter.q}%`),
            ilike(coreUsers.name, `%${filter.q}%`),
            ilike(coreUsers.email, `%${filter.q}%`),
          )
        : undefined,
    ];
    if (filter.roleCode) {
      conds.push(
        sql`EXISTS (
          SELECT 1 FROM ${coreUsersRoles} ur
          JOIN ${coreRoles} r ON r.id = ur.id_core_roles
          WHERE ur.id_core_users = ${coreUsers.id} AND r.code = ${filter.roleCode}
        )`,
      );
    }
    return and(...conds);
  }

  /**
   * Baris user satu halaman — urut username ASC (default urutan mock),
   * bounds (`limit/offset/orderBy`) dihitung service via drizzlePageBounds.
   */
  async listRows(exec: Db | Tx, params: UserListParams): Promise<UserRow[]> {
    const where = this.whereList(params);
    return exec
      .select()
      .from(coreUsers)
      .where(where)
      .orderBy(
        ...(params.orderBy.length > 0
          ? params.orderBy
          : [asc(coreUsers.username)]),
      )
      .limit(params.limit)
      .offset(params.offset);
  }

  /** Total user memenuhi filter list (pasangan count() listRows). */
  async countUsers(exec: Db | Tx, filter: UserListFilter): Promise<number> {
    const where = this.whereList(filter);
    const [totals] = await exec
      .select({ total: count() })
      .from(coreUsers)
      .where(where);
    return totals?.total ?? 0;
  }

  /**
   * Semua role (baris penuh) per user — junction core_users_roles JOIN
   * core_roles (urut code; verbatim `loadRolesOfUsers`).
   */
  async loadRolesOfUsers(
    exec: Db | Tx,
    userIds: number[],
  ): Promise<Map<number, RoleRow[]>> {
    const map = new Map<number, RoleRow[]>();
    if (userIds.length === 0) return map;
    const rows = await exec
      .select({ userId: coreUsersRoles.idCoreUsers, role: coreRoles })
      .from(coreUsersRoles)
      .innerJoin(coreRoles, eq(coreUsersRoles.idCoreRoles, coreRoles.id))
      .where(inArray(coreUsersRoles.idCoreUsers, userIds))
      .orderBy(asc(coreRoles.code));
    for (const r of rows) {
      const list = map.get(r.userId) ?? [];
      list.push(r.role);
      map.set(r.userId, list);
    }
    return map;
  }

  /* ================================================================ */
  /* Baca — detail berelasi satu user (getDetail)                      */
  /* ================================================================ */

  /** Cari user by id — null bila tidak ada (service 404 SYS-404). */
  async muatById(exec: Db | Tx, id: number): Promise<UserRow | null> {
    const [user] = await exec
      .select()
      .from(coreUsers)
      .where(eq(coreUsers.id, id))
      .limit(1);
    return user ?? null;
  }

  /** Semua role (baris penuh) — peta resolve assignment detail user. */
  async listAllRoles(exec: Db | Tx): Promise<RoleRow[]> {
    return exec.select().from(coreRoles);
  }

  /** Semua user (baris penuh) — peta resolve assigned_by detail user. */
  async listAllUsers(exec: Db | Tx): Promise<UserRow[]> {
    return exec.select().from(coreUsers);
  }

  /** Assignment role satu user — baris junction core_users_roles. */
  async listAssignmentsOfUser(
    exec: Db | Tx,
    userId: number,
  ): Promise<UserRoleRow[]> {
    return exec
      .select()
      .from(coreUsersRoles)
      .where(eq(coreUsersRoles.idCoreUsers, userId));
  }

  /**
   * Override per-user PER SET PERMISSION (ddl/52) — baris hidup saja
   * (deleted_at IS NULL), JOIN nama SET + nama user & pemberi, terbaru dulu.
   */
  async listOverridesOfUser(
    exec: Db | Tx,
    userId: number,
  ): Promise<UserOverrideJoinRow[]> {
    return exec
      .select({
        id: coreUserPermissions.id,
        userId: coreUserPermissions.idCoreUsers,
        userName: coreUsers.name,
        permissionId: coreUserPermissions.idCorePermissions,
        permissionName: corePermissions.name,
        granted: coreUserPermissions.granted,
        grantedByName: grantedByUsers.name,
        grantedAt: coreUserPermissions.grantedAt,
        expiresAt: coreUserPermissions.expiresAt,
      })
      .from(coreUserPermissions)
      .innerJoin(coreUsers, eq(coreUsers.id, coreUserPermissions.idCoreUsers))
      .innerJoin(
        corePermissions,
        eq(corePermissions.id, coreUserPermissions.idCorePermissions),
      )
      .leftJoin(
        grantedByUsers,
        eq(grantedByUsers.id, coreUserPermissions.idCoreUsersGrantedBy),
      )
      .where(
        and(
          eq(coreUserPermissions.idCoreUsers, userId),
          isNull(coreUserPermissions.deletedAt),
        ),
      )
      .orderBy(desc(coreUserPermissions.grantedAt));
  }

  /** Sesiasi satu user — tanpa order SQL (service sort by loginAt view). */
  async listSessionsOfUser(exec: Db | Tx, userId: number): Promise<SessionRow[]> {
    return exec
      .select()
      .from(coreSessions)
      .where(eq(coreSessions.idCoreUsers, userId));
  }

  /** Baris MFA satu user — null bila belum ada (limit 1). */
  async muatMfaByUser(exec: Db | Tx, userId: number): Promise<MfaRow | null> {
    const [mfa] = await exec
      .select()
      .from(coreUserMfa)
      .where(eq(coreUserMfa.idCoreUsers, userId))
      .limit(1);
    return mfa ?? null;
  }

  /**
   * Izin dari Role (RBAC v2 SET-based) — nama SET yang dipegang user via
   * junction role-nya, status aktif, urut name (deterministik). Name legacy
   * nullable — service memetakkan `?? ""`.
   */
  async listRolePermissionNames(
    exec: Db | Tx,
    userId: number,
  ): Promise<(string | null)[]> {
    const rows = await exec
      .selectDistinct({ name: corePermissions.name })
      .from(coreUsersRoles)
      .innerJoin(
        coreRolePermissions,
        eq(coreRolePermissions.idCoreRoles, coreUsersRoles.idCoreRoles),
      )
      .innerJoin(
        corePermissions,
        eq(corePermissions.id, coreRolePermissions.idCorePermissions),
      )
      .where(
        and(
          eq(coreUsersRoles.idCoreUsers, userId),
          eq(corePermissions.status, "active"),
        ),
      )
      .orderBy(asc(corePermissions.name));
    return rows.map((r) => r.name);
  }

  /* ================================================================ */
  /* Guard baris (null → service melempar 404/409 berkode)             */
  /* ================================================================ */

  /** User id by username (dupe-check create) — null bila bebas dipakai. */
  async cariIdByUsername(
    exec: Db | Tx,
    username: string,
  ): Promise<{ id: number } | null> {
    const [dupe] = await exec
      .select({ id: coreUsers.id })
      .from(coreUsers)
      .where(eq(coreUsers.username, username))
      .limit(1);
    return dupe ?? null;
  }

  /** Role baris penuh by ids (validasi roleIds create/assign). */
  async listRolesByIds(exec: Db | Tx, ids: number[]): Promise<RoleRow[]> {
    return exec.select().from(coreRoles).where(inArray(coreRoles.id, ids));
  }

  /** Kode role yang sedang dipegang user (audit before REPLACE roles). */
  async listRoleCodesOfUser(exec: Db | Tx, userId: number): Promise<string[]> {
    const rows = await exec
      .select({ code: coreRoles.code })
      .from(coreUsersRoles)
      .innerJoin(coreRoles, eq(coreRoles.id, coreUsersRoles.idCoreRoles))
      .where(eq(coreUsersRoles.idCoreUsers, userId));
    return rows.map((r) => r.code);
  }

  /* ================================================================ */
  /* Tulis — user / junction role / sesi / riwayat password            */
  /* ================================================================ */

  /** Insert user baru → baris lengkap. */
  async insert(exec: Db | Tx, nilai: UserBaru): Promise<UserRow> {
    const [inserted] = await exec.insert(coreUsers).values(nilai).returning();
    return inserted;
  }

  /** Update user by id — set dibangun pemanggil (isActive/reset/unlock). */
  async update(exec: Db | Tx, id: number, set: UserUbahSet): Promise<void> {
    await exec.update(coreUsers).set(set).where(eq(coreUsers.id, id));
  }

  /**
   * Sisipkan assignment role user. `opsi.idempoten` → onConflictDoNothing
   * (unique(id_user, id_role) — verbatim create); tanpa opsi = insert polos
   * (verbatim assignRoles REPLACE).
   */
  async insertUserRoles(
    exec: Db | Tx,
    nilai: UserRoleBaru[],
    opsi?: { idempoten?: boolean },
  ): Promise<void> {
    if (opsi?.idempoten) {
      await exec
        .insert(coreUsersRoles)
        .values(nilai)
        .onConflictDoNothing(); // unique(id_user, id_role) — idempoten
      return;
    }
    await exec.insert(coreUsersRoles).values(nilai);
  }

  /** Hapus SELURUH assignment role user (semantik REPLACE assignRoles). */
  async deleteUserRolesByUser(exec: Db | Tx, userId: number): Promise<void> {
    await exec
      .delete(coreUsersRoles)
      .where(eq(coreUsersRoles.idCoreUsers, userId));
  }

  /**
   * Cabut SEMUA sesi aktif user (deaktivasi) — is_valid=false + revoked_at
   * untuk baris belum pernah di-revoke (verbatim setActive).
   */
  async cabutSesiAktif(exec: Db | Tx, userId: number): Promise<void> {
    await exec
      .update(coreSessions)
      .set({ isValid: false, revokedAt: new Date() })
      .where(
        and(
          eq(coreSessions.idCoreUsers, userId),
          eq(coreSessions.isValid, true),
          isNull(coreSessions.revokedAt),
        ),
      );
  }

  /** Tulis baris core_password_history (mask tampilan — bukan plaintext). */
  async insertPasswordHistory(
    exec: Db | Tx,
    nilai: PasswordHistoryBaru,
  ): Promise<void> {
    await exec.insert(corePasswordHistory).values(nilai);
  }
}
