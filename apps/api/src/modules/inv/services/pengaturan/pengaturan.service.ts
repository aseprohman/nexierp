/**
 * Service Pengaturan Modul INV (INV-F03) — parameter CFG-INV-01..13 pada
 * registry `core_module_configs` (pemilik: CORE, natural key modul inventory).
 *
 * Pertanyaan bisnis & opsi label (DEFINISI_PARAM/OPSI_KOSAKATA) milik
 * `@/modules/inv/types/pengaturan-types` (sesuai tabel §5.2 F03 analisa modul
 * INV v2 — pertanyaan bisnis bukan milik paket schemas) — di-re-ekspor di
 * sini agar permukaan publik modul lama tetap utuh. Perubahan via PUT
 * divalidasi dependensinya oleh cfgInvValuesSchema (superRefine) lalu
 * disimpan per param via ModuleConfigService.setValue + audit trail
 * (INV-BR06).
 *
 * Baca version/updatedAt baris registry DIPEGANG PengaturanRepository
 * (`@/modules/inv/repositories/pengaturan/pengaturan.repository`); tulis
 * nilai CFG tetap via ModuleConfigService (serialisasi + version) dan audit
 * tetap di service.
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { ModuleConfigService } from "@/core/config";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db } from "@/core/database/unit-of-work";
import {
  CFG_INV_PARAMS,
  type CfgInvParamView,
  type CfgInvView,
  type CfgInvValues,
} from "@nexierp/schemas";

import { PengaturanRepository } from "@/modules/inv/repositories/pengaturan/pengaturan.repository";
import { isoRequired, type MutationContext } from "@/modules/inv/shared/inv.views";
import { DEFINISI_PARAM, OPSI_KOSAKATA } from "@/modules/inv/types/pengaturan-types";

// Permukaan publik lama — metadata param dipakai ulang lewat service ini.
export { DEFINISI_PARAM, OPSI_KOSAKATA };

@Injectable()
export class PengaturanService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly config: ModuleConfigService,
    private readonly repo: PengaturanRepository,
  ) {}

  /** Baca 13 param CFG-INV + pertanyaan bisnis + opsi (CfgInvView). */
  async get(): Promise<CfgInvView> {
    const params: CfgInvParamView[] = [];
    for (const paramKey of CFG_INV_PARAMS) {
      const def = DEFINISI_PARAM[paramKey];
      const nilai = await this.config.getValue("inventory", paramKey, undefined);
      const row = await this.repo.muatVersiParam(this.db, paramKey);
      params.push({
        paramKey,
        pertanyaan: def.pertanyaan,
        nilai: nilai ?? null,
        opsi: def.opsi,
        valueType: def.valueType,
        version: row?.version ?? 0,
        updatedAt: row ? isoRequired(row.updatedAt) : new Date(0).toISOString(),
      });
    }
    return { params };
  }

  /** Simpan nilai CFG-INV (payload tervalidasi dependensi oleh schema) + audit. */
  async put(values: CfgInvValues, ctx: MutationContext): Promise<CfgInvView> {
    // Simpan per param — ModuleConfigService menangani serialisasi + version.
    for (const paramKey of CFG_INV_PARAMS) {
      await this.config.setValue("inventory", paramKey, values[paramKey] as never, {
        actorId: ctx.actor?.id && ctx.actor.id > 0 ? ctx.actor.id : null,
      });
    }
    // Audit trail perubahan (INV-BR06) — satu entri ringkas seluruh params.
    await this.uow.withTransaction(async (tx) => {
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "core_module_configs",
          entityId: "CFG-INV",
          action: "update",
          afterValue: { ...values } as Record<string, unknown>,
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
    return await this.get();
  }
}
