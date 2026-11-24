import type { DynamicModule } from "@nestjs/common";
import { SkipThrottle, Throttle, ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { seconds } from "@nestjs/throttler";

/**
 * Rate-limit default (opsional — §4 core/common). Import di AppModule bila
 * ingin mengaktifkan; pasang guard-nya lewat:
 *
 *   { provide: APP_GUARD, useClass: ThrottlerGuard }
 *
 * Default: 300 request / menit per IP, storage in-memory. Untuk instance
 * API >1 gunakan Redis storage (ioredis) agar counter konsisten — wiring
 * oleh integrator.
 */
export const ApiThrottlerModule: DynamicModule = ThrottlerModule.forRoot({
  throttlers: [{ name: "default", ttl: seconds(60), limit: 300 }],
});

export { SkipThrottle, Throttle, ThrottlerGuard };
