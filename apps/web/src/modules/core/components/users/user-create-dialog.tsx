"use client";

/* ------------------------------------------------------------------ */
/* Dialog tambah pengguna                                              */
/* ------------------------------------------------------------------ */

import { useState } from "react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useUsersBuatAksi } from "@/modules/core/hooks/users-hooks";
import type { CreateUserFormInput } from "@/modules/core/api/users-api";
import type { SystemRole } from "@/modules/core/api/roles-api";

export function CreateUserDialog(props: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  roles: SystemRole[];
  onCreated: () => void;
}) {
  const [form, setForm] = useState<CreateUserFormInput>({
    username: "",
    name: "",
    email: "",
    department: "",
    roleIds: [],
  });

  const aksi = useUsersBuatAksi({ onSelesai: props.onCreated });

  const selectedRoles = props.roles.filter((r) => form.roleIds.includes(r.id));
  const valid = form.username && form.name && form.roleIds.length > 0;

  const toggleRole = (id: number, on: boolean) =>
    setForm((f) => ({
      ...f,
      roleIds: on ? [...f.roleIds, id] : f.roleIds.filter((x) => x !== id),
    }));

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tambah Pengguna</DialogTitle>
          <DialogDescription>
            Password awal di-generate sistem dan wajib diganti saat login
            pertama (must_change_password).
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="nu-username">Username</Label>
            <Input
              id="nu-username"
              placeholder="mis. dewi.anggraini"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="nu-name">Nama lengkap</Label>
            <Input
              id="nu-name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="nu-email">Email</Label>
            <Input
              id="nu-email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="nu-dept">Departemen</Label>
            <Input
              id="nu-dept"
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label>Role</Label>
            {/* MULTI-ROLE — panel centang per role (wire `roleIds: number[]`,
                minimal 1); mengganti Select single "role utama". */}
            <div className="max-h-48 overflow-y-auto rounded-md border p-2">
              {props.roles.map((r) => (
                <label
                  key={r.id}
                  className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-muted/60"
                >
                  <input
                    type="checkbox"
                    checked={form.roleIds.includes(r.id)}
                    onChange={(e) => toggleRole(r.id, e.target.checked)}
                    aria-label={r.label}
                    className="size-3.5 cursor-pointer accent-primary"
                  />
                  <span className="text-sm">{r.label}</span>
                  <Badge
                    variant="outline"
                    className="ml-auto font-mono text-[10px]"
                  >
                    {r.code}
                  </Badge>
                </label>
              ))}
            </div>
            {form.roleIds.length === 0 ? (
              <p className="text-xs text-destructive">Minimal satu role.</p>
            ) : (
              <div className="flex flex-wrap items-center gap-1">
                {selectedRoles.map((r) => (
                  <Badge key={r.id} variant="secondary">
                    {r.label}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => props.onOpenChange(false)}>
            Batal
          </Button>
          <Button
            disabled={!valid || aksi.isPending}
            onClick={() => void aksi.buat(form)}
          >
            Simpan Pengguna
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
