/**
 * Modul outbox — kernel lintas modul.
 *
 * Global agar semua AppModule domain bisa inject `OutboxService` (event
 * integrasi ditulis dari mana saja di dalam transaksi bisnis).
 */
import { Global, Module } from "@nestjs/common";

import { DrizzleModule } from "@/core/database";

import { OutboxRepository } from "@/core/outbox/repositories/outbox.repository";
import { OutboxService } from "@/core/outbox/services/outbox.service";

@Global()
@Module({
  imports: [DrizzleModule],
  providers: [OutboxRepository, OutboxService],
  exports: [OutboxService],
})
export class OutboxModule {}
