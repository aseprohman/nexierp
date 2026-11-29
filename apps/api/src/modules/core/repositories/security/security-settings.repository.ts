/**
 * SecuritySettingsRepository — SATU-SATUNYA pengguna schema Drizzle fitur
 * KEAMANAN AKUN modul core (tabel `core_users` + `core_user_mfa` +
 * `core_password_history` + `core_ip_allowlist` + `core_roles`).
 *
 * Query dipindah VERBATIM dari `security/security-settings.service.ts`
 * (gelombang 2 refactor modul core); mapper baris→VIEW (`toMfaView`,
 * `toMfaStatusView`, `toPasswordHistoryView`, `toIpAllowlistView`) + tipe
 * enum `MfaMethodEnum`/`ModuleKeyEnum` dipindah dari
 * `security/security.mappings.ts` — kontrak VIEW = `@nexierp/schemas` (core).
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `tx` transaksi bisnis yang sama (setMfaEnabled/addIpAllowlistRule: tulis +
 * audit dalam SATU tx) atau `this.db` untuk baca non-transaksi. Nilai
 * INSERT/UPDATE (kolom bisnis) dibangun service — query & row→View di sini.
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, count, desc, eq, ilike, or, type SQL } from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import {
  coreIpAllowlist,
  coreMfaMethod,
  coreModuleKey,
  corePasswordHistory,
  coreRoles,
  coreUserMfa,
  coreUsers,
} from "@/core/database/schema/core";
import {
  buildPage,
  drizzlePageBounds,
  type Page,
  type ParsedPageRequest,
} from "@/core/common";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type {
  IpAllowlistRule,
  MfaMethod,
  PasswordHistoryEntry,
  UserMfa,
  UserMfaStatus,
} from "@nexierp/schemas";

import { iso, isoRequired } from "@/modules/core/shared/views";

/** Nilai pgEnum core_mfa_method (jaga tipe tetap presisi). */
export type MfaMethodEnum = (typeof coreMfaMethod.enumValues)[number];
/** Nilai pgEnum core_module_key. */
export type ModuleKeyEnum = (typeof coreModuleKey.enumValues)[number];

/** Baris mentah core_user_mfa (dipakai service via type import). */
export type UserMfaDbRow = typeof coreUserMfa.$inferSelect;
/** Baris mentah core_password_history. */
export type PasswordHistoryDbRow = typeof corePasswordHistory.$inferSelect;
/** Baris mentah core_ip_allowlist. */
export type IpAllowlistDbRow = typeof coreIpAllowlist.$inferSelect;
/** Nilai insert core_user_mfa (dibangun service). */
export type UserMfaBaru = typeof coreUserMfa.$inferInsert;
/** Nilai insert core_ip_allowlist (dibangun service — label target + FK). */
export type IpAllowlistBaru = typeof coreIpAllowlist.$inferInsert;

// ---------------------------------------------------------------------------
// Mapper baris → view (port security.mappings.ts)
// ---------------------------------------------------------------------------

/** Port `mfaToView` (relations.ts). */
export function toMfaView(r: UserMfaDbRow): UserMfa {
  return {
    userId: r.idCoreUsers,
    userName: r.userName,
    method: r.method as MfaMethod,
    confirmedAt: iso(r.confirmedAt),
    enabled: r.enabled,
    lastUsedAt: iso(r.lastUsedAt),
    recoveryCodesLeft: r.recoveryCodesLeft,
  };
}

/**
 * Baris status MFA satu pengguna (tabel MFA halaman Security) — baris MFA
 * `null` = pengguna belum mendaftar TOTP (tetap tampil, badge "belum daftar").
 */
export function toMfaStatusView(
  u: { id: number; name: string; username: string },
  m: UserMfaDbRow | null,
): UserMfaStatus {
  return {
    userId: u.id,
    userName: u.name,
    username: u.username,
    mfa: m ? toMfaView(m) : null,
  };
}

/** Port `passwordHistoryToView` (relations.ts). */
export function toPasswordHistoryView(
  r: PasswordHistoryDbRow,
): PasswordHistoryEntry {
  return {
    id: r.id,
    userId: r.idCoreUsers,
    userName: r.userName,
    setAt: isoRequired(r.setAt),
    maskedHash: r.maskedHash,
  };
}

/** Port `ipAllowlistToView` (relations.ts) — roleCode dari JOIN. */
export function toIpAllowlistView(
  r: IpAllowlistDbRow,
  roleCode: string | null,
): IpAllowlistRule {
  return {
    id: r.id,
    roleCode,
    userId: r.idCoreUsers,
    target: r.target,
    cidr: r.cidr,
    note: r.note,
    createdAt: isoRequired(r.createdAt),
  };
}

