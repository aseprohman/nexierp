/**
 * Map nama ikon menu (string `core_menus.icon`) → komponen lucide.
 * Key NORMAL (huruf kecil, tanpa pemisah) sehingga "LayoutDashboard",
 * "layout-dashboard" dan "layout_dashboard" sama-sama cocok.
 * Fallback: ikon generik.
 */
import type { LucideIcon } from "lucide-react";
import {
  ArrowLeftRight,
  BarChart3,
  Barcode,
  Blocks,
  Boxes,
  Calculator,
  CalendarCheck,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  ClipboardPen,
  CopyPlus,
  Database,
  FileCog,
  FileText,
  FolderTree,
  FlaskConical,
  Gauge,
  GitBranch,
  History,
  ImageIcon,
  Inbox,
  KeyRound,
  Layers,
  LayoutDashboard,
  ListTree,
  Lock,
  MapPin,
  Package,
  PackageOpen,
  Percent,
  Rocket,
  Route,
  Scale,
  ScanBarcode,
  ScrollText,
  Settings,
  Settings2,
  Ship,
  Shield,
  ShieldCheck,
  Sparkles,
  Star,
  Tags,
  TrendingUp,
  Truck,
  UsersRound,
  Warehouse,
  Webhook,
} from "@/components/icons";

export const MENU_ICONS: Record<string, LucideIcon> = {
  layoutdashboard: LayoutDashboard,
  settings2: Settings2,
  settings: Settings,
  usersround: UsersRound,
  keyround: KeyRound,
  shieldcheck: ShieldCheck,
  shield: Shield,
  blocks: Blocks,
  lock: Lock,
  history: History,
  package: Package,
  layers: Layers,
  copyplus: CopyPlus,
  star: Star,
  sparkles: Sparkles,
  filetext: FileText,
  gauge: Gauge,
  database: Database,
  webhook: Webhook,
  listtree: ListTree,
  foldertree: FolderTree,
  tags: Tags,
  percent: Percent,
  rocket: Rocket,
  inbox: Inbox,
  filecog: FileCog,
  // icon menu kanonik ddl/37 (klasifikasi konteks core & inventory)
  arrowleftright: ArrowLeftRight,
  scrolltext: ScrollText,
  clipboardpen: ClipboardPen,
  clipboardcheck: ClipboardCheck,
  calendardays: CalendarDays,
  barchart3: BarChart3,
  trendingup: TrendingUp,
  clipboardlist: ClipboardList,
  scanbarcode: ScanBarcode,
  route: Route,
  scale: Scale,
  truck: Truck,
  imageicon: ImageIcon,
  image: ImageIcon,
  // ikon menu modul INVENTORY (seed-menus.sql inv)
  arrowsleftright: ArrowLeftRight,
  boxes: Boxes,
  warehouse: Warehouse,
  mappin: MapPin,
  mappinned: MapPin,
  barcode: Barcode,
  ship: Ship,
  calculator: Calculator,
  packageopen: PackageOpen,
  gitbranch: GitBranch,
  calendarcheck: CalendarCheck,
  // ikon menu modul PGW (seed-menus-pgw.sql — Simulasi playground)
  flaskconical: FlaskConical,
};

export const MENU_ICON_FALLBACK: LucideIcon = Layers;

/** Resolusi nama ikon (string DB) → komponen lucide. */
export function resolveMenuIcon(name?: string | null): LucideIcon {
  if (!name) return MENU_ICON_FALLBACK;
  return (
    MENU_ICONS[name.toLowerCase().replace(/[^a-z0-9]/g, "")] ??
    MENU_ICON_FALLBACK
  );
}
