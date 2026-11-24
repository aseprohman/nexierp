import {
  Blocks,
  KeyRound,
  LayoutDashboard,
  ListTree,
  MapPin,
  Route,
  UsersRound,
} from "lucide-react";
import type { NavSection } from "@/config/nav-types";

/**
 * Navigasi modul System & Authorization — mirror `docs/DDL-core.sql`.
 * Semua fitur aktif by default (infrastruktur inti seluruh ERP — tanpa
 * pemisahan paket/tier di NexiERP).
 */
export const navSections: NavSection[] = [
  {
    label: "Utama",
    items: [
      {
        label: "Overview",
        href: "/core",
        icon: LayoutDashboard,
        description: "Kesehatan akses & statistik platform",
      },
    ],
  },
  {
    label: "Akses & Otorisasi",
    items: [
      {
        label: "Pengguna",
        href: "/core/users",
        icon: UsersRound,
        description: "Akun, role, lockout & reset password",
      },
      {
        label: "Peran & Izin Global",
        href: "/core/roles",
        icon: KeyRound,
        description: "Role sebagai data + matrix izin global",
      },
      {
        label: "Registry Endpoint",
        href: "/core/registry",
        icon: Route,
        description: "Registry endpoint API & katalog permission v2",
      },
      {
        label: "Menu Navigasi",
        href: "/core/menus",
        icon: ListTree,
        description: "Menu tree data-driven & penugasan menu per role",
      },
      {
        label: "Manajemen Modul",
        href: "/core/modules",
        icon: Blocks,
        description:
          "Aktifkan/nonaktifkan modul ERP & permission string per role",
      },
      {
        label: "Referensi Wilayah",
        href: "/core/wilayah",
        icon: MapPin,
        description:
          "Provinsi, kota, kecamatan & kelurahan + kode pos (Kepmendagri 2025 + Pos Indonesia) — konsumen ECOM alamat member & SHP ongkir",
      },
    ],
  },
];
