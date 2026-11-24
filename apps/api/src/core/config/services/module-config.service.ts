/**
 * ModuleConfigService — konfigurasi parameter bisnis BER-OWNER MODUL
 * (`core_module_configs`, ddl/35 — Batch F fondasi platform, audit inventory
 * 2026-10). Menggantikan ambang/flag yang sebelumnya hard-code di service
 * modul (mis. `opname.reconcile_auto_approve_max_value`).
 *
 * Kontrak:
 *  - nilai terserialisasi TEXT di `param_value`; tafsir via `value_type`
 *    ('string' apa adanya, 'number' cast, 'boolean' 'true'/'false', 'json'
 *    JSON.parse) — serialisasi dibalikkan di `domain/config-values.ts`
 *    (re-export di bawah agar pemakai lama via barrel tetap);
 *  - `setValue` upsert by natural key (modul, param_key): baris baru lahir
 *    version 0; baris lama wajib cocok `expectedVersion` (optimistic
 *    locking) — tidak cocok → 409 `VAL-409`;
 *  - TANPA cache nilai (reads jarang) — setiap getter memilih baris langsung;
 *    hanya FK modul (`moduleIdByKey`) yang di-cache in-memory;
 *  - getter menerima executor opsional (`Db | Tx`) agar bisa dibaca di dalam
 *    transaksi bisnis pemanggil (pola `NumberingService`);
 *  - override per outlet (G-22/A-09) memakai param_key ber-sufiks
 *    `@outlet:<id>` — baca via `nilaiEfektifPos*`, tulis via `setValue`
 *    dengan kunci `kunciOverrideOutlet`, batal via `clearValue`.
 *
 * Service generik — dipakai modul mana pun via natural key `moduleKey`.
 * Query Drizzle hidup di `repositories/module-config.repository.ts`;
 * aturan serialisasi murni di `domain/config-values.ts`.
 */
import { Inject, Injectable } from "@nestjs/common";

import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import type { Db, Tx } from "@/core/database/unit-of-work";
import {
  parseConfigValue,
  serializeConfigValue,
} from "@/core/config/domain/config-values";
import { ModuleConfigRepository } from "@/core/config/repositories/module-config.repository";
import type { ModuleConfigValue } from "@/core/config/types/module-config-types";
import type { ModuleConfigValueType } from "@/core/config/types/module-config-types";
import type { SetValueOptions } from "@/core/config/types/module-config-types";

// Re-export — simbol lama tetap tersedia via barrel `@/core/config`.
export { parseConfigValue, serializeConfigValue };
export type { ModuleConfigValue, ModuleConfigValueType, SetValueOptions };

