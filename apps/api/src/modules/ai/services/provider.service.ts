/**
 * Service PROVIDER modul AI — CRUD provider LLM (kode duplikat hidup → 409
 * AI-001) + uji-koneksi (probe GET {baseUrl}/models via adapter terdaftar;
 * DRAFT lulus → DIUJI) + uji-model (panggilan NYATA kecil via LlmService —
 * sumber UJI_KONEKSI, hasil diagnostik LULUS/GAGAL tanpa mengubah status)
 * + soft delete (blokir 409 AI-013 bila masih ada model hidup).
 *
 * Pola `shipment/services/master.service.ts`: query di `ProviderRepository`
 * (executor `Db | Tx` diteruskan), mutasi dalam `uow.withTransaction` +
 * audit `mutationActor` (moduleKey "ai-llm", entityType "ai_provider"),
 * optimistic lock gaya wa: body `{version}` dibandingkan `row.version` →
 * 409 AI-003, update `version: row.version + 1`.
 *
 * BR01 (write-only): api_key diterima plaintext SAAT INPUT (zod), dienkripsi
 * AES-256-GCM via KriptoService sebelum insert, dan TIDAK PERNAH kembali di
 * view (hanya boolean `apiKeyDisimpan`); audit HANYA mencatat fakta
 * "apiKeyDisimpan" — tidak pernah nilainya. Semantik update: `apiKey`
 * undefined = tidak mengubah kunci tersimpan; `null` = hapus kunci.
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import {
  DomainError,
  PageRequest,
  zodIssueToFieldIssue,
  type Page,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import { newEntityId } from "@/core/numbering";
import {
  MODULE_KEY_AI,
  type ProviderAiCreate,
  type ProviderAiUpdate,
  type ProviderAiView,
  type UjiModelAi,
  type UjiModelHasilAiView,
} from "@nexierp/schemas";

import {
  errApiKeyTidakAda,
  errParamTidakSah,
  errProviderDigunakan,
  errProviderTidakAktif,
  errTidakDitemukan,
  errUnikBentrok,
  errVersiBentrok,
  errVendorGagal,
} from "@/modules/ai/domain/errors";
import { cuplikanTeks } from "@/modules/ai/domain/kalkulasi";
import { ModelRepository } from "@/modules/ai/repositories/model.repository";
import { ProviderRepository, type ProviderRow } from "@/modules/ai/repositories/provider.repository";
import { konteksVendorAi, pilihAdapterAi } from "@/modules/ai/shared/adapter.registry";
import {
  mutationActor,
  parseIdParam,
  type MutationContext,
} from "@/modules/ai/shared/views";
import { KriptoService } from "@/modules/ai/services/kripto.service";
import { LlmService } from "@/modules/ai/services/llm.service";
import {
  MAX_TOKENS_UJI_KONEKSI,
  SUMBER_UJI_KONEKSI,
} from "@/modules/ai/types/pemakaian-types";
import {
  KODE_GAGAL_UJI_MODEL,
  providerAiFilterSchema,
  type ProviderAiHapus,
  type ProviderAiUji,
} from "@/modules/ai/types/provider-types";

@Injectable()
export class ProviderService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly kripto: KriptoService,
    private readonly repo: ProviderRepository,
    private readonly modelRepo: ModelRepository,
    private readonly llm: LlmService,
  ) {}

  /* ================================================================ */
  /* Baca — list paged                                                */
  /* ================================================================ */

  /** List paged provider (`?page&limit&sort&filter[status]`). */
  async daftar(query: unknown): Promise<Page<ProviderAiView>> {
    const req = PageRequest.fromQuery(query);
    const filter = providerAiFilterSchema.safeParse(req.filters);
    if (!filter.success) {
      throw errParamTidakSah(
        "Filter list provider tidak sah (AI-002).",
        filter.error.issues.map(zodIssueToFieldIssue),
      );
    }
    return this.repo.daftar(this.db, { ...req, status: filter.data.status });
  }

  /* ================================================================ */
  /* CRUD                                                             */
  /* ================================================================ */

  /**
   * Buat provider (kode duplikat hidup → 409 AI-001 — pre-check + race
   * 23505; audit STD-01). apiKey diberikan → dienkripsi sebelum insert.
   */
  async buat(input: ProviderAiCreate, ctx: MutationContext): Promise<ProviderAiView> {
    return this.uow.withTransaction(async (tx) => {
      const duplikat = await this.repo.cariKodeHidup(tx, input.kode);
      if (duplikat) {
        throw errUnikBentrok(
          `Kode provider "${input.kode}" sudah dipakai baris hidup (AI-001).`,
        );
      }
      const row = await this.repo.insertRow(tx, {
        entityId: newEntityId(),
        kode: input.kode,
        nama: input.nama,
        environment: input.environment,
        baseUrl: input.baseUrl ?? null,
        apiKey:
          input.apiKey != null && input.apiKey !== ""
            ? this.kripto.enkripsiKunci(input.apiKey)
            : null,
        status: input.status,
        keterangan: input.keterangan ?? null,
      });
      await this.audit.append(tx, [
        {
          moduleKey: MODULE_KEY_AI,
          entityType: "ai_provider",
          entityId: String(row.id),
          action: "create",
          beforeValue: null,
          afterValue: {
            kode: row.kode,
            nama: row.nama,
            environment: row.environment,
            status: row.status,
            // BR01 — HANYA fakta kunci disimpan, tidak pernah nilainya.
            apiKeyDisimpan: row.apiKey != null,
          },
          actor: mutationActor(ctx),
        },
      ]);
      return this.repo.toView(row);
    });
  }

  /**
   * Ubah provider (STD-07 → 409 AI-003). Semantik apiKey: undefined = tidak
   * mengubah kunci tersimpan; `null` = HAPUS kunci; string = rotasi
   * (dienkripsi ulang).
   */
  async ubah(
    idRaw: string,
    input: ProviderAiUpdate,
    ctx: MutationContext,
  ): Promise<ProviderAiView> {
    const id = parseIdParam(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertRow(tx, id, { kunci: true });
      if (row.version !== input.version) {
        throw errVersiBentrok(
          `Versi provider "${row.kode}" tidak cocok (server ${row.version}, kirim ${input.version}) — AI-003.`,
        );
      }
      if (input.kode !== undefined && input.kode !== row.kode) {
        const duplikat = await this.repo.cariKodeHidup(tx, input.kode);
        if (duplikat && duplikat.id !== id) {
          throw errUnikBentrok(
            `Kode provider "${input.kode}" sudah dipakai baris hidup lain (AI-001).`,
          );
        }
      }
      const updated = await this.repo.updateHidup(tx, id, row.version, {
        kode: input.kode ?? row.kode,
        nama: input.nama ?? row.nama,
        environment: input.environment ?? row.environment,
        baseUrl: input.baseUrl !== undefined ? (input.baseUrl ?? null) : row.baseUrl,
        apiKey:
          input.apiKey === undefined
            ? row.apiKey
            : input.apiKey != null && input.apiKey !== ""
              ? this.kripto.enkripsiKunci(input.apiKey)
              : null, // null eksplisit = hapus kunci tersimpan.
        status: input.status ?? row.status,
        keterangan: input.keterangan !== undefined ? (input.keterangan ?? null) : row.keterangan,
        version: row.version + 1,
      });
      if (!updated) {
        throw errVersiBentrok(
          `Versi provider "${row.kode}" berubah — muat ulang lalu ulangi (server ${row.version}) — AI-003.`,
        );
      }
      await this.audit.append(tx, [
        {
          moduleKey: MODULE_KEY_AI,
          entityType: "ai_provider",
          entityId: String(id),
          action: "update",
          afterValue: {
            kode: updated.kode,
            nama: updated.nama,
            status: updated.status,
            apiKeyDisimpan: updated.apiKey != null,
            ...(input.apiKey !== undefined ? { apiKeyDiubah: true } : {}),
            version: updated.version,
          },
          actor: mutationActor(ctx),
        },
      ]);
      return this.repo.toView(updated);
    });
  }

  /**
   * Hapus lunak (STD-07) — DIBLOKIR 409 AI-013 bila masih ada model hidup
   * (repo hitung; FK RESTRICT diterjemahkan app — nonaktifkan/hapus model
   * dulu).
   */
  async hapus(
    idRaw: string,
    input: ProviderAiHapus,
    ctx: MutationContext,
  ): Promise<{ berhasil: true }> {
    const id = parseIdParam(idRaw);
    await this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertRow(tx, id, { kunci: true });
      if (row.version !== input.version) {
        throw errVersiBentrok(
          `Versi provider "${row.kode}" tidak cocok (server ${row.version}, kirim ${input.version}) — AI-003.`,
        );
      }
      const jumlahModel = await this.repo.hitungModelHidup(tx, id);
      if (jumlahModel > 0) {
        throw errProviderDigunakan(
          `Provider "${row.kode}" masih punya ${jumlahModel} model hidup — pindahkan/hapus modelnya dulu (AI-013).`,
        );
      }
      const deleted = await this.repo.softDeleteHidup(tx, id, row.version);
      if (!deleted) {
        throw errVersiBentrok(
          `Versi provider "${row.kode}" berubah — muat ulang lalu ulangi (server ${row.version}) — AI-003.`,
        );
      }
      await this.audit.append(tx, [
        {
          moduleKey: MODULE_KEY_AI,
          entityType: "ai_provider",
          entityId: String(id),
          action: "delete",
          beforeValue: { kode: row.kode, nama: row.nama, status: row.status },
          severity: "warning",
          actor: mutationActor(ctx),
        },
      ]);
    });
    return { berhasil: true };
  }

  /* ================================================================ */
  /* Uji koneksi — probe GET {baseUrl}/models (timeout 15 dtk)        */
  /* ================================================================ */

  /**
   * Uji koneksi provider: decode api_key (tanpa kunci → 422 AI-006; tanpa
   * base_url → 422 AI-005), probe via adapter terdaftar; 2xx → `{hasil:
   * "LULUS", detail}` dan provider DRAFT → DIUJI (in-tx + audit); gagal
   * jaringan → 502 AI-007, ditolak vendor → 422 AI-007 (cuplikan pesan).
   */
  async ujiKoneksi(
    idRaw: string,
    input: ProviderAiUji,
    ctx: MutationContext,
  ): Promise<{ hasil: "LULUS" | "GAGAL"; detail: string }> {
    const id = parseIdParam(idRaw);
    const row = await this.repo.assertRow(this.db, id);
    if (input.version !== undefined && row.version !== input.version) {
      throw errVersiBentrok(
        `Versi provider "${row.kode}" tidak cocok (server ${row.version}, kirim ${input.version}) — AI-003.`,
      );
    }
    if (!row.baseUrl) {
      throw errProviderTidakAktif(
        `Provider "${row.kode}" belum punya base_url — lengkapi konfigurasi koneksi dulu (AI-005).`,
      );
    }
    const apiKey = this.kripto.dekripsiKunci(row.apiKey);
    if (!apiKey) {
      throw errApiKeyTidakAda(
        `Provider "${row.kode}" belum punya API key tersimpan — isi kunci dulu (AI-006).`,
      );
    }
    const adapter = pilihAdapterAi(row.kode); // 400 AI-002 bila kode kosong
    const hasil = await adapter.ujiKoneksi(
      konteksVendorAi({ baseUrl: row.baseUrl, apiKey, modelKode: "" }),
    );
    if (hasil.hasil !== "LULUS") {
      throw errVendorGagal(
        `Uji koneksi provider "${row.kode}" gagal: ${hasil.detail || "tanpa pesan vendor"} (AI-007).`,
        hasil.jaringan ? 502 : 422,
      );
    }

    if (row.status !== "DRAFT") {
      return { hasil: "LULUS", detail: hasil.detail };
    }
    // DRAFT lulus → naikkan DIUJI (in-tx + audit; version bump).
    const updated = await this.uow.withTransaction(async (tx) => {
      const naik = await this.repo.updateHidup(tx, id, row.version, {
        status: "DIUJI",
        version: row.version + 1,
      });
      if (!naik) {
        throw errVersiBentrok(
          `Versi provider "${row.kode}" berubah saat uji — muat ulang lalu ulangi (server ${row.version}) — AI-003.`,
        );
      }
      await this.audit.append(tx, [
        {
          moduleKey: MODULE_KEY_AI,
          entityType: "ai_provider",
          entityId: String(id),
          action: "uji-koneksi",
          afterValue: {
            kode: naik.kode,
            hasil: "LULUS",
            status: naik.status,
            version: naik.version,
          },
          actor: mutationActor(ctx),
        },
      ]);
      return naik;
    });
    return { hasil: "LULUS", detail: `${hasil.detail} — status naik ${updated.status}.` };
  }

  /* ================================================================ */
  /* Uji model — panggilan nyata kecil via LlmService (UJI_KONEKSI)   */
  /* ================================================================ */

  /**
   * Uji PROVIDER + MODEL terpilih dalam SATU aksi dari form pengaturan
   * secret — panggilan NYATA kecil ke vendor ("halo", max_tokens 200) lewat
   * jalur yang SAMA dengan pemakaian (`LlmService.lengkapiDenganSumber`,
   * sumber "UJI_KONEKSI", entity_id_sumber = entity_id provider) sehingga
   * biaya kecil tercatat di ledger & budget pre-check tetap berjalan.
   *
   * Pre-check FATAL di sini: provider hidup (404 AI-004), AKTIF (422
   * AI-005), api_key terdekripsi (422 AI-006), versi cocok bila dikirim
   * (409 AI-003), model ada (404 AI-004) & milik provider ini (422
   * AI-002). Kegagalan PANGGILAN (AI-006/007/008/009/010 dari LlmService)
   * BUKAN fatal — uji = diagnostik: dikembalikan `{hasil:"GAGAL", detail}`
   * tanpa rethrow. Status provider TIDAK pernah diubah di sini (itu tugas
   * uji-koneksi probe `ujiKoneksi`).
   */
  async ujiModel(
    idRaw: string,
    input: UjiModelAi,
    ctx: MutationContext,
  ): Promise<UjiModelHasilAiView> {
    const id = parseIdParam(idRaw);
    const row = await this.repo.assertRow(this.db, id);
    if (input.version !== undefined && row.version !== input.version) {
      throw errVersiBentrok(
        `Versi provider "${row.kode}" tidak cocok (server ${row.version}, kirim ${input.version}) — AI-003.`,
      );
    }
    if (row.status !== "AKTIF") {
      throw errProviderTidakAktif(
        `Provider "${row.kode}" berstatus ${row.status} — aktifkan konfigurasi provider dulu (AI-005).`,
      );
    }
    if (!this.kripto.dekripsiKunci(row.apiKey)) {
      throw errApiKeyTidakAda(
        `Provider "${row.kode}" belum punya API key tersimpan — isi kunci dulu (AI-006).`,
      );
    }
    const model = await this.modelRepo.muatRow(this.db, input.idAiModel);
    if (!model) {
      throw errTidakDitemukan(
        `Model id ${input.idAiModel} tidak ditemukan (AI-004).`,
      );
    }
    if (model.idAiProvider !== id) {
      throw errParamTidakSah(
        `Model "${model.kode}" bukan milik provider "${row.kode}" — pilih model milik provider ini (AI-002).`,
      );
    }

    try {
      const hasil = await this.llm.lengkapiDenganSumber(
        {
          idAiModel: model.id,
          system: null,
          pesan: [{ peran: "user", teks: "halo" }],
          maxTokens: MAX_TOKENS_UJI_KONEKSI,
        },
        ctx,
        { sumber: SUMBER_UJI_KONEKSI, entityIdSumber: row.entityId },
      );
      return {
        hasil: "LULUS",
        detail: cuplikanTeks(hasil.teks),
        providerKode: row.kode,
        modelKode: model.kode,
        teks: hasil.teks,
        biaya: hasil.biaya,
        mataUang: hasil.mataUang,
        durasiMs: hasil.durasiMs,
      };
    } catch (err) {
      // Diagnostik — kegagalan konfigurasi/vendor/budget TIDAK fatal;
      // pesan DomainError sudah bebas secret (BR01 di adapter/kripto).
      if (!(err instanceof DomainError) || !KODE_GAGAL_UJI_MODEL.has(err.code)) {
        throw err;
      }
      return {
        hasil: "GAGAL",
        detail: err.message || `Panggilan uji model "${model.kode}" gagal (AI-007).`,
        providerKode: row.kode,
        modelKode: model.kode,
        teks: null,
        biaya: null,
        mataUang: null,
        durasiMs: null,
      };
    }
  }

  /* -------------------------------------------------------------- */
  /* Helper privat                                                  */
  /* -------------------------------------------------------------- */

  /** Baris provider hidup — 404 AI-004 (dipakai fitur lain via service). */
  async muatWajib(exec: Db | Tx, id: number): Promise<ProviderRow> {
    const row = await this.repo.muatRow(exec, id);
    if (!row) {
      throw errTidakDitemukan(`Provider id ${id} tidak ditemukan (AI-004).`);
    }
    return row;
  }
}
