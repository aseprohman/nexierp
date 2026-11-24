"use client";

/* ------------------------------------------------------------------ */
/* Editor role user — checkbox REPLACE junction core_users_roles       */
/* (PUT /system/users/:id/roles — min 1 role; setelah simpan, detail   */
/* dan daftar pengguna di-invalidasi; sidebar user berubah setelah     */
/* mereka me-refresh halaman).                                         */
/* ------------------------------------------------------------------ */

import { useMemo, useState } from "react";
import { Save } from "@/components/icons";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { GuardedButton } from "@/components/shared/permission";
import { useUsersRoleSimpanAksi } from "@/modules/core/hooks/users-hooks";
import type { SystemRole } from "@/modules/core/api/roles-api";

export function RoleEditorCard(props: {
  userId: number;
  username: string;
  /** Kode role yang user pegang sekarang (primary + tambahan). */
  roleCodes: string[];
  roles: SystemRole[];
}) {
  const currentIds = useMemo(
    () =>
      props.roles
        .filter((r) => props.roleCodes.includes(r.code))
        .map((r) => r.id),
    [props.roles, props.roleCodes],
  );
  const [draft, setDraft] = useState<Set<number> | null>(null);
  const checked = draft ?? new Set(currentIds);
  const dirty =
    draft != null &&
    (checked.size !== currentIds.length ||
      [...checked].some((id) => !currentIds.includes(id)));

  const aksi = useUsersRoleSimpanAksi({
    userId: props.userId,
    username: props.username,
  });

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">Kelola Role (multi-role)</CardTitle>
        <CardDescription>
          REPLACE junction core_users_roles — minimal satu role (PUT
          /system/users/:id/roles).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="max-h-48 space-y-0.5 overflow-y-auto rounded-md border p-2">
          {props.roles.map((r) => (
            <label
              key={r.id}
              className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-muted/60"
            >
              <input
                type="checkbox"
                checked={checked.has(r.id)}
                onChange={(e) =>
                  setDraft((prev) => {
                    const base = new Set(prev ?? currentIds);
                    if (e.target.checked) base.add(r.id);
                    else base.delete(r.id);
                    return base;
                  })
                }
                className="size-3.5 cursor-pointer accent-primary"
                aria-label={`Role ${r.label}`}
              />
              <span className="text-sm">{r.label}</span>
              <code className="ml-auto text-[10px] text-muted-foreground">
                {r.code}
              </code>
            </label>
          ))}
        </div>
        {checked.size === 0 && (
          <p className="text-xs text-destructive">
            Minimal satu role — user tanpa role tidak bisa mengakses sistem.
          </p>
        )}
        <GuardedButton
          permission="edit"
          className="w-full"
          disabled={!dirty || aksi.isPending || checked.size === 0}
          onClick={() =>
            void aksi.simpan([...checked]).then((ok) => ok && setDraft(null))
          }
        >
          <Save className="size-4" /> Simpan Role ({checked.size})
        </GuardedButton>
      </CardContent>
    </Card>
  );
}
