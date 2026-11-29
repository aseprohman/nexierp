/**
 * JobSiklusBullMQ — pola baku job siklus di atas antrean BullMQ (Redis),
 * pengganti loop `setTimeout` rekursif (keputusan pemilik 2026-11-25,
 * arsitektur "BullMQ+Redis" — skill arsitektur-backend-nestjs).
 *
 * Multi-instance AMAN by design: interval dikonversi menjadi JOB SCHEDULER
 * repeatable (`upsertJobScheduler` every) — BullMQ menjamin satu scheduler
 * diproses TEPAT SATU worker lintas semua instance API; worker in-process
 * (keputusan pemilik: tanpa unit deploy apps/worker).
 *
 * Kontrak pola baku lama yang DIPERTAHANKAN:
 *  - interval DIBACA ULANG tiap eksekusi (module-config/env) — berubah →
 *    scheduler di-upsert ulang tanpa restart; `0` = job mati (tick dorman
 *    60 dtk tanpa aksi, tick tetap jalan agar config hidup terbaca);
 *  - guard overlap in-process — tick bertumpuk saat siklus > interval
 *    (skip, bukan antre);
 *  - tidak pernah throw ke kernel — error siklus di-log, tick berikut jalan;
 *  - `berhenti()` menunggu siklus berjalan selesai lalu tutup worker/queue;
 *  - SATU siklus = SATU delegasi `opsi.eksekusi()`.
 *
 * Boot: scheduler di-upsert + SATU job kickoff (delay 10 dtk, jobId dedup
 * antar-instance) — meniru "jeda awal" pola lama tanpa menunggu interval
 * penuh sebelum eksekusi pertama.
 *
 * Redis mati = antrean berhenti sementara (keputusan pemilik 2026-11-25):
 * worker reconnect otomatis, tick terlewat dilanjutkan di tick berikutnya;
 * bila Redis belum siap saat boot, `mulai()` mencoba ulang tiap 60 dtk.
 */
import { Logger } from "@nestjs/common";
import { Queue, Worker, type JobsOptions } from "bullmq";
import type { Redis } from "ioredis";

import { buatKoneksiRedis } from "./koneksi-redis";

/** Tick dorman saat interval 0 (job mati) — pola baku lama. */
export const TICK_MATI_MS = 60_000;
/** Lantai interval scheduler — anti siklus tak-wajar dari config rusak. */
export const INTERVAL_MINIMAL_MS = 1_000;
/** Jeda job kickoff pertama setelah boot (pola "jeda awal" lama). */
export const JEDA_KICKOFF_MS = 10_000;
/** Jeda coba-ulang `mulai()` bila Redis belum siap saat boot. */
export const JEDA_MULAI_ULANG_MS = 60_000;

/** Retensi histori job — anti membesar tanpa batas di Redis. */
const OPSI_RETENSI: JobsOptions = {
  removeOnComplete: { age: 3_600_000, count: 50 },
  removeOnFail: { age: 86_400_000, count: 200 },
};

export interface OpsiJobSiklus {
  /** Nama queue BullMQ — satu per modul (mis. "nexierp.wa"). */
  namaQueue: string;
  /** Nama job = id scheduler repeatable (mis. "wa.pesan-kirim"). */
  namaJob: string;
  /** Interval ms DIBACA ULANG tiap eksekusi; <=0 = mati. */
  intervalMs: () => number;
  /** SATU siklus = SATU delegasi service. */
  eksekusi: () => Promise<unknown>;
  /** URL Redis (EnvService.redisUrl()) — scheduler & worker hidup di situ. */
  redisUrl: string;
  logger: Logger;
}

/** Pemilihan `every` scheduler murni — teruji unit (job-siklus.spec.ts). */
export function pilihEveryMs(intervalMs: number): number {
  return intervalMs > 0
    ? Math.max(intervalMs, INTERVAL_MINIMAL_MS)
    : TICK_MATI_MS;
}

