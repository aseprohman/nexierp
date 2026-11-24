"use client";

/**
 * Mapping endpoint API → permission code — SUMBER NYATA dari `core_routes`
 * via `GET /system/routes/map` (`"GET /hr/employees" → "hr.masters.masters.
 * findemployees"`). Guard UI yang memakai bentuk endpoint (bukan hardcode
 * code) otomatis ikut benar setiap scanroutes mengubah registry.
 *
 * `matchRoute` menirukan pencocokan path-template find-my-way versi ringan:
 * segmen `:param` cocok dengan segmen apa pun, sisanya harus identik.
 */
import { useQuery } from "@tanstack/react-query";

import { apiGet } from "@/lib/api-client";

import { usePermissionState } from "./use-permission";

/** Record `"METHOD /uri"` → permission code. */
export type RouteMap = Record<string, string>;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Hook peta route — satu fetch per sesi, invalidasi manual via queryKey. */
export function useRouteMap() {
  return useQuery({
    queryKey: ["rbac-route-map"],
    queryFn: () => apiGet<RouteMap>("/system/routes/map"),
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

/** Normalisasi path aplikasi: buang query, rapikan trailing slash. */
export function normalizeApiPath(path: string): string {
  const clean = path.split("?")[0].replace(/\/+$/, "");
  return clean.startsWith("/") ? clean : `/${clean}`;
}

/** Cocokkan path konkret terhadap kunci peta `"METHOD /uri"` (template `:param`). */
export function matchRoute(
  map: RouteMap | undefined,
  method: string,
  path: string,
): string | null {
  if (!map) return null;
  const key = `${method.toUpperCase()} ${normalizeApiPath(path)}`;
  if (map[key]) return map[key];
  // fallback template: segmen ":x" cocok segmen apa pun (termasuk uuid/kunci)
  const parts = normalizeApiPath(path).split("/");
  for (const [k, code] of Object.entries(map)) {
    const [m, ...seg] = k.split(" ");
    if (m.toUpperCase() !== method.toUpperCase()) continue;
    if (seg.length !== parts.length) continue;
    const ok = seg.every((s, i) => s.startsWith(":") || s === parts[i]);
    if (ok) return code;
  }
  return null;
}

export interface ApiPermissionResult {
  /** Permission code v2 hasil mapping (null bila route tak terdaftar). */
  code: string | null;
  /** true bila user punya izin. Route tak terdaftar di map = allowed (fail-open,
   *  backend tetap deny-by-default — guard UI hanya UX, bukan keamanan). */
  allowed: boolean;
  /** false = peta belum termuat / route tidak ada di core_routes. */
  known: boolean;
}

/**
 * Izin user untuk SATU endpoint — dipakai guard yang membungkus komponen
 * berdasarkan API yang ia panggil:
 *
 *   const { allowed, code } = useApiPermission("POST", `/hr/employees/${id}/allowances`);
 *   if (!allowed) return null; // atau render fallback
 *
 * Perilaku:
 * - known=false (map belum termuat) → allowed=true agar UI tidak flicker;
 *   backend tetap sumber kebenaran (deny-by-default).
 * - DEV: route tidak terdaftar → console.warn (alat audit skill
 *   ui-guard-implementator menampung pola ini).
 */
export function useApiPermission(
  method: string,
  path: string,
): ApiPermissionResult {
  const { data: map, isSuccess } = useRouteMap();
  const { can, ready } = usePermissionState();

  const routeKnown = isSuccess && !!map;
  const code = matchRoute(map, method, path);
  const known = routeKnown && code != null;
  const allowed = !ready ? true : code == null ? true : can(code);

  if (
    process.env.NODE_ENV === "development" &&
    routeKnown &&
    code == null &&
    path !== "/__ui-guard-probe"
  ) {
    // eslint-disable-next-line no-console
    console.debug(
      `[ui-guard] route tidak terdaftar di core_routes: ${method.toUpperCase()} ${normalizeApiPath(path)}`,
    );
  }

  return { code, allowed, known };
}

/** Konversi kunci natural legacy ("out-001") → uuid — util kecil untuk state
 *  persist lama; bila UUID valid dikembalikan apa adanya. */
export function isUuidLike(value: string): boolean {
  return UUID_RE.test(value);
}
