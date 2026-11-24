"use client";

/**
 * GuardedDelete — tombol hapus dengan guard PERMISSION-CODE backend (pola
 * R-10, bukan role-hardcode): tanpa izin → nonaktif + tooltip alasan; dengan
 * izin → dialog konfirmasi dulu sebelum `onDelete` dijalankan. Pasangan
 * `GuardedButton` untuk aksi destruktif — diangkat dari halaman master
 * inventory agar dipakai ulang lintas tab & modul tanpa duplikasi.
 */
import { useState } from "react";

import { Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import { useGuardCheck, type UiPermission } from "./guard";

const DEFAULT_DENY_MESSAGE =
  "Aksi dibatasi — role Anda tidak memiliki izin hapus.";

export function GuardedDelete({
  label,
  permission,
  onDelete,
  denyMessage = DEFAULT_DENY_MESSAGE,
}: {
  /** Label aksesibilitas tombol, mis. "Hapus PCS". */
  label: string;
  /** Permission code/endpoint backend yang mengizinkan aksi hapus ini. */
  permission: UiPermission;
  /** Aksi hapus — dipanggil setelah user konfirmasi. */
  onDelete: () => void;
  /** Teks tooltip saat izin tidak ada. */
  denyMessage?: string;
}) {
  const { allowed } = useGuardCheck(permission);
  const [confirmOpen, setConfirmOpen] = useState(false);

  if (!allowed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0} className="inline-flex">
            <Button
              variant="ghost"
              size="icon-sm"
              disabled
              className="cursor-not-allowed"
              aria-label={label}
            >
              <Trash2 className="size-4" />
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>{denyMessage}</TooltipContent>
      </Tooltip>
    );
  }
  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-destructive hover:text-destructive"
        onClick={() => setConfirmOpen(true)}
        aria-label={label}
      >
        <Trash2 className="size-4" />
      </Button>
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Hapus data?</DialogTitle>
            <DialogDescription>
              Data yang masih dipakai transaksi akan ditolak sistem dengan
              penjelasan.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Batal
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                onDelete();
                setConfirmOpen(false);
              }}
            >
              Ya, hapus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
