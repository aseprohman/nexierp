/**
 * Service Pengguna (Sheet "Pengguna") — port `fetchUsers`, `fetchUserDetail`,
 * `createUser`, `setUserActive`, `resetUserPassword`, `unlockUser` dari
 * `apps/web/src/modules/system/mock/api.ts` ke MODEL RBAC v2:
 *
 *  - 1 user MULTI-ROLE — TIDAK ada kolom `core_users.id_core_roles`; semua
 *    role dipegang lewat junction `core_users_roles` (assigned_by = aktor JWT);
 *  - detail = roles + effectivePermissions dari
 *    `PermissionCompilerService.getUserPermissionSet` (union multi-role +
 *    override per-user, kode `{modul}.{fitur}.{method}`).
 *
 * Aturan mutasi (temuan P1 audit-backend-core §C):
 *  - SEMUA tulis di dalam `UnitOfWork.withTransaction` + `AuditService.append`
 *    pada transaksi yang sama — aktor dari JWT (`AuthenticatedUser`), BUKAN payload.
 *  - createUser tidak mengubah permission set role mana pun → cukup invalidate
 *    cache user baru (belum pernah di-cache).
 *
 * Query Drizzle milik UsersRepository (repositories/rbac) — service hanya
 * orkestrasi UoW + audit + compiler + PageRequest; mapper view (`userToView`,
 * `mfaToView`) dari repo; mapper kecil detail user (`sessionToView`,
 * `userRoleToView`) murni view assembly lokal; `overrideToView` diimpor dari
 * repo iam/user-overrides.
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import {
  DomainError,
  buildPage,
  drizzlePageBounds,
  PageRequest,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import { PermissionCompilerService } from "@/core/rbac";
import type { UserDetail, UserView } from "@nexierp/schemas";
import { DEFAULT_DEMO_PASSWORD } from "@/modules/core/types/rbac-types";

import { overrideToView } from "@/modules/core/repositories/iam/user-overrides.repository";
import {
  mfaToView,
  userToView,
  UsersRepository,
  USERS_SORT_COLUMNS,
  type RoleRow,
  type SessionRow,
  type UserRow,
  type UserRoleRow,
} from "@/modules/core/repositories/rbac/users.repository";
import {
  iso,
  isoRequired,
  mutationActor,
  parseIdParam,
  type MutationContext,
} from "@/modules/core/shared/views";

/** Password sementara yang mudah dibaca: Nxg-xxxx-xxxx (port mock api.ts:388). */
export function generateTemporaryPassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789"; // tanpa i,o,l,L (ambigu — spec forbids 0O1lI)
  const segment = () =>
    Array.from(
      { length: 4 },
      () => alphabet[Math.floor(Math.random() * alphabet.length)],
    ).join("");
  return `Nxg-${segment()}-${segment()}`;
}

/** sessionToView (core_sessions) — view assembly lokal detail user. */
function sessionToView(r: SessionRow) {
  return {
    id: r.id,
    userId: r.idCoreUsers,
    userName: r.userName,
    deviceKey: r.deviceKey,
    loginAt: isoRequired(r.loginAt),
    expiresAt: isoRequired(r.expiresAt),
    logoutAt: iso(r.logoutAt),
    revokedAt: iso(r.revokedAt),
    ipAddress: r.ipAddress,
    userAgent: r.userAgent,
    device: r.device,
    isValid: r.isValid,
  };
}

/** userRoleToView — penugasan role (junction core_users_roles) detail user. */
function userRoleToView(
  r: UserRoleRow,
  roles: Map<number, RoleRow>,
  users: Map<number, UserRow>,
) {
  return {
    userId: r.idCoreUsers,
    roleCode: roles.get(r.idCoreRoles)?.code ?? String(r.idCoreRoles),
    assignedBy:
      users.get(r.idCoreUsersAssignedBy)?.username ??
      String(r.idCoreUsersAssignedBy),
    assignedAt: isoRequired(r.assignedAt),
  };
}

