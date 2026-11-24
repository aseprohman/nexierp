/**
 * Service Peran (Sheet "Peran & Izin Global") — port `fetchRoles`,
 * `fetchRolesPublic`, `createRole` ke MODEL RBAC v2.1 SET-based + endpoint
 * IAM baru: PATCH role, GET/PUT permission role (REPLACE grant
 * `core_role_permissions` BY SET id).
 *
 * Role adalah DATA (code unik, label = kolom `role`);
 * 1 user memegang BANYAK role via `core_users_roles`. Role menyandang SET
 * permission lewat junction `core_role_permissions` (unik pair) — PUT
 * permissions menggantikan SETELUMNYA (semantik REPLACE) lalu
 * `compiler.invalidateAll()` (set efektif semua user bisa berubah).
 * Batas tier fitur BUKAN milik role (max_app_mode dihapus — tier paket
 * akan diatur di tabel tenant).
 *
 * Sumber permission code = `core_routes.permission_code`: daftar code per
 * role dibaca DISTINCT via core_role_permissions → core_permissions_routes →
 * core_routes (ddl/21 — core_permissions TIDAK menyimpan code lagi).
 *
 * Query Drizzle milik RolesRepository (repositories/rbac) — service hanya
 * orkestrasi UoW + audit + compiler; mapper view (`roleToView`) dari repo.
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db } from "@/core/database/unit-of-work";
import { PermissionCompilerService } from "@/core/rbac";
import type { RoleView } from "@nexierp/schemas";

import {
  roleToView,
  RolesRepository,
  type RoleUbahSet,
} from "@/modules/core/repositories/rbac/roles.repository";
import {
  mutationActor,
  type MutationContext,
} from "@/modules/core/shared/views";

@Injectable()
export class SystemRolesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly compiler: PermissionCompilerService,
    private readonly repo: RolesRepository,
  ) {}

  /**
   * Daftar role + memberCount — port `fetchRoles`: anggota dihitung dari
   * junction core_users_roles (MULTI-ROLE — tanpa kolom role primer).
   */
  async list(): Promise<RoleView[]> {
    return this.repo.list(this.db);
  }

  /**
   * Versi ringkas untuk dropdown — port `fetchRolesPublic`. Respons tetap
   * memakai roleViewSchema (memberCount diisi) agar satu schema respons.
   */
  async listPublic(): Promise<RoleView[]> {
    return this.list();
  }

  /**
   * Buat role — port `createRole` (schema v2: code/role/description):
   * kode unik (409 SYS-409), is_system=false. Role baru TANPA permission
   * (diisi via PUT /:id/permissions) — tidak ada recompile di model v2.
   */
  async create(
    input: { code: string; role: string; description?: string },
    ctx: MutationContext,
  ): Promise<RoleView> {
    return this.uow.withTransaction(async (tx) => {
      const dupe = await this.repo.cariIdByCode(tx, input.code);
      if (dupe) {
        throw DomainError.conflict(
          `Kode role '${input.code}' sudah dipakai.`,
          "SYS-409",
        );
      }
      const inserted = await this.repo.insert(tx, {
        code: input.code,
        role: input.role,
        description: input.description ?? "",
        isSystem: false,
      });

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "role",
          entityId: inserted.code,
          action: "create",
          afterValue: { role: inserted.role },
          actor: mutationActor(ctx),
        },
      ]);
      return roleToView(inserted, 0);
    });
  }

  /**
   * Update role (PATCH /:id) — schema `updateRoleSchema` v2: label (`role`),
   * description. Kode role TIDAK bisa diubah (schema tidak membawanya —
   * natural key tetap). Perubahan tercatat di audit.
   */
  async update(
    idRaw: string,
    input: { role?: string; description?: string | null },
    ctx: MutationContext,
  ): Promise<RoleView> {
    const id = Number(idRaw);
    if (!Number.isInteger(id) || id < 1) {
      throw DomainError.validation([
        {
          field: "id",
          message: `Harus bilangan bulat >= 1 (diterima: ${idRaw}).`,
        },
      ]);
    }
    return this.uow.withTransaction(async (tx) => {
      const role = await this.repo.muatById(tx, id);
      if (!role)
        throw DomainError.notFound(`Role id ${id} tidak ditemukan.`, "SYS-404");

      const patch: RoleUbahSet = {
        updatedAt: new Date(),
      };
      if (input.role !== undefined) patch.role = input.role;
      if (input.description !== undefined)
        patch.description = input.description;

      const updated = await this.repo.update(tx, id, patch);

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "role",
          entityId: updated.code,
          action: "update",
          beforeValue: {
            role: role.role,
            description: role.description,
          },
          afterValue: {
            role: updated.role,
            description: updated.description,
          },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);

      // Perubahan label/deskripsi bukan bagian set permission — cache user tidak berubah.
      return roleToView(updated);
    });
  }

  /**
   * Permission milik role (GET /:id/permissions) — DISTINCT
   * `core_routes.permission_code` via grant SET role:
   * core_role_permissions → core_permissions_routes → core_routes (urut
   * code). Sumber code untuk grant editor frontend.
   */
  async getPermissions(idRaw: string): Promise<string[]> {
    const roleId = await this.resolveRoleId(idRaw);
    return this.repo.listPermissionCodes(this.db, roleId);
  }

  /**
   * Id SET permission yang di-grant role (GET /:id/permission-sets) — baca
   * langsung junction core_role_permissions (urut id). Sumber state checked
   * editor frontend: grant role = id SET, bukan code route.
   */
  async getPermissionSetIds(idRaw: string): Promise<number[]> {
    const roleId = await this.resolveRoleId(idRaw);
    return this.repo.listPermissionSetIds(this.db, roleId);
  }

  /**
   * REPLACE SET permission role (PUT /:id/permissions) — body
   * `{ permissionIds }` = id SET (core_permissions) pengganti SELURUH grant
   * role: hapus junction role tsb, sisipkan yang baru (id SET wajib ada —
   * 404 SYS-404). Audit mencatat before/after (permission code hasil resolve
   * junction). Setelah commit `compiler.invalidateAll()` — set efektif
   * SELURUH user berpotensi berubah (cache in-memory TTL).
   */
  async replacePermissions(
    idRaw: string,
    input: { permissionIds: number[] },
    ctx: MutationContext,
  ): Promise<{ granted: string[] }> {
    const roleId = await this.resolveRoleId(idRaw);
    const uniqueIds = [...new Set(input.permissionIds)];

    const granted = await this.uow.withTransaction(async (tx) => {
      const before = await this.repo.codesOfRoleGrants(tx, roleId);

      const targets =
        uniqueIds.length > 0
          ? await this.repo.listPermissionTargetsByIds(tx, uniqueIds)
          : [];
      if (targets.length !== uniqueIds.length) {
        const found = new Set(targets.map((t) => t.id));
        const missing = uniqueIds.filter((pid) => !found.has(pid));
        throw DomainError.notFound(
          `SET permission tidak ditemukan: ${missing.join(", ")}.`,
          "SYS-404",
        );
      }
      const ordered = uniqueIds
        .map((pid) => targets.find((t) => t.id === pid)!)
        .sort((a, b) =>
          (a.name ?? String(a.id)).localeCompare(b.name ?? String(b.id)),
        );

      // REPLACE: hapus grant lama role, tulis yang baru (unik pair idempoten).
      await this.repo.deleteGrantsByRole(tx, roleId);
      if (ordered.length > 0) {
        await this.repo.insertGrants(
          tx,
          ordered.map((t) => ({
            idCoreRoles: roleId,
            idCorePermissions: t.id,
          })),
        );
      }

      const after = await this.repo.codesOfRoleGrants(tx, roleId);

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "role_permission",
          entityId: String(roleId),
          action: "replace",
          beforeValue: { permissions: before },
          afterValue: { permissions: after },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
      return after;
    });

    // Presedensi v2: TIDAK ada tabel cache role — cukup buang cache user.
    this.compiler.invalidateAll();
    return { granted };
  }

  /** Resolve param id/kode → id role — 404 SYS-404 bila tidak ada. */
  async resolveRoleId(idOrCode: string): Promise<number> {
    const roleId = await this.repo.cariIdByRef(this.db, idOrCode);
    if (roleId === null) {
      throw DomainError.notFound(
        `Role '${idOrCode}' tidak ditemukan.`,
        "SYS-404",
      );
    }
    return roleId;
  }
}
