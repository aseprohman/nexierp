"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * Dialog konfirmasi generik modul System — dipakai halaman yang butuh
 * pernyataan tegas sebelum aksi destruktif (hapus route/permission/menu).
 * Kesalahan backend (mis. 409 masih terpakai) ditangani pemanggil lewat
 * `onConfirm` (toast error dari mutation onError).
 */
export function ConfirmDialog(props: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description: React.ReactNode;
  /** Label tombol konfirmasi — default "Hapus". */
  confirmLabel?: string;
  /** true (default) → tombol konfirmasi merah (variant destructive). */
  destructive?: boolean;
  /** true → tombol konfirmasi menunggu mutation (disabled). */
  pending?: boolean;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{props.title}</DialogTitle>
          <DialogDescription asChild>
            <div>{props.description}</div>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => props.onOpenChange(false)}>
            Batal
          </Button>
          <Button
            variant={props.destructive === false ? "default" : "destructive"}
            disabled={props.pending}
            onClick={props.onConfirm}
          >
            {props.confirmLabel ?? "Hapus"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
