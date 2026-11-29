/**
 * SessionsRepository — SATU-SATUNYA pengguna schema Drizzle fitur SESI & LOG
 * LOGIN modul core (tabel `core_sessions` + `core_login_audit`).
 *
 * Query dipindah VERBATIM dari `security/sessions.service.ts` (gelombang 2
 * refactor modul core); mapper baris→VIEW (`toSessionView`,
 * `toLoginAuditView`) dipindah dari `security/security.mappings.ts` — kontrak
 * VIEW = `@nexierp/schemas` (core).
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama (revoke: update + audit dalam SATU tx)
 * atau `this.db` untuk baca non-transaksi.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, count, desc, eq, ilike, or, type SQL } from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import { coreLoginAudit, coreSessions } from "@/core/database/schema/core";
import {
  buildPage,
  drizzlePageBounds,
  type Page,
  type ParsedPageRequest,
} from "@/core/common";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type { LoginAuditEntry, SessionRow } from "@nexierp/schemas";

import { iso, isoRequired } from "@/modules/core/shared/views";

/** Baris mentah core_sessions (dipakai service via type import). */
export type SessionDbRow = typeof coreSessions.$inferSelect;
/** Baris mentah core_login_audit. */
export type LoginAuditDbRow = typeof coreLoginAudit.$inferSelect;

// ---------------------------------------------------------------------------
// Mapper baris → view (port security.mappings.ts)
// ---------------------------------------------------------------------------

/** Port `sessionToView` (relations.ts). */
export function toSessionView(r: SessionDbRow): SessionRow {
  return {
    id: r.id,
    userId: r.idCoreUsers,
    userName: r.userName,
    deviceKey: r.deviceKey,
    loginAt: isoRequired(r.loginAt),
    expiresAt: isoRequired(r.expiresAt),
    logoutAt: iso(r.logoutAt),
    revokedAt: iso(r.revokedAt),
    ipAddress: r.ipAddress,
    userAgent: r.userAgent,
    device: r.device,
    isValid: r.isValid,
  };
}

/** Port `loginAuditToView` (relations.ts). */
export function toLoginAuditView(r: LoginAuditDbRow): LoginAuditEntry {
  return {
    id: r.id,
    userId: r.idCoreUsers,
    usernameTried: r.usernameTried,
    success: r.success,
    failReason: r.failReason,
    ipAddress: r.ipAddress,
    userAgent: r.userAgent,
    attemptedAt: isoRequired(r.attemptedAt),
  };
}

/** Search lintas kolom sesi — `${q}` diilike di tiap kolom whitelist. */
function sessionsSearch(q: string): SQL {
  const needle = `%${q}%`;
  return or(
    ilike(coreSessions.userName, needle),
    ilike(coreSessions.ipAddress, needle),
    ilike(coreSessions.userAgent, needle),
    ilike(coreSessions.device, needle),
  ) as SQL;
}

@Injectable()
export class SessionsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Baca — halaman sesi & log login                                  */
  /* ================================================================ */

  /**
   * SATU HALAMAN sesi (paging server): `search` satu kata kunci lintas kolom
   * (user, IP, user agent, device); sort di-whitelist `SORT_COLUMNS`
   * (anti-injection ORDER BY), default `-login_at` (port mock, terbaru login
   * dulu) + tie-break id deterministik.
   */
  async pageSessions(
    exec: Db | Tx,
    req: ParsedPageRequest,
    opts: { search?: string } = {},
  ): Promise<Page<SessionRow>> {
    const where = opts.search ? sessionsSearch(opts.search) : undefined;

    const bounds = drizzlePageBounds(req, {
      login_at: coreSessions.loginAt,
      user_name: coreSessions.userName,
      expires_at: coreSessions.expiresAt,
      id: coreSessions.id,
    });
    const orderBy: SQL[] =
      bounds.orderBy.length > 0
        ? bounds.orderBy
        : [desc(coreSessions.loginAt)];
    orderBy.push(desc(coreSessions.id));

    const [rows, totals] = await Promise.all([
      exec
        .select()
        .from(coreSessions)
        .where(where)
        .orderBy(...orderBy)
        .limit(bounds.limit)
        .offset(bounds.offset),
      exec.select({ value: count() }).from(coreSessions).where(where),
    ]);
    return buildPage(
      rows.map(toSessionView),
      Number(totals[0]?.value ?? 0),
      req,
    );
  }

  /**
   * SATU HALAMAN log login (paging server): filter opsional `username` dan
   * `success` (query flat konvensi §6), `search` satu kata kunci lintas
   * kolom (username/IP/user agent), default urut attempted_at DESC.
   */
  async pageLoginAudit(
    exec: Db | Tx,
    req: ParsedPageRequest,
    opts: { username?: string; success?: boolean; search?: string } = {},
  ): Promise<Page<LoginAuditEntry>> {
    const conds: SQL[] = [];
    if (opts.username)
      conds.push(ilike(coreLoginAudit.usernameTried, `%${opts.username}%`));
    if (opts.success != null)
      conds.push(eq(coreLoginAudit.success, opts.success));
    if (opts.search) {
      const needle = `%${opts.search}%`;
      conds.push(
        or(
          ilike(coreLoginAudit.usernameTried, needle),
          ilike(coreLoginAudit.ipAddress, needle),
          ilike(coreLoginAudit.userAgent, needle),
        ) as SQL,
      );
    }
    const where = conds.length > 0 ? and(...conds) : undefined;

    const bounds = drizzlePageBounds(req, {
      attempted_at: coreLoginAudit.attemptedAt,
      username_tried: coreLoginAudit.usernameTried,
      id: coreLoginAudit.id,
    });
    // Default urutan = port mock (terbaru dulu); tie-break id deterministik.
    const orderBy: SQL[] =
      bounds.orderBy.length > 0
        ? bounds.orderBy
        : [desc(coreLoginAudit.attemptedAt)];
    orderBy.push(desc(coreLoginAudit.id));

    const [rows, totals] = await Promise.all([
      exec
        .select()
        .from(coreLoginAudit)
        .where(where)
        .orderBy(...orderBy)
        .limit(bounds.limit)
        .offset(bounds.offset),
      exec.select({ value: count() }).from(coreLoginAudit).where(where),
    ]);
    return buildPage(
      rows.map(toLoginAuditView),
      Number(totals[0]?.value ?? 0),
      req,
    );
  }

  /* ================================================================ */
  /* Baca — guard baris (revoke)                                      */
  /* ================================================================ */

  /** Satu sesi (id + isValid) — null bila absen; 404 diputuskan service. */
  async muatSession(
    exec: Db | Tx,
    sessionId: number,
  ): Promise<{ id: number; isValid: boolean } | null> {
    const [row] = await exec
      .select({ id: coreSessions.id, isValid: coreSessions.isValid })
      .from(coreSessions)
      .where(eq(coreSessions.id, sessionId))
      .limit(1);
    return row ?? null;
  }

  /* ================================================================ */
  /* Tulis — revoke sesi                                              */
  /* ================================================================ */

  /**
   * Revoke sesi — `is_valid=false` + `revoked_at` (JwtAuthGuard menolak sesi
   * mati secara alami di request berikutnya); pencatatan audit tetap di
   * service dalam transaksi yang sama.
   */
  async revokeSession(exec: Db | Tx, sessionId: number): Promise<void> {
    await exec
      .update(coreSessions)
      .set({ isValid: false, revokedAt: new Date() })
      .where(eq(coreSessions.id, sessionId));
  }
}
