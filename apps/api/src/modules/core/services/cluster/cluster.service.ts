/**
 * Service CLUSTER (area system, ddl/55-core-cluster) — konfigurasi Cluster
 * Modul CORE: master `core_cluster` (klasifikasi modul per cluster aplikasi,
 * mis. "SEKOLAH ISLAM TERPADU", "UMKM FOOD"), junction `core_cluster_modules`
 * (N:M cluster ↔ modul registry) dan `core_cluster_features` (detail
 * cluster-modul ↔ fitur).
 *
 * Orkestrasi murni — query Drizzle pindah VERBATIM ke ClusterRepository
 * (satu-satunya pengguna schema); di sini: UoW, guard bisnis (404/409/400 —
 * kosakata modul system), audit trail `AuditService.append` (entityType
 * core_cluster*, moduleKey "system") mengikuti pola system-tenants, dan
 * optimistic locking `version` di master (PATCH wajib bawa version — versi
 * beda → 409; sukses → version+1) — pola If-Match.
 *
 * `version` master HANYA dinaikkan oleh PATCH (kontrak endpoint terkunci);
 * sinkronisasi junction tidak menaikkan version (jejak cukup audit trail).
 */
import { randomUUID } from "node:crypto";

import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DB } from "@/core/database/database-tokens";
import { DomainError } from "@/core/common";
import type { Page } from "@/core/common";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import type {
  CoreClusterCreate,
  CoreClusterDetail,
  CoreClusterFiturSync,
  CoreClusterListQuery,
  CoreClusterModulOption,
  CoreClusterModulSync,
  CoreClusterModulView,
  CoreClusterUpdate,
  CoreClusterView,
} from "@nexierp/schemas";

import type { MutationContext } from "@/modules/core/shared/views";
import { parseIdParam } from "@/modules/core/shared/views";
import {
  ClusterRepository,
  clusterToView,
  snapshotCluster,
  type ClusterRow,
} from "@/modules/core/repositories/cluster/cluster.repository";

/** Kode error PG (23505/…) dari error drizzle. */
function kodePg(err: unknown): string {
  return (
    (err as { code?: string; cause?: { code?: string } })?.code ??
    (err as { cause?: { code?: string } })?.cause?.code ??
    ""
  );
}

