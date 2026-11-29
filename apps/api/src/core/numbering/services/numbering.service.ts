/**
 * Numbering service — penomoran dokumen ANTI-RACE (ARSITEKTUR §7.2).
 *
 * Menggantikan 8 lokasi counter browser modul inventory (temuan audit R1):
 * counter `seq` zustand, `array.length+1`, dan kode acak 4-char retry —
 * semuanya race-pron. Sumber nomor = baris `core_sequences` per
 * (modul, jenis dokumen); alokasi nomor = SATU statement CTE:
 *
 *   insert-if-missing (ON CONFLICT DO NOTHING) → UPDATE … current+1 RETURNING
 *
 * Karena atomik dalam satu statement, dua request paralel tidak pernah
 * mendapat nomor sama dan baris counter tidak butuh seed khusus.
 *
 * Format kode:
 *   - prefix template berisi `{MMyy}` (audit §B.4/§B.5: `MV/{MMyy}/####`,
 *     `TRF/{MMyy}/####`) → MMyy dirender dari `now` saat pemakaian;
 *   - joiner default: `/` bila prefix mengandung `{` atau `/` (gaya
 *     `TRF/1026/0001`), `-` untuk prefix polos (gaya mock `MV-00001`,
 *     `ADJ-0001`).
 *
 * Semua method menerima `Db | Tx` — pemanggil memakai executor transaksi
 * bisnis yang sama agar nomor ikut commit/rollback bersama dokumennya.
 *
 * Raw SQL hidup di `NumberingRepository` (VERBATIM, tanpa konversi query-
 * builder); cache `moduleIdByKey` TETAP DI SINI; fungsi murni
 * renderPrefix/formatCode/newEntityId tetap diekspor dari service ini
 * (pemakai modul bisnis).
 */
import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";

import type { Db, Tx } from "@/core/database/unit-of-work";
import { NumberingRepository } from "@/core/numbering/repositories/numbering.repository";
import type {
  NumberAllocation,
  NumberingOptions,
} from "@/core/numbering/types/numbering-types";

/** Render `{MMyy}`/`{yyyy}` pada prefix — mis. `TRF/{MMyy}` → `TRF/1026`, `JV-{yyyy}` → `JV-2026`. */
export function renderPrefix(prefix: string, now: Date): string {
  const bulan = String(now.getUTCMonth() + 1).padStart(2, "0");
  const tahun = String(now.getUTCFullYear()).slice(-2);
  return prefix
    .replaceAll("{MMyy}", `${bulan}${tahun}`)
    .replaceAll("{mmyy}", `${bulan}${tahun}`)
    .replaceAll("{yyyy}", String(now.getUTCFullYear()));
}

/** Susun kode final dari alokasi — murni (unit-testable). */
export function formatCode(
  allocation: NumberAllocation,
  options: NumberingOptions = {},
): string {
  const rendered = renderPrefix(allocation.prefix, options.now ?? new Date());
  const joiner =
    options.joiner ??
    (allocation.prefix.includes("{") || allocation.prefix.includes("/")
      ? "/"
      : "-");
  const padded = String(allocation.seq).padStart(allocation.padding, "0");
  return `${rendered}${joiner}${padded}`;
}

/** Id entity natural baru (kolom `entity_id` NOT NULL UNIQUE semua tabel). */
export function newEntityId(): string {
  return randomUUID();
}

@Injectable()
export class NumberingService {
  /** Cache natural key modul → id (core_modules jarang berubah). */
  private readonly moduleIdByKey = new Map<string, number>();

  constructor(private readonly repository: NumberingRepository) {}

  /** Ambil nomor berikutnya + kode final untuk satu (modul, jenis dokumen). */
  async next(
    executor: Db | Tx,
    moduleKey: string,
    docName: string,
    options: NumberingOptions = {},
  ): Promise<string> {
    const allocation = await this.allocate(
      executor,
      moduleKey,
      docName,
      options,
    );
    return formatCode(allocation, options);
  }

  /**
   * Alokasi counter — SATU statement CTE: insert-if-missing lalu UPDATE
   * current_value+1 RETURNING (atomic; aman dipanggil konkuren).
   */
  async allocate(
    executor: Db | Tx,
    moduleKey: string,
    docName: string,
    options: NumberingOptions = {},
  ): Promise<NumberAllocation> {
    const moduleId = await this.resolveModuleId(executor, moduleKey);
    const prefix = options.prefix ?? docName.slice(0, 20).toUpperCase();
    const padding = options.padding ?? 4;

    // PENTING (ddl/38 — baris sequence di-reset): CTE data-modifying TIDAK
    // bisa dipakai untuk kasus "baris belum ada" — UPDATE dalam statement
    // yang sama TIDAK MELIHAT baris hasil INSERT CTE (snapshot statement
    // sama) → alokasi selalu 0 baris. Pola yang benar: UPDATE dulu (jalur
    // umum), bila kosong INSERT-if-missing lalu UPDATE LAGI dalam statement
    // baru (snapshot segar). Keduanya dalam tx pemanggil → atomik dengan
    // dokumen; konkuren aman (ON CONFLICT + row lock UPDATE).
    let row = await this.repository.incrementSequence(executor, moduleKey, docName);

    if (!row) {
      // Baris belum ada — seed-kan (idempoten), lalu increment di statement
      // baru agar snapshot-nya melihat baris yang baru dibuat.
      await this.repository.seedSequence(executor, moduleKey, docName, prefix, padding);
      row = await this.repository.incrementSequence(executor, moduleKey, docName);
    }
    if (!row) {
      throw new Error(
        `Numbering gagal: baris core_sequences (${moduleKey}/${docName}) tidak bisa dialokasi.`,
      );
    }
    return {
      seq: Number(row.current_value),
      prefix: String(row.prefix),
      padding: Number(row.padding),
    };
  }

  /** Natural key modul → FK numerik (cache in-memory). */
  async resolveModuleId(executor: Db | Tx, moduleKey: string): Promise<number> {
    const cached = this.moduleIdByKey.get(moduleKey);
    if (cached != null) return cached;
    const row = await this.repository.findModuleIdByKey(executor, moduleKey);
    if (row == null)
      throw new Error(`Modul '${moduleKey}' tidak terdaftar di core_modules.`);
    this.moduleIdByKey.set(moduleKey, row);
    return row;
  }
}
