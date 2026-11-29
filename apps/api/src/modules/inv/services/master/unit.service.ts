/**
 * Service Unit Ukur (INV-F01) — satuan hitung (UOM, K-05). Konversi antar
 * unit hidup di UnitKonversiService (patch 05 — rasio_ke_dasar dihapus,
 * terbukti write-only). Pola sama dengan kategori: soft delete, optimistic
 * locking, hapus diblokir bila masih dirujuk produk/gerakan/konversi
 * (INV-002), mutasi + audit satu UoW.
 *
 * Query & mapping baris→view hidup di UnitRepository (gelombang 3 refactor
 * modul inv — service SLIM orkestrasi; helper `orIlike` pindah ke repo).
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db } from "@/core/database/unit-of-work";
import { newEntityId } from "@/core/numbering";
import { KODE_ERROR_INV, type UnitUkurView } from "@nexierp/schemas";

import {
  UnitRepository,
  toUnitView,
  type UnitRow,
} from "@/modules/inv/repositories/master/unit.repository";
import { type MutationContext } from "@/modules/inv/shared/inv.views";

@Injectable()
export class UnitService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: UnitRepository,
  ) {}

  /** Daftar unit — paginated + filter status + search kode/nama. */
  async list(query: unknown) {
    return this.repo.list(this.db, query);
  }

  /** Detail unit — 404 INV-018 bila tidak ada. */
  async get(idRaw: string): Promise<UnitUkurView> {
    const row = await this.repo.assertAda(this.db, Number(idRaw));
    return toUnitView(row);
  }

  /** Buat unit — kode unik global (unique constraint). */
  async create(
    input: {
      kode: string;
      nama: string;
      kategoriUom: string;
      status: string;
    },
    ctx: MutationContext,
  ): Promise<UnitUkurView> {
    return this.uow.withTransaction(async (tx) => {
      const dupe = await this.repo.cariDupeKode(tx, input.kode);
      if (dupe) {
        throw DomainError.conflict(`Kode unit '${input.kode}' sudah dipakai.`);
      }
      const row = await this.repo.insert(tx, {
        entityId: newEntityId(),
        kode: input.kode,
        nama: input.nama,
        kategoriUom: input.kategoriUom,
        status: input.status as UnitRow["status"],
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_unit_ukur",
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
      return toUnitView(row);
    });
  }

  /** Ubah unit — versi wajib cocok (409 INV-017). */
  async update(
    idRaw: string,
    input: {
      kode?: string;
      nama?: string;
      kategoriUom?: string;
      status?: string;
      version: number;
    },
    ctx: MutationContext,
  ): Promise<UnitUkurView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertAda(this.db, id);
      if (row.version !== input.version) {
        throw DomainError.conflict(
          `Versi unit tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      if (input.kode != null && input.kode !== row.kode) {
        const dupe = await this.repo.cariDupeKode(tx, input.kode, id);
        if (dupe) {
          throw DomainError.conflict(`Kode unit '${input.kode}' sudah dipakai.`);
        }
      }
      // Optimistic locking atomik (STD-07): predicate version di WHERE —
      // update konkuren yang kalah balapan → 0 baris → 409 INV-017.
      const updated = await this.repo.update(tx, id, input.version, {
        kode: input.kode ?? row.kode,
        nama: input.nama ?? row.nama,
        kategoriUom: input.kategoriUom ?? row.kategoriUom,
        status: (input.status ?? row.status) as UnitRow["status"],
        version: row.version + 1,
        updatedAt: new Date(),
      });
      if (!updated) {
        throw DomainError.conflict(
          `Versi unit tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_unit_ukur",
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
      return toUnitView(updated);
    });
  }

  /** Hapus lunak — blokir bila masih dirujuk produk/gerakan/konversi (INV-002). */
  async remove(idRaw: string, ctx: MutationContext): Promise<{ ok: true }> {
    const id = Number(idRaw);
    await this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertAda(this.db, id);
      const produk = await this.repo.hitungProduk(tx, id);
      const gerakan = await this.repo.hitungGerakan(tx, id);
      const konversi = await this.repo.hitungKonversi(tx, id);
      if (produk > 0 || gerakan > 0 || konversi > 0) {
        throw DomainError.conflict(
          "Unit masih dirujuk produk/gerakan/konversi — tidak bisa dihapus, gunakan status NONAKTIF.",
          KODE_ERROR_INV.HAPUS_DIBLOKIR,
        );
      }
      await this.repo.hapusLunak(tx, id, { deletedAt: new Date(), updatedAt: new Date() });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_unit_ukur",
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
}
