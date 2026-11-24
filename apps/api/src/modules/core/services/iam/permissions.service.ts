/**
 * Service IAM PERMISSIONS v2.1 — katalog SET permission `core_permissions`
 * (TANPA kolom code sejak ddl/21 — SATU SUMBER permission code =
 * `core_routes.permission_code`) + junction SET↔route
 * `core_permissions_routes`.
 *
 * SET = kumpulan route bernama (mis. "system.users"); route tersambung lewat
 * junction (PUT /:id/routes — semantik REPLACE, schema `assignRoutesSchema`).
 * Role menyandang SET via core_role_permissions. DELETE menolak SET yang
 * masih disandang role ATAU masih punya route (409).
 *
 * Query Drizzle didelegasikan ke PermissionsRepository (satu-satunya pengguna
 * schema); service mengurusi orkestrasi: validasi → `uow.withTransaction` →
 * repo + audit → mapping view (mapper `permissionToView` diekspor repo).
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import {
  PermissionsRepository,
  permissionToView,
  type CorePermissionsUbahSet,
} from "@/modules/core/repositories/iam/permissions.repository";
import {
  mutationActor,
  parseIdParam,
  type MutationContext,
} from "@/modules/core/shared/views";
import type { PatchPermissionInput } from "@/modules/core/types/permissions-types";
import type { ModuleKey, PermissionView } from "@nexierp/schemas";

@Injectable()
export class IamPermissionsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: PermissionsRepository,
  ) {}

  /** Daftar SET permission — paginated + filter `module` (key) & `status`. */
  async list(query: unknown) {
    return this.repo.list(this.db, query);
  }

  /**
   * Tambah SET permission — nama unik per modul (duplikat → 409 SYS-409;
   * unique index core_permissions_name_module_uk). moduleKey unknown →
   * 404 SYS-404; featuresFolder divalidasi bila dibawa. SET baru TANPA route
   * (diisi via PUT /:id/routes).
   */
  async create(
    input: {
      name: string;
      description?: string;
      moduleKey?: ModuleKey;
      featuresFolder?: string;
    },
    ctx: MutationContext,
  ): Promise<PermissionView> {
    return this.uow.withTransaction(async (tx) => {
      const ids = await this.resolveModuleRefs(
        tx,
        input.moduleKey,
        input.featuresFolder,
      );
      const dupe = await this.repo.findDuplicateByName(
        tx,
        input.name,
        ids.idCoreModules,
      );
      if (dupe) {
        throw DomainError.conflict(
          `Nama SET '${input.name}' sudah dipakai pada modul tsb.`,
          "SYS-409",
        );
      }
      const inserted = await this.repo.insertPermission(tx, {
        name: input.name,
        description: input.description ?? null,
        idCoreModules: ids.idCoreModules,
        idCoreModulesFeatures: ids.idCoreModulesFeatures,
        isSystem: false,
      });
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "iam_permission",
          entityId: String(inserted.id),
          action: "create",
          afterValue: { name: inserted.name },
          actor: mutationActor(ctx),
        },
      ]);
      return permissionToView(inserted, input.moduleKey ?? null, 0);
    });
  }

  /** Ubah SET permission — name/description/status/module/feature. */
  async update(
    idRaw: string,
    input: PatchPermissionInput,
    ctx: MutationContext,
  ): Promise<PermissionView> {
    const id = parseIdParam(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.findById(tx, id);
      if (!row)
        throw DomainError.notFound(
          `SET permission id ${id} tidak ditemukan.`,
          "SYS-404",
        );

      const patch: CorePermissionsUbahSet = {
        updatedAt: new Date(),
      };
      if (input.name !== undefined) patch.name = input.name;
      if (input.description !== undefined)
        patch.description = input.description;
      if (input.status !== undefined) patch.status = input.status;

      // module/featuresFolder: ganti modul dan/atau fitur pemilik SET.
      if (input.moduleKey !== undefined) {
        const ids = await this.resolveModuleRefs(
          tx,
          input.moduleKey ?? undefined,
          undefined,
        );
        patch.idCoreModules = ids.idCoreModules;
        patch.idCoreModulesFeatures = null; // ganti modul → fitur lama tidak relevan
      }
      if (input.featuresFolder !== undefined) {
        const ownerModule =
          input.moduleKey !== undefined
            ? input.moduleKey
            : await this.repo.findModuleKeyById(tx, row.idCoreModules);
        const ids = await this.resolveModuleRefs(
          tx,
          ownerModule ?? undefined,
          input.featuresFolder === null ? undefined : input.featuresFolder,
        );
        if (input.featuresFolder === null) {
          patch.idCoreModulesFeatures = null;
        } else {
          if (ids.idCoreModules == null || ids.idCoreModulesFeatures == null) {
            throw DomainError.notFound(
              `Fitur '${input.featuresFolder}' tidak ditemukan pada modul.`,
              "SYS-404",
            );
          }
          patch.idCoreModules = ids.idCoreModules;
          patch.idCoreModulesFeatures = ids.idCoreModulesFeatures;
        }
      }

      const updated = await this.repo.updatePermission(tx, id, patch);

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "iam_permission",
          entityId: String(id),
          action: "update",
          beforeValue: { name: row.name, status: row.status },
          afterValue: { name: updated.name, status: updated.status },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
      const moduleKey =
        updated.idCoreModules != null
          ? await this.repo.findModuleKeyById(tx, updated.idCoreModules)
          : null;
      const routeCount = await this.repo.countRoutesByPermission(tx, id);
      return permissionToView(updated, moduleKey, Number(routeCount));
    });
  }

  /** Hapus SET permission — 409 SYS-409 bila dipakai role atau masih punya route. */
  async remove(idRaw: string, ctx: MutationContext): Promise<{ ok: true }> {
    const id = parseIdParam(idRaw);
    await this.uow.withTransaction(async (tx) => {
      const row = await this.repo.findById(tx, id);
      if (!row)
        throw DomainError.notFound(
          `SET permission id ${id} tidak ditemukan.`,
          "SYS-404",
        );

      const roleUse = await this.repo.findRoleUsageId(tx, id);
      if (roleUse) {
        throw DomainError.conflict(
          `SET '${row.name ?? id}' masih disandang role — cabut dulu (PUT /system/roles/:id/permissions).`,
          "SYS-409",
        );
      }
      const routeUse = await this.repo.findRouteUsageId(tx, id);
      if (routeUse) {
        throw DomainError.conflict(
          `SET '${row.name ?? id}' masih terhubung route — lepas dulu (PUT /system/permissions/:id/routes).`,
          "SYS-409",
        );
      }

      await this.repo.deletePermissionById(tx, id);
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "iam_permission",
          entityId: String(id),
          action: "delete",
          beforeValue: { name: row.name, status: row.status },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
    });
    return { ok: true };
  }

  /**
   * REPLACE junction SET↔route (PUT /:id/routes) — body
   * `assignRoutesSchema` { routeIds }: hapus seluruh baris junction milik
   * SET, sisipkan routeIds (wajib ada → 404 SYS-404; array kosong = lepas
   * semua). Audit `iam_permission` action 'assign_routes'.
   */
  /**
   * Id route ter-junction ke SET ini (GET /:id/routes) — centangan awal
   * panel junction FE. Baca murni junction `core_permissions_routes`;
   * 404 SYS-404 bila SET tidak ada / sudah terhapus.
   */
  async findRouteIds(idRaw: string): Promise<number[]> {
    const id = parseIdParam(idRaw);
    const rows = await this.uow.withTransaction(async (tx) => {
      const perm = await this.repo.findIdById(tx, id);
      if (!perm)
        throw DomainError.notFound(
          `SET permission id ${id} tidak ditemukan.`,
          "SYS-404",
        );
      return this.repo.listRouteIdsByPermission(tx, id);
    });
    return rows.map((r) => r.idCoreRoutes).sort((a, b) => a - b);
  }

  async assignRoutes(
    idRaw: string,
    input: { routeIds: number[] },
    ctx: MutationContext,
  ): Promise<{ routeIds: number[] }> {
    const id = parseIdParam(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const perm = await this.repo.findById(tx, id);
      if (!perm)
        throw DomainError.notFound(
          `SET permission id ${id} tidak ditemukan.`,
          "SYS-404",
        );

      const before = await this.repo.listRouteIdsByPermission(tx, id);

      const uniqueIds = [...new Set(input.routeIds)];
      if (uniqueIds.length > 0) {
        const found = await this.repo.findExistingRouteIds(tx, uniqueIds);
        if (found.length !== uniqueIds.length) {
          const foundIds = new Set(found.map((f) => f.id));
          const missing = uniqueIds.filter((rid) => !foundIds.has(rid));
          throw DomainError.notFound(
            `Route tidak ditemukan: ${missing.join(", ")}.`,
            "SYS-404",
          );
        }
      }

      // REPLACE: hapus junction lama, tulis yang baru (unik pair — idempoten).
      await this.repo.deleteRoutesByPermission(tx, id);
      if (uniqueIds.length > 0) {
        await this.repo.insertPermissionRoutes(
          tx,
          uniqueIds.map((rid) => ({
            idCoreRoutes: rid,
            idCorePermissions: id,
          })),
        );
      }

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "iam_permission",
          entityId: perm.name ?? String(id),
          action: "assign_routes",
          beforeValue: { route_ids: before.map((b) => b.idCoreRoutes) },
          afterValue: { route_ids: uniqueIds },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
      return { routeIds: uniqueIds };
    });
  }

  /* -------------------------------------------------------------- */
  /* Internal                                                        */
  /* -------------------------------------------------------------- */

  /** Resolve moduleKey/featuresFolder → FK (null bila tidak dibawa). */
  private async resolveModuleRefs(
    exec: Db | Tx,
    moduleKey?: ModuleKey,
    featuresFolder?: string,
  ): Promise<{
    idCoreModules: number | null;
    idCoreModulesFeatures: number | null;
  }> {
    let idCoreModules: number | null = null;
    let idCoreModulesFeatures: number | null = null;

    if (moduleKey !== undefined) {
      const mod = await this.repo.findModuleIdByKey(exec, moduleKey);
      if (!mod)
        throw DomainError.notFound(
          `Modul '${moduleKey}' tidak ditemukan.`,
          "SYS-404",
        );
      idCoreModules = mod.id;
    }
    if (
      featuresFolder !== undefined &&
      featuresFolder !== null &&
      featuresFolder !== ""
    ) {
      if (idCoreModules == null) {
        throw DomainError.validation([
          {
            field: "featuresFolder",
            message: "featuresFolder wajib disertai moduleKey.",
          },
        ]);
      }
      const feat = await this.repo.findFeatureIdByModuleAndFolder(
        exec,
        idCoreModules,
        featuresFolder,
      );
      if (!feat) {
        throw DomainError.notFound(
          `Fitur '${featuresFolder}' tidak ditemukan pada modul.`,
          "SYS-404",
        );
      }
      idCoreModulesFeatures = feat.id;
    }
    return { idCoreModules, idCoreModulesFeatures };
  }
}
