"use client";

/**
 * Hooks fitur PENGGUNA (users) — tabel live-tabel-server, detail sheet,
 * & HOOK AKSI (wiring mutasi + toast + invalidasi pindah VERBATIM dari
 * `components/users/users-page.tsx`; dialog ditutup komponen dari HASIL
 * aksi / opsi `onSelesai` UI murni).
 *
 * Hook lintas fitur se-modul:
 *  - `useRolesPublik` — dipakai halaman Pengguna, tab IP Allowlist Security
 *    & pratinjau permission string Peran (cache `["system","roles-public"]`).
 *  - `useUsersSemua` — referensi kecil picker/dropdown (cache `["system","users"]`).
 */
import { useEffect, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination";
import {
  assignUserRoles,
  createUser,
  fetchRolesPublic,
  fetchUserDetail,
  fetchUsers,
  fetchUsersPage,
  resetUserPassword,
  revokeSession,
  setUserActive,
  unlockUser,
  type CreateUserFormInput,
} from "@/modules/core/api/users-api";

/* ------------------------------------------------------------------ */
/* Data hooks                                                          */
/* ------------------------------------------------------------------ */

/** Opsi role publik (tanpa memberCount) — dropdown filter & editor role. */
export function useRolesPublik() {
  return useQuery({
    queryKey: ["system", "roles-public"],
    queryFn: fetchRolesPublic,
  });
}

/** Seluruh pengguna — data referensi kecil untuk picker/dropdown (fetch-all). */
export function useUsersSemua() {
  return useQuery({
    queryKey: ["system", "users"],
    queryFn: fetchUsers,
  });
}

/**
 * SATU halaman tabel Pengguna — pola LIVE-TABEL-SERVER; key memuat SEMUA
 * input (page/sort/search/role). Error 400 (sort di luar whitelist /
 * search) → toast berkode; tabel tetap tampil via keepPreviousData.
 */
export function useUsersTabel(p: {
  page: number;
  sort: string;
  search: string;
  role: string;
}) {
  const users = useQuery({
    queryKey: ["system", "users", "page", p.page, p.sort, p.search, p.role],
    queryFn: () =>
      fetchUsersPage(
        {
          q: p.search.trim() || undefined,
          role: p.role !== "all" ? p.role : undefined,
          sort: p.sort,
        },
        p.page,
        DEFAULT_PAGE_SIZE,
      ),
    placeholderData: keepPreviousData,
  });

  // Sort di luar whitelist / search ditolak server (400 VAL-400) → toast
  // berkode; tabel tidak crash — keepPreviousData + guard `rows ?? []`.
  useEffect(() => {
    if (users.error)
      toast.error(
        `Daftar pengguna gagal dimuat: ${(users.error as Error).message}`,
      );
  }, [users.error]);

  return users;
}

/** Detail pengguna (sheet tab Profil/Izin/Override/Sesi) — aktif saat sheet terbuka. */
export function useUsersDetail(userId: number | null) {
  return useQuery({
    queryKey: ["system", "userDetail", userId],
    queryFn: () => fetchUserDetail(userId!),
    enabled: Boolean(userId),
  });
}

/* ------------------------------------------------------------------ */
/* Hook aksi fitur users — wiring mutasi + toast + invalidasi          */
/* (pindah VERBATIM dari komponen; dialog ditutup komponen dari HASIL) */
/* ------------------------------------------------------------------ */

/** Aksi aktif/nonaktif akun (dropdown baris) — nonaktif mencabut semua sesi. */
export function useUsersStatusAksi() {
  const qc = useQueryClient();
  const mut = useMutation({
    mutationFn: (v: { id: number; active: boolean }) =>
      setUserActive(v.id, v.active),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["system", "users"] });
      qc.invalidateQueries({ queryKey: ["system", "overview-stats"] });
    },
  });

  const ubahStatus = async (v: { id: number; active: boolean }): Promise<boolean> => {
    try {
      await mut.mutateAsync(v);
      toast.success(
        v.active
          ? "Pengguna diaktifkan"
          : "Pengguna dinonaktifkan — semua sesi dicabut",
      );
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    }
  };
  return { ubahStatus, isPending: mut.isPending };
}

/**
 * Aksi reset password — password sementara ditampilkan SEKALI; hasil
 * (nama/username/password) diekspos untuk dialog satu-kali-tampil.
 */
