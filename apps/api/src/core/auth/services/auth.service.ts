/**
 * Service autentikasi — PORT `apps/web/src/db/auth.ts` ke server dengan
 * penutupan risiko P1 (docs/audit-backend-core.md §C):
 *   - verifikasi password argon2 di server (seed plaintext → upgrade-on-login);
 *   - lockout state server-side (`failed_login_attempts` + `locked_until`
 *     diupdate dalam transaksi);
 *   - TTL sesi divalidasi server-side per request (JwtAuthGuard → core_sessions);
 *   - audit login + trail ditulis dalam transaksi yang sama dengan INSERT sesi.
 *
 * Alur login (urutan & pesan = kode asli `authenticate`):
 *   user tak dikenal → inactive → locked → verifikasi password (lockout)
 *   → sukses: reset attempts + INSERT core_sessions + core_login_audit
 *   + core_audit_trail dalam SATU UnitOfWork.withTransaction.
 *
 * Refactor kind-folder: SEMUA query pindah ke AuthRepository VERBATIM —
 * service murni orkestrasi (argon2, transaksi, urutan validasi, kode/pesan
 * error; cache/lookup permission tetap di sini via compiler RBAC).
 */
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { hash as argon2Hash, verify as argon2Verify } from "argon2";

import { AuditService } from "@/core/audit";
import { EnvService } from "@/core/config/services/env.service";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db, type Tx } from "@/core/database";
import { kemasHtmlEmail, MailerService } from "@/core/mailer";
import { newEntityId } from "@/core/numbering";
import { PermissionCompilerService } from "@/core/rbac";
import type { RegisterInput } from "@nexierp/schemas";

import { AuthRepository } from "@/core/auth/repositories/auth.repository";
import type {
  CoreUserRow,
  LoginFailReason,
} from "@/core/auth/repositories/auth.repository";
import type { AccessTokenPayload } from "@/core/auth/types/auth-types";
import {
  jwtAccessSecret,
  jwtAccessTtl,
  jwtRefreshSecret,
} from "@/core/auth/shared/jwt-secrets";

/** Parameter keamanan autentikasi (baris core_meta id 'security'). */
export interface SecuritySettings {
  maxFailedAttempts: number;
  lockoutMinutes: number;
  sessionTtlHours: number;
}

/** Default = DEFAULT_SECURITY_SETTINGS mockup (types.ts modul system). */
export const DEFAULT_SECURITY_SETTINGS: SecuritySettings = {
  maxFailedAttempts: 5,
  lockoutMinutes: 60,
  sessionTtlHours: 12,
};

/**
 * Info satu role pada sesi user — hasil JOIN junction `core_users_roles` →
 * `core_roles` (RBAC v2: 1 user MULTI-ROLE, tanpa role utama).
 */
export interface SessionUserRoleInfo {
  code: string;
  role: string;
  description: string | null;
}

/** View sesi hasil login/refresh — untuk respons API. */
export interface SessionView {
  sessionId: number;
  user: {
    id: number;
    username: string;
    fullName: string;
    roles: SessionUserRoleInfo[];
  };
  /** Permission string efektif via compiler RBAC. */
  permissionSet: string[];
  loginAt: string;
  expiresAt: string;
}

/**
 * Satu item menu `/auth/me` — DATAR (bukan tree di iterasi ini), urut
 * kolom `order`. `parent` disertakan agar client bisa menyusun tree.
 */
export interface MenuItemView {
  id: number;
  text: string;
  urlPath: string | null;
  order: number | null;
  parent: number | null;
  /** Nama ikon lucide (string `core_menus.icon`) — dirender sidebar. */
  icon: string | null;
  /** Link eksternal (url_path NULL) — belum dikonsumsi sidebar. */
  externalHref: string | null;
}

/** View GET /auth/me — user + roles + permission efektif + menus. */
export interface MeView {
  id: number;
  username: string;
  fullName: string;
  department: string;
  email: string;
  roles: SessionUserRoleInfo[];
  /** Permission code efektif (`{modul}.{fitur}.{method}`). */
  permissions: string[];
  /** Menu gabungan semua role user — datar, urut `order`. */
  menus: MenuItemView[];
  /**
   * id `hr_karyawan` ter-link ke user ini (`hr_karyawan.id_core_users`) —
   * null bila akun belum ter-link (HR-BR06; mandiri HR cek ini sebelum
   * check-in/pengajuan). Field opsional — kontrak lama tetap utuh.
   */
  idHrKaryawan?: number | null;
}

