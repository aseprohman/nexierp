/**
 * Modul numbering — kernel lintas modul.
 *
 * Global agar semua AppModule domain bisa inject `NumberingService`
 * (nomor dokumen anti-race §7.2 arsitektur) tanpa import manual.
 */
import { Global, Module } from "@nestjs/common";

import { DrizzleModule } from "@/core/database";

import { NumberingRepository } from "@/core/numbering/repositories/numbering.repository";
import { NumberingService } from "@/core/numbering/services/numbering.service";

@Global()
@Module({
  imports: [DrizzleModule],
  providers: [NumberingRepository, NumberingService],
  exports: [NumberingService],
})
export class NumberingModule {}
