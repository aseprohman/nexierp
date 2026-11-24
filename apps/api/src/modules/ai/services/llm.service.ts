/**
 * LlmService — orkestrasi panggilan LLM (dipakai endpoint
 * POST /ai/pemakaian/panggil + facade lintas-modul AI_LLM_SERVICE utk
 * konsumen in-process seperti WA chatbot):
 *
 *  1. pre-check konfigurasi: model AKTIF (422 AI-010), provider AKTIF +
 *     base_url terisi (422 AI-005), API key terdekripsi (422 AI-006);
 *  2. pre-check budget: SUM biaya bulan berjalan model vs budgetBulanan —
 *     >= budget → 422 AI-008 (`cekatBudget` domain; budget null = tanpa
 *     batas);
 *  3. panggil adapter terdaftar (`pilihAdapterAi` — services TIDAK import
 *     integration/ langsung); vendor gagal → adapter melempar AI-007 (502);
 *  4. catat via PemakaianService (hasil BERHASIL; biaya = harga resmi ×
 *     CFG-AI-01) — vendor gagal → coba catat hasil GAGAL token 0 (abaikan
 *     bila model tak punya baris harga) lalu rethrow AI-007;
 *  5. respons TANPA token: `{teks, biaya, mataUang, durasiMs, modelKode}`.
 *
 * Ekstensi uji persona (keputusan pemilik 2026-11-24): input opsional
 * `reasoningEffort` (body `reasoning_effort` vendor openai-compatible) dan
 * respons opsional `toolJejak[]` (jejak tiap tool call — field opsional,
 * pemakai lama tidak berubah).
 */
import { Inject, Injectable } from "@nestjs/common";

import { DB } from "@/core/database/database-tokens";
import type { PemakaianAiPanggil, ToolJejakAi } from "@nexierp/schemas";
import type {
  LlmHasilVendor,
  LlmPesanVendor,
  LlmToolEksekusi,
} from "@/modules/ai/types/adapter-types";

import {
  errApiKeyTidakAda,
  errBudgetLebih,
  errModelTidakAktif,
  errProviderTidakAktif,
  errTidakDitemukan,
  errVendorGagal,
} from "@/modules/ai/domain/errors";
import { cekatBudget } from "@/modules/ai/domain/kalkulasi";
import { ModelRepository, type ModelRow } from "@/modules/ai/repositories/model.repository";
import { ProviderRepository } from "@/modules/ai/repositories/provider.repository";
import { PemakaianRepository } from "@/modules/ai/repositories/pemakaian.repository";
import { konteksVendorAi, pilihAdapterAi } from "@/modules/ai/shared/adapter.registry";
import type { MutationContext } from "@/modules/ai/shared/views";
import { KriptoService } from "@/modules/ai/services/kripto.service";
import { PemakaianService } from "@/modules/ai/services/pemakaian.service";
import { DEFAULT_MAX_TOKENS_VENDOR, SUMBER_PANGGILAN_API } from "@/modules/ai/types/pemakaian-types";
import type { Db } from "@/core/database/unit-of-work";

/** Respons panggilan — TANPA token (keputusan pemilik 2026-11-23). */
export interface HasilPanggilanLlm {
  teks: string;
  biaya: number;
  mataUang: string;
  durasiMs: number;
  modelKode: string;
  /** Token terakumulasi seluruh ronde (termasuk putaran tool-calls) —
   *  konsumen ledger lokal (mis. WA wa_llm_pemakaian) memakai ini. */
  tokenInput: number;
  tokenOutput: number;
  /**
   * Jejak tools per uji persona (playground — keputusan pemilik 2026-11-24):
   * diisi HANYA bila loop tools berjalan (≥1 tool call dieksekusi) — field
   * opsional, pemakai lama (endpoint /panggil, WA chatbot) tak terpengaruh.
   */
  toolJejak?: ToolJejakAi[];
}

/**
 * Input panggilan LLM — kontrak schema (@nexiererp/schemas) + opsi tool +
 * opsi thinking effort OPSIONAL (uji persona): hanya adapter OpenAI-
 * compatible yang memaketkan `reasoning_effort` ke body vendor; pemakai
 * lama tanpa field ini tak berubah.
 */
export type InputPanggilanLlm = PemakaianAiPanggil &
  LlmToolEksekusi & { reasoningEffort?: "low" | "high" };

