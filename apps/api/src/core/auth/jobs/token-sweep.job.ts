/**
 * Job SWEEP token auth — pola baku BullMQ (`core/redis/job-siklus.ts`,
 * konversi dari loop `setTimeout` 2026-11-25): repeatable job scheduler per
 * interval env `AUTH_TOKEN_SWEEP_INTERVAL_MS` (default 6 jam; dibaca ulang
 * tiap eksekusi; 0 = job mati — tick dorman 60 dtk). Multi-instance aman:
 * satu scheduler diproses tepat satu worker lintas instance. SATU siklus =
 * SATU delegasi `AuthService.sweepTokenKedaluwarsa()`.
 *
 * Target: `core_auth_tokens` [SESSION] (ddl/81) — token kedaluwarsa (terpakai
 * maupun tidak) dihapus; jejak kirim email tetap hidup di core_mail_log.
 */
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";

import { AuthService } from "@/core/auth/services/auth.service";
import { EnvService } from "@/core/config/services/env.service";
import { JobSiklusBullMQ } from "@/core/redis/job-siklus";

/** Queue BullMQ milik modul core/auth — satu queue per modul. */
const NAMA_QUEUE = "nexierp.auth";
/** Id scheduler repeatable — dedup lintas instance by design. */
const NAMA_JOB = "auth.token-sweep";

@Injectable()
export class TokenSweepJob implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TokenSweepJob.name);
  private readonly siklus: JobSiklusBullMQ;

  constructor(env: EnvService, auth: AuthService) {
    this.siklus = new JobSiklusBullMQ({
      namaQueue: NAMA_QUEUE,
      namaJob: NAMA_JOB,
      intervalMs: () => env.authTokenSweepIntervalMs,
      eksekusi: async () => {
        const dihapus = await auth.sweepTokenKedaluwarsa();
        if (dihapus > 0) {
          this.logger.log(`Sweep token auth: ${dihapus} token kedaluwarsa dihapus.`);
        }
      },
      redisUrl: env.redisUrl,
      logger: this.logger,
    });
  }

  /** Mulai antrean BullMQ — tidak pernah throw ke kernel. */
  onModuleInit(): void {
    void this.siklus.mulai();
  }

  async onModuleDestroy(): Promise<void> {
    await this.siklus.berhenti();
  }
}
