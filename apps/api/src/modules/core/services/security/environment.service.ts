/**
 * Service ENVIRONMENT — port perilaku mock `fetchEnvironment`,
 * `saveEnvironmentCategory`, `updateCompanyLogo`, `testSmtp`
 * (apps/web/src/modules/system/mock/api.ts).
 *
 *  - Query Drizzle kini di `EnvironmentRepository` (executor `Db | Tx`
 *    diteruskan service); service = orkestrasi + logika murni:
 *    urutan validasi → `uow.withTransaction` → repo + `audit.append(tx)`
 *    — nilai INSERT/UPDATE (key meta, payload fields) dibangun di sini.
 *  - Kategori konfigurasi = baris `core_app_settings` (PK natural key enum
 *    `core_env_category`: company/smtp/app/storage; kolom `fields` jsonb
 *    EnvField[]) — port bentuk data mock 1:1; pengurutan kategori kanonik
 *    + normalisasi field tetap di sini (murni, tanpa I/O).
 *  - Logo perusahaan = `core_meta.id="company_logo"` (upsert).
 *  - `testSmtp` = implementasi NYATA: nodemailer `transporter.verify()`
 *    (TETAP di service — I/O jaringan, bukan query DB) terhadap SMTP dari
 *    kategori `smtp`. Kegagalan koneksi → `{ ok:false, message }` dengan
 *    HTTP 200 (BUKAN 500) — port kontrak mock; pengiriman email uji
 *    sebenarnya menyusul lewat job `notify.email`.
 */
import { Inject, Injectable } from "@nestjs/common";
import { createTransport, type Transporter } from "nodemailer";

import { AuditService, type AuditActor } from "@/core/audit";
import { DB } from "@/core/database/database-tokens";
import { DomainError } from "@/core/common";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import { envFieldSchema } from "@nexierp/schemas";
import type { z } from "zod";
import type {
  CompanyLogo,
  EnvField,
  EnvironmentConfig,
  SaveEnvironmentCategoryInput,
  SmtpTestResult,
} from "@nexierp/schemas";

import { EnvironmentRepository } from "@/modules/core/repositories/security/environment.repository";
import { COMPANY_LOGO_META_KEY, ENV_CATEGORY_ORDER } from "@/modules/core/types/security-types";

type EnvFieldInput = EnvField;

/** Bentuk longgar satu field jsonb — payload DB dipertahankan apa adanya. */
type FieldLike = { key?: unknown; value?: unknown } & Record<string, unknown>;

