/**
 * Modul realtime (Socket.IO) — gateway ter-auth + jembatan emit lintas modul.
 *
 * Global: `PermissionCompilerService` (RbacModule) dan modul lain inject
 * `RealtimeService` tanpa import manual. Gateway memakai `JwtAuthGuard`
 * (AuthModule) untuk auth handshake — deny-by-default.
 */
import { Global, Module } from "@nestjs/common";

import { AuthModule } from "@/core/auth";

import { RbacGateway } from "@/core/realtime/gateways/rbac.gateway";
import { RbacRealtimeBridge } from "@/core/realtime/services/rbac-realtime.bridge";
import { RealtimeService } from "@/core/realtime/services/realtime.service";

@Global()
@Module({
  imports: [AuthModule],
  providers: [RealtimeService, RbacGateway, RbacRealtimeBridge],
  exports: [RealtimeService],
})
export class RealtimeModule {}
