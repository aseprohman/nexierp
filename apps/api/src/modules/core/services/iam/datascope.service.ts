/**
 * Service IAM DATASCOPE — manajemen data scope dinamis (ddl/50):
 * katalog `core_scope_definitions`, pemberian whitelist
 * `core_scope_assignments` (role/user XOR), dan himpunan nilai
 * `core_scope_values` (REPLACE bulk satu tx).
 *
 * Evaluasi scope TIDAK di sini — evaluator generik `DataScopeService`
 * (core/rbac) membaca tiga tabel ini per request; mutasi di sini berlaku
 * langsung tanpa cache.
 *
 * Konvensi modul system (pola menus.service):
 *   - error bisnis `DomainError` (VAL-400 / SYS-404 / SYS-409 / SYS-412);
 *   - trio + `version` (definitions & assignments) utk optimistic locking
 *     If-Match (412 SYS-412 bila expectedVersion ≠ version terkini);
 *   - `core_scope_values` HANYA insert/delete fisik (tanpa version);
 *   - DELETE assignment = SOFT delete (deleted_at) — unique pair partial
 *     membebaskan pasangan untuk dibuat lagi (hapus lalu buat = sah);
 *   - audit trail `AuditService.append` di SATU tx untuk tiap mutasi.
 *
 * Query Drizzle didelegasikan ke DatascopeRepository (satu-satunya pengguna
 * schema + introspeksi tabel opsi generik); service mengurusi orkestrasi:
 * validasi → `uow.withTransaction` → repo + audit → mapping view (mapper
 * `definitionToView`/`assignmentToView` diekspor repo). Gabungan
 * definitions+assignmentCount & pengelompokan nilai per assignment = rakitan
 * in-memory — tetap di sini.
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DB } from "@/core/database/database-tokens";
import { DomainError, type ParsedPageRequest } from "@/core/common";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import {
  DatascopeRepository,
  assignmentToView,
  definitionToView,
  type CoreScopeAssignmentsSet,
  type CoreScopeDefinitionsSet,
} from "@/modules/core/repositories/iam/datascope.repository";
import {
  mutationActor,
  parseIdParam,
  type MutationContext,
} from "@/modules/core/shared/views";
import type {
  ScopeAssignmentUpdateInput,
  ScopeAssignmentUpsertInput,
  ScopeAssignmentView,
  ScopeDefinitionCreateInput,
  ScopeDefinitionUpdateInput,
  ScopeDefinitionView,
  ScopeValuesSetInput,
} from "@nexierp/schemas";

@Injectable()
export class IamDatascopeService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: DatascopeRepository,
  ) {}

  /* -------------------------------------------------------------- */
  /* DEFINISI (katalog dimensi scope)                                */
  /* -------------------------------------------------------------- */

  /** Daftar definisi aktif (tanpa soft-delete) + ringkasan jumlah assignment. */
  async listDefinitions(): Promise<ScopeDefinitionView[]> {
    const rows = await this.repo.listDefinitions(this.db);

    const counts = await this.repo.countAssignmentsByDefinition(this.db);
    const countById = new Map(counts.map((c) => [c.id, c.count]));

    // `assignmentCount` = ringkasan di luar kontrak view (field tambahan).
    return rows.map((r) => ({
      ...definitionToView(r.def),
      assignmentCount: countById.get(r.def.id) ?? 0,
    }));
  }

  /**
   * Buat definisi katalog — modul default 'system' bila `module_id` absen;
   * duplikat (modul, scope_key) hidup → 409 SYS-409; operator v1 = 'in'.
   */
  async createDefinition(
    input: ScopeDefinitionCreateInput,
    ctx: MutationContext,
  ): Promise<ScopeDefinitionView> {
    const moduleId = input.module_id ?? (await this.resolveModuleIdByKey("system"));
    return this.uow.withTransaction(async (tx) => {
      await this.ensureModuleExists(tx, moduleId);
      const dup = await this.repo.findLiveDefinitionDuplicate(
        tx,
        moduleId,
        input.scope_key,
      );
      if (dup) {
        throw DomainError.conflict(
          `scope_key '${input.scope_key}' sudah terdaftar di modul id ${moduleId}.`,
          "SYS-409",
        );
      }

      const inserted = await this.repo.insertDefinition(tx, {
        idCoreModules: moduleId,
        scopeKey: input.scope_key,
        label: input.label,
        description: input.description ?? "",
        targetTable: input.target_table,
        targetField: input.target_field,
        operator: "in",
      });

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "iam_datascope_definition",
          entityId: String(inserted.id),
          action: "create",
          afterValue: {
            module_id: inserted.idCoreModules,
            scope_key: inserted.scopeKey,
            label: inserted.label,
            target: `${inserted.targetTable}.${inserted.targetField}`,
          },
          actor: mutationActor(ctx),
        },
      ]);
      return definitionToView(inserted);
    });
  }

  /**
   * Ubah definisi (label/description/is_active) — If-Match `version`
   * (412 SYS-412 bila stale); version naik 1 tiap edit.
   */
  async updateDefinition(
    idRaw: string,
    input: ScopeDefinitionUpdateInput,
    ctx: MutationContext,
    expectedVersion?: number,
  ): Promise<ScopeDefinitionView> {
    const id = parseIdParam(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.findDefinitionById(tx, id);
      if (!row) {
        throw DomainError.notFound(`Definisi scope id ${id} tidak ditemukan.`, "SYS-404");
      }
      this.ensureVersion(row.version, expectedVersion);

      // Registry pindahan (module/scope_key) — guard unique pasangan hidup.
      const nextModuleId = input.module_id ?? row.idCoreModules;
      const nextScopeKey = input.scope_key ?? row.scopeKey;
      if (
        nextModuleId !== row.idCoreModules ||
        nextScopeKey !== row.scopeKey
      ) {
        await this.ensureModuleExists(tx, nextModuleId);
        const dup = await this.repo.findLiveDefinitionDuplicate(
          tx,
          nextModuleId,
          nextScopeKey,
        );
        if (dup && dup.id !== id) {
          throw DomainError.conflict(
            `scope_key '${nextScopeKey}' sudah terdaftar di modul id ${nextModuleId}.`,
            "SYS-409",
          );
        }
      }

      const patch: CoreScopeDefinitionsSet = {
        updatedAt: new Date(),
        version: row.version + 1,
      };
      if (input.label !== undefined) patch.label = input.label;
      if (input.description !== undefined) patch.description = input.description;
      if (input.is_active !== undefined) patch.isActive = input.is_active;
      if (input.scope_key !== undefined) patch.scopeKey = input.scope_key;
      if (input.module_id !== undefined) patch.idCoreModules = input.module_id;
      if (input.target_table !== undefined) patch.targetTable = input.target_table;
      if (input.target_field !== undefined) patch.targetField = input.target_field;

      const updated = await this.repo.updateDefinitionById(tx, id, patch);

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "iam_datascope_definition",
          entityId: String(id),
          action: "update",
          beforeValue: {
            label: row.label,
            scope_key: row.scopeKey,
            target: `${row.targetTable}.${row.targetField}`,
            description: row.description,
            is_active: row.isActive,
            version: row.version,
          },
          afterValue: {
            label: updated.label,
            scope_key: updated.scopeKey,
            target: `${updated.targetTable}.${updated.targetField}`,
            description: updated.description,
            is_active: updated.isActive,
            version: updated.version,
          },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
      return definitionToView(updated);
    });
  }

  /**
   * SOFT delete definisi katalog — ditolak 409 bila masih ada assignment
   * hidup (integritas RESTRICT-style: kelola pemberiannya dulu). Evaluator
   * berhenti membaca definisi ter-soft-delete; baris frozen tetap ada.
   */
  async deleteDefinition(idRaw: string, ctx: MutationContext): Promise<{ ok: true }> {
    const id = parseIdParam(idRaw);
    await this.uow.withTransaction(async (tx) => {
      const row = await this.repo.findDefinitionById(tx, id);
      if (!row) {
        throw DomainError.notFound(`Definisi scope id ${id} tidak ditemukan.`, "SYS-404");
      }

      const activeCount = await this.repo.countAssignmentsLiveByDefinition(tx, id);
      if (activeCount > 0) {
        throw DomainError.conflict(
          `Definisi masih dipakai ${activeCount} pemberian — hapus pemberiannya lebih dulu.`,
          "SYS-409",
        );
      }

      await this.repo.softDeleteDefinitionById(tx, id, {
        deletedAt: new Date(),
        updatedAt: new Date(),
        version: row.version + 1,
      });

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "iam_datascope_definition",
          entityId: String(id),
          action: "delete",
          beforeValue: {
            scope_key: row.scopeKey,
            target: `${row.targetTable}.${row.targetField}`,
            version: row.version,
          },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
    });
    return { ok: true };
  }

  /* -------------------------------------------------------------- */
  /* ASSIGNMENT (pemberian whitelist ke role/user)                   */
  /* -------------------------------------------------------------- */

  /** Daftar assignment satu definisi + value_count (definisi wajib ada). */
  async listAssignments(idRaw: string): Promise<ScopeAssignmentView[]> {
    const definitionId = parseIdParam(idRaw);
    const definition = await this.repo.findDefinitionIdById(this.db, definitionId);
    if (!definition) {
      throw DomainError.notFound(
        `Definisi scope id ${definitionId} tidak ditemukan.`,
        "SYS-404",
      );
    }

    const rows = await this.repo.listAssignmentsByDefinition(this.db, definitionId);

    // Nilai whitelist per assignment (untuk seeding dialog Kelola Nilai UI).
    const valueRows = await this.repo.listScopeValues(this.db);
    const valuesById = new Map<number, string[]>();
    for (const v of valueRows) {
      const list = valuesById.get(v.id) ?? [];
      list.push(v.value);
      valuesById.set(v.id, list);
    }

    return rows.map((r) =>
      assignmentToView(
        r.asg,
        r.roleName,
        r.username,
        valuesById.get(r.asg.id) ?? [],
        valuesById.get(r.asg.id)?.length ?? 0,
      ),
    );
  }

  /**
   * OPSI NILAI GENERIK — baris tabel rujukan definisi (hasil INTROSPEKSI FK
   * target_field), paging/search SERVER (?page&limit&search — aturan
   * live-tabel-server). `columns` = metadata kolom tampilan hasil baca
   * struktur tabel rujukan (FE me-loop untuk header & sel) — uniform semua
   * definisi semua modul, tanpa hardcode.
   */
  async listOptions(
    idRaw: string,
    req: ParsedPageRequest,
    search?: string,
  ): Promise<{
    data: Record<string, unknown>[];
    columns: { key: string; label: string }[];
    meta: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const definitionId = parseIdParam(idRaw);
    const definition = await this.repo.findDefinitionTarget(this.db, definitionId);
    if (!definition) {
      throw DomainError.notFound(
        `Definisi scope id ${definitionId} tidak ditemukan.`,
        "SYS-404",
      );
    }

    const result = await this.repo.listOptions(
      this.db,
      definition.targetTable,
      definition.targetField,
      req,
      search,
    );
    if (!result) {
      throw DomainError.notFound(
        `Tabel opsi untuk '${definition.targetTable}.${definition.targetField}' belum ter-registry di mirror drizzle — daftarkan schema modulnya di SCOPE_TABLE_REGISTRIES.`,
        "SYS-404",
      );
    }
    return result;
  }

  /**
   * Buat pemberian whitelist (role ATAU user — XOR divalidasi schema).
   * Duplikat pasangan hidup → 409 SYS-409 (kunci idempoten = unique pair
   * partial ddl/50; hapus lalu buat lagi = sah).
   */
  async createAssignment(
    input: ScopeAssignmentUpsertInput,
    ctx: MutationContext,
  ): Promise<ScopeAssignmentView> {
    return this.uow.withTransaction(async (tx) => {
      await this.ensureDefinitionExists(tx, input.definition_id);
      if (input.role_id != null) await this.ensureRoleExists(tx, input.role_id);
      if (input.user_id != null) await this.ensureUserExists(tx, input.user_id);

      const dup = await this.repo.findAssignmentDuplicate(tx, {
        definitionId: input.definition_id,
        roleId: input.role_id ?? null,
        userId: input.user_id ?? null,
      });
      if (dup) {
        const subject = input.role_id != null ? `role id ${input.role_id}` : `user id ${input.user_id}`;
        throw DomainError.conflict(
          `Assignment untuk definisi id ${input.definition_id} dan ${subject} sudah ada.`,
          "SYS-409",
        );
      }

      const inserted = await this.repo.insertAssignment(tx, {
        idCoreScopeDefinitions: input.definition_id,
        idCoreRoles: input.role_id ?? null,
        idCoreUsers: input.user_id ?? null,
        note: input.note ?? "",
      });

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "iam_datascope_assignment",
          entityId: String(inserted.id),
          action: "create",
          afterValue: {
            definition_id: inserted.idCoreScopeDefinitions,
            role_id: inserted.idCoreRoles,
            user_id: inserted.idCoreUsers,
            is_active: inserted.isActive,
          },
          actor: mutationActor(ctx),
        },
      ]);

      return assignmentToView(inserted, null, null, [], 0);
    });
  }

  /** Ubah assignment (is_active/note) — If-Match `version`. */
  async updateAssignment(
    idRaw: string,
    input: ScopeAssignmentUpdateInput,
    ctx: MutationContext,
    expectedVersion?: number,
  ): Promise<ScopeAssignmentView> {
    const id = parseIdParam(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.findAssignmentById(tx, id);
      if (!row) {
        throw DomainError.notFound(`Assignment id ${id} tidak ditemukan.`, "SYS-404");
      }
      this.ensureVersion(row.version, expectedVersion);

      const patch: CoreScopeAssignmentsSet = {
        updatedAt: new Date(),
        version: row.version + 1,
      };
      if (input.is_active !== undefined) patch.isActive = input.is_active;
      if (input.note !== undefined) patch.note = input.note;

      const updated = await this.repo.updateAssignmentById(tx, id, patch);

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "iam_datascope_assignment",
          entityId: String(id),
          action: "update",
          beforeValue: {
            is_active: row.isActive,
            note: row.note,
            version: row.version,
          },
          afterValue: {
            is_active: updated.isActive,
            note: updated.note,
            version: updated.version,
          },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);

      return assignmentToView(
        updated,
        null,
        null,
        await this.repo.listValuesOfAssignment(tx, id),
        await this.repo.countValues(tx, id),
      );
    });
  }

  /**
   * SOFT delete assignment (deleted_at = now) — baris lenyap dari evaluator
   * (fail-open kembali bila tidak ada assignment lain); nilai anak tidak
   * dihapus fisik (jejak tersisa; FK CASCADE hanya pada delete fisik).
   */
  async deleteAssignment(idRaw: string, ctx: MutationContext): Promise<{ ok: true }> {
    const id = parseIdParam(idRaw);
    await this.uow.withTransaction(async (tx) => {
      const row = await this.repo.findAssignmentById(tx, id);
      if (!row) {
        throw DomainError.notFound(`Assignment id ${id} tidak ditemukan.`, "SYS-404");
      }

      await this.repo.softDeleteAssignmentById(tx, id, {
        deletedAt: new Date(),
        updatedAt: new Date(),
        version: row.version + 1,
      });

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "iam_datascope_assignment",
          entityId: String(id),
          action: "delete",
          beforeValue: {
            definition_id: row.idCoreScopeDefinitions,
            role_id: row.idCoreRoles,
            user_id: row.idCoreUsers,
          },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
    });
    return { ok: true };
  }

  /**
   * REPLACE himpunan nilai whitelist satu assignment (SATU tx): hapus FISIK
   * baris value yang tak ada di payload + sisip yang baru (idempoten by
   * unique pair). `assignment_id` body wajib sama dengan path. Untuk
   * `storages` payload = id gudang/node (string angka); evaluator yang
   * mengonversi tipe sesuai pemetaan kolom.
   */
  async setValues(
    idRaw: string,
    input: ScopeValuesSetInput,
    ctx: MutationContext,
  ): Promise<{ assignment_id: number; values: string[] }> {
    const id = parseIdParam(idRaw);
    if (input.assignment_id !== id) {
      throw DomainError.validation([
        {
          field: "assignment_id",
          message: `assignment_id body (${input.assignment_id}) harus sama dengan id di path (${id}).`,
        },
      ]);
    }
    const values = [...new Set(input.values)];
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.findAssignmentById(tx, id);
      if (!row) {
        throw DomainError.notFound(`Assignment id ${id} tidak ditemukan.`, "SYS-404");
      }

      const before = await this.repo.listValuesBefore(tx, id);

      // Bulk replace: hapus fisik yang tak ada di payload…
      if (before.length > 0) {
        const keep = new Set(values);
        const toDelete = before.filter((v) => !keep.has(v));
        if (toDelete.length > 0) {
          await this.repo.deleteValues(tx, id, toDelete);
        }
      }
      // …lalu sisip yang belum ada (ON CONFLICT DO NOTHING — unique pair).
      if (values.length > 0) {
        await this.repo.insertValues(tx, id, values);
      }

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "iam_datascope_values",
          entityId: String(id),
          action: "set_values",
          beforeValue: { values: before },
          afterValue: { values },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);

      return { assignment_id: id, values };
    });
  }

  /* -------------------------------------------------------------- */
  /* Internal                                                        */
  /* -------------------------------------------------------------- */

  /** 412 SYS-412 bila If-Match diberikan dan version tidak cocok. */
  private ensureVersion(current: number, expected?: number): void {
    if (expected !== undefined && expected !== current) {
      throw DomainError.of(
        "SYS-412",
        412,
        `Resource sudah diubah pihak lain — If-Match (${expected}) ≠ version terkini (${current}).`,
      );
    }
  }

  private async resolveModuleIdByKey(key: string): Promise<number> {
    const row = await this.repo.findModuleIdByKey(this.db, key);
    if (!row) {
      throw DomainError.notFound(`Modul '${key}' tidak ditemukan.`, "SYS-404");
    }
    return row.id;
  }

  private async ensureModuleExists(exec: Db | Tx, id: number): Promise<void> {
    const row = await this.repo.findModuleIdById(exec, id);
    if (!row) {
      throw DomainError.notFound(`Modul id ${id} tidak ditemukan.`, "SYS-404");
    }
  }

  private async ensureDefinitionExists(exec: Db | Tx, id: number): Promise<void> {
    const row = await this.repo.findDefinitionIdById(exec, id);
    if (!row) {
      throw DomainError.notFound(`Definisi scope id ${id} tidak ditemukan.`, "SYS-404");
    }
  }

  private async ensureRoleExists(exec: Db | Tx, id: number): Promise<void> {
    const row = await this.repo.findRoleIdById(exec, id);
    if (!row) {
      throw DomainError.notFound(`Role id ${id} tidak ditemukan.`, "SYS-404");
    }
  }

  private async ensureUserExists(exec: Db | Tx, id: number): Promise<void> {
    const row = await this.repo.findUserIdById(exec, id);
    if (!row) {
      throw DomainError.notFound(`User id ${id} tidak ditemukan.`, "SYS-404");
    }
  }
}
