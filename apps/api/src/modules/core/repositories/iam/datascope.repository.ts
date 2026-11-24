/**
 * DatascopeRepository — SATU-SATUNYA pengguna schema Drizzle fitur IAM
 * DATASCOPE (ddl/50): katalog `core_scope_definitions`, pemberian whitelist
 * `core_scope_assignments` (role/user XOR), himpunan nilai `core_scope_values`
 * (REPLACE bulk SATU tx); join validasi `core_modules`/`core_roles`/
 * `core_users` + INTROSPEKSI tabel opsi generik via `SCOPE_TABLE_COLUMN_REGISTRIES`
 * + `getTableConfig` (tanpa hardcode per tabel). + mapper BARIS → VIEW
 * `definitionToView` / `assignmentToView` (kontrak VIEW = `@nexierp/schemas`
 * core/iam.ts — scopeDefinitionViewSchema / scopeAssignmentViewSchema).
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama (definisi/assignment/values + audit dalam
 * SATU tx) atau `this.db` untuk baca non-transaksi. Nilai INSERT/UPDATE
 * (kolom bisnis + version bump If-Match) dibangun service — query & row→View
 * di sini.
 *
 * Evaluasi scope TIDAK di sini — evaluator generik `DataScopeService`
 * (core/rbac) membaca tiga tabel ini per request.
 *
 * Sumber query: iam/datascope.service.ts (VERBATIM — tabel, operator
 * drizzle, where, order, groupBy, onConflict, delete fisik values persis
 * sumber). DEAD export sumber TIDAK dibawa: `SCOPE_COLUMN_MAP` (0 pemakai)
 * dan `scopeOptionColumns` (0 pemakai) serta import pendukungnya.
 */
import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  eq,
  getTableColumns,
  getTableName,
  ilike,
  inArray,
  isNull,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { getTableConfig, type PgColumn, type PgTable } from "drizzle-orm/pg-core";

import { buildPage, type ParsedPageRequest } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import {
  coreModules,
  coreRoles,
  coreScopeAssignments,
  coreScopeDefinitions,
  coreScopeValues,
  coreUsers,
  coreSchema,
  invSchema,
  hrSchema,
  posSchema,
} from "@/core/database/schema";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type {
  ScopeAssignmentView,
  ScopeDefinitionView,
  ScopeOptionRow,
} from "@nexierp/schemas";
import { SCOPE_FK_LABELS } from "@/modules/core/types/datascope-types";

/** Baris mentah core_scope_definitions (dipakai service via type import). */
export type CoreScopeDefinitionsRow = typeof coreScopeDefinitions.$inferSelect;
/** Baris mentah core_scope_assignments (dipakai service via type import). */
export type CoreScopeAssignmentsRow = typeof coreScopeAssignments.$inferSelect;
/** Nilai insert core_scope_definitions (dibangun service). */
export type CoreScopeDefinitionsBaru = typeof coreScopeDefinitions.$inferInsert;
/** Nilai update definitions/assignments (set parsial — version bump di service). */
export type CoreScopeDefinitionsSet = Partial<
  typeof coreScopeDefinitions.$inferInsert
>;
export type CoreScopeAssignmentsSet = Partial<
  typeof coreScopeAssignments.$inferInsert
>;
/** Nilai insert core_scope_assignments (dibangun service). */
export type CoreScopeAssignmentsBaru = typeof coreScopeAssignments.$inferInsert;

/* ================================================================
 * Mapper baris → view
 * ================================================================ */

/** Mapper baris definisi → view `scopeDefinitionViewSchema`. */
export function definitionToView(row: CoreScopeDefinitionsRow): ScopeDefinitionView {
  return {
    id: row.id,
    module_id: row.idCoreModules,
    scope_key: row.scopeKey,
    label: row.label,
    description: row.description,
    target_table: row.targetTable,
    target_field: row.targetField,
    operator: row.operator,
    is_active: row.isActive,
    version: row.version,
    created_at: row.createdAt.toISOString(),
  };
}

/**
 * Mapper baris assignment + nama join + whitelist nilai → view
 * `scopeAssignmentViewSchema` (bentuk objek persis sumber — dipakai list,
 * create, update; create mengirim values kosong & roleName/username null).
 */
