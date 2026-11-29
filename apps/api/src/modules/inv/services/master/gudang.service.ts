/**
 * Service Gudang (INV-F02) — CRUD gudang; hapus diblokir bila masih punya
 * lokasi hidup (INV-002). Pola sama dengan master lain (soft delete, version).
 * ddl/48: referensi wilayah CORE (kelurahan daun + koordinat) — rantai
 * provinsi/kota/kecamatan & kode pos diresolusi via JOIN master (3NF,
 * tanpa salinan nama; validasi kelurahan hidup soft-delete-aware).
 *
 * DATA-SCOPE dinamis dimensi 'storages' (core_scope_* — evaluator core/rbac,
 * wrapper filterStoragesIds): list/detail/ubah/hapus gudang di luar whitelist
 * aktor = tidak ada (404 — paritas "tidak ada data"); tanpa assignment =
 * semua (fail-open). Create tidak di-gerbang (baris master baru adalah aksi
 * admin ber-RBAC; paritas pos/master/outlet.service).
 *
 * Query (`rantaiSelect` wilayah), mapping baris→view, dan keputusan cakupan
 * `CakupanStorages` sebagai parameter hidup di GudangRepository (gelombang 3
 * refactor modul inv — service SLIM orkestrasi; 404 tersembunyi via
 * errGudangTersembunyi di domain/errors).
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DB } from "@/core/database/database-tokens";
import { DomainError, type FieldIssue } from "@/core/common";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import { newEntityId } from "@/core/numbering";
import {
  DataScopeService,
  type AuthenticatedUser,
  type DataScopeDecision,
} from "@/core/rbac";
import { KODE_ERROR_INV, type GudangView } from "@nexierp/schemas";

import { errGudangTersembunyi } from "@/modules/inv/domain/errors";
import {
  GudangRepository,
  toGudangView,
  type GudangRow,
} from "@/modules/inv/repositories/master/gudang.repository";
import { type MutationContext } from "@/modules/inv/shared/inv.views";

/** Syarat koordinat lengkap: keduanya terisi ATAU keduanya kosong (kurir
 * instant SHP membaca pasangan lat/lng — separuh terisi = tidak berguna). */
function koordinatPasang(
  issues: FieldIssue[],
  latitude?: number | null,
  longitude?: number | null,
): void {
  const adaLat = latitude != null;
  const adaLng = longitude != null;
  if (adaLat !== adaLng) {
    issues.push({
      field: adaLat ? "latitude" : "longitude",
      message: "Koordinat harus diisi berpasangan (latitude & longitude).",
    });
  }
}

