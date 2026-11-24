import type { NextConfig } from "next";

/**
 * Gateway same-origin (pola mockup "web rewrite /api"): seluruh request
 * browser portal memakai path RELATIF `/api/...` di origin :3200 — Next
 * meneruskannya server-side ke API NestJS (:3001). Tuntas di semua browser
 * (tanpa CORS / tanpa blokir subresource lintas-origin — ZCode IAB memblokir
 * request lintas-origin :3200→:3001 sebelum sampai API; bukti uji browser).
 * Cookie sesi httpOnly tetap utuh: Set-Cookie API diteruskan lewat proxy ke
 * origin portal. SSR (RSC) TIDAK lewat rewrite — server memanggil API
 * langsung (`apiFetchServer`, tanpa hop).
 */
const nextConfig: NextConfig = {
  // Hasilkan .next/standalone untuk deployment container (pola apps/web).
  output: "standalone",
  async rewrites() {
    const apiTarget =
      process.env.PORTAL_API_URL ??
      process.env.NEXT_PUBLIC_API_URL ??
      "http://localhost:3001";
    return [
      {
        source: "/api/:path*",
        destination: `${apiTarget.replace(/\/+$/, "")}/api/:path*`,
      },
      // URL pesanan lama → area akun (sidebar member konsisten).
      { source: "/pesanan", destination: "/akun/pesanan" },
      { source: "/pesanan/:nomor", destination: "/akun/pesanan/:nomor" },
    ];
  },
};

export default nextConfig;
