/**
 * Klien API backend NexiERP (NestJS) — SATU pintu fetch untuk seluruh portal
 * ECOM. Pola diambil dari apps/web/src/lib/api-client.ts dengan tambahan
 * khas portal: header identitas tamu `x-device-key` (uuid localStorage).
 *
 * - Sesi member via cookie httpOnly auth CORE (`credentials: "include"`),
 *   TANPA token di localStorage (konvensi repo).
 * - Tamu (belum login) diidentifikasi backend dari header `x-device-key`
 *   (kontrak ECOM — sesi perangkat, CFG-ECOM-01); header dipasang otomatis
 *   di SEMUA request sisi browser.
 * - Respons backend `{ data, meta? }`; `apiData()` mengembalikan `data`,
 *   `apiRequest()` versi lengkap (untuk pagination `meta`).
 * - 401 → coba silent refresh (`/auth/refresh`, cookie refresh CORE) SEKALI,
 *   lalu replay request; gagal lagi → ApiError (pemanggil memutuskan
 *   redirect ke /masuk).
 */

import { getDeviceKey } from "@/lib/device";

export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"
).replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    /** Field issues validasi dari problem+json `errors` (`{field, message}`). */
    public readonly issues?: { field: string; message: string }[],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface ApiEnvelope<T> {
  data: T;
  meta?: { page: number; limit: number; total: number; totalPages: number };
}

let refreshing: Promise<boolean> | null = null;

/** Silent refresh — sekali secara konkuren; true bila sesi berhasil diperbarui. */
async function refreshOnce(): Promise<boolean> {
  // Path relatif SAME-ORIGIN — lewat rewrite `/api` di next.config.ts
  // (subresource lintas-origin :3200→:3001 diblokir ZCode IAB; bukti uji
  // browser). Lewat proxy ini cookie sesi juga lahir di origin portal.
  refreshing ??= fetch("/api/auth/refresh", {
    method: "POST",
    credentials: "include",
  })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      setTimeout(() => {
        refreshing = null;
      }, 50);
    });
  return refreshing;
}

/**
 * Header portal: `x-device-key` hanya di sisi browser (SSR belum ada
 * localStorage — request server memakai `apiFetchServer`).
 */
async function portalHeaders(
  isServer: boolean,
  extra?: HeadersInit,
): Promise<Record<string, string>> {
  const base: Record<string, string> = {};
  if (!isServer) {
    base["x-device-key"] = await getDeviceKey();
  }
  if (extra) {
    for (const [k, v] of new Headers(extra).entries()) base[k] = v;
  }
  return base;
}

async function rawRequest(
  path: string,
  init: RequestInit | undefined,
): Promise<Response> {
  const isServer = typeof window === "undefined";
  const headers = await portalHeaders(isServer, init?.headers);
  // Browser = SAME-ORIGIN relatif `/api` (rewrite next.config.ts → API :3001;
  // tanpa CORS / blokir subresource lintas-origin IAB). SSR tetap langsung
  // ke API (server-to-server — tanpa hop proxy).
  const basis = isServer ? `${API_URL}/api` : "/api";
  return fetch(`${basis}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(init?.body !== undefined && !(init.body instanceof FormData)
        ? { "content-type": "application/json" }
        : {}),
      ...headers,
    },
  });
}

/** Request generik dengan silent-refresh sekali pada 401. */
export async function apiRequest<T>(
  path: string,
  init?: RequestInit & { retry?: boolean },
): Promise<ApiEnvelope<T>> {
  const res = await rawRequest(path, init);
  if (res.status === 401 && init?.retry !== false) {
    if (await refreshOnce()) {
      return apiRequest<T>(path, { ...init, retry: false });
    }
  }
  const contentType = res.headers.get("content-type") ?? "";
  // JSON biasa maupun problem RFC 7807 sama-sama diparse — di situlah
  // `detail` pesan bisnis server (mis. 409 versi bentrok) berada.
  if (!contentType.includes("json")) {
    if (!res.ok) {
      throw new ApiError(
        res.status,
        "SYS-000",
        `HTTP ${res.status} pada ${path}`,
      );
    }
    return { data: (await res.text()) as unknown as T };
  }
  const body = (await res.json().catch(() => undefined)) as unknown;
  if (!res.ok) {
    const err = (body ?? {}) as {
      code?: string;
      detail?: string;
      errors?: { field: string; message: string }[];
      message?: string;
    };
    throw new ApiError(
      res.status,
      err.code ?? "SYS-000",
      err.detail ?? err.message ?? `HTTP ${res.status} pada ${path}`,
      err.errors,
    );
  }
  // Amplop `{data, meta?}` — ATAU badan mentah dari endpoint yang belum
  // membungkus amplop (dipertahankan pola apps/web).
  if (
    body !== null &&
    typeof body === "object" &&
    !Array.isArray(body) &&
    "data" in (body as Record<string, unknown>)
  ) {
    const { data, meta, ...extra } = body as Record<string, unknown>;
    return {
      data: data as T,
      meta: meta as ApiEnvelope<T>["meta"],
      ...extra,
    };
  }
  return { data: body as T, meta: undefined };
}

/** Sama seperti `apiRequest` tapi langsung mengembalikan `data`. */
export async function apiData<T>(
  path: string,
  init?: RequestInit & { retry?: boolean },
): Promise<T> {
  const { data } = await apiRequest<T>(path, init);
  return data;
}

/** Helpers ringkas. */
export const apiGet = <T>(path: string): Promise<T> => apiData<T>(path);
export const apiPost = <T>(path: string, body?: unknown): Promise<T> =>
  apiData<T>(path, {
    method: "POST",
    body: body === undefined ? "{}" : JSON.stringify(body),
  });
export const apiPatch = <T>(path: string, body?: unknown): Promise<T> =>
  apiData<T>(path, {
    method: "PATCH",
    body: body === undefined ? "{}" : JSON.stringify(body),
  });
export const apiPut = <T>(path: string, body?: unknown): Promise<T> =>
  apiData<T>(path, {
    method: "PUT",
    body: body === undefined ? "{}" : JSON.stringify(body),
  });
export const apiDelete = <T>(path: string): Promise<T> =>
  apiData<T>(path, { method: "DELETE" });

/**
 * Fetch sisi SERVER (RSC — beranda/katalog/detail/pembayaran). Tanpa cookie
 * konsentir tambahan & tanpa x-device-key (SSR tidak punya localStorage);
 * dipakai hanya untuk endpoint PUBLIK portal. Tidak pernah melempar —
 * pemanggil menerima null dan menyembunyikan section (tanpa data palsu).
 */
export async function apiFetchServer<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${API_URL}/api${path}`, {
      cache: "no-store",
      headers: { accept: "application/json" },
    });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => undefined)) as
      | { data?: T; meta?: ApiEnvelope<T>["meta"] }
      | T
      | undefined;
    if (
      body !== null &&
      typeof body === "object" &&
      "data" in (body as Record<string, unknown>)
    ) {
      return (body as { data: T }).data;
    }
    return body as T;
  } catch {
    return null;
  }
}