function pesan(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export class JobSiklusBullMQ {
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  private koneksi: Redis[] = [];
  private timerMulaiUlang: ReturnType<typeof setTimeout> | null = null;
  private berhentiDiminta = false;
  /** Guard overlap in-process — tick bertumpuk saat siklus > interval. */
  private siklusBerjalan = false;

  constructor(private readonly opsi: OpsiJobSiklus) {}

  /** Buat queue + worker + sinkronkan scheduler — tidak pernah throw ke kernel. */
  async mulai(): Promise<void> {
    this.berhentiDiminta = false;
    try {
      const koneksiQueue = buatKoneksiRedis(this.opsi.redisUrl);
      const koneksiWorker = buatKoneksiRedis(this.opsi.redisUrl);
      this.koneksi = [koneksiQueue, koneksiWorker];
      for (const k of this.koneksi) {
        k.on("error", (err) =>
          this.opsi.logger.warn(
            `${this.opsi.namaJob}: koneksi Redis putus — antrean menunggu pulih (${pesan(err)}).`,
          ),
        );
      }
      this.queue = new Queue(this.opsi.namaQueue, { connection: koneksiQueue });
      this.worker = new Worker(
        this.opsi.namaQueue,
        async () => this.siklus(),
        { connection: koneksiWorker, concurrency: 1 },
      );
      this.worker.on("error", (err) =>
        this.opsi.logger.warn(`Worker ${this.opsi.namaJob}: ${pesan(err)}`),
      );
      await this.sinkronkanJadwal();
      // Kickoff pertama (pola "jeda awal" lama) — jobId sama = dedup antar
      // instance yang boot bersamaan; selesai/hilang → boot berikut kick
      // lagi. jobId tanpa ':' — BullMQ v6 melarang ':' pada custom id.
      // Best-effort: gagal kickoff TIDAK membatalkan infrastruktur (scheduler
      // tetap jalan; tanpa kickoff eksekusi pertama menunggu interval penuh).
      try {
        await this.queue.add(
          this.opsi.namaJob,
          {},
          {
            ...OPSI_RETENSI,
            jobId: `${this.opsi.namaJob}-kick`,
            delay: JEDA_KICKOFF_MS,
            attempts: 1,
          },
        );
      } catch (err) {
        this.opsi.logger.warn(
          `Kickoff ${this.opsi.namaJob} gagal — eksekusi pertama menunggu tick scheduler: ${pesan(err)}`,
        );
      }
      this.opsi.logger.log(
        `Job ${this.opsi.namaJob} aktif via BullMQ (queue ${this.opsi.namaQueue}).`,
      );
    } catch (err) {
      this.opsi.logger.warn(
        `Job ${this.opsi.namaJob} menunda mulai (Redis belum siap?): ${pesan(err)} — coba ulang ${JEDA_MULAI_ULANG_MS / 1000} dtk.`,
      );
      this.jadwalkanMulaiUlang();
    }
  }

  /** Tutup worker + queue + koneksi — menunggu siklus berjalan selesai. */
  async berhenti(): Promise<void> {
    this.berhentiDiminta = true;
    if (this.timerMulaiUlang != null) {
      clearTimeout(this.timerMulaiUlang);
      this.timerMulaiUlang = null;
    }
    try {
      if (this.worker != null) await this.worker.close();
      if (this.queue != null) await this.queue.close();
    } catch (err) {
      this.opsi.logger.warn(`Job ${this.opsi.namaJob} berhenti dengan catatan: ${pesan(err)}`);
    } finally {
      // disconnect() = putus paksa tanpa menunggu reply — shutdown tetap cepat.
      for (const k of this.koneksi.splice(0)) k.disconnect();
      this.queue = null;
      this.worker = null;
    }
  }

  /* ------------------------------------------------------------ */
  /* Internal                                                      */
  /* ------------------------------------------------------------ */

  /** Coba `mulai()` lagi bila Redis belum siap saat boot. */
  private jadwalkanMulaiUlang(): void {
    if (this.berhentiDiminta || this.timerMulaiUlang != null) return;
    this.timerMulaiUlang = setTimeout(() => {
      this.timerMulaiUlang = null;
      void this.mulai();
    }, JEDA_MULAI_ULANG_MS);
  }

  /**
   * Upsert scheduler repeatable dari interval TERKINI — `override: true`
   * menggantikan jadwal lama (interval config berubah → berlaku tanpa
   * restart); interval 0 → tick dorman 60 dtk (handler skip, config tetap
   * dibaca tiap tick sehingga job hidup lagi saat config > 0).
   */
  private async sinkronkanJadwal(): Promise<void> {
    if (this.queue == null) return;
    const every = pilihEveryMs(this.opsi.intervalMs());
    await this.queue.upsertJobScheduler(
      this.opsi.namaJob,
      { every },
      { name: this.opsi.namaJob, opts: { ...OPSI_RETENSI, attempts: 1 } },
    );
  }

  /** Satu eksekusi handler — interval disinkronkan; 0 / overlap → skip. */
  private async siklus(): Promise<void> {
    try {
      if (this.opsi.intervalMs() <= 0) return; // job mati — tick dorman
      if (this.siklusBerjalan) return; // overlap in-process
      this.siklusBerjalan = true;
      try {
        await this.opsi.eksekusi();
        await this.sinkronkanJadwal(); // baca interval SEGAR pasca-siklus
      } finally {
        this.siklusBerjalan = false;
      }
    } catch (err) {
      this.opsi.logger.warn(
        `Siklus ${this.opsi.namaJob} gagal — lanjut tick berikut: ${pesan(err)}`,
      );
    }
  }
}
