/**
 * NumberingRepository — SATU-SATUNYA pengguna schema Drizzle untuk area
 * numbering:
 *  - incrementSequence — raw SQL `UPDATE core_sequences … RETURNING`
 *    (VERBATIM dari service lama — DILARANG dikonversi query-builder;
 *    dua eksekusi = snapshot segar, lihat doc service);
 *  - seedSequence — raw SQL `INSERT … SELECT … ON CONFLICT DO NOTHING`
 *    (VERBATIM — idempoten, konkuren aman);
 *  - findModuleIdByKey — natural key modul → FK numerik (cache
 *    `moduleIdByKey` TETAP DI SERVICE).
 *
 * Semua method menerima `exec: Db | Tx` sebagai parameter pertama.
 */
import { Inject, Injectable } from "@nestjs/common";
import { eq, sql } from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import { coreModules } from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";

/** Satu baris hasil `UPDATE core_sequences … RETURNING` (raw). */
export type SequenceRow = Record<string, unknown>;

@Injectable()
export class NumberingRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * UPDATE current_value+1 — raw SQL VERBATIM dari service lama. Return
   * baris pertama hasil RETURNING, undefined bila alokasi 0 baris (baris
   * counter belum ada — service memutuskan seed + eksekusi ulang).
   */
  async incrementSequence(
    exec: Db | Tx,
    moduleKey: string,
    docName: string,
  ): Promise<SequenceRow | undefined> {
    const result = await exec.execute(sql`
      UPDATE core_sequences s
      SET current_value = s.current_value + 1, updated_at = now()
      FROM core_modules m
      WHERE m.id = s.id_core_modules
        AND m.key = ${moduleKey}
        AND s.doc_name = ${docName}
      RETURNING s.current_value AS current_value, s.prefix AS prefix, s.padding AS padding
    `);
    return (result.rows as Array<Record<string, unknown>>)[0];
  }

  /**
   * Seed baris counter (idempoten) — raw SQL VERBATIM dari service lama:
   * INSERT-if-missing ON CONFLICT (id_core_modules, doc_name) DO NOTHING.
   */
  async seedSequence(
    exec: Db | Tx,
    moduleKey: string,
    docName: string,
    prefix: string,
    padding: number,
  ): Promise<void> {
    await exec.execute(sql`
      INSERT INTO core_sequences (id_core_modules, doc_name, prefix, padding)
      SELECT m.id, ${docName}, ${prefix}, ${padding}
      FROM core_modules m
      WHERE m.key = ${moduleKey}
      ON CONFLICT (id_core_modules, doc_name) DO NOTHING
    `);
  }

  /** Natural key modul → id, null bila tidak terdaftar. */
  async findModuleIdByKey(exec: Db | Tx, moduleKey: string): Promise<number | null> {
    const [row] = await exec
      .select({ id: coreModules.id })
      .from(coreModules)
      .where(
        eq(
          coreModules.key,
          moduleKey as (typeof coreModules.key.enumValues)[number],
        ),
      )
      .limit(1);
    return row?.id ?? null;
  }
}
