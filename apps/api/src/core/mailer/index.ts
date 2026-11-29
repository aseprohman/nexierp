/**
 * Barrel kernel mailer — pengiriman email SMTP + jejak core_mail_log.
 */
export { MailerModule } from "@/core/mailer/mailer.module";
export { MailerService } from "@/core/mailer/services/mailer.service";
export { MailLogRepository, type CoreMailLogRow } from "@/core/mailer/repositories/mail-log.repository";
export { kemasHtmlEmail, type KemasHtmlEmailInput } from "@/core/mailer/shared/mail-template";
export type { MailPayload, MailResult, MailStatus } from "@/core/mailer/types/mailer-types";
