"use client";

/**
 * Tab OVERRIDE sheet detail pengguna — tabel pengecualian izin per user
 * (read-only ringkas; kelola penuh di tab Override halaman Peran).
 */
import { KeyRound } from "@/components/icons";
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
import type { UserOverrideView } from "@nexierp/schemas";

export function UserOverrideTab({
  overrides,
}: {
  overrides: UserOverrideView[];
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm">
          <KeyRound className="size-4 text-primary" /> Override Izin
          per User
        </CardTitle>
        <CardDescription>
          Pengecualian PER SET permission — deny eksplisit menang
          atas grant role. Kelola lewat tab Override di halaman
          Peran.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {overrides.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Tidak ada pengecualian — user murni mengikuti izin
            role-nya.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Permission</TableHead>
                <TableHead>Modul</TableHead>
                <TableHead>Keputusan</TableHead>
                <TableHead className="hidden md:table-cell">
                  Berlaku s/d
                </TableHead>
                <TableHead className="hidden md:table-cell">
                  Diberikan oleh
                </TableHead>
                <TableHead className="hidden lg:table-cell">
                  Diberikan saat
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {overrides.map((o) => (
                <TableRow key={o.id}>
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
                  <TableCell className="hidden text-xs text-muted-foreground md:table-cell">
                    {o.grantedByName ?? "—"}
                  </TableCell>
                  <TableCell className="hidden text-xs text-muted-foreground lg:table-cell">
                    {formatDateTime(o.grantedAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