@Injectable()
export class LlmService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly kripto: KriptoService,
    private readonly pemakaian: PemakaianService,
    private readonly modelRepo: ModelRepository,
    private readonly providerRepo: ProviderRepository,
    private readonly pemakaianRepo: PemakaianRepository,
  ) {}

  /**
   * Satu task LLM (satu putaran) — pre-check → vendor → catat. Sumber
   * pemakaian default "EKSPERIMEN" (endpoint); konsumen facade lintas-modul
   * memakai `lengkapiDenganSumber` (mis. "WA_CHATBOT" + entity_id_sumber).
   */
  async lengkapi(
    input: InputPanggilanLlm,
    ctx: MutationContext,
  ): Promise<HasilPanggilanLlm> {
    return this.lengkapiDenganSumber(input, ctx, {
      sumber: SUMBER_PANGGILAN_API,
      entityIdSumber: null,
    });
  }

  /**
   * Varian facade lintas-modul — sumber & entity_id_sumber dibawa pemanggil
   * (pola PGW Tier B): WA chatbot mengirim sumber "WA_CHATBOT" +
   * entity_id pesan/percakapan. Kontrak respons sama dengan `lengkapi`.
   */
  async lengkapiDenganSumber(
    input: InputPanggilanLlm,
    ctx: MutationContext,
    sumber: { sumber: string; entityIdSumber: string | null },
  ): Promise<HasilPanggilanLlm> {
    // (1) muat model + provider — hidup & aktif.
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
    if (!provider || provider.status !== "AKTIF") {
      throw errProviderTidakAktif(
        `Provider model "${model.kode}" tidak aktif — aktifkan konfigurasi provider dulu (AI-005).`,
      );
    }
    if (!provider.baseUrl) {
      throw errProviderTidakAktif(
        `Provider "${provider.kode}" belum punya base_url — lengkapi konfigurasi koneksi dulu (AI-005).`,
      );
    }
    const apiKey = this.kripto.dekripsiKunci(provider.apiKey);
    if (!apiKey) {
      throw errApiKeyTidakAda(
        `Provider "${provider.kode}" belum punya API key tersimpan — isi kunci dulu (AI-006).`,
      );
    }

    // (2) pre-check budget bulan berjalan (budget null = tanpa batas).
    if (model.budgetBulanan != null) {
      const budget = Number(model.budgetBulanan);
      const terpakai = await this.pemakaianRepo.sumBiayaBulanIniModel(this.db, model.id);
      if (cekatBudget(terpakai, budget)) {
        throw errBudgetLebih(
          `Budget bulanan model "${model.kode}" terlampaui (terpakai ${terpakai} ${model.mataUang} >= budget ${budget}) — panggilan ditolak (AI-008).`,
        );
      }
    }

    // (3) panggil vendor via adapter terdaftar (timeout 30 dtk per ronde) —
    // TOOL CALLING (ddl kontrak Z.AI/GLM): vendor meminta tool (finish_reason
    // "tool_calls") → callback `eksekusiTool` dijalankan → hasil dikirim
    // ulang (role:"tool" + assistant tool_calls) hingga jawaban final atau
    // MAKS_RONDE_TOOL. Token DIAKUMULASI antar ronde; ledger sekali di akhir.
    const adapter = pilihAdapterAi(provider.kode);
    const maxTokens =
      input.maxTokens ?? model.maxOutput ?? DEFAULT_MAX_TOKENS_VENDOR;
    const konteks = konteksVendorAi({
      baseUrl: provider.baseUrl,
      apiKey,
      modelKode: model.kode,
      maxTokens,
    });
    const MAKS_RONDE_TOOL = 4;
    let pesanBerjalan: LlmPesanVendor[] = [...input.pesan];
    let hasil: LlmHasilVendor | null = null;
    const token = { input: 0, cache: 0, tulis: 0, output: 0, durasi: 0 };
    const jejak: ToolJejakAi[] = [];
    let modelRespon = model.kode;
    try {
      for (let ronde = 1; ronde <= MAKS_RONDE_TOOL; ronde++) {
        hasil = await adapter.lengkapi(konteks, {
          system: input.system ?? null,
          pesan: pesanBerjalan,
          maxTokens: input.maxTokens ?? null,
          tools: input.tools,
          // Uji persona — reasoning_effort body vendor (openai-compatible
          // saja yang memakai; adapter lain mengabaikan).
          reasoningEffort: input.reasoningEffort,
        });
        token.input += hasil.tokenInput;
        token.cache += hasil.tokenCache;
        token.tulis += hasil.tokenCacheTulis;
        token.output += hasil.tokenOutput;
        token.durasi += hasil.durasiMs;
        modelRespon = hasil.modelRespon;
        const calls = hasil.toolCalls ?? [];
        if (calls.length === 0 || !input.eksekusiTool) break;
        // Ulangi assistant (tool_calls) + hasil eksekusi (role:"tool") —
        // error tool = JSON error ke LLM (model yang memutuskan langkah
        // berikutnya), BUKAN crash loop.
        pesanBerjalan.push({
          peran: "assistant",
          teks: hasil.teks,
          toolCalls: hasil.toolCalls,
        });
        for (const tc of calls) {
          let isiHasil: string;
          let args: Record<string, unknown> = {};
          let ok = true;
          try {
            try {
              args = JSON.parse(tc.argumentsJson || "{}") as Record<string, unknown>;
            } catch {
              args = {};
            }
            const data = await input.eksekusiTool(tc.nama, args);
            isiHasil = JSON.stringify(data ?? {}).slice(0, 8000);
          } catch (errTool) {
            ok = false;
            isiHasil = JSON.stringify({
              error: errTool instanceof Error ? errTool.message : String(errTool).slice(0, 300),
            });
          }
          // Jejak tools uji persona — ringkasan ≤500 char (toolJejakAiSchema).
          jejak.push({
            nama: tc.nama,
            argumen: args,
            ok,
            ringkasan: isiHasil.slice(0, 500),
          });
          pesanBerjalan.push({ peran: "tool", teks: isiHasil, toolCallId: tc.id });
        }
      }
      if (!hasil) {
        throw errVendorGagal("Panggilan vendor LLM tidak menghasilkan jawaban (AI-007).");
      }
    } catch (err) {
      // (4) vendor gagal → coba catat hasil GAGAL token 0 (abaikan bila
      // model tak punya baris harga) lalu rethrow error AI-007 dari adapter.
      await this.pemakaian
        .catat(
          {
            idAiModel: model.id,
            sumber: sumber.sumber,
            entityIdSumber: sumber.entityIdSumber,
            tokenInput: 0,
            tokenCache: 0,
            tokenCacheTulis: 0,
            tokenOutput: 0,
            durasiMs: null,
            hasil: "GAGAL",
          },
          ctx,
        )
        .catch(() => null);
      throw err;
    }

    // (4) catat BERHASIL sekali — token terakumulasi seluruh ronde tool.
    const view = await this.pemakaian.catat(
      {
        idAiModel: model.id,
        sumber: sumber.sumber,
        entityIdSumber: sumber.entityIdSumber,
        tokenInput: token.input,
        tokenCache: token.cache,
        tokenCacheTulis: token.tulis,
        tokenOutput: token.output,
        durasiMs: token.durasi,
        hasil: "BERHASIL",
      },
      ctx,
    );

    // (5) respons + token terakumulasi (konsumen ledger lokal) + jejak
    // tools bila loop tools berjalan (uji persona — pemakai lama tanpa
    // tools tetap menerima respons tanpa field ini).
    return {
      teks: hasil.teks,
      biaya: view?.biaya ?? 0,
      mataUang: view?.mataUang ?? model.mataUang,
      durasiMs: token.durasi,
      modelKode: model.kode,
      tokenInput: token.input,
      tokenOutput: token.output,
      ...(jejak.length > 0 ? { toolJejak: jejak } : {}),
    };
  }

  /**
   * Pilih model AKTIF pertama yang kodenya ada di daftar (urutan daftar =
   * prioritas — CFG-WA-09 harga model) — resolusi model konsumen facade
   * (WA chatbot mode LLM). Null bila tak ada yang cocok.
   */
  async pilihModelUntukKodeDaftar(
    kodeList: readonly string[],
  ): Promise<{ id: number; kode: string } | null> {
    const bersih = kodeList.map((k) => k.trim()).filter((k) => k.length > 0);
    if (bersih.length === 0) return null;
    return this.modelRepo.findAktifPertamaByKode(bersih);
  }

  /**
   * Muat model RINGKAS hidup (ddl/89 — keputusan pemilik 2026-11-24): satu
   * query select ai_model via ModelRepository (satu-satunya pengguna schema)
   * utk validasi prasyarat konsumen facade — WA instance.ubahKonfig wajib
   * model hidup + AKTIF saat mode AI/HYBRID. `null` = id tidak ditemukan;
   * status ≠ AKTIF ditangani pemanggil (422 AI-010 gaya).
   */
  async muatModelRingkas(
    idAiModel: number,
  ): Promise<{ id: number; kode: string; status: ModelRow["status"] } | null> {
    const model = await this.modelRepo.muatRow(this.db, idAiModel);
    if (!model) return null;
    return { id: model.id, kode: model.kode, status: model.status };
  }

  /** Realisasi budget satu model (sum bulan ini) — util konsumen facade. */
  async realisasiBulanIni(exec: Db, idModel: number): Promise<number> {
    return this.pemakaianRepo.sumBiayaBulanIniModel(exec, idModel);
  }
}
