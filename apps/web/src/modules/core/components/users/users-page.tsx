"use client";

import { useState } from "react";
import {
  Ban,
  Eye,
  TimerReset,
  Unlock,
  UserCog,
  UserPlus,
} from "@/components/icons";
import {
  RowActionsDropdown,
  type RowAction,
} from "@/components/shared/row-actions";
import { PageHeader } from "@/components/shared/page-header";
import { GuardedButton } from "@/components/shared/permission";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useServerPage } from "@/hooks/use-server-page";
import { initials } from "@/lib/utils";
import { formatDateTime } from "@/lib/format";
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination";
import { userStatusBadges } from "@/components/shared/badges";
import { ServerPager } from "@/components/shared/page-size-select";
import { SortableHead } from "@/components/shared/list-controls";
import type { UserRow } from "@/modules/core/api/users-api";
import {
  useRolesPublik,
  useUsersResetPasswordAksi,
  useUsersStatusAksi,
  useUsersTabel,
  useUsersUnlockAksi,
} from "@/modules/core/hooks/users-hooks";
import { locked } from "@/modules/core/types/users-types";
import { CreateUserDialog } from "@/modules/core/components/users/user-create-dialog";
import { ResetPasswordDialog } from "@/modules/core/components/users/user-reset-password-dialog";
import { UserDetailSheet } from "@/modules/core/components/users/user-detail-sheet";

