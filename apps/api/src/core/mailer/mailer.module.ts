/**
 * MailerModule — kernel pengiriman email SMTP (global; satu transport untuk
 * seluruh modul). Jejak kirim: `core_mail_log` (ddl/81). Query Drizzle hanya
 * di repositories/ (mail-log).
 */
import { Module, Global } from "@nestjs/common";

import { MailLogRepository } from "@/core/mailer/repositories/mail-log.repository";
import { MailerService } from "@/core/mailer/services/mailer.service";

@Global()
@Module({
  providers: [MailerService, MailLogRepository],
  exports: [MailerService, MailLogRepository],
})
export class MailerModule {}
