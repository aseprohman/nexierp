"use client";

/**
 * Tab IZIN sheet detail pengguna — ringkasan izin role, grid efektif
 * per modul dan override ringkas (part dekomposisi users-page; data
 * detail penuh diterima via props dari UserDetailSheet).
 */
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { chunkRows } from "@/modules/core/types/users-types";
import type { UserDetailUi } from "@/modules/core/api/users-api";
import {
  EFFECTIVE_SOURCE_LABEL,
  PERMISSION_ORDER,
} from "@nexierp/schemas";

export function UserIzinTab({ d }: { d: UserDetailUi }) {
  // Sumber izin efektif v2.1 hanya dua: grant role global atau deny default —
  // pengecualian per-user kini override SET terpisah (tab Override halaman
  // Peran), tidak lagi mewarnai grid ini.
  const sourceCell = (source: string, granted: boolean) => {
    const cls = granted
      ? "bg-emerald-100 text-emerald-700"
      : "bg-slate-100 text-slate-500";
    return (
      <span
        key={source}
        title={`${EFFECTIVE_SOURCE_LABEL[source as keyof typeof EFFECTIVE_SOURCE_LABEL]}${granted ? " (granted)" : " (deny)"}`}
        className={cn("inline-block size-3.5 rounded-sm", cls)}
      />
    );
  };

  return (
    <>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">
            Izin dari Role (SET permission)
          </CardTitle>
          <CardDescription>
            RBAC v2 — SET dipegang user via junction role-nya
            (core_role_permissions); SET mengikat rute. Override
            per-user diringkas di bawah; kelola penuh di tab Override.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-1.5">
          {d.rolePermissions.filter(Boolean).map((nama) => (
            <Badge
              key={nama}
              variant="secondary"
              className="font-mono text-[10px]"
            >
              {nama}
            </Badge>
          ))}
          {d.rolePermissions.length === 0 && (
            <p className="text-xs text-muted-foreground">
              Tidak ada SET — user belum memegang role ber-izin.
            </p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">
            Izin Efektif per Modul
          </CardTitle>
          <CardDescription>
            Presedensi view core_v_effective_permissions — hijau:
            global role, abu: deny (default).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Modul</TableHead>
                {PERMISSION_ORDER.map((p) => (
                  <TableHead
                    key={p}
                    className="text-center text-[10px] uppercase"
                  >
                    {p}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {chunkRows(d.effectivePermissions).map((row) => (
                <TableRow key={row[0].moduleKey}>
                  <TableCell className="text-sm font-medium">
                    {row[0].moduleKey}
                  </TableCell>
                  {row.map((cell) => (
                    <TableCell
                      key={cell.permissionCode}
                      className="text-center"
                    >
                      {sourceCell(cell.source, cell.granted)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Override User</CardTitle>
          <CardDescription>
            Pengecualian per SET (ddl/52) — deny eksplisit menang
            atas grant role; kelola penuh di tab Override.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-1.5">
          {d.overrides.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Tidak ada override — user murni mengikuti izin
              role-nya.
            </p>
          )}
          {d.overrides.map((o) => (
            <div
              key={o.id}
              className="flex items-center justify-between gap-2 text-sm"
            >
              <code className="text-xs">{o.permissionName}</code>
              {o.granted ? (
                <Badge variant="success">grant</Badge>
              ) : (
                <Badge variant="destructive">deny</Badge>
              )}
              <span className="ml-auto text-[10px] text-muted-foreground">
                {o.expiresAt
                  ? `s/d ${formatDateTime(o.expiresAt)}`
                  : "permanen"}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>
    </>
  );
}
