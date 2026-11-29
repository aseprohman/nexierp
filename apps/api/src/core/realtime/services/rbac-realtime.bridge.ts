/**
 * Jembatan compiler RBAC → Socket.IO: memasang listener invalidasi cache
 * permission lalu menerjemahkannya menjadi event `rbac.changed` ke room
 * user terkait. Terpisah dari compiler (callback, bukan inject service)
 * agar tidak terjadi siklus modul AuthModule → RbacModule → RealtimeModule.
 */
import { Injectable, type OnModuleInit } from "@nestjs/common";

import { PermissionCompilerService } from "@/core/rbac";

import {
  RBAC_CHANGED_EVENT,
  RealtimeService,
  type RbacChangedPayload,
} from "@/core/realtime/services/realtime.service";

@Injectable()
export class RbacRealtimeBridge implements OnModuleInit {
  constructor(
    private readonly compiler: PermissionCompilerService,
    private readonly realtime: RealtimeService,
  ) {}

  onModuleInit(): void {
    this.compiler.onInvalidate((userIds) => {
      const payload: RbacChangedPayload = { reason: "rbac" };
      this.realtime.emitToUsers(userIds, RBAC_CHANGED_EVENT, payload);
    });
  }
}
