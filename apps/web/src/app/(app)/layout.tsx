import type { Metadata } from "next";
import { AppShell } from "@/components/layout/app-shell";

/**
 * Seluruh halaman setelah login bersifat privat (data perusahaan) —
 * larang pengindeksan oleh mesin pencari & AI crawler.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
