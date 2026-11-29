/**
 * Tipe transactional outbox kernel — murni (tanpa Nest, tanpa Drizzle).
 *
 * `OutboxPayload`/`OutboxEventRow` cermin lepas kolom `core_outbox_events`
 * (jsonb payload = `Record<string, unknown>`; status enum pg
 * `core_outbox_status` = `pending | delivered | failed`) — struktur identik
 * dengan `$inferSelect` schema agar kompatibel dua arah tanpa import schema.
 */

/** `core_outbox_events.payload` — payload event integrasi per topic. */
export type OutboxPayload = Record<string, unknown>;

/** Nilai enum pg `core_outbox_status`. */
export type OutboxEventStatus = "pending" | "delivered" | "failed";

/** Baris event outbox hasil poll. */
export interface OutboxEventRow {
  id: number;
  topic: string;
  payload: OutboxPayload;
  status: OutboxEventStatus;
  availableAt: Date;
  attempts: number;
  lastError: string | null;
  createdAt: Date;
  processedAt: Date | null;
  updatedAt: Date;
}

/** Masukan event baru. */
export interface OutboxEventInput {
  /** Topik event, mis. "inventory.stock.moved", "inventory.queued-journal". */
  topic: string;
  /**
   * Kunci routing/partisi (mis. id dokumen). Skema core_outbox_events tidak
   * punya kolom `key` — bila diberikan, disimpan di payload `_key` agar
   * tetap terbaca worker tanpa mengubah DDL. Idempoten (G-29): kombinasi
   * (topic, key) yang masih pending/delivered tidak di-emit ulang.
   */
  key?: string;
  payload: OutboxPayload;
}
