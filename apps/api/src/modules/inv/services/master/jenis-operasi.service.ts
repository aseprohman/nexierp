/**
 * Service Jenis Operasi (patch 04 — P1 #8, D-26) — master alur operasi gudang:
 * formalkan prefix penomoran + jumlah langkah + lokasi default per jenis
 * (RCV/DLV/TRF/ADJ/SCR). Eksekusi multi-langkah hidup di kolom
 * `langkah/total_langkah` inv_gerakan_stok (D-25) — master ini hanya
 * definisi & label tahap.
 *
 * Aturan:
 *  - soft delete semua query (`deleted_at IS NULL`);
 *  - hapus diblokir bila masih dipakai gerakan (kode_jenis_operasi) — INV-002;
 *  - kode unik global (uq_inv_jenis_operasi_kode);
 *  - CHECK jumlah_langkah 1..3 + nama langkah wajib sesuai jumlah (DB);
 *  - optimistic locking `version` (STD-07) — beda → 409 INV-017;
 *  - mutasi di UnitOfWork.withTransaction + AuditService.append.
 *
 * Query (alias `jo_sumber`/`jo_tujuan`) & mapping baris→view hidup di
 * JenisOperasiRepository (gelombang 3 refactor modul inv — service SLIM
 * orkestrasi).
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import { newEntityId } from "@/core/numbering";
import { KODE_ERROR_INV, type JenisOperasiView } from "@nexierp/schemas";

import {
  JenisOperasiRepository,
  toJenisOperasiView,
  type JenisOperasiRow,
} from "@/modules/inv/repositories/master/jenis-operasi.repository";
import { type MutationContext } from "@/modules/inv/shared/inv.views";

@Injectable()
export class JenisOperasiService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: JenisOperasiRepository,
  ) {}

  /* -------------------------------------------------------------- */
  /* Baca                                                            */
  /* -------------------------------------------------------------- */

  /** Daftar jenis operasi — filter jenisGerakan/status + search kode/nama. */
  async list(query: unknown) {
    return this.repo.list(this.db, query);
  }

  /** Detail jenis operasi — 404 INV-018. */
  async get(idRaw: string): Promise<JenisOperasiView> {
    const row = await this.repo.muatDetail(this.db, Number(idRaw));
    if (!row) {
      throw DomainError.notFound(
        `Jenis operasi id ${idRaw} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return toJenisOperasiView(row.j, row.kodeSumber, row.kodeTujuan);
  }

  /* -------------------------------------------------------------- */
  /* Tulis                                                           */
  /* -------------------------------------------------------------- */

  /** Buat jenis operasi — kode unik; CHECK langkah ditakeover DB. */
  async create(
    input: {
      kode: string;
      nama: string;
      jenisGerakan: string;
      prefix: string;
      jumlahLangkah: number;
      namaLangkah1: string;
      namaLangkah2?: string | null;
      namaLangkah3?: string | null;
      idLokasiSumberDefault?: number | null;
      idLokasiTujuanDefault?: number | null;
      status: string;
    },
    ctx: MutationContext,
  ): Promise<JenisOperasiView> {
    return this.uow.withTransaction(async (tx) => {
      await this.assertKodeBebas(tx, input.kode);
      const row = await this.repo.insert(tx, {
        entityId: newEntityId(),
        kode: input.kode,
        nama: input.nama,
        jenisGerakan: input.jenisGerakan as JenisOperasiRow["jenisGerakan"],
        prefix: input.prefix,
        jumlahLangkah: input.jumlahLangkah,
        namaLangkah1: input.namaLangkah1,
        namaLangkah2: input.namaLangkah2 ?? null,
        namaLangkah3: input.namaLangkah3 ?? null,
        idLokasiSumberDefault: input.idLokasiSumberDefault ?? null,
        idLokasiTujuanDefault: input.idLokasiTujuanDefault ?? null,
        status: input.status as JenisOperasiRow["status"],
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_jenis_operasi",
          entityId: String(row.id),
          action: "create",
          afterValue: { kode: row.kode, jenis_gerakan: row.jenisGerakan, langkah: row.jumlahLangkah },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      return toJenisOperasiView(row, null, null);
    });
  }

  /** Ubah jenis operasi — versi wajib cocok (409 INV-017). */
  async update(
    idRaw: string,
    input: {
      kode?: string;
      nama?: string;
      jenisGerakan?: string;
      prefix?: string;
      jumlahLangkah?: number;
      namaLangkah1?: string;
      namaLangkah2?: string | null;
      namaLangkah3?: string | null;
      idLokasiSumberDefault?: number | null;
      idLokasiTujuanDefault?: number | null;
      status?: string;
      version: number;
    },
    ctx: MutationContext,
  ): Promise<JenisOperasiView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertAda(tx, id);
      if (row.version !== input.version) {
        throw DomainError.conflict(
          `Versi jenis operasi tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      if (input.kode != null && input.kode !== row.kode) {
        await this.assertKodeBebas(tx, input.kode, id);
      }
      // Optimistic locking atomik (STD-07): predicate version di WHERE —
      // update konkuren yang kalah balapan → 0 baris → 409 INV-017.
      const updated = await this.repo.update(tx, id, input.version, {
        kode: input.kode ?? row.kode,
        nama: input.nama ?? row.nama,
        jenisGerakan: (input.jenisGerakan ?? row.jenisGerakan) as JenisOperasiRow["jenisGerakan"],
        prefix: input.prefix ?? row.prefix,
        jumlahLangkah: input.jumlahLangkah ?? row.jumlahLangkah,
        namaLangkah1: input.namaLangkah1 ?? row.namaLangkah1,
        namaLangkah2: input.namaLangkah2 !== undefined ? input.namaLangkah2 : row.namaLangkah2,
        namaLangkah3: input.namaLangkah3 !== undefined ? input.namaLangkah3 : row.namaLangkah3,
        idLokasiSumberDefault:
          input.idLokasiSumberDefault !== undefined
            ? input.idLokasiSumberDefault
            : row.idLokasiSumberDefault,
        idLokasiTujuanDefault:
          input.idLokasiTujuanDefault !== undefined
            ? input.idLokasiTujuanDefault
            : row.idLokasiTujuanDefault,
        status: (input.status ?? row.status) as JenisOperasiRow["status"],
        version: row.version + 1,
        updatedAt: new Date(),
      });
      if (!updated) {
        throw DomainError.conflict(
          `Versi jenis operasi tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_jenis_operasi",
          entityId: String(id),
          action: "update",
          beforeValue: { kode: row.kode, version: row.version },
          afterValue: { kode: updated.kode, version: updated.version },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      const ref = await this.repo.kodeLokasiDefault(this.db, updated);
      return toJenisOperasiView(updated, ref.kodeSumber, ref.kodeTujuan);
    });
  }

  /** Hapus lunak — blokir bila masih dipakai gerakan (409 INV-002). */
  async remove(idRaw: string, ctx: MutationContext): Promise<{ ok: true }> {
    const id = Number(idRaw);
    await this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertAda(tx, id);
      const dipakai = await this.repo.hitungGerakanPakai(tx, row.kode);
      if (dipakai > 0) {
        throw DomainError.conflict(
          `Jenis operasi ${row.kode} masih dipakai ${dipakai} gerakan — tidak bisa dihapus, gunakan status NONAKTIF.`,
          KODE_ERROR_INV.HAPUS_DIBLOKIR,
        );
      }
      await this.repo.hapusLunak(tx, id, { deletedAt: new Date(), updatedAt: new Date() });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_jenis_operasi",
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
  /* Internal                                                        */
  /* -------------------------------------------------------------- */

  /** Kode unik di antara baris hidup — 409 duplikat. */
  private async assertKodeBebas(exec: Db | Tx, kode: string, kecualiId?: number) {
    const dupe = await this.repo.cariDupeKode(exec, kode, kecualiId);
    if (dupe) {
      throw DomainError.conflict(`Kode jenis operasi '${kode}' sudah dipakai.`);
    }
  }
}
