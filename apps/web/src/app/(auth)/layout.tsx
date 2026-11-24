import type { Metadata } from "next";

/**
 * Halaman login adalah satu-satunya halaman publik — inilah yang dilihat
 * Google & AI crawler. Judul memakai tagline penuh (absolute, tanpa template).
 */
export const metadata: Metadata = {
  title: {
    absolute:
      "NexiERP — Platform ERP Modern, Skalabel, Praktis dan Terintegrasi AI untuk Semua Skala Perusahaan",
  },
  description:
    "NexiERP adalah Platform ERP Modern, Skalabel, Praktis dan Terintegrasi AI untuk Semua Skala Perusahaan. System & Authorization dan Inventory dalam satu platform — semua fitur aktif.",
  alternates: { canonical: "/login" },
};

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
