/**
 * Service Overview (Sheet "Overview") — port `fetchOverviewStats`,
 * `fetchRecentAudit` (versi read-only sederhana;
 * audit-trail penuh = modul security) ke MODEL v2.
 *
 * Statistik kini juga membaca registry IAM v2: jumlah `core_routes` dan
 * `core_permissions` aktif (deviasi tercatat: dua field tambahan di luar
 * systemOverviewStatsSchema — additif, tidak mematahkan kontrak lama).
 *
 * Query Drizzle milik OverviewRepository (repositories/rbac) — service hanya
 * delegasi baca non-transaksi; mapper baris audit → VIEW (`toAuditTrailView`)
 * hidup di repo security/audit-trail dan dipakai overview repo.
 */
import { Inject, Injectable } from "@nestjs/common";

import { DB } from "@/core/database/database-tokens";
import type { Db } from "@/core/database/unit-of-work";

import { OverviewRepository } from "@/modules/core/repositories/rbac/overview.repository";
import type { SystemOverviewStatsV2 } from "@/modules/core/types/overview-types";

@Injectable()
export class SystemOverviewService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly repo: OverviewRepository,
  ) {}

  /**
   * Statistik kesehatan akses — port `fetchOverviewStats` (mock api.ts:209):
   * total/aktif/terkunci, MFA aktif, sesi valid, login gagal 24 jam,
   * jumlah role, jumlah route & permission, audit hari ini.
   */
  async stats(): Promise<SystemOverviewStatsV2> {
    return this.repo.stats(this.db);
  }

  /**
   * N audit trail terbaru — port `fetchRecentAudit` (read-only sederhana;
   * endpoint audit-trail penuh milik modul security).
   */
  async recentAudit(limit: number) {
    return this.repo.recentAudit(this.db, limit);
  }
}
