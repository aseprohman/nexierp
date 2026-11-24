/**
 * UserOverridesRepository — SATU-SATUNYA pengguna schema Drizzle fitur IAM
 * USER-OVERRIDES v3 (`core_user_permissions` — pengecualian permission
 * per-USER berbasis PERMISSION/SET; baris unik (user, permission) untuk baris
 * hidup `deleted_at IS NULL`; `granted=false` = deny eksplisit; hapus =
 * SOFT DELETE) + mapper BARIS → VIEW `overrideToView` (kontrak VIEW =
 * `@nexierp/schemas` core/rbac.ts — userOverrideViewSchema).
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama (upsert/soft-delete + audit dalam SATU tx)
 * atau `this.db` untuk baca non-transaksi. Nilai INSERT/UPDATE (kolom bisnis
 * granted/expires/pemberi) dibangun service — query & row→View di sini.
 *
 * Sumber query: iam/user-overrides.service.ts (VERBATIM — alias
 * `granted_by_user_overrides`, join, onConflict target+targetWhere
 * `deleted_at is null` persis sumber). Invalidasi
 * `compiler.invalidateUser` adalah urusan service — bukan repo.
 */
import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  count,
  desc,
  eq,
  ilike,
  isNull,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import {
  buildPage,
  drizzlePageBounds,
  PageRequest,
  type Page,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import {
  corePermissions,
  coreUserPermissions,
  coreUsers,
} from "@/core/database/schema";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type { UserOverrideView } from "@nexierp/schemas";

import { iso, isoRequired } from "@/modules/core/shared/views";

/** Baris mentah core_user_permissions (dipakai service via type import). */
export type CoreUserPermissionsRow = typeof coreUserPermissions.$inferSelect;
/** Nilai insert core_user_permissions (dibangun service). */
export type CoreUserPermissionsBaru = typeof coreUserPermissions.$inferInsert;
/** Nilai upsert/soft-delete core_user_permissions (set parsial). */
export type CoreUserPermissionsSet = Partial<
  typeof coreUserPermissions.$inferInsert
>;

/** Alias core_users pemberi override (granted_by) — untuk LEFT JOIN nama. */
const grantedByUsers = alias(coreUsers, "granted_by_user_overrides");

/**
 * Baris flat hasil JOIN override (core_user_permissions × core_users ×
 * core_permissions × alias core_users pemberi) — input mapper
 * `overrideToView`. `permissionName` nullable (kolom legacy
 * core_permissions.name) — mapper kasih fallback `set#<id>`;
 * `grantedByName` nullable (LEFT JOIN pemberi). Disalin verbatim dari
 * rbac/rbac.views.ts.
 */
export interface OverrideJoinRow {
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

/** Kolom flat hasil JOIN override — bentuk `OverrideJoinRow` (mapper view). */
const overrideJoinColumns = {
  id: coreUserPermissions.id,
  userId: coreUserPermissions.idCoreUsers,
  userName: coreUsers.name,
  permissionId: coreUserPermissions.idCorePermissions,
  permissionName: corePermissions.name,
  granted: coreUserPermissions.granted,
  grantedByName: grantedByUsers.name,
  grantedAt: coreUserPermissions.grantedAt,
  expiresAt: coreUserPermissions.expiresAt,
} satisfies Record<keyof OverrideJoinRow, unknown>;

/** Kondisi baris HIDUP (deleted_at IS NULL) + filter pencarian nama SET. */
function liveRowsWhere(
  userId: number,
  search: string | undefined,
): SQL | undefined {
  return and(
    eq(coreUserPermissions.idCoreUsers, userId),
    isNull(coreUserPermissions.deletedAt),
    search ? ilike(corePermissions.name, `%${search}%`) : undefined,
  );
}

/**
 * overrideToView v3 — override per-user PER SET PERMISSION (ddl/52):
 * `moduleKey` = segmen pertama `permissionName` (setara
 * `split_part(name, '.', 1)` — dihitung di JS); waktu ISO-8601 offset.
 * Disalin verbatim dari rbac/rbac.views.ts.
 */
export function overrideToView(r: OverrideJoinRow): UserOverrideView {
  const permissionName = r.permissionName ?? `set#${r.permissionId}`;
  return {
    id: r.id,
    userId: r.userId,
    userName: r.userName,
    permissionId: r.permissionId,
    permissionName,
    moduleKey: permissionName.split(".")[0] ?? "",
    granted: r.granted,
    grantedByName: r.grantedByName,
    grantedAt: isoRequired(r.grantedAt),
    expiresAt: iso(r.expiresAt),
  };
}

@Injectable()
export class UserOverridesRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Baca — list paginated & baris join                               */
  /* ================================================================ */

  /**
   * Daftar override milik SATU user — paginated STD-04 (`PageRequest
   * .fromQuery` + whitelist sort) + filter opsional `search` (ILIKE nama SET
   * permission). Urut bawaan `granted_at desc, id desc` (terbaru dulu).
   */
  async list(
    exec: Db | Tx,
    params: {
      /** Raw query (page/limit/sort) — diparse STD-04. */
      query: unknown;
      /** WAJIB — sudah divalidasi controller (bilangan bulat >= 1). */
      userId: number;
      /** Filter ILIKE permissionName (nama SET). */
      search?: string;
    },
  ): Promise<Page<UserOverrideView>> {
    const req = PageRequest.fromQuery(params.query);
    const where = liveRowsWhere(params.userId, params.search);

    const bounds = drizzlePageBounds(req, {
      id: coreUserPermissions.id,
      granted_at: coreUserPermissions.grantedAt,
      created_at: coreUserPermissions.createdAt,
    });

    const [rows, totals] = await Promise.all([
      exec
        .select(overrideJoinColumns)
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
        .where(where)
        .orderBy(
          ...(bounds.orderBy.length > 0
            ? bounds.orderBy
            : [
                desc(coreUserPermissions.grantedAt),
                desc(coreUserPermissions.id),
              ]),
        )
        .limit(bounds.limit)
        .offset(bounds.offset),
      exec
        .select({ total: count() })
        .from(coreUserPermissions)
        .innerJoin(
          corePermissions,
          eq(corePermissions.id, coreUserPermissions.idCorePermissions),
        )
        .where(where),
    ]);

    const data = rows.map(overrideToView);
    return buildPage<UserOverrideView>(
      data,
      Number(totals[0]?.total ?? 0),
      req,
    );
  }

  /**
   * Baca ulang SATU baris override hidup berbentuk flat JOIN (setelah
   * upsert dijamin ada) — sumber view `UserOverrideView`. Null bila absen
   * (service yang melempar 404 SYS-404).
   */
  async findJoinRow(
    exec: Db | Tx,
    userId: number,
    permissionId: number,
  ): Promise<OverrideJoinRow | null> {
    const [row] = await exec
      .select(overrideJoinColumns)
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
          eq(coreUserPermissions.idCorePermissions, permissionId),
          isNull(coreUserPermissions.deletedAt),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  /* ================================================================ */
  /* Baca — validasi FK (user & SET permission wajib ada)             */
  /* ================================================================ */

  /** User target by id (404 SYS-404 oleh service) — null bila absen. */
  async findUserById(
    exec: Db | Tx,
    userId: number,
  ): Promise<{ id: number } | null> {
    const [targetUser] = await exec
      .select({ id: coreUsers.id })
      .from(coreUsers)
      .where(eq(coreUsers.id, userId))
      .limit(1);
    return targetUser ?? null;
  }

  /** SET permission by id ({id, name} — entityId audit) — null bila absen. */
  async findPermissionById(
    exec: Db | Tx,
    permissionId: number,
  ): Promise<{ id: number; name: string | null } | null> {
    const [permission] = await exec
      .select({ id: corePermissions.id, name: corePermissions.name })
      .from(corePermissions)
      .where(eq(corePermissions.id, permissionId))
      .limit(1);
    return permission ?? null;
  }

  /** Override HIDUP by id baris (baris PENUH — guard soft-delete + audit). */
  async findLiveById(
    exec: Db | Tx,
    id: number,
  ): Promise<CoreUserPermissionsRow | null> {
    const [row] = await exec
      .select()
      .from(coreUserPermissions)
      .where(
        and(
          eq(coreUserPermissions.id, id),
          isNull(coreUserPermissions.deletedAt),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  /* ================================================================ */
  /* Tulis — upsert & soft delete                                     */
  /* ================================================================ */

  /**
   * Upsert override (POST) — pasangan unik (user, permission) baris hidup:
   * baris lama di-UPDATE granted/expires/pemberi (INSERT ... ON CONFLICT ...
   * WHERE deleted_at IS NULL DO UPDATE). `values` & `set` dibangun service.
   */
  async upsertOverride(
    exec: Db | Tx,
    params: {
      /** Nilai insert baru (user, permission, granted, pemberi, waktu). */
      values: CoreUserPermissionsBaru;
      /** Nilai update baris hidup yang bentrok (set parsial). */
      set: CoreUserPermissionsSet;
    },
  ): Promise<void> {
    await exec
      .insert(coreUserPermissions)
      .values(params.values)
      // Unique partial (user, permission) WHERE deleted_at IS NULL —
      // upsert: keputusan baris hidup diperbarui, baris soft-delete tidak.
      .onConflictDoUpdate({
        target: [
          coreUserPermissions.idCoreUsers,
          coreUserPermissions.idCorePermissions,
        ],
        targetWhere: sql`deleted_at is null`,
        set: params.set,
      });
  }

  /** SOFT DELETE override by id (deleted_at + updated_at — set dibangun service). */
  async softDeleteById(
    exec: Db | Tx,
    id: number,
    set: CoreUserPermissionsSet,
  ): Promise<void> {
    await exec.update(coreUserPermissions).set(set).where(eq(coreUserPermissions.id, id));
  }
}
