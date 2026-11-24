/**
 * Modul audit — kernel lintas modul.
 *
 * Global agar semua AppModule domain bisa inject `AuditService` tanpa
 * mengimpor modul ini satu per satu (dipasang sekali oleh integrator di
 * app.module).
 */
import { Global, Module } from "@nestjs/common";

import { AuditRepository } from "@/core/audit/repositories/audit.repository";
import { AuditService } from "@/core/audit/services/audit.service";

@Global()
@Module({
  providers: [AuditRepository, AuditService],
  exports: [AuditService],
})
export class AuditModule {}
