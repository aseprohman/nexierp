/**
 * EnvironmentRepository — SATU-SATUNYA pengguna schema Drizzle fitur
 * ENVIRONMENT modul core (tabel `core_app_settings` + `core_meta`).
 *
 * Query dipindah VERBATIM dari `security/environment.service.ts` (gelombang 2
 * refactor modul core):
 *  - kategori konfigurasi = baris `core_app_settings` (PK natural key enum
 *    `core_env_category`; kolom `fields` jsonb) — pengurutan kategori
 *    kanonik + normalisasi field tetap di service (murni, tanpa I/O);
 *  - logo perusahaan = `core_meta.id="company_logo"` (upsert) — key meta
 *    dibangun service, query upsert di sini.
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama (save/update logo + audit dalam SATU tx)
 * atau `this.db` untuk baca non-transaksi.
 */
import { Inject, Injectable } from "@nestjs/common";
import { eq } from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import {
  coreAppSettings,
  coreMeta,
  type AppSettingsFields,
} from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type { EnvCategory } from "@nexierp/schemas";

/** Baris mentah core_app_settings (dipakai service via type import). */
export type AppSettingsDbRow = typeof coreAppSettings.$inferSelect;
/** Baris mentah core_meta. */
export type MetaDbRow = typeof coreMeta.$inferSelect;
/** Nilai insert core_meta (key + value dibangun service). */
export type MetaBaru = typeof coreMeta.$inferInsert;

@Injectable()
export class EnvironmentRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Baca — kategori konfigurasi & meta                               */
  /* ================================================================ */

  /** Seluruh baris kategori konfigurasi (urut kanonik di service). */
  async listKategori(exec: Db | Tx): Promise<AppSettingsDbRow[]> {
    return exec.select().from(coreAppSettings);
  }

  /** Satu kategori by natural key — null bila absen (404 diputuskan service). */
  async muatKategori(
    exec: Db | Tx,
    category: EnvCategory,
  ): Promise<AppSettingsDbRow | null> {
    const [cat] = await exec
      .select()
      .from(coreAppSettings)
      .where(eq(coreAppSettings.id, category))
      .limit(1);
    return cat ?? null;
  }

  /** Satu baris meta by key (mis. "company_logo") — null bila absen. */
  async muatMeta(exec: Db | Tx, id: string): Promise<MetaDbRow | null> {
    const [row] = await exec
      .select()
      .from(coreMeta)
      .where(eq(coreMeta.id, id))
      .limit(1);
    return row ?? null;
  }

  /* ================================================================ */
  /* Tulis — update fields kategori & upsert meta                     */
  /* ================================================================ */

  /** Update kolom jsonb `fields` satu kategori — payload dibangun service. */
  async updateFieldsKategori(
    exec: Db | Tx,
    category: EnvCategory,
    fields: AppSettingsFields,
  ): Promise<void> {
    await exec
      .update(coreAppSettings)
      .set({ fields })
      .where(eq(coreAppSettings.id, category));
  }

  /**
   * Upsert meta by PK natural key (`onConflictDoUpdate` kolom `value` saja —
   * key tidak berubah) — nilai dibangun service.
   */
  async upsertMeta(exec: Db | Tx, nilai: MetaBaru): Promise<void> {
    await exec
      .insert(coreMeta)
      .values(nilai)
      .onConflictDoUpdate({
        target: coreMeta.id,
        set: { value: nilai.value },
      });
  }
}
