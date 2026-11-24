/**
 * Service Manajemen Modul (Sheet "Manajemen Modul") — port `listModules` +
 * `setModuleEnabled` dari `apps/web/src/db/modules.ts` (enable/disable modul
 * ERP dinamis) ke MODEL v2.
 *
 * Modul nonaktif mengeluarkan permission-nya dari set efektif SEMUA user
 * (PermissionCompiler v2 meng-join `core_modules.enabled` saat kompilasi) —
 * setiap perubahan status memicu `compiler.invalidateAll()` setelah transaksi
 * commit (TIDAK ada lagi tabel cache `core_role_permission_sets`).
 *
 * Query Drizzle milik ModulesRegistryRepository (repositories/rbac) —
 * service hanya orkestrasi UoW + audit + compiler; mapper view
 * (`moduleToView`) dari repo.
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db } from "@/core/database/unit-of-work";
import { PermissionCompilerService } from "@/core/rbac";
import type { ModuleKey } from "@nexierp/schemas";

import { ModulesRegistryRepository } from "@/modules/core/repositories/rbac/modules-registry.repository";
import {
  mutationActor,
  type MutationContext,
} from "@/modules/core/shared/views";

@Injectable()
export class SystemModulesRegistryService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly compiler: PermissionCompilerService,
    private readonly repo: ModulesRegistryRepository,
  ) {}

  /**
   * Daftar modul (VIEW berelasi, disabledBy di-JOIN dari core_users) —
   * terurut rank moduleKeySchema.enumValues (urutan kanonik DDL v2).
   */
  async list() {
    return this.repo.list(this.db);
  }

  /**
   * Aktifkan/nonaktifkan modul — port `setModuleEnabled`:
   *  - modul inti (`is_core`) TIDAK BOLEH dinonaktifkan → 409 SYS-409;
   *  - status sudah sama → no-op tanpa audit (idempoten);
   *  - aktor penonaktif dicatat di `id_core_users` (null saat mengaktifkan);
   *  - audit severity warning (action enable/disable);
   *  - `compiler.invalidateAll()` SETELAH commit (permission modul masuk/keluar
   *    kompilasi — tanpa recompile per role di model v2).
   */
  async setEnabled(
    key: string,
    enabled: boolean,
    ctx: MutationContext,
  ): Promise<{ changed: boolean; key: string; enabled: boolean }> {
    const moduleKey = key as ModuleKey;
    const changed = await this.uow.withTransaction(
      async (tx): Promise<boolean> => {
        const mod = await this.repo.muatByKey(tx, moduleKey);
        if (!mod) {
          throw DomainError.notFound(
            `Modul '${key}' tidak ditemukan.`,
            "SYS-404",
          );
        }
        if (mod.isCore && !enabled) {
          throw DomainError.conflict(
            "Modul System & Authorization adalah infrastruktur inti dan tidak dapat dinonaktifkan.",
            "SYS-409",
          );
        }
        if (mod.enabled === enabled) {
          return false; // idempoten — port mock (return tanpa audit)
        }
        await this.repo.update(tx, mod.id, {
          enabled,
          enabledAt: enabled ? new Date() : mod.enabledAt,
          disabledAt: enabled ? null : new Date(),
          idCoreUsers: enabled ? null : ctx.actor.id,
        });
        await this.audit.append(tx, [
          {
            moduleKey: "system",
            entityType: "module_registry",
            entityId: key,
            action: enabled ? "enable" : "disable",
            beforeValue: { enabled: !enabled },
            afterValue: { enabled },
            severity: "warning",
            actor: mutationActor(ctx),
          },
        ]);
        return true;
      },
    );

    // Set efektif user berubah → buang seluruh cache compiler (model v2).
    if (changed) {
      this.compiler.invalidateAll();
    }
    return { changed, key: key as ModuleKey, enabled };
  }
}
