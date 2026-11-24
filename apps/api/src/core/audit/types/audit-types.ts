/**
 * Tipe audit trail kernel — murni (tanpa Nest, tanpa Drizzle).
 *
 * `AuditSeverity`/`AuditSnapshot` cermin lepas nilai enum pg
 * `core_audit_severity` (`info | warning | critical`) dan payload jsonb
 * (`Record<string, unknown>`) — struktur identik dengan skema
 * `core_audit_trail` agar kompatibel dua arah tanpa import schema di sini.
 */

/** Nilai enum pg `core_audit_severity`. */
export type AuditSeverity = "info" | "warning" | "critical";

/** Snapshot jsonb before/after (mirip `AuditSnapshot` schema core). */
export type AuditSnapshot = Record<string, unknown>;

/**
 * Aktor audit — WAJIB dibangun dari req.user (JwtAuthGuard) + request asli.
 * `idCoreUsers: null` hanya untuk proses sistem / aktor tak dikenal.
 */
export interface AuditActor {
  idCoreUsers: number | null;
  actorName: string;
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
}

/** Satu entri audit (satu baris core_audit_trail). */
export interface AuditEntryInput {
  /** Natural key modul (core_modules.key) — di-resolve ke FK numerik. */
  moduleKey?: string | null;
  /** FK numerik — pakai ini bila sudah punya id (lewat daripada moduleKey). */
  idCoreModules?: number | null;
  entityType: string;
  entityId: string;
  action: string;
  /** Default 'info'. */
  severity?: AuditSeverity;
  beforeValue?: AuditSnapshot | null;
  afterValue?: AuditSnapshot | null;
}

/** Entri + aktor wajib — bentuk yang diterima `append`. */
export type AuditAppendInput = AuditEntryInput & { actor: AuditActor };

/** Baris hasil append (id baris core_audit_trail). */
export interface AuditAppendResult {
  ids: number[];
}