export function assignmentToView(
  row: CoreScopeAssignmentsRow,
  roleName: string | null,
  username: string | null,
  values: string[],
  valueCount: number,
): ScopeAssignmentView {
  return {
    id: row.id,
    definition_id: row.idCoreScopeDefinitions,
    role_id: row.idCoreRoles,
    user_id: row.idCoreUsers,
    role_name: roleName,
    username,
    is_active: row.isActive,
    note: row.note,
    values,
    value_count: valueCount,
    version: row.version,
  };
}

/* ================================================================
 * RESOLVER TABEL OPSI GENERIK (ddl/50 — TANPA hardcode per tabel)
 * 1. Tabel opsi = hasil INTROSPEKSI FK kolom target_field (kolom ber-FK
 *    → baris opsinya dari tabel rujukan; mis. inventory_stocks.
 *    id_inventory_warehouses → daftar inventory_warehouses). Bila
 *    target_field = PK tabel itu sendiri → opsinya tabel itu.
 * 2. Kolom tampilan = kolom string pertama tabel rujukan (maks 3,
 *    eksklusi kolom sistem) + label induk bila self-referensi.
 * 3. Lookup hanya ke pgTable TER-REGISTRY di mirror drizzle — string DB
 *    tidak pernah menjadi SQL mentah (keamanan, REKOMENDASI #2).
 * ================================================================ */

/** Registry sumber — modul baru menambah registry objeknya di sini. */
const SCOPE_TABLE_COLUMN_REGISTRIES: Record<string, unknown>[] = [
  coreSchema as unknown as Record<string, unknown>,
  invSchema as unknown as Record<string, unknown>,
  hrSchema as unknown as Record<string, unknown>,
  posSchema as unknown as Record<string, unknown>,
];

interface ScopeTableEntry {
  table: PgTable;
  columns: Record<string, any>;
  name: string;
}

const scopeTableColumnCache = new Map<string, ScopeTableEntry | undefined>();

/** Cari pgTable ter-registry by nama fisik — cache sekali-resolusi. */
function findScopeTable(tableName: string): ScopeTableEntry | undefined {
  const cached = scopeTableColumnCache.get(tableName);
  if (cached !== undefined) return cached;
  let found: ScopeTableEntry | undefined;
  for (const registry of SCOPE_TABLE_COLUMN_REGISTRIES) {
    for (const candidate of Object.values(registry ?? {})) {
      if (
        candidate &&
        typeof candidate === "object" &&
        getTableName(candidate as PgTable) === tableName
      ) {
        found = {
          table: candidate as PgTable,
          columns: getTableColumns(candidate as PgTable) as Record<string, any>,
          name: tableName,
        };
        break;
      }
    }
    if (found) break;
  }
  scopeTableColumnCache.set(tableName, found);
  return found;
}

/** Kolom sistem yang tidak pernah ditampilkan sebagai kolom opsi. */
const SCOPE_HIDDEN_COLUMNS = new Set([
  "id",
  "entityId",
  "entity_id",
  "createdAt",
  "updatedAt",
  "deletedAt",
  "created_at",
  "updated_at",
  "deleted_at",
  "version",
  "photos",
  "uomConversions",
  "variantAttrs",
  "variant_attrs",
  "isActive",
]);

const camelCase = (s: string): string =>
  s.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());

/** Label Indonesia untuk kolom umum — sisanya humanize generik. */
const SCOPE_COLUMN_LABELS: Record<string, string> = {
  name: "Nama",
  code: "Kode",
  city: "Kota",
  address: "Alamat",
  title: "Judul",
  username: "Pengguna",
  description: "Deskripsi",
  note: "Catatan",
  received_date: "Tgl terima",
  warranty_until: "Sampai garansi",
  production_date: "Tgl produksi",
  expiry_date: "Kedaluwarsa",
  lot_code: "No. lot",
  serial_number: "No. seri",
  sku: "SKU",
  barcode: "Barcode",
};

const humanizeColumn = (key: string): string =>
  SCOPE_COLUMN_LABELS[key] ??
  (() => {
    const text = camelCase(key)
      .replace(/^(id|Id)/, "")
      .replace(/([A-Z])/g, " $1")
      .trim();
    const label = text.charAt(0).toUpperCase() + text.slice(1);
    return label || "ID";
  })();

