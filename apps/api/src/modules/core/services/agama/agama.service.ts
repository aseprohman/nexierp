/**
 * Service AGAMA (area system, ddl/72-core-agama) — manajemen kosakata
 * agama resmi `core_agama` (master kosakata domain lintas modul: biodata
 * calon siswa PPDB & siswa AKD).
 *
 * Orkestrasi murni — query Drizzle di AgamaRepository (satu-satunya
 * pengguna schema); di sini: UoW, guard bisnis (404/409/400 — kosakata
 * modul system), audit trail `AuditService.append` (entityType core_agama,
 * moduleKey "system"), dan optimistic locking `version` (PATCH wajib bawa
 * version — versi beda → 409; sukses → version+1) — pola persis
 * ClusterService.
 *
 * Penghapusan agama yang masih dirujuk tabel transaksi (FK RESTRICT —
 * PG 23503) → dipetakan 409 SYS-409 dengan pesan muat ulang data terkait.
 */
import { randomUUID } from "node:crypto";

import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DB } from "@/core/database/database-tokens";
import { DomainError } from "@/core/common";
import type { Page } from "@/core/common";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import type {
  CoreAgamaCreate,
  CoreAgamaListQuery,
  CoreAgamaUpdate,
  CoreAgamaView,
} from "@nexierp/schemas";

import type { MutationContext } from "@/modules/core/shared/views";
import { parseIdParam } from "@/modules/core/shared/views";
import {
  AgamaRepository,
  agamaToView,
  snapshotAgama,
  type AgamaRow,
} from "@/modules/core/repositories/agama/agama.repository";

/** Kode error PG (23505/23503/…) dari error drizzle. */
function kodePg(err: unknown): string {
  return (
    (err as { code?: string; cause?: { code?: string } })?.code ??
    (err as { cause?: { code?: string } })?.cause?.code ??
    ""
  );
}

