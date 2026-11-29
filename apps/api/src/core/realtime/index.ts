export { RbacGateway } from "@/core/realtime/gateways/rbac.gateway";
export {
  RealtimeService,
  RBAC_CHANGED_EVENT,
  userRoom,
  type RbacChangedPayload,
} from "@/core/realtime/services/realtime.service";
export { RbacRealtimeBridge } from "@/core/realtime/services/rbac-realtime.bridge";
export {
  RealtimeIoAdapter,
  webSocketOrigins,
} from "@/core/realtime/integration/adapters/realtime-io.adapter";
export { RealtimeModule } from "@/core/realtime/realtime.module";