/**
 * Profil tabel opsi dari INTROSPEKSI struktur drizzle — kolom diambil
 * LANGSUNG dari array `getTableConfig().columns` (objek Column nyata;
 * TANPA lookup key pada getTableColumns yang mem-proxy kunci tak-dikenal
 * menjadi string). Kunci tampilan = nama DB kolom (unik).
 *  - pk         : kolom `id` (konvensi repo);
 *  - stringCols : kolom varchar/text (eksklusi kolom sistem) — kandidat
 *                 tampilan & pencarian, urut ordinal tabel;
 *  - labelName  : nama kolom label (name→title→username→code→pertama);
 *  - parentCol  : kolom self-referensi (FK tableTo = tabel sendiri).
 */
function profileScopeTable(tableName: string) {
  const entry = findScopeTable(tableName);
  if (!entry) return undefined;
  const cfg = getTableConfig(entry.table as any);
  const pk = cfg.columns.find((c) => c.name === "id");
  if (!pk) return undefined;

  const stringCols = cfg.columns.filter(
    (c) =>
      !SCOPE_HIDDEN_COLUMNS.has(c.name) &&
      !SCOPE_HIDDEN_COLUMNS.has(cameFromDb(c.name)) &&
      c.dataType === "string",
  );
  const labelNames = ["name", "title", "username", "code"];
  const labelName =
    labelNames.find((n) => stringCols.some((c) => c.name === n)) ??
    stringCols[0]?.name ??
    "id";

  // Self-referensi via INTROSPEKSI FK: FK yang menunjuk tabel sendiri.
  let parentCol: PgColumn | undefined;
  try {
    for (const fk of (cfg.foreignKeys ?? []) as any[]) {
      const ref =
        typeof fk.reference === "function" ? fk.reference() : fk.reference;
      const to = ref.foreignTable?.[Symbol.for("drizzle:Name")] ?? undefined;
      if (to === cfg.name) {
        const fromName = (ref.columns ?? [])[0]?.name;
        parentCol = cfg.columns.find((c) => c.name === fromName);
        break;
      }
    }
  } catch {
    // introspeksi FK gagal → tanpa kolom induk (tabel datar).
  }

  return { entry, cfg, pk, stringCols, labelName, parentCol };
}

/** Nama JS camel dari nama kolom DB snake — pembanding kolom sistem. */
function cameFromDb(dbName: string): string {
  return camelCase(dbName);
}

/**
 * Profil tabel RUJUKAN dari (target_table, target_field) definisi:
 * 1) INTROSPEKSI FK kolom target_field → tabel rujukannya;
 * 2) konvensi nama FK repo `id_<tabel>` → tabel <tabel>;
 * 3) fallback: target_table itu sendiri (scope per PK tabel).
 */
function resolveRefProfile(
  targetTable: string,
  targetField: string,
): ReturnType<typeof profileScopeTable> {
  const target = findScopeTable(targetTable);
  const fieldCol = target?.columns[targetField];

  if (target && fieldCol) {
    try {
      const cfg = getTableConfig(target.table as any);
      const fieldName = fieldCol?.name ?? targetField;
      for (const fk of (cfg.foreignKeys ?? []) as any[]) {
        const ref =
          typeof fk.reference === "function" ? fk.reference() : fk.reference;
        const fromNames = (ref.columns ?? []).map((c: any) => c.name);
        if (!fromNames.includes(fieldName)) continue;
        const toName =
          ref.foreignTable?.[Symbol.for("drizzle:Name")] ?? undefined;
        if (toName) return profileScopeTable(toName);
      }
    } catch {
      // introspeksi gagal → lanjut konvensi nama.
    }
  }

  if (targetField.startsWith("id_")) {
    const byConvention = profileScopeTable(targetField.slice(3));
    if (byConvention) return byConvention;
  }

  return profileScopeTable(targetTable);
}

/**
 * Label baris rujukan untuk KOLOM FK (generik): kolom ber-FK ditampilkan
 * sebagai LABEL baris rujukannya (nama/kode — dari profil tabel tujuan),
 * bukan angka id mentah. Return undefined bila kolom tak ber-FK / tabel
 * rujukan tak punya kolom label.
 */
