/**
 * Service Lokasi Stok (INV-F02) — node perhitungan stok.
 * DELETE ditolak bila saldo ≠ 0 → 409 LOKASI_MASIH_BERISI (INV-014).
 * Lokasi INTERNAL wajib punya gudang induk (schemas + CHECK DB).
 *
 * DATA-SCOPE dinamis dimensi 'storages' (core_scope_* — evaluator core/rbac,
 * wrapper filterStoragesIds): scope HANYA menyentuh lokasi INTERNAL (ber-gudang
 * induk). Lokasi VIRTUAL (jenis != 'INTERNAL' — VENDOR/CUSTOMER/PRODUKSI/
 * SCRAP) adalah jembatan lintas pihak tanpa pemilik gudang → SELALU tampil di
 * semua mode (SEMUA/DAFTAR/DENY_ALL) — keputusan pemilik 2026-11-11. Lokasi
 * INTERNAL di luar whitelist gudang aktor = tidak ada (404); pindah gudang ke
 * luar whitelist → 409 INV-021; tanpa assignment = semua (fail-open). Create
 * tidak di-gerbang (paritas master lain).
 *
 * Query & mapping baris→view hidup di LokasiRepository (gelombang 3 refactor
 * modul inv — service SLIM orkestrasi; predikat cakupan `CakupanStorages`
 * diteruskan ke repo; 404 tersembunyi via errLokasiTersembunyi di
 * domain/errors; keputusan INV-021/INV-003 tetap di sini).
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DB } from "@/core/database/database-tokens";
import { DomainError } from "@/core/common";
import { UnitOfWork, type Db } from "@/core/database/unit-of-work";
import { newEntityId } from "@/core/numbering";
import {
  DataScopeService,
  type AuthenticatedUser,
  type DataScopeDecision,
} from "@/core/rbac";
import { KODE_ERROR_INV, type LokasiStokView } from "@nexierp/schemas";

import { errLokasiTersembunyi } from "@/modules/inv/domain/errors";
import {
  LokasiRepository,
  toLokasiView,
  type LokasiRow,
} from "@/modules/inv/repositories/master/lokasi.repository";
import { type MutationContext } from "@/modules/inv/shared/inv.views";

@Injectable()
export class LokasiService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly dataScope: DataScopeService,
    private readonly repo: LokasiRepository,
  ) {}

  async list(query: unknown, user?: AuthenticatedUser | null) {
    // Cakupan gudang aktor — keputusan evaluator diteruskan ke repo: scope
    // hanya menyentuh lokasi INTERNAL; lokasi virtual (jenis != INTERNAL)
    // SELALU tampil di semua mode (predikat dibangun di repo).
    const scope = await this.dataScope.filterStoragesIds(this.db, user ?? null);
    return this.repo.list(this.db, query, scope);
  }

  async get(idRaw: string, user?: AuthenticatedUser | null): Promise<LokasiStokView> {
    const id = Number(idRaw);
    const scope = await this.dataScope.filterStoragesIds(this.db, user ?? null);
    const row = await this.repo.muatDetail(this.db, id);
    if (!row) {
      throw DomainError.notFound(
        `Lokasi id ${idRaw} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    if (!this.terlihat(row.lokasi, scope)) throw errLokasiTersembunyi(id);
    return toLokasiView(row.lokasi, row.namaGudang, row.namaInduk);
  }

  async create(
    input: {
      kode: string;
      nama: string;
      jenis: string;
      idInvGudang?: number | null;
      idLokasiInduk?: number | null;
      status: string;
    },
    ctx: MutationContext,
  ): Promise<LokasiStokView> {
    return this.uow.withTransaction(async (tx) => {
      const dupe = await this.repo.cariDupeKode(tx, input.kode);
      if (dupe) throw DomainError.conflict(`Kode lokasi '${input.kode}' sudah dipakai.`);
      const row = await this.repo.insert(tx, {
        entityId: newEntityId(),
        kode: input.kode,
        nama: input.nama,
        jenis: input.jenis as LokasiRow["jenis"],
        idInvGudang: input.idInvGudang ?? null,
        idLokasiInduk: input.idLokasiInduk ?? null,
        status: input.status as LokasiRow["status"],
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_lokasi_stok",
          entityId: String(row.id),
          action: "create",
          afterValue: { kode: row.kode, jenis: row.jenis },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      return toLokasiView(row, null, null);
    });
  }

  async update(
    idRaw: string,
    input: {
      nama?: string;
      jenis?: string;
      idInvGudang?: number | null;
      idLokasiInduk?: number | null;
      status?: string;
      version: number;
    },
    ctx: MutationContext,
  ): Promise<LokasiStokView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.muatById(tx, id);
      if (!row) {
        throw DomainError.notFound(
          `Lokasi id ${idRaw} tidak ditemukan.`,
          KODE_ERROR_INV.TIDAK_DITEMUKAN,
        );
      }
      // Lokasi di luar cakupan gudang aktor = tidak ada (404 paritas list).
      const scope = await this.dataScope.filterStoragesIds(tx, ctx.actor);
      if (!this.terlihat(row, scope)) throw errLokasiTersembunyi(id);
      if (row.version !== input.version) {
        throw DomainError.conflict(
          `Versi lokasi tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      const jenisBaru = (input.jenis ?? row.jenis) as LokasiRow["jenis"];
      const gudangBaru =
        input.idInvGudang !== undefined ? input.idInvGudang : row.idInvGudang;
      // Pindah gudang induk ke luar whitelist → 409 INV-021 (lokasi diketahui
      // aktor; gudang tujuan bukan haknya — beda dengan 404 tersembunyi).
      if (
        gudangBaru != null &&
        scope.mode === "DAFTAR" &&
        !scope.ids!.includes(gudangBaru)
      ) {
        throw DomainError.conflict(
          "Gudang induk tujuan di luar whitelist data-scope Anda (dimensi 'storages').",
          KODE_ERROR_INV.LOKASI_TIDAK_DIIZINKAN,
        );
      }
      if (jenisBaru === "INTERNAL" && gudangBaru == null) {
        throw DomainError.badRequest(
          "Lokasi INTERNAL wajib punya gudang induk (INV-003).",
          KODE_ERROR_INV.GERAKAN_TIDAK_SAH,
        );
      }
      // Optimistic locking atomik (STD-07): predicate version di WHERE —
      // update konkuren yang kalah balapan → 0 baris → 409 INV-017.
      const updated = await this.repo.update(tx, id, input.version, {
        nama: input.nama ?? row.nama,
        jenis: jenisBaru,
        idInvGudang: gudangBaru,
        idLokasiInduk:
          input.idLokasiInduk !== undefined ? input.idLokasiInduk : row.idLokasiInduk,
        status: (input.status ?? row.status) as LokasiRow["status"],
        version: row.version + 1,
        updatedAt: new Date(),
      });
      if (!updated) {
        throw DomainError.conflict(
          `Versi lokasi tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_lokasi_stok",
          entityId: String(id),
          action: "update",
          afterValue: { kode: updated.kode, version: updated.version },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      return toLokasiView(updated, null, null);
    });
  }

  /** Hapus lunak — ditolak bila saldo ≠ 0 (INV-014). */
  async remove(idRaw: string, ctx: MutationContext): Promise<{ ok: true }> {
    const id = Number(idRaw);
    await this.uow.withTransaction(async (tx) => {
      const row = await this.repo.muatById(tx, id);
      if (!row) {
        throw DomainError.notFound(
          `Lokasi id ${idRaw} tidak ditemukan.`,
          KODE_ERROR_INV.TIDAK_DITEMUKAN,
        );
      }
      // Lokasi di luar cakupan gudang aktor = tidak ada (404 paritas list).
      const scope = await this.dataScope.filterStoragesIds(tx, ctx.actor);
      if (!this.terlihat(row, scope)) throw errLokasiTersembunyi(id);
      const saldo = await this.repo.hitungSaldo(tx, id);
      if (saldo !== 0) {
        throw DomainError.conflict(
          "Lokasi masih berisi saldo stok — tidak bisa dihapus (INV-014).",
          KODE_ERROR_INV.LOKASI_MASIH_BERISI,
        );
      }
      await this.repo.hapusLunak(tx, id, { deletedAt: new Date(), updatedAt: new Date() });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_lokasi_stok",
          entityId: String(id),
          action: "delete",
          beforeValue: { kode: row.kode },
          severity: "warning",
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
    });
    return { ok: true };
  }

  /* -------------------------------------------------------------- */
  /* Cakupan data — dimensi 'storages' via gudang induk (evaluator)   */
  /* -------------------------------------------------------------- */

  /** Keanggotaan lokasi dalam keputusan cakupan — lokasi virtual (jenis !=
   * INTERNAL) SELALU lolos (di luar domain dimensi 'storages'); INTERNAL:
   * SEMUA lolos, DENY_ALL / gudang di luar whitelist → tersembunyi. */
  private terlihat(
    row: Pick<LokasiRow, "jenis" | "idInvGudang">,
    scope: DataScopeDecision,
  ): boolean {
    if (row.jenis !== "INTERNAL") return true;
    if (scope.mode === "SEMUA") return true;
    if (scope.mode === "DENY_ALL") return false;
    return row.idInvGudang != null && scope.ids!.includes(row.idInvGudang);
  }
}
