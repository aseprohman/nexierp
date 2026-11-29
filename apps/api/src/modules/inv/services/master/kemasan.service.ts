/**
 * Service Kemasan (patch 04 — P1 #10) — kemasan jual per produk (DUS-12
 * berisi 12) untuk pemindaian barcode → produk × qty_isi (F15).
 *
 * Aturan:
 *  - soft delete semua query; barcode partial-unique (pakai ulang setelah
 *    hapus — uq_inv_kemasan_barcode WHERE deleted_at IS NULL);
 *  - kode unik global (uq_inv_kemasan_kode); qty_isi > 0 (CHECK DB);
 *  - optimistic locking `version` (STD-07) — beda → 409 INV-017;
 *  - mutasi di UnitOfWork.withTransaction + AuditService.append.
 *
 * SLIM — semua query via KemasanRepository
 * (`@/modules/inv/repositories/master/kemasan.repository`, executor `Db | Tx`
 * diteruskan apa adanya: baca non-tx `this.db`, dalam UoW `tx`). Service
 * tinggal orkestrasi: validasi domain (kode/barcode unik, produk referensi),
 * `uow.withTransaction`, audit, entityId (`newEntityId`), bump versi (STD-07).
 * Mapper baris → view = `kemasanToView` dari repo (lookup barcode →
 * `cariBarcodeView`); error 404 INV-015 BARCODE_TIDAK_COCOK tetap dilempar
 * di sini.
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db } from "@/core/database/unit-of-work";
import { newEntityId } from "@/core/numbering";
import {
  KODE_ERROR_INV,
  type KemasanView,
  type ProdukLookupView,
} from "@nexierp/schemas";

import type { MutationContext } from "@/modules/inv/shared/inv.views";
import {
  KemasanRepository,
  type KemasanBaru,
  type KemasanRow,
  type KemasanUbahSet,
} from "@/modules/inv/repositories/master/kemasan.repository";

@Injectable()
export class KemasanService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: KemasanRepository,
  ) {}

  /* -------------------------------------------------------------- */
  /* Baca                                                            */
  /* -------------------------------------------------------------- */

  /** Daftar kemasan — filter produk/status + search kode/nama/barcode. */
  async list(query: unknown) {
    return this.repo.list(this.db, query);
  }

  /** Detail kemasan — 404 INV-018. */
  async get(idRaw: string): Promise<KemasanView> {
    const id = Number(idRaw);
    const view = await this.repo.muatViewHidupById(this.db, id);
    if (!view) {
      throw DomainError.notFound(
        `Kemasan id ${idRaw} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return view;
  }

  /**
   * Lookup barcode (scanner F15) — barcode kemasan → { kemasan, produk,
   * qtyIsi }; produk memakai produkLookupViewSchema (ringkas picker).
   * Barcode tak terdaftar → 404 INV-015 BARCODE_TIDAK_COCOK.
   */
  async lookup(barcode: string): Promise<{
    kemasan: KemasanView;
    produk: ProdukLookupView;
    qtyIsi: number;
  }> {
    const hasil = await this.repo.cariBarcodeView(this.db, barcode);
    if (!hasil) {
      throw DomainError.notFound(
        `Barcode '${barcode}' tidak cocok dengan kemasan manapun.`,
        KODE_ERROR_INV.BARCODE_TIDAK_COCOK,
      );
    }
    return hasil;
  }

  /* -------------------------------------------------------------- */
  /* Tulis                                                           */
  /* -------------------------------------------------------------- */

  /** Buat kemasan — kode unik + barcode unik di antara baris hidup. */
  async create(
    input: {
      idInvProduk: number;
      kode: string;
      nama: string;
      barcode?: string | null;
      idInvUnitUkur: number;
      qtyIsi: number;
      status: string;
    },
    ctx: MutationContext,
  ): Promise<KemasanView> {
    return this.uow.withTransaction(async (tx) => {
      await this.repo.assertProdukAda(tx, input.idInvProduk);
      await this.repo.assertKodeBebas(tx, input.kode);
      if (input.barcode) await this.repo.assertBarcodeBebas(tx, input.barcode);
      const nilai: KemasanBaru = {
        entityId: newEntityId(),
        idInvProduk: input.idInvProduk,
        kode: input.kode,
        nama: input.nama,
        barcode: input.barcode ?? null,
        idInvUnitUkur: input.idInvUnitUkur,
        qtyIsi: input.qtyIsi,
        status: input.status as KemasanRow["status"],
      };
      const row = await this.repo.insertKemasan(tx, nilai);
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_kemasan",
          entityId: String(row.id),
          action: "create",
          afterValue: { kode: row.kode, produk: input.idInvProduk, qty_isi: row.qtyIsi },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      return await this.repo.muatViewBaris(tx, row.id);
    });
  }

  /** Ubah kemasan — versi wajib cocok (409 INV-017). */
  async update(
    idRaw: string,
    input: {
      idInvProduk?: number;
      kode?: string;
      nama?: string;
      barcode?: string | null;
      idInvUnitUkur?: number;
      qtyIsi?: number;
      status?: string;
      version: number;
    },
    ctx: MutationContext,
  ): Promise<KemasanView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertKemasan(tx, id);
      if (row.version !== input.version) {
        throw DomainError.conflict(
          `Versi kemasan tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      if (input.kode != null && input.kode !== row.kode) {
        await this.repo.assertKodeBebas(tx, input.kode, id);
      }
      if (input.barcode != null && input.barcode !== "" && input.barcode !== row.barcode) {
        await this.repo.assertBarcodeBebas(tx, input.barcode, id);
      }
      // Optimistic locking atomik (STD-07): predicate version di WHERE —
      // update konkuren yang kalah balapan → 0 baris → 409 INV-017.
      const set: KemasanUbahSet = {
        idInvProduk: input.idInvProduk ?? row.idInvProduk,
        kode: input.kode ?? row.kode,
        nama: input.nama ?? row.nama,
        barcode: input.barcode !== undefined ? (input.barcode || null) : row.barcode,
        idInvUnitUkur: input.idInvUnitUkur ?? row.idInvUnitUkur,
        qtyIsi: input.qtyIsi ?? row.qtyIsi,
        status: (input.status ?? row.status) as KemasanRow["status"],
        version: row.version + 1,
        updatedAt: new Date(),
      };
      const ubah = await this.repo.updateSetVersiHidup(tx, id, set, input.version);
      if (!ubah) {
        throw DomainError.conflict(
          `Versi kemasan tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_kemasan",
          entityId: String(id),
          action: "update",
          beforeValue: { kode: row.kode, version: row.version },
          afterValue: { kode: input.kode ?? row.kode, version: row.version + 1 },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      return await this.repo.muatViewBaris(tx, id);
    });
  }

  /** Hapus lunak — kemasan tidak direferensikan gerakan (aman). */
  async remove(idRaw: string, ctx: MutationContext): Promise<{ ok: true }> {
    const id = Number(idRaw);
    await this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertKemasan(tx, id);
      await this.repo.softDeleteHidupById(tx, id, {
        deletedAt: new Date(),
        updatedAt: new Date(),
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_kemasan",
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