function fkLabelProfile(
  targetTable: string,
  fieldName: string,
): { refEntry: ScopeTableEntry; refPk: any; refLabelKey: string } | undefined {
  const target = findScopeTable(targetTable);
  if (!target) return undefined;
  // Kunci getTableColumns = nama PROPERTY JS — kolom di-resolve by DB NAME.
  const fieldCol = Object.values(target.columns).find(
    (c: any) => c?.name === fieldName,
  );
  if (!fieldCol) return undefined;
  try {
    const cfg = getTableConfig(target.table as any);
    const name = fieldCol?.name ?? fieldName;
    for (const fk of (cfg.foreignKeys ?? []) as any[]) {
      const ref =
        typeof fk.reference === "function" ? fk.reference() : fk.reference;
      const fromNames = (ref.columns ?? []).map((c: any) => c.name);
      if (!fromNames.includes(name)) continue;
      const toName =
        ref.foreignTable?.[Symbol.for("drizzle:Name")] ?? undefined;
      if (!toName) return undefined;
      const refEntry = findScopeTable(toName);
      if (!refEntry) return undefined;
      const refCfg = getTableConfig(refEntry.table as any);
      const refPk = refCfg.columns.find((c) => c.name === "id");
      const strings = refCfg.columns.filter(
        (c) => !SCOPE_HIDDEN_COLUMNS.has(c.name) && c.dataType === "string",
      );
      const labelNames = ["name", "title", "username", "code"];
      const refLabelKey =
        labelNames.find((n) => strings.some((c) => c.name === n)) ??
        strings[0]?.name;
      if (!refPk || !refLabelKey) return undefined;
      return { refEntry, refPk, refLabelKey };
    }
  } catch {
    return undefined;
  }
  return undefined;
}

