/**
 * MailLogRepository — SATU-SATUNYA pengguna schema Drizzle di area mailer.
 * Hanya menulis baris `core_mail_log` (ddl/81 — [LOG/EVENT] append-only):
 * TANPA update, TANPA delete — setiap percobaan kirim = satu baris.
 */
import { Inject, Injectable } from "@nestjs/common";
import { desc, eq } from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import { coreMailLog } from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";

/** Baris `core_mail_log` — konsumen view/riwayat. */
export type CoreMailLogRow = typeof coreMailLog.$inferSelect;

@Injectable()
export class MailLogRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** INSERT baris jejak kirim (sukses maupun gagal/nonaktif). */
  async insert(
    exec: Db | Tx,
    values: typeof coreMailLog.$inferInsert,
  ): Promise<CoreMailLogRow> {
    const [row] = await exec.insert(coreMailLog).values(values).returning();
    return row;
  }

  /** Riwayat kirim terbaru per alamat penerima (observabilitas/dev). */
  async listByPenerima(
    exec: Db | Tx,
    penerima: string,
    limit = 20,
  ): Promise<CoreMailLogRow[]> {
    return exec
      .select()
      .from(coreMailLog)
      .where(eq(coreMailLog.penerima, penerima))
      .orderBy(desc(coreMailLog.createdAt))
      .limit(limit);
  }
}
