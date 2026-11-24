import type { Metadata, Viewport } from "next";
import { Toaster } from "@/components/ui/sonner";

import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "NexiShop — Portal Toko Online NexiERP",
    template: "%s · NexiShop",
  },
  description:
    "Portal toko online NexiERP — katalog terkurasi, flash sale, checkout cepat, pembayaran aman (bayar online & transfer manual), dan poin loyalitas member.",
  applicationName: "NexiShop",
  openGraph: {
    type: "website",
    locale: "id_ID",
    siteName: "NexiShop",
    title: "NexiShop — Portal Toko Online NexiERP",
  },
};

export const viewport: Viewport = {
  themeColor: "#4f46e5",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body className="min-h-screen">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
