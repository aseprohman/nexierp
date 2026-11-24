"use client";

/** Barrel library guard UI — satu import untuk semua konsumen:
 *   import { PermissionGate, GuardedButton, useApiPermission } from "@/lib/ui-guard";
 */
export {
  usePermission,
  usePermissionState,
  useCan,
  useCanAny,
  useCanAll,
} from "./use-permission";
export {
  useRouteMap,
  useApiPermission,
  matchRoute,
  normalizeApiPath,
  isUuidLike,
  type RouteMap,
  type ApiPermissionResult,
} from "./api-permission";
export {
  PermissionGate,
  GuardedButton,
  HideIfDenied,
  useGuardCheck,
  type PermissionGateProps,
  type GuardedButtonProps,
  type UiPermission,
} from "./guard";
export { GuardedDelete } from "./guarded-delete";
