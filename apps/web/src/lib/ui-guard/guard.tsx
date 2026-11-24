"use client";

/**
 * Komponen guard reusable — visibilitas & keterbujaan komponen UI berdasarkan
 * permission state RBAC user login. Dua bentuk permission:
 *
 *   1. code langsung : permission="hr.masters.masters.createemployee"
 *   2. endpoint API  : permission={{ method: "POST", path: "/hr/employees" }}
 *                      (dimapping ke code via core_routes — useApiPermission)
 *
 * Mode (prop `mode`):
 *   "hide"    → komponen tidak dirender (default; aman untuk aksi tersembunyi)
 *   "disable" → dirender tapi nonaktif + tooltip alasan
 *   "message" → dirender `fallback` (mis. kartu "tidak punya akses")
 *
 * Prinsip: guard UI adalah UX, BUKAN keamanan — backend tetap deny-by-default.
 * Event `rbac.changed` (Socket.IO) otomatis menyegarkan permission sehingga
 * gate re-render tanpa reload.
 */
import { Eye, Lock } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

import { useApiPermission, type ApiPermissionResult } from "./api-permission";
import { usePermissionState } from "./use-permission";

/** Bentuk permission: code v2 langsung, ATAU endpoint yang diakses komponen. */
export type UiPermission =
  | string
  | { method: string; path: string }
  | { any: string[] }
  | { all: string[] };

const DEFAULT_DENY_MESSAGE = "Aksi dibatasi — role Anda tidak memiliki izin.";

export interface PermissionGateProps {
  permission: UiPermission;
  /** hide (default) | disable | message */
  mode?: "hide" | "disable" | "message";
  /** Node pengganti untuk mode "message". */
  fallback?: React.ReactNode;
  /** Teks tooltip saat mode "disable". */
  denyMessage?: string;
  /** Bungkus tanpa elemen tambahan (default true). */
  asChild?: boolean;
  children: React.ReactNode;
  className?: string;
}

/**
 * Gate generik — pakai ini untuk Card, section, kolom tabel, link, tombol
 * kustom. Contoh:
 *
 *   <PermissionGate permission={{ method: "POST", path: "/hr/employees" }} mode="message"
 *     fallback={<p>Hanya admin dapat menambah karyawan.</p>}>
 *     <TambahKaryawanForm />
 *   </PermissionGate>
 */
export function PermissionGate({
  permission,
  mode = "hide",
  fallback,
  denyMessage,
  children,
  className,
}: PermissionGateProps) {
  const { can, canAny, canAll, ready } = usePermissionState();
  const api = useApiPermission(
    typeof permission === "object" && "method" in permission
      ? permission.method
      : "GET",
    typeof permission === "object" && "method" in permission
      ? permission.path
      : "/__ui-guard-probe",
  );

  let allowed = true;
  let known = ready;

  if (typeof permission === "string") {
    allowed = ready ? can(permission) : true;
  } else if ("any" in permission) {
    allowed = ready ? canAny(permission.any) : true;
  } else if ("all" in permission) {
    allowed = ready ? canAll(permission.all) : true;
  } else {
    allowed = api.allowed;
    known = api.known;
  }

  if (allowed) return <div className={className}>{children}</div>;

  if (mode === "hide") return null;
  if (mode === "message") {
    return (
      <div
        className={cn(
          "flex items-center gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground",
          className,
        )}
      >
        <Lock className="size-4 shrink-0" />
        {fallback ?? DEFAULT_DENY_MESSAGE}
      </div>
    );
  }
  // mode "disable" — bungkus span non-interaktif + tooltip
  return (
    <div className={cn("inline-block", className)}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0} className="pointer-events-none opacity-60">
            {children}
          </span>
        </TooltipTrigger>
        <TooltipContent className="flex items-center gap-1.5">
          <Eye className="size-3" />
          {denyMessage ?? DEFAULT_DENY_MESSAGE}
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

/** true bila user punya izin — bentuk hook komposit untuk render manual. */
export function useGuardCheck(permission: UiPermission): {
  allowed: boolean;
  ready: boolean;
} {
  const { can, canAny, canAll, ready } = usePermissionState();
  const api = useApiPermission(
    typeof permission === "object" && "method" in permission
      ? permission.method
      : "GET",
    typeof permission === "object" && "method" in permission
      ? permission.path
      : "/__ui-guard-probe",
  );
  if (typeof permission === "string") {
    return { allowed: ready ? can(permission) : true, ready };
  }
  if ("any" in permission)
    return { allowed: ready ? canAny(permission.any) : true, ready };
  if ("all" in permission)
    return { allowed: ready ? canAll(permission.all) : true, ready };
  return { allowed: api.allowed, ready: api.known };
}

export interface GuardedButtonProps extends Omit<
  React.ComponentProps<typeof Button>,
  "children"
> {
  permission: UiPermission;
  children: React.ReactNode;
  denyMessage?: string;
}

/** Tombol nonaktif + tooltip bila izin tidak ada (paritas GuardedButton lama). */
export function GuardedButton({
  permission,
  children,
  denyMessage,
  className,
  ...props
}: GuardedButtonProps) {
  const { allowed } = useGuardCheck(permission);

  if (!allowed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0}>
            <Button
              disabled
              className={cn("cursor-not-allowed", className)}
              {...props}
            >
              <Lock className="size-3.5" />
              {children}
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent className="flex items-center gap-1.5">
          <Eye className="size-3" />
          {denyMessage ?? DEFAULT_DENY_MESSAGE}
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <Button className={className} {...props}>
      {children}
    </Button>
  );
}

/** Sembunyikan komponen bila tanpa izin — sugar PermissionGate mode "hide". */
export function HideIfDenied({
  permission,
  children,
}: {
  permission: UiPermission;
  children: React.ReactNode;
}) {
  return (
    <PermissionGate permission={permission} mode="hide">
      {children}
    </PermissionGate>
  );
}
