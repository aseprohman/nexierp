/**
 * Service KEAMANAN AKUN — port perilaku mock `fetchMfa`, `setMfaEnabled`,
 * `fetchPasswordHistory`, `fetchIpAllowlist`, `addIpAllowlistRule`,
 * `removeIpAllowlistRule` (apps/web/src/modules/system/mock/api.ts).
 *
 *  - Query Drizzle & mapper baris→VIEW kini di `SecuritySettingsRepository`
 *    (executor `Db | Tx` diteruskan service); service = orkestrasi:
 *    urutan validasi → `uow.withTransaction` → repo + `audit.append(tx)`
 *    — nilai INSERT/UPDATE (kolom bisnis) dibangun di sini.
 *  - `setMfaEnabled`: upsert `core_user_mfa` (PK = FK) + sinkron flag
 *    `core_users.mfa_enabled` + audit — enable TANPA secret/QR (flag saja,
 *    keputusan audit A-2; enrolment TOTP menyusul).
 *  - `addIpAllowlistRule`: target wajib role ATAU user (refine zod =
 *    CHECK DDL `core_ip_allowlist_target_required`); role/user tak dikenal
 *    → 404 SYS-404 (mock membuat baris label fallback yang akan melanggar
 *    CHECK — di server ini tidak mungkin).
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService, type AuditActor } from "@/core/audit";
import { DB } from "@/core/database/database-tokens";
import { DomainError, type Page, type ParsedPageRequest } from "@/core/common";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import type {
  CreateIpAllowlistRuleInput,
  IpAllowlistRule,
  PasswordHistoryEntry,
  UserMfaStatus,
} from "@nexierp/schemas";

import { SecuritySettingsRepository } from "@/modules/core/repositories/security/security-settings.repository";

@Injectable()
export class SecuritySettingsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: SecuritySettingsRepository,
  ) {}

  // -------------------------------------------------------------------------
  // MFA
  // -------------------------------------------------------------------------

  /**
   * Port `fetchMfa` — SATU HALAMAN status MFA per PENGGUNA (paging server):
   * LEFT JOIN core_users × core_user_mfa sehingga pengguna tanpa baris MFA
   * tetap tampil (`mfa: null` = "belum daftar"); `search` lintas kolom
   * nama/username; sort di-whitelist, default `username` asc + tie-break id.
   * Delegasi penuh ke repo (baca non-transaksi).
   */
  async pageMfaStatus(
    req: ParsedPageRequest,
    opts: { search?: string } = {},
  ): Promise<Page<UserMfaStatus>> {
    return this.repo.pageMfaStatus(this.db, req, opts);
  }

  /**
   * Port `setMfaEnabled` — user tidak ada → 404 SYS-404. Baris MFA belum ada
   * → insert (confirmed_at = now bila enable, recovery_codes_left = 10);
   * sudah ada → update flag (confirmed_at dipertahankan bila pernah
   * dikonfirmasi). Flag `core_users.mfa_enabled` ikut diset. Semua + audit
   * dalam satu tx — nilai insert/update dibangun di sini.
   */
  async setMfaEnabled(
    userId: number,
    enabled: boolean,
    actor: AuditActor,
  ): Promise<void> {
    await this.uow.withTransaction(async (tx: Tx) => {
      const user = await this.repo.muatUserRingkas(tx, userId);
      if (!user) {
        throw DomainError.notFound(
          `User ${userId} tidak ditemukan.`,
          "SYS-404",
        );
      }

      const now = new Date();
      const row = await this.repo.muatMfaUser(tx, userId);
      if (!row) {
        await this.repo.insertMfa(tx, {
          idCoreUsers: userId,
          userName: user.name,
          method: "totp",
          confirmedAt: enabled ? now : null,
          enabled,
          recoveryCodesLeft: enabled ? 10 : 0,
        });
      } else {
        await this.repo.updateMfa(tx, userId, {
          enabled,
          confirmedAt: enabled ? (row.confirmedAt ?? now) : row.confirmedAt,
        });
      }
      await this.repo.updateUserMfaEnabled(tx, userId, enabled);

      await this.audit.append(tx, [
        {
          actor,
          moduleKey: "system",
          entityType: "user_mfa",
          entityId: String(userId),
          action: "update",
          beforeValue: { enabled: !enabled },
          afterValue: { enabled },
          severity: "warning",
        },
      ]);
    });
  }

  // -------------------------------------------------------------------------
  // Password history
  // -------------------------------------------------------------------------

  /**
   * Port `fetchPasswordHistory` — SATU HALAMAN (paging server): `search`
   * di kolom user_name; sort di-whitelist, default `-set_at` + tie-break id
   * deterministik. Delegasi penuh ke repo (baca non-transaksi).
   */
  async pagePasswordHistory(
    req: ParsedPageRequest,
    opts: { search?: string } = {},
  ): Promise<Page<PasswordHistoryEntry>> {
    return this.repo.pagePasswordHistory(this.db, req, opts);
  }

  // -------------------------------------------------------------------------
  // IP allowlist
  // -------------------------------------------------------------------------

  /**
   * Port `fetchIpAllowlist` — SATU HALAMAN aturan (paging server) dengan
   * JOIN core_roles untuk `roleCode` view; `search` lintas kolom
   * target/cidr/note; sort di-whitelist, default `id` asc (port mock).
   * Delegasi penuh ke repo (baca non-transaksi).
   */
  async pageIpAllowlist(
    req: ParsedPageRequest,
    opts: { search?: string } = {},
  ): Promise<Page<IpAllowlistRule>> {
    return this.repo.pageIpAllowlist(this.db, req, opts);
  }

  /**
   * Port `addIpAllowlistRule` — label target: `User: <nama>` / `Role: <label>`
   * (FK tetap id numerik; mock menyasar map, server memakai JOIN lookup).
   * Nilai insert (label + FK) dibangun di sini, dalam tx yang sama dengan
   * audit.
   */
  async addIpAllowlistRule(
    input: CreateIpAllowlistRuleInput,
    actor: AuditActor,
  ): Promise<void> {
    await this.uow.withTransaction(async (tx: Tx) => {
      let roleId: number | null = null;
      let target: string;

      if (input.userId != null) {
        const user = await this.repo.muatNamaUser(tx, input.userId);
        if (!user) {
          throw DomainError.notFound(
            `User ${input.userId} tidak ditemukan.`,
            "SYS-404",
          );
        }
        target = `User: ${user.name}`;
      } else if (input.roleCode != null) {
        const role = await this.repo.muatRoleByCode(tx, input.roleCode);
        if (!role) {
          throw DomainError.notFound(
            `Role '${input.roleCode}' tidak ditemukan.`,
            "SYS-404",
          );
        }
        roleId = role.id;
        target = `Role: ${role.role}`;
      } else {
        // Dijaga refine zod — defensif terhadap CHECK DDL.
        throw DomainError.badRequest(
          "Aturan allowlist wajib menyasar role atau user.",
          "SYS-400",
        );
      }

      await this.repo.insertIpAllowlist(tx, {
        idCoreRoles: roleId,
        idCoreUsers: input.userId ?? null,
        target,
        cidr: input.cidr,
        note: input.note ?? null,
      });
      await this.audit.append(tx, [
        {
          actor,
          moduleKey: "system",
          entityType: "ip_allowlist",
          entityId: input.cidr,
          action: "create",
          afterValue: { target, cidr: input.cidr },
          severity: "warning",
        },
      ]);
    });
  }

  /**
   * Port `removeIpAllowlistRule` — baris tidak ada → 404 SYS-404 (mock
   * diam; REST DELETE eksplisit lebih aman untuk audit). Hapus + audit
   * dalam SATU tx.
   */
  async removeIpAllowlistRule(id: number, actor: AuditActor): Promise<void> {
    await this.uow.withTransaction(async (tx: Tx) => {
      const row = await this.repo.muatIpAllowlist(tx, id);
      if (!row) {
        throw DomainError.notFound(
          `Aturan allowlist ${id} tidak ditemukan.`,
          "SYS-404",
        );
      }
      await this.repo.deleteIpAllowlist(tx, id);
      await this.audit.append(tx, [
        {
          actor,
          moduleKey: "system",
          entityType: "ip_allowlist",
          entityId: String(id),
          action: "delete",
          beforeValue: { target: row.target, cidr: row.cidr },
          severity: "warning",
        },
      ]);
    });
  }
}
