"use client";

/**
 * Core hook izin — sumber tunggal state permission user dari auth-store
 * (zustand; permission string v2 dari `/auth/me`, otomatis ter-refresh saat
 * RBAC berubah via event `rbac.changed` Socket.IO).
 *
 * Semua komponen guard library (`PermissionGate`, `GuardedButton`,
 * `useApiPermission`) menumpang di sini — jangan membaca auth-store langsung
 * dari komponen UI.
 */
import { useCallback } from "react";

import { can as storeCan, useAuthStore } from "@/stores/auth-store";

export function usePermissionState() {
  const ready = useAuthStore((s) => s.ready);
  const role = useAuthStore((s) => s.user?.role ?? null);
  const permissions = useAuthStore((s) => s.permissions);

  const can = useCallback(
    (code: string) => storeCan(permissions, code),
    [permissions],
  );
  const canAny = useCallback(
    (codes: string[]) => codes.some((c) => storeCan(permissions, c)),
    [permissions],
  );
  const canAll = useCallback(
    (codes: string[]) => codes.every((c) => storeCan(permissions, c)),
    [permissions],
  );

  return { ready, role, permissions, can, canAny, canAll };
}

/** Bentuk kompatibilitas lama (components/shared/permission): can + role +
 *  permissions + isReadOnly. Refactor baru pakai usePermissionState. */
export function usePermission() {
  const state = usePermissionState();
  const isReadOnly = state.role === "staff";
  return { ...state, isReadOnly };
}

/** Cek satu permission code (string v2 atau hint legacy 3-segmen). */
export function useCan(code: string): boolean {
  return usePermissionState().can(code);
}

/** Punya SALAH SATU code. */
export function useCanAny(codes: string[]): boolean {
  return usePermissionState().canAny(codes);
}

/** Punya SEMUA code. */
export function useCanAll(codes: string[]): boolean {
  return usePermissionState().canAll(codes);
}
