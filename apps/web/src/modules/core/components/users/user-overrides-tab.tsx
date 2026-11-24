"use client";

/**
 * Tab OVERRIDE PERMISSION USER (halaman Peran) — pengecualian izin RBAC
 * v2.1 per SET permission (core_user_permissions, ddl/52):
 *
 * - Pilih user (search debounce 300 ms, kandidat dari katalog pengguna) →
 *   tabel override user tsb ber-paginasi SERVER — pola live-tabel-server
 *   (`useServerPage` + `useDebouncedValue` + `keepPreviousData` +
 *   `ServerPager` + `TableSearch`, security-page/wilayah-page).
 * - SEMANTIK EVALUASI: deny eksplisit (`granted=false`) MENANG atas grant
 *   role mana pun; grant eksplisit menambah izin di luar role; `expiresAt`
 *   terlewat = override berhenti berlaku. Tanpa override, user murni
 *   mengikuti izin role-nya (backend deny-by-default).
 * - Guard ENDPOINT-based: semua tombol/dialog memakai permission
 *   `{method, path}` (`/system/user-overrides`) — role tanpa SET melihat
 *   tombol mati + tooltip, item Hapus tak dirender oleh RowActionsDropdown.
 * - Setelah mutasi (POST upsert / DELETE), backend menyiarkan event
 *   `rbac.changed` (Socket.IO) yang OTOMATIS me-refresh permission efektif
 *   & guard UI semua klien tanpa reload; frontend cukup meng-invalidate
 *   query tabel `["system","user-overrides", userId]` (+ Sheet detail
 *   pengguna `["system","userDetail", userId]`).
 *
 * Wiring mutasi/toast/invalidasi hidup di `hooks/user-overrides-hooks.ts`;
 * komponen murni orkestrasi + presentasi (dialog ditutup dari HASIL aksi).
 */
import { useState } from "react";
import { Plus, ShieldCheck, Trash2, UserCog } from "@/components/icons";
import { GuardedButton } from "@/lib/ui-guard";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { RowActionsDropdown } from "@/components/shared/row-actions";
import { ServerPager, TableSearch } from "@/components/shared/page-size-select";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useServerPage } from "@/hooks/use-server-page";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination";
import type { UserRow } from "@/modules/core/api/users-api";
import {
  useOverrideHapusAksi,
  useOverrideKandidat,
  useOverrideTabel,
} from "@/modules/core/hooks/user-overrides-hooks";
import { OverrideFormDialog } from "@/modules/core/components/users/user-override-form-dialog";
import type { UserOverrideView } from "@nexierp/schemas";

