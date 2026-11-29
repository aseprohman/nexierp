// types/security-types — tipe & override lokal fitur security modul core (dipindah verbatim dari security/audit-trail.service.ts + security/audit-trail.controller.ts; file sumber dibersihkan pada gelombang konsolidasi).
import type { AuditSeverity, EnvCategory, ModuleKey } from "@nexierp/schemas";

/** Filter hasil parse `auditTrailQuerySchema` (tanpa page/limit). */
export interface AuditTrailFilter {
  moduleKey?: ModuleKey;
  severity?: AuditSeverity;
  action?: string;
  query?: string;
  dateFrom?: string;
  dateTo?: string;
}

/** Reply Fastify minimal (struktural — tanpa import tipe `fastify`, bukan
 * dependency langsung apps/api) untuk mengirim CSV mentah. */
export interface CsvReply {
  header(name: string, value: string): unknown;
  send(payload: string): unknown;
}

/* ------------------------------------------------------------------ */
/* Konstanta fitur security (aturan bentuk 9 — pindahan service)       */
/* ------------------------------------------------------------------ */

/** Header CSV ekspor — kolom flat baris core_audit_trail + before/after JSON. */
export const CSV_HEADERS = [
  "id",
  "at",
  "actor_user_id",
  "actor_name",
  "module_key",
  "entity_type",
  "entity_id",
  "action",
  "severity",
  "before_value",
  "after_value",
  "ip_address",
  "user_agent",
  "request_id",
] as const;

/** Urutan kategori saat pembacaan — port ENV_CATEGORY_ORDER mock. */
export const ENV_CATEGORY_ORDER: EnvCategory[] = [
  "company",
  "smtp",
  "app",
  "storage",
];

/** Meta key logo (port `getCompanyLogo`/`setCompanyLogo` di db.ts mockup). */
export const COMPANY_LOGO_META_KEY = "company_logo";
