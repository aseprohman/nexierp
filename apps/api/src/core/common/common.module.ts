import { Global, Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { ProblemExceptionFilter } from "./filters/problem-exception.filter";

/**
 * Kernel common global: memasang `ProblemExceptionFilter` (RFC 7807
 * `application/problem+json`) sebagai APP_FILTER untuk seluruh app.
 *
 * Catatan wiring:
 * - LoggerModule (pino) SENGAJA tidak didaftarkan di sini — import terpisah
 *   di AppModule agar urutan logger fleksibel (`app.useLogger`).
 * - Util (pagination, parseWith, DomainError, drizzlePageBounds, dst.)
 *   diekspor lewat barrel `core/common/index.ts` — tidak butuh DI.
 */
@Global()
@Module({
  providers: [{ provide: APP_FILTER, useClass: ProblemExceptionFilter }],
})
export class CommonModule {}
