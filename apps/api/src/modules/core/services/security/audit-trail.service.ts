/**
 * Service AUDIT TRAIL pusat — port perilaku mock `fetchAuditTrail` dan
 * `exportAuditTrail` (apps/web/src/modules/system/mock/api.ts) ke SQL.
 *
 *  - Query Drizzle & mapper baris→VIEW kini di `AuditTrailRepository`
 *    (executor `Db | Tx` diteruskan service); service = orkestrasi:
 *    filter → repo (baca non-transaksi) → aksi ekspor tercatat via
 *    `uow.withTransaction` + `audit.append(tx)`.
 *  - Ekspor CSV: konversi (`toCsv` + nama attachment) TETAP di service
 *    (server-side; mockup mengekspor XLSX client-side — deviasi tercatat;
 *    job `report.export` → MinIO menyusul). Aksi ekspor TETAP tercatat
 *    sebagai baris `export` di trail (R11, port mock).
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService, type AuditActor } from "@/core/audit";
import { DB } from "@/core/database/database-tokens";
import type { Page, ParsedPageRequest } from "@/core/common";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import type { AuditTrailEntry } from "@nexierp/schemas";

import { AuditTrailRepository } from "@/modules/core/repositories/security/audit-trail.repository";
import { toCsv, csvAttachmentFilename } from "@/modules/core/shared/csv";
import { CSV_HEADERS, type AuditTrailFilter } from "@/modules/core/types/security-types";

/** Kontrak filter ekspor kembali dari file ini (sumber: types/security-types). */
export type { AuditTrailFilter };

@Injectable()
export class AuditTrailService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: AuditTrailRepository,
  ) {}

  /**
   * Port `fetchAuditTrail` + pagination — urutan default `at DESC, id DESC`
   * (port sort mock); sort query dibatasi whitelist kolom waktu/id.
   * Delegasi penuh ke repo (baca non-transaksi).
   */
  async pageAuditTrail(
    filter: AuditTrailFilter,
    req: ParsedPageRequest,
  ): Promise<Page<AuditTrailEntry>> {
    return this.repo.pageAuditTrail(this.db, filter, req);
  }

  /** Opsi dropdown aksi — distinct ringan (maks 200), delegasi repo. */
  async listActions(): Promise<string[]> {
    return this.repo.listActions(this.db);
  }

  /**
   * Port `exportAuditTrail` — TANPA pagination (seluruh baris cocok, urut
   * at DESC). Aksi ekspor tercatat di trail dalam tx (afterValue: filter,
   * rows, format csv — port mock, R11). Return csv + nama attachment.
   */
  async exportCsv(
    filter: AuditTrailFilter,
    actor: AuditActor,
  ): Promise<{ csv: string; rows: number; contentDisposition: string }> {
    const views = await this.repo.listEkspor(this.db, filter);
    const csv = toCsv(
      CSV_HEADERS,
      views.map((v) => [
        v.id,
        v.at,
        v.actorUserId,
        v.actorName,
        v.moduleKey,
        v.entityType,
        v.entityId,
        v.action,
        v.severity,
        v.beforeValue,
        v.afterValue,
        v.ipAddress,
        v.userAgent,
        v.requestId,
      ]),
    );

    await this.uow.withTransaction(async (tx: Tx) => {
      await this.audit.append(tx, [
        {
          actor,
          moduleKey: "system",
          entityType: "audit_trail",
          entityId: "*",
          action: "export",
          afterValue: {
            filter: JSON.stringify(filter),
            rows: views.length,
            format: "csv",
          },
          severity: "warning",
        },
      ]);
    });

    return {
      csv,
      rows: views.length,
      contentDisposition: csvAttachmentFilename("audit-trail", new Date()),
    };
  }
}
