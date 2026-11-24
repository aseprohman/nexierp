/**
 * ModulesRegistryRepository — SATU-SATUNYA pengguna schema Drizzle fitur
 * MODULES REGISTRY modul CORE (tabel `core_modules` + join nama penonaktif
 * `core_users`) + mapping BARIS → VIEW (kontrak VIEW =
 * `@nexierp/schemas` core/iam.ts — `ModuleRegistryView`).
 *
 * Query diambil VERBATIM dari `rbac/modules-registry.service.ts` (refactor
 * gelombang 2 — service tinggal orkestrasi UoW + audit + compiler); mapper
 * `moduleToView` disalin dari `rbac/rbac.views.ts` dan memakai util
 * `iso/isoRequired` dari `shared/views`.
 *
 * Semua method menerima executor `exec: Db | Tx` — pemanggil (service)
 * meneruskan `tx` transaksi bisnis yang sama (update + audit dalam SATU tx)
 * atau `this.db` untuk baca non-transaksi. Nilai UPDATE (kolom bisnis)
 * dibangun service — query & row→View di sini. Guard 404/409 (DomainError)
 * tetap di service — repo mengembalikan null/row mentah.
 */
import { Inject, Injectable } from "@nestjs/common";
import { eq } from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import {
  coreModules,
  coreUsers,
  type coreModuleKey,
} from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";
import { moduleKeySchema, type ModuleRegistryView } from "@nexierp/schemas";

import { iso, isoRequired } from "@/modules/core/shared/views";

/** Baris mentah core_modules (dipakai service via type import). */
export type ModuleRow = typeof coreModules.$inferSelect;
/** Nilai update core_modules (dibangun service — set parsial). */
export type ModuleUbahSet = Partial<typeof coreModules.$inferInsert>;

/** Mapper baris modul → ModuleRegistryView (+ siapa yang menonaktifkan;
 *  salinan rbac/rbac.views.ts). */
export function moduleToView(
  m: ModuleRow,
  disabledByName: string | null,
): ModuleRegistryView {
  return {
    id: m.id,
    key: m.key,
    name: m.name,
    tagline: m.tagline,
    tone: m.tone,
    isCore: m.isCore,
    enabled: m.enabled,
    enabledAt: isoRequired(m.enabledAt),
    disabledAt: iso(m.disabledAt),
    disabledBy: disabledByName,
  };
}

@Injectable()
export class ModulesRegistryRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * Daftar modul (VIEW berelasi, disabledBy di-JOIN dari core_users) —
   * terurut rank moduleKeySchema.enumValues (urutan kanonik DDL v2).
   */
  async list(exec: Db | Tx): Promise<ModuleRegistryView[]> {
    const rows = await exec
      .select({ module: coreModules, disablerName: coreUsers.name })
      .from(coreModules)
      .leftJoin(coreUsers, eq(coreModules.idCoreUsers, coreUsers.id));
    const rank = new Map(
      moduleKeySchema.options.map((k, i) => [k as string, i] as const),
    );
    return rows
      .map((r) => ({
        row: r.module,
        view: moduleToView(r.module, r.disablerName ?? null),
      }))
      .sort(
        (a, b) =>
          (rank.get(a.row.key as string) ?? 99) -
          (rank.get(b.row.key as string) ?? 99),
      )
      .map((x) => x.view);
  }

  /** Modul by key unik — null bila tidak ada (service 404 SYS-404). */
  async muatByKey(
    exec: Db | Tx,
    key: (typeof coreModuleKey.enumValues)[number],
  ): Promise<ModuleRow | null> {
    const [mod] = await exec
      .select()
      .from(coreModules)
      .where(eq(coreModules.key, key))
      .limit(1);
    return mod ?? null;
  }

  /** Update status modul by id — set dibangun pemanggil (enable/disable). */
  async update(exec: Db | Tx, id: number, set: ModuleUbahSet): Promise<void> {
    await exec.update(coreModules).set(set).where(eq(coreModules.id, id));
  }
}
