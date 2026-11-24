/**
 * MenusRepository — SATU-SATUNYA pengguna schema Drizzle fitur IAM MENUS
 * (tabel `core_menus` + junction `core_roles_menus`; join `core_roles` &
 * `core_modules` untuk validasi FK) + mapper BARIS → VIEW `menuToView`
 * (kontrak VIEW = `@nexierp/schemas` core/iam.ts — menuSchema).
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama (create/update/remove/assign + audit dalam
 * SATU tx) atau `this.db` untuk baca non-transaksi. Nilai INSERT/UPDATE
 * (kolom bisnis) dibangun service — query & row→View di sini.
 *
 * Sumber query: iam/menus.service.ts (VERBATIM — tabel, operator drizzle,
 * where, order, onConflict persis sumber). Pohon menu (`listTree`) murni
 * penyusunan in-memory — tetap di service, bukan query.
 */
import { Inject, Injectable } from "@nestjs/common";
import { asc, eq, inArray } from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import {
  coreMenus,
  coreModules,
  coreModuleKey,
  coreRoles,
  coreRolesMenus,
} from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type { Menu } from "@nexierp/schemas";

/** Baris mentah core_menus (dipakai service via type import). */
export type CoreMenusRow = typeof coreMenus.$inferSelect;
/** Nilai insert core_menus (dibangun service). */
export type CoreMenusBaru = typeof coreMenus.$inferInsert;
/** Nilai update core_menus (dibangun service — set parsial). */
export type CoreMenusUbahSet = Partial<typeof coreMenus.$inferInsert>;
/** Nilai insert junction core_roles_menus (REPLACE per role). */
export type CoreRolesMenusBaru = typeof coreRolesMenus.$inferInsert;

/**
 * menuToView — baris core_menus (menuSchema; kolom `class` tidak
 * dipublikasikan). Disalin verbatim dari rbac/rbac.views.ts.
 */
export function menuToView(m: CoreMenusRow) {
  return {
    id: m.id,
    text: m.text,
    urlPath: m.urlPath,
    order: m.orderIndex,
    parent: m.parent,
    icon: m.icon,
    externalHref: m.externalHref,
    idCoreModules: m.idCoreModules ?? null,
  };
}

