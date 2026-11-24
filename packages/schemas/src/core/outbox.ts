// Outbox integrasi CORE — event terpusat (core_outbox_events) untuk konsumsi worker.

import { z } from "zod";
import { jsonObjectSchema } from "./common";
import { outboxStatusSchema } from "./enums";

/**
 * Event outbox (core_outbox_events). Belum terkirim = `processedAt` null
 * (DDL tidak memiliki kolom delivered_at; status 'delivered' ditandai via
 * processed_at + status).
 */
export const outboxEventSchema = z.object({
  id: z.number().int().positive(),
  topic: z.string().min(1),
  payload: jsonObjectSchema,
  status: outboxStatusSchema,
  /** Waktu paling awal event boleh diproses (backoff retry). */
  availableAt: z.string().datetime({ offset: true }),
  attempts: z.number().int().min(0),
  lastError: z.string().nullable(),
  createdAt: z.string().datetime({ offset: true }),
  processedAt: z.string().datetime({ offset: true }).nullable(),
});
export type OutboxEvent = z.infer<typeof outboxEventSchema>;