@Injectable()
export class DatascopeRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* -------------------------------------------------------------- */
  /* DEFINISI (katalog dimensi scope)                                */
  /* -------------------------------------------------------------- */

  /** Baris definisi aktif (tanpa soft-delete) — urut modul lalu scope_key. */
  async listDefinitions(
    exec: Db | Tx,
  ): Promise<{ def: CoreScopeDefinitionsRow }[]> {
    return exec
      .select({ def: coreScopeDefinitions })
      .from(coreScopeDefinitions)
      .where(isNull(coreScopeDefinitions.deletedAt))
      .orderBy(asc(coreScopeDefinitions.idCoreModules), asc(coreScopeDefinitions.scopeKey));
  }

  /** Ringkasan jumlah assignment hidup per definisi (groupBy). */
  async countAssignmentsByDefinition(
    exec: Db | Tx,
  ): Promise<{ id: number; count: number }[]> {
    return exec
      .select({
        id: coreScopeAssignments.idCoreScopeDefinitions,
        count: sql<number>`count(*)::int`,
      })
      .from(coreScopeAssignments)
      .where(isNull(coreScopeAssignments.deletedAt))
      .groupBy(coreScopeAssignments.idCoreScopeDefinitions);
  }

  /**
   * Definisi hidup by id (baris PENUH — audit & version If-Match) — null
   * bila tidak ada / sudah terhapus (service → 404 SYS-404).
   */
  async findDefinitionById(
    exec: Db | Tx,
    id: number,
  ): Promise<CoreScopeDefinitionsRow | null> {
    const [row] = await exec
      .select()
      .from(coreScopeDefinitions)
      .where(
        and(eq(coreScopeDefinitions.id, id), isNull(coreScopeDefinitions.deletedAt)),
      )
      .limit(1);
    return row ?? null;
  }

  /** (target_table, target_field) definisi hidup — input opsi nilai generik. */
  async findDefinitionTarget(
    exec: Db | Tx,
    definitionId: number,
  ): Promise<{ targetTable: string; targetField: string } | null> {
    const [definition] = await exec
      .select({
        targetTable: coreScopeDefinitions.targetTable,
        targetField: coreScopeDefinitions.targetField,
      })
      .from(coreScopeDefinitions)
      .where(
        and(
          eq(coreScopeDefinitions.id, definitionId),
          isNull(coreScopeDefinitions.deletedAt),
        ),
      )
      .limit(1);
    return definition ?? null;
  }

  /** Duplikat (modul, scope_key) hidup — guard create & pindahan registry. */
  async findLiveDefinitionDuplicate(
    exec: Db | Tx,
    moduleId: number,
    scopeKey: string,
  ): Promise<{ id: number } | null> {
    const [dup] = await exec
      .select({ id: coreScopeDefinitions.id })
      .from(coreScopeDefinitions)
      .where(
        and(
          eq(coreScopeDefinitions.idCoreModules, moduleId),
          eq(coreScopeDefinitions.scopeKey, scopeKey),
          isNull(coreScopeDefinitions.deletedAt),
        ),
      )
      .limit(1);
    return dup ?? null;
  }

  /** Id definisi hidup by id (ensureDefinitionExists) — null bila absen. */
  async findDefinitionIdById(
    exec: Db | Tx,
    id: number,
  ): Promise<{ id: number } | null> {
    const [row] = await exec
      .select({ id: coreScopeDefinitions.id })
      .from(coreScopeDefinitions)
      .where(
        and(eq(coreScopeDefinitions.id, id), isNull(coreScopeDefinitions.deletedAt)),
      )
      .limit(1);
    return row ?? null;
  }

  /** Insert definisi katalog (operator v1 = 'in' dibangun service) → baris. */
  async insertDefinition(
    exec: Db | Tx,
    nilai: CoreScopeDefinitionsBaru,
  ): Promise<CoreScopeDefinitionsRow> {
    const [inserted] = await exec
      .insert(coreScopeDefinitions)
      .values(nilai)
      .returning();
    return inserted;
  }

  /** Update definisi by id — set dibangun pemanggil (version bump di sana). */
  async updateDefinitionById(
    exec: Db | Tx,
    id: number,
    set: CoreScopeDefinitionsSet,
  ): Promise<CoreScopeDefinitionsRow> {
    const [updated] = await exec
      .update(coreScopeDefinitions)
      .set(set)
      .where(eq(coreScopeDefinitions.id, id))
      .returning();
    return updated;
  }

  /** SOFT delete definisi (deleted_at + updatedAt + version — set dari service). */
  async softDeleteDefinitionById(
    exec: Db | Tx,
    id: number,
    set: CoreScopeDefinitionsSet,
  ): Promise<void> {
    await exec
      .update(coreScopeDefinitions)
      .set(set)
      .where(eq(coreScopeDefinitions.id, id));
  }

  /** Jumlah assignment HIDUP satu definisi (guard DELETE — 409 oleh service). */
  async countAssignmentsLiveByDefinition(
    exec: Db | Tx,
    definitionId: number,
  ): Promise<number> {
    const [active] = await exec
      .select({ count: sql<number>`count(*)::int` })
      .from(coreScopeAssignments)
      .where(
        and(
          eq(coreScopeAssignments.idCoreScopeDefinitions, definitionId),
          isNull(coreScopeAssignments.deletedAt),
        ),
      );
    return active?.count ?? 0;
  }

  /* -------------------------------------------------------------- */
  /* ASSIGNMENT (pemberian whitelist ke role/user)                   */
  /* -------------------------------------------------------------- */

  /**
   * Assignment hidup satu definisi + nama subject (role code / username via
   * LEFT JOIN) — urut id. Whitelist nilainya dari `listScopeValues`.
   */
  async listAssignmentsByDefinition(
    exec: Db | Tx,
    definitionId: number,
  ): Promise<
    { asg: CoreScopeAssignmentsRow; roleName: string | null; username: string | null }[]
  > {
    return exec
      .select({
        asg: coreScopeAssignments,
        roleName: coreRoles.code,
        username: coreUsers.username,
      })
      .from(coreScopeAssignments)
      .leftJoin(coreRoles, eq(coreRoles.id, coreScopeAssignments.idCoreRoles))
      .leftJoin(coreUsers, eq(coreUsers.id, coreScopeAssignments.idCoreUsers))
      .where(
        and(
          eq(coreScopeAssignments.idCoreScopeDefinitions, definitionId),
          isNull(coreScopeAssignments.deletedAt),
        ),
      )
      .orderBy(asc(coreScopeAssignments.id));
  }

  /** Seluruh nilai whitelist hidup (urut id) — pengelompokan per assignment. */
  async listScopeValues(
    exec: Db | Tx,
  ): Promise<{ id: number; value: string }[]> {
    return exec
      .select({
        id: coreScopeValues.idCoreScopeAssignments,
        value: coreScopeValues.value,
      })
      .from(coreScopeValues)
      .where(isNull(coreScopeValues.deletedAt))
      .orderBy(asc(coreScopeValues.id));
  }

  /** Assignment hidup by id (baris PENUH — audit & version) — null bila absen. */
  async findAssignmentById(
    exec: Db | Tx,
    id: number,
  ): Promise<CoreScopeAssignmentsRow | null> {
    const [row] = await exec
      .select()
      .from(coreScopeAssignments)
      .where(
        and(eq(coreScopeAssignments.id, id), isNull(coreScopeAssignments.deletedAt)),
      )
      .limit(1);
    return row ?? null;
  }

  /**
   * Duplikat pasangan hidup (definisi + role XOR user) — kunci idempoten =
   * unique pair partial ddl/50 (null roleId → bandingkan kolom user).
   */
  async findAssignmentDuplicate(
    exec: Db | Tx,
    params: {
      definitionId: number;
      roleId: number | null;
      userId: number | null;
    },
  ): Promise<{ id: number } | null> {
    const [dup] = await exec
      .select({ id: coreScopeAssignments.id })
      .from(coreScopeAssignments)
      .where(
        and(
          eq(coreScopeAssignments.idCoreScopeDefinitions, params.definitionId),
          isNull(coreScopeAssignments.deletedAt),
          params.roleId != null
            ? eq(coreScopeAssignments.idCoreRoles, params.roleId)
            : eq(coreScopeAssignments.idCoreUsers, params.userId!),
        ),
      )
      .limit(1);
    return dup ?? null;
  }

  /** Insert assignment (role ATAU user — XOR divalidasi schema) → baris. */
  async insertAssignment(
    exec: Db | Tx,
    nilai: CoreScopeAssignmentsBaru,
  ): Promise<CoreScopeAssignmentsRow> {
    const [inserted] = await exec
      .insert(coreScopeAssignments)
      .values(nilai)
      .returning();
    return inserted;
  }

  /** Update assignment by id — set dibangun pemanggil (version bump di sana). */
  async updateAssignmentById(
    exec: Db | Tx,
    id: number,
    set: CoreScopeAssignmentsSet,
  ): Promise<CoreScopeAssignmentsRow> {
    const [updated] = await exec
      .update(coreScopeAssignments)
      .set(set)
      .where(eq(coreScopeAssignments.id, id))
      .returning();
    return updated;
  }

  /** SOFT delete assignment (deleted_at + updatedAt + version — set service). */
  async softDeleteAssignmentById(
    exec: Db | Tx,
    id: number,
    set: CoreScopeAssignmentsSet,
  ): Promise<void> {
    await exec
      .update(coreScopeAssignments)
      .set(set)
      .where(eq(coreScopeAssignments.id, id));
  }

  /* -------------------------------------------------------------- */
  /* VALUES (whitelist satu assignment)                              */
  /* -------------------------------------------------------------- */

  /** Whitelist nilai satu assignment hidup (urut id — view & seeding UI). */
  async listValuesOfAssignment(
    exec: Db | Tx,
    assignmentId: number,
  ): Promise<string[]> {
    const rows = await exec
      .select({ value: coreScopeValues.value })
      .from(coreScopeValues)
      .where(
        and(
          eq(coreScopeValues.idCoreScopeAssignments, assignmentId),
          isNull(coreScopeValues.deletedAt),
        ),
      )
      .orderBy(asc(coreScopeValues.id));
    return rows.map((r) => r.value);
  }

  /** Jumlah nilai hidup satu assignment (count persis sumber). */
  async countValues(exec: Db | Tx, assignmentId: number): Promise<number> {
    const [row] = await exec
      .select({ count: sql<number>`count(*)::int` })
      .from(coreScopeValues)
      .where(
        and(
          eq(coreScopeValues.idCoreScopeAssignments, assignmentId),
          isNull(coreScopeValues.deletedAt),
        ),
      );
    return row?.count ?? 0;
  }

  /** Nilai hidup sebelum REPLACE (urut nilai — snapshot audit `set_values`). */
  async listValuesBefore(
    exec: Db | Tx,
    assignmentId: number,
  ): Promise<string[]> {
    return (
      await exec
        .select({ value: coreScopeValues.value })
        .from(coreScopeValues)
        .where(
          and(
            eq(coreScopeValues.idCoreScopeAssignments, assignmentId),
            isNull(coreScopeValues.deletedAt),
          ),
        )
        .orderBy(asc(coreScopeValues.value))
    ).map((v) => v.value);
  }

  /** Bulk replace tahap 1 — hapus FISIK nilai yang tak ada di payload. */
  async deleteValues(
    exec: Db | Tx,
    assignmentId: number,
    toDelete: string[],
  ): Promise<void> {
    await exec
      .delete(coreScopeValues)
      .where(
        and(
          eq(coreScopeValues.idCoreScopeAssignments, assignmentId),
          inArray(coreScopeValues.value, toDelete),
        ),
      );
  }

  /** Bulk replace tahap 2 — sisip nilai baru (ON CONFLICT DO NOTHING — unique pair). */
  async insertValues(
    exec: Db | Tx,
    assignmentId: number,
    values: string[],
  ): Promise<void> {
    await exec
      .insert(coreScopeValues)
      .values(
        values.map((value) => ({ idCoreScopeAssignments: assignmentId, value })),
      )
      .onConflictDoNothing();
  }

  /* -------------------------------------------------------------- */
  /* Validasi FK (modul/role/user wajib ada)                         */
  /* -------------------------------------------------------------- */

  /** Id modul by key (default 'system' definisi baru) — null bila absen. */
  async findModuleIdByKey(
    exec: Db | Tx,
    key: string,
  ): Promise<{ id: number } | null> {
    const [row] = await exec
      .select({ id: coreModules.id })
      .from(coreModules)
      .where(eq(coreModules.key, key as typeof coreModules.key.enumValues[number]))
      .limit(1);
    return row ?? null;
  }

  /** Id modul by id (ensureModuleExists) — null bila absen. */
  async findModuleIdById(
    exec: Db | Tx,
    id: number,
  ): Promise<{ id: number } | null> {
    const [row] = await exec
      .select({ id: coreModules.id })
      .from(coreModules)
      .where(eq(coreModules.id, id))
      .limit(1);
    return row ?? null;
  }

  /** Id role by id (ensureRoleExists — subject XOR) — null bila absen. */
  async findRoleIdById(
    exec: Db | Tx,
    id: number,
  ): Promise<{ id: number } | null> {
    const [row] = await exec
      .select({ id: coreRoles.id })
      .from(coreRoles)
      .where(eq(coreRoles.id, id))
      .limit(1);
    return row ?? null;
  }

  /** Id user by id (ensureUserExists — subject XOR) — null bila absen. */
  async findUserIdById(
    exec: Db | Tx,
    id: number,
  ): Promise<{ id: number } | null> {
    const [row] = await exec
      .select({ id: coreUsers.id })
      .from(coreUsers)
      .where(eq(coreUsers.id, id))
      .limit(1);
    return row ?? null;
  }

  /* -------------------------------------------------------------- */
  /* OPSI NILAI GENERIK (introspeksi tabel rujukan definisi)         */
  /* -------------------------------------------------------------- */

  /**
   * OPSI NILAI GENERIK — baris tabel rujukan definisi (hasil INTROSPEKSI FK
   * target_field), paging/search SERVER (?page&limit&search — aturan
   * live-tabel-server). `columns` = metadata kolom tampilan hasil baca
   * struktur tabel rujukan (FE me-loop untuk header & sel) — uniform semua
   * definisi semua modul, tanpa hardcode. Null bila tabel rujukan belum
   * ter-registry di mirror drizzle (service → 404 SYS-404).
   */
  async listOptions(
    exec: Db | Tx,
    targetTable: string,
    targetField: string,
    req: ParsedPageRequest,
    search?: string,
  ): Promise<{
    data: Record<string, unknown>[];
    columns: { key: string; label: string }[];
    meta: { page: number; limit: number; total: number; totalPages: number };
  } | null> {
    const profile = resolveRefProfile(targetTable, targetField);
    if (!profile) return null;
    const { pk, stringCols, labelName, parentCol } = profile;

    // KOLOM TAMPILAN DINAMIS dari struktur tabel rujukan: semua kolom
    // string (maks 3) + kolom NUMERIK non-sistem (maks 2) — FK di antaranya
    // di-label otomatis via introspeksi (bukan angka id mentah).
    const cfg = getTableConfig(profile.entry.table as any);
    const numericCols = cfg.columns.filter(
      (c) =>
        !SCOPE_HIDDEN_COLUMNS.has(c.name) &&
        c !== pk &&
        c !== parentCol &&
        c.dataType === "number",
    );
    const displayCols: {
      key: string;
      col: any;
      fk?: { refEntry: ScopeTableEntry; refPk: any; refLabelKey: string };
    }[] = [];
    for (const col of stringCols.slice(0, 3))
      displayCols.push({ key: col.name, col });
    for (const col of numericCols.slice(0, 2))
      displayCols.push({
        key: col.name,
        col,
        fk: fkLabelProfile(profile.entry.name, col.name),
      });

    const columns: { key: string; label: string }[] = [
      { key: "value", label: "ID" },
    ];
    for (const d of displayCols)
      columns.push({
        key: d.key,
        label: SCOPE_FK_LABELS[d.key] ?? humanizeColumn(d.key),
      });
    if (parentCol) columns.push({ key: "parent", label: "Induk" });

    // Pencarian menyasar SEMUA kolom string tampilan (dinamis).
    const conds: SQL[] = [];
    const deletedCol = cfg.columns.find((c) => c.name === "deleted_at");
    if (deletedCol) conds.push(isNull(deletedCol));
    const term = search?.trim();
    if (term) {
      const q = `%${term}%`;
      const like = or(...stringCols.map((c) => ilike(c, q)));
      if (like) conds.push(like);
    }
    const where = conds.length > 0 ? and(...conds) : undefined;

    const selectCols: Record<string, any> = { value: pk };
    for (const d of displayCols) selectCols[d.key] = d.col;
    if (parentCol) selectCols.parent_id = parentCol;

    const [totalRow] = await exec
      .select({ count: sql<number>`count(*)::int` })
      .from(profile.entry.table)
      .where(where);
    const total = totalRow?.count ?? 0;

    const rows = await exec
      .select(selectCols)
      .from(profile.entry.table)
      .where(where)
      .orderBy(asc(pk))
      .limit(req.limit)
      .offset((req.page - 1) * req.limit);

    // Label induk (self-referensi) — satu query tambahan bila ada.
    let parentLabelById = new Map<string, string>();
    if (parentCol) {
      const parentIds = [
        ...new Set(
          rows
            .map((r) => r.parent_id)
            .filter((v): v is string | number => v != null)
            .map((v) => Number(v))
            .filter((v) => Number.isFinite(v)),
        ),
      ];
      if (parentIds.length > 0) {
        const labelCol =
          cfg.columns.find((c) => c.name === labelName) ?? pk;
        const parentRows = await exec
          .select({ id: pk, label: labelCol })
          .from(profile.entry.table)
          .where(inArray(pk, parentIds));
        parentLabelById = new Map(
          parentRows.map((r) => [String(r.id), String(r.label)]),
        );
      }
    }

    // Label FK per kolom — kumpulkan id unik lalu query label rujukan.
    const fkLabels: Map<string, Map<string, string>> = new Map();
    for (const d of displayCols.filter((d) => d.fk)) {
      const ids = [
        ...new Set(
          rows
            .map((r) => r[d.key])
            .filter((v) => v != null)
            .map((v) => Number(v))
            .filter((v) => Number.isFinite(v)),
        ),
      ];
      const map = new Map<string, string>();
      if (ids.length > 0 && d.fk) {
        const labelCol = d.fk.refEntry.columns[d.fk.refLabelKey];
        const refRows = await exec
          .select({ id: d.fk.refPk, label: labelCol })
          .from(d.fk.refEntry.table)
          .where(inArray(d.fk.refPk, ids));
        for (const r of refRows) map.set(String(r.id), String(r.label));
      }
      fkLabels.set(d.key, map);
    }

    // Baris = objek DINAMIS: FK ditampilkan sebagai LABEL rujukannya.
    const data = rows.map((r) => {
      const row: Record<string, unknown> = {
        value: String(r.value),
        parent: parentCol
          ? (r.parent_id != null
            ? (parentLabelById.get(String(r.parent_id)) ?? null)
            : null)
          : null,
      };
      for (const d of displayCols) {
        if (d.fk) {
          const raw = r[d.key];
          row[d.key] =
            raw == null
              ? null
              : (fkLabels.get(d.key)?.get(String(raw)) ?? String(raw));
        } else {
          row[d.key] = r[d.key] ?? null;
        }
      }
      return row;
    });
    return {
      data,
      columns,
      meta: buildPage([] as ScopeOptionRow[], total, req).meta,
    };
  }
}