@Injectable()
export class MenusRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Baca — menu                                                      */
  /* ================================================================ */

  /** Daftar menu FLAT — urut (parent NULLS dulu), order, id (port nav mock).
   *  `moduleKey` opsional — hanya menu milik modul tsb (JOIN core_modules.key). */
  async listFlat(exec: Db | Tx, moduleKey?: string): Promise<Menu[]> {
    const base = exec
      .select({ menu: coreMenus })
      .from(coreMenus)
      .leftJoin(coreModules, eq(coreMenus.idCoreModules, coreModules.id));
    const ordered = [
      asc(coreMenus.parent),
      asc(coreMenus.orderIndex),
      asc(coreMenus.id),
    ] as const;
    const rows = moduleKey
      ? await base
          .where(
            eq(
              coreModules.key,
              moduleKey as (typeof coreModuleKey.enumValues)[number],
            ),
          )
          .orderBy(...ordered)
      : await base.orderBy(...ordered);
    return rows.map((r) => menuToView(r.menu));
  }

  /** Menu by id (baris PENUH — audit beforeValue) — null bila tidak ada. */
  async findById(exec: Db | Tx, id: number): Promise<CoreMenusRow | null> {
    const [row] = await exec
      .select()
      .from(coreMenus)
      .where(eq(coreMenus.id, id))
      .limit(1);
    return row ?? null;
  }

  /** Id menu parent by id (ensureMenuExists) — null bila tidak ada. */
  async findIdById(exec: Db | Tx, id: number): Promise<{ id: number } | null> {
    const [row] = await exec
      .select({ id: coreMenus.id })
      .from(coreMenus)
      .where(eq(coreMenus.id, id))
      .limit(1);
    return row ?? null;
  }

  /** Id modul by id (ensureModuleExists — modul pemilik menu) — null bila absen. */
  async findModuleIdById(
    exec: Db | Tx,
    id: number,
  ): Promise<{ id: number } | null> {
    const [row] = await exec
      .select({ id: coreModules.id })
      .from(coreModules)
      .where(eq(coreModules.id, id))
      .limit(1);
    return row ?? null;
  }

  /**
   * Peta parent seluruh menu (tabel kecil) — satu query muat semuanya;
   * accessor sinkron untuk helper murni anti-siklus (apakahParentKeturunan).
   */
  async listParentPairs(
    exec: Db | Tx,
  ): Promise<{ id: number; parent: number | null }[]> {
    return exec
      .select({ id: coreMenus.id, parent: coreMenus.parent })
      .from(coreMenus);
  }

  /** Id menu milik SATU role (junction core_roles_menus) — untuk menu-builder. */
  async listMenuIdsByRole(
    exec: Db | Tx,
    roleId: number,
  ): Promise<{ idCoreMenus: number }[]> {
    return exec
      .select({ idCoreMenus: coreRolesMenus.idCoreMenus })
      .from(coreRolesMenus)
      .where(eq(coreRolesMenus.idCoreRoles, roleId));
  }

  /* ================================================================ */
  /* Baca — validasi assign (role & keberadaan menu)                  */
  /* ================================================================ */

  /** Role by id ({id, code} — entityId audit assign_roles) — null bila absen. */
  async findRoleById(
    exec: Db | Tx,
    roleId: number,
  ): Promise<{ id: number; code: string } | null> {
    const [role] = await exec
      .select({ id: coreRoles.id, code: coreRoles.code })
      .from(coreRoles)
      .where(eq(coreRoles.id, roleId))
      .limit(1);
    return role ?? null;
  }

  /** Id role by id (ensure role ada) — null bila tidak ada. */
  async findRoleIdById(
    exec: Db | Tx,
    roleId: number,
  ): Promise<{ id: number } | null> {
    const [role] = await exec
      .select({ id: coreRoles.id })
      .from(coreRoles)
      .where(eq(coreRoles.id, roleId))
      .limit(1);
    return role ?? null;
  }

  /** Menu id yang ada di antara kandidat (validasi menuIds assign) — verbatim. */
  async findExistingMenuIds(
    exec: Db | Tx,
    ids: number[],
  ): Promise<{ id: number }[]> {
    return exec
      .select({ id: coreMenus.id })
      .from(coreMenus)
      .where(inArray(coreMenus.id, ids));
  }

  /** Junction role↔menu masih memegang menu ini? (DELETE guard RESTRICT). */
  async findRoleUsageId(
    exec: Db | Tx,
    menuId: number,
  ): Promise<{ id: number } | null> {
    const [used] = await exec
      .select({ id: coreRolesMenus.id })
      .from(coreRolesMenus)
      .where(eq(coreRolesMenus.idCoreMenus, menuId))
      .limit(1);
    return used ?? null;
  }

  /* ================================================================ */
  /* Tulis — menu & junction                                          */
  /* ================================================================ */

  /** Insert menu → baris lengkap (audit + view oleh service). */
  async insertMenu(exec: Db | Tx, nilai: CoreMenusBaru): Promise<CoreMenusRow> {
    const [inserted] = await exec.insert(coreMenus).values(nilai).returning();
    return inserted;
  }

  /** Update menu by id — set dibangun pemanggil → baris terbaru. */
  async updateMenu(
    exec: Db | Tx,
    id: number,
    set: CoreMenusUbahSet,
  ): Promise<CoreMenusRow> {
    const [updated] = await exec
      .update(coreMenus)
      .set(set)
      .where(eq(coreMenus.id, id))
      .returning();
    return updated;
  }

  /** Hapus menu fisik by id — child ikut (FK parent CASCADE). */
  async deleteMenuById(exec: Db | Tx, id: number): Promise<void> {
    await exec.delete(coreMenus).where(eq(coreMenus.id, id));
  }

  /**
   * REPLACE junction role ↔ menu: hapus seluruh baris junction milik role
   * (semantik PUT /menus/:id/roles — kosong = bersih).
   */
  async deleteMenusByRole(exec: Db | Tx, roleId: number): Promise<void> {
    await exec
      .delete(coreRolesMenus)
      .where(eq(coreRolesMenus.idCoreRoles, roleId));
  }

  /** Sisip pasangan junction role↔menu — unik pair, idempoten (DO NOTHING). */
  async insertRoleMenus(
    exec: Db | Tx,
    nilai: CoreRolesMenusBaru[],
  ): Promise<void> {
    await exec.insert(coreRolesMenus).values(nilai).onConflictDoNothing();
  }
}
