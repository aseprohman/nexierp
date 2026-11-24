/**
 * Service IAM MENUS — menu tree data-driven (`core_menus`) + junction
 * `core_roles_menus` (RBAC v2: nav per-role, dibaca AuthService.me()).
 *
 * DELETE menolak menu yang masih dipegang role (junction core_roles_menus
 * FK RESTRICT → 409); child menu ikut terhapus (FK parent CASCADE).
 * PUT /:id/roles mengganti SETELUMNYA menu milik SATU role (semantik REPLACE,
 * schema `assignMenusSchema`) lalu `compiler.invalidateAll()` — nav /auth/me
 * dibaca langsung dari DB, invalidasi menjaga konteks sesi tetap konsisten.
 *
 * Query Drizzle didelegasikan ke MenusRepository (satu-satunya pengguna
 * schema `core_menus`/`core_roles_menus`); service mengurusi orkestrasi:
 * validasi → `uow.withTransaction` → repo + audit → invalidate → mapping
 * view (mapper `menuToView` diekspor repo). Penyusunan pohon `listTree`
 * murni in-memory — tetap di sini.
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import { PermissionCompilerService } from "@/core/rbac";
import { apakahParentKeturunan } from "@/modules/core/domain/menu-rules";
import {
  MenusRepository,
  menuToView,
  type CoreMenusUbahSet,
} from "@/modules/core/repositories/iam/menus.repository";
import {
  mutationActor,
  parseIdParam,
  type MutationContext,
} from "@/modules/core/shared/views";
import type { MenuInput } from "@/modules/core/types/menus-types";
import type { Menu, MenuTreeNode } from "@nexierp/schemas";

@Injectable()
export class IamMenusService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly compiler: PermissionCompilerService,
    private readonly repo: MenusRepository,
  ) {}

  /** Daftar menu FLAT — urut (parent NULLS dulu), order, id (port nav mock).
   *  `moduleKey` opsional — hanya menu milik modul tsb (JOIN core_modules.key). */
  async listFlat(moduleKey?: string): Promise<Menu[]> {
    return this.repo.listFlat(this.db, moduleKey);
  }

  /** Daftar menu bertingkat (`?tree=1`) — parent → children (bentuk menuTreeNodeSchema).
   *  `moduleKey` opsional; child yang parentnya ter-filter keluar naik jadi root. */
  async listTree(moduleKey?: string): Promise<MenuTreeNode[]> {
    const flat = await this.listFlat(moduleKey);
    const byId = new Map<number, MenuTreeNode>();
    const roots: MenuTreeNode[] = [];
    for (const m of flat) {
      byId.set(m.id, {
        id: m.id,
        text: m.text,
        urlPath: m.urlPath,
        order: m.order,
        icon: m.icon,
        externalHref: m.externalHref,
        idCoreModules: m.idCoreModules,
        children: [],
      });
    }
    for (const m of flat) {
      const node = byId.get(m.id)!;
      if (m.parent != null && byId.has(m.parent)) {
        byId.get(m.parent)!.children.push(node);
      } else {
        roots.push(node); // parent tidak ada / null / di luar filter modul
      }
    }
    return roots;
  }

  /** Tambah menu — parent & modul wajib ada bila diisi (404 SYS-404); audit `iam_menu`. */
  async create(input: MenuInput, ctx: MutationContext): Promise<Menu> {
    return this.uow.withTransaction(async (tx) => {
      if (input.parent != null) {
        await this.ensureMenuExists(tx, input.parent);
      }
      if (input.idCoreModules != null) {
        await this.ensureModuleExists(tx, input.idCoreModules);
      }
      const inserted = await this.repo.insertMenu(tx, {
        text: input.text,
        urlPath: input.urlPath ?? null,
        parent: input.parent ?? null,
        orderIndex: input.order ?? null,
        cssClass: input.cssClass ?? null,
        icon: input.icon ?? null,
        externalHref: input.externalHref ?? null,
        idCoreModules: input.idCoreModules ?? null,
      });
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "iam_menu",
          entityId: String(inserted.id),
          action: "create",
          afterValue: {
            text: inserted.text,
            url_path: inserted.urlPath,
            parent: inserted.parent,
          },
          actor: mutationActor(ctx),
        },
      ]);
      return menuToView(inserted);
    });
  }

  /** Ubah menu — semua field opsional; parent divalidasi + anti-self-parent. */
  async update(
    idRaw: string,
    input: Partial<MenuInput>,
    ctx: MutationContext,
  ): Promise<Menu> {
    const id = parseIdParam(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.findById(tx, id);
      if (!row)
        throw DomainError.notFound(`Menu id ${id} tidak ditemukan.`, "SYS-404");

      const patch: CoreMenusUbahSet = {
        updatedAt: new Date(),
      };
      if (input.text !== undefined) patch.text = input.text;
      if (input.urlPath !== undefined) patch.urlPath = input.urlPath;
      if (input.order !== undefined) patch.orderIndex = input.order;
      if (input.cssClass !== undefined) patch.cssClass = input.cssClass;
      if (input.icon !== undefined) patch.icon = input.icon;
      if (input.externalHref !== undefined)
        patch.externalHref = input.externalHref;
      if (input.idCoreModules !== undefined) {
        if (input.idCoreModules != null) {
          await this.ensureModuleExists(tx, input.idCoreModules);
        }
        patch.idCoreModules = input.idCoreModules;
      }
      if (input.parent !== undefined) {
        if (input.parent === id) {
          throw DomainError.validation([
            {
              field: "parent",
              message: "Menu tidak boleh menjadi parent dirinya sendiri.",
            },
          ]);
        }
        if (input.parent != null) {
          await this.ensureMenuExists(tx, input.parent);
          // Anti-siklus non-trivial — parent tidak boleh keturunan sendiri
          // (guard FE saja tidak cukup: API wajib menegakkan sendiri).
          // Satu query muat peta parent seluruh menu (tabel kecil) —
          // accessor sinkron untuk helper murni.
          const petaParent = new Map<number, number | null>(
            (
              await this.repo.listParentPairs(tx)
            ).map((r) => [r.id, r.parent]),
          );
          const siklus = apakahParentKeturunan(
            (mid) => petaParent.get(mid) ?? null,
            id,
            input.parent,
          );
          if (siklus) {
            throw DomainError.validation([
              {
                field: "parent",
                message:
                  "Parent tidak boleh turunan menu itu sendiri (membuat siklus).",
              },
            ]);
          }
        }
        patch.parent = input.parent;
      }

      const updated = await this.repo.updateMenu(tx, id, patch);

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "iam_menu",
          entityId: String(id),
          action: "update",
          beforeValue: {
            text: row.text,
            url_path: row.urlPath,
            parent: row.parent,
          },
          afterValue: {
            text: updated.text,
            url_path: updated.urlPath,
            parent: updated.parent,
          },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
      return menuToView(updated);
    });
  }

  /** Hapus menu — 409 SYS-409 bila masih dipegang role (junction RESTRICT). */
  async remove(idRaw: string, ctx: MutationContext): Promise<{ ok: true }> {
    const id = parseIdParam(idRaw);
    await this.uow.withTransaction(async (tx) => {
      const row = await this.repo.findById(tx, id);
      if (!row)
        throw DomainError.notFound(`Menu id ${id} tidak ditemukan.`, "SYS-404");

      const used = await this.repo.findRoleUsageId(tx, id);
      if (used) {
        throw DomainError.conflict(
          `Menu '${row.text}' masih dipegang role — lepas dulu (PUT /system/menus/:id/roles).`,
          "SYS-409",
        );
      }

      await this.repo.deleteMenuById(tx, id); // child ikut (CASCADE)
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "iam_menu",
          entityId: String(id),
          action: "delete",
          beforeValue: {
            text: row.text,
            url_path: row.urlPath,
            parent: row.parent,
          },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
    });
    return { ok: true };
  }

  /**
   * REPLACE menu milik SATU role (PUT /menus/:roleId/roles — schema
   * `assignMenusSchema` { roleId, menuIds}): hapus junction role tsb,
   * sisipkan menuIds (menu wajib ada → 404 SYS-404; kosong = bersih).
   * Setelah commit `compiler.invalidateAll()` — set efektif + sesi berubah.
   *
   * Deviasi tercatat: path `:id` = id ROLE (REPLACE junction per role sesuai
   * bentuk schema); body.roleId wajib sama dengan path (400 bila beda).
   */
  async assignMenusToRole(
    idRaw: string,
    input: { roleId: number; menuIds: number[] },
    ctx: MutationContext,
  ): Promise<{ menuIds: number[] }> {
    const roleId = parseIdParam(idRaw, "id");
    if (input.roleId !== roleId) {
      throw DomainError.validation([
        {
          field: "roleId",
          message: `roleId body (${input.roleId}) harus sama dengan id di path (${roleId}).`,
        },
      ]);
    }
    const assigned = await this.uow.withTransaction(async (tx) => {
      const role = await this.repo.findRoleById(tx, roleId);
      if (!role)
        throw DomainError.notFound(
          `Role id ${roleId} tidak ditemukan.`,
          "SYS-404",
        );

      const before = await this.repo.listMenuIdsByRole(tx, roleId);

      const uniqueIds = [...new Set(input.menuIds)];
      if (uniqueIds.length > 0) {
        const found = await this.repo.findExistingMenuIds(tx, uniqueIds);
        if (found.length !== uniqueIds.length) {
          const foundSet = new Set(found.map((f) => f.id));
          const missing = uniqueIds.filter((mid) => !foundSet.has(mid));
          throw DomainError.notFound(
            `Menu tidak ditemukan: ${missing.join(", ")}.`,
            "SYS-404",
          );
        }
      }

      // REPLACE junction role ↔ menu.
      await this.repo.deleteMenusByRole(tx, roleId);
      if (uniqueIds.length > 0) {
        await this.repo.insertRoleMenus(
          tx,
          uniqueIds.map((mid) => ({ idCoreMenus: mid, idCoreRoles: roleId })),
        );
      }

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "iam_menu",
          entityId: role.code,
          action: "assign_roles",
          beforeValue: { menu_ids: before.map((b) => b.idCoreMenus) },
          afterValue: { menu_ids: uniqueIds },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
      return uniqueIds;
    });

    // Sesi /auth/me membaca menu via JOIN junction — buang cache permission
    // supaya klien mendapat konteks konsisten setelah mutasi nav.
    this.compiler.invalidateAll();
    return { menuIds: assigned };
  }

  /**
   * Id menu milik SATU role (GET /system/roles/:roleId/menus/ids) — baca
   * junction `core_roles_menus` tanpa memuat baris menu; role wajib ada
   * (404 SYS-404). Dipakai UI menu-builder untuk menyemai centangan per role.
   */
  async findMenuIdsByRole(idRaw: string): Promise<number[]> {
    const roleId = parseIdParam(idRaw, "id");
    const rows = await this.uow.withTransaction(async (tx) => {
      const role = await this.repo.findRoleIdById(tx, roleId);
      if (!role)
        throw DomainError.notFound(
          `Role id ${roleId} tidak ditemukan.`,
          "SYS-404",
        );
      return this.repo.listMenuIdsByRole(tx, roleId);
    });
    return rows.map((r) => r.idCoreMenus).sort((a, b) => a - b);
  }

  /* -------------------------------------------------------------- */
  /* Internal                                                        */
  /* -------------------------------------------------------------- */

  private async ensureMenuExists(exec: Db | Tx, id: number): Promise<void> {
    const row = await this.repo.findIdById(exec, id);
    if (!row)
      throw DomainError.notFound(
        `Menu parent id ${id} tidak ditemukan.`,
        "SYS-404",
      );
  }

  /** Modul pemilik menu wajib ada bila diisi (mirip ensureMenuExists). */
  private async ensureModuleExists(exec: Db | Tx, id: number): Promise<void> {
    const row = await this.repo.findModuleIdById(exec, id);
    if (!row)
      throw DomainError.notFound(`Modul id ${id} tidak ditemukan.`, "SYS-404");
  }
}
