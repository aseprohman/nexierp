/**
 * AuditRepository — SATU-SATUNYA pengguna schema Drizzle untuk area audit:
 *  - scanModuleIdKeys — full-scan `core_modules` (VERBATIM dari service lama;
 *     catatan performa full-scan = temuan terpisah, sengaja TIDAK diubah);
 *  - insertEntries — insert batch `core_audit_trail` `.returning({ id })`;
 *  - findModuleIdByKey — resolve natural key → FK numerik (eq + LIMIT 1).
 *
 * Semua method menerima `exec: Db | Tx` sebagai parameter pertama — nilai
 * insert DIBANGUN di service; repository hanya menulis/baca.
 */
import { Inject, Injectable } from "@nestjs/common";
import { eq } from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import { coreAuditTrail, coreModules } from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type {
  AuditSeverity,
  AuditSnapshot,
} from "@/core/audit/types/audit-types";

/** Satu baris insert `core_audit_trail` — dibangun service, ditulis repo. */
export interface AuditInsertValues {
  at: Date;
  idCoreUsers: number | null;
  actorName: string;
  idCoreModules: number | null;
  entityType: string;
  entityId: string;
  action: string;
  beforeValue: AuditSnapshot | null;
  afterValue: AuditSnapshot | null;
  severity: AuditSeverity;
  ipAddress: string;
  userAgent: string;
  requestId: string;
}

@Injectable()
export class AuditRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * Full-scan `core_modules` — VERBATIM dari service lama: select semua
   * baris, filter per-key dilakukan pemanggil (service) via `includes`.
   */
  async scanModuleIdKeys(
    exec: Db | Tx,
  ): Promise<Array<{ id: number; key: string }>> {
    return exec.select({ id: coreModules.id, key: coreModules.key }).from(coreModules);
  }

  /** Insert batch `core_audit_trail`, kembalikan id baris baru. */
  async insertEntries(
    exec: Db | Tx,
    values: AuditInsertValues[],
  ): Promise<Array<{ id: number }>> {
    return exec.insert(coreAuditTrail).values(values).returning({ id: coreAuditTrail.id });
  }

  /** Natural key modul → id, null bila tidak terdaftar. */
  async findModuleIdByKey(exec: Db | Tx, moduleKey: string): Promise<number | null> {
    const [row] = await exec
      .select({ id: coreModules.id })
      .from(coreModules)
      .where(eq(coreModules.key, moduleKey as typeof coreModules.key.enumValues[number]))
      .limit(1);
    return row?.id ?? null;
  }
}
