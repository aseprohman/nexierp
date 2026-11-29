/**
 * Service Atribut varian + Nilai Atribut (patch 03).
 * Atribut = definisi (WARNA/UKURAN/GRAVIR); nilai = nilai terkurasi per
 * atribut (partial unique per atribut di antara baris hidup).
 *
 * SLIM — semua query via AtributRepository
 * (`@/modules/inv/repositories/master/atribut.repository`, executor `Db | Tx`
 * diteruskan apa adanya: baca non-tx `this.db`, dalam UoW `tx`). Service
 * tinggal orkestrasi: validasi domain (kode unik, duplikat nilai, guard hapus),
 * `uow.withTransaction`, audit, entityId (`newEntityId`), bump versi (STD-07).
 * Mapper baris → view = `atributToView`/`nilaiAtributToView` dari repo.
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db } from "@/core/database/unit-of-work";
import { newEntityId } from "@/core/numbering";
import {
  KODE_ERROR_INV,
  type AtributView,
  type NilaiAtributView,
} from "@nexierp/schemas";

import type { MutationContext } from "@/modules/inv/shared/inv.views";
import {
  AtributRepository,
  atributToView,
  nilaiAtributToView,
  type AtributBaru,
  type AtributRow,
  type AtributUbahSet,
  type NilaiBaru,
  type NilaiRow,
  type NilaiUbahSet,
} from "@/modules/inv/repositories/master/atribut.repository";

@Injectable()
export class AtributService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: AtributRepository,
  ) {}

  /* ---------------- Atribut ---------------- */

  /** Daftar atribut — paginated. */
  async list(query: unknown) {
    return this.repo.list(this.db, query);
  }

  /** Detail atribut. */
  async get(idRaw: string): Promise<AtributView> {
    return atributToView(await this.repo.assertAtribut(this.db, Number(idRaw)));
  }

  /** Buat atribut — kode unik global. */
  async create(
    input: { kode: string; nama: string; tipeInput: string; status: string },
    ctx: MutationContext,
  ): Promise<AtributView> {
    return this.uow.withTransaction(async (tx) => {
      const dupe = await this.repo.cariByKode(tx, input.kode);
      if (dupe) throw DomainError.conflict(`Kode atribut '${input.kode}' sudah dipakai.`);
      const nilai: AtributBaru = {
        entityId: newEntityId(),
        kode: input.kode,
        nama: input.nama,
        tipeInput: input.tipeInput as AtributRow["tipeInput"],
        status: input.status as AtributRow["status"],
      };
      const row = await this.repo.insertAtribut(tx, nilai);
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_atribut",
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
      return atributToView(row);
    });
  }

  /** Ubah atribut — versi wajib cocok. */
  async update(
    idRaw: string,
    input: { nama?: string; tipeInput?: string; status?: string; version: number },
    ctx: MutationContext,
  ): Promise<AtributView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertAtribut(this.db, id);
      if (row.version !== input.version) {
        throw DomainError.conflict(
          `Versi atribut tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      // Optimistic locking atomik (STD-07): predicate version di WHERE —
      // update konkuren yang kalah balapan → 0 baris → 409 INV-017.
      const set: AtributUbahSet = {
        nama: input.nama ?? row.nama,
        tipeInput: (input.tipeInput ?? row.tipeInput) as AtributRow["tipeInput"],
        status: (input.status ?? row.status) as AtributRow["status"],
        version: row.version + 1,
        updatedAt: new Date(),
      };
      const updated = await this.repo.updateSetVersiHidup(tx, id, set, input.version);
      if (!updated) {
        throw DomainError.conflict(
          `Versi atribut tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_atribut",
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
      return atributToView(updated);
    });
  }

  /** Hapus lunak atribut — blokir bila masih punya nilai hidup. */
  async remove(idRaw: string, ctx: MutationContext): Promise<{ ok: true }> {
    const id = Number(idRaw);
    await this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertAtribut(this.db, id);
      const jumlahNilai = await this.repo.hitungNilaiHidup(tx, id);
      if (jumlahNilai > 0) {
        throw DomainError.conflict(
          "Atribut masih punya nilai terkurasi — hapus nilai dulu.",
          KODE_ERROR_INV.HAPUS_DIBLOKIR,
        );
      }
      await this.repo.softDeleteHidupById(tx, id, {
        deletedAt: new Date(),
        updatedAt: new Date(),
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_atribut",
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

  /* ---------------- Nilai atribut ---------------- */

  /** Daftar nilai satu atribut — urut urutan. */
  async listNilai(idRaw: string): Promise<NilaiAtributView[]> {
    const atribut = await this.repo.assertAtribut(this.db, Number(idRaw));
    const rows = await this.repo.listNilaiByAtribut(this.db, atribut.id);
    return rows.map((r) => nilaiAtributToView(r, atribut));
  }

  /** Tambah nilai atribut — (atribut, nilai) unik di antara baris hidup. */
  async createNilai(
    idRaw: string,
    input: { idInvAtribut?: number; nilai: string; urutan: number; status: string },
    ctx: MutationContext,
  ): Promise<NilaiAtributView> {
    const atribut = await this.repo.assertAtribut(this.db, Number(idRaw));
    return this.uow.withTransaction(async (tx) => {
      const dupe = await this.repo.cariNilaiDuplikat(tx, atribut.id, input.nilai);
      if (dupe) {
        throw DomainError.conflict(
          `Nilai '${input.nilai}' sudah ada pada atribut ${atribut.kode}.`,
        );
      }
      const nilai: NilaiBaru = {
        entityId: newEntityId(),
        idInvAtribut: atribut.id,
        nilai: input.nilai,
        urutan: input.urutan,
        status: input.status as NilaiRow["status"],
      };
      const row = await this.repo.insertNilai(tx, nilai);
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_nilai_atribut",
          entityId: String(row.id),
          action: "create",
          afterValue: { atribut: atribut.kode, nilai: row.nilai },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      return nilaiAtributToView(row, atribut);
    });
  }

  /** Ubah nilai atribut — versi wajib cocok. */
  async updateNilai(
    idRaw: string,
    input: { nilai?: string; urutan?: number; status?: string; version: number },
    ctx: MutationContext,
  ): Promise<NilaiAtributView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.findNilaiHidupById(tx, id);
      if (!row) {
        throw DomainError.notFound(
          `Nilai atribut id ${idRaw} tidak ditemukan.`,
          KODE_ERROR_INV.TIDAK_DITEMUKAN,
        );
      }
      if (row.version !== input.version) {
        throw DomainError.conflict(
          `Versi nilai atribut tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      const atribut = await this.repo.assertAtribut(this.db, row.idInvAtribut);
      // Optimistic locking atomik (STD-07): predicate version di WHERE —
      // update konkuren yang kalah balapan → 0 baris → 409 INV-017.
      const set: NilaiUbahSet = {
        nilai: input.nilai ?? row.nilai,
        urutan: input.urutan ?? row.urutan,
        status: (input.status ?? row.status) as NilaiRow["status"],
        version: row.version + 1,
        updatedAt: new Date(),
      };
      const updated = await this.repo.updateNilaiSetVersiHidup(tx, id, set, input.version);
      if (!updated) {
        throw DomainError.conflict(
          `Versi nilai atribut tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_nilai_atribut",
          entityId: String(id),
          action: "update",
          afterValue: { nilai: updated.nilai, version: updated.version },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      return nilaiAtributToView(updated, atribut);
    });
  }

  /** Hapus lunak nilai atribut — blokir bila dipakai varian (junction hidup). */
  async removeNilai(idRaw: string, ctx: MutationContext): Promise<{ ok: true }> {
    const id = Number(idRaw);
    await this.uow.withTransaction(async (tx) => {
      const row = await this.repo.findNilaiHidupById(tx, id);
      if (!row) {
        throw DomainError.notFound(
          `Nilai atribut id ${idRaw} tidak ditemukan.`,
          KODE_ERROR_INV.TIDAK_DITEMUKAN,
        );
      }
      const dipakai = await this.repo.hitungPemakaianNilai(tx, id);
      if (dipakai > 0) {
        throw DomainError.conflict(
          "Nilai atribut masih dipakai varian — tidak bisa dihapus.",
          KODE_ERROR_INV.HAPUS_DIBLOKIR,
        );
      }
      await this.repo.softDeleteNilaiHidupById(tx, id, {
        deletedAt: new Date(),
        updatedAt: new Date(),
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_nilai_atribut",
          entityId: String(id),
          action: "delete",
          beforeValue: { nilai: row.nilai },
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
