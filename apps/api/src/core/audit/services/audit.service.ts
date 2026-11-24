/**
 * Audit trail pusat — append-only ke `core_audit_trail`.
 *
 * Port perilaku `pushAudit` (apps/web/src/db/db.ts) ke server dengan
 * penegakan keamanan audit P1 (docs/audit-backend-core.md §C):
 *  - aktor (`id_core_users`) diambil dari JWT (req.user) oleh CALLER —
 *    TIDAK PERNAH dari payload client;
 *  - ditulis di DALAM transaksi bisnis yang sama (`Db | Tx` dari
 *    `UnitOfWork.withTransaction`) sehingga audit ikut commit/rollback.
 *
 * `moduleKey` (natural key core_modules) di-resolve ke FK numerik
 * `id_core_modules` di executor yang sama dengan entri.
 *
 * Query hidup di `AuditRepository` — service hanya orkestrasi (urutan,
 * nilai insert, idempotensi) + kontrak `method(executor, ...)`.
 */
import { Injectable } from "@nestjs/common";
import { randomBytes } from "node:crypto";

import type { Db, Tx } from "@/core/database/unit-of-work";
import { AuditRepository } from "@/core/audit/repositories/audit.repository";
import type {
  AuditAppendInput,
  AuditAppendResult,
} from "@/core/audit/types/audit-types";

@Injectable()
export class AuditService {
  constructor(private readonly repository: AuditRepository) {}

  /**
   * Tulis BANYAK entri audit ke `core_audit_trail` — semua dalam executor
   * yang sama (bila caller memberi Tx, satu batch dalam transaksi itu).
   * Severity default 'info', `at` = sekarang, `request_id` di-generate
   * bila aktor tidak membawanya.
   */
  async append(executor: Db | Tx, entries: AuditAppendInput[]): Promise<AuditAppendResult> {
    if (entries.length === 0) return { ids: [] };

    // Resolve natural key modul → id sekali untuk seluruh batch (satu query,
    // bukan per entri — pushAudit mockup lookup per panggilan).
    const moduleKeys = [
      ...new Set(
        entries
          .map((e) => e.idCoreModules != null ? null : e.moduleKey ?? null)
          .filter((k): k is string => k != null),
      ),
    ];
    const moduleIdByKey = new Map<string, number>();
    if (moduleKeys.length > 0) {
      const rows = await this.repository.scanModuleIdKeys(executor);
      for (const row of rows) {
        if (moduleKeys.includes(row.key)) moduleIdByKey.set(row.key, row.id);
      }
    }

    const values = entries.map((entry) => {
      const idCoreModules
        = entry.idCoreModules
          ?? (entry.moduleKey ? moduleIdByKey.get(entry.moduleKey) ?? null : null);
      return {
        at: new Date(),
        idCoreUsers: entry.actor.idCoreUsers,
        actorName: entry.actor.actorName || "system",
        idCoreModules,
        entityType: entry.entityType,
        entityId: entry.entityId,
        action: entry.action,
        beforeValue: entry.beforeValue ?? null,
        afterValue: entry.afterValue ?? null,
        severity: entry.severity ?? "info",
        ipAddress: entry.actor.ipAddress ?? "",
        userAgent: entry.actor.userAgent ?? "server",
        requestId: entry.actor.requestId ?? `req-${randomBytes(6).toString("hex")}`,
      };
    });

    const inserted = await this.repository.insertEntries(executor, values);

    return { ids: inserted.map((r) => r.id) };
  }

  /**
   * Entri tunggal — gula di atas `append` untuk pemanggilan satu baris.
   */
  async appendOne(executor: Db | Tx, entry: AuditAppendInput): Promise<number> {
    const { ids } = await this.append(executor, [entry]);
    return ids[0];
  }

  /**
   * Cek keberadaan modul by key (util kecil untuk caller yang butuh id
   * sebelum membangun entri) — query langsung di executor.
   */
  async resolveModuleId(executor: Db | Tx, moduleKey: string): Promise<number | null> {
    return this.repository.findModuleIdByKey(executor, moduleKey);
  }
}
