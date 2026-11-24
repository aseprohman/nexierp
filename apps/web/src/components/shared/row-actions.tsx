"use client";

/**
 * RowActionsDropdown — kolom aksi baris tabel sebagai SATU tombol icon `⋮`
 * (titik vertikal) yang membuka DropdownMenu berisi semua aksi baris. Mengganti pola tombol
 * inline 2–4 icon berjejer di kolom kanan; kolom aksi disempurnakan jadi
 * kolom pertama `w-10`.
 *
 * Kontrak (paritas GuardedButton):
 *  - `permission` berupa permission code string ATAU endpoint
 *    `{ method, path }` — endpoint dimap ke code via peta core_routes
 *    (`useRouteMap` + `matchRoute`, semantik sama dengan `useApiPermission`):
 *    role tak berizin → item tidak dirender; peta belum termuat/route tak
 *    terdaftar → fail-open tampil (backend tetap deny-by-default).
 *  - Semua aksi tersaring (`when`/izin) → return null: sel kosong, TANPA
 *    tombol `⋯` yang membuka menu kosong.
 *  - Item destruktif (`destructive`) dirender merah; `onSelect`-nya tetap
 *    membuka dialog konfirmasi/alasan milik pemanggil — bukan eksekusi.
 *  - Presentasi murni: tidak fetch data, tidak mutate — handler dari pemanggil.
 */
import { Fragment } from "react";
import type { LucideIcon } from "lucide-react";
import { EllipsisVertical } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { matchRoute, useRouteMap } from "@/lib/ui-guard/api-permission";
import { usePermissionState } from "@/lib/ui-guard/use-permission";
import type { UiPermission } from "@/lib/ui-guard/guard";

export interface RowAction<T> {
  label: string;
  icon: LucideIcon;
  /** Izin endpoint `{method, path}` ATAU permission code — sama dgn GuardedButton. */
  permission?: UiPermission;
  /** Tampilkan hanya bila kondisi baris memenuhi (mis. `status === "DRAFT"`). */
  when?: (row: T) => boolean;
  /** Item merah (Hapus/Batal) — onSelect tetap membuka dialog konfirmasinya. */
  destructive?: boolean;
  /** Garis pemisah di atas item ini (destruktif paling bawah, dipisah). */
  separatorBefore?: boolean;
  /** Nonaktifkan item (mis. mutation pending) — tetap tampil agar posisi stabil. */
  disabled?: boolean;
  onSelect: (row: T) => void;
}

export function RowActionsDropdown<T>({
  row,
  actions,
  label,
}: {
  row: T;
  actions: RowAction<T>[];
  /** Label aksesibilitas trigger, mis. kode baris: `Aksi {label}`. */
  label: string;
}) {
  const { can, canAny, canAll, ready } = usePermissionState();
  const { data: routeMap } = useRouteMap();

  const berizin = (p: UiPermission): boolean => {
    if (typeof p === "string") return ready ? can(p) : true;
    if ("any" in p) return ready ? canAny(p.any) : true;
    if ("all" in p) return ready ? canAll(p.all) : true;
    // endpoint → code via peta core_routes; tak terdaftar/belum termuat = fail-open
    const code = matchRoute(routeMap, p.method, p.path);
    return code == null || !ready ? true : can(code);
  };

  const visible = actions.filter(
    (a) => (!a.when || a.when(row)) && (!a.permission || berizin(a.permission)),
  );
  if (visible.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Aksi ${label}`}>
          <EllipsisVertical className="size-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        {visible.map((a) => (
          <Fragment key={a.label}>
            {a.separatorBefore && <DropdownMenuSeparator />}
            <DropdownMenuItem
              variant={a.destructive ? "destructive" : "default"}
              disabled={a.disabled}
              onSelect={() => a.onSelect(row)}
            >
              <a.icon className="size-4" aria-hidden />
              {a.label}
            </DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
