// types/permissions-types — tipe & override lokal fitur permissions modul core (dipindah verbatim dari iam/permissions.service.ts; file sumber dibersihkan pada gelombang konsolidasi).
import type { ModuleKey, PermissionStatus } from "@nexierp/schemas";

/** Body PATCH /:id — name/description/status/module/feature. */
export interface PatchPermissionInput {
  name?: string | null;
  description?: string | null;
  status?: PermissionStatus;
  moduleKey?: ModuleKey | null;
  featuresFolder?: string | null;
}