@Injectable()
export class ModuleConfigService {
  /** Cache natural key modul → id (core_modules jarang berubah). */
  private readonly moduleIdByKey = new Map<string, number>();

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly repo: ModuleConfigRepository,
  ) {}

  /**
   * Nilai param (sudah di-parse sesuai value_type) — `fallback` bila baris
   * belum ada. TANPA cache — baca langsung tiap panggil (reads jarang).
   */
  async getValue(
    moduleKey: string,
    paramKey: string,
    fallback?: ModuleConfigValue,
    executor: Db | Tx = this.db,
  ): Promise<ModuleConfigValue | undefined> {
    const row = await this.findRow(executor, moduleKey, paramKey);
    if (!row) return fallback;
    return parseConfigValue(row.valueType, row.paramValue);
  }

  /** Nilai bertipe string — error bila baris ada tapi tipenya bukan string. */
  async getString(
    moduleKey: string,
    paramKey: string,
    fallback?: string,
    executor: Db | Tx = this.db,
  ): Promise<string | undefined> {
    const value = await this.getValue(moduleKey, paramKey, fallback, executor);
    if (value === undefined) return fallback;
    if (typeof value === "string") return value;
    throw this.typeMismatch(moduleKey, paramKey, "string", typeof value);
  }

  /** Nilai bertipe number — error bila baris ada tapi tipenya bukan number. */
  async getNumber(
    moduleKey: string,
    paramKey: string,
    fallback?: number,
    executor: Db | Tx = this.db,
  ): Promise<number | undefined> {
    const value = await this.getValue(moduleKey, paramKey, fallback, executor);
    if (value === undefined) return fallback;
    if (typeof value === "number") return value;
    throw this.typeMismatch(moduleKey, paramKey, "number", typeof value);
  }

  /** Nilai bertipe boolean — error bila baris ada tapi tipenya bukan boolean. */
  async getBoolean(
    moduleKey: string,
    paramKey: string,
    fallback?: boolean,
    executor: Db | Tx = this.db,
  ): Promise<boolean | undefined> {
    const value = await this.getValue(moduleKey, paramKey, fallback, executor);
    if (value === undefined) return fallback;
    if (typeof value === "boolean") return value;
    throw this.typeMismatch(moduleKey, paramKey, "boolean", typeof value);
  }

  /** Nilai bertipe json (object/array/null) — error bila baris ada tapi scalar. */
  async getJson<T = unknown>(
    moduleKey: string,
    paramKey: string,
    fallback?: T,
    executor: Db | Tx = this.db,
  ): Promise<T | undefined> {
    // T bebas (biasanya object/array) — cast aman: jalur json mem-parse ulang
    // dari raw, tipe hanya antarmuka pemanggil.
    const value = await this.getValue(
      moduleKey,
      paramKey,
      fallback as ModuleConfigValue | undefined,
      executor,
    );
    if (value === undefined) return fallback;
    if (value !== null && typeof value !== "object") {
      throw this.typeMismatch(moduleKey, paramKey, "json", typeof value);
    }
    return value as T;
  }

  /**
   * Simpan nilai (upsert by modul+param_key):
   *  - baris BELUM ada → insert (version 0) — konflik race ditangani
   *    ON CONFLICT DO NOTHING lalu lanjut jalur update;
   *  - baris SUDAH ada → update kondisional `version = expectedVersion`
   *    (atomic) + naikkan version, catat actor & updated_at — tidak cocok
   *    → 409 `VAL-409`.
   *
   * `executor` opsional (`Db | Tx`) — bila pemanggil membungkus beberapa
   * setValue + audit dalam SATU transaksi bisnis,
   * semua tulisan ikut tx yang sama (atomik bersama auditnya).
   *
   * Return: version baris pasca simpan.
   */
  async setValue(
    moduleKey: string,
    paramKey: string,
    value: ModuleConfigValue,
    options: SetValueOptions = {},
    executor: Db | Tx = this.db,
  ): Promise<number> {
    const { valueType, raw } = serializeConfigValue(value);
    const moduleId = await this.resolveModuleId(executor, moduleKey);

    // Jalur baris baru — insert diam bila sudah diperebutkan penulis lain.
    const inserted = await this.repo.insertIgnoreConflict(executor, {
      moduleId,
      paramKey,
      raw,
      valueType,
      actorId: options.actorId ?? null,
    });
    if (inserted.length > 0) return 0;

    // Jalur update — conditional optimistic locking dalam SATU statement.
    const updated = await this.repo.updateConditional(executor, {
      moduleId,
      paramKey,
      raw,
      valueType,
      actorId: options.actorId ?? null,
      expectedVersion: options.expectedVersion,
    });
    if (updated[0]) return updated[0].version;

    // Update tidak mengenai baris — bedakan stale version vs baris lenyap.
    const row = await this.repo.findRow(executor, moduleId, paramKey);
    if (!row) {
      throw new Error(
        `[module-config] baris '${moduleKey}/${paramKey}' hilang saat update — periksa FK modul.`,
      );
    }
    throw DomainError.conflict(
      `Konfigurasi '${moduleKey}/${paramKey}' sudah diubah pemilik lain (versi dibaca ${options.expectedVersion ?? 0}, versi aktual ${row.version}) — muat ulang lalu ulangi.`,
      "VAL-409",
    );
  }

  /* ----------------------------------------------------------------------- */
  /* G-22 / A-09 — nilai EFEKTIF config POS per outlet                       */
  /* ----------------------------------------------------------------------- */

  /**
   * Konvensi kunci override per outlet (blueprint A-09, TANPA DDL baru):
   * baris override disimpan di tabel `core_module_configs` yang sama dengan
   * param_key ber-sufiks `CFG-POS-xx@outlet:<idPosOutlet>`. Tabel ini tidak
   * punya kolom konteks, jadi konteks DIKODEKAN DI NATURAL KEY — pilihan
   * desain minimal yang terdokumentasi di sini; DDL kolom konteks = keputusan
   * lanjutan bila pola terbukti dipakai modul lain.
   */
  static kunciOverrideOutlet(paramKey: string, idPosOutlet: number): string {
    return `${paramKey}@outlet:${idPosOutlet}`;
  }

  /**
   * G-22 / A-09 — nilai EFEKTIF param modul "pos" untuk satu outlet:
   * bila `idPosOutlet` diberikan dan baris override
   * `CFG-POS-xx@outlet:<id>` HIDUP ada → nilai override menang; selain itu
   * nilai global (`fallback` tetap dihormati bila keduanya tidak ada).
   *
   * `executor` wajib agar bisa dibaca di dalam transaksi bisnis pemanggil
   * (pola getter lain); untuk baca di luar tx kirim `this.db` milik service
   * ini via default pemanggil — lihat `nilaiEfektifPosNumber` dkk. untuk
   * varian bertipe.
   */
  async nilaiEfektifPos(
    executor: Db | Tx,
    paramKey: string,
    idPosOutlet?: number | null,
    fallback?: ModuleConfigValue,
  ): Promise<ModuleConfigValue | undefined> {
    if (idPosOutlet != null && Number.isInteger(idPosOutlet) && idPosOutlet > 0) {
      const override = await this.getValue(
        "pos",
        ModuleConfigService.kunciOverrideOutlet(paramKey, idPosOutlet),
        undefined,
        executor,
      );
      if (override !== undefined) return override;
    }
    return this.getValue("pos", paramKey, fallback, executor);
  }

  /** Varian number dari `nilaiEfektifPos` — error bila nilai bukan number. */
  async nilaiEfektifPosNumber(
    executor: Db | Tx,
    paramKey: string,
    idPosOutlet?: number | null,
    fallback?: number,
  ): Promise<number | undefined> {
    const value = await this.nilaiEfektifPos(executor, paramKey, idPosOutlet, fallback);
    if (value === undefined) return fallback;
    if (typeof value === "number") return value;
    throw this.typeMismatch("pos", paramKey, "number", typeof value);
  }

  /** Varian string dari `nilaiEfektifPos` — error bila nilai bukan string. */
  async nilaiEfektifPosString(
    executor: Db | Tx,
    paramKey: string,
    idPosOutlet?: number | null,
    fallback?: string,
  ): Promise<string | undefined> {
    const value = await this.nilaiEfektifPos(executor, paramKey, idPosOutlet, fallback);
    if (value === undefined) return fallback;
    if (typeof value === "string") return value;
    throw this.typeMismatch("pos", paramKey, "string", typeof value);
  }

  /** Varian json dari `nilaiEfektifPos` — error bila nilai bukan object/null. */
  async nilaiEfektifPosJson<T = unknown>(
    executor: Db | Tx,
    paramKey: string,
    idPosOutlet?: number | null,
    fallback?: T,
  ): Promise<T | undefined> {
    const value = await this.nilaiEfektifPos(
      executor,
      paramKey,
      idPosOutlet,
      fallback as ModuleConfigValue | undefined,
    );
    if (value === undefined) return fallback;
    if (value !== null && typeof value !== "object") {
      throw this.typeMismatch("pos", paramKey, "json", typeof value);
    }
    return value as T;
  }

  /**
   * Hapus baris param (mis. override outlet dikembalikan menyamai global —
   * G-22 PUT /pos/pengaturan?outlet=<id>). `core_module_configs` TIDAK punya
   * kolom `deleted_at`, jadi penghapusan baris override adalah hard delete —
   * baris override bukan data bisnis historis, nilai global tetap utuh.
   * Return true bila ada baris terhapus (idempoten bila tidak ada).
   */
  async clearValue(
    moduleKey: string,
    paramKey: string,
    executor: Db | Tx = this.db,
  ): Promise<boolean> {
    const moduleId = await this.resolveModuleId(executor, moduleKey);
    const deleted = await this.repo.deleteHard(executor, moduleId, paramKey);
    return deleted.length > 0;
  }

  // -------------------------------------------------------------------------
  // Helper privat
  // -------------------------------------------------------------------------

  private async findRow(executor: Db | Tx, moduleKey: string, paramKey: string) {
    const moduleId = await this.resolveModuleId(executor, moduleKey);
    return this.repo.findRow(executor, moduleId, paramKey);
  }

  private typeMismatch(
    moduleKey: string,
    paramKey: string,
    expected: string,
    actual: string,
  ): Error {
    return new Error(
      `[module-config] tipe nilai '${moduleKey}/${paramKey}' ${actual}, getter menuntut ${expected} — periksa value_type param.`,
    );
  }

  /** Natural key modul → FK numerik (cache in-memory — pola NumberingService). */
  private async resolveModuleId(executor: Db | Tx, moduleKey: string): Promise<number> {
    const cached = this.moduleIdByKey.get(moduleKey);
    if (cached != null) return cached;
    const id = await this.repo.findModuleIdByKey(executor, moduleKey);
    if (id == null) {
      throw DomainError.notFound(`Modul '${moduleKey}' tidak terdaftar di core_modules.`);
    }
    this.moduleIdByKey.set(moduleKey, id);
    return id;
  }
}