@Injectable()
export class GudangService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly dataScope: DataScopeService,
    private readonly repo: GudangRepository,
  ) {}

  async list(query: unknown, user?: AuthenticatedUser | null) {
    // Cakupan gudang aktor (dimensi 'storages') — keputusan evaluator
    // diteruskan ke repo: DENY_ALL → halaman kosong; DAFTAR → inArray
    // whitelist id gudang; SEMUA → tanpa predicate.
    const scope = await this.dataScope.filterStoragesIds(this.db, user ?? null);
    return this.repo.list(this.db, query, scope);
  }

  async get(idRaw: string, user?: AuthenticatedUser | null): Promise<GudangView> {
    const scope = await this.dataScope.filterStoragesIds(this.db, user ?? null);
    const row = await this.repo.assertAda(this.db, Number(idRaw));
    if (!this.terlihat(row, scope)) throw errGudangTersembunyi(row.id);
    return toGudangView(row);
  }

  async create(
    input: {
      kode: string;
      nama: string;
      kodeSatuan?: string | null;
      alamat?: string | null;
      idCoreKelurahan?: number | null;
      latitude?: number | null;
      longitude?: number | null;
      status: string;
    },
    ctx: MutationContext,
  ): Promise<GudangView> {
    const issues: FieldIssue[] = [];
    koordinatPasang(issues, input.latitude, input.longitude);
    if (issues.length > 0) throw DomainError.validation(issues);
    return this.uow.withTransaction(async (tx) => {
      const dupe = await this.repo.cariDupeKode(tx, input.kode);
      if (dupe) throw DomainError.conflict(`Kode gudang '${input.kode}' sudah dipakai.`);
      await this.assertKelurahanHidup(tx, input.idCoreKelurahan, issues);
      if (issues.length > 0) throw DomainError.validation(issues);
      const row = await this.repo.insert(tx, {
        entityId: newEntityId(),
        kode: input.kode,
        nama: input.nama,
        kodeSatuan: input.kodeSatuan ?? null,
        alamat: input.alamat ?? null,
        idCoreKelurahan: input.idCoreKelurahan ?? null,
        latitude: input.latitude != null ? String(input.latitude) : null,
        longitude: input.longitude != null ? String(input.longitude) : null,
        status: input.status as GudangRow["status"],
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_gudang",
          entityId: String(row.id),
          action: "create",
          afterValue: { kode: row.kode },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      return toGudangView((await this.repo.rantaiById(tx, row.id))!);
    });
  }

  async update(
    idRaw: string,
    input: {
      nama?: string;
      kodeSatuan?: string | null;
      alamat?: string | null;
      idCoreKelurahan?: number | null;
      latitude?: number | null;
      longitude?: number | null;
      status?: string;
      version: number;
    },
    ctx: MutationContext,
  ): Promise<GudangView> {
    const id = Number(idRaw);
    const issues: FieldIssue[] = [];
    koordinatPasang(issues, input.latitude, input.longitude);
    if (issues.length > 0) throw DomainError.validation(issues);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertAda(this.db, id);
      // Gudang di luar cakupan aktor = tidak ada (404 — paritas list/detail).
      await this.assertTerlihat(tx, row, ctx);
      if (row.version !== input.version) {
        throw DomainError.conflict(
          `Versi gudang tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      await this.assertKelurahanHidup(tx, input.idCoreKelurahan, issues);
      if (issues.length > 0) throw DomainError.validation(issues);
      // Optimistic locking atomik (STD-07): predicate version di WHERE —
      // update konkuren yang kalah balapan → 0 baris → 409 INV-017.
      const updated = await this.repo.update(tx, id, input.version, {
        nama: input.nama ?? row.nama,
        kodeSatuan: input.kodeSatuan !== undefined ? input.kodeSatuan : row.kodeSatuan,
        alamat: input.alamat !== undefined ? input.alamat : row.alamat,
        idCoreKelurahan:
          input.idCoreKelurahan !== undefined ? input.idCoreKelurahan : row.idCoreKelurahan,
        latitude: input.latitude !== undefined
          ? input.latitude != null ? String(input.latitude) : null
          : row.latitude,
        longitude: input.longitude !== undefined
          ? input.longitude != null ? String(input.longitude) : null
          : row.longitude,
        status: (input.status ?? row.status) as GudangRow["status"],
        version: row.version + 1,
        updatedAt: new Date(),
      });
      if (!updated) {
        throw DomainError.conflict(
          `Versi gudang tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_gudang",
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
      return toGudangView((await this.repo.rantaiById(tx, id))!);
    });
  }

  async remove(idRaw: string, ctx: MutationContext): Promise<{ ok: true }> {
    const id = Number(idRaw);
    await this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertAda(this.db, id);
      // Gudang di luar cakupan aktor = tidak ada (404 — paritas list/detail).
      await this.assertTerlihat(tx, row, ctx);
      const lokasi = await this.repo.hitungLokasi(tx, id);
      if (lokasi > 0) {
        throw DomainError.conflict(
          "Gudang masih punya lokasi stok — tidak bisa dihapus.",
          KODE_ERROR_INV.HAPUS_DIBLOKIR,
        );
      }
      await this.repo.hapusLunak(tx, id, { deletedAt: new Date(), updatedAt: new Date() });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_gudang",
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
  /* Cakupan data — dimensi 'storages' (evaluator core/rbac)          */
  /* -------------------------------------------------------------- */

  /** Keanggotaan baris gudang dalam keputusan cakupan: SEMUA lolos;
   * DENY_ALL / id di luar whitelist → tersembunyi. */
  private terlihat(row: { id: number }, scope: DataScopeDecision): boolean {
    if (scope.mode === "SEMUA") return true;
    if (scope.mode === "DENY_ALL") return false;
    return scope.ids!.includes(row.id);
  }

  /** Gerbang by id (update/remove) — di luar cakupan → 404 paritas list. */
  private async assertTerlihat(
    exec: Db | Tx,
    row: GudangRow,
    ctx: MutationContext,
  ): Promise<void> {
    const scope = await this.dataScope.filterStoragesIds(exec, ctx.actor);
    if (!this.terlihat(row, scope)) throw errGudangTersembunyi(row.id);
  }

  /** Kelurahan CORE harus ada & hidup (FK RESTRICT hanya menegakkan hard
   * delete — soft delete divalidasi di sini; SOFT-DELETE-AWARE). */
  private async assertKelurahanHidup(
    executor: Db | Tx,
    idKelurahan: number | null | undefined,
    issues: FieldIssue[],
  ): Promise<void> {
    if (idKelurahan == null) return;
    const row = await this.repo.cariKelurahanHidup(executor, idKelurahan);
    if (!row) {
      issues.push({
        field: "idCoreKelurahan",
        message: "Kelurahan wilayah tidak ditemukan / sudah tidak aktif — pilih ulang dari picker.",
      });
    }
  }
}
