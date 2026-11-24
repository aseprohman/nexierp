"use client";

import { useMemo, useState } from "react";
import { Check, Search, TriangleAlert } from "@/components/icons";
import { usePermission } from "@/components/shared/permission";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { PermissionCatalogRow } from "@/modules/core/api/roles-api";
import {
  useRolesGrantedIds,
  useRolesIzinSimpanAksi,
  useRolesKatalog,
} from "@/modules/core/hooks/roles-hooks";

/**
 * Editor izin role — KONSEP v2.1 (SET-based, DATAR).
 *
 * `core_permissions` adalah tabel DATAR berisi SET permission bernama
 * (mis. "system.rbac") — TANPA hirarki modul→fitur, jadi katalog dirender
 * sebagai satu daftar checkbox datar (urut nama SET). Role menyandang SET
 * via junction `core_role_permissions`; state checked dibaca dari
 * GET /system/roles/:id/permission-sets (id SET granted), simpan = REPLACE
 * penuh via PUT /system/roles/:id/permissions `{permissionIds}` — SET di
 * luar daftar yang dikirim DICABUT.
 *
 * Dipakai halaman Peran (`/core/roles`). Wiring simpan (mutasi + toast +
 * invalidasi) hidup di `hooks/roles-hooks.ts` (`useRolesIzinSimpanAksi`).
 * `roleCode` berubah → pass `key={roleCode}` agar draft di-reset.
 */

/** Checkbox native bergaya shadcn (tidak ada komponen ui/checkbox di kit). */
function RowCheckbox(props: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <input
      type="checkbox"
      checked={props.checked}
      disabled={props.disabled}
      onChange={(e) => props.onChange(e.target.checked)}
      aria-label={props.label}
      className="size-4 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
    />
  );
}

export function RolePermissionEditor(props: {
  /** Kode role yang disunting — parent wajib me-`key` komponen ini dgn roleCode. */
  roleCode: string;
  /** Label role untuk judul (opsional — fallback roleCode). */
  roleLabel?: string;
  /** Kelas pembungkus Card (mis. jarak atas dari header halaman). */
  className?: string;
  onSaved?: () => void;
}) {
  const { roleCode, roleLabel } = props;
  const { can } = usePermission();
  const editable = can("edit");
  const [search, setSearch] = useState("");
  /** Draft perubahan — null = belum disunting (mengikuti data server). */
  const [draft, setDraft] = useState<Set<number> | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const catalog = useRolesKatalog();
  const grantedIds = useRolesGrantedIds(roleCode);

  const granted = useMemo(
    () => new Set(grantedIds.data ?? []),
    [grantedIds.data],
  );
  const effective = draft ?? granted;
  const dirty = draft != null;

  /** Katalog datar terurut nama SET + filter pencarian (kode/deskripsi). */
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (catalog.data ?? [])
      .filter(
        (r) =>
          !q ||
          r.code.toLowerCase().includes(q) ||
          (r.description ?? "").toLowerCase().includes(q),
      )
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [catalog.data, search]);

  const added = dirty
    ? [...effective].filter((id) => !granted.has(id)).length
    : 0;
  const removed = dirty
    ? [...granted].filter((id) => !effective.has(id)).length
    : 0;

  const aksi = useRolesIzinSimpanAksi({
    roleCode,
    roleLabel,
    onSelesai: props.onSaved,
  });

  const toggle = (row: PermissionCatalogRow, checked: boolean) => {
    const next = new Set(effective);
    if (checked) next.add(row.id);
    else next.delete(row.id);
    setDraft(next);
  };

  const isLoading = catalog.isLoading || grantedIds.isLoading;
  const activeCount = effective.size;

  return (
    <Card className={props.className}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          Katalog Izin — {roleLabel ?? roleCode}
          {dirty && (
            <Badge variant="warning">
              belum disimpan (+{added}/−{removed})
            </Badge>
          )}
        </CardTitle>
        <CardDescription>
          SET permission datar dari <code>core_permissions</code> — satu
          checkbox per SET (kumpulan endpoint). Simpan = REPLACE penuh: SET yang
          tidak dicentang akan dicabut dari role.
        </CardDescription>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Cari nama SET…"
              className="h-8 w-64 pl-8"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <span className="text-xs text-muted-foreground">
            {activeCount} dari {catalog.data?.length ?? "…"} SET dipilih
          </span>
          {dirty && (
            <Button
              variant="ghost"
              size="sm"
              className="h-8"
              onClick={() => setDraft(null)}
            >
              Batalkan perubahan
            </Button>
          )}
          <Button
            size="sm"
            className="ml-auto h-8"
            disabled={!editable || !dirty || aksi.isPending}
            onClick={() => setConfirmOpen(true)}
          >
            <Check className="size-4" /> Simpan Izin Role
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Tidak ada SET permission yang cocok dengan pencarian.
          </p>
        ) : (
          <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {rows.map((r) => (
              <label
                key={r.id}
                className={cn(
                  "flex items-start gap-2 rounded px-1 py-1",
                  editable && r.status === "active"
                    ? "cursor-pointer hover:bg-muted/50"
                    : "cursor-not-allowed opacity-60",
                )}
              >
                <RowCheckbox
                  checked={effective.has(r.id)}
                  disabled={!editable || r.status !== "active"}
                  onChange={(checked) => toggle(r, checked)}
                  label={r.code}
                />
                <span className="min-w-0">
                  <code className="block truncate text-xs font-medium">
                    {r.code}
                  </code>
                  <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span>{r.routeCount} route</span>
                    {r.moduleKey && (
                      <Badge
                        variant="outline"
                        className="font-mono text-[10px]"
                      >
                        {r.moduleKey}
                      </Badge>
                    )}
                    {r.isSystem && <Badge variant="secondary">sistem</Badge>}
                    {r.status !== "active" && (
                      <Badge variant="destructive">nonaktif</Badge>
                    )}
                    {r.description && (
                      <span className="truncate" title={r.description}>
                        {r.description}
                      </span>
                    )}
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}
        {!editable && (
          <p className="mt-3 text-xs text-muted-foreground">
            Role Anda read-only — perubahan izin role dinonaktifkan.
          </p>
        )}
      </CardContent>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <TriangleAlert className="size-4 text-amber-500" /> REPLACE izin
              role
            </DialogTitle>
            <DialogDescription>
              Menyimpan akan MENGGANTI seluruh SET permission role{" "}
              <b>{roleLabel ?? roleCode}</b> dengan yang tercentang.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5 rounded-md border p-3 text-sm">
            <div className="flex justify-between">
              <span>Total SET terpilih</span>
              <b>{activeCount}</b>
            </div>
            <div className="flex justify-between text-emerald-700">
              <span>Grant baru</span>
              <b>+{added}</b>
            </div>
            <div className="flex justify-between text-rose-700">
              <span>Dicabut (tidak dicentang)</span>
              <b>−{removed}</b>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Batal
            </Button>
            <Button
              disabled={aksi.isPending}
              onClick={() =>
                void aksi.simpan(effective).then((ok) => {
                  // Draft & konfirmasi dibersihkan dari HASIL simpan.
                  if (ok) {
                    setDraft(null);
                    setConfirmOpen(false);
                  }
                })
              }
            >
              Ya, Simpan {activeCount} SET
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
