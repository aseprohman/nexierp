/**
 * OverviewRepository — SATU-SATUNYA pengguna schema Drizzle fitur OVERVIEW
 * modul CORE (query hitung atas `core_users` + `core_user_mfa` +
 * `core_sessions` + `core_login_audit` + `core_roles` + `core_routes` +
 * `core_permissions` + `core_audit_trail`).
 *
 * Query diambil VERBATIM dari `rbac/overview.service.ts` (refactor gelombang
 * 2/3 — service tinggal memanggil repo). `stats` mengembalikan agregat
 * hitung — tipe hasil `SystemOverviewStatsV2` dari
 * `@/modules/core/types/overview-types`; `recentAudit` memetakan baris
 * audit → VIEW memakai mapper `toAuditTrailView` DIIMPOR dari repo
 * security/audit-trail (satu sumber mapper — tanpa duplikasi).
 *
 * Semua method menerima executor `exec: Db | Tx` — pemanggil (service)
 * meneruskan `this.db` untuk baca non-transaksi.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, count, desc, eq, gt, isNull, sql } from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import {
  coreAuditTrail,
  coreLoginAudit,
  coreModules,
  corePermissions,
  coreRoles,
  coreRoutes,
  coreSessions,
  coreUserMfa,
  coreUsers,
} from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type { AuditTrailEntry, ModuleKey } from "@nexierp/schemas";

import { isoRequired } from "@/modules/core/shared/views";
import type { SystemOverviewStatsV2 } from "@/modules/core/types/overview-types";

/** Baris mentah core_audit_trail (subset recentAudit overview). */
type AuditTrailDbRow = typeof coreAuditTrail.$inferSelect;

/** Mapper baris → AuditTrailEntry (port `auditToView`) — moduleKey dari JOIN. */
function toAuditTrailView(
  r: AuditTrailDbRow,
  moduleKey: ModuleKey | null,
): AuditTrailEntry {
  return {
    id: r.id,
    at: isoRequired(r.at),
    actorUserId: r.idCoreUsers,
    actorName: r.actorName,
    moduleKey,
    entityType: r.entityType,
    entityId: r.entityId,
    action: r.action,
    beforeValue: r.beforeValue ?? null,
    afterValue: r.afterValue ?? null,
    severity: r.severity,
    ipAddress: r.ipAddress,
    userAgent: r.userAgent,
    requestId: r.requestId,
  };
}

@Injectable()
export class OverviewRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * Statistik kesehatan akses — port `fetchOverviewStats` (mock api.ts:209):
   * total/aktif/terkunci, MFA aktif, sesi valid, login gagal 24 jam,
   * jumlah role, jumlah route & permission, audit hari ini.
   */
  async stats(exec: Db | Tx): Promise<SystemOverviewStatsV2> {
    const now = new Date();
    const nowMs = now.getTime();
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0); // port: awal hari lokal server

    const [
      userAgg,
      mfaCount,
      sessionCount,
      failedLogin,
      roleCount,
      routeCount,
      permissionCount,
      auditToday,
    ] = await Promise.all([
      exec
        .select({
          total: count(),
          active:
            sql<number>`count(*) filter (where ${coreUsers.isActive})`.mapWith(
              Number,
            ),
          locked:
            sql<number>`count(*) filter (where ${coreUsers.lockedUntil} > ${now})`.mapWith(
              Number,
            ),
        })
        .from(coreUsers),
      exec
        .select({ total: count() })
        .from(coreUserMfa)
        .where(eq(coreUserMfa.enabled, true)),
      exec
        .select({ total: count() })
        .from(coreSessions)
        .where(
          and(
            eq(coreSessions.isValid, true),
            isNull(coreSessions.revokedAt),
            gt(coreSessions.expiresAt, now),
          ),
        ),
      exec
        .select({ total: count() })
        .from(coreLoginAudit)
        .where(
          and(
            eq(coreLoginAudit.success, false),
            gt(coreLoginAudit.attemptedAt, new Date(nowMs - 86_400_000)),
          ),
        ),
      exec.select({ total: count() }).from(coreRoles),
      exec.select({ total: count() }).from(coreRoutes),
      // "permissions" = jumlah SET (core_permissions) aktif — bukan count route
      // (route terhitung terpisah di `routes`).
      exec
        .select({ total: count() })
        .from(corePermissions)
        .where(eq(corePermissions.status, "active")),
      exec
        .select({ total: count() })
        .from(coreAuditTrail)
        .where(gt(coreAuditTrail.at, dayStart)), // port: >= awal hari lokal
    ]);

    return {
      totalUsers: Number(userAgg[0]?.total ?? 0),
      activeUsers: Number(userAgg[0]?.active ?? 0),
      lockedUsers: Number(userAgg[0]?.locked ?? 0),
      mfaUsers: Number(mfaCount[0]?.total ?? 0),
      activeSessions: Number(sessionCount[0]?.total ?? 0),
      failedLogins24h: Number(failedLogin[0]?.total ?? 0),
      roles: Number(roleCount[0]?.total ?? 0),
      routes: Number(routeCount[0]?.total ?? 0),
      permissions: Number(permissionCount[0]?.total ?? 0),
      auditToday: Number(auditToday[0]?.total ?? 0),
    };
  }

  /**
   * N audit trail terbaru — port `fetchRecentAudit` (read-only sederhana;
   * endpoint audit-trail penuh milik modul security). Verbatim query service
   * (`limit` di-clamp 1..100); moduleKey di-resolve dari FK (LEFT JOIN
   * core_modules) dan baris dipetakan `toAuditTrailView` (impor repo
   * security/audit-trail — JANGAN duplikasi mapper).
   */
  async recentAudit(exec: Db | Tx, limit: number): Promise<AuditTrailEntry[]> {
    const rows = await exec
      .select({ entry: coreAuditTrail, moduleKey: coreModules.key })
      .from(coreAuditTrail)
      .leftJoin(coreModules, eq(coreAuditTrail.idCoreModules, coreModules.id))
      .orderBy(desc(coreAuditTrail.at), desc(coreAuditTrail.id))
      .limit(Math.min(Math.max(limit, 1), 100));
    return rows.map((r) => toAuditTrailView(r.entry, r.moduleKey ?? null));
  }
}