@Injectable()
export class SecuritySettingsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  // -------------------------------------------------------------------------
  // MFA
  // -------------------------------------------------------------------------

  /**
   * SATU HALAMAN status MFA per PENGGUNA (paging server): LEFT JOIN
   * core_users × core_user_mfa sehingga pengguna tanpa baris MFA tetap tampil
   * (`mfa: null` = "belum daftar"); `search` lintas kolom nama/username; sort
   * di-whitelist, default `username` asc (port mock yang mengurutkan user by
   * username) + tie-break id.
   */
  async pageMfaStatus(
    exec: Db | Tx,
    req: ParsedPageRequest,
    opts: { search?: string } = {},
  ): Promise<Page<UserMfaStatus>> {
    const needle = opts.search ? `%${opts.search}%` : null;
    const where = needle
      ? (or(
          ilike(coreUsers.name, needle),
          ilike(coreUsers.username, needle),
          ilike(coreUserMfa.userName, needle),
        ) as SQL)
      : undefined;

    const bounds = drizzlePageBounds(req, {
      user_name: coreUsers.name,
      username: coreUsers.username,
      id: coreUsers.id,
    });
    const orderBy: SQL[] = bounds.orderBy.length > 0 ? bounds.orderBy : [];
    orderBy.push(asc(coreUsers.id));

    const [rows, totals] = await Promise.all([
      exec
        .select({ user: coreUsers, mfa: coreUserMfa })
        .from(coreUsers)
        .leftJoin(coreUserMfa, eq(coreUserMfa.idCoreUsers, coreUsers.id))
        .where(where)
        .orderBy(...orderBy)
        .limit(bounds.limit)
        .offset(bounds.offset),
      exec
        .select({ value: count() })
        .from(coreUsers)
        .leftJoin(coreUserMfa, eq(coreUserMfa.idCoreUsers, coreUsers.id))
        .where(where),
    ]);
    return buildPage(
      rows.map((r) => toMfaStatusView(r.user, r.mfa)),
      Number(totals[0]?.value ?? 0),
      req,
    );
  }

  /* ---- statement granular setMfaEnabled (urutan + audit di service) ------ */

  /** User ringkas (id + nama + flag mfa_enabled) — null bila absen (404 service). */
  async muatUserRingkas(
    exec: Db | Tx,
    userId: number,
  ): Promise<{ id: number; name: string; mfaEnabled: boolean } | null> {
    const [user] = await exec
      .select({
        id: coreUsers.id,
        name: coreUsers.name,
        mfaEnabled: coreUsers.mfaEnabled,
      })
      .from(coreUsers)
      .where(eq(coreUsers.id, userId))
      .limit(1);
    return user ?? null;
  }

  /** Baris MFA satu pengguna (PK = FK) — null bila belum mendaftar. */
  async muatMfaUser(exec: Db | Tx, userId: number): Promise<UserMfaDbRow | null> {
    const [row] = await exec
      .select()
      .from(coreUserMfa)
      .where(eq(coreUserMfa.idCoreUsers, userId))
      .limit(1);
    return row ?? null;
  }

  /** Insert baris MFA baru (belum ada) — nilai dibangun service. */
  async insertMfa(exec: Db | Tx, nilai: UserMfaBaru): Promise<void> {
    await exec.insert(coreUserMfa).values(nilai);
  }

  /** Update flag MFA (sudah ada) — confirmedAt dihitung service. */
  async updateMfa(
    exec: Db | Tx,
    userId: number,
    set: { enabled: boolean; confirmedAt: Date | null },
  ): Promise<void> {
    await exec.update(coreUserMfa).set(set).where(eq(coreUserMfa.idCoreUsers, userId));
  }

  /** Sinkron flag `core_users.mfa_enabled`. */
  async updateUserMfaEnabled(
    exec: Db | Tx,
    userId: number,
    enabled: boolean,
  ): Promise<void> {
    await exec
      .update(coreUsers)
      .set({ mfaEnabled: enabled })
      .where(eq(coreUsers.id, userId));
  }

  // -------------------------------------------------------------------------
  // Password history
  // -------------------------------------------------------------------------

  /**
   * SATU HALAMAN riwayat password (paging server): `search` di kolom
   * user_name; sort di-whitelist, default `-set_at` (port mock, terbaru
   * dulu) + tie-break id deterministik.
   */
  async pagePasswordHistory(
    exec: Db | Tx,
    req: ParsedPageRequest,
    opts: { search?: string } = {},
  ): Promise<Page<PasswordHistoryEntry>> {
    const where = opts.search
      ? (ilike(corePasswordHistory.userName, `%${opts.search}%`) as SQL)
      : undefined;

    const bounds = drizzlePageBounds(req, {
      set_at: corePasswordHistory.setAt,
      user_name: corePasswordHistory.userName,
      id: corePasswordHistory.id,
    });
    const orderBy: SQL[] =
      bounds.orderBy.length > 0
        ? bounds.orderBy
        : [desc(corePasswordHistory.setAt)];
    orderBy.push(desc(corePasswordHistory.id));

    const [rows, totals] = await Promise.all([
      exec
        .select()
        .from(corePasswordHistory)
        .where(where)
        .orderBy(...orderBy)
        .limit(bounds.limit)
        .offset(bounds.offset),
      exec
        .select({ value: count() })
        .from(corePasswordHistory)
        .where(where),
    ]);
    return buildPage(
      rows.map(toPasswordHistoryView),
      Number(totals[0]?.value ?? 0),
      req,
    );
  }

  // -------------------------------------------------------------------------
  // IP allowlist
  // -------------------------------------------------------------------------

  /**
   * SATU HALAMAN aturan (paging server) dengan JOIN core_roles untuk
   * `roleCode` view; `search` lintas kolom target/cidr/note; sort
   * di-whitelist, default `id` asc (port mock).
   */
  async pageIpAllowlist(
    exec: Db | Tx,
    req: ParsedPageRequest,
    opts: { search?: string } = {},
  ): Promise<Page<IpAllowlistRule>> {
    const needle = opts.search ? `%${opts.search}%` : null;
    const where = needle
      ? (or(
          ilike(coreIpAllowlist.target, needle),
          ilike(coreIpAllowlist.cidr, needle),
          ilike(coreIpAllowlist.note, needle),
        ) as SQL)
      : undefined;

    const bounds = drizzlePageBounds(req, {
      target: coreIpAllowlist.target,
      cidr: coreIpAllowlist.cidr,
      created_at: coreIpAllowlist.createdAt,
      id: coreIpAllowlist.id,
    });
    const orderBy: SQL[] = bounds.orderBy.length > 0 ? bounds.orderBy : [];
    orderBy.push(asc(coreIpAllowlist.id));

    const [rows, totals] = await Promise.all([
      exec
        .select({ rule: coreIpAllowlist, roleCode: coreRoles.code })
        .from(coreIpAllowlist)
        .leftJoin(coreRoles, eq(coreIpAllowlist.idCoreRoles, coreRoles.id))
        .where(where)
        .orderBy(...orderBy)
        .limit(bounds.limit)
        .offset(bounds.offset),
      exec
        .select({ value: count() })
        .from(coreIpAllowlist)
        .leftJoin(coreRoles, eq(coreIpAllowlist.idCoreRoles, coreRoles.id))
        .where(where),
    ]);
    return buildPage(
      rows.map((r) => toIpAllowlistView(r.rule, r.roleCode ?? null)),
      Number(totals[0]?.value ?? 0),
      req,
    );
  }

  /* ---- statement granular add/remove allowlist (label + audit di service) */

  /** Nama user untuk label target `User: <nama>` — null bila absen (404 service). */
  async muatNamaUser(
    exec: Db | Tx,
    userId: number,
  ): Promise<{ name: string } | null> {
    const [user] = await exec
      .select({ name: coreUsers.name })
      .from(coreUsers)
      .where(eq(coreUsers.id, userId))
      .limit(1);
    return user ?? null;
  }

  /** Role by code untuk label target `Role: <label>` — null bila absen (404 service). */
  async muatRoleByCode(
    exec: Db | Tx,
    roleCode: string,
  ): Promise<{ id: number; role: string } | null> {
    const [role] = await exec
      .select({ id: coreRoles.id, role: coreRoles.role })
      .from(coreRoles)
      .where(eq(coreRoles.code, roleCode))
      .limit(1);
    return role ?? null;
  }

  /** Insert aturan allowlist (FK tetap id numerik) — nilai dibangun service. */
  async insertIpAllowlist(exec: Db | Tx, nilai: IpAllowlistBaru): Promise<void> {
    await exec.insert(coreIpAllowlist).values(nilai);
  }

  /** Aturan allowlist (target + cidr untuk audit before) — null bila absen. */
  async muatIpAllowlist(
    exec: Db | Tx,
    id: number,
  ): Promise<{ target: string; cidr: string } | null> {
    const [row] = await exec
      .select({ target: coreIpAllowlist.target, cidr: coreIpAllowlist.cidr })
      .from(coreIpAllowlist)
      .where(eq(coreIpAllowlist.id, id))
      .limit(1);
    return row ?? null;
  }

  /** Hapus aturan allowlist by id. */
  async deleteIpAllowlist(exec: Db | Tx, id: number): Promise<void> {
    await exec.delete(coreIpAllowlist).where(eq(coreIpAllowlist.id, id));
  }
}