@Injectable()
export class AgamaService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: AgamaRepository,
  ) {}

  /** Daftar agama paging (?page&limit&sort&search&status) — soft-delete aware. */
  async list(query: CoreAgamaListQuery): Promise<Page<CoreAgamaView>> {
    return this.repo.list(query);
  }

  /**
   * Provisio agama baru — `code` unik di antara baris hidup (409 SYS-409
   * bila dup, race uq_core_agama_code_hidup ditangkap 23505). entity_id
   * uuid acak (randomUUID). Audit create.
   */
  async create(input: CoreAgamaCreate, ctx: MutationContext): Promise<CoreAgamaView> {
    return this.uow.withTransaction(async (tx) => {
      const dup = await this.repo.cariHidupByKode(tx, input.code);
      if (dup) {
        throw DomainError.conflict(
          `Kode agama '${input.code}' sudah dipakai agama lain.`,
          "SYS-409",
        );
      }

      let row: AgamaRow;
      try {
        row = await this.repo.insert(tx, {
          entityId: randomUUID(),
          code: input.code,
          nama: input.nama,
          urutan: input.urutan,
          status: input.status,
        });
      } catch (err) {
        // uq_core_agama_code_hidup — race pre-check dup di atas.
        if (kodePg(err) === "23505") {
          throw DomainError.conflict(
            `Kode agama '${input.code}' sudah dipakai agama lain — muat ulang daftar (SYS-409).`,
            "SYS-409",
          );
        }
        throw err;
      }

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_agama",
          entityId: String(row.id),
          action: "create",
          afterValue: snapshotAgama(row),
          actor: this.actorOf(ctx),
        },
      ]);
      return agamaToView(row);
    });
  }

  /** Detail satu agama hidup — 404 SYS-404 bila tidak ada / terhapus. */
  async get(idRaw: string): Promise<CoreAgamaView> {
    const id = parseIdParam(idRaw);
    const row = await this.assertAgama(this.db, id);
    return agamaToView(row);
  }

  /**
   * PATCH umum agama (code/nama/urutan/status) — If-Match `version`
   * (fallback body `version`); versi beda → 409 SYS-409; sukses → version+1.
   * Dup code hidup pada agama LAIN → 409. Audit update (before/after,
   * severity warning).
   */
  async update(
    idRaw: string,
    input: CoreAgamaUpdate,
    ctx: MutationContext,
    expectedVersion?: number,
  ): Promise<CoreAgamaView> {
    const id = parseIdParam(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.assertAgama(tx, id);
      this.ensureVersion(row.version, expectedVersion);

      const nextKode = input.code ?? row.code;
      if (nextKode !== row.code) {
        const dup = await this.repo.cariHidupByKode(tx, nextKode);
        if (dup && dup.id !== id) {
          throw DomainError.conflict(
            `Kode agama '${nextKode}' sudah dipakai agama lain.`,
            "SYS-409",
          );
        }
      }

      const updated = await this.repo.updateBerVersion(tx, id, row.version, {
        code: nextKode,
        nama: input.nama ?? row.nama,
        urutan: input.urutan ?? row.urutan,
        status: input.status ?? row.status,
        version: row.version + 1,
        updatedAt: new Date(),
      });
      if (!updated) {
        // Version berubah di antara baca & tulis (race) — muat ulang dulu.
        throw DomainError.conflict(
          `Versi agama ${row.code} berubah di server — muat ulang lalu ulangi (SYS-409).`,
          "SYS-409",
        );
      }

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_agama",
          entityId: String(id),
          action: "update",
          beforeValue: snapshotAgama(row),
          afterValue: snapshotAgama(updated),
          severity: "warning",
          actor: this.actorOf(ctx),
        },
      ]);
      return agamaToView(updated);
    });
  }

  /**
   * Soft delete agama (set `deleted_at` — JANGAN hard delete). 404 SYS-404
   * bila tidak ada / sudah terhapus. Masih dirujuk pendaftaran/siswa → FK
   * RESTRICT 23503 → 409 SYS-409 (hapus rujukan dulu / pakai status
   * NONAKTIF). Audit delete (severity warning).
   */
  async remove(idRaw: string, ctx: MutationContext): Promise<{ id: number }> {
    const id = parseIdParam(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.assertAgama(tx, id);
      try {
        await this.repo.softDelete(tx, id);
      } catch (err) {
        // FK RESTRICT (nama constraint tergantung pemakai) — riwayat masih rujuk.
        if (kodePg(err) === "23503") {
          throw DomainError.conflict(
            `Agama '${row.nama}' masih dirujuk data calon siswa/siswa — matikan lewat status NONAKTIF, bukan hapus (SYS-409).`,
            "SYS-409",
          );
        }
        throw err;
      }

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_agama",
          entityId: String(id),
          action: "delete",
          beforeValue: snapshotAgama(row),
          severity: "warning",
          actor: this.actorOf(ctx),
        },
      ]);
      return { id };
    });
  }

  /* -------------------------------------------------------------- */
  /* Internal                                                        */
  /* -------------------------------------------------------------- */

  /** Aktor audit dari konteks mutasi (pola mutationActor rbac.views). */
  private actorOf(ctx: MutationContext) {
    return {
      idCoreUsers: ctx.actor?.id ?? null,
      actorName: ctx.actor?.username ?? "system",
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    };
  }

  /** 409 SYS-409 bila If-Match/body version diberikan dan tidak cocok. */
  private ensureVersion(current: number, expected?: number): void {
    if (expected !== undefined && expected !== current) {
      throw DomainError.conflict(
        `Resource sudah diubah pihak lain — version kirim (${expected}) ≠ version terkini (${current}) — muat ulang (SYS-409).`,
        "SYS-409",
      );
    }
  }

  /** Agama hidup wajib ada — 404 SYS-404 bila tidak ada / terhapus. */
  private async assertAgama(exec: Db | Tx, id: number): Promise<AgamaRow> {
    const row = await this.repo.cariHidup(exec, id);
    if (!row) {
      throw DomainError.notFound(`Agama id ${id} tidak ditemukan.`, "SYS-404");
    }
    return row;
  }
}
