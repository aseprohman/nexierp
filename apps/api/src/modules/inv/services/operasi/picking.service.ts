/**
 * Service Picking (patch 04 — A-02/D-25) — daftar kerja agregat per
 * `nomor_dokumen` + eksekusi multi-langkah.
 *
 * Picking TIDAK punya tabel sendiri (D-07/D-25): agregat dihitung dari
 * inv_gerakan_stok terbuka (bukan SELESAI/BATAL); semua gerakan satu nomor
 * berbagi `langkah/total_langkah` dan dimajukan BERSAMA lewat
 * POST /picking/{nomor}/langkah. Konfirmasi stok tetap di endpoint gerakan
 * dan hanya boleh pada langkah terakhir (guard INV-019 di GerakanService).
 *
 * - statusAgregat  = status dominan (mode() — paling banyak baris);
 * - namaLangkahAktif = label dari master jenis operasi (kode jejak D-26);
 *   jenis operasi tak dikenal → fallback "Tahap N" (list) / INV-020 (majukan);
 * - majukan: satu UoW — UPDATE semua gerakan nomor SET langkah = langkah+1
 *   + audit; ditolak bila sudah di langkah akhir (409 INV-019 dibalik).
 *
 * Gelombang 3 (SLIM): SEMUA query/rawSQL (CTE agregat, master jenis operasi,
 * UPDATE langkah) + mapper `toView` pindah ke PickingRepository
 * (`repositories/operasi/picking.repository.ts`) — service murni ORKESTRASI:
 * validasi domain → uow.withTransaction → repo + audit. Coupling ke
 * GerakanService DIPERTAHANKAN (detail picking = view gerakan).
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DB } from "@/core/database/database-tokens";
import { DomainError } from "@/core/common";
import { UnitOfWork, type Db } from "@/core/database/unit-of-work";
import { KODE_ERROR_INV, type PickingLangkahView } from "@nexierp/schemas";

import { GerakanService } from "@/modules/inv/services/operasi/gerakan.service";
import { PickingRepository } from "@/modules/inv/repositories/operasi/picking.repository";
import { mutationActor, type MutationContext } from "@/modules/inv/shared/inv.views";

@Injectable()
export class PickingService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly gerakan: GerakanService,
    private readonly repo: PickingRepository,
  ) {}

  /* -------------------------------------------------------------- */
  /* Baca                                                            */
  /* -------------------------------------------------------------- */

  /**
   * Daftar picking — agregat GROUP BY nomor_dokumen pada gerakan TERBUKA
   * (bukan SELESAI/BATAL); filter jenis/gudang/search/onlyTahapBelumAkhir.
   */
  async list(query: unknown) {
    return this.repo.list(this.db, query);
  }

  /** Detail picking — semua baris gerakan satu nomor (terbuka maupun final). */
  async get(nomorDokumen: string) {
    const rows = await this.repo.cariIdGerakanByNomor(this.db, nomorDokumen);
    if (rows.length === 0) {
      throw DomainError.notFound(
        `Picking ${nomorDokumen} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return await this.gerakan.viewsByIds(rows.map((r) => r.id));
  }

  /* -------------------------------------------------------------- */
  /* Majukan tahap (D-25)                                            */
  /* -------------------------------------------------------------- */

  /**
   * Majukan tahap picking — UPDATE SEMUA gerakan nomor SET langkah+1 (satu
   * UoW + audit). Ditolak: nomor tak ada (404), sudah final (409), sudah di
   * langkah akhir (409 INV-019 — konfirmasi stok saja), jenis operasi tak
   * dikenal (409 INV-020).
   */
  async majukanLangkah(nomorDokumen: string, ctx: MutationContext): Promise<PickingLangkahView> {
    return this.uow.withTransaction(async (tx) => {
      // PATCH 09 — langkah milik HEADER dokumen; satu UPDATE satu baris.
      const header = await this.repo.muatHeaderByNomor(tx, nomorDokumen);
      if (!header) {
        throw DomainError.notFound(
          `Picking ${nomorDokumen} tidak ditemukan.`,
          KODE_ERROR_INV.TIDAK_DITEMUKAN,
        );
      }
      if (header.status === "SELESAI" || header.status === "BATAL") {
        throw DomainError.conflict(
          `Picking ${nomorDokumen} sudah final — tidak bisa dimajukan (INV-012).`,
          KODE_ERROR_INV.GERAKAN_FINAL,
        );
      }
      const { langkah, totalLangkah } = header;
      if (langkah >= totalLangkah) {
        // INV-019 dibalik: bukan "belum selesai" melainkan "sudah langkah akhir".
        throw DomainError.conflict(
          `Picking ${nomorDokumen} sudah di langkah akhir (${langkah}/${totalLangkah}) — lanjutkan dengan konfirmasi stok (INV-019).`,
          KODE_ERROR_INV.LANGKAH_BELUM_SELESAI,
        );
      }
      const kodeOperasi = header.kodeJenisOperasi;
      if (!kodeOperasi) {
        throw DomainError.conflict(
          `Picking ${nomorDokumen} tanpa jenis operasi (kode null) — tidak bisa dimajukan (INV-020).`,
          KODE_ERROR_INV.JENIS_OPERASI_TIDAK_SAH,
        );
      }
      const jenisOperasiRow = await this.repo.muatIdJenisOperasi(tx, kodeOperasi);
      if (!jenisOperasiRow) {
        throw DomainError.conflict(
          `Jenis operasi '${kodeOperasi}' tidak dikenal (dihapus/arsip) — tidak bisa dimajukan (INV-020).`,
          KODE_ERROR_INV.JENIS_OPERASI_TIDAK_SAH,
        );
      }

      const sekarang = new Date();
      await this.repo.updateHeaderById(tx, header.id, {
        langkah: header.langkah + 1,
        version: header.version + 1,
        updatedAt: sekarang,
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_gerakan_stok",
          entityId: nomorDokumen,
          action: "picking_majukan_langkah",
          afterValue: {
            nomor: nomorDokumen,
            langkah_dari: langkah,
            langkah_ke: langkah + 1,
            total_langkah: totalLangkah,
          },
          actor: mutationActor(ctx),
        },
      ]);

      // Susun view agregat pasca-update (dalam tx yang sama) — agregasi atas
      // baris TERBUKA saja (konsisten daftar picking).
      const mentah = await this.repo.agregatNomorTerbuka(tx, nomorDokumen);
      const jenisOperasiMap = await this.repo.muatJenisOperasi(tx);
      return this.repo.toView(mentah!, jenisOperasiMap);
    });
  }
}
