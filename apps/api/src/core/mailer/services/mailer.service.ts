/**
 * MailerService — kernel pengiriman email SMTP (core/mailer, ddl/81).
 *
 * Kontrak:
 *  - `kirim()` TIDAK PERNAH THROW — hasil status (TERKIRIM/GAGAL/NONAKTIF)
 *    dibaca pemanggil; kegagalan SMTP tidak boleh membalikkan transaksi
 *    bisnis pemanggil (email = efek samping pasca-commit).
 *  - Setiap panggilan tercatat SATU baris `core_mail_log` (append-only —
 *    observabilitas semua pemanggil: aktivasi member dulu, notifikasi
 *    lain menyusul). Penulisan log gagal TIDAK menggagalkan kirim.
 *  - MAIL_HOST kosong/tidak ada = layanan NONAKTIF: panggilan tetap sukses
 *    (status NONAKTIF) — mode dev tanpa SMTP tetap boot.
 *  - Transport nodemailer lazy — dibangun saat kirim pertama, ditutup
 *    `onModuleDestroy`.
 */
import { Inject, Injectable, Logger, type OnModuleDestroy } from "@nestjs/common";
import { createTransport, type Transporter } from "nodemailer";

import { EnvService } from "@/core/config/services/env.service";
import { DB } from "@/core/database/database-tokens";
import type { Db } from "@/core/database/unit-of-work";
import { newEntityId } from "@/core/numbering";

import { MailLogRepository } from "@/core/mailer/repositories/mail-log.repository";
import type { MailPayload, MailResult } from "@/core/mailer/types/mailer-types";

@Injectable()
export class MailerService implements OnModuleDestroy {
  private readonly logger = new Logger(MailerService.name);

  /** Transport SMTP lazy — null = belum pernah kirim (atau layanan mati). */
  private transporter: Transporter | null = null;

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly env: EnvService,
    private readonly mailLog: MailLogRepository,
  ) {}

  /** Layanan email aktif (MAIL_HOST terisi)? */
  aktif(): boolean {
    return this.env.mailHost != null;
  }

  /** Pengirim default (header From) — fallback ke MAIL_USERNAME. */
  pengirimDefault(): string | undefined {
    const alamat = this.env.mailFromAddress ?? this.env.mailUsername;
    if (!alamat) return undefined;
    const nama = this.env.mailFromName;
    return nama ? `"${nama}" <${alamat}>` : alamat;
  }

  /**
   * Kirim satu email — selalu selesai dengan MailResult (tanpa throw).
   * Keputusan bisnis atas hasil (mis. registrasi tetap sukses walau email
   * gagal + tawarkan kirim-ulang) milik pemanggil.
   */
  async kirim(payload: MailPayload): Promise<MailResult> {
    if (!this.aktif()) {
      await this.catat(payload, "NONAKTIF", undefined, undefined);
      return { terkirim: false, status: "NONAKTIF" };
    }

    const from = this.pengirimDefault();
    if (!from) {
      const error = "MAIL_FROM_ADDRESS/MAIL_USERNAME kosong — pengirim tak diketahui.";
      await this.catat(payload, "GAGAL", error, undefined);
      return { terkirim: false, status: "GAGAL", error };
    }

    try {
      const info = await this.transport().sendMail({
        from,
        to: payload.namaTujuan ? `"${payload.namaTujuan}" <${payload.kepada}>` : payload.kepada,
        subject: payload.subjek,
        html: payload.html,
        text: payload.teks,
      });
      const messageId = info.messageId;
      await this.catat(payload, "TERKIRIM", undefined, messageId);
      return { terkirim: true, status: "TERKIRIM", messageId };
    } catch (err) {
      const error = potong300(err instanceof Error ? err.message : String(err));
      this.logger.warn(`Kirim email ke ${payload.kepada} gagal: ${error}`);
      await this.catat(payload, "GAGAL", error, undefined);
      return { terkirim: false, status: "GAGAL", error };
    }
  }

  onModuleDestroy(): void {
    if (this.transporter != null) {
      void this.transporter.close();
      this.transporter = null;
    }
  }

  /* -------------------------------------------------------------- */
  /* Internal                                                        */
  /* -------------------------------------------------------------- */

  /** Transport SMTP lazy — ssl/465 = implicit TLS; tls = STARTTLS; none = polos (catcher dev). */
  private transport(): Transporter {
    if (this.transporter == null) {
      const encryption = this.env.mailEncryption;
      const port = this.env.mailPort;
      const username = this.env.mailUsername;
      const password = this.env.mailPassword;
      this.transporter = createTransport({
        host: this.env.mailHost,
        port,
        secure: encryption === "ssl" || port === 465,
        requireTLS: encryption === "tls",
        ...(username && password ? { auth: { user: username, pass: password } } : {}),
        ...(encryption === "none" ? { tls: { rejectUnauthorized: false } } : {}),
      });
    }
    return this.transporter;
  }

  /** Catat satu baris core_mail_log — kegagalan penulisan log tak dilempar. */
  private async catat(
    payload: MailPayload,
    status: "TERKIRIM" | "GAGAL" | "NONAKTIF",
    pesanError: string | undefined,
    providerMessageId: string | undefined,
  ): Promise<void> {
    try {
      await this.mailLog.insert(this.db, {
        entityId: newEntityId(),
        penerima: payload.kepada,
        penerimaNama: payload.namaTujuan ?? null,
        subjek: payload.subjek,
        jenis: payload.jenis,
        status,
        pesanError: pesanError ?? null,
        providerMessageId: providerMessageId ?? null,
        idCoreUsers: payload.idCoreUsers ?? null,
      });
    } catch (err) {
      this.logger.warn(
        `Gagal menulis core_mail_log (${payload.jenis} → ${payload.kepada}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }
}

/** Bucket 300 — varchar(300) core_mail_log.pesan_error. */
function potong300(value: string): string {
  return value.length <= 300 ? value : `${value.slice(0, 297)}…`;
}
