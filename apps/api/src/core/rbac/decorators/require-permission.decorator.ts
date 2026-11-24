/**
 * Metadata permission route — dibaca PermissionsGuard.
 * Key metadata: 'require_permissions' (sesuai kontrak kernel).
 */
import { SetMetadata } from "@nestjs/common";

export const REQUIRE_PERMISSIONS_KEY = "require_permissions";

/**
 * Gate route dengan permission string format compiler
 * `{modul}.{fitur}.{action}` — mis. `@RequirePermission("purchasing.order.approve")`.
 *
 * Mode ANY: request lolos bila user punya MINIMAL SATU dari permissions.
 */
export const RequirePermission = (...permissions: string[]) =>
  SetMetadata(REQUIRE_PERMISSIONS_KEY, permissions);
