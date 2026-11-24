import { Cpu, Server, Wallet } from "lucide-react";
import type { NavSection } from "@/config/nav-types";

/**
 * Navigasi fallback modul AI (AI-LLM) — dipakai sidebar bila menu RBAC
 * backend belum termuat (sumber utama: core_menus via /auth/me, lihat
 * use-sidebar-sections). Grup per klasifikasi fitur: Utama = Dashboard
 * Biaya (ledger pemakaian LLM — hanya nilai uang, tanpa ekspos token),
 * Master = provider vendor, model & harga historis. Route terkunci di
 * `src/app/(app)/ai/<fitur>/page.tsx` — href = /ai/<fitur>.
 */
export const navSections: NavSection[] = [
  {
    label: "Utama",
    items: [
      {
        label: "Dashboard Biaya",
        href: "/ai/pemakaian",
        icon: Wallet,
        description: "Ledger biaya pemakaian LLM & rekap budget",
      },
    ],
  },
  {
    label: "Master",
    items: [
      {
        label: "Provider",
        href: "/ai/provider",
        icon: Server,
        description: "Vendor LLM multi-vendor: kunci API, environment & uji koneksi",
      },
      {
        label: "Model & Harga",
        href: "/ai/model",
        icon: Cpu,
        description: "Model per provider, budget bulanan & harga historis",
      },
    ],
  },
];