export function useUsersResetPasswordAksi() {
  const qc = useQueryClient();
  const [hasil, setHasil] = useState<{
    name: string;
    username: string;
    password: string;
  } | null>(null);
  const mut = useMutation({
    mutationFn: (u: { id: number; name: string; username: string }) =>
      resetUserPassword(u.id),
    onSuccess: (temporaryPassword, u) => {
      qc.invalidateQueries({ queryKey: ["system", "users"] });
      qc.invalidateQueries({ queryKey: ["system", "overview-stats"] });
      setHasil({
        name: u.name,
        username: u.username,
        password: temporaryPassword,
      });
    },
  });

  const reset = async (u: {
    id: number;
    name: string;
    username: string;
  }): Promise<boolean> => {
    try {
      await mut.mutateAsync(u);
      toast.success("Password direset — wajib ganti saat login berikutnya");
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    }
  };
  return {
    reset,
    /** Hasil reset terakhir — sumber dialog Password Berhasil Direset. */
    hasil,
    /** Tutup dialog hasil (password sudah disimpan) — state UI komponen. */
    bersihkan: () => setHasil(null),
    isPending: mut.isPending,
  };
}

/** Aksi buka kunci akun terkunci (lockout otomatis core_users). */
export function useUsersUnlockAksi() {
  const qc = useQueryClient();
  const mut = useMutation({
    mutationFn: (id: number) => unlockUser(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["system", "users"] });
      qc.invalidateQueries({ queryKey: ["system", "overview-stats"] });
    },
  });

  const bukaKunci = async (id: number): Promise<boolean> => {
    try {
      await mut.mutateAsync(id);
      toast.success("Pengguna dibuka kuncinya");
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    }
  };
  return { bukaKunci, isPending: mut.isPending };
}

/**
 * Form aksi CreateUserDialog — buat pengguna (multi-role minimal 1);
 * dialog ditutup induk via opsi `onSelesai` (UI murni: tutup + invalidasi
 * milik induk, urutan persis semula).
 */
export function useUsersBuatAksi(opts: { onSelesai?: () => void } = {}) {
  const qc = useQueryClient();
  const mut = useMutation({
    mutationFn: (input: CreateUserFormInput) => createUser(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["system", "users"] });
      qc.invalidateQueries({ queryKey: ["system", "overview-stats"] });
    },
  });

  const buat = async (input: CreateUserFormInput): Promise<boolean> => {
    try {
      const u = await mut.mutateAsync(input);
      toast.success(
        `Pengguna @${u.username} dibuat — wajib ganti password di login pertama`,
      );
      opts.onSelesai?.();
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    }
  };
  return { buat, isPending: mut.isPending };
}

/** Aksi cabut sesi user (sheet detail, tab Sesi). */
export function useUsersSesiCabutAksi(props: { userId: number | null }) {
  const qc = useQueryClient();
  const mut = useMutation({
    mutationFn: (id: number) => revokeSession(id),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: ["system", "userDetail", props.userId],
      });
      qc.invalidateQueries({ queryKey: ["system", "overview-stats"] });
    },
  });

  const cabut = async (id: number): Promise<boolean> => {
    try {
      await mut.mutateAsync(id);
      toast.success("Sesi dicabut");
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    }
  };
  return { cabut, isPending: mut.isPending };
}

/**
 * Form aksi RoleEditorCard — REPLACE junction core_users_roles (min 1 role;
 * detail & daftar pengguna di-invalidasi; sidebar user berubah setelah
 * mereka me-refresh halaman). Draft centangan tetap state UI komponen —
 * di-reset komponen dari HASIL simpan.
 */
export function useUsersRoleSimpanAksi(props: {
  userId: number;
  username: string;
  onSelesai?: () => void;
}) {
  const qc = useQueryClient();
  const mut = useMutation({
    mutationFn: (ids: number[]) => assignUserRoles(props.userId, ids),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["system", "userDetail", props.userId] });
      qc.invalidateQueries({ queryKey: ["system", "users"] });
      qc.invalidateQueries({ queryKey: ["system", "roles-public"] });
    },
  });

  const simpan = async (ids: number[]): Promise<boolean> => {
    try {
      const roles = await mut.mutateAsync(ids);
      toast.success(
        `${roles.length} role terpasang untuk @${props.username}.`,
        {
          description:
            "Sidebar & izin efektif user berlaku setelah mereka me-refresh halaman.",
        },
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
