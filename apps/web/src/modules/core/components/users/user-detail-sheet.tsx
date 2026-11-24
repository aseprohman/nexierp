"use client";

/* ------------------------------------------------------------------ */
/* Sheet detail pengguna — 5 tab                                       */
/* ------------------------------------------------------------------ */

import {
  Laptop,
  EyeOff,
  UsersRound,
} from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePermission } from "@/components/shared/permission";
import { formatDateTime } from "@/lib/format";
import {
  useRolesPublik,
  useUsersDetail,
  useUsersSesiCabutAksi,
} from "@/modules/core/hooks/users-hooks";
import { RoleEditorCard } from "@/modules/core/components/users/user-role-editor-card";
import { UserIzinTab } from "@/modules/core/components/users/user-detail-izin-tab";
import { UserOverrideTab } from "@/modules/core/components/users/user-detail-override-tab";

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-medium">{value}</div>
    </div>
  );
}

export function UserDetailSheet(props: {
  userId: number | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { can } = usePermission();
  const detail = useUsersDetail(props.userId);

  // Opsi role untuk editor (SystemRole ber-id numerik — cache dibagi filter).
  const roles = useRolesPublik();

  /** Kode role yang user pegang sekarang (primary + tambahan). */
  const roleCodesUser = [
    ...new Set(
      [
        ...(detail.data?.user.primaryRoleCode
          ? [detail.data.user.primaryRoleCode]
          : []),
        ...(detail.data?.extraRoles.map((r) => r.roleCode) ?? []),
      ].filter(Boolean),
    ),
  ];

  const sesiAksi = useUsersSesiCabutAksi({ userId: props.userId });

  const d = detail.data;

  return (
    <Sheet open={Boolean(props.userId)} onOpenChange={props.onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <UsersRound className="size-4 text-primary" />
            {d ? d.user.name : "Memuat…"}
          </SheetTitle>
          <SheetDescription>
            {d && `@${d.user.username} · ${d.user.department}`}
          </SheetDescription>
        </SheetHeader>

        {detail.isLoading || !d ? (
          <div className="space-y-3 px-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : (
          <Tabs defaultValue="profile" className="mt-2 px-4 pb-6">
            <TabsList className="flex w-full flex-wrap">
              <TabsTrigger value="profile">Profil & Role</TabsTrigger>
              <TabsTrigger value="effective">Izin</TabsTrigger>
              <TabsTrigger value="overrides">Override</TabsTrigger>
              <TabsTrigger value="sessions">Sesi</TabsTrigger>
            </TabsList>

            <TabsContent value="profile" className="mt-4 space-y-3">
              <Card>
                <CardContent className="grid grid-cols-2 gap-3 text-sm">
                  <Info label="Email" value={d.user.email} />
                  <Info label="Role utama" value={d.user.roleLabel} />
                  <Info
                    label="Login terakhir"
                    value={
                      d.user.lastLoginAt
                        ? formatDateTime(d.user.lastLoginAt)
                        : "—"
                    }
                  />
                  <Info
                    label="Password diubah"
                    value={
                      d.user.passwordChangedAt
                        ? formatDateTime(d.user.passwordChangedAt)
                        : "—"
                    }
                  />
                  <Info
                    label="Kegagalan login"
                    value={String(d.user.failedLoginAttempts)}
                  />
                  <Info
                    label="Terkunci sampai"
                    value={
                      d.user.lockedUntil
                        ? formatDateTime(d.user.lockedUntil)
                        : "—"
                    }
                  />
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">
                    Role Tambahan (core_user_roles)
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {d.extraRoles.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                      Tidak ada role tambahan.
                    </p>
                  )}
                  {d.extraRoles.map((r) => (
                    <div
                      key={r.roleCode}
                      className="flex items-center justify-between text-sm"
                    >
                      <Badge variant="secondary">{r.roleCode}</Badge>
                      <span className="text-xs text-muted-foreground">
                        oleh {r.assignedBy} · {formatDateTime(r.assignedAt)}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
              <RoleEditorCard
                userId={props.userId!}
                username={d.user.username}
                roleCodes={roleCodesUser}
                roles={roles.data ?? []}
              />

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">MFA</CardTitle>
                </CardHeader>
                <CardContent className="flex items-center justify-between">
                  <span className="text-sm">TOTP</span>
                  {d.mfa?.enabled ? (
                    <Badge variant="success">
                      aktif sejak {formatDateTime(d.mfa.confirmedAt!)}
                    </Badge>
                  ) : (
                    <Badge variant="secondary">belum aktif</Badge>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="effective" className="mt-4 space-y-3">
              <UserIzinTab d={d} />
            </TabsContent>

            <TabsContent value="overrides" className="mt-4">
              <UserOverrideTab overrides={d.overrides} />
            </TabsContent>

            <TabsContent value="sessions" className="mt-4 space-y-2">
              {d.sessions.map((s) => {
                const active =
                  s.isValid &&
                  !s.revokedAt &&
                  new Date(s.expiresAt) > new Date();
                return (
                  <Card key={s.id}>
                    <CardContent className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm font-medium">
                          <Laptop className="size-4 text-muted-foreground" />{" "}
                          {s.device}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                          {s.ipAddress} · {s.userAgent}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          login {formatDateTime(s.loginAt)} · exp{" "}
                          {formatDateTime(s.expiresAt)}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1.5">
                        {active ? (
                          <Badge variant="success">aktif</Badge>
                        ) : s.revokedAt ? (
                          <Badge variant="destructive">dicabut</Badge>
                        ) : (
                          <Badge variant="secondary">kedaluwarsa</Badge>
                        )}
                        {active && can("delete") && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void sesiAksi.cabut(s.id)}
                          >
                            <EyeOff className="size-3.5" /> Cabut
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
              {d.sessions.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Belum ada riwayat sesi.
                </p>
              )}
            </TabsContent>
          </Tabs>
        )}
      </SheetContent>
    </Sheet>
  );
}
