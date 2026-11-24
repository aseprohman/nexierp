/**
 * FeaturesRepository — SATU-SATUNYA pengguna schema Drizzle fitur IAM
 * FEATURES (fitur per modul `core_modules_features` — RBAC v2; join
 * `core_modules` untuk key) + mapper BARIS → VIEW `featureToView`
 * (kontrak VIEW = `@nexierp/schemas` core/iam.ts — moduleFeatureViewSchema).
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama (setActive + audit dalam SATU tx) atau
 * `this.db` untuk baca non-transaksi. Nilai UPDATE (kolom siklus aktif
 * id_core_users_activated/deactivated + cap waktu) dibangun service — query
 * & row→View di sini.
 *
 * Sumber query: iam/features.service.ts (VERBATIM — tabel, operator drizzle,
 * join, order persis sumber). Filter `module` list = penyaringan in-memory
 * HASIL join — tetap di service, bukan query.
 */
import { Inject, Injectable } from "@nestjs/common";
import { asc, eq } from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import { coreModules, coreModulesFeatures } from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type { ModuleKey } from "@nexierp/schemas";

/** Baris mentah core_modules_features (dipakai service via type import). */
export type CoreModuleFeatureRow = typeof coreModulesFeatures.$inferSelect;
/** Nilai update core_modules_features (dibangun service — set parsial). */
export type CoreModuleFeatureUbahSet = Partial<
  typeof coreModulesFeatures.$inferInsert
>;

/** Baris join fitur + key modul pemiliknya — input mapper `featureToView`. */
export interface FeatureJoinRow {
  feature: CoreModuleFeatureRow;
  moduleKey: ModuleKey;
}

/**
 * featureToView — baris core_modules_features + moduleKey. Disalin verbatim
 * dari rbac/rbac.views.ts.
 */
export function featureToView(f: CoreModuleFeatureRow, moduleKey: ModuleKey) {
  return {
    id: f.id,
    moduleKey,
    featuresFolder: f.featuresFolder,
    isActive: f.isActive,
    isSystem: f.isSystem ?? false,
  };
}

@Injectable()
export class FeaturesRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Baca — fitur (join key modul)                                    */
  /* ================================================================ */

  /**
   * Seluruh fitur + key modul — urut key modul lalu folder fitur. Filter
   * `module` (key) dilakukan PEMANGGIL (penyaringan in-memory hasil join,
   * persis sumber) bersama pemetaan `featureToView`.
   */
  async listJoined(exec: Db | Tx): Promise<FeatureJoinRow[]> {
    return exec
      .select({
        feature: coreModulesFeatures,
        moduleKey: coreModules.key,
      })
      .from(coreModulesFeatures)
      .innerJoin(
        coreModules,
        eq(coreModulesFeatures.idCoreModules, coreModules.id),
      )
      .orderBy(asc(coreModules.key), asc(coreModulesFeatures.featuresFolder));
  }

  /** Fitur by id + key modul (baris join PENUH) — null bila tidak ada. */
  async findJoinedById(
    exec: Db | Tx,
    id: number,
  ): Promise<FeatureJoinRow | null> {
    const [row] = await exec
      .select({ feature: coreModulesFeatures, moduleKey: coreModules.key })
      .from(coreModulesFeatures)
      .innerJoin(
        coreModules,
        eq(coreModulesFeatures.idCoreModules, coreModules.id),
      )
      .where(eq(coreModulesFeatures.id, id))
      .limit(1);
    return row ?? null;
  }

  /* ================================================================ */
  /* Tulis — siklus aktif fitur                                       */
  /* ================================================================ */

  /** Update fitur by id — set dibangun pemanggil (aktor + cap waktu) → baris. */
  async updateFeatureById(
    exec: Db | Tx,
    id: number,
    set: CoreModuleFeatureUbahSet,
  ): Promise<CoreModuleFeatureRow> {
    const [updated] = await exec
      .update(coreModulesFeatures)
      .set(set)
      .where(eq(coreModulesFeatures.id, id))
      .returning();
    return updated;
  }
}
