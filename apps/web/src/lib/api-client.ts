/**
 * Klien API backend NexiERP (NestJS) — SATU pintu fetch untuk seluruh web.
 *
 * - Sesi via cookie httpOnly (`credentials: "include"`) — TANPA token di
 *   localStorage (konvensi repo).
 * - Respons backend `{ data, meta? }`; `apiData()` mengembalikan `data`,
 *   `apiRequest()` versi lengkap (untuk pagination `meta`).
 * - 401 → coba silent refresh (`/auth/refresh`, cookie nexierp_rt) SEKALI,
 *   lalu replay request; gagal lagi → ApiError 401 (pemanggil memutuskan
 *   redirect ke login).
 */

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
  refreshing ??= fetch(`${API_URL}/api/auth/refresh`, {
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

async function rawRequest(
  path: string,
  init: RequestInit | undefined,
): Promise<Response> {
  return fetch(`${API_URL}/api${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(init?.body !== undefined
        ? { "content-type": "application/json" }
        : {}),
      ...(init?.headers ?? {}),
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
  // JSON biasa (`application/json`) maupun problem RFC 7807
  // (`application/problem+json`) sama-sama diparse — di situlah `detail`
  // pesan bisnis server (mis. 409 "hapus data sub dulu") berada.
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
  // Amplop `{data, meta?}` — ATAU badan mentah (array polos / objek / null)
  // dari endpoint yang belum membungkus amplop.
  if (
    body !== null &&
    typeof body === "object" &&
    !Array.isArray(body) &&
    "data" in (body as Record<string, unknown>)
  ) {
    // Kunci top-level di luar data/meta (mis. `columns` pada opsi data
    // scope) DIPERTAHANKAN — pengirim amplop bebas menambah metadata.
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
/** PATCH dengan header `If-Match` (optimistic locking — 428 bila header hilang, 409 bila version basi). */
export const apiPatch = <T>(
  path: string,
  body?: unknown,
  options?: { ifMatch?: string },
): Promise<T> =>
  apiData<T>(path, {
    method: "PATCH",
    body: body === undefined ? "{}" : JSON.stringify(body),
    headers:
      options?.ifMatch !== undefined
        ? { "if-match": options.ifMatch }
        : undefined,
  });
export const apiPut = <T>(path: string, body?: unknown): Promise<T> =>
  apiData<T>(path, {
    method: "PUT",
    body: body === undefined ? "{}" : JSON.stringify(body),
  });
export const apiDelete = <T>(path: string): Promise<T> =>
  apiData<T>(path, { method: "DELETE" });