@Injectable()
export class EnvironmentService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: EnvironmentRepository,
  ) {}

  /**
   * Port `fetchEnvironment` — seluruh kategori terurut kanonik + logo
   * perusahaan (default `{ logoName: "", logoDataUrl: null }`).
   */
  async getEnvironment(): Promise<EnvironmentConfig> {
    const rows = await this.repo.listKategori(this.db);
    const rank = new Map(ENV_CATEGORY_ORDER.map((c, i) => [c, i]));
    const categories = rows
      .sort((a, b) => (rank.get(a.id) ?? 99) - (rank.get(b.id) ?? 99))
      .map((r) => ({
        category: r.id,
        fields: (r.fields as unknown[]).map(normalizeField),
      }));
    return { categories, logo: await this.getCompanyLogo() };
  }

  /** Port `getCompanyLogo` — baca core_meta dengan fallback default. */
  async getCompanyLogo(): Promise<CompanyLogo> {
    const row = await this.repo.muatMeta(this.db, COMPANY_LOGO_META_KEY);
    const value = row?.value as Partial<CompanyLogo> | undefined;
    if (value && typeof value.logoName === "string") {
      return {
        logoName: value.logoName,
        logoDataUrl: value.logoDataUrl ?? null,
      };
    }
    return { logoName: "", logoDataUrl: null };
  }

  /**
   * Port `saveEnvironmentCategory` — kategori tidak ada → 404 SYS-404;
   * hanya key yang dikenal kategori yang berubah; tidak ada perubahan →
   * selesai TANPA audit (port mock); ada perubahan → update fields + audit
   * before/after warning (payload fields dibangun di sini, SATU tx).
   */
  async saveEnvironmentCategory(
    input: SaveEnvironmentCategoryInput,
    actor: AuditActor,
  ): Promise<void> {
    await this.uow.withTransaction(async (tx: Tx) => {
      const cat = await this.repo.muatKategori(tx, input.category);
      if (!cat) {
        throw DomainError.notFound(
          "Kategori konfigurasi tidak ditemukan.",
          "SYS-404",
        );
      }

      const before: Record<string, unknown> = {};
      const fields = (cat.fields as unknown[]).map((field) => {
        const f = field as FieldLike;
        if (
          f &&
          typeof f === "object" &&
          typeof f.key === "string" &&
          f.key in input.values &&
          f.value !== input.values[f.key]
        ) {
          before[f.key] = f.value;
          return { ...f, value: input.values[f.key] };
        }
        return field;
      });
      if (Object.keys(before).length === 0) return;

      await this.repo.updateFieldsKategori(tx, input.category, fields);
      await this.audit.append(tx, [
        {
          actor,
          moduleKey: "system",
          entityType: "app_setting",
          entityId: input.category,
          action: "update",
          beforeValue: before,
          afterValue: input.values,
          severity: "warning",
        },
      ]);
    });
  }

  /** Port `updateCompanyLogo` — upsert core_meta + audit (severity info). */
  async updateCompanyLogo(logo: CompanyLogo, actor: AuditActor): Promise<void> {
    await this.uow.withTransaction(async (tx: Tx) => {
      await this.repo.upsertMeta(tx, {
        id: COMPANY_LOGO_META_KEY,
        value: logo,
      });
      await this.audit.append(tx, [
        {
          actor,
          moduleKey: "system",
          entityType: "app_setting",
          entityId: "company/logo",
          action: "update",
          afterValue: {
            logo_name: logo.logoName,
            has_logo: Boolean(logo.logoDataUrl),
          },
        },
      ]);
    });
  }

  /**
   * Port `testSmtp` — konfigurasi belum lengkap → `{ ok:false }` tanpa
   * audit (port mock); lengkap → `verify()` nodemailer, hasil (sukses/gagal)
   * diaudit sebagai `smtp_test`. TIDAK pernah melempar 500: kegagalan
   * koneksi adalah hasil uji, bukan error server.
   */
  async testSmtp(actor: AuditActor): Promise<SmtpTestResult> {
    const cat = await this.repo.muatKategori(this.db, "smtp");
    const valueOf = (key: string): string => {
      const fields = (cat?.fields ?? []) as FieldLike[];
      const field = fields.find(
        (f) => f && typeof f === "object" && f.key === key,
      );
      const v = field?.value;
      return typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
    };

    const host = valueOf("smtp_host");
    const sender = valueOf("smtp_sender_email");
    if (!host || !sender) {
      return {
        ok: false,
        message:
          "SMTP host & email pengirim wajib diisi sebelum mengirim email uji.",
      };
    }

    const result = await verifySmtp({
      host,
      port: Number(valueOf("smtp_port")) || 587,
      encryption: valueOf("smtp_encryption") || "starttls",
      user: valueOf("smtp_username"),
      pass: valueOf("smtp_password"),
    });

    await this.uow.withTransaction(async (tx: Tx) => {
      await this.audit.append(tx, [
        {
          actor,
          moduleKey: "system",
          entityType: "app_setting",
          entityId: "smtp",
          action: "smtp_test",
          afterValue: { host, sender, ok: result.ok },
        },
      ]);
    });
    return result;
  }
}

/**
 * `verify()` nodemailer — koneksi+autentikasi SMTP nyata, dengan timeout
 * pendek agar tombol uji tidak menggantung. Error apa pun → `{ ok:false }`.
 */
async function verifySmtp(cfg: {
  host: string;
  port: number;
  encryption: string;
  user: string;
  pass: string;
}): Promise<SmtpTestResult> {
  let transport: Transporter | null = null;
  try {
    transport = createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.encryption === "ssl",
      requireTLS: cfg.encryption === "starttls",
      ignoreTLS: cfg.encryption === "none",
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      ...(cfg.user ? { auth: { user: cfg.user, pass: cfg.pass } } : {}),
    });
    await transport.verify();
    return {
      ok: true,
      message: `Koneksi SMTP ${cfg.host}:${cfg.port} berhasil diverifikasi.`,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, message: `Koneksi SMTP gagal: ${detail}` };
  } finally {
    transport?.close();
  }
}

/** Normalisasi payload jsonb field → kontrak EnvField (field rusak lolos apa adanya). */
function normalizeField(field: unknown): EnvFieldInput {
  const result = envFieldSchema.safeParse(field);
  // Payload DB = payload view 1:1 (DDL: jsonb EnvField[]) — bila tidak valid
  // terhadap schema, tetap diteruskan apa adanya (jangan buang data).
  return result.success ? result.data : (field as EnvFieldInput);
}
