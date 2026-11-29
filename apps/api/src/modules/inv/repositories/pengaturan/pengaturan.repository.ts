/**
 * PengaturanRepository — SATU-SATUNYA pengguna schema Drizzle fitur
 * PENGATURAN (INV-F03) modul INV: baca version/updatedAt baris registry
 * `core_module_configs` per param CFG-INV (pemilik registry: CORE, natural
 * key modul inventory). Query DI SALIN VERBATIM dari
 * pengaturan/pengaturan.service.ts — tanpa perubahan semantik.
 *
 * Pertanyaan bisnis & opsi label (DEFINISI_PARAM/OPSI_KOSAKATA) TIDAK di
 * sini — milik `@/modules/inv/types/pengaturan-types`; tulis nilai param
 * via ModuleConfigService (serialisasi + version) dan audit trail tetap di
 * service (INV-BR06) — bukan akses Drizzle langsung.
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama atau `this.db` untuk baca non-transaksi.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, eq } from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import { coreModuleConfigs } from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";

/** Baris version/updatedAt registry satu param CFG — input mapper view service. */
export type ParamConfigRow = {
  version: number;
  updatedAt: Date;
};

@Injectable()
export class PengaturanRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * version + updatedAt baris `core_module_configs` satu param CFG-INV —
   * undefined bila param belum pernah diset (service fallback epoch + version 0).
   */
  async muatVersiParam(exec: Db | Tx, paramKey: string): Promise<ParamConfigRow | undefined> {
    const [row] = await exec
      .select({ version: coreModuleConfigs.version, updatedAt: coreModuleConfigs.updatedAt })
      .from(coreModuleConfigs)
      .where(and(eq(coreModuleConfigs.paramKey, paramKey)))
      .limit(1);
    return row;
  }
}
