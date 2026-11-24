/**
 * Service MODEL (+HARGA) modul AI — CRUD model LLM per provider (provider
 * wajib hidup else 404 AI-004; (provider,kode) duplikat → 409 AI-001;
 * budget_bulanan DALAM UANG) + daftar/insert baris harga historis
 * (unik (model, mulaiBerlaku) → 409 AI-001; harga lama tidak pernah
 * di-UPDATE). Soft delete model DIBLOKIR 409 AI-014 bila sudah dipakai
 * ai_pemakaian (riwayat biaya harus hidup — nonaktifkan saja).
 *
 * Pola `shipment/services/master.service.ts`: query di `ModelRepository`,
 * mutasi dalam `uow.withTransaction` + audit (moduleKey "ai-llm",
 * entityType "ai_model"/"ai_model_harga"), optimistic lock gaya wa → 409
 * AI-003, update `version: row.version + 1`.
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
  MODULE_KEY_AI,
  type HargaAiBuat,
  type HargaAiView,
  type ModelAiCreate,
  type ModelAiUpdate,
  type ModelAiView,
} from "@nexierp/schemas";

import {
  errHargaTidakAda,
  errModelDigunakan,
  errParamTidakSah,
  errTidakDitemukan,
  errUnikBentrok,
  errVersiBentrok,
} from "@/modules/ai/domain/errors";
import {
  ModelRepository,
  type ModelRow,
} from "@/modules/ai/repositories/model.repository";
import { ProviderRepository } from "@/modules/ai/repositories/provider.repository";
import {
  mutationActor,
  parseIdParam,
  type MutationContext,
} from "@/modules/ai/shared/views";
import {
  hargaAiQuerySchema,
  modelAiFilterSchema,
  type ModelAiHapus,
} from "@/modules/ai/types/model-types";

@Injectable()
export class ModelService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: ModelRepository,
    private readonly providerRepo: ProviderRepository,
  ) {}

  /* ================================================================ */
  /* Baca — list paged model + harga                                  */
  /* ================================================================ */

  /** List paged model (join provider kode+nama; filter idAiProvider/status). */
  async daftar(query: unknown): Promise<Page<ModelAiView>> {
    const req = PageRequest.fromQuery(query);
    const filter = modelAiFilterSchema.safeParse(req.filters);
    if (!filter.success) {
      throw errParamTidakSah(
        "Filter list model tidak sah (AI-002).",
        filter.error.issues.map(zodIssueToFieldIssue),
      );
    }
    return this.repo.daftar(this.db, { ...req, ...filter.data });
  }

  /** List harga satu model (`?idAiModel=`, urut mulaiBerlaku DESC) — param wajib. */
  async daftarHarga(query: unknown): Promise<Page<HargaAiView>> {
    const parsed = hargaAiQuerySchema.safeParse(query ?? {});
    if (!parsed.success) {
      throw errParamTidakSah(
        "Query daftar harga wajib menyertakan idAiModel (AI-002).",
        parsed.error.issues.map(zodIssueToFieldIssue),
      );
    }
    const idModel = parsed.data.idAiModel;
    await this.assertModel(this.db, idModel);
    const req = PageRequest.fromQuery(query);
    return this.repo.daftarHarga(this.db, req, idModel);
  }

  /* ================================================================ */
  /* CRUD model                                                       */
  /* ================================================================ */

  /**
   * Buat model — provider wajib hidup (404 AI-004); (provider,kode)
   * duplikat hidup → 409 AI-001 (pre-check + race 23505); audit STD-01.
   */
  async buat(input: ModelAiCreate, ctx: MutationContext): Promise<ModelAiView> {
    return this.uow.withTransaction(async (tx) => {
      const provider = await this.providerRepo.muatRow(tx, input.idAiProvider);
      if (!provider) {
        throw errTidakDitemukan(
          `Provider id ${input.idAiProvider} tidak ditemukan — model harus menaut provider hidup (AI-004).`,
        );
      }
      const duplikat = await this.repo.cariKodeHidup(tx, input.idAiProvider, input.kode);
      if (duplikat) {
        throw errUnikBentrok(
          `Kode model "${input.kode}" sudah dipakai provider "${provider.kode}" (AI-001).`,
        );
      }
      const row = await this.repo.insertRow(tx, {
        entityId: newEntityId(),
        idAiProvider: input.idAiProvider,
        kode: input.kode,
        nama: input.nama,
        konteksWindow: input.konteksWindow ?? null,
        maxOutput: input.maxOutput ?? null,
        budgetBulanan: input.budgetBulanan != null ? input.budgetBulanan.toFixed(2) : null,
        mataUang: input.mataUang,
        status: input.status,
        keterangan: input.keterangan ?? null,
      });
      await this.audit.append(tx, [
        {
          moduleKey: MODULE_KEY_AI,
          entityType: "ai_model",
          entityId: String(row.id),
          action: "create",
          beforeValue: null,
          afterValue: {
            providerKode: provider.kode,
            kode: row.kode,
            nama: row.nama,
            budgetBulanan: row.budgetBulanan,
            mataUang: row.mataUang,
            status: row.status,
          },
          actor: mutationActor(ctx),
        },
      ]);
      return this.repo.toView(row, provider.kode, provider.nama);
    });
  }

  /** Ubah model (STD-07 → 409 AI-003); budget DALAM UANG (toFixed(2)). */
  async ubah(idRaw: string, input: ModelAiUpdate, ctx: MutationContext): Promise<ModelAiView> {
    const id = parseIdParam(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertRow(tx, id, { kunci: true });
      if (row.version !== input.version) {
        throw errVersiBentrok(
          `Versi model "${row.kode}" tidak cocok (server ${row.version}, kirim ${input.version}) — AI-003.`,
        );
      }
      const provider = await this.providerRepo.muatRow(tx, row.idAiProvider);
      if (input.idAiProvider !== undefined && input.idAiProvider !== row.idAiProvider) {
        const duplikat = await this.repo.cariKodeHidup(
          tx,
          input.idAiProvider,
          input.kode ?? row.kode,
        );
        if (duplikat && duplikat.id !== id) {
          throw errUnikBentrok(
            `Kode model sudah dipakai provider tujuan (AI-001).`,
          );
        }
      }
      const updated = await this.repo.updateHidup(tx, id, row.version, {
        idAiProvider: input.idAiProvider ?? row.idAiProvider,
        kode: input.kode ?? row.kode,
        nama: input.nama ?? row.nama,
        konteksWindow: input.konteksWindow !== undefined ? (input.konteksWindow ?? null) : row.konteksWindow,
        maxOutput: input.maxOutput !== undefined ? (input.maxOutput ?? null) : row.maxOutput,
        budgetBulanan:
          input.budgetBulanan !== undefined
            ? input.budgetBulanan != null
              ? input.budgetBulanan.toFixed(2)
              : null
            : row.budgetBulanan,
        mataUang: input.mataUang ?? row.mataUang,
        status: input.status ?? row.status,
        keterangan: input.keterangan !== undefined ? (input.keterangan ?? null) : row.keterangan,
        version: row.version + 1,
      });
      if (!updated) {
        throw errVersiBentrok(
          `Versi model "${row.kode}" berubah — muat ulang lalu ulangi (server ${row.version}) — AI-003.`,
        );
      }
      await this.audit.append(tx, [
        {
          moduleKey: MODULE_KEY_AI,
          entityType: "ai_model",
          entityId: String(id),
          action: "update",
          afterValue: {
            kode: updated.kode,
            nama: updated.nama,
            budgetBulanan: updated.budgetBulanan,
            status: updated.status,
            version: updated.version,
          },
          actor: mutationActor(ctx),
        },
      ]);
      const pemilik = await this.providerRepo.muatRow(tx, updated.idAiProvider);
      return this.repo.toView(
        updated,
        pemilik?.kode ?? "",
        pemilik?.nama ?? "",
      );
    });
  }

  /**
   * Hapus lunak model (STD-07) — DIBLOKIR 409 AI-014 bila ada baris
   * ai_pemakaian untuk model (riwayat biaya harus hidup — nonaktifkan,
   * jangan hapus).
   */
  async hapus(idRaw: string, input: ModelAiHapus, ctx: MutationContext): Promise<{ berhasil: true }> {
    const id = parseIdParam(idRaw);
    await this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertRow(tx, id, { kunci: true });
      if (row.version !== input.version) {
        throw errVersiBentrok(
          `Versi model "${row.kode}" tidak cocok (server ${row.version}, kirim ${input.version}) — AI-003.`,
        );
      }
      const jumlahPemakaian = await this.repo.hitungPemakaian(tx, id);
      if (jumlahPemakaian > 0) {
        throw errModelDigunakan(
          `Model "${row.kode}" sudah dipakai mencatat pemakaian (${jumlahPemakaian} baris) — nonaktifkan, jangan hapus; riwayat biaya harus hidup (AI-014).`,
        );
      }
      const deleted = await this.repo.softDeleteHidup(tx, id, row.version);
      if (!deleted) {
        throw errVersiBentrok(
          `Versi model "${row.kode}" berubah — muat ulang lalu ulangi (server ${row.version}) — AI-003.`,
        );
      }
      await this.audit.append(tx, [
        {
          moduleKey: MODULE_KEY_AI,
          entityType: "ai_model",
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
  /* Harga — baris historis append-only                               */
  /* ================================================================ */

  /**
   * INSERT baris harga baru (harga lama tidak pernah di-UPDATE — historis;
   * perubahan harga = baris mulaiBerlaku baru). Unik (model, mulaiBerlaku)
   * → 409 AI-001; kembalikan HargaAiView.
   */
  async buatHarga(input: HargaAiBuat, ctx: MutationContext): Promise<HargaAiView> {
    return this.uow.withTransaction(async (tx) => {
      const model = await this.repo.assertRow(tx, input.idAiModel);
      const row = await this.repo.insertHarga(tx, {
        entityId: newEntityId(),
        idAiModel: input.idAiModel,
        mulaiBerlaku: input.mulaiBerlaku,
        hargaInput1m: input.hargaInput1m.toFixed(6),
        hargaCache1m: input.hargaCache1m.toFixed(6),
        hargaCacheTulis1m: input.hargaCacheTulis1m.toFixed(6),
        hargaOutput1m: input.hargaOutput1m.toFixed(6),
        sumberHarga: input.sumberHarga ?? null,
      });
      await this.audit.append(tx, [
        {
          moduleKey: MODULE_KEY_AI,
          entityType: "ai_model_harga",
          entityId: String(row.id),
          action: "create",
          beforeValue: null,
          afterValue: {
            modelKode: model.kode,
            mulaiBerlaku: row.mulaiBerlaku,
            hargaInput1m: Number(row.hargaInput1m),
            hargaCache1m: Number(row.hargaCache1m),
            hargaCacheTulis1m: Number(row.hargaCacheTulis1m),
            hargaOutput1m: Number(row.hargaOutput1m),
            sumberHarga: row.sumberHarga,
          },
          actor: mutationActor(ctx),
        },
      ]);
      const view = await this.repo.muatHargaView(tx, row.id);
      if (!view) {
        throw errHargaTidakAda(`Baris harga id ${row.id} tidak terbaca setelah insert (AI-009).`);
      }
      return view;
    });
  }

  /* -------------------------------------------------------------- */
  /* Helper privat                                                   */
  /* -------------------------------------------------------------- */

  /** Baris model hidup — 404 AI-004 (dipakai daftar harga + fitur lain). */
  async assertModel(exec: Db | Tx, id: number): Promise<ModelRow> {
    return this.repo.assertRow(exec, id);
  }
}
