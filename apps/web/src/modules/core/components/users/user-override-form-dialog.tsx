"use client";

/* ------------------------------------------------------------------ */
/* Dialog form Tambah/Ubah override (upsert POST)                      */
/* ------------------------------------------------------------------ */

import { useState } from "react";
import { GuardedButton } from "@/lib/ui-guard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DateTimePicker } from "@/components/ui/datetime-picker";
import { useRolesKatalog } from "@/modules/core/hooks/roles-hooks";
import { useOverrideBuatAksi } from "@/modules/core/hooks/user-overrides-hooks";
import type { UserRow } from "@/modules/core/api/users-api";

export function OverrideFormDialog(props: {
  user: UserRow;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [permissionId, setPermissionId] = useState<string | null>(null);
  const [granted, setGranted] = useState(true);
  const [expiresLocal, setExpiresLocal] = useState("");

  // Katalog SET permission — key sama dgn editor izin role (cache shared).
  const catalog = useRolesKatalog();

  const buatAksi = useOverrideBuatAksi({ user: props.user });

  const submit = () => {
    void buatAksi
      .submit({ permissionId, granted, expiresLocal })
      .then((ok) => ok && props.onOpenChange(false));
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tambah Override</DialogTitle>
          <DialogDescription>
            Pengecualian untuk <b>{props.user.name}</b> (@
            {props.user.username}) — upsert: kombinasi user+permission yang
            sama mengubah keputusan/expiry. Deny eksplisit menang atas grant
            role.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label>Permission</Label>
            <Select
              value={permissionId ?? ""}
              onValueChange={(v) => setPermissionId(v)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Pilih SET permission…" />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                {(catalog.data ?? []).map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    <span className="flex items-center gap-2">
                      <span className="font-mono text-xs">{p.name}</span>
                      {p.moduleKey && (
                        <Badge
                          variant="outline"
                          className="font-mono text-[10px]"
                        >
                          {p.moduleKey}
                        </Badge>
                      )}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {buatAksi.fieldErrors.permissionId && (
              <p className="text-xs text-destructive">
                {buatAksi.fieldErrors.permissionId}
              </p>
            )}
            {buatAksi.fieldErrors.permissionName && (
              <p className="text-xs text-destructive">
                {buatAksi.fieldErrors.permissionName}
              </p>
            )}
          </div>

          <div className="grid gap-1.5">
            <Label>Keputusan</Label>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="flex items-start gap-2 rounded-md border p-2.5 text-sm hover:bg-muted/40">
                <input
                  type="radio"
                  name="override-granted"
                  checked={granted}
                  onChange={() => setGranted(true)}
                  className="mt-0.5 size-4 cursor-pointer accent-primary"
                />
                <span>
                  <Badge variant="success">Izinkan</Badge>
                  <span className="mt-1 block text-[11px] text-muted-foreground">
                    Grant eksplisit — tambah izin di luar role.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 rounded-md border p-2.5 text-sm hover:bg-muted/40">
                <input
                  type="radio"
                  name="override-granted"
                  checked={!granted}
                  onChange={() => setGranted(false)}
                  className="mt-0.5 size-4 cursor-pointer accent-destructive"
                />
                <span>
                  <Badge variant="destructive">Tolak</Badge>
                  <span className="mt-1 block text-[11px] text-muted-foreground">
                    Deny eksplisit — menang atas grant role mana pun.
                  </span>
                </span>
              </label>
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="override-expires">Berlaku sampai (opsional)</Label>
            <DateTimePicker id="override-expires" value={expiresLocal} onValueChange={(v) => setExpiresLocal(v)} />
            {buatAksi.fieldErrors.expiresAt && (
              <p className="text-xs text-destructive">
                {buatAksi.fieldErrors.expiresAt}
              </p>
            )}
            <p className="text-[11px] text-muted-foreground">
              Kosong = permanen. Setelah lewat waktu ini override berhenti
              berlaku otomatis (user jatuh ke izin role).
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => props.onOpenChange(false)}
          >
            Batal
          </Button>
          <GuardedButton
            permission={{ method: "POST", path: "/system/user-overrides" }}
            disabled={buatAksi.isPending}
            onClick={submit}
          >
            {buatAksi.isPending ? "Menyimpan…" : "Simpan Override"}
          </GuardedButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