export function UserOverridesTab() {
  const [userSearch, setUserSearch] = useState("");
  const [selectedUser, setSelectedUser] = useState<UserRow | null>(null);
  const [overrideSearch, setOverrideSearch] = useState("");
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [addOpen, setAddOpen] = useState(false);
  const [hapusTarget, setHapusTarget] = useState<UserOverrideView | null>(null);

  // Kandidat user — query + filter klien via hook (cache ["system","users"]).
  const debouncedUserSearch = useDebouncedValue(userSearch, 300);
  const { users, kandidat } = useOverrideKandidat(debouncedUserSearch);

  // Tabel override — query AKTIF hanya saat user sudah dipilih (enabled);
  // sebelum itu placeholder, TANPA fetch (pola hooks wilayah).
  const debouncedSearch = useDebouncedValue(overrideSearch, 300);
  const pageKey = `${selectedUser?.id ?? 0}|${debouncedSearch}|${pageSize}`;
  const { requestedPage, setPage } = useServerPage(pageKey);
  const overrides = useOverrideTabel({
    userId: selectedUser?.id,
    page: requestedPage,
    pageSize,
    search: debouncedSearch,
  });
  const totalPages = overrides.data?.totalPages ?? 1;
  const page = Math.min(requestedPage, totalPages);

  const hapusAksi = useOverrideHapusAksi({ userId: selectedUser?.id });

  const pilihUser = (u: UserRow) => {
    setSelectedUser(u);
    setOverrideSearch("");
  };

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {/* Panel pilih user (master) */}
      <Card className="self-start">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <UserCog className="size-4 text-primary" /> Pilih Pengguna
          </CardTitle>
          <CardDescription>
            Override berlaku untuk SATU user — pilih dulu penggunanya.
          </CardDescription>
          <TableSearch
            value={userSearch}
            onChange={setUserSearch}
            placeholder="Cari nama, username, atau departemen…"
            className="relative mt-2 w-full"
          />
        </CardHeader>
        <CardContent className="space-y-1">
          {users.isLoading ? (
            Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))
          ) : kandidat.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Tidak ada pengguna yang cocok.
            </p>
          ) : (
            kandidat.map((u) => {
              const dipilih = selectedUser?.id === u.id;
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => pilihUser(u)}
                  className={cn(
                    "w-full rounded-lg border p-2.5 text-left transition-colors hover:bg-muted/60",
                    dipilih && "border-primary bg-muted/60",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-sm font-medium">
                      {u.name}
                    </span>
                    {u.isActive ? (
                      <Badge variant="success">aktif</Badge>
                    ) : (
                      <Badge variant="secondary">nonaktif</Badge>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <code className="rounded bg-muted px-1 py-0.5">
                      @{u.username}
                    </code>
                    {u.department && <span>{u.department}</span>}
                  </div>
                </button>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Tabel override user terpilih (detail) */}
      <Card className="lg:col-span-2">
        <CardHeader className="flex-row items-start justify-between space-y-0 pb-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="size-4 text-primary" />
              Override {selectedUser ? selectedUser.name : ""}
            </CardTitle>
            <CardDescription>
              Deny eksplisit menang atas grant role; kosong = murni ikut role.
            </CardDescription>
          </div>
          <GuardedButton
            permission={{ method: "POST", path: "/system/user-overrides" }}
            disabled={!selectedUser}
            onClick={() => setAddOpen(true)}
          >
            <Plus className="size-4" /> Tambah Override
          </GuardedButton>
        </CardHeader>
        <CardContent>
          {!selectedUser ? (
            <div className="flex min-h-40 items-center justify-center rounded-md border border-dashed p-4">
              <p className="text-sm text-muted-foreground">
                Pilih pengguna untuk melihat override-nya.
              </p>
            </div>
          ) : (
            <>
              <TableSearch
                value={overrideSearch}
                onChange={setOverrideSearch}
                placeholder="Cari nama permission…"
                className="mb-3 w-full max-w-xs"
              />
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10" />
                    <TableHead>Permission</TableHead>
                    <TableHead>Modul</TableHead>
                    <TableHead>Keputusan</TableHead>
                    <TableHead className="hidden md:table-cell">
                      Berlaku s/d
                    </TableHead>
                    <TableHead className="hidden lg:table-cell">
                      Diberikan oleh
                    </TableHead>
                    <TableHead className="hidden lg:table-cell">
                      Diberikan saat
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {overrides.isLoading ? (
                    <TableRow>
                      <TableCell colSpan={7}>
                        <Skeleton className="h-9 w-full" />
                      </TableCell>
                    </TableRow>
                  ) : (overrides.data?.rows.length ?? 0) === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7}>
                        <p className="py-6 text-center text-sm text-muted-foreground">
                          Tidak ada pengecualian — user murni mengikuti izin
                          role-nya.
                        </p>
                      </TableCell>
                    </TableRow>
                  ) : (
                    (overrides.data?.rows ?? []).map((o) => (
                      <TableRow key={o.id}>
                        <TableCell>
                          <RowActionsDropdown
                            row={o}
                            label={o.permissionName}
                            actions={[
                              {
                                label: "Hapus",
                                icon: Trash2,
                                destructive: true,
                                permission: {
                                  method: "DELETE",
                                  path: `/system/user-overrides/${o.id}`,
                                },
                                onSelect: (row) => setHapusTarget(row),
                              },
                            ]}
                          />
                        </TableCell>
                        <TableCell>
                          <code className="text-xs font-medium">
                            {o.permissionName}
                          </code>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className="font-mono text-[10px]"
                          >
                            {o.moduleKey}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {o.granted ? (
                            <Badge variant="success">Izinkan</Badge>
                          ) : (
                            <Badge variant="destructive">Tolak</Badge>
                          )}
                        </TableCell>
                        <TableCell className="hidden text-xs text-muted-foreground md:table-cell">
                          {o.expiresAt
                            ? formatDateTime(o.expiresAt)
                            : "Permanen"}
                        </TableCell>
                        <TableCell className="hidden text-xs text-muted-foreground lg:table-cell">
                          {o.grantedByName ?? "—"}
                        </TableCell>
                        <TableCell className="hidden text-xs text-muted-foreground lg:table-cell">
                          {formatDateTime(o.grantedAt)}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
              <ServerPager
                page={page}
                pageCount={totalPages}
                total={overrides.data?.total ?? 0}
                pageSize={pageSize}
                setPage={setPage}
                setPageSize={setPageSize}
                className="mt-3"
              />
            </>
          )}
        </CardContent>
      </Card>

      {selectedUser && (
        <OverrideFormDialog
          key={selectedUser.id}
          user={selectedUser}
          open={addOpen}
          onOpenChange={setAddOpen}
        />
      )}

      <ConfirmDialog
        open={hapusTarget != null}
        onOpenChange={(v) => !v && setHapusTarget(null)}
        title={`Hapus override "${hapusTarget?.permissionName ?? ""}"?`}
        description={`Pengecualian ${hapusTarget?.granted ? "Izinkan" : "Tolak"} untuk ${selectedUser?.name ?? ""} dicabut — user kembali mengikuti izin role-nya untuk permission ini.`}
        pending={hapusAksi.isPending}
        onConfirm={() => {
          if (hapusTarget)
            void hapusAksi
              .hapus(hapusTarget.id)
              .then((ok) => ok && setHapusTarget(null));
        }}
      />
    </div>
  );
}
