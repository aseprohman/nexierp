import { ArrowLeftRight, Layers } from "lucide-react";
import type { NavSection } from "@/config/nav-types";

/**
 * Navigasi fallback modul INVENTORY — dipakai sidebar bila menu RBAC backend
 * belum termuat (sumber utama: core_menus via /auth/me, lihat
 * use-sidebar-sections). Fitur tersisa: gerakan stok (RCV/DLV/TRF/SCR +
 * dokumen mutasi) & kartu stok (saldo). Route terkunci di
 * `src/app/(app)/inventory/**` — href = /inventory/**.
 */
export const navSections: NavSection[] = [
  {
    label: "Stok & Operasi",
    items: [
      {
        label: "Mutasi Transfer",
        href: "/inventory/operasi/gerakan",
        icon: ArrowLeftRight,
        description: "Pindah antar lokasi internal + dokumen mutasi",
      },
      {
        label: "Saldo Stok",
        href: "/inventory/stok",
        icon: Layers,
        description: "On-hand, dipesan, tersedia (ATP)",
      },
    ],
  },
];
