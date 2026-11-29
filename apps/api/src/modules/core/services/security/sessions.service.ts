/**
 * Service SESI & LOG LOGIN — port perilaku mock `fetchSessions`,
 * `revokeSession`, `fetchLoginAudit` (apps/web/src/modules/system/mock/api.ts)
 * ke Postgres + kernel core.
 *
 *  - Query Drizzle & mapper baris→VIEW kini di `SessionsRepository`
 *    (executor `Db | Tx` diteruskan service); service = orkestrasi:
 *    urutan validasi → `uow.withTransaction` → repo + `audit.append(tx)`.
 *  - `revokeSession` menulis `is_valid=false` + `revoked_at` DI DALAM tx dan
 *    mencatat audit — JwtAuthGuard menolak sesi mati secara alami di
 *    request berikutnya (validasi server-side per request).
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService, type AuditActor } from "@/core/audit";
import { DB } from "@/core/database/database-tokens";
import { DomainError, type Page, type ParsedPageRequest } from "@/core/common";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import type { LoginAuditEntry, SessionRow } from "@nexierp/schemas";

import { SessionsRepository } from "@/modules/core/repositories/security/sessions.repository";

@Injectable()
export class SessionsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: SessionsRepository,
  ) {}

  /**
   * Port `fetchSessions` — SATU HALAMAN sesi (paging server): `search` satu
   * kata kunci lintas kolom (user, IP, user agent, device); sort di-whitelist
   * (anti-injection ORDER BY), default `-login_at` + tie-break id
   * deterministik. Delegasi penuh ke repo (baca non-transaksi).
   */
  async pageSessions(
    req: ParsedPageRequest,
    opts: { search?: string } = {},
  ): Promise<Page<SessionRow>> {
    return this.repo.pageSessions(this.db, req, opts);
  }

  /**
   * Port `revokeSession` — sesi tidak ada → 404 SYS-404 (mock melempar
   * Error "Sesi tidak ditemukan"); sisanya: update + audit `revoke` warning
   * dalam SATU transaksi (baris + nilai update dibangun di sini).
   */
  async revokeSession(sessionId: number, actor: AuditActor): Promise<void> {
    await this.uow.withTransaction(async (tx: Tx) => {
      const row = await this.repo.muatSession(tx, sessionId);
      if (!row) {
        throw DomainError.notFound(
          `Sesi ${sessionId} tidak ditemukan.`,
          "SYS-404",
        );
      }
      await this.repo.revokeSession(tx, sessionId);
      await this.audit.append(tx, [
        {
          actor,
          moduleKey: "system",
          entityType: "session",
          entityId: String(sessionId),
          action: "revoke",
          beforeValue: { is_valid: row.isValid },
          afterValue: { is_valid: false },
          severity: "warning",
        },
      ]);
    });
  }

  /**
   * Port `fetchLoginAudit` + pagination — filter opsional `username` dan
   * `success` (query flat konvensi §6), `search` satu kata kunci lintas
   * kolom (username/IP/user agent), default urut attempted_at DESC.
   * Delegasi penuh ke repo (baca non-transaksi).
   */
  async pageLoginAudit(
    req: ParsedPageRequest,
    opts: { username?: string; success?: boolean; search?: string } = {},
  ): Promise<Page<LoginAuditEntry>> {
    return this.repo.pageLoginAudit(this.db, req, opts);
  }
}
