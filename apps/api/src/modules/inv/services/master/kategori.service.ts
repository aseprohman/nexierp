/**
 * Service Kategori Produk (INV-F01) — master kebijakan stok & valuasi.
 *
 * Aturan (INV-BR02/BR10, kartu arsitektur §4):
 *  - soft delete semua query (`deleted_at IS NULL`) — tanpa hard delete;
 *  - hapus diblokir bila masih punya kategori anak ATAU produk (INV-002);
 *  - ubah metode valuasi ditolak bila kategori punya mutasi gerakan (INV-011);
 *  - optimistic locking `version` (STD-07) — beda → 409 INV-017;
 *  - mutasi di dalam UnitOfWork.withTransaction + AuditService.append.
 *
 * Query & mapping baris→view hidup di KategoriRepository (gelombang 3
 * refactor modul inv — service SLIM orkestrasi: validasi duplikat/konflik,
 * UoW, audit, deterministic entityId).
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import { newEntityId } from "@/core/numbering";
import { KODE_ERROR_INV, type KategoriProdukView } from "@nexierp/schemas";

import {
  KategoriRepository,
  toKategoriView,
  type KategoriRow,
} from "@/modules/inv/repositories/master/kategori.repository";
import { type MutationContext } from "@/modules/inv/shared/inv.views";

@Injectable()
export class KategoriService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: KategoriRepository,
  ) {}

  /* -------------------------------------------------------------- */
  /* Baca                                                            */
  /* -------------------------------------------------------------- */

  /** Daftar kategori — paginated + filter status + search nama. */
  async list(query: unknown) {
    return this.repo.list(this.db, query);
  }

  /** Detail satu kategori — 404 INV-018 bila tidak ada / sudah terhapus. */
  async get(idRaw: string): Promise<KategoriProdukView> {
    const id = Number(idRaw);
    const row = await this.repo.muatDetail(this.db, id);
    if (!row) {
      throw DomainError.notFound(
        `Kategori id ${idRaw} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return row;
  }

  /* -------------------------------------------------------------- */
  /* Tulis                                                           */
  /* -------------------------------------------------------------- */

  /** Buat kategori — nama unik di antara baris hidup (partial unique). */
  async create(
    input: {
      nama: string;
      idKategoriInduk?: number | null;
      metodeValuasi: string;
      sistemValuasi: string;
      kebijakanPelacakan: string;
      kebijakanKedaluwarsa: boolean;
      status: string;
    },
    ctx: MutationContext,
  ): Promise<KategoriProdukView> {
    return this.uow.withTransaction(async (tx) => {
      if (input.idKategoriInduk != null) {
        await this.repo.assertAda(tx, input.idKategoriInduk);
      }
      await this.assertNamaBebas(tx, input.nama);
      const row = await this.repo.insert(tx, {
        entityId: newEntityId(),
        nama: input.nama,
        idKategoriInduk: input.idKategoriInduk ?? null,
        metodeValuasi: input.metodeValuasi as KategoriRow["metodeValuasi"],
        sistemValuasi: input.sistemValuasi as KategoriRow["sistemValuasi"],
        kebijakanPelacakan: input.kebijakanPelacakan as KategoriRow["kebijakanPelacakan"],
        kebijakanKedaluwarsa: input.kebijakanKedaluwarsa,
        status: input.status as KategoriRow["status"],
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_kategori_produk",
          entityId: String(row.id),
          action: "create",
          afterValue: { nama: row.nama, metode_valuasi: row.metodeValuasi },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      return toKategoriView(row, null, false);
    });
  }

  /**
   * Ubah kategori — versi wajib cocok (409 INV-017); ubah metode valuasi
   * ditolak bila punya mutasi (409 INV-011).
   */
  async update(
    idRaw: string,
    input: {
      nama?: string;
      idKategoriInduk?: number | null;
      metodeValuasi?: string;
      sistemValuasi?: string;
      kebijakanPelacakan?: string;
      kebijakanKedaluwarsa?: boolean;
      status?: string;
      version: number;
    },
    ctx: MutationContext,
  ): Promise<KategoriProdukView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertAda(tx, id);
      if (row.version !== input.version) {
        throw DomainError.conflict(
          `Versi kategori tidak cocok (server ${row.version}, kirim ${input.version}) — muat ulang lalu ulangi.`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      const punyaMutasi = await this.repo.adaMutasi(tx, id);
      if (
        input.metodeValuasi != null &&
        input.metodeValuasi !== row.metodeValuasi &&
        punyaMutasi
      ) {
        throw DomainError.conflict(
          "Kategori sudah memiliki mutasi gerakan — metode valuasi tidak boleh diubah (koreksi hanya via penyesuaian valuasi).",
          KODE_ERROR_INV.KATEGORI_SUDAH_BERMUTASI,
        );
      }
      if (input.nama != null && input.nama !== row.nama) {
        await this.assertNamaBebas(tx, input.nama, id);
      }
      // Optimistic locking atomik (STD-07): predicate version di WHERE —
      // update konkuren yang kalah balapan → 0 baris → 409 INV-017.
      const updated = await this.repo.update(tx, id, input.version, {
        nama: input.nama ?? row.nama,
        idKategoriInduk:
          input.idKategoriInduk !== undefined ? input.idKategoriInduk : row.idKategoriInduk,
        metodeValuasi: (input.metodeValuasi ?? row.metodeValuasi) as KategoriRow["metodeValuasi"],
        sistemValuasi: (input.sistemValuasi ?? row.sistemValuasi) as KategoriRow["sistemValuasi"],
        kebijakanPelacakan: (input.kebijakanPelacakan ?? row.kebijakanPelacakan) as KategoriRow["kebijakanPelacakan"],
        kebijakanKedaluwarsa: input.kebijakanKedaluwarsa ?? row.kebijakanKedaluwarsa,
        status: (input.status ?? row.status) as KategoriRow["status"],
        version: row.version + 1,
        updatedAt: new Date(),
      });
      if (!updated) {
        throw DomainError.conflict(
          `Versi kategori tidak cocok (server ${row.version}, kirim ${input.version}) — muat ulang lalu ulangi.`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_kategori_produk",
          entityId: String(id),
          action: "update",
          beforeValue: { nama: row.nama, metode_valuasi: row.metodeValuasi, version: row.version },
          afterValue: {
            nama: updated.nama,
            metode_valuasi: updated.metodeValuasi,
            version: updated.version,
          },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      const indukRow = updated.idKategoriInduk
        ? await this.repo.assertAda(this.db, updated.idKategoriInduk)
        : null;
      return toKategoriView(updated, indukRow?.nama ?? null, punyaMutasi);
    });
  }

  /** Hapus lunak — blokir bila punya anak/produk (409 INV-002). */
  async remove(idRaw: string, ctx: MutationContext): Promise<{ ok: true }> {
    const id = Number(idRaw);
    await this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertAda(tx, id);
      const anak = await this.repo.hitungAnak(tx, id);
      const produk = await this.repo.hitungProduk(tx, id);
      if (anak > 0 || produk > 0) {
        throw DomainError.conflict(
          "Kategori masih dipakai (punya kategori anak atau produk) — tidak bisa dihapus, gunakan status NONAKTIF.",
          KODE_ERROR_INV.HAPUS_DIBLOKIR,
        );
      }
      await this.repo.hapusLunak(tx, id, { deletedAt: new Date(), updatedAt: new Date() });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_kategori_produk",
          entityId: String(id),
          action: "delete",
          beforeValue: { nama: row.nama },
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
  /* Internal                                                        */
  /* -------------------------------------------------------------- */

  /** Nama unik di antara baris hidup — 409 duplikat. */
  private async assertNamaBebas(exec: Db | Tx, nama: string, kecualiId?: number) {
    const dupe = await this.repo.cariDupeNama(exec, nama, kecualiId);
    if (dupe) {
      throw DomainError.conflict(`Nama kategori '${nama}' sudah dipakai kategori lain.`);
    }
  }
}
