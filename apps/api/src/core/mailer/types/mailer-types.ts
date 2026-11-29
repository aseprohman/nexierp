/**
 * Tipe area mailer — murni tipe/kontrak, tanpa Nest, tanpa Drizzle.
 *
 * Status kirim mirror enum_status_mail (ddl/81 — core_mail_log).
 */

/** Payload satu kirim email — kontrak generik MailerService.kirim(). */
export interface MailPayload {
  /** Alamat email tujuan (single — loop di pemanggil untuk banyak tujuan). */
  kepada: string;
  /** Nama tampil tujuan; NULL/absen = tanpa nama. */
  namaTujuan?: string | null;
  /** Subjek email (bucket 200 — core_mail_log.subjek). */
  subjek: string;
  /** Kode keperluan kirim — tercatat `core_mail_log.jenis` (mis. AKTIVASI_MEMBER). */
  jenis: string;
  /** Body HTML lengkap (bangun via kemasHtmlEmail — shared/mail-template.ts). */
  html: string;
  /** Body teks polos; absen = diturunkan dari paragraf template. */
  teks?: string;
  /** User CORE pemilik kiriman; NULL = penerima tanpa akun. */
  idCoreUsers?: number | null;
}

/** Hasil kirim — mirror enum_status_mail (TERKIRIM | GAGAL | NONAKTIF). */
export type MailStatus = "TERKIRIM" | "GAGAL" | "NONAKTIF";

/** Hasil MailerService.kirim() — tidak pernah throw; pemanggil baca status. */
export interface MailResult {
  terkirim: boolean;
  status: MailStatus;
  /** Message-id vendor SMTP — hanya bila TERKIRIM. */
  messageId?: string;
  /** Ringkasan error (dipangkas bucket 300) — hanya bila GAGAL. */
  error?: string;
}
