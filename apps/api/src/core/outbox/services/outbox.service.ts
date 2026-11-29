/**
 * Transactional outbox — event integrasi ditulis di transaksi bisnis yang
 * sama (outbox pattern, aturan §7 arsitektur), lalu dikirim worker dengan
 * retry backoff. Worker relay-nya: apps/worker (@nexierp/worker, G-01).
 *
 * `enqueue` menerima `Db | Tx` — bila caller memberi Tx, event tidak mungkin
 * commit tanpa mutasi bisnisnya (dan sebaliknya). `pollPending` adalah query
 * baca untuk worker (relay BullMQ nanti): SELECT ... FOR UPDATE SKIP LOCKED
 * agar banyak instance worker tidak mengambil baris yang sama. Worker penuh
 * (publish + mark processed dalam tx yang sama) dibangun di apps/worker —
 * di sini TIDAK ada pengiriman ke Redis/webhook.
 *
 * Query hidup di `OutboxRepository` — service hanya orkestrasi (urutan,
 * dedupe, tangkap 23505 `uq_outbox_topic_key_pending` + keputusan retry) +
 * kontrak `method(executor, ...)`; `pollPending` tetap membuka tx via
 * UnitOfWork DI SINI lalu executor diteruskan ke repository.
 */
import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "@/core/database/unit-of-work";
import type { Db, Tx } from "@/core/database/unit-of-work";
import { OutboxRepository } from "@/core/outbox/repositories/outbox.repository";
import type {
  OutboxEventInput,
  OutboxEventRow,
  OutboxPayload,
} from "@/core/outbox/types/outbox-types";

@Injectable()
export class OutboxService {
  constructor(
    private readonly repository: OutboxRepository,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /**
   * Tulis event `core_outbox_events` berstatus 'pending', attempts 0,
   * available_at = sekarang (default kolom). Return id baris.
   *
   * Idempoten G-29 lapis app: bila `key` diberikan dan sudah ada baris hidup
   * (pending/delivered) dengan (topic, key) sama — mis. retry sesi DITAHAN —
   * insert di-skip dan id baris lama dikembalikan (dedupe). Jaminan keras
   * ada di DB: unique parsial `uq_outbox_topic_key_pending`
   * (ddl/26-outbox-idempoten.sql); pelanggaran oleh race antar-transaksi
   * ditangkap di bawah dan tetap mengembalikan id baris lama.
   */
  async enqueue(executor: Db | Tx, input: OutboxEventInput): Promise<number> {
    const payload: OutboxPayload = input.key != null
      ? { ...input.payload, _key: input.key }
      : input.payload;

    if (input.key != null) {
      const dup = await this.repository.findPendingDeliveredIdByTopicKey(
        executor,
        input.topic,
        input.key,
      );
      if (dup != null) return dup;
    }

    try {
      const id = await this.repository.insertEvent(executor, {
        topic: input.topic,
        payload,
        status: "pending",
        attempts: 0,
      });

      return id;
    } catch (e) {
      // Race dedupe: transaction lain menginsert (topic, key) sama di antara
      // pre-check dan insert — kembalikan id baris lama, bukan error.
      const err = e as { code?: string; constraint?: string };
      if (
        err.code === "23505" &&
        err.constraint === "uq_outbox_topic_key_pending" &&
        input.key != null
      ) {
        const dup = await this.repository.findLiveIdByTopicKey(
          executor,
          input.topic,
          input.key,
        );
        if (dup != null) return dup;
      }
      throw e;
    }
  }

  /**
   * Ambil event pending yang sudah jatuh tempo (available_at <= now),
   * urut created_at, MAKS `limit` baris — FOR UPDATE SKIP LOCKED di dalam
   * transaksi sendiri supaya aman dipanggil bersamaan dari banyak worker.
   *
   * Catatan: lock lepas saat transaksi ini commit; worker sesungguhnya
   * akan memproses lalu UPDATE status di tx-nya sendiri (relay BullMQ).
   */
  async pollPending(limit = 50): Promise<OutboxEventRow[]> {
    return this.unitOfWork.withTransaction(async (tx) =>
      this.repository.pollPending(tx, limit),
    );
  }

  /**
   * Poll BERDASARKAN TOPIK (read-only — pemakai pertama: sweep ECOM konsumen
   * in-process M52/M56/M24; relay worker BullMQ belum ada). FOR UPDATE SKIP
   * LOCKED dalam transaksi sendiri — aman dipanggil bersamaan; lock lepas
   * saat commit, pemroses menandai via `tandaiDelivered` di tx-nya sendiri.
   */
  async pollPendingByTopics(topics: string[], limit = 50): Promise<OutboxEventRow[]> {
    return this.unitOfWork.withTransaction(async (tx) =>
      this.repository.pollPendingByTopics(tx, topics, limit),
    );
  }

  /** Tandai event id SELESAI diproses konsumen (status delivered) — read-side. */
  async tandaiDelivered(id: number): Promise<void> {
    await this.unitOfWork.withTransaction(async (tx) =>
      this.repository.tandaiDelivered(tx, id),
    );
  }
}
