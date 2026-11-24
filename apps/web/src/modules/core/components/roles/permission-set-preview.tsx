"use client";

import { useMemo, useState } from "react";
import { Braces } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/format";
import { useRolesPublik } from "@/modules/core/hooks/users-hooks";
import { useRolesPermissionSet } from "@/modules/core/hooks/roles-hooks";

/**
 * Pratinjau permission string per role — format v2 apa adanya: satu string
 * `{modul}.{fitur}.{controller}.{action}` per endpoint backend, ditampilkan
 * monospace dikelompokkan per modul (segmen pertama kode).
 */
export function PermissionSetPreview() {
  const [roleCode, setRoleCode] = useState("admin");

  const roles = useRolesPublik();
  const set = useRolesPermissionSet(roleCode);

  const permissions = set.data?.permissions ?? [];

  /** Kelompokkan kode utuh per modul (segmen 1), modul & isi terurut. */
  const groups = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const p of permissions) {
      const mod = p.split(".")[0];
      const list = map.get(mod) ?? [];
      list.push(p);
      map.set(mod, list);
    }
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([mod, codes]) => ({
        mod,
        codes: codes.sort((a, b) => a.localeCompare(b)),
      }));
  }, [permissions]);

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Braces className="size-4 text-primary" /> Permission String per Role
        </CardTitle>
        <CardDescription>
          Format penyimpanan izin role di backend v2 — satu permission string{" "}
          <code>{"{modul}.{fitur}.{controller}.{action}"}</code> per endpoint.
          Modul nonaktif otomatis keluar dari daftar.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <Select value={roleCode} onValueChange={setRoleCode}>
            <SelectTrigger className="w-64">
              <SelectValue placeholder="Pilih role" />
            </SelectTrigger>
            <SelectContent>
              {roles.data?.map((r) => (
                <SelectItem key={r.code} value={r.code}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {set.data && (
            <span className="text-xs text-muted-foreground">
              {permissions.length} permission · diambil{" "}
              {formatDateTime(set.data.compiledAt)}
            </span>
          )}
        </div>

        {set.isLoading ? (
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: 12 }).map((_, i) => (
              <Skeleton key={i} className="h-6 w-40" />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Belum ada permission untuk role ini — beri lewat halaman Peran atau
            Izin &amp; Otorisasi.
          </p>
        ) : (
          <div className="max-h-72 space-y-3 overflow-y-auto">
            {groups.map((g) => (
              <div key={g.mod} className="rounded-lg border">
                <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-3 py-1.5">
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {g.mod}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {g.codes.length} permission
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 px-3 py-2">
                  {g.codes.map((p) => (
                    <code
                      key={p}
                      title={p}
                      className="cursor-default rounded bg-muted/60 px-1.5 py-0.5 font-mono text-[11px] leading-5"
                    >
                      {p}
                    </code>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
