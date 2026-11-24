/**
 * Service PEMAKAIAN modul AI — JANTUNG MODUL: pencatatan ledger biaya
 * panggilan LLM (append-only) + daftar + rekap bulanan (KPI budget).
 *
 * `catat(input, ctx)` — dipanggil tiap 1 task LLM selesai (endpoint
 * /pemakaian/catat ATAU LlmService internal):
 *  (1) muat model (AKTIF else 422 AI-010) + provider (AKTIF else 422
 *      AI-005; baris absen → 404 AI-004);
 *  (2) muat baris harga model → `pilihHargaBerlakuAi(rows, tanggalIso)`
 *      (tanggal dari waktu pencatatan); kosong → 422 AI-009 (BERHASIL) /
 *      fallback baris harga terakhir (GAGAL; tanpa baris harga sama sekali
 *      → null = pemanggil mengabaikan pencatatan);
 *  (3) faktor markup = CFG-AI-01 `{faktorMarkup}` (fallback 3);
 *  (4) biaya = `hitungBiayaPemakaianAi` (schemas — satu sumber FE & BE);
 *      hasil GAGAL → semua token 0 & biaya 0;
 *  (5) in-tx: insert ai_pemakaian (entity_id randomUUID, snapshot
 *      harga+faktor+mata_uang) + audit;
 *  (6) kembalikan PemakaianAiView (TANPA kolom token & tanpa snapshot
 *      harga — keputusan pemilik 2026-11-23).
 *
 * `rekap()` — RekapAiView bulan kalendar berjalan: repo agregat SQL
 * (SUM biaya per model bulan ini + total per model; SUM+COUNT per sumber
 * bulan ini; total bulan & keseluruhan), service melengkapi budget per
 * model + `realisasiBudgetAi` + `lewatAmbang` (>= ambang CFG-AI-02
 * `{ambangAlert}` fallback 80) + mataUang (dari model pertama; semua USD).
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import {
  PageRequest,
  zodIssueToFieldIssue,
  type Page,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import { newEntityId } from "@/core/numbering";
import {
  hitungBiayaPemakaianAi,
  MODULE_KEY_AI,
  PARAM_AI_CFG,
  pembulatan4,
  realisasiBudgetAi,
  type PemakaianAiCatat,
  type PemakaianAiView,
  type RekapPemakaianAiView,
} from "@nexierp/schemas";

import {
  errHargaTidakAda,
  errModelTidakAktif,
  errParamTidakSah,
  errProviderTidakAktif,
  errTidakDitemukan,
} from "@/modules/ai/domain/errors";
import { resolusiHargaUntukCatatan } from "@/modules/ai/domain/kalkulasi";
import {
  PemakaianRepository,
  type PemakaianFilter,
  type RekapPerModelRow,
} from "@/modules/ai/repositories/pemakaian.repository";
import { ModelRepository } from "@/modules/ai/repositories/model.repository";
import { ProviderRepository } from "@/modules/ai/repositories/provider.repository";
import {
  mutationActor,
  tanggalIsoDariWaktu,
  type MutationContext,
} from "@/modules/ai/shared/views";
import { ModuleConfigService } from "@/core/config/services/module-config.service";
import {
  DEFAULT_AMBANG_ALERT,
  DEFAULT_FAKTOR_MARKUP,
  pemakaianAiFilterSchema,
  type AmbangAlertCfg,
  type FaktorMarkupCfg,
} from "@/modules/ai/types/pemakaian-types";

@Injectable()
export class PemakaianService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly config: ModuleConfigService,
    private readonly repo: PemakaianRepository,
    private readonly modelRepo: ModelRepository,
    private readonly providerRepo: ProviderRepository,
  ) {}

  /* ================================================================ */
  /* Catat — inti ledger                                              */
  /* ================================================================ */

  /**
   * Catat pemakaian satu task LLM selesai — lihat header. `null` hanya
   * mungkin utk hasil GAGAL pada model TANPA satu pun baris harga (FK
   * id_ai_model_harga NOT NULL — tidak ada yang bisa ditaut; pemanggil
   * internal mengabaikan).
   */
  async catat(
    input: PemakaianAiCatat,
    ctx: MutationContext,
  ): Promise<PemakaianAiView | null> {
    // (1) model + provider — keduanya wajib hidup & aktif.
    const model = await this.modelRepo.muatRow(this.db, input.idAiModel);
    if (!model) {
      throw errTidakDitemukan(
        `Model id ${input.idAiModel} tidak ditemukan (AI-004).`,
      );
    }
    if (model.status !== "AKTIF") {
      throw errModelTidakAktif(
        `Model "${model.kode}" berstatus ${model.status} — aktifkan model dulu (AI-010).`,
      );
    }
    const provider = await this.providerRepo.muatRow(this.db, model.idAiProvider);
    if (!provider) {
      throw errTidakDitemukan(
        `Provider id ${model.idAiProvider} tidak ditemukan (AI-004).`,
      );
    }
    if (provider.status !== "AKTIF") {
      throw errProviderTidakAktif(
        `Provider "${provider.kode}" berstatus ${provider.status} — aktifkan konfigurasi provider dulu (AI-005).`,
      );
    }

    // (2) harga berlaku — tanggal dari waktu pencatatan (sekarang).
    const waktu = new Date();
    const tanggalIso = tanggalIsoDariWaktu(waktu);
    const rowsHarga = await this.modelRepo.rowsHargaModel(this.db, model.id);
    const gagal = input.hasil === "GAGAL";
    let harga = resolusiHargaUntukCatatan(rowsHarga, tanggalIso);
    if (!harga && gagal) {
      // GAGAL tanpa harga berlaku — snapshot tetap ditulis dgn baris
      // harga TERAKHIR model (biaya 0; FK id_ai_model_harga NOT NULL).
      harga = rowsHarga[0] ?? null;
    }
    if (!harga) {
      if (!gagal) {
        throw errHargaTidakAda(
          `Model "${model.kode}" belum punya harga berlaku untuk tanggal ${tanggalIso} — tambah baris harga dulu (AI-009).`,
        );
      }
      // GAGAL tanpa satu pun baris harga — FK harga NOT NULL, abaikan.
      return null;
    }

    // (3) faktor markup CFG-AI-01 + (4) kalkulasi biaya (satu sumber schemas).
    const faktor = await this.faktorMarkup();
    const token = gagal
      ? { tokenInput: 0, tokenCache: 0, tokenCacheTulis: 0, tokenOutput: 0 }
      : {
          tokenInput: input.tokenInput,
          tokenCache: input.tokenCache,
          tokenCacheTulis: input.tokenCacheTulis,
          tokenOutput: input.tokenOutput,
        };
    const { biayaDasar, biaya } =
      !gagal
        ? hitungBiayaPemakaianAi({
            ...token,
            hargaInput1m: harga.hargaInput1m,
            hargaCache1m: harga.hargaCache1m,
            hargaCacheTulis1m: harga.hargaCacheTulis1m,
            hargaOutput1m: harga.hargaOutput1m,
            faktorMarkup: faktor,
          })
        : { biayaDasar: 0, biaya: 0 };

    // (5) insert ledger + audit dalam SATU transaksi.
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.insertBaris(tx, {
        entityId: newEntityId(),
        idAiProvider: provider.id,
        idAiModel: model.id,
        idAiModelHarga: harga.idHarga,
        hargaInput1m: harga.hargaInput1m.toFixed(6),
        hargaCache1m: harga.hargaCache1m.toFixed(6),
        hargaCacheTulis1m: harga.hargaCacheTulis1m.toFixed(6),
        hargaOutput1m: harga.hargaOutput1m.toFixed(6),
        faktorMarkup: faktor.toFixed(2),
        mataUang: model.mataUang,
        ...token,
        biayaDasar: pembulatan4(biayaDasar).toFixed(4),
        biaya: pembulatan4(biaya).toFixed(4),
        hasil: input.hasil,
        sumber: input.sumber,
        entityIdSumber: input.entityIdSumber ?? null,
        durasiMs: input.durasiMs ?? null,
        waktu,
      });
      await this.audit.append(tx, [
        {
          moduleKey: MODULE_KEY_AI,
          entityType: "ai_pemakaian",
          entityId: String(row.id),
          action: "create",
          beforeValue: null,
          afterValue: {
            providerKode: provider.kode,
            modelKode: model.kode,
            biaya: pembulatan4(biaya),
            mataUang: model.mataUang,
            hasil: row.hasil,
            sumber: row.sumber,
            // Token TIDAK dicatat audit (internal; API juga tidak mengekspos).
          },
          actor: mutationActor(ctx),
        },
      ]);
      // (6) view via repo (join provider+model — tanpa token/snapshot).
      const view = await this.repo.muatView(tx, row.id);
      if (!view) {
        throw errHargaTidakAda(
          `Baris pemakaian id ${row.id} tidak terbaca setelah insert (AI-009).`,
        );
      }
      return view;
    });
  }

  /* ================================================================ */
  /* Baca — list paged + rekap bulanan                                */
  /* ================================================================ */

  /** List paged pemakaian (filter idAiModel/sumber/hasil/rentang waktu). */
  async daftar(query: unknown): Promise<Page<PemakaianAiView>> {
    const req = PageRequest.fromQuery(query);
    const filter = pemakaianAiFilterSchema.safeParse(req.filters);
    if (!filter.success) {
      throw errParamTidakSah(
        "Filter list pemakaian tidak sah (AI-002).",
        filter.error.issues.map(zodIssueToFieldIssue),
      );
    }
    const f: PemakaianFilter = { ...filter.data };
    return this.repo.daftar(this.db, req, f);
  }

  /** Rekap bulan kalendar berjalan (KPI budget + ambang alert). */
  async rekap(): Promise<RekapPemakaianAiView> {
    const ambang = await this.ambangAlert();
    const [agregat, total] = await Promise.all([
      this.repo.rekap(this.db),
      this.repo.totalBulanDanKeseluruhan(this.db),
    ]);

    const perModel = agregat.perModel.map((r: RekapPerModelRow) => {
      const budget = r.budgetBulanan == null ? null : Number(r.budgetBulanan);
      const biayaBulanIni = Number(r.biayaBulanIni);
      const realisasi = realisasiBudgetAi(biayaBulanIni, budget);
      return {
        modelKode: r.modelKode,
        modelNama: r.modelNama,
        providerKode: r.providerKode,
        providerNama: r.providerNama,
        biayaBulanIni,
        biayaTotal: Number(r.biayaTotal),
        budgetBulanan: budget,
        realisasiPersen: realisasi == null ? null : pembulatan4(realisasi),
        lewatAmbang: realisasi != null && realisasi >= ambang,
      };
    });

    return {
      bulan: agregat.bulan || new Date().toISOString().slice(0, 7),
      // Mata uang dari model pertama (semua USD secara konvensi seed —
      // budget & harga vendor ber-denominasi USD).
      mataUang: agregat.perModel[0]?.mataUang ?? "USD",
      totalBiayaBulanIni: total.totalBulanIni,
      totalBiaya: total.totalKeseluruhan,
      ambangAlert: ambang,
      perModel,
      perSumber: agregat.perSumber.map((r) => ({
        sumber: r.sumber,
        biayaBulanIni: Number(r.biayaBulanIni),
        jumlahPanggilan: r.jumlahPanggilan,
      })),
    };
  }

  /* -------------------------------------------------------------- */
  /* Helper privat                                                   */
  /* -------------------------------------------------------------- */

  /** CFG-AI-01 — `{faktorMarkup}` fallback 3 (json core_module_configs). */
  private async faktorMarkup(exec: Db | Tx = this.db): Promise<number> {
    const cfg = await this.config.getJson<FaktorMarkupCfg>(
      MODULE_KEY_AI,
      PARAM_AI_CFG.FAKTOR_MARKUP,
      { faktorMarkup: DEFAULT_FAKTOR_MARKUP },
      exec,
    );
    const nilai = cfg?.faktorMarkup;
    return typeof nilai === "number" && Number.isFinite(nilai) && nilai > 0
      ? nilai
      : DEFAULT_FAKTOR_MARKUP;
  }

  /** CFG-AI-02 — `{ambangAlert}` fallback 80 (persen). */
  private async ambangAlert(exec: Db | Tx = this.db): Promise<number> {
    const cfg = await this.config.getJson<AmbangAlertCfg>(
      MODULE_KEY_AI,
      PARAM_AI_CFG.AMBANG_ALERT,
      { ambangAlert: DEFAULT_AMBANG_ALERT },
      exec,
    );
    const nilai = cfg?.ambangAlert;
    return typeof nilai === "number" && Number.isFinite(nilai) && nilai > 0
      ? nilai
      : DEFAULT_AMBANG_ALERT;
  }
}
