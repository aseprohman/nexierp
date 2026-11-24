/**
 * Service IAM USER-OVERRIDES v3 — pengecualian permission per-USER berbasis
 * PERMISSION (SET). `core_user_permissions` granularitasnya PER SET
 * (ddl/52 — bukan per-route lagi): baris unik (user, permission) untuk baris
 * hidup (`deleted_at IS NULL` — unique partial); `granted=false` = deny
 * eksplisit (menang atas grant role); `expires_at` null = permanen.
 *
 * Hapus = SOFT DELETE (`deleted_at`) — jejak baris dipertahankan untuk
 * audit. Semua mutasi → audit (`user_permission`) +
 * `compiler.invalidateUser(userId)` (set efektif user berubah seketika —
 * invalidasi memancar event socket `rbac.changed`).
 *
 * Query Drizzle didelegasikan ke UserOverridesRepository (satu-satunya
 * pengguna schema); service mengurusi orkestrasi: validasi →
 * `uow.withTransaction` → repo + audit → invalidate → mapping view (mapper
 * `overrideToView` diekspor repo). Invalidasi compiler tetap di sini.
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DB } from "@/core/database/database-tokens";
import { DomainError, type Page } from "@/core/common";
import { UnitOfWork, type Db } from "@/core/database/unit-of-work";
import { PermissionCompilerService } from "@/core/rbac";
import {
  UserOverridesRepository,
  overrideToView,
} from "@/modules/core/repositories/iam/user-overrides.repository";
import {
  mutationActor,
  type MutationContext,
} from "@/modules/core/shared/views";
import type { UserOverrideBuat, UserOverrideView } from "@nexierp/schemas";

@Injectable()
export class IamUserOverridesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly compiler: PermissionCompilerService,
    private readonly repo: UserOverridesRepository,
  ) {}

  /**
   * Daftar override milik SATU user — paginated STD-04 (`PageRequest
   * .fromQuery` + whitelist sort) + filter opsional `search` (ILIKE nama SET
   * permission). Urut bawaan `granted_at desc, id desc` (terbaru dulu).
   */
  async list(params: {
    /** Raw query (page/limit/sort) — diparse STD-04. */
    query: unknown;
    /** WAJIB — sudah divalidasi controller (bilangan bulat >= 1). */
    userId: number;
    /** Filter ILIKE permissionName (nama SET). */
    search?: string;
  }): Promise<Page<UserOverrideView>> {
    return this.repo.list(this.db, params);
  }

  /**
   * Tambah/upsert override (POST) — pasangan unik (user, permission) baris
   * hidup: baris lama di-UPDATE granted/expires/pemberi (INSERT ... ON
   * CONFLICT ... WHERE deleted_at IS NULL DO UPDATE). User/permission tidak
   * dikenal → 404 SYS-404. Audit `upsert` (before null / after view) +
   * `compiler.invalidateUser`.
   */
  async create(
    dto: UserOverrideBuat,
    ctx: MutationContext,
  ): Promise<UserOverrideView> {
    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    const view = await this.uow.withTransaction(async (tx) => {
      const targetUser = await this.repo.findUserById(tx, dto.userId);
      if (!targetUser) {
        throw DomainError.notFound(
          `User id ${dto.userId} tidak ditemukan.`,
          "SYS-404",
        );
      }

      const permission = await this.repo.findPermissionById(
        tx,
        dto.permissionId,
      );
      if (!permission) {
        throw DomainError.notFound(
          `SET permission id ${dto.permissionId} tidak ditemukan.`,
          "SYS-404",
        );
      }

      await this.repo.upsertOverride(tx, {
        values: {
          idCoreUsers: dto.userId,
          idCorePermissions: dto.permissionId,
          granted: dto.granted,
          idCoreUsersGrantedBy: ctx.actor.id,
          grantedAt: new Date(),
          expiresAt,
        },
        // Unique partial (user, permission) WHERE deleted_at IS NULL —
        // upsert: keputusan baris hidup diperbarui, baris soft-delete tidak.
        set: {
          granted: dto.granted,
          expiresAt,
          idCoreUsersGrantedBy: ctx.actor.id,
          grantedAt: new Date(),
          updatedAt: new Date(),
        },
      });

      const flat = await this.repo.findJoinRow(tx, dto.userId, dto.permissionId);
      if (!flat) {
        throw DomainError.notFound(
          `Override user ${dto.userId} × permission ${dto.permissionId} tidak ditemukan setelah upsert.`,
          "SYS-404",
        );
      }
      const view = overrideToView(flat);

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "user_permission",
          entityId: `${dto.userId}/${permission.name ?? `set#${permission.id}`}`,
          action: "upsert",
          afterValue: view,
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
      return view;
    });

    this.compiler.invalidateUser(dto.userId);
    return view;
  }

  /**
   * Hapus override by id baris (DELETE /:id) — SOFT DELETE (deleted_at +
   * updated_at); baris sudah terhapus/tidak ada → 404 SYS-404. Audit
   * `delete` + `compiler.invalidateUser`.
   */
  async remove(id: number, ctx: MutationContext): Promise<{ ok: true }> {
    await this.uow.withTransaction(async (tx) => {
      const row = await this.repo.findLiveById(tx, id);
      if (!row) {
        throw DomainError.notFound(
          `Override permission id ${id} tidak ditemukan.`,
          "SYS-404",
        );
      }

      await this.repo.softDeleteById(tx, id, {
        deletedAt: new Date(),
        updatedAt: new Date(),
      });

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "user_permission",
          entityId: `${row.idCoreUsers}/permission#${row.idCorePermissions}`,
          action: "delete",
          beforeValue: {
            granted: row.granted,
            expires_at: row.expiresAt?.toISOString() ?? null,
          },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
      this.compiler.invalidateUser(row.idCoreUsers);
    });
    return { ok: true };
  }
}
