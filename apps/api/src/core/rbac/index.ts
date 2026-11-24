/** Barrel modul RBAC v2 (route-centric). */
export type { AuthenticatedUser } from "@/core/rbac/types/rbac-types";
export {
  dataScopeDecision,
} from "@/core/rbac/domain/data-scope-rules";
export type {
  DataScopeDecision,
  DataScopeMode,
  OutletScope,
  ScopeActor,
} from "@/core/rbac/types/rbac-types";
export type { ScopeExecutor } from "@/core/rbac/services/data-scope.service";
export {
  CurrentUser,
} from "@/core/rbac/decorators/current-user.decorator";
export {
  REQUIRE_PERMISSIONS_KEY,
  RequirePermission,
} from "@/core/rbac/decorators/require-permission.decorator";
export {
  PermissionCompilerService,
  USER_PERMISSION_CACHE_TTL_MS,
} from "@/core/rbac/services/permission-compiler.service";
export { DataScopeService, type ScopeType } from "@/core/rbac/services/data-scope.service";
export {
  PUBLIC_ALLOWLIST,
  PermissionsGuard,
  resolveRequestPath,
  type KernelRequest,
} from "@/core/rbac/guards/permissions.guard";
export {
  RouteRegistryService,
  type RouteRegistryEntry,
} from "@/core/rbac/services/route-registry.service";
export { RbacModule, RbacRegistryInit } from "@/core/rbac/rbac.module";
