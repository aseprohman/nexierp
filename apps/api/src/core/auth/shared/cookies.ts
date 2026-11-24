/**
 * Cookie sesi httpOnly — JWT TIDAK disimpan di localStorage (konvensi repo:
 * localStorage hanya preferensi UI & identitas perangkat).
 *
 * DUA RUANG COOKIE — ISOLASI STACK (keputusan keamanan 2026-11-19):
 * browser tidak memisahkan cookie per PORT (localhost:3000 ↔ :3200 satu
 * ruang cookie) — tanpa pemisahan ini, sesi login backoffice (`apps/web`,
 * :3000) ikut terkirim ke portal member (`apps/portal/ecommerce`, :3200)
 * dan sebaliknya: admin dianggap member portal (auto-provision!) dan
 * member portal dianggap operator backoffice. Ruang dipilih dari header
 * `Origin` request (fallback `Referer` → tanpa keduanya = ruang default):
 *
 *   portal (ECOM)  → ecom_at / ecom_rt
 *   lainnya (web)  → nexierp_at / nexierp_rt
 *
 * Guard membaca Bearer ATAU cookie ruang yang sesuai; frontend memakai
 * `credentials: "include"` sehingga tidak perlu menyimpan token apa pun.
 */

export const AT_COOKIE = "nexierp_at";
export const RT_COOKIE = "nexierp_rt";
export const AT_COOKIE_PORTAL = "ecom_at";
export const RT_COOKIE_PORTAL = "ecom_rt";

/** Asal yang dianggap PORTAL member — env PORTAL_ORIGINS (koma). */
function asalPortal(): Set<string> {
  const daftar = (
    process.env.PORTAL_ORIGINS ?? "http://localhost:3200"
  )
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return new Set(daftar);
}

/** Header `origin` lalu `referer` — null bila keduanya tidak ada. */
function asalRequest(req: {
  headers: Record<string, string | string[] | undefined>;
}): string | null {
  const ambil = (k: string): string | undefined => {
    const v = req.headers[k];
    return typeof v === "string" ? v : Array.isArray(v) ? v[0] : undefined;
  };
  const origin = ambil("origin");
  if (origin) return origin.replace(/\/+$/, "");
  const referer = ambil("referer");
  if (referer) {
    try {
      return new URL(referer).origin;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Prefiks ruang cookie untuk request ini — `"ecom"` bila asal = portal
 * member, `"nexierp"` selainnya (tanpa Origin = default backoffice).
 */
export function prefiksSesi(
  req: { headers: Record<string, string | string[] | undefined> },
): string {
  const asal = asalRequest(req);
  if (asal && asalPortal().has(asal)) return "ecom";
  return "nexierp";
}

/** Nama cookie sesi untuk request — jenis `"at"` | `"rt"`. */
export function namaCookieSesi(
  req: { headers: Record<string, string | string[] | undefined> },
  jenis: "at" | "rt",
): string {
  return prefiksSesi(req) === "ecom"
    ? jenis === "at"
      ? AT_COOKIE_PORTAL
      : RT_COOKIE_PORTAL
    : jenis === "at"
      ? AT_COOKIE
      : RT_COOKIE;
}

const BASE_ATTRS = "Path=/; HttpOnly; SameSite=Lax";

function serialize(name: string, value: string, maxAgeSec: number): string {
  const secure = process.env.COOKIE_SECURE === "true" ? "; Secure" : "";
  return `${name}=${value}; ${BASE_ATTRS}; Max-Age=${maxAgeSec}${secure}`;
}

/** Pas cookie Set-Cookie setelah login/refresh — RUANG sesuai origin. */
export function sessionCookies(
  req: { headers: Record<string, string | string[] | undefined> },
  accessToken: string,
  refreshToken: string,
  rtMaxAgeSec = 43_200,
): string[] {
  const p = prefiksSesi(req);
  return [
    serialize(`${p}_at`, accessToken, 900),
    serialize(`${p}_rt`, refreshToken, rtMaxAgeSec),
  ];
}

/** Cookie kedaluwarsa untuk logout — ruang sesuai origin request. */
export function clearedSessionCookies(
  req: { headers: Record<string, string | string[] | undefined> },
): string[] {
  const p = prefiksSesi(req);
  return [
    `${p}_at=; ${BASE_ATTRS}; Max-Age=0`,
    `${p}_rt=; ${BASE_ATTRS}; Max-Age=0`,
  ];
}

/** Ambil nilai cookie by name dari header `cookie` request. */
export function cookieTokenOf(
  req: { headers: Record<string, string | string[] | undefined> },
  name: string,
): string | null {
  const raw = req.headers["cookie"];
  const header =
    typeof raw === "string" ? raw : Array.isArray(raw) ? raw[0] : undefined;
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name && rest.length > 0)
      return decodeURIComponent(rest.join("="));
  }
  return null;
}

/** Access token sesi dari cookie RUANG request (guard + portal-guard). */
export function cookieAksesOf(
  req: { headers: Record<string, string | string[] | undefined> },
): string | null {
  return cookieTokenOf(req, namaCookieSesi(req, "at"));
}

/** Refresh token sesi dari cookie RUANG request (endpoint refresh). */
export function cookieRefreshOf(
  req: { headers: Record<string, string | string[] | undefined> },
): string | null {
  return cookieTokenOf(req, namaCookieSesi(req, "rt"));
}