/** Pasangan token + view sesi. */
export interface TokenPairResult {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  /** Detik sampai access token kedaluwarsa. */
  expiresIn: number;
  session: SessionView;
}

/** Aktor audit untuk logout (dari req.user — JWT). */
export interface LogoutActor {
  idCoreUsers: number | null;
  actorName: string;
  ipAddress?: string;
  userAgent?: string;
}

/**
 * Respons POST /auth/register — akun dibuat NONAKTIF; tautan aktivasi
 * dikirim ke email (ddl/81). TANPA token/sesi — login ditolak sampai
 * aktivasi sukses.
 */
export interface RegisterResultView {
  email: string;
  status: "MENUNGGU_AKTIVASI";
}

const AUTH_401 = (message: string) => ({
  statusCode: 401,
  code: "AUTH-401",
  message,
});

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly unitOfWork: UnitOfWork,
    private readonly authRepository: AuthRepository,
    private readonly audit: AuditService,
    private readonly compiler: PermissionCompilerService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly env: EnvService,
    private readonly mailer: MailerService,
  ) {}

  /* ---------------------------------------------------------------- */
  /* Login                                                            */
  /* ---------------------------------------------------------------- */

  /**
   * Autentikasi username/password — pesan & urutan cek persis kode asli
   * `authenticate` (auth.ts:135). Membuat sesi + token, mengembalikan
   * tokenPair + sessionView.
   */
  async login(
    rawUsername: string,
    password: string,
    ip: string,
    userAgent: string,
  ): Promise<TokenPairResult> {
    const uname = rawUsername.trim().toLowerCase();
    const settings = await this.getSecuritySettings();
    const safeIp = ip || "-";
    const safeUa = userAgent || "unknown";

    const user = await this.authRepository.cariUserByUsername(this.db, uname);

    // 1) Username tak terdaftar — pesan netral, audit unknown_user.
    if (!user) {
      await this.writeLoginFailure({
        idCoreUsers: null,
        usernameTried: uname,
        failReason: "unknown_user",
        actorName: uname,
        ipAddress: safeIp,
        userAgent: safeUa,
      });
      throw new UnauthorizedException(AUTH_401("Username tidak terdaftar."));
    }

    // 2) Akun nonaktif — bedakan member portal yang BELUM AKTIVASI email
    //    (registrasi core_users.is_active=false, ddl/81) dari akun
    //    dinonaktifkan admin: pesan mengarah ke tautan aktivasi email.
    if (!user.isActive) {
      await this.writeLoginFailure({
        idCoreUsers: user.id,
        usernameTried: uname,
        failReason: "inactive",
        actorName: user.name,
        ipAddress: safeIp,
        userAgent: safeUa,
      });
      const memberPortal = await this.authRepository.punyaRoleKode(
        this.db,
        user.id,
        "ecom_member",
      );
      throw new UnauthorizedException(
        memberPortal
          ? AUTH_401(
              "Akun belum diaktivasi — buka tautan aktivasi yang dikirim ke email Anda, atau minta tautan baru di halaman masuk.",
            )
          : AUTH_401("Akun dinonaktifkan. Hubungi administrator."),
      );
    }

    // 3) Terkunci (locked_until > now) — cek SEBELUM verifikasi password.
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      await this.writeLoginFailure({
        idCoreUsers: user.id,
        usernameTried: uname,
        failReason: "locked",
        actorName: user.name,
        ipAddress: safeIp,
        userAgent: safeUa,
      });
      const until = user.lockedUntil.toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
      });
      throw new UnauthorizedException(
        AUTH_401(
          `Akun terkunci sementara (hingga ${until}) karena terlalu banyak percobaan gagal.`,
        ),
      );
    }

    // 4) Verifikasi password — argon2, atau plaintext seed (upgrade-on-login).
    const passwordOk = await this.verifyPassword(user.passwordHash, password);
    if (!passwordOk) {
      const failed = user.failedLoginAttempts + 1;
      const locked = failed >= settings.maxFailedAttempts;
      const lockedUntil = locked
        ? new Date(Date.now() + settings.lockoutMinutes * 60_000)
        : user.lockedUntil;

      await this.unitOfWork.withTransaction(async (tx) => {
        await this.authRepository.kunciGagalLogin(
          tx,
          user.id,
          failed,
          lockedUntil,
        );
        await this.writeLoginFailureIn(tx, {
          idCoreUsers: user.id,
          usernameTried: uname,
          failReason: locked ? "locked" : "wrong_password",
          actorName: user.name,
          ipAddress: safeIp,
          userAgent: safeUa,
        });
      });

      throw new UnauthorizedException(
        AUTH_401(
          locked
            ? `Password salah ${failed}× — akun terkunci ${settings.lockoutMinutes} menit.`
            : `Password salah (percobaan ${failed}/${settings.maxFailedAttempts}).`,
        ),
      );
    }

    // 5) Sukses — upgrade-on-login password seed plaintext (idempoten):
    //    hash sekali DI LUAR tx (kerja CPU argon2), tulis di dalam tx.
    const needsUpgrade = !user.passwordHash.startsWith("$argon2");
    const upgradedHash = needsUpgrade ? await argon2Hash(password) : null;

    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + settings.sessionTtlHours * 3_600_000,
    );

    const sessionId = await this.unitOfWork.withTransaction(async (tx) => {
      await this.authRepository.resetLoginSukses(
        tx,
        user.id,
        now,
        upgradedHash,
      );

      // device_key = uuid acak per login (mockup: identitas browser
      // localStorage — di server setiap login = perangkat baru).
      const newSessionId = await this.authRepository.insertSesi(tx, {
        idCoreUsers: user.id,
        userName: user.name,
        deviceKey: randomUUID(),
        loginAt: now,
        expiresAt,
        logoutAt: null,
        revokedAt: null,
        ipAddress: safeIp,
        userAgent: safeUa,
        device: "Browser",
        isValid: true,
      });

      await this.authRepository.insertLoginAudit(tx, {
        idCoreUsers: user.id,
        usernameTried: uname,
        success: true,
        failReason: null,
        ipAddress: safeIp,
        userAgent: safeUa,
        attemptedAt: now,
      });
      // Audit trail pusat — SATU transaksi dengan INSERT sesi (aturan §7).
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "login",
          entityId: uname,
          action: "login",
          afterValue: { session: newSessionId },
          severity: "info",
          actor: {
            idCoreUsers: user.id,
            actorName: user.name,
            ipAddress: safeIp,
            userAgent: safeUa,
          },
        },
      ]);
      return newSessionId;
    });

    const session = await this.buildSessionView(
      user,
      sessionId,
      now,
      expiresAt,
    );
    return {
      ...(await this.issueTokens(user.id, user.username, sessionId, expiresAt)),
      tokenType: "Bearer",
      session,
    };
  }

  /* ---------------------------------------------------------------- */
  /* Register — daftar member portal (D-16) + aktivasi email (ddl/81)  */
  /* ---------------------------------------------------------------- */

  /**
   * Registrasi member portal: akun = `core_users` (username = email,
   * NONAKTIF sampai aktivasi email) + role `ecom_member` (junction, assigner
   * = user sendiri) + token aktivasi one-time (`core_auth_tokens` — ddl/81)
   * + audit — SATU transaksi. Sandi di-hash argon2 DI LUAR tx (kerja CPU).
   *
   * TANPA sesi/auto-login: tautan `<ECOM_PORTAL_URL>/aktivasi?token=…`
   * dikirim ke email pasca-commit — kegagalan SMTP TIDAK membalikkan
   * registrasi (tercatat core_mail_log; member memakai kirim-ulang).
   */
  async register(
    input: RegisterInput,
    ip: string,
    userAgent: string,
  ): Promise<RegisterResultView> {
    const username = input.email.trim().toLowerCase();
    const safeIp = ip || "-";
    const safeUa = userAgent || "unknown";

    // 1) Pre-check unik — email = username (natural key core_users).
    const ada = await this.authRepository.cariUserByUsername(this.db, username);
    if (ada) {
      throw new ConflictException(
        "Email sudah terdaftar — gunakan email lain atau masuk.",
      );
    }

    // 2) Hash argon2 DI LUAR tx.
    const passwordHash = await argon2Hash(input.sandi);

    // 3) Token aktivasi — mentah hanya hidup di email; DB simpan SHA-256.
    const token = this.buatTokenAktivasi();

    const user = await this.unitOfWork.withTransaction(async (tx) => {
      const user = await this.authRepository.insertUser(tx, {
        username,
        email: username,
        nama: input.nama.trim(),
        passwordHash,
        aktif: false, // menunggu aktivasi email — tidak bisa login dulu
      });
      if (!user) {
        // Race antar-transaksi — baris dibuat pemanggil lain.
        throw new ConflictException(
          "Email sudah terdaftar — gunakan email lain atau masuk.",
        );
      }
      const roleId = await this.authRepository.cariRoleIdByKode(tx, "ecom_member");
      if (roleId != null) {
        await this.authRepository.assignRoleUser(tx, {
          idCoreUsers: user.id,
          idCoreRoles: roleId,
          idCoreUsersAssignedBy: user.id,
        });
      }
      await this.authRepository.insertAuthToken(tx, {
        entityId: newEntityId(),
        idCoreUsers: user.id,
        jenis: "AKTIVASI",
        tokenHash: token.hash,
        berlakuHingga: token.berlakuHingga,
      });
      // Audit trail pusat — SATU transaksi dengan INSERT user (aturan §7).
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "register",
          entityId: username,
          action: "register",
          afterValue: { role: "ecom_member", menunggu_aktivasi: true },
          severity: "info",
          actor: {
            idCoreUsers: user.id,
            actorName: user.name,
            ipAddress: safeIp,
            userAgent: safeUa,
          },
        },
      ]);
      return user;
    });

    // 4) Email aktivasi pasca-commit (non-transaksional) — kegagalan SMTP
    //    tidak membalikkan registrasi; pemulihan via kirim-ulang.
    await this.kirimEmailAktivasi(user, token.mentah);

    return { email: username, status: "MENUNGGU_AKTIVASI" };
  }

  /* ---------------------------------------------------------------- */
  /* Aktivasi email — core_auth_tokens (ddl/81)                       */
  /* ---------------------------------------------------------------- */

  /**
   * Aktivasi akun via token dari email — one-time + TTL 24 jam. Idempoten
   * untuk klik ganda (token ditandai terpakai, jawaban tetap ok).
   */
  async aktivasi(tokenMentah: string): Promise<{ ok: true }> {
    const tokenHash = sha256Hex(tokenMentah);
    const now = new Date();
    const token = await this.authRepository.cariAuthTokenByHash(
      this.db,
      tokenHash,
      "AKTIVASI",
    );
    const kadaluarsa =
      token == null ||
      token.dipakaiAt != null ||
      token.berlakuHingga.getTime() <= now.getTime();
    if (kadaluarsa || token == null) {
      throw new BadRequestException({
        statusCode: 400,
        code: "VAL-400",
        message:
          "Token aktivasi tidak valid atau kedaluwarsa — minta tautan baru melalui halaman masuk.",
      });
    }
    const user = await this.authRepository.cariUserById(this.db, token.idCoreUsers);
    if (!user) {
      throw new BadRequestException({
        statusCode: 400,
        code: "VAL-400",
        message: "Token aktivasi tidak valid atau kedaluwarsa — minta tautan baru melalui halaman masuk.",
      });
    }

    await this.unitOfWork.withTransaction(async (tx) => {
      await this.authRepository.tandaiTokenDipakai(tx, token.id, now);
      if (!user.isActive) {
        await this.authRepository.aktifkanUser(tx, user.id, now);
        // Audit trail — aktivasi sukses SATU transaksi (aturan §7).
        await this.audit.append(tx, [
          {
            moduleKey: "system",
            entityType: "user",
            entityId: user.username,
            action: "aktivasi_email",
            afterValue: { is_active: true },
            severity: "info",
            actor: { idCoreUsers: user.id, actorName: user.name },
          },
        ]);
      }
    });
    return { ok: true };
  }

  /**
   * Kirim ulang tautan aktivasi — SELALU jawab ok (anti-enumerasi email):
   * email tak dikenal / akun sudah aktif = no-op diam. Satu token AKTIVASI
   * aktif per user — yang belum terpakai dicabut (soft-delete).
   */
  async kirimUlangAktivasi(emailRaw: string): Promise<{ ok: true }> {
    const username = emailRaw.trim().toLowerCase();
    const user = await this.authRepository.cariUserByUsername(this.db, username);
    if (!user || user.isActive) return { ok: true };

    const token = this.buatTokenAktivasi();
    await this.unitOfWork.withTransaction(async (tx) => {
      await this.authRepository.cabutTokenAktivasiBelumPakai(
        tx,
        user.id,
        new Date(),
      );
      await this.authRepository.insertAuthToken(tx, {
        entityId: newEntityId(),
        idCoreUsers: user.id,
        jenis: "AKTIVASI",
        tokenHash: token.hash,
        berlakuHingga: token.berlakuHingga,
      });
    });
    await this.kirimEmailAktivasi(user, token.mentah);
    return { ok: true };
  }

  /**
   * Sweep [SESSION] `core_auth_tokens` — hapus token kedaluwarsa (terpakai
   * maupun tidak; jejak kirim email tetap di core_mail_log). Dipanggil job
   * `TokenSweepJob` (SATU siklus = SATU delegasi service).
   */
  async sweepTokenKedaluwarsa(): Promise<number> {
    return this.authRepository.hapusTokenKedaluwarsa(this.db, new Date());
  }

  /* ---------------------------------------------------------------- */
  /* Refresh                                                          */
  /* ---------------------------------------------------------------- */

  /**
   * Tukar refresh token dengan access token baru (dan refresh token baru —
   * rotasi). Validitas ditentukan baris core_sessions (is_valid, belum
   * revoked/logout, expires_at > now) + user masih aktif.
   */
  async refresh(
    refreshToken: string,
    ip: string,
    userAgent: string,
  ): Promise<TokenPairResult> {
    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(refreshToken, {
        secret: jwtRefreshSecret(this.config),
      });
    } catch {
      throw new UnauthorizedException(AUTH_401("Refresh token tidak valid."));
    }
    if (!payload?.sid || !payload?.sub || !payload?.username) {
      throw new UnauthorizedException(AUTH_401("Refresh token tidak valid."));
    }

    const session = await this.authRepository.cariSesiById(
      this.db,
      Number(payload.sid),
    );
    if (
      !session ||
      !session.isValid ||
      session.revokedAt != null ||
      session.logoutAt != null ||
      session.expiresAt.getTime() <= Date.now()
    ) {
      throw new UnauthorizedException(
        AUTH_401("Sesi sudah berakhir — silakan login kembali."),
      );
    }

    const user = await this.authRepository.cariUserById(
      this.db,
      session.idCoreUsers,
    );
    if (!user || !user.isActive) {
      throw new UnauthorizedException(
        AUTH_401("Akun dinonaktifkan. Hubungi administrator."),
      );
    }

    const sessionView = await this.buildSessionView(
      user,
      session.id,
      session.loginAt,
      session.expiresAt,
    );
    return {
      ...(await this.issueTokens(
        user.id,
        user.username,
        session.id,
        session.expiresAt,
      )),
      tokenType: "Bearer",
      session: sessionView,
    };
  }

  /* ---------------------------------------------------------------- */
  /* Logout                                                           */
  /* ---------------------------------------------------------------- */

  /**
   * Tutup sesi: is_valid = false + logout_at (port `logout` mockup;
   * revoked_at dipakai alur admin revokeSession). Audit trail 'logout'
   * dalam transaksi yang sama. Idempoten untuk sesi yang sudah tidak ada.
   */
  async logout(sessionId: number, actor?: LogoutActor): Promise<void> {
    await this.unitOfWork.withTransaction(async (tx) => {
      const ses = await this.authRepository.cariSesiById(tx, sessionId);
      if (!ses) return;

      await this.authRepository.tutupSesi(tx, sessionId);

      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "login",
          entityId: ses.userName,
          action: "logout",
          afterValue: { session: sessionId },
          severity: "info",
          actor: {
            // Aktor dari JWT; fallback = pemilik sesi (server-derived).
            idCoreUsers: actor?.idCoreUsers ?? ses.idCoreUsers,
            actorName: actor?.actorName ?? ses.userName,
            ipAddress: actor?.ipAddress,
            userAgent: actor?.userAgent,
          },
        },
      ]);
    });
  }

  /* ---------------------------------------------------------------- */
  /* Me                                                               */
  /* ---------------------------------------------------------------- */

  /** User + roles + permission efektif + menus (GET /auth/me). */
  async me(userId: number): Promise<MeView> {
    const user = await this.authRepository.cariUserById(this.db, userId);
    if (!user) {
      throw new UnauthorizedException(AUTH_401("Pengguna tidak ditemukan."));
    }
    const [roles, permissions, menus, karyawan] = await Promise.all([
      this.loadRoles(user.id),
      this.compiler.getUserPermissionSet(user.id),
      this.loadMenus(user.id),
      this.cariKaryawanTerlink(user.id),
    ]);
    return {
      id: user.id,
      username: user.username,
      fullName: user.name,
      // Nullable sejak ddl/65 D-16 (user portal non-staf) — kontrak MeView
      // tetap string: NULL dirender kosong.
      department: user.department ?? "",
      email: user.email,
      roles,
      permissions,
      menus,
      idHrKaryawan: karyawan?.id ?? null,
    };
  }

  /** Karyawan HR ter-link ke user — delegasi repo (null bila tak ber-link). */
  private async cariKaryawanTerlink(
    idCoreUsers: number,
  ): Promise<{ id: number } | null> {
    return this.authRepository.cariKaryawanTerlink(this.db, idCoreUsers);
  }

  /* ---------------------------------------------------------------- */
  /* Settings (port getSecuritySettings)                              */
  /* ---------------------------------------------------------------- */

  /**
   * Sumber setelan = baris `core_meta` id 'security' — persis mockup
   * `getSecuritySettings` (db.ts). Fallback default bila baris hilang.
   */
  async getSecuritySettings(): Promise<SecuritySettings> {
    const row = await this.authRepository.cariSecurityMeta(this.db);
    const value = row?.value as Partial<SecuritySettings> | undefined;
    return {
      maxFailedAttempts: numberOf(
        value?.maxFailedAttempts,
        DEFAULT_SECURITY_SETTINGS.maxFailedAttempts,
      ),
      lockoutMinutes: numberOf(
        value?.lockoutMinutes,
        DEFAULT_SECURITY_SETTINGS.lockoutMinutes,
      ),
      sessionTtlHours: numberOf(
        value?.sessionTtlHours,
        DEFAULT_SECURITY_SETTINGS.sessionTtlHours,
      ),
    };
  }

  /**
   * Ganti password MANDIRI (user bersesi): verifikasi password saat ini,
   * hash argon2 password baru, catat password_history (masked), reset
   * `must_change_password`, dan audit trail — satu transaksi.
   */
  async changePassword(
    userId: number,
    currentPassword: string,
    newPassword: string,
    ipAddress: string,
    userAgent: string,
  ): Promise<{ ok: true }> {
    if (newPassword.length < 6) {
      throw new BadRequestException({
        statusCode: 400,
        code: "VAL-400",
        message: "Password baru minimal 6 karakter.",
      });
    }
    if (newPassword === currentPassword) {
      throw new BadRequestException({
        statusCode: 400,
        code: "VAL-400",
        message: "Password baru sama dengan password saat ini.",
      });
    }
    const user = await this.authRepository.cariUserById(this.db, userId);
    if (!user) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: "AUTH-401",
        message: "Sesi tidak valid.",
      });
    }
    const currentOk = await this.verifyPassword(
      user.passwordHash,
      currentPassword,
    );
    if (!currentOk) {
      throw new BadRequestException({
        statusCode: 400,
        code: "VAL-400",
        message: "Password saat ini salah.",
      });
    }
    const newHash = await argon2Hash(newPassword);
    await this.unitOfWork.withTransaction(async (tx) => {
      await this.authRepository.updatePassword(tx, userId, {
        passwordHash: newHash,
        passwordChangedAt: new Date(),
        mustChangePassword: false,
      });
      await this.authRepository.insertPasswordHistory(tx, {
        idCoreUsers: userId,
        userName: user.name,
        setAt: new Date(),
        maskedHash: `${newPassword.slice(0, 4)}${"•".repeat(12)}`,
      });
      await this.audit.append(tx, [
        {
          moduleKey: "system",
          entityType: "user",
          entityId: user.username,
          action: "change_password",
          afterValue: { must_change_password: false },
          severity: "warning",
          actor: {
            idCoreUsers: userId,
            actorName: user.username,
            ipAddress,
            userAgent,
          },
        },
      ]);
    });
    return { ok: true };
  }

  /* ---------------------------------------------------------------- */
  /* Internal                                                         */
  /* ---------------------------------------------------------------- */

  /**
   * Buat token aktivasi baru — mentah 64-hex (32 byte acak) hanya hidup di
   * email; DB simpan SHA-256 (`core_auth_tokens.token_hash`). TTL 24 jam.
   */
  private buatTokenAktivasi(): { mentah: string; hash: string; berlakuHingga: Date } {
    const mentah = randomBytes(32).toString("hex");
    return {
      mentah,
      hash: sha256Hex(mentah),
      berlakuHingga: new Date(Date.now() + TTL_AKTIVASI_MS),
    };
  }

  /**
   * Email aktivasi (non-transaksional) — tautan `<ECOM_PORTAL_URL>/aktivasi
   * ?token=…`; hasil tercatat core_mail_log (jenis AKTIVASI_MEMBER). Tidak
   * pernah LEMPAR apa pun — seluruh isi dijaga try/catch: kegagalan konfig/
   * SMTP tidak boleh membalikkan registrasi (bukti: 500 produksi 2026-11-22
   * saat env tautan hilang crash pasca-commit); pemulihan via kirim-ulang.
   */
  private async kirimEmailAktivasi(
    user: CoreUserRow,
    tokenMentah: string,
  ): Promise<void> {
    try {
      const dasar = this.env.ecomPortalUrl.replace(/\/+$/, "");
      const tautan = `${dasar}/aktivasi?token=${tokenMentah}`;
      const { html, teks } = kemasHtmlEmail({
        judul: "Aktivasi Akun Member",
        sapaan: `Halo ${user.name},`,
        paragraf: [
          "Terima kasih telah mendaftar di NEXIERP. Satu langkah lagi — aktivasi akun Anda agar bisa masuk dan mulai berbelanja.",
        ],
        tombol: { label: "Aktivasi Sekarang", url: tautan },
        penutup: [
          "Tautan berlaku 24 jam dan hanya bisa dipakai satu kali.",
          "Bila Anda tidak merasa mendaftar, abaikan email ini.",
        ],
      });
      const hasil = await this.mailer.kirim({
        kepada: user.email,
        namaTujuan: user.name,
        subjek: "Aktivasi Akun Member NEXIERP",
        jenis: "AKTIVASI_MEMBER",
        html,
        teks,
        idCoreUsers: user.id,
      });
      if (!hasil.terkirim) {
        this.logger.warn(
          `Email aktivasi ke ${user.email} ${hasil.status}${hasil.error ? `: ${hasil.error}` : ""} — member dapat memakai kirim-ulang.`,
        );
      }
    } catch (err) {
      this.logger.warn(
        `Email aktivasi ke ${user.email} gagal dibangun/dikirim — registrasi tetap sukses, member memakai kirim-ulang: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  /**
   * Verifikasi password:
   *  - hash `$argon2…` → argon2.verify (jalur produksi);
   *  - selain itu = seed plaintext mockup → kompare langsung; bila cocok,
   *    caller meng-upgrade ke argon2 di tx sukses (upgrade-on-login).
   */
  private async verifyPassword(
    passwordHash: string,
    password: string,
  ): Promise<boolean> {
    if (passwordHash.startsWith("$argon2")) {
      return argon2Verify(passwordHash, password);
    }
    return passwordHash === password;
  }

  /** Tulis kegagalan login (audit + trail) dalam transaksi sendiri. */
  private async writeLoginFailure(input: {
    idCoreUsers: number | null;
    usernameTried: string;
    failReason: LoginFailReason;
    actorName: string;
    ipAddress: string;
    userAgent: string;
  }): Promise<void> {
    await this.unitOfWork.withTransaction(async (tx) => {
      await this.writeLoginFailureIn(tx, input);
    });
  }

  /** Varian dalam tx milik caller. */
  private async writeLoginFailureIn(
    tx: Tx,
    input: {
      idCoreUsers: number | null;
      usernameTried: string;
      failReason: LoginFailReason;
      actorName: string;
      ipAddress: string;
      userAgent: string;
    },
  ): Promise<void> {
    await this.authRepository.insertLoginAudit(tx, {
      idCoreUsers: input.idCoreUsers,
      usernameTried: input.usernameTried,
      success: false,
      failReason: input.failReason,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
      attemptedAt: new Date(),
    });
    // Port pushLoginTrail: action "login_failed", severity warning.
    await this.audit.append(tx, [
      {
        moduleKey: "system",
        entityType: "login",
        entityId: input.usernameTried,
        action: "login_failed",
        afterValue: { reason: input.failReason },
        severity: "warning",
        actor: {
          idCoreUsers: input.idCoreUsers,
          actorName: input.actorName,
          ipAddress: input.ipAddress,
          userAgent: input.userAgent,
        },
      },
    ]);
  }

  /** Issue access (15m) + refresh (sisa TTL sesi, secret berbeda). */
  private async issueTokens(
    userId: number,
    username: string,
    sessionId: number,
    sessionExpiresAt: Date,
  ): Promise<{ accessToken: string; refreshToken: string; expiresIn: number }> {
    const accessTtlSeconds = ttlToSeconds(jwtAccessTtl(this.config));
    const accessToken = await this.jwt.signAsync(
      { sub: userId, username, sid: sessionId },
      { secret: jwtAccessSecret(this.config), expiresIn: accessTtlSeconds },
    );

    // Refresh = JWT terpisah (secret refresh) dengan jti acak; sisa umur
    // mengikuti sesi (dibatasi min 60 dtk). Kolom hash refresh tidak ada di
    // core_sessions — validitas tetap ditentukan baris sesi di server.
    const refreshExpiresIn = Math.max(
      60,
      Math.floor((sessionExpiresAt.getTime() - Date.now()) / 1000),
    );
    const refreshToken = await this.jwt.signAsync(
      {
        sub: userId,
        username,
        sid: sessionId,
        jti: randomBytes(48).toString("hex"),
      },
      { secret: jwtRefreshSecret(this.config), expiresIn: refreshExpiresIn },
    );

    return { accessToken, refreshToken, expiresIn: accessTtlSeconds };
  }

  /** Susun SessionView: roles junction + permission efektif. */
  private async buildSessionView(
    user: CoreUserRow,
    sessionId: number,
    loginAt: Date,
    expiresAt: Date,
  ): Promise<SessionView> {
    const [roles, permissionSet] = await Promise.all([
      this.loadRoles(user.id),
      this.compiler.getUserPermissionSet(user.id),
    ]);
    return {
      sessionId,
      user: {
        id: user.id,
        username: user.username,
        fullName: user.name,
        roles,
      },
      permissionSet,
      loginAt: loginAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
    };
  }

  /**
   * Port `withRoles` v2: roles user = JOIN junction `core_users_roles` →
   * `core_roles` (MULTI-ROLE — tanpa kolom role tunggal di core_users).
   */
  private async loadRoles(userId: number): Promise<SessionUserRoleInfo[]> {
    return this.authRepository.muatRolesUser(this.db, userId);
  }

  /**
   * Menu milik SEMUA role user (`core_menus` JOIN `core_roles_menus` JOIN
   * junction) — DATAR, distinct, urut kolom `order` (id sebagai tie-break).
   */
  private async loadMenus(userId: number): Promise<MenuItemView[]> {
    return this.authRepository.muatMenusUser(this.db, userId);
  }
}

function numberOf(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

/** TTL token aktivasi — 24 jam (ddl/81; kirim-ulang mengganti token). */
const TTL_AKTIVASI_MS = 24 * 3_600_000;

/** SHA-256 hex — benturan token_hash core_auth_tokens. */
function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** "15m" | "900" | "1h" → detik (subset sederhana untuk TTL access). */
function ttlToSeconds(ttl: string): number {
  const match = /^(\d+)\s*(ms|s|m|h|d)?$/i.exec(ttl.trim());
  if (!match) return 900;
  const value = Number(match[1]);
  switch (match[2]?.toLowerCase()) {
    case "ms":
      return Math.ceil(value / 1000);
    case "s":
      return value;
    case "h":
      return value * 3600;
    case "d":
      return value * 86_400;
    case "m":
    default:
      return value * 60;
  }
}
