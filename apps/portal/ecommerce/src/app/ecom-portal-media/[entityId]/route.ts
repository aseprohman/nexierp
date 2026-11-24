/**
 * Proxy media portal — SAME-ORIGIN (pola mockup "web rewrite /media/*"):
 * `<img>` klien meminta `/ecom-portal-media/<entityId>` di origin portal,
 * route handler ini meneruskan ke endpoint proxy ECOM
 * `GET {API_URL}/api/ecom/portal/media/<entityId>` (redirect: follow) dan
 * MENGALIRKAN bytes gambar balik dengan content-type/cache-control asli.
 *
 * Kenapa: subresource lintas-origin (img langsung ke :3001) diblokir sebagian
 * lingkungan browser (ZCode IAB — request tidak pernah sampai API), dan
 * tetap memicu CORS di fetch. Same-origin menyelesaikan semuanya; otorisasi
 * tetap di server API (deny-by-default: hanya media katalog PUBLIK/banner
 * AKTIF — respons 404 diteruskan apa adanya).
 */

import { API_URL } from "@/lib/api-client";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ entityId: string }> },
): Promise<Response> {
  const { entityId } = await params;
  const sumber = await fetch(
    `${API_URL}/api/ecom/portal/media/${encodeURIComponent(entityId)}`,
    { redirect: "follow" },
  );
  const headers = new Headers();
  const tipe = sumber.headers.get("content-type");
  if (tipe) headers.set("content-type", tipe);
  const cache = sumber.headers.get("cache-control");
  headers.set("cache-control", cache ?? "public, max-age=300");
  return new Response(sumber.body, { status: sumber.status, headers });
}
