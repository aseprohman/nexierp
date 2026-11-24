"use client";

/* ------------------------------------------------------------------ */
/* Dialog password hasil reset — hanya tampil sekali                   */
/* ------------------------------------------------------------------ */

import { useState } from "react";
import { toast } from "sonner";
import { Check, Copy, KeyRound, TriangleAlert } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function ResetPasswordDialog(props: {
  result: { name: string; username: string; password: string } | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    if (!props.result) return;
    try {
      await navigator.clipboard.writeText(props.result.password);
      setCopied(true);
      toast.success("Password disalin ke clipboard");
    } catch {
      toast.error("Gagal menyalin — salin manual dari kotak password");
    }
  };

  return (
    <Dialog
      open={Boolean(props.result)}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="size-4 text-primary" /> Password Berhasil
            Direset
          </DialogTitle>
          <DialogDescription>
            Password sementara untuk {props.result?.name} (@
            {props.result?.username}).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            <span>
              Password ini hanya ditampilkan <b>sekali</b>. Salin dan kirimkan
              ke pengguna sebelum menutup dialog — setelah ditutup tidak dapat
              dilihat lagi. Pengguna wajib menggantinya saat login berikutnya.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md border bg-muted px-3 py-2.5 font-mono text-base font-semibold tracking-wider">
              {props.result?.password}
            </code>
            <Button
              variant="outline"
              size="icon"
              onClick={copy}
              aria-label="Salin password"
            >
              {copied ? (
                <Check className="size-4 text-emerald-600" />
              ) : (
                <Copy className="size-4" />
              )}
            </Button>
          </div>
        </div>

        <DialogFooter>
          <Button onClick={props.onClose}>
            <Check className="size-4" /> Saya Sudah Menyimpan Password
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
