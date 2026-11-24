/**
 * Unit of Work — satu transaksi PostgreSQL per proses bisnis.
 *
 * Semua proses lintas tabel/modul (posting jurnal + stok + audit + outbox)
 * wajib berjalan di dalam `unitOfWork.withTransaction` — alasan utama lapisan
 * data pindah ke server (state klien tidak bisa ACID lintas modul).
 */
import { Inject, Injectable } from "@nestjs/common";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { DB } from "./database-tokens";
import type { coreSchema } from "./schema/core";

/** Database Drizzle penuh (dengan registry schema core). */
export type Db = NodePgDatabase<typeof coreSchema>;

/**
 * Eksekutor transaksi hasil `db.transaction` — punya seluruh API query Drizzle
 * (select/insert/update/delete) plus rollback lewat throw. Diteruskan ke
 * repository yang menerima `Db | Tx`.
 */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

@Injectable()
export class UnitOfWork {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * Jalankan `fn` di dalam SATU transaksi PostgreSQL. Throw apa pun dari `fn`
   * me-rollback seluruh transaksi (semantik `db.transaction` drizzle).
   */
  withTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.transaction(fn);
  }
}
