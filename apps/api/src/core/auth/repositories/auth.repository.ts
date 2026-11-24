/**
 * AuthRepository — SATU-SATUNYA pengguna schema Drizzle di area auth.
 * Query dipindah VERBATIM dari auth.service.ts + jwt-auth.guard.ts
 * (refactor kind-folder; tabel/operator/where/order tidak berubah).
 *
 * Semua method menerima `exec: Db | Tx` sebagai parameter pertama —
 * pemanggil memakai executor transaksi bisnis yang sama (service
 * meneruskan `this.db` di luar tx, `tx` di dalam UnitOfWork).
 */
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, isNull, lt } from "drizzle-orm";

import { DB } from "@/core/database/database-tokens";
import {
  coreAuthTokens,
  coreJenisToken,
  coreLoginAudit,
  coreMenus,
  coreMeta,
  corePasswordHistory,
  coreRoles,
  coreRolesMenus,
  coreSessions,
  coreUsers,
  coreUsersRoles,
  type coreLoginFailReason,
} from "@/core/database/schema/core";
import { hrKaryawan } from "@/core/database/schema/hr";
import type { Db, Tx } from "@/core/database/unit-of-work";

/** Baris `core_users` — dipakai service/guard untuk validasi & view. */
export type CoreUserRow = typeof coreUsers.$inferSelect;
/** Baris `core_sessions` — validitas sesi ditentukan server-side. */
export type CoreSessionRow = typeof coreSessions.$inferSelect;
/** Baris `core_meta` (id 'security' = parameter keamanan autentikasi). */
export type CoreMetaRow = typeof coreMeta.$inferSelect;
/** Login fail reason — enum pg core_login_fail_reason. */
export type LoginFailReason = (typeof coreLoginFailReason.enumValues)[number];
/** Baris `core_auth_tokens` (ddl/81) — token one-time akun CORE. */
export type CoreAuthTokenRow = typeof coreAuthTokens.$inferSelect;