@Injectable()
export class ClusterService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: ClusterRepository,
  ) {}

  /* -------------------------------------------------------------- */
  /* CRUD master cluster                                             */
  /* -------------------------------------------------------------- */

  /**
   * Daftar cluster paging (?page&limit&sort&search&status) — soft-delete
   * aware; `jumlahModul` = count assignment hidup per cluster.
   */
  async list(query: CoreClusterListQuery): Promise<Page<CoreClusterView>> {
    return this.repo.list(query);
  }

  /**
   * Katalog modul registry + fitur aktif per modul — opsi UI assign cluster
   * (GET /system/cluster/modul-options).
   */
  async modulOptions(): Promise<CoreClusterModulOption[]> {
    return this.repo.modulOptions();
  }

  /**
   * Provisio cluster baru — `code` unik di antara baris hidup (409 SYS-409
   * bila dup, race uq_core_cluster_code_hidup ditangkap 23505). entity_id
   * uuid acak (randomUUID). Audit create.
   */
  async create(input: CoreClusterCreate, ctx: MutationContext): Promise<CoreClusterView> {
    return this.uow.withTransaction(async (tx) => {
      const dup = await this.repo.cariHidupByKode(tx, input.code);
      if (dup) {
        throw DomainError.conflict(
          `Kode cluster '${input.code}' sudah dipakai cluster lain.`,
          "SYS-409",
        );
      }

      let row: ClusterRow;
      try {
        row = await this.repo.insert(tx, {
          entityId: randomUUID(),
          code: input.code,
          nama: input.nama,
          deskripsi: input.deskripsi ?? null,
          icon: input.icon ?? null,
          tone: input.tone ?? null,
          urutan: input.urutan,
          status: input.status,
        });
      } catch (err) {
        // uq_core_cluster_code_hidup — race pre-check dup di atas.
        if (kodePg(err) === "23505") {
          throw DomainError.conflict(
            `Kode cluster '${input.code}' sudah dipakai cluster lain — muat ulang daftar (SYS-409).`,
            "SYS-409",
          );
        }
        throw err;
      }

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_cluster",
          entityId: String(row.id),
          action: "create",
          afterValue: snapshotCluster(row),
          actor: this.actorOf(ctx),
        },
      ]);
      return clusterToView(row, 0);
    });
  }

  /**
   * Detail satu cluster hidup + `modul` (assignment hidup, join
   * `core_modules`, urut `key`; `fiturIds` = id fitur hidup di
   * `core_cluster_features`). 404 SYS-404 bila tidak ada / terhapus.
   */
  async get(idRaw: string): Promise<CoreClusterDetail> {
    const id = parseIdParam(idRaw);
    const row = await this.assertCluster(this.db, id);
    return {
      ...clusterToView(row, await this.repo.jumlahModul(this.db, id)),
      modul: await this.repo.rowsModul(this.db, id),
    };
  }

  /**
   * PATCH umum cluster (code/nama/deskripsi/icon/tone/urutan/status) —
   * If-Match `version` (fallback body `version`); versi beda → 409 SYS-409
   * sukses → version+1. Dup code hidup pada cluster LAIN → 409.
   * Audit update (before/after, severity warning).
   */
  async update(
    idRaw: string,
    input: CoreClusterUpdate,
    ctx: MutationContext,
    expectedVersion?: number,
  ): Promise<CoreClusterView> {
    const id = parseIdParam(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.assertCluster(tx, id);
      this.ensureVersion(row.version, expectedVersion);

      const nextKode = input.code ?? row.code;
      if (nextKode !== row.code) {
        const dup = await this.repo.cariHidupByKode(tx, nextKode);
        if (dup && dup.id !== id) {
          throw DomainError.conflict(
            `Kode cluster '${nextKode}' sudah dipakai cluster lain.`,
            "SYS-409",
          );
        }
      }

      const updated = await this.repo.updateBerVersion(tx, id, row.version, {
        code: nextKode,
        nama: input.nama ?? row.nama,
        deskripsi: input.deskripsi !== undefined ? (input.deskripsi ?? null) : row.deskripsi,
        icon: input.icon !== undefined ? (input.icon ?? null) : row.icon,
        tone: input.tone !== undefined ? (input.tone ?? null) : row.tone,
        urutan: input.urutan ?? row.urutan,
        status: input.status ?? row.status,
        version: row.version + 1,
        updatedAt: new Date(),
      });
      if (!updated) {
        // Version berubah di antara baca & tulis (race) — muat ulang dulu.
        throw DomainError.conflict(
          `Versi cluster ${row.code} berubah di server — muat ulang lalu ulangi (SYS-409).`,
          "SYS-409",
        );
      }

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_cluster",
          entityId: String(id),
          action: "update",
          beforeValue: snapshotCluster(row),
          afterValue: snapshotCluster(updated),
          severity: "warning",
          actor: this.actorOf(ctx),
        },
      ]);
      return clusterToView(updated, await this.repo.jumlahModul(tx, id));
    });
  }

  /**
   * Soft delete cluster (set `deleted_at` — JANGAN hard delete). 404 SYS-404
   * bila tidak ada / sudah terhapus. Audit delete (severity warning).
   */
  async remove(idRaw: string, ctx: MutationContext): Promise<{ id: number }> {
    const id = parseIdParam(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.assertCluster(tx, id);
      await this.repo.softDelete(tx, id);

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_cluster",
          entityId: String(id),
          action: "delete",
          beforeValue: snapshotCluster(row),
          severity: "warning",
          actor: this.actorOf(ctx),
        },
      ]);
      return { id };
    });
  }

  /* -------------------------------------------------------------- */
  /* Sinkronisasi assignment modul & fitur                           */
  /* -------------------------------------------------------------- */

  /**
   * REPLACE set assignment modul hidup cluster (`{ modulIds }`) — pasangan
   * hilang dari set → soft delete; pasangan baru → REVIVE baris
   * soft-deleted (deleted_at=NULL) dulu bila ada, selain itu INSERT (pola
   * pos outlet metode bayar). Setiap modulIds divalidasi ada di
   * `core_modules` (400 VAL-400 bila ada yang tak dikenal). Cluster wajib
   * hidup (404). Return daftar modul ter-refresh (dengan fiturIds — dipakai
   * FE untuk lanjut sync fitur).
   */
  async syncModul(
    idRaw: string,
    input: CoreClusterModulSync,
    ctx: MutationContext,
  ): Promise<CoreClusterModulView[]> {
    const id = parseIdParam(idRaw);
    const targetIds = [...new Set(input.modulIds)];
    return this.uow.withTransaction(async (tx) => {
      await this.assertCluster(tx, id);

      const dikenal = await this.repo.idModulDikenal(tx, targetIds);
      const dikenalSet = new Set(dikenal);
      const missing = targetIds.filter((mid) => !dikenalSet.has(mid));
      if (missing.length > 0) {
        throw DomainError.validation([
          {
            field: "modulIds",
            message: `Modul tidak dikenal: ${missing.join(", ")}.`,
          },
        ]);
      }

      const { sebelum, sesudah } = await this.repo.syncModulJunction(tx, id, targetIds);
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_cluster_modul",
          entityId: String(id),
          action: "sync_modul",
          beforeValue: { id_modules: sebelum },
          afterValue: { id_modules: sesudah },
          severity: "warning",
          actor: this.actorOf(ctx),
        },
      ]);
      return this.repo.rowsModul(tx, id);
    });
  }

  /**
   * REPLACE set fitur hidup SATU baris cluster-modul (`{ fiturIds }`) —
   * semantik syncModul di level `core_cluster_features`. Baris parent
   * `core_cluster_modules` wajib hidup (404); setiap fiturIds divalidasi
   * milik `id_core_modules` parent via `core_modules_features` (400 VAL-400
   * bila tak dikenal / bukan milik parent). Return fiturIds ter-refresh.
   */
  async syncFitur(
    idModulClusterRaw: string,
    input: CoreClusterFiturSync,
    ctx: MutationContext,
  ): Promise<{ idModulCluster: number; fiturIds: number[] }> {
    const idModul = parseIdParam(idModulClusterRaw, "idModulCluster");
    const targetIds = [...new Set(input.fiturIds)];
    return this.uow.withTransaction(async (tx) => {
      const parent = await this.assertClusterModul(tx, idModul);

      const barisFitur = await this.repo.barisFiturByIds(tx, targetIds);
      const byId = new Map(barisFitur.map((r) => [r.id, r.idCoreModules]));
      const invalid = targetIds.filter((fid) => byId.get(fid) !== parent.idCoreModules);
      if (invalid.length > 0) {
        throw DomainError.validation([
          {
            field: "fiturIds",
            message: `Fitur id ${invalid.join(", ")} tidak dikenal / bukan milik modul parent (id_core_modules ${parent.idCoreModules}).`,
          },
        ]);
      }

      const { sebelum, sesudah } = await this.repo.syncFiturJunction(tx, idModul, targetIds);
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "core_cluster_fitur",
          entityId: String(idModul),
          action: "sync_fitur",
          beforeValue: { id_features: sebelum },
          afterValue: { id_features: sesudah },
          severity: "warning",
          actor: this.actorOf(ctx),
        },
      ]);
      return { idModulCluster: idModul, fiturIds: sesudah };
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

  /** Cluster hidup wajib ada — 404 SYS-404 bila tidak ada / terhapus. */
  private async assertCluster(exec: Db | Tx, id: number): Promise<ClusterRow> {
    const row = await this.repo.cariHidup(exec, id);
    if (!row) {
      throw DomainError.notFound(`Cluster id ${id} tidak ditemukan.`, "SYS-404");
    }
    return row;
  }

  /** Baris cluster-modul hidup wajib ada — 404 SYS-404 (parent sync fitur). */
  private async assertClusterModul(exec: Db | Tx, id: number) {
    const row = await this.repo.cariModulHidup(exec, id);
    if (!row) {
      throw DomainError.notFound(
        `Assignment cluster-modul id ${id} tidak ditemukan.`,
        "SYS-404",
      );
    }
    return row;
  }
}