export function SystemUsersPage() {
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  /** Sort snake_case sesuai whitelist backend — default eksplisit username. */
  const [sort, setSort] = useState("username");
  const [addOpen, setAddOpen] = useState(false);
  const [detailUserId, setDetailUserId] = useState<number | null>(null);

  const debouncedSearch = useDebouncedValue(search, 300);
  /**
   * Paging SISI SERVER — fingerprint filter (`useServerPage`): ganti
   * search/role/sort mengubah `pageKey` sehingga halaman otomatis kembali
   * ke 1 TANPA setState di effect.
   */
  const pageKey = `${debouncedSearch}|${roleFilter}|${sort}`;
  const { requestedPage, setPage } = useServerPage(pageKey);

  const toggleSort = (field: string) =>
    setSort((cur) => (cur === field ? `-${field}` : field));

  const roles = useRolesPublik();

  const users = useUsersTabel({
    page: requestedPage,
    sort,
    search: debouncedSearch,
    role: roleFilter,
  });

  // Clamp ke halaman valid terakhir (data menyusut setelah filter) —
  // render-phase, tanpa setState di effect (pola live-tabel-server).
  const totalPages = users.data?.totalPages ?? 1;
  const page = Math.min(requestedPage, totalPages);
  const rows: UserRow[] = users.data?.rows ?? [];
  const total = users.data?.total ?? 0;

  const statusAksi = useUsersStatusAksi();
  const resetAksi = useUsersResetPasswordAksi();
  const unlockAksi = useUsersUnlockAksi();

  /**
   * Aksi baris Pengguna — SATU dropdown `⋮` di kolom Aksi paling kiri
   * (`w-10`), data-driven (`RowAction[]`): izin string-code di-guard
   * komponen bersama (usePermissionState — item disembunyikan bila role
   * tak punya), `when` menyaring per kondisi baris (mis. Buka kunci hanya
   * bila terkunci). Radix me-portal konten dropdown ke body — klik item
   * tidak bubble ke row.
   */
  const rowActions: RowAction<UserRow>[] = [
    {
      label: "Detail & Izin Efektif",
      icon: Eye,
      onSelect: (u) => setDetailUserId(u.id),
    },
    {
      label: "Buka kunci",
      icon: Unlock,
      permission: "edit",
      when: (u) => locked(u),
      onSelect: (u) => void unlockAksi.bukaKunci(u.id),
    },
    {
      label: "Reset password",
      icon: TimerReset,
      permission: "edit",
      onSelect: (u) =>
        void resetAksi.reset({ id: u.id, name: u.name, username: u.username }),
    },
    {
      label: "Nonaktifkan akun",
      icon: Ban,
      destructive: true,
      separatorBefore: true,
      permission: "delete",
      when: (u) => u.isActive,
      onSelect: (u) => void statusAksi.ubahStatus({ id: u.id, active: false }),
    },
    {
      label: "Aktifkan kembali",
      icon: UserCog,
      destructive: true,
      separatorBefore: true,
      permission: "delete",
      when: (u) => !u.isActive,
      onSelect: (u) => void statusAksi.ubahStatus({ id: u.id, active: true }),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Pengguna"
        description="Akun aplikasi + kolom keamanan core_users (R7): lockout otomatis, rotasi password & flag MFA."
        actions={
          <GuardedButton permission="create" onClick={() => setAddOpen(true)}>
            <UserPlus className="size-4" /> Tambah Pengguna
          </GuardedButton>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input
          placeholder="Cari nama, username, departemen…"
          className="w-64"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select value={roleFilter} onValueChange={setRoleFilter}>
          <SelectTrigger className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua role</SelectItem>
            {roles.data?.map((r) => (
              <SelectItem key={r.code} value={r.code}>
                {r.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-sm text-muted-foreground">
          {total} pengguna
        </span>
      </div>

      <Card>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">Aksi</TableHead>
                <SortableHead
                  field="username"
                  sort={sort}
                  onToggle={toggleSort}
                >
                  Pengguna
                </SortableHead>
                <TableHead>Role</TableHead>
                <TableHead className="hidden lg:table-cell">
                  Departemen
                </TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">
                  Login Terakhir
                </TableHead>
                <SortableHead
                  field="created_at"
                  sort={sort}
                  onToggle={toggleSort}
                  className="hidden xl:table-cell"
                >
                  Dibuat
                </SortableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.isLoading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={7}>
                      <Skeleton className="h-9 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={7}
                    className="text-center text-sm text-muted-foreground"
                  >
                    {debouncedSearch || roleFilter !== "all"
                      ? "Tidak ada pengguna yang cocok dengan pencarian/filter."
                      : "Belum ada pengguna — tambahkan pengguna pertama."}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell>
                      <RowActionsDropdown
                        row={u}
                        label={u.username}
                        actions={rowActions}
                      />
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        className="flex items-center gap-2.5 text-left"
                        onClick={() => setDetailUserId(u.id)}
                      >
                        <Avatar className="size-8">
                          <AvatarFallback className="text-xs">
                            {initials(u.name)}
                          </AvatarFallback>
                        </Avatar>
                        <span>
                          <span className="block text-sm font-medium leading-tight">
                            {u.name}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            @{u.username}
                          </span>
                        </span>
                      </button>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge variant="outline">{u.roleLabel}</Badge>
                        {u.extraRoles.map((r) => (
                          <Badge key={r} variant="secondary">
                            + {r}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
                      {u.department}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {userStatusBadges(u)}
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-xs text-muted-foreground md:table-cell">
                      {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "belum pernah"}
                    </TableCell>
                    <TableCell className="hidden text-xs text-muted-foreground xl:table-cell">
                      {formatDateTime(u.createdAt)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          <ServerPager
            page={page}
            pageCount={totalPages}
            total={total}
            pageSize={DEFAULT_PAGE_SIZE}
            setPage={setPage}
            // Ukuran halaman tetap (server `limit` 20) — select tidak aktif.
            setPageSize={() => undefined}
            className="mt-3 border-t pt-3"
          />
        </CardContent>
      </Card>

      <CreateUserDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        roles={roles.data ?? []}
        onCreated={() => {
          setAddOpen(false);
        }}
      />

      <UserDetailSheet
        userId={detailUserId}
        onOpenChange={(open) => !open && setDetailUserId(null)}
      />

      <ResetPasswordDialog
        key={resetAksi.hasil?.password}
        result={resetAksi.hasil}
        onClose={() => resetAksi.bersihkan()}
      />
    </div>
  );
}