@Injectable()
export class AuthRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * Cari user by username (login sudah lowercase+trim di service) —
   * undefined bila tak terdaftar.
   */
  async cariUserByUsername(
    exec: Db | Tx,
    username: string,
  ): Promise<CoreUserRow | undefined> {
    const [user] = await exec
      .select()
      .from(coreUsers)
      .where(eq(coreUsers.username, username))
      .limit(1);
    return user;
  }

  /** Cari user by id — undefined bila tidak ada. */
  async cariUserById(
    exec: Db | Tx,
    id: number,
  ): Promise<CoreUserRow | undefined> {
    const [user] = await exec
      .select()
      .from(coreUsers)
      .where(eq(coreUsers.id, id))
      .limit(1);
    return user;
  }

  /**
   * Registrasi member portal (D-16): INSERT core_users baru. Username = email
   * (natural key — uq_core_users_username_key, ON CONFLICT DO NOTHING). Null
   * = username sudah terdaftar (pre-check atau race). `aktif` = isActive awal:
   * FALSE untuk registrasi portal (menunggu aktivasi email — ddl/81), TRUE
   * untuk jalur lain bila ada.
   */
  async insertUser(
    exec: Db | Tx,
    input: {
      username: string;
      email: string;
      nama: string;
      passwordHash: string;
      aktif: boolean;
    },
  ): Promise<CoreUserRow | null> {
    const rows = await exec
      .insert(coreUsers)
      .values({
        username: input.username,
        email: input.email,
        name: input.nama,
        passwordHash: input.passwordHash,
        isActive: input.aktif,
        mustChangePassword: false,
      })
      .onConflictDoNothing({ target: coreUsers.username })
      .returning();
    return rows[0] ?? null;
  }

  /** Id role by kode — undefined bila role belum di-seed. */
  async cariRoleIdByKode(
    exec: Db | Tx,
    kode: string,
  ): Promise<number | undefined> {
    const [role] = await exec
      .select({ id: coreRoles.id })
      .from(coreRoles)
      .where(eq(coreRoles.code, kode))
      .limit(1);
    return role?.id;
  }

  /** Tugaskan role ke user (junction — idempoten; assigner = user sendiri). */
  async assignRoleUser(
    exec: Db | Tx,
    input: { idCoreUsers: number; idCoreRoles: number; idCoreUsersAssignedBy: number },
  ): Promise<void> {
    await exec
      .insert(coreUsersRoles)
      .values({
        idCoreUsers: input.idCoreUsers,
        idCoreRoles: input.idCoreRoles,
        idCoreUsersAssignedBy: input.idCoreUsersAssignedBy,
      })
      .onConflictDoNothing();
  }

  /** Status aktif user by id (validasi guard) — undefined bila tidak ada. */
  async cariAktifUserById(
    exec: Db | Tx,
    id: number,
  ): Promise<{ isActive: boolean } | undefined> {
    const [account] = await exec
      .select({ isActive: coreUsers.isActive })
      .from(coreUsers)
      .where(eq(coreUsers.id, id))
      .limit(1);
    return account;
  }

  /** Catat kegagalan password: naikkan attempts + kunci bila ambang lolos. */
  async kunciGagalLogin(
    exec: Db | Tx,
    id: number,
    failedLoginAttempts: number,
    lockedUntil: Date | null,
  ): Promise<void> {
    await exec
      .update(coreUsers)
      .set({ failedLoginAttempts, lockedUntil })
      .where(eq(coreUsers.id, id));
  }

  /**
   * Sukses login: reset attempts + unlock + last_login_at; hash argon2
   * hasil upgrade-on-login ditulis sekalian (idempoten, null = tanpa
   * upgrade — keputusan audit P1).
   */
  async resetLoginSukses(
    exec: Db | Tx,
    id: number,
    now: Date,
    upgradedHash: string | null,
  ): Promise<void> {
    await exec
      .update(coreUsers)
      .set({
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: now,
        ...(upgradedHash ? { passwordHash: upgradedHash } : {}),
      })
      .where(eq(coreUsers.id, id));
  }

  /** INSERT sesi login — kembalikan id baris baru. */
  async insertSesi(
    exec: Db | Tx,
    values: typeof coreSessions.$inferInsert,
  ): Promise<number> {
    const [session] = await exec
      .insert(coreSessions)
      .values(values)
      .returning({ id: coreSessions.id });
    return session.id;
  }

  /** INSERT baris core_login_audit (sukses maupun gagal). */
  async insertLoginAudit(
    exec: Db | Tx,
    values: typeof coreLoginAudit.$inferInsert,
  ): Promise<void> {
    await exec.insert(coreLoginAudit).values(values);
  }

  /** Cari sesi by id — undefined bila tidak ada. */
  async cariSesiById(
    exec: Db | Tx,
    id: number,
  ): Promise<CoreSessionRow | undefined> {
    const [ses] = await exec
      .select()
      .from(coreSessions)
      .where(eq(coreSessions.id, id))
      .limit(1);
    return ses;
  }

  /** Tutup sesi: is_valid = false + logout_at (logout mandiri). */
  async tutupSesi(exec: Db | Tx, id: number): Promise<void> {
    await exec
      .update(coreSessions)
      .set({ isValid: false, logoutAt: new Date() })
      .where(eq(coreSessions.id, id));
  }

  /**
   * Lookup karyawan HR ter-link ke user (hr_karyawan.id_core_users) —
   * null bila tak ber-link (HR-BR06); dipakai mandiri HR (check-in,
   * pengajuan cuti) agar FE tak lagi menebak dari baris pertama list.
   */
  async cariKaryawanTerlink(
    exec: Db | Tx,
    idCoreUsers: number,
  ): Promise<{ id: number } | null> {
    const [row] = await exec
      .select({ id: hrKaryawan.id })
      .from(hrKaryawan)
      .where(
        and(eq(hrKaryawan.idCoreUsers, idCoreUsers), isNull(hrKaryawan.deletedAt)),
      )
      .limit(1);
    return row ?? null;
  }

  /** Baris core_meta id 'security' — undefined bila baris hilang. */
  async cariSecurityMeta(exec: Db | Tx): Promise<CoreMetaRow | undefined> {
    const [row] = await exec
      .select()
      .from(coreMeta)
      .where(eq(coreMeta.id, "security"))
      .limit(1);
    return row;
  }

  /** Ganti password: hash baru + timestamp + reset must_change_password. */
  async updatePassword(
    exec: Db | Tx,
    id: number,
    values: {
      passwordHash: string;
      passwordChangedAt: Date;
      mustChangePassword: boolean;
    },
  ): Promise<void> {
    await exec
      .update(coreUsers)
      .set(values)
      .where(eq(coreUsers.id, id));
  }

  /** Catat password_history (masked) setelah ganti password. */
  async insertPasswordHistory(
    exec: Db | Tx,
    values: typeof corePasswordHistory.$inferInsert,
  ): Promise<void> {
    await exec.insert(corePasswordHistory).values(values);
  }

  /**
   * Port `withRoles` v2: roles user = JOIN junction `core_users_roles` →
   * `core_roles` (MULTI-ROLE — tanpa kolom role tunggal di core_users).
   */
  async muatRolesUser(exec: Db | Tx, userId: number) {
    return exec
      .select({
        code: coreRoles.code,
        role: coreRoles.role,
        description: coreRoles.description,
      })
      .from(coreUsersRoles)
      .innerJoin(coreRoles, eq(coreRoles.id, coreUsersRoles.idCoreRoles))
      .where(eq(coreUsersRoles.idCoreUsers, userId))
      .orderBy(asc(coreRoles.code));
  }

  /**
   * Menu milik SEMUA role user (`core_menus` JOIN `core_roles_menus` JOIN
   * junction) — DATAR, distinct, urut kolom `order` (id sebagai tie-break).
   */
  async muatMenusUser(exec: Db | Tx, userId: number) {
    return exec
      .selectDistinct({
        id: coreMenus.id,
        text: coreMenus.text,
        urlPath: coreMenus.urlPath,
        order: coreMenus.orderIndex,
        parent: coreMenus.parent,
        icon: coreMenus.icon,
        externalHref: coreMenus.externalHref,
      })
      .from(coreMenus)
      .innerJoin(coreRolesMenus, eq(coreRolesMenus.idCoreMenus, coreMenus.id))
      .innerJoin(
        coreUsersRoles,
        eq(coreUsersRoles.idCoreRoles, coreRolesMenus.idCoreRoles),
      )
      .where(eq(coreUsersRoles.idCoreUsers, userId))
      .orderBy(asc(coreMenus.orderIndex), asc(coreMenus.id));
  }

  /** User memegang role ber-kode (junction core_users_roles — mis. ecom_member)? */
  async punyaRoleKode(
    exec: Db | Tx,
    userId: number,
    kode: string,
  ): Promise<boolean> {
    const [row] = await exec
      .select({ id: coreUsersRoles.id })
      .from(coreUsersRoles)
      .innerJoin(coreRoles, eq(coreRoles.id, coreUsersRoles.idCoreRoles))
      .where(
        and(eq(coreUsersRoles.idCoreUsers, userId), eq(coreRoles.code, kode)),
      )
      .limit(1);
    return row != null;
  }

  /* -------------------------------------------------------------- */
  /* Token one-time akun CORE — core_auth_tokens (ddl/81)            */
  /* -------------------------------------------------------------- */

  /** INSERT baris token (hash SHA-256 — mentah tidak pernah disimpan). */
  async insertAuthToken(
    exec: Db | Tx,
    values: typeof coreAuthTokens.$inferInsert,
  ): Promise<CoreAuthTokenRow> {
    const [row] = await exec.insert(coreAuthTokens).values(values).returning();
    return row;
  }

  /** Cari token hidup by hash + jenis — undefined bila tidak ada. */
  async cariAuthTokenByHash(
    exec: Db | Tx,
    tokenHash: string,
    jenis: (typeof coreJenisToken.enumValues)[number],
  ): Promise<CoreAuthTokenRow | undefined> {
    const [row] = await exec
      .select()
      .from(coreAuthTokens)
      .where(
        and(
          eq(coreAuthTokens.tokenHash, tokenHash),
          eq(coreAuthTokens.jenis, jenis),
          isNull(coreAuthTokens.deletedAt),
        ),
      )
      .limit(1);
    return row;
  }

  /** Tandai token terpakai (one-time — dipakai_at) + refresh updated_at. */
  async tandaiTokenDipakai(exec: Db | Tx, id: number, now: Date): Promise<void> {
    await exec
      .update(coreAuthTokens)
      .set({ dipakaiAt: now, updatedAt: now })
      .where(eq(coreAuthTokens.id, id));
  }

  /**
   * Cabut token AKTIVASI yang belum terpakai milik user (kirim-ulang —
   * satu token aktif per user): soft-delete deleted_at (pola soft-delete —
   * riwayat permintaan selamat).
   */
  async cabutTokenAktivasiBelumPakai(
    exec: Db | Tx,
    idCoreUsers: number,
    now: Date,
  ): Promise<void> {
    await exec
      .update(coreAuthTokens)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(coreAuthTokens.idCoreUsers, idCoreUsers),
          eq(coreAuthTokens.jenis, "AKTIVASI"),
          isNull(coreAuthTokens.dipakaiAt),
          isNull(coreAuthTokens.deletedAt),
        ),
      );
  }

  /** Aktifkan akun (pasca-aktivasi): isActive = true + reset lockout. */
  async aktifkanUser(exec: Db | Tx, id: number, now: Date): Promise<void> {
    await exec
      .update(coreUsers)
      .set({ isActive: true, failedLoginAttempts: 0, lockedUntil: null, updatedAt: now })
      .where(eq(coreUsers.id, id));
  }

  /**
   * Hapus token kedaluwarsa (sweep [SESSION] — hard delete; nilai tak
   * berharga: satu-time, jejak kirim email ada di core_mail_log). Terpakai
   * pun ikut bila berlaku_hingga sudah lewat — index ix_core_auth_tokens_sweeper.
   */
  async hapusTokenKedaluwarsa(exec: Db | Tx, sebelum: Date): Promise<number> {
    const rows = await exec
      .delete(coreAuthTokens)
      .where(lt(coreAuthTokens.berlakuHingga, sebelum))
      .returning({ id: coreAuthTokens.id });
    return rows.length;
  }
}
