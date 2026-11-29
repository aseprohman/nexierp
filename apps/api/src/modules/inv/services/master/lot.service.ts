/**
 * Service Lot/Serial (INV-F07) — identitas lot dengan saldo per lot dari
 * READMODEL inv_saldo_stok (FEFO index di DDL). Lot dibuat manual via POST
 * atau mengalir dari penerimaan.
 *
 * Query (subquery saldo readmodel) & mapping baris→view hidup di
 * LotRepository (gelombang 3 refactor modul inv — service SLIM orkestrasi).
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db } from "@/core/database/unit-of-work";
import { newEntityId } from "@/core/numbering";
import { KODE_ERROR_INV, type LotSerialView } from "@nexierp/schemas";

import {
  LotRepository,
  toLotView,
} from "@/modules/inv/repositories/master/lot.repository";
import { type MutationContext } from "@/modules/inv/shared/inv.views";

@Injectable()
export class LotService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: LotRepository,
  ) {}

  /** Daftar lot — paginated + filter produk/status + search kode. */
  async list(query: unknown) {
    return this.repo.list(this.db, query);
  }

  /** Detail lot — 404 INV-018. */
  async get(idRaw: string): Promise<LotSerialView> {
    const row = await this.repo.muatDetail(this.db, Number(idRaw));
    if (!row) {
      throw DomainError.notFound(
        `Lot id ${idRaw} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return toLotView(row.lot, row.kodeProduk, row.namaProduk, row.saldoOnHand);
  }

  /** Buat lot manual — kedaluwarsa wajib > prodiksi (schemas + CHECK DB). */
  async create(
    input: {
      idInvProduk: number;
      kode: string;
      /** Barcode lot (patch 06 — D-36); duplikat hidup ditolak 409. */
      barcode?: string | null;
      tanggalProdiksi?: string | null;
      tanggalKedaluwarsa?: string | null;
    },
    ctx: MutationContext,
  ): Promise<LotSerialView> {
    return this.uow.withTransaction(async (tx) => {
      const produk = await this.repo.muatProduk(tx, input.idInvProduk);
      if (!produk) {
        throw DomainError.notFound(
          `Produk id ${input.idInvProduk} tidak ditemukan.`,
          KODE_ERROR_INV.TIDAK_DITEMUKAN,
        );
      }
      const dupe = await this.repo.cariDupeKode(tx, produk.id, input.kode);
      if (dupe) {
        throw DomainError.conflict(`Lot '${input.kode}' sudah ada untuk produk ${produk.kodeProduk}.`);
      }
      // Barcode lot unik di antara lot hidup (uq_inv_lot_serial_barcode).
      if (input.barcode) {
        const dupeBc = await this.repo.cariDupeBarcode(tx, input.barcode);
        if (dupeBc) {
          throw DomainError.conflict(
            `Barcode '${input.barcode}' sudah dipakai lot lain (INV-015).`,
            KODE_ERROR_INV.BARCODE_TIDAK_COCOK,
          );
        }
      }
      const row = await this.repo.insert(tx, {
        entityId: newEntityId(),
        idInvProduk: produk.id,
        kode: input.kode,
        barcode: input.barcode ?? null,
        tanggalProdiksi: input.tanggalProdiksi ? new Date(input.tanggalProdiksi) : null,
        tanggalKedaluwarsa: input.tanggalKedaluwarsa ? new Date(input.tanggalKedaluwarsa) : null,
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_lot_serial",
          entityId: String(row.id),
          action: "create",
          afterValue: { kode: row.kode, produk: produk.kodeProduk },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      return toLotView(row, produk.kodeProduk, produk.nama, 0);
    });
  }
}
