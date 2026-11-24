/**
 * Resolver URL media portal — SATU pintu tampilan media.
 *
 * Kontrak ECOM memberi `coverUrl`/`media[].url`/`gambarUrl` relatif API
 * (`/ecom/portal/media/<entity_id>` — proxy otorisasi di server API).
 * Portal merender media via proxy SAME-ORIGIN
 * `/ecom-portal-media/<entity_id>` (route handler `app/ecom-portal-media/`)
 * — mengalirkan bytes dari API/MinIO di server, sehingga `<img>` selalu
 * same-origin: tuntas di semua browser (tanpa CORS, tanpa blokir subresource
 * lintas-origin). Absolut (http…) dipakai apa adanya.
 */

export function mediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  const path = url.startsWith("/") ? url : `/${url}`;
  const m = /^\/ecom\/portal\/media\/([^/?#]+)/.exec(path);
  if (m) return `/ecom-portal-media/${m[1]}`;
  return path;
}
