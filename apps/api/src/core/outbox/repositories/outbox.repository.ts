/**
 * OutboxRepository — SATU-SATUNYA pengguna schema Drizzle untuk area outbox:
 *  - findPendingDeliveredIdByTopicKey — dedupe pre-check jsonb `_key`
 *    (VERBATIM dari service lama, termasuk uji keberadaan `? '_key'`);
 *  - findLiveIdByTopicKey — re-select baris hidup saat race 23505
 *    (VERBATIM — tanpa uji keberadaan `_key`, status pending/delivered);
 *  - insertEvent — insert baris `core_outbox_events` `.returning({ id })`;
 *  - pollPending — SELECT ... FOR UPDATE SKIP LOCKED (executor — tx —
 *    dibuka UnitOfWork di SERVICE lalu diteruskan ke sini).
 *
 * Keputusan retry/tangkap kode 23505 `uq_outbox_topic_key_pending` TETAP DI
 * SERVICE. Semua method menerima `exec: Db | Tx` sebagai parameter pertama.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import { coreOutboxEvents } from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type {
  OutboxEventRow,
  OutboxPayload,
} from "@/core/outbox/types/outbox-types";

@Injectable()
export class OutboxRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * Dedupe pre-check — id baris hidup (pending/delivered) dengan
   * (topic, `_key` di payload) sama; null bila belum ada.
   */
  async findPendingDeliveredIdByTopicKey(
    exec: Db | Tx,
    topic: string,
    key: string,
  ): Promise<number | null> {
    const [dup] = await exec
      .select({ id: coreOutboxEvents.id })
      .from(coreOutboxEvents)
      .where(
        and(
          eq(coreOutboxEvents.topic, topic),
          sql`${coreOutboxEvents.payload} ? '_key'`,
          sql`${coreOutboxEvents.payload}->>'_key' = ${key}`,
          inArray(coreOutboxEvents.status, ["pending", "delivered"]),
        ),
      )
      .limit(1);
    return dup?.id ?? null;
  }

  /**
   * Re-select baris hidup (pending/delivered) dengan (topic, `_key`) sama —
   * varian tanpa uji keberadaan `_key` (dipakai jalur race 23505).
   */
  async findLiveIdByTopicKey(
    exec: Db | Tx,
    topic: string,
    key: string,
  ): Promise<number | null> {
    const [dup] = await exec
      .select({ id: coreOutboxEvents.id })
      .from(coreOutboxEvents)
      .where(
        and(
          eq(coreOutboxEvents.topic, topic),
          sql`${coreOutboxEvents.payload}->>'_key' = ${key}`,
          inArray(coreOutboxEvents.status, ["pending", "delivered"]),
        ),
      )
      .limit(1);
    return dup?.id ?? null;
  }

  /** Insert event berstatus 'pending' (nilai dibangun service), kembalikan id. */
  async insertEvent(
    exec: Db | Tx,
    values: { topic: string; payload: OutboxPayload; status: "pending"; attempts: number },
  ): Promise<number> {
    const [row] = await exec
      .insert(coreOutboxEvents)
      .values(values)
      .returning({ id: coreOutboxEvents.id });
    return row.id;
  }

  /**
   * Ambil event pending yang sudah jatuh tempo (available_at <= now), urut
   * created_at, MAKS `limit` baris — FOR UPDATE SKIP LOCKED supaya aman
   * dipanggil bersamaan dari banyak worker. Executor (tx) diteruskan caller.
   */
  async pollPending(exec: Db | Tx, limit: number): Promise<OutboxEventRow[]> {
    return exec
      .select()
      .from(coreOutboxEvents)
      .where(
        and(
          eq(coreOutboxEvents.status, "pending"),
          lte(coreOutboxEvents.availableAt, new Date()),
        ),
      )
      .orderBy(asc(coreOutboxEvents.createdAt))
      .for("update", { skipLocked: true })
      .limit(limit);
  }

  /**
   * Varian poll BERDASARKAN TOPIK (read-only — pemakai pertama: sweep ECOM,
   * konsumen in-process topic `pgw.transaksi.status` M52 / `shipment.order.
   * status` M56 / `sls.so.status` M24; relay worker BullMQ belum ada).
   * Sama dengan `pollPending` + filter `topic IN (...)` — TIDAK mengubah
   * perilaku method existing; baris tetap pending (pemroses yang menandai).
   */
  async pollPendingByTopics(
    exec: Db | Tx,
    topics: string[],
    limit: number,
  ): Promise<OutboxEventRow[]> {
    if (topics.length === 0) return [];
    return exec
      .select()
      .from(coreOutboxEvents)
      .where(
        and(
          eq(coreOutboxEvents.status, "pending"),
          inArray(coreOutboxEvents.topic, topics),
          lte(coreOutboxEvents.availableAt, new Date()),
        ),
      )
      .orderBy(asc(coreOutboxEvents.createdAt))
      .for("update", { skipLocked: true })
      .limit(limit);
  }

  /**
   * Tandai event SELESAI diproses konsumen (status delivered + processed_at)
   — read-side saja; `lastError`/attempts tidak disentuh (method ini TIDAK
   mengubah jalur worker BullMQ eksisting). Executor (tx) diteruskan caller.
   */
  async tandaiDelivered(exec: Db | Tx, id: number): Promise<void> {
    await exec
      .update(coreOutboxEvents)
      .set({
        status: "delivered",
        processedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(coreOutboxEvents.id, id));
  }
}
