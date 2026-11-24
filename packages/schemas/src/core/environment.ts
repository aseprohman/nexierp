// Konfigurasi environment CORE — kategori core_app_settings, logo perusahaan, uji SMTP.

import { z } from "zod";
import {
  envCategorySchema,
  envFieldTypeSchema,
  type EnvCategory,
} from "./enums";

/** Opsi field bertipe select. */
export const envFieldOptionSchema = z.object({
  value: z.string().min(1),
  label: z.string().min(1),
});

/** Satu field konfigurasi (payload jsonb core_app_settings.fields — EnvField). */
export const envFieldSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  value: z.union([z.string(), z.boolean()]),
  fieldType: envFieldTypeSchema,
  description: z.string().optional(),
  placeholder: z.string().optional(),
  hint: z.string().optional(),
  options: z.array(envFieldOptionSchema).optional(),
});
export type EnvField = z.infer<typeof envFieldSchema>;

/** Data satu kategori environment (baris core_app_settings — EnvCategoryData). */
export const envCategoryDataSchema = z.object({
  category: envCategorySchema,
  fields: z.array(envFieldSchema),
});
export type EnvCategoryData = z.infer<typeof envCategoryDataSchema>;

/** Request simpan perubahan satu kategori (saveEnvironmentCategory — key → nilai baru). */
export const saveEnvironmentCategorySchema = z.object({
  category: envCategorySchema,
  values: z.record(z.string(), z.union([z.string(), z.boolean()])),
});
export type SaveEnvironmentCategoryInput = z.infer<
  typeof saveEnvironmentCategorySchema
>;

/** Logo perusahaan (core_meta.id="company_logo"). */
export const companyLogoSchema = z.object({
  logoName: z.string(),
  logoDataUrl: z.string().nullable(),
});
export type CompanyLogo = z.infer<typeof companyLogoSchema>;

/** Konfigurasi environment utuh untuk halaman Pengaturan (fetchEnvironment). */
export const environmentConfigSchema = z.object({
  categories: z.array(envCategoryDataSchema),
  logo: companyLogoSchema,
});
export type EnvironmentConfig = z.infer<typeof environmentConfigSchema>;

/** Hasil uji kirim email SMTP (testSmtp). */
export const smtpTestSchema = z.object({
  ok: z.boolean(),
  message: z.string().min(1),
});
export type SmtpTestResult = z.infer<typeof smtpTestSchema>;

/** Label tampilan kategori environment di halaman Pengaturan (UI web). */
export const ENV_CATEGORY_LABEL: Record<EnvCategory, string> = {
  company: "Profil Perusahaan",
  smtp: "Email (SMTP)",
  app: "Aplikasi & Lokalisasi",
  storage: "Object Storage (S3)",
};

/** Deskripsi kategori environment di halaman Pengaturan (UI web). */
export const ENV_CATEGORY_DESCRIPTION: Record<EnvCategory, string> = {
  company:
    "Identitas perusahaan yang tampil pada invoice, laporan & kop dokumen",
  smtp: "Server pengiriman email — notifikasi approval, payslip & broadcast",
  app: "Preferensi aplikasi global: nama, zona waktu, bahasa & format",
  storage: "Object storage S3-compatible untuk lampiran (core_attachments)",
};
