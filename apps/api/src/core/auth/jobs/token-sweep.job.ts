/**
 * Job SWEEP token auth — pola baku (`ecom/jobs/pesanan-sweep.job.ts`): loop
 * `setTimeout` dinamis dari `onModuleInit`, interval DIHITUNG ULANG tiap
 * siklus dari env `AUTH_TOKEN_SWEEP_INTERVAL_MS` (default 6 jam; 0 = job
 * mati — jeda 60 dtk tetap berjalan agar pola konsisten); guard overlap;
 * `onModuleDestroy` clear timer; try/catch — tidak pernah throw ke kernel;
 * SATU siklus = SATU delegasi `AuthService.sweepTokenKedaluwarsa()`.
 *
 * Target: `core_auth_tokens` [SESSION] (ddl/81) — token kedaluwarsa (terpakai
 * maupun tidak) dihapus; jejak kirim email tetap hidup di core_mail_log.
 */
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";

import { AuthService } from "@/core/auth/services/auth.service";
import {
  AUTH_TOKEN_SWEEP_AWAL_MS,
  AUTH_TOKEN_SWEEP_MATI_MS,
} from "@/core/auth/types/auth-types";
import { EnvService } from "@/core/config/services/env.service";

@Injectable()
export class TokenSweepJob implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TokenSweepJob.name);

  /** Handle setTimeout aktif — dibatalkan onModuleDestroy. */
  private timer: ReturnType<typeof setTimeout> | null = null;

  /** Guard overlap — true selama satu siklus berjalan. */
  private siklusBerjalan = false;

  constructor(
    private readonly env: EnvService,
    private readonly auth: AuthService,
  ) {}

  /** Mulai loop setTimeout dinamis — tidak pernah throw ke kernel. */
  onModuleInit(): void {
    this.jadwalkan(AUTH_TOKEN_SWEEP_AWAL_MS);
    this.logger.log(
      "Job sweep token auth aktif (interval dari AUTH_TOKEN_SWEEP_INTERVAL_MS).",
    );
  }

  onModuleDestroy(): void {
    if (this.timer != null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /* -------------------------------------------------------------- */
  /* Internal                                                        */
  /* -------------------------------------------------------------- */

  /** Jadwalkan siklus berikutnya — interval DIHITUNG ULANG tiap siklus. */
  private jadwalkan(delayMs: number): void {
    if (this.timer != null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void this.jalankanSiklus();
    }, delayMs);
  }

  /** Jalankan satu siklus lalu jadwalkan ulang — selalu jadwalkan ulang. */
  private async jalankanSiklus(): Promise<void> {
    let delayMs = AUTH_TOKEN_SWEEP_MATI_MS;
    try {
      delayMs = await this.siklus();
    } catch (err) {
      this.logger.warn(
        `Siklus sweep token auth gagal — lanjut siklus berikut: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    } finally {
      this.jadwalkan(delayMs);
    }
  }

  /** Satu siklus — return jeda (ms); guard overlap: skip bila masih jalan. */
  private async siklus(): Promise<number> {
    if (this.siklusBerjalan) return AUTH_TOKEN_SWEEP_MATI_MS;
    this.siklusBerjalan = true;
    try {
      const interval = this.env.authTokenSweepIntervalMs;
      if (interval <= 0) return AUTH_TOKEN_SWEEP_MATI_MS;
      const dihapus = await this.auth.sweepTokenKedaluwarsa();
      if (dihapus > 0) {
        this.logger.log(`Sweep token auth: ${dihapus} token kedaluwarsa dihapus.`);
      }
      return interval;
    } finally {
      this.siklusBerjalan = false;
    }
  }
}
