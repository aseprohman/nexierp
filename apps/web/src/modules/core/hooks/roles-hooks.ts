"use client";

/**
 * Hooks fitur PERAN & KATALOG IZIN (roles+permission) — master role,
 * editor izin (REPLACE SET permission), pratinjau permission string &
 * HOOK AKSI (wiring mutasi + toast + invalidasi pindah VERBATIM dari
 * `components/roles/*`; dialog ditutup komponen dari HASIL aksi).
 *
 * Hook lintas fitur se-modul:
 *  - `useRolesKatalog` — katalog SET permission, cache dibagi editor izin
 *    role & dialog override user (key `["system","permissionCatalog"]`).
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { CreateRoleInput } from "@nexierp/schemas";
import {
  createRole,
  fetchPermissionCatalog,
  fetchRoleGrantedPermissionIds,
  fetchRolePermissionSet,
  fetchRoles,
  replaceRolePermissions,
} from "@/modules/core/api/roles-api";

/* ------------------------------------------------------------------ */
/* Data hooks                                                          */
/* ------------------------------------------------------------------ */

/** Master role + memberCount — halaman Peran (master kiri). */
export function useRolesTabel() {
  return useQuery({
    queryKey: ["system", "roles"],
    queryFn: fetchRoles,
  });
}

/** Katalog SET permission (datar, urut nama SET) — editor izin & override. */
export function useRolesKatalog() {
  return useQuery({
    queryKey: ["system", "permissionCatalog"],
    queryFn: fetchPermissionCatalog,
  });
}

/** Id SET permission yang SAAT INI di-grant ke satu role (junction baca). */
export function useRolesGrantedIds(roleCode: string) {
  return useQuery({
    queryKey: ["system", "roleGrantedPermissionIds", roleCode],
    queryFn: () => fetchRoleGrantedPermissionIds(roleCode),
  });
}

/** Pratinjau permission string satu role (dikompilasi on-the-fly backend). */
export function useRolesPermissionSet(roleCode: string) {
  return useQuery({
    queryKey: ["system", "rolePermissionSet", roleCode],
    queryFn: () => fetchRolePermissionSet(roleCode),
  });
}

/* ------------------------------------------------------------------ */
/* Hook aksi fitur roles — wiring mutasi + toast + invalidasi          */
/* (pindah VERBATIM dari komponen; dialog ditutup komponen dari HASIL) */
/* ------------------------------------------------------------------ */

/** Form aksi RoleDialog — buat role baru; dialog tutup dari HASIL submit. */
export function useRolesBuatAksi() {
  const qc = useQueryClient();
  const mut = useMutation({
    mutationFn: (input: CreateRoleInput) => createRole(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["system", "roles"] });
      qc.invalidateQueries({ queryKey: ["system", "roles-public"] });
    },
  });

  const buat = async (args: {
    code: string;
    label: string;
    description: string;
  }): Promise<boolean> => {
    try {
      // `role` = kolom label tampilan DDL (v2) — field dialog `label`.
      const role = await mut.mutateAsync({
        code: args.code,
        role: args.label,
        description: args.description,
      });
      toast.success(
        `Role "${role.label}" dibuat — beri izin lewat katalog di sebelah kanan.`,
      );
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    }
  };
  return { buat, isPending: mut.isPending };
}

/**
 * Form aksi editor izin role — REPLACE penuh grant SET
 * (PUT /system/roles/:id/permissions); draft & dialog konfirmasi tetap
 * state UI komponen — di-reset komponen dari HASIL simpan.
 */
export function useRolesIzinSimpanAksi(props: {
  roleCode: string;
  roleLabel?: string;
  onSelesai?: () => void;
}) {
  const qc = useQueryClient();
  const mut = useMutation({
    mutationFn: (permissionIds: number[]) =>
      replaceRolePermissions(props.roleCode, permissionIds),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: ["system", "roleGrantedPermissionIds", props.roleCode],
      });
      qc.invalidateQueries({ queryKey: ["system", "rolePermissionSet"] });
    },
  });

  const simpan = async (effective: Set<number>): Promise<boolean> => {
    try {
      await mut.mutateAsync([...effective].sort((a, b) => a - b));
      toast.success(
        `Izin role ${props.roleLabel ?? props.roleCode} disimpan — permission string role ter-compile ulang.`,
      );
      props.onSelesai?.();
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    }
  };
  return { simpan, isPending: mut.isPending };
}
