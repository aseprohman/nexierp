/**
 * ModuleConfigRepository — SATU-SATUNYA pengguna schema Drizzle untuk tabel
 * `core_module_configs` (dan lookup `core_modules` pemilik param).
 *
 * Fakta terkunci (header ModuleConfigService):
 *  - upsert by natural key (id_core_modules, param_key) — unik
 *    `core_module_configs_module_param_key`; insert pakai ON CONFLICT DO
 *    NOTHING (baris baru version 0), update pakai kondisi `version =
 *    expectedVersion` (optimistic locking) + `version = version + 1`;
 *  - `core_module_configs` TIDAK punya kolom `deleted_at` — hapus override
 *    per outlet adalah hard delete;
 *  - TANPA cache (reads jarang) — cache moduleIdByKey hidup di service.
 *
 * Semua method menerima executor PERTAMA (`Db | Tx`) agar bisa dijalankan
 * di dalam transaksi bisnis pemanggil (pola `NumberingService`).
 */
import { Injectable } from "@nestjs/common";
import { and, eq, sql, type SQL } from "drizzle-orm";

import { coreModuleConfigs, coreModules } from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type { ModuleConfigValueType } from "@/core/config/types/module-config-types";

/** Bentuk baris penuh `core_module_configs` (dari schema Drizzle — bukan mirror manual). */
export type ModuleConfigRow = typeof coreModuleConfigs.$inferSelect;

/** Data insert baris config baru (jalur baris baru `setValue`). */
export interface InsertModuleConfigData {
  moduleId: number;
  paramKey: string;
  /** Nilai terserialisasi TEXT. */
  raw: string;
  valueType: ModuleConfigValueType;
  /** User pengubah — NULL = sistem/seed. */
  actorId: number | null;
}

/** Data update baris config (jalur update `setValue`, optimistic locking). */
export interface UpdateModuleConfigData {
  moduleId: number;
  paramKey: string;
  raw: string;
  valueType: ModuleConfigValueType;
  actorId: number | null;
  /** Bila diberikan → update hanya saat version cocok (atomic). */
  expectedVersion?: number;
}

@Injectable()
export class ModuleConfigRepository {
  /**
   * Insert baris baru — diam (kosong) bila natural key sudah diperebutkan
   * penulis lain (ON CONFLICT DO NOTHING pada (id_core_modules, param_key)).
   */
  async insertIgnoreConflict(
    executor: Db | Tx,
    data: InsertModuleConfigData,
  ): Promise<{ id: number }[]> {
    return executor
      .insert(coreModuleConfigs)
      .values({
        idCoreModules: data.moduleId,
        paramKey: data.paramKey,
        paramValue: data.raw,
        valueType: data.valueType,
        updatedBy: data.actorId,
      })
      .onConflictDoNothing({
        target: [coreModuleConfigs.idCoreModules, coreModuleConfigs.paramKey],
      })
      .returning({ id: coreModuleConfigs.id });
  }

  /**
   * Update kondisional (optimistic locking) dalam SATU statement:
   * `version = version + 1` + catat actor & updated_at; bila
   * `expectedVersion` diberikan, tambah syarat `version = expectedVersion`.
   * Kosong bila tidak mengenai baris (stale version ATAU baris lenyap).
   */
  async updateConditional(
    executor: Db | Tx,
    data: UpdateModuleConfigData,
  ): Promise<{ version: number }[]> {
    const conds: (SQL | undefined)[] = [
      eq(coreModuleConfigs.idCoreModules, data.moduleId),
      eq(coreModuleConfigs.paramKey, data.paramKey),
    ];
    if (data.expectedVersion != null) {
      conds.push(eq(coreModuleConfigs.version, data.expectedVersion));
    }
    return executor
      .update(coreModuleConfigs)
      .set({
        paramValue: data.raw,
        valueType: data.valueType,
        version: sql`${coreModuleConfigs.version} + 1`,
        updatedBy: data.actorId,
        updatedAt: new Date(),
      })
      .where(and(...conds))
      .returning({ version: coreModuleConfigs.version });
  }

  /**
   * Hard delete satu baris param (override outlet dibatalkan — G-22).
   * Kosong bila baris tidak ada (idempoten).
   */
  async deleteHard(executor: Db | Tx, moduleId: number, paramKey: string): Promise<{ id: number }[]> {
    return executor
      .delete(coreModuleConfigs)
      .where(
        and(eq(coreModuleConfigs.idCoreModules, moduleId), eq(coreModuleConfigs.paramKey, paramKey)),
      )
      .returning({ id: coreModuleConfigs.id });
  }

  /** Baris config by natural key (moduleId sudah FK numerik) — undefined bila belum ada. */
  async findRow(
    executor: Db | Tx,
    moduleId: number,
    paramKey: string,
  ): Promise<ModuleConfigRow | undefined> {
    const [row] = await executor
      .select()
      .from(coreModuleConfigs)
      .where(
        and(eq(coreModuleConfigs.idCoreModules, moduleId), eq(coreModuleConfigs.paramKey, paramKey)),
      )
      .limit(1);
    return row;
  }

  /**
   * FK numerik modul by natural key `core_modules.key` — undefined bila
   * modul tidak terdaftar (penilaian error ada di service).
   */
  async findModuleIdByKey(executor: Db | Tx, moduleKey: string): Promise<number | undefined> {
    const [row] = await executor
      .select({ id: coreModules.id })
      .from(coreModules)
      .where(eq(coreModules.key, moduleKey as typeof coreModules.key.enumValues[number]))
      .limit(1);
    return row?.id;
  }
}
