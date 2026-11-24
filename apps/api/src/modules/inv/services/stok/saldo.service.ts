/**
 * Service Saldo Stok (INV-F13/F14) — READMODEL inv_saldo_stok + ATP.
 *
 * - list: baca READMODEL (dibangun recompute; soft-delete aman — recompute
 *   hanya menulis baris hidup);
 * - recompute: full rebuild TRUNCATE + INSERT dari gerakan SELESAI via
 *   recomputeSaldoStok (FUNGSI BERSAMA seed & endpoint — satu-satunya jalur
 *   TRUNCATE sah di modul INV) dari
 *   `@/modules/inv/repositories/stok/recompute-saldo.repository`;
 * - atp: jawaban ketersediaan sesuai CFG-INV-13 (ON_HAND / ATP_KETAT /
 *   ATP_KETAT_BUFFER) — buffer = stok_minimum produk; produk tanpa jejak
 *   stok (jasa) → selaluTersedia=true (INV-BR14: tidak pernah melebihi
 *   fisik − terjadwal).
 *
 * Query/alias/mapper baris DIPEGANG SaldoRepository
 * (`@/modules/inv/repositories/stok/saldo.repository`) — service tetap
 * pemilik validasi filter, transaksi recompute, dan baca CFG-INV-13
 * (mode ATP) yang diteruskan ke mapper petakanAtp.
 */
import { Inject, Injectable } from "@nestjs/common";

import { DB } from "@/core/database/database-tokens";
import { ModuleConfigService } from "@/core/config";
import { DomainError, PageRequest } from "@/core/common";
import { UnitOfWork, type Db } from "@/core/database/unit-of-work";
import {
  type AtpItemView,
  type SaldoRecomputeView,
} from "@nexierp/schemas";

import { SaldoRepository, petakanAtp, type ModeAtp } from "@/modules/inv/repositories/stok/saldo.repository";
import { recomputeSaldoStok } from "@/modules/inv/repositories/stok/recompute-saldo.repository";
import { parseIdCsv } from "@/modules/inv/shared/inv.views";

@Injectable()
export class SaldoService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly config: ModuleConfigService,
    private readonly repo: SaldoRepository,
  ) {}

  /** Daftar saldo — filter lokasi/produk/gudang/onlyBelowMin + search. */
  async list(query: unknown) {
    const req = PageRequest.fromQuery(query);
    const idLokasi = req.filters["idLokasi"] ? Number(req.filters["idLokasi"]) : undefined;
    const idProduk = req.filters["idProduk"] ? Number(req.filters["idProduk"]) : undefined;
    const idGudang = req.filters["idGudang"] ? Number(req.filters["idGudang"]) : undefined;
    const onlyBelowMin = req.filters["onlyBelowMin"] === "true";
    const search = req.filters["search"] || undefined;
    return this.repo.listSaldo(this.db, { idLokasi, idProduk, idGudang, onlyBelowMin, search }, req);
  }

  /**
   * Recompute penuh inv_saldo_stok (opsi operasi) — TRUNCATE + rebuild dari
   * gerakan SELESAI via fungsi bersama seed & API. Aman dipanggil manual
   * untuk penyelarasan sweep harian. (Konteks hanya info — recompute
   * READMODEL tidak menulis audit bisnis.)
   */
  async recompute(_ctx?: unknown): Promise<SaldoRecomputeView> {
    const mulai = Date.now();
    const baris = await this.uow.withTransaction(async (tx) => recomputeSaldoStok(tx));
    return { barisDibangun: baris, durasiMs: Date.now() - mulai };
  }

  /**
   * Jawaban ATP (M22) — sesuai CFG-INV-13:
   *   ON_HAND          → qty on-hand fisik;
   *   ATP_KETAT        → on_hand − keluar terjadwal (qty_tersedia);
   *   ATP_KETAT_BUFFER → ATP ketat + buffer (stok_minimum produk).
   * Produk jejakStok=false (jasa) → selaluTersedia=true (INV-BR14).
   */
  async atp(produkIdsRaw: string | undefined): Promise<AtpItemView[]> {
    const produkIds = parseIdCsv(produkIdsRaw, "produkIds");
    if (produkIds.length === 0) {
      throw DomainError.validation([
        { field: "produkIds", message: "Wajib isi produkIds (mis. ?produkIds=1,2,3)." },
      ]);
    }
    if (produkIds.length > 200) {
      throw DomainError.validation([
        { field: "produkIds", message: "Maksimal 200 produk per query (atpQuerySchema)." },
      ]);
    }
    const mode = ((await this.config.getString("inventory", "CFG-INV-13", "ATP_KETAT")) ??
      "ATP_KETAT") as ModeAtp;

    const rows = await this.repo.listSaldoAtp(this.db, produkIds);
    return petakanAtp(rows, mode);
  }
}
