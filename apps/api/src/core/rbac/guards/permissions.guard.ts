/**
 * Guard permission RBAC v2 — ROUTE-CENTRIC (docs/audit-backend-core-rbac-v2.md D2).
 *
 * Alur per request (setelah path dinormalisasi — buang query string, buang
 * prefix global `/api`, buang trailing slash):
 *   (a) PUBLIC_ALLOWLIST eksak (`/health`, `/auth/login`, `/auth/refresh`)
 *       → lolos tanpa sesi;
 *   (b) selain itu WAJIB `req.user` (dipasang JwtAuthGuard yang berjalan
 *       lebih dulu di chain — `@UseGuards(JwtAuthGuard, PermissionsGuard)`)
 *       → tidak ada = 401 AUTH-401;
 *   (c) metadata `@RequirePermission(...)` ada → OVERRIDE EKSPRESIF: cek
 *       string permission eksplisit via compiler (mode ANY);
 *   (d) tanpa metadata → `RouteRegistryService.resolve(method, path)`:
 *       null = endpoint TIDAK terdaftar `core_routes` → 403 deny-by-default;
 *   (e) terdaftar → `PermissionCompilerService.has(user.id, permissionCode)`
 *       → false = 403 `permission '<code>' diperlukan`.
 *
 * Endpoint baru otomatis terlindungi begitu ter-scan ke `core_routes` —
 * tanpa perlu menyentuh kode guard lagi.
 */
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";

import { REQUIRE_PERMISSIONS_KEY } from "@/core/rbac/decorators/require-permission.decorator";
import { PermissionCompilerService } from "@/core/rbac/services/permission-compiler.service";
import { RouteRegistryService } from "@/core/rbac/services/route-registry.service";
import type { AuthenticatedUser } from "@/core/rbac/types/rbac-types";

/**
 * Struktur request minimal (Fastify request + req.user). Didefinisikan
 * struktural agar kernel tidak bergantung langsung pada tipe fastify.
 */
export interface KernelRequest {
  headers: Record<string, string | string[] | undefined>;
  ip?: string;
  method?: string;
  /** Raw request (Fastify: `request.raw` — http.IncomingMessage). */
  raw?: { url?: string };
  /** Fallback ekosistem express — URL lengkap termasuk query. */
  url?: string;
  user?: AuthenticatedUser;
}

/**
 * Endpoint publik TANPA sesi — pencocokan EKSAK setelah normalisasi path
 * (tanpa prefix `/api`, tanpa query, tanpa trailing slash).
 */
export const PUBLIC_ALLOWLIST: readonly string[] = [
  "/health",
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
];

/** Entri allowlist ber-parameter (`:param`) — dicocokkan per segmen. */
const publicPatterns: readonly string[] = PUBLIC_ALLOWLIST.filter((p) => p.includes(":"));

const allowlist = new Set<string>(PUBLIC_ALLOWLIST);

/**
 * Path publik — set eksak dulu, lalu pola ber-parameter: segmen `:xxx`
 * pada entri cocok SATU segmen apa pun.
 */
export function isPublicPath(path: string): boolean {
  if (allowlist.has(path)) return true;
  return publicPatterns.some((pattern) => {
    const ps = pattern.split("/");
    const xs = path.split("/");
    if (ps.length !== xs.length) return false;
    return ps.every(
      (seg, i) => (seg.startsWith(":") ? xs[i].length > 0 : seg === xs[i]),
    );
  });
}

/**
 * Normalisasi path request: sumber `raw.url` (Fastify) dengan fallback
 * `url` (express); buang query string, buang prefix global `/api`, buang
 * trailing slash — hasil selalu `"/..."` atau `"/"`.
 */
export function resolveRequestPath(req: Pick<KernelRequest, "raw" | "url">): string {
  const rawUrl = req.raw?.url ?? req.url ?? "/";
  let path = rawUrl.split("?")[0] ?? "/";
  if (path === "/api") {
    path = "/";
  } else if (path.startsWith("/api/")) {
    path = path.slice(4); // "/api/system/users" → "/system/users"
  }
  if (path.length > 1) {
    path = path.replace(/\/+$/, ""); // trailing slash diabaikan
  }
  return path.length > 0 ? path : "/";
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly registry: RouteRegistryService,
    private readonly compiler: PermissionCompilerService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<KernelRequest>();
    const path = resolveRequestPath(req);

    // (a) Allowlist publik — eksak + pola ber-parameter ([WACRM]).
    if (isPublicPath(path)) return true;

    // (b) Sesi wajib — req.user dipasang JwtAuthGuard di depan guard ini.
    const user = req.user;
    if (!user) {
      // Guard permission tanpa JwtAuthGuard di depannya = salah pasang route.
      throw new UnauthorizedException({
        statusCode: 401,
        code: "AUTH-401",
        message: "Sesi tidak ditemukan — login terlebih dahulu.",
      });
    }

    // (c) OVERRIDE EKSPRESIF — @RequirePermission(...) menang atas registry.
    const required = this.reflector.getAllAndOverride<string[] | undefined>(
      REQUIRE_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (required && required.length > 0) {
      // Mode ANY: lolos bila user punya MINIMAL SATU permission eksplisit.
      const checks = await Promise.all(required.map((code) => this.compiler.has(user.id, code)));
      if (!checks.some(Boolean)) {
        throw new ForbiddenException({
          statusCode: 403,
          code: "FORB-403",
          message: `permission '${required.join("', '")}' diperlukan`,
        });
      }
      return true;
    }

    // (d) Route-centric — endpoint tidak terdaftar = tolak (deny-by-default).
    const permissionCode = await this.registry.resolve(
      (req.method ?? "").toLowerCase(),
      path,
    );
    if (!permissionCode) {
      throw new ForbiddenException({
        statusCode: 403,
        code: "FORB-403",
        message: "endpoint tidak terdaftar dalam core_routes (deny-by-default)",
      });
    }

    // (e) Permission code route harus ada di set efektif user.
    if (!(await this.compiler.has(user.id, permissionCode))) {
      throw new ForbiddenException({
        statusCode: 403,
        code: "FORB-403",
        message: `permission '${permissionCode}' diperlukan`,
      });
    }
    return true;
  }
}
