/**
 * Service Konversi Satuan (patch 05) — peta konversi antar unit satu
 * kategori UOM, pengganti rasio_ke_dasar inv_unit_ukur (write-only).
 * Pola sama dengan unit: soft delete, optimistic locking, mutasi + audit
 * satu UoW. Validasi lintas tabel di sini (D-35): kategori_uom sama,
 * satu baris per pasangan — arah balik = invers, ditolak bila sudah ada.
 *
 * Query & mapping baris→view hidup di UnitKonversiRepository (gelombang 3
 * refactor modul inv — service SLIM orkestrasi; alias `unit_dari`/`unit_ke`
 * + helper `orIlike` pindah ke repo; keputusan D-34/D-35 tetap di sini).
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import { newEntityId } from "@/core/numbering";
import { KODE_ERROR_INV, type UnitKonversiView } from "@nexierp/schemas";

import {
  UnitKonversiRepository,
  toKonversiView,
  type KonversiRow,
  type UnitRow,
} from "@/modules/inv/repositories/master/unit-konversi.repository";
import { type MutationContext } from "@/modules/inv/shared/inv.views";

@Injectable()
export class UnitKonversiService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: UnitKonversiRepository,
  ) {}

  /** Daftar konversi — paginated + filter status + search kode/nama unit. */
  async list(query: unknown) {
    return this.repo.list(this.db, query);
  }

  /** Detail konversi — 404 INV-018 bila tidak ada. */
  async get(idRaw: string): Promise<UnitKonversiView> {
    const row = await this.repo.muatRow(this.db, Number(idRaw));
    if (!row) {
      throw DomainError.notFound(
        `Konversi id ${idRaw} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return toKonversiView(row.konversi, row.dari, row.ke);
  }

  /** Buat konversi — unit ada, satu kategori UOM, pasangan belum terpakai. */
  async create(
    input: {
      idUnitDari: number;
      idUnitKe: number;
      faktor: number;
      status: string;
    },
    ctx: MutationContext,
  ): Promise<UnitKonversiView> {
    return this.uow.withTransaction(async (tx) => {
      const dari = await this.repo.assertUnit(tx, input.idUnitDari, "asal");
      const ke = await this.repo.assertUnit(tx, input.idUnitKe, "tujuan");
      this.assertSatuKategori(dari, ke);
      await this.assertPasanganBebas(tx, input.idUnitDari, input.idUnitKe);

      const row = await this.repo.insert(tx, {
        entityId: newEntityId(),
        idUnitDari: input.idUnitDari,
        idUnitKe: input.idUnitKe,
        faktor: input.faktor.toFixed(6),
        status: input.status as KonversiRow["status"],
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_unit_konversi",
          entityId: String(row.id),
          action: "create",
          afterValue: {
            dari: dari.kode,
            ke: ke.kode,
            faktor: row.faktor,
          },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      return toKonversiView(row, dari, ke);
    });
  }

  /** Ubah konversi — versi wajib cocok (409 INV-017); pasangan boleh diubah. */
  async update(
    idRaw: string,
    input: {
      idUnitDari?: number;
      idUnitKe?: number;
      faktor?: number;
      status?: string;
      version: number;
    },
    ctx: MutationContext,
  ): Promise<UnitKonversiView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const cur = await this.repo.muatRow(tx, id);
      if (!cur) {
        throw DomainError.notFound(
          `Konversi id ${id} tidak ditemukan.`,
          KODE_ERROR_INV.TIDAK_DITEMUKAN,
        );
      }
      if (cur.konversi.version !== input.version) {
        throw DomainError.conflict(
          `Versi konversi tidak cocok (server ${cur.konversi.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      const idDari = input.idUnitDari ?? cur.konversi.idUnitDari;
      const idKe = input.idUnitKe ?? cur.konversi.idUnitKe;
      const dari = await this.repo.assertUnit(tx, idDari, "asal");
      const ke = await this.repo.assertUnit(tx, idKe, "tujuan");
      this.assertSatuKategori(dari, ke);
      await this.assertPasanganBebas(tx, idDari, idKe, id);

      // Optimistic locking atomik (STD-07): predicate version di WHERE —
      // update konkuren yang kalah balapan → 0 baris → 409 INV-017.
      const updated = await this.repo.update(tx, id, input.version, {
        idUnitDari: idDari,
        idUnitKe: idKe,
        faktor: input.faktor != null ? input.faktor.toFixed(6) : cur.konversi.faktor,
        status: (input.status ?? cur.konversi.status) as KonversiRow["status"],
        version: cur.konversi.version + 1,
        updatedAt: new Date(),
      });
      if (!updated) {
        throw DomainError.conflict(
          `Versi konversi tidak cocok (server ${cur.konversi.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_unit_konversi",
          entityId: String(id),
          action: "update",
          afterValue: { dari: dari.kode, ke: ke.kode, version: updated.version },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      return toKonversiView(updated, dari, ke);
    });
  }

  /** Hapus lunak — konversi tidak dirujuk transaksi, hapus selalu boleh. */
  async remove(idRaw: string, ctx: MutationContext): Promise<{ ok: true }> {
    const id = Number(idRaw);
    await this.uow.withTransaction(async (tx) => {
      const cur = await this.repo.muatRow(tx, id);
      if (!cur) {
        throw DomainError.notFound(
          `Konversi id ${id} tidak ditemukan.`,
          KODE_ERROR_INV.TIDAK_DITEMUKAN,
        );
      }
      await this.repo.hapusLunak(tx, id, { deletedAt: new Date(), updatedAt: new Date() });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_unit_konversi",
          entityId: String(id),
          action: "delete",
          beforeValue: { dari: cur.dari.kode, ke: cur.ke.kode },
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

  /** D-35 — konversi hanya dalam satu kategori UOM (kepatuhan service). */
  private assertSatuKategori(dari: UnitRow, ke: UnitRow): void {
    if (dari.kategoriUom !== ke.kategoriUom) {
      throw DomainError.unprocessable(
        `Konversi lintas kategori UOM tidak diizinkan (${dari.kode} = ${dari.kategoriUom}, ${ke.kode} = ${ke.kategoriUom}).`,
      );
    }
  }

  /**
   * D-34 — satu baris per pasangan: tolak bila (dari→ke) maupun arah
   * balik (ke→dari) sudah dipakai konversi hidup lain (tanpa diri sendiri).
   */
  private async assertPasanganBebas(
    tx: Tx,
    idDari: number,
    idKe: number,
    kecualiId?: number,
  ): Promise<void> {
    const dupe = await this.repo.cariPasanganTerpakai(tx, idDari, idKe, kecualiId);
    if (dupe) {
      throw DomainError.conflict(
        "Pasangan unit ini sudah punya konversi (arah balik dihitung otomatis dari faktor).",
      );
    }
  }
}
