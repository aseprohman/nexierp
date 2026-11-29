/**
 * Service Jadwal Hitung (patch 04 — P1 #7) — penjadwalan cycle count per
 * gudang/lokasi. Eksekusi = generate DRAFT inv_penyesuaian_stok jenis
 * CYCLE_COUNT (count sheet: qty_sistem dari saldo, qty_hitung 0) — approval
 * tetap lewat alur penyesuaian biasa (SoD terjaga).
 *
 * Aturan:
 *  - soft delete semua query; kode unik global; CHECK hari 0..28 (DB);
 *  - jatuh tempo (frekuensi HARIAN/MINGGUAN/BULANAN/TRIWULAN vs
 *    terakhir_dibuat_pada): belum jatuh tempo → 409 INV-020 "belum jatuh tempo"
 *    (aturan murni `batasJatuhTempo` dari domain/jadwal-rules);
 *  - generate SATU UoW: draft ADJ (penomoran ADJ via NumberingService) +
 *    items (qty_sistem = qty_on_hand READMODEL, qty_hitung = 0, biaya dari
 *    harga_biaya produk, snapshot nama_produk) + set terakhir_dibuat_pada
 *    + audit; return PenyesuaianView.
 *
 * Query/alias/mapper baris DIPEGANG JadwalHitungRepository
 * (`@/modules/inv/repositories/operasi/jadwal-hitung.repository`) — service
 * tetap pemilik orkestrasi: validasi versi/jatuh tempo, penomoran, nilai
 * INSERT/UPDATE, audit, dan generate via PenyesuaianService. Transaksi
 * diteruskan ke repo (`tx`) agar repo + audit dalam SATU UoW.
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DB } from "@/core/database/database-tokens";
import { DomainError, PageRequest } from "@/core/common";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import { newEntityId, NumberingService } from "@/core/numbering";
import { KODE_ERROR_INV, type JadwalHitungView } from "@nexierp/schemas";

import { batasJatuhTempo } from "@/modules/inv/domain/jadwal-rules";
import { JadwalHitungRepository, type Frekuensi } from "@/modules/inv/repositories/operasi/jadwal-hitung.repository";
import { mutationActor, type MutationContext } from "@/modules/inv/shared/inv.views";
import { PenyesuaianService } from "@/modules/inv/services/operasi/penyesuaian.service";

@Injectable()
export class JadwalHitungService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly numbering: NumberingService,
    private readonly penyesuaian: PenyesuaianService,
    private readonly repo: JadwalHitungRepository,
  ) {}

  /* -------------------------------------------------------------- */
  /* Baca                                                            */
  /* -------------------------------------------------------------- */

  /** Daftar jadwal — filter gudang/aktif + search kode/nama. */
  async list(query: unknown) {
    const req = PageRequest.fromQuery(query);
    const idGudang = req.filters["idGudang"] ? Number(req.filters["idGudang"]) : undefined;
    const aktif = req.filters["aktif"] || undefined;
    const search = req.filters["search"] || undefined;
    return this.repo.listJadwal(this.db, { idGudang, aktif, search }, req);
  }

  /** Detail jadwal — 404 INV-018. */
  async get(idRaw: string): Promise<JadwalHitungView> {
    const id = Number(idRaw);
    const view = await this.repo.muatViewById(this.db, id);
    if (!view) {
      throw DomainError.notFound(
        `Jadwal hitung id ${idRaw} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return view;
  }

  /* -------------------------------------------------------------- */
  /* Tulis                                                           */
  /* -------------------------------------------------------------- */

  /** Buat jadwal — gudang wajib ada; lokasi opsional (NULL = semua gudang). */
  async create(
    input: {
      kode: string;
      nama: string;
      idInvGudang: number;
      idInvLokasiStok?: number | null;
      frekuensi: string;
      hariEksekusi: number;
      aktif: boolean;
    },
    ctx: MutationContext,
  ): Promise<JadwalHitungView> {
    return this.uow.withTransaction(async (tx) => {
      await this.repo.assertKodeBebas(tx, input.kode);
      const row = await this.repo.insertJadwal(tx, {
        entityId: newEntityId(),
        kode: input.kode,
        nama: input.nama,
        idInvGudang: input.idInvGudang,
        idInvLokasiStok: input.idInvLokasiStok ?? null,
        frekuensi: input.frekuensi as Frekuensi,
        hariEksekusi: input.hariEksekusi,
        aktif: input.aktif,
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_jadwal_hitung",
          entityId: String(row.id),
          action: "create",
          afterValue: { kode: row.kode, frekuensi: row.frekuensi, hari: row.hariEksekusi },
          actor: mutationActor(ctx),
        },
      ]);
      return await this.muatViewBaris(tx, row.id);
    });
  }

  /** Ubah jadwal — versi wajib cocok (409 INV-017). */
  async update(
    idRaw: string,
    input: {
      kode?: string;
      nama?: string;
      idInvGudang?: number;
      idInvLokasiStok?: number | null;
      frekuensi?: string;
      hariEksekusi?: number;
      aktif?: boolean;
      version: number;
    },
    ctx: MutationContext,
  ): Promise<JadwalHitungView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertAda(tx, id);
      if (row.version !== input.version) {
        throw DomainError.conflict(
          `Versi jadwal tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      if (input.kode != null && input.kode !== row.kode) {
        await this.repo.assertKodeBebas(tx, input.kode, id);
      }
      await this.repo.updateJadwalById(tx, id, {
        kode: input.kode ?? row.kode,
        nama: input.nama ?? row.nama,
        idInvGudang: input.idInvGudang ?? row.idInvGudang,
        idInvLokasiStok:
          input.idInvLokasiStok !== undefined ? input.idInvLokasiStok : row.idInvLokasiStok,
        frekuensi: (input.frekuensi ?? row.frekuensi) as Frekuensi,
        hariEksekusi: input.hariEksekusi ?? row.hariEksekusi,
        aktif: input.aktif ?? row.aktif,
        version: row.version + 1,
        updatedAt: new Date(),
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_jadwal_hitung",
          entityId: String(id),
          action: "update",
          beforeValue: { kode: row.kode, version: row.version },
          afterValue: { kode: input.kode ?? row.kode, version: row.version + 1 },
          actor: mutationActor(ctx),
        },
      ]);
      return await this.muatViewBaris(tx, id);
    });
  }

  /** Hapus lunak — jadwal tak direferensikan (aman). */
  async remove(idRaw: string, ctx: MutationContext): Promise<{ ok: true }> {
    const id = Number(idRaw);
    await this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertAda(tx, id);
      await this.repo.updateJadwalById(tx, id, { deletedAt: new Date(), updatedAt: new Date() });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_jadwal_hitung",
          entityId: String(id),
          action: "delete",
          beforeValue: { kode: row.kode },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
    });
    return { ok: true };
  }

  /* -------------------------------------------------------------- */
  /* Generate cycle count                                            */
  /* -------------------------------------------------------------- */

  /**
   * Generate draft CYCLE_COUNT bila jadwal jatuh tempo (aktif & due) —
   * satu UoW: draft ADJ + items dari inv_saldo_stok (qty_sistem, hitung 0)
   * + set terakhir_dibuat_pada + audit. Return PenyesuaianView.
   */
  async generate(idRaw: string, ctx: MutationContext): Promise<{ data: Awaited<ReturnType<PenyesuaianService["get"]>> }> {
    const id = Number(idRaw);
    let penyesuaianId: number | null = null;
    await this.uow.withTransaction(async (tx) => {
      const jadwal = await this.repo.assertAda(tx, id);
      if (!jadwal.aktif) {
        throw DomainError.conflict(
          `Jadwal ${jadwal.kode} nonaktif — aktifkan dulu sebelum generate (INV-020).`,
          KODE_ERROR_INV.JENIS_OPERASI_TIDAK_SAH,
        );
      }
      const sekarang = new Date();
      const batas = batasJatuhTempo(jadwal.frekuensi, jadwal.hariEksekusi, sekarang);
      const sudah = jadwal.terakhirDibuatPada;
      if (sudah && sudah >= batas) {
        throw DomainError.conflict(
          `Jadwal ${jadwal.kode} belum jatuh tempo (frekuensi ${jadwal.frekuensi}, hari ${jadwal.hariEksekusi}; terakhir dibuat ${sudah.toISOString()}, batas berikutnya ${batas.toISOString()}).`,
          KODE_ERROR_INV.JENIS_OPERASI_TIDAK_SAH,
        );
      }

      // Lingkup saldo: lokasi terpilih, atau SEMUA lokasi INTERNAL gudang.
      const lokasiIds = jadwal.idInvLokasiStok
        ? [jadwal.idInvLokasiStok]
        : (await this.repo.listLokasiInternalGudang(tx, jadwal.idInvGudang)).map((l) => l.id);
      if (lokasiIds.length === 0) {
        throw DomainError.conflict(
          `Jadwal ${jadwal.kode}: gudang tidak punya lokasi internal — tidak ada yang dihitung (INV-020).`,
          KODE_ERROR_INV.JENIS_OPERASI_TIDAK_SAH,
        );
      }

      // Items dari READMODEL saldo — qty_sistem = on-hand, qty_hitung = 0.
      const saldoRows = await this.repo.listSaldoLingkupHitung(tx, lokasiIds);
      if (saldoRows.length === 0) {
        throw DomainError.conflict(
          `Jadwal ${jadwal.kode}: tidak ada saldo pada lingkup hitung — tidak ada yang dihitung (INV-020).`,
          KODE_ERROR_INV.JENIS_OPERASI_TIDAK_SAH,
        );
      }

      const kode = await this.numbering.next(tx, "inventory", "ADJ", {
        prefix: "ADJ/{MMyy}",
        padding: 4,
      });
      const header = await this.repo.insertPenyesuaianHeader(tx, {
        entityId: newEntityId(),
        kode,
        jenis: "CYCLE_COUNT",
        status: "DRAFT",
        idInvGudang: jadwal.idInvGudang,
        tanggalDokumen: sekarang,
        idCoreUsersPenyusun: ctx.actor?.id && ctx.actor.id > 0 ? ctx.actor.id : null,
        alasan: `Cycle count dari jadwal ${jadwal.kode} (${jadwal.nama})`,
      });
      for (const s of saldoRows) {
        await this.repo.insertPenyesuaianItem(tx, {
          entityId: newEntityId(),
          idInvPenyesuaianStok: header.id,
          idInvProduk: s.idProduk,
          idInvLotSerial: s.idLot,
          idInvLokasiStok: s.idLokasi,
          idInvUnitUkur: s.idUnit,
          qtySistem: s.qtyOnHand,
          qtyHitung: 0,
          qtySelisih: -s.qtyOnHand,
          biayaSatuan: s.hargaBiaya,
          namaProduk: s.namaProduk,
        });
      }
      // Jejak generate + audit.
      await this.repo.updateJadwalById(tx, id, {
        terakhirDibuatPada: sekarang,
        version: jadwal.version + 1,
        updatedAt: sekarang,
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_jadwal_hitung",
          entityId: String(id),
          action: "generate",
          afterValue: {
            kode: jadwal.kode,
            penyesuaian: header.kode,
            items: saldoRows.length,
            batas: batas.toISOString(),
          },
          actor: mutationActor(ctx),
        },
      ]);
      penyesuaianId = header.id;
    });
    // Muat PenyesuaianView pasca-commit (get memakai this.db).
    const view = await this.penyesuaian.get(String(penyesuaianId));
    return { data: view };
  }

  /* -------------------------------------------------------------- */
  /* Internal                                                        */
  /* -------------------------------------------------------------- */

  /** Muat view pasca-tulis (insert/update) — 404 INV-018 bila tak ada. */
  private async muatViewBaris(exec: Db | Tx, id: number): Promise<JadwalHitungView> {
    const view = await this.repo.muatViewById(exec, id);
    if (!view) {
      throw DomainError.notFound(
        `Jadwal hitung id ${id} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return view;
  }
}