@Injectable()
export class SystemUsersService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly compiler: PermissionCompilerService,
    private readonly repo: UsersRepository,
  ) {}

  /* -------------------------------------------------------------- */
  /* Baca                                                            */
  /* -------------------------------------------------------------- */

  /**
   * Daftar user berelasi (paginated + filter `q` atas username/name/email).
   * Port `fetchUsers` — urut username ASC (urutan mock); roles dari junction
   * core_users_roles (MULTI-ROLE, tanpa role primer).
   */
  async list(query: unknown) {
    const req = PageRequest.fromQuery(query);
    const q = req.filters["q"] ?? req.filters["query"] ?? req.filters["search"] ?? "";
    const roleCode = req.filters["role"] ?? undefined;
    const bounds = drizzlePageBounds(req, USERS_SORT_COLUMNS);

    const rows = await this.repo.listRows(this.db, {
      q,
      roleCode,
      limit: bounds.limit,
      offset: bounds.offset,
      orderBy: bounds.orderBy,
    });
    const total = await this.repo.countUsers(this.db, { q, roleCode });
    const rolesByUser = await this.repo.loadRolesOfUsers(
      this.db,
      rows.map((r) => r.id),
    );

    const data = rows.map((u) => userToView(u, rolesByUser.get(u.id) ?? []));
    return buildPage<UserView>(data, total, req);
  }

  /** Detail berelasi satu user — port `fetchUserDetail` (userDetailSchema v2). */
  async getDetail(userIdRaw: string): Promise<UserDetail> {
    const userId = parseIdParam(userIdRaw);
    const user = await this.findUser(userId);

    const [
      roleRows,
      userRows,
      assignRows,
      overrideRows,
      sessionRows,
      mfaRow,
    ] = await Promise.all([
      this.repo.listAllRoles(this.db),
      this.repo.listAllUsers(this.db),
      this.repo.listAssignmentsOfUser(this.db, userId),
      // Override per-user PER SET PERMISSION (ddl/52) — baris hidup saja
      // (deleted_at IS NULL), JOIN nama SET + nama user & pemberi.
      this.repo.listOverridesOfUser(this.db, userId),
      this.repo.listSessionsOfUser(this.db, userId),
      this.repo.muatMfaByUser(this.db, userId),
    ]);

    const roles = new Map(roleRows.map((r) => [r.id, r] as const));
    const users = new Map<number, UserRow>(
      userRows.map((u) => [u.id, u] as const),
    );

    // MULTI-ROLE: semua role junction user (urut code — deterministik).
    const heldRoles = assignRows
      .map((r) => roles.get(r.idCoreRoles))
      .filter((r): r is NonNullable<typeof r> => r != null)
      .sort((a, b) => a.code.localeCompare(b.code));

    // Izin dari Role (RBAC v2 SET-based) — nama SET yang dipegang user via
    // junction role-nya, status aktif, urut nama (deterministik).
    const rolePermissionNames = await this.repo.listRolePermissionNames(
      this.db,
      userId,
    );

    return {
      user: userToView(user, heldRoles),
      extraRoles: assignRows.map((r) => userRoleToView(r, roles, users)),
      // Izin dari Role — nama SET (badge tab Izin; bukan kode rute).
      rolePermissions: rolePermissionNames.map((n) => n ?? ""),
      // Permission efektif = union semua role + override (compiler v2).
      effectivePermissions: await this.compiler.getUserPermissionSet(userId),
      // Override per-user PER SET (ddl/52) — mapper view repo iam
      // (moduleKey = segmen pertama nama SET, dihitung di overrideToView).
      overrides: overrideRows.map(overrideToView),
      sessions: sessionRows
        .map(sessionToView)
        .sort((a, b) => b.loginAt.localeCompare(a.loginAt)),
      mfa: mfaRow ? mfaToView(mfaRow) : null,
    };
  }

  /* -------------------------------------------------------------- */
  /* Tulis                                                           */
  /* -------------------------------------------------------------- */

  /**
   * Buat user — port `createUser` (model v2): username unik (409 SYS-409),
   * roleIds tervalidasi (404 SYS-404) — SEMUA role ditulis ke junction
   * core_users_roles dengan assigned_by = aktor JWT. Password default demo
   * plaintext + must_change_password (hash argon2 ditulis core/auth
   * upgrade-on-login).
   */
  async create(
    input: {
      username: string;
      email?: string;
      fullName: string;
      department: string;
      roleIds: number[];
      isActive?: boolean;
    },
    ctx: MutationContext,
  ): Promise<UserView> {
    const uniqueRoleIds = [...new Set(input.roleIds)];
    return this.uow.withTransaction(async (tx) => {
      const dupe = await this.repo.cariIdByUsername(tx, input.username);
      if (dupe) {
        throw DomainError.conflict(
          `Username '${input.username}' sudah dipakai.`,
          "SYS-409",
        );
      }

      const roles = await this.repo.listRolesByIds(tx, uniqueRoleIds);
      if (roles.length !== uniqueRoleIds.length) {
        const found = new Set(roles.map((r) => r.id));
        const missing = uniqueRoleIds.filter((id) => !found.has(id));
        throw DomainError.notFound(
          `Role tidak ditemukan: ${missing.join(", ")}.`,
          "SYS-404",
        );
      }

      const now = new Date();
      const inserted = await this.repo.insert(tx, {
        username: input.username,
        // [SECURITY] plaintext sesuai mockup — core/auth meng-hash argon2
        // saat login pertama (upgrade-on-login); must_change_password=true
        // memaksa pergantian password sebelum dipakai.
        passwordHash: DEFAULT_DEMO_PASSWORD,
        name: input.fullName,
        email: input.email ?? "",
        department: input.department,
        isActive: input.isActive ?? true,
        passwordChangedAt: now,
        mustChangePassword: true,
      });

      await this.repo.insertUserRoles(
        tx,
        roles.map((role) => ({
          idCoreUsers: inserted.id,
          idCoreRoles: role.id,
          idCoreUsersAssignedBy: ctx.actor.id,
        })),
        { idempoten: true }, // unique(id_user, id_role) — idempoten
      );

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "user",
          entityId: String(inserted.id),
          action: "create",
          afterValue: {
            username: inserted.username,
            roles: roles.map((r) => r.code),
          },
          actor: mutationActor(ctx),
        },
      ]);

      return userToView(inserted, roles);
    });
  }

  /**
   * Aktifkan/nonaktifkan user — port `setUserActive`: deaktivasi mencabut
   * SEMUA sesi aktif (is_valid=false + revoked_at) dalam transaksi yang sama.
   */
  async setActive(
    userIdRaw: string,
    isActive: boolean,
    ctx: MutationContext,
  ): Promise<{ ok: true }> {
    const userId = parseIdParam(userIdRaw);
    await this.uow.withTransaction(async (tx) => {
      const user = await this.findUser(userId, tx);
      await this.repo.update(tx, userId, { isActive });
      if (!isActive) {
        await this.repo.cabutSesiAktif(tx, userId);
      }
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "user",
          entityId: String(userId),
          action: "update",
          beforeValue: { is_active: user.isActive },
          afterValue: { is_active: isActive },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
    });
    return { ok: true };
  }

  /**
   * Reset password — port `resetUserPassword` + penulisan riwayat:
   * generate password sementara `Nxg-xxxx-xxxx`, set must_change_password,
   * buka kunci, tulis baris `core_password_history`. Kolom history hanya
   * menyimpan MASK tampilan (ala seed mockup) — plaintext TIDAK disimpan
   * di history; `core_users.password_hash` plaintext sesuai mockup sampai
   * upgrade-on-login core/auth meng-hash-nya. Password dikembalikan SEKALI
   * ke admin dan tidak pernah masuk audit trail.
   */
  async resetPassword(
    userIdRaw: string,
    temporaryPassword: string | undefined,
    ctx: MutationContext,
  ): Promise<{ temporaryPassword: string }> {
    const userId = parseIdParam(userIdRaw);
    return this.uow.withTransaction(async (tx) => {
      const user = await this.findUser(userId, tx);
      const password = temporaryPassword ?? generateTemporaryPassword();
      await this.repo.update(tx, userId, {
        passwordHash: password, // [SECURITY] plaintext sementara — di-hash saat login pertama
        mustChangePassword: true,
        passwordChangedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });
      await this.repo.insertPasswordHistory(tx, {
        idCoreUsers: userId,
        userName: user.name,
        setAt: new Date(),
        maskedHash: `${password.slice(0, 4)}${"•".repeat(12)}`, // mask tampilan, bukan plaintext
      });
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "user",
          entityId: String(userId),
          action: "reset_password",
          // Password plaintext sengaja tidak dicatat di audit (port komentar mock).
          afterValue: { must_change_password: true },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
      return { temporaryPassword: password };
    });
  }

  /** Buka kunci user — port `unlockUser` (reset failed_login_attempts & locked_until). */
  /**
   * Assign MULTI-ROLE user — REPLACE junction core_users_roles (direktif v2:
   * role hanya via junction, tanpa kolom di core_users). Minimal 1 role.
   */
  async assignRoles(
    userIdRaw: string,
    roleIds: number[],
    ctx: MutationContext,
  ): Promise<{ roles: { code: string; role: string }[] }> {
    const userId = parseIdParam(userIdRaw);
    const uniqueRoleIds = [...new Set(roleIds)];
    if (uniqueRoleIds.length === 0) {
      throw DomainError.validation([
        {
          field: "roleIds",
          message:
            "Minimal satu role — user tanpa role tidak memiliki akses apa pun.",
        },
      ]);
    }
    return this.uow.withTransaction(async (tx) => {
      const user = await this.findUser(userId, tx);
      const roles = await this.repo.listRolesByIds(tx, uniqueRoleIds);
      if (roles.length !== uniqueRoleIds.length) {
        const found = new Set(roles.map((r) => r.id));
        const missing = uniqueRoleIds.filter((id) => !found.has(id));
        throw DomainError.notFound(
          `Role tidak ditemukan: ${missing.join(", ")}.`,
          "SYS-404",
        );
      }
      const before = await this.repo.listRoleCodesOfUser(tx, userId);

      await this.repo.deleteUserRolesByUser(tx, userId);
      await this.repo.insertUserRoles(
        tx,
        roles.map((r) => ({
          idCoreUsers: userId,
          idCoreRoles: r.id,
          idCoreUsersAssignedBy: ctx.actor.id,
        })),
      );
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "user_roles",
          entityId: user.username,
          action: "replace",
          beforeValue: { roles: before },
          afterValue: {
            roles: roles.map((r) => r.code),
            assigned_by: ctx.actor.username,
          },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
      this.compiler.invalidateUser(userId);
      return {
        roles: roles.map((r) => ({ code: r.code, role: r.role })),
      };
    });
  }

  async unlock(userIdRaw: string, ctx: MutationContext): Promise<{ ok: true }> {
    const userId = parseIdParam(userIdRaw);
    await this.uow.withTransaction(async (tx) => {
      const user = await this.findUser(userId, tx);
      await this.repo.update(tx, userId, {
        failedLoginAttempts: 0,
        lockedUntil: null,
      });
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "user",
          entityId: String(userId),
          action: "unlock",
          beforeValue: {
            failed: user.failedLoginAttempts,
            locked: iso(user.lockedUntil),
          },
          afterValue: { failed_attempts: 0, locked_until: null },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
    });
    return { ok: true };
  }

  /* -------------------------------------------------------------- */
  /* Internal                                                        */
  /* -------------------------------------------------------------- */

  /** Cari user by id — 404 SYS-404 bila tidak ada. */
  private async findUser(
    id: number,
    exec: Db | Tx = this.db,
  ): Promise<UserRow> {
    const user = await this.repo.muatById(exec, id);
    if (!user)
      throw DomainError.notFound(`User id ${id} tidak ditemukan.`, "SYS-404");
    return user;
  }
}
