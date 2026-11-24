"use client";

/**
 * Halaman Peran & Override Permission — DUA TAB (pola security-page):
 *  - "peran"    : master-detail role + editor izin (PeranTab — isi halaman
 *    Peran lama dipindah UTUH, perilaku & kode permission tidak berubah).
 *  - "override" : pengecualian permission per-user (UserOverridesTab,
 *    `components/users/user-overrides-tab.tsx` — kontrak v2.1 PER SET).
 *
 * Tab awal dari `?tab=`; `useSearchParams` wajib dibungkus Suspense
 * (boundary Next.js App Router). Wiring mutasi role hidup di
 * `hooks/roles-hooks.ts`.
 */
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { KeyRound, Plus } from "@/components/icons";
import { PageHeader } from "@/components/shared/page-header";
import { GuardedButton } from "@/components/shared/permission";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useRolesBuatAksi, useRolesTabel } from "@/modules/core/hooks/roles-hooks";
import { RolePermissionEditor } from "@/modules/core/components/roles/role-permission-editor";
import { UserOverridesTab } from "@/modules/core/components/users/user-overrides-tab";

/** Tab halaman — value `?tab=` + label trigger. */
const TABS = [
  { value: "peran", label: "Peran & Izin" },
  { value: "override", label: "Override Permission User" },
] as const;

type RolesTab = (typeof TABS)[number]["value"];

export function SystemRolesPage() {
  return (
    <Suspense fallback={null}>
      <RolesContent />
    </Suspense>
  );
}

function RolesContent() {
  const params = useSearchParams();
  const initial = (params.get("tab") ?? "peran") as RolesTab;
  const [tab, setTab] = useState<RolesTab>(
    TABS.some((t) => t.value === initial) ? initial : "peran",
  );

  return (
    <div>
      <PageHeader
        title="Peran & Override Permission"
        description="Role menyandang SET permission (REPLACE via katalog). Pengecualian individual grant/deny per user dikelola di tab Override — deny eksplisit menang atas grant role."
      />
      <Tabs value={tab} onValueChange={(v) => setTab(v as RolesTab)}>
        <TabsList className="flex w-full flex-wrap">
          {TABS.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="peran" className="mt-4">
          <PeranTab />
        </TabsContent>
        <TabsContent value="override" className="mt-4">
          <UserOverridesTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/**
 * TAB PERAN — isi `SystemRolesPage` lama utuh: daftar role (master) di kiri,
 * editor izin (katalog SET permission, REPLACE) di kanan + dialog Tambah
 * Peran. Perilaku & kode permission TIDAK berubah.
 */
function PeranTab() {
  const [selected, setSelected] = useState<string>("admin");
  const [addOpen, setAddOpen] = useState(false);

  const roles = useRolesTabel();
  const aksi = useRolesBuatAksi();

  const selectedRole = roles.data?.find((r) => r.code === selected);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Pilih role di kiri, centang SET permission dari katalog, simpan
          (REPLACE).
        </p>
        <GuardedButton permission="create" onClick={() => setAddOpen(true)}>
          <Plus className="size-4" /> Tambah Peran
        </GuardedButton>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-2">
          {roles.isLoading
            ? Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-24 w-full" />
              ))
            : roles.data?.map((role) => (
                <button
                  key={role.code}
                  type="button"
                  onClick={() => setSelected(role.code)}
                  className={cn(
                    "w-full rounded-lg border p-3 text-left transition-colors hover:bg-muted/60",
                    role.code === selected && "border-primary bg-muted/60",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{role.label}</span>
                    {role.isSystem ? (
                      <Badge variant="secondary">bawaan</Badge>
                    ) : (
                      <Badge variant="outline">kustom</Badge>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <code className="rounded bg-muted px-1 py-0.5">
                      {role.code}
                    </code>
                    <span>{role.memberCount} pemegang</span>
                  </div>
                  {role.description && (
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      {role.description}
                    </p>
                  )}
                </button>
              ))}
        </div>

        <div className="lg:col-span-2">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <KeyRound className="size-4 text-primary" />
            Editor izin untuk{" "}
            <b className="text-foreground">{selectedRole?.label ?? "…"}</b>
          </div>
          {/* key=roleCode → draft editor ikut ter-reset saat ganti role */}
          <RolePermissionEditor
            key={selected}
            roleCode={selected}
            roleLabel={selectedRole?.label}
            className="mt-2"
          />
        </div>
      </div>

      <RoleDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        submitting={aksi.isPending}
        onSubmit={(v) =>
          void aksi.buat(v).then((ok) => ok && setAddOpen(false))
        }
      />
    </div>
  );
}

function RoleDialog(props: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  submitting: boolean;
  onSubmit: (v: { code: string; label: string; description: string }) => void;
}) {
  const [code, setCode] = useState("");
  const [label, setLabel] = useState("");
  const [description, setDescription] = useState("");

  const submit = () => {
    props.onSubmit({ code, label, description });
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tambah Peran</DialogTitle>
          <DialogDescription>
            Role baru awalnya tanpa permission — berikan lewat katalog izin
            setelah dibuat.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="role-code">Kode (unik)</Label>
            <Input
              id="role-code"
              placeholder="mis. outlet_manager"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="role-label">Label</Label>
            <Input
              id="role-label"
              placeholder="mis. Manajer Outlet"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="role-desc">Deskripsi</Label>
            <Input
              id="role-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => props.onOpenChange(false)}>
            Batal
          </Button>
          <Button
            onClick={submit}
            disabled={props.submitting || !code || !label}
          >
            Simpan Peran
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
