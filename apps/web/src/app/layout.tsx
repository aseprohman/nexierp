import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Providers } from "@/providers";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/**
 * SEO hanya untuk halaman publik (login) — halaman setelah login bersifat
 * privat dan di-noindex lewat layout route group (app).
 */
const APP_TAGLINE =
  "Platform ERP Modern, Skalabel, Praktis dan Terintegrasi AI untuk Semua Skala Perusahaan";

export const metadata: Metadata = {
  title: {
    default: `NexiERP — ${APP_TAGLINE}`,
    template: "%s · NexiERP",
  },
  description: `NexiERP adalah ${APP_TAGLINE}. Modul dalam satu platform: System & Authorization — semua fitur aktif, tanpa pemisahan paket.`,
  keywords: [
    "NexiERP",
    "platform ERP modern",
    "ERP terintegrasi AI",
    "software ERP Indonesia",
    "ERP terintegrasi",
    "aplikasi ERP UMKM",
    "ERP enterprise",
    "sistem authorization RBAC",
  ],
  applicationName: "NexiERP",
  category: "business software",
  formatDetection: { telephone: false },
  openGraph: {
    type: "website",
    locale: "id_ID",
    siteName: "NexiERP",
    title: `NexiERP — ${APP_TAGLINE}`,
    description: `NexiERP adalah ${APP_TAGLINE}. System & Authorization dan Inventory dalam satu platform — semua fitur aktif.`,
  },
  twitter: {
    card: "summary",
    title: `NexiERP — ${APP_TAGLINE}`,
    description: `NexiERP adalah ${APP_TAGLINE}. System & Authorization dan Inventory dalam satu platform.`,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
