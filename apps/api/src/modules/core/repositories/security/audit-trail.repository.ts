/**
 * AuditTrailRepository — SATU-SATUNYA pengguna schema Drizzle fitur AUDIT
 * TRAIL pusat modul core (tabel `core_audit_trail` JOIN `core_modules`).
 *
 * Query dipindah VERBATIM dari `security/audit-trail.service.ts` (gelombang 2
 * refactor modul core); mapper baris→VIEW (`toAuditTrailView`) dipindah dari
 * `security/security.mappings.ts` — kontrak VIEW = `@nexierp/schemas` (core).
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `this.db` untuk baca non-transaksi. Konversi CSV (`toCsv` + nama
 * attachment) dan pencatatan aksi ekspor tetap di service — di sini hanya
 * query + mapper.
 */
import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  lt,
  or,
  sql,
  type SQL,
} from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import { coreAuditTrail, coreModules } from "@/core/database/schema/core";
import {
  buildPage,
  drizzlePageBounds,
  type Page,
  type ParsedPageRequest,
} from "@/core/common";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type { AuditTrailEntry, ModuleKey } from "@nexierp/schemas";

import { isoRequired } from "@/modules/core/shared/views";
import type { AuditTrailFilter } from "@/modules/core/types/security-types";

/** Baris mentah core_audit_trail (dipakai service via type import). */
export type AuditTrailDbRow = typeof coreAuditTrail.$inferSelect;

/** Mapper baris → AuditTrailEntry (port `auditToView`) — moduleKey dari JOIN. */
export function toAuditTrailView(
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
export class AuditTrailRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * DAFTAR AKSI DISTINCT (sumber opsi dropdown filter halaman) — 1 query
   * ringan `SELECT DISTINCT action … ORDER BY action`, dibatasi 200; mengganti
   * pola lama fetch-semua-di-klien (bloat ~2.4k request, audit 2026-11-25).
   */
  async listActions(exec: Db | Tx): Promise<string[]> {
    const rows = await exec
      .selectDistinct({ action: coreAuditTrail.action })
      .from(coreAuditTrail)
      .orderBy(asc(coreAuditTrail.action))
      .limit(200);
    return rows.map((r) => r.action);
  }

  /**
   * SATU HALAMAN audit trail (paging server) — urutan default `at DESC,
   * id DESC` (port sort mock); sort query dibatasi whitelist kolom waktu/id.
   */
  async pageAuditTrail(
    exec: Db | Tx,
    filter: AuditTrailFilter,
    req: ParsedPageRequest,
  ): Promise<Page<AuditTrailEntry>> {
    const where = this.buildWhere(filter);
    const bounds = drizzlePageBounds(req, {
      at: coreAuditTrail.at,
      id: coreAuditTrail.id,
      severity: coreAuditTrail.severity,
    });
    const orderBy: SQL[] =
      bounds.orderBy.length > 0 ? bounds.orderBy : [desc(coreAuditTrail.at)];
    orderBy.push(desc(coreAuditTrail.id));

    const [rows, totals] = await Promise.all([
      exec
        .select({ row: coreAuditTrail, moduleKey: coreModules.key })
        .from(coreAuditTrail)
        .leftJoin(coreModules, eq(coreAuditTrail.idCoreModules, coreModules.id))
        .where(where)
        .orderBy(...orderBy)
        .limit(bounds.limit)
        .offset(bounds.offset),
      exec
        .select({ value: count() })
        .from(coreAuditTrail)
        .leftJoin(coreModules, eq(coreAuditTrail.idCoreModules, coreModules.id))
        .where(where),
    ]);
    return buildPage(
      rows.map((r) => toAuditTrailView(r.row, r.moduleKey ?? null)),
      Number(totals[0]?.value ?? 0),
      req,
    );
  }

  /**
   * Seluruh baris cocok TANPA pagination (bahan ekspor CSV service) — urut
   * at DESC, id DESC, dibatasi LIMIT 50.000 (guard memori ekspor).
   */
  async listEkspor(
    exec: Db | Tx,
    filter: AuditTrailFilter,
  ): Promise<AuditTrailEntry[]> {
    const where = this.buildWhere(filter);
    const rows = await exec
      .select({ row: coreAuditTrail, moduleKey: coreModules.key })
      .from(coreAuditTrail)
      .leftJoin(coreModules, eq(coreAuditTrail.idCoreModules, coreModules.id))
      .where(where)
      .orderBy(desc(coreAuditTrail.at), desc(coreAuditTrail.id))
      .limit(50000);
    return rows.map((r) => toAuditTrailView(r.row, r.moduleKey ?? null));
  }

  /**
   * Terjemahan filter ke WHERE SQL — paritas filter mock: moduleKey/severity/
   * action exact, `query` teks bebas atas aktor+entitas+aksi+modul.
   * `dateFrom` inklusif mulai awal hari (UTC), `dateTo` inklusif sampai akhir
   * hari (UTC) — argumen query berformat YYYY-MM-DD.
   */
  private buildWhere(filter: AuditTrailFilter): SQL | undefined {
    const conds: SQL[] = [];
    if (filter.moduleKey) conds.push(eq(coreModules.key, filter.moduleKey));
    if (filter.severity)
      conds.push(eq(coreAuditTrail.severity, filter.severity));
    if (filter.action) conds.push(eq(coreAuditTrail.action, filter.action));
    if (filter.query) {
      const like = `%${filter.query}%`;
      // `core_modules.key` bertipe ENUM `core_module_key` — ILIKE tidak punya
      // operator untuk enum (bukti 500 saat filter query aktif, audit
      // 2026-11-25) → cast ke text dulu.
      const text = or(
        ilike(coreAuditTrail.actorName, like),
        ilike(coreAuditTrail.entityType, like),
        ilike(coreAuditTrail.entityId, like),
        ilike(coreAuditTrail.action, like),
        sql`${coreModules.key}::text ilike ${like}`,
      );
      if (text) conds.push(text);
    }
    if (filter.dateFrom) {
      conds.push(
        gte(
          coreAuditTrail.at,
          new Date(`${filter.dateFrom.slice(0, 10)}T00:00:00.000Z`),
        ),
      );
    }
    if (filter.dateTo) {
      // Inklusif: < awal hari berikutnya.
      const end = new Date(`${filter.dateTo.slice(0, 10)}T00:00:00.000Z`);
      end.setUTCDate(end.getUTCDate() + 1);
      conds.push(lt(coreAuditTrail.at, end));
    }
    return conds.length > 0 ? and(...conds) : undefined;
  }
}
