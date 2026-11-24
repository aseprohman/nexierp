/**
 * Service IAM FEATURES — fitur per modul (`core_modules_features`) (RBAC v2).
 *
 * PATCH /:id mengubah `is_active` + mencatat aktor siklus:
 *  - aktifkan   → `id_core_users_activated` = aktor, `active_until` = now;
 *  - nonaktifkan → `id_core_users_deactivated` = aktor, `deactivated_from` = now.
 *
 * Query Drizzle didelegasikan ke FeaturesRepository (satu-satunya pengguna
 * schema); service mengurusi orkestrasi: validasi → `uow.withTransaction` →
 * repo + audit → mapping view (mapper `featureToView` diekspor repo). Filter
 * `module` list = penyaringan in-memory HASIL join — tetap di sini.
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db } from "@/core/database/unit-of-work";
import {
  FeaturesRepository,
  featureToView,
  type CoreModuleFeatureUbahSet,
} from "@/modules/core/repositories/iam/features.repository";
import {
  mutationActor,
  parseIdParam,
  type MutationContext,
} from "@/modules/core/shared/views";
import type { ModuleFeatureView } from "@nexierp/schemas";

@Injectable()
export class IamFeaturesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: FeaturesRepository,
  ) {}

  /** Daftar fitur (view moduleFeatureViewSchema) + filter `module` (key). */
  async list(query: unknown): Promise<ModuleFeatureView[]> {
    const req = query as Record<string, unknown> | undefined;
    const moduleKey = req?.["module"] ?? req?.["moduleKey"];

    const rows = await this.repo.listJoined(this.db);

    return rows
      .filter((r) => !moduleKey || r.moduleKey === moduleKey)
      .map((r) => featureToView(r.feature, r.moduleKey));
  }

  /**
   * Aktifkan/nonaktifkan fitur (PATCH /:id) — siklus aktif tercatat dengan
   * aktor (id_core_users_activated / deactivated). Status sama → no-op tanpa
   * audit (idempoten). Audit `iam_feature` severity warning.
   */
  async setActive(
    idRaw: string,
    isActive: boolean,
    ctx: MutationContext,
  ): Promise<ModuleFeatureView> {
    const id = parseIdParam(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.findJoinedById(tx, id);
      if (!row)
        throw DomainError.notFound(
          `Fitur id ${id} tidak ditemukan.`,
          "SYS-404",
        );
      if (row.feature.isActive === isActive) {
        return featureToView(row.feature, row.moduleKey);
      }

      const now = new Date();
      const patch: CoreModuleFeatureUbahSet = {
        updatedAt: now,
      };
      if (isActive) {
        patch.isActive = true;
        patch.idCoreUsersActivated = ctx.actor.id;
        patch.activeUntil = now;
        patch.deactivatedFrom = null;
      } else {
        patch.isActive = false;
        patch.idCoreUsersDeactivated = ctx.actor.id;
        patch.deactivatedFrom = now;
      }

      const updated = await this.repo.updateFeatureById(tx, id, patch);

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "iam_feature",
          entityId: String(id),
          action: isActive ? "activate" : "deactivate",
          beforeValue: { is_active: row.feature.isActive },
          afterValue: {
            is_active: isActive,
            module: row.moduleKey,
            features_folder: updated.featuresFolder,
          },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);

      return featureToView(updated, row.moduleKey);
    });
  }
}
