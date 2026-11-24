"use client";

/**
 * Dialog uji panggilan LLM — form murni; wiring di `usePanggilLlmAksi`
 * (resolver schema paket `pemakaianAiPanggilSchema`). Disederhanakan SATU
 * pesan user multi-baris (payload tetap array `pesan` schema); jawaban +
 * biaya ditampilkan dari HASIL aksi (dialog tetap terbuka).
 */
import { useState } from "react";
import { Send } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useOpsiModel } from "@/modules/ai/hooks/pemakaian-hooks";
import { usePanggilLlmAksi } from "@/modules/ai/hooks/pemakaian-aksi-hooks";
import { formatDurasiAi, formatUangAi } from "@/modules/ai/types/pemakaian-types";
import type { HasilPanggilLlm } from "@/modules/ai/api/pemakaian-api";

export function PemakaianPanggilDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const aksi = usePanggilLlmAksi();
  const form = aksi.form;
  const opsiModel = useOpsiModel(props.open);
  const [hasil, setHasil] = useState<HasilPanggilLlm | null>(null);

  const tutup = (open: boolean) => {
    if (!open) setHasil(null);
    props.onOpenChange(open);
  };

  return (
    <Dialog open={props.open} onOpenChange={tutup}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Uji Panggilan LLM</DialogTitle>
          <DialogDescription>
            Kirim satu pesan ke model terpilih — biaya dihitung server dari
            harga resmi × faktor markup dan tercatat di ledger pemakaian.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={form.handleSubmit(async (v) => {
            const r = await aksi.submit(v);
            if (r) setHasil(r);
          })}
        >
          <div className="grid gap-1.5">
            <Label>Model</Label>
            <Select
              value={form.watch("idAiModel") ? String(form.watch("idAiModel")) : ""}
              onValueChange={(v) => form.setValue("idAiModel", Number(v), { shouldValidate: true })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Pilih model AKTIF…" />
              </SelectTrigger>
              <SelectContent>
                {(opsiModel.data ?? []).map((o) => (
                  <SelectItem key={o.id} value={String(o.id)}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {form.formState.errors.idAiModel && (
              <p className="text-xs text-destructive">{form.formState.errors.idAiModel.message}</p>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pk-system">Instruksi sistem (opsional)</Label>
            <Textarea
              id="pk-system"
              rows={2}
              placeholder="Mis. Jawab singkat dalam Bahasa Indonesia."
              {...form.register("system", { setValueAs: (v) => (v === "" || v == null ? null : String(v)) })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pk-pesan">Pesan user</Label>
            <Textarea
              id="pk-pesan"
              rows={5}
              placeholder="Tulis pesan percobaan…"
              {...form.register("pesan.0.teks")}
            />
            {form.formState.errors.pesan && (
              <p className="text-xs text-destructive">
                {form.formState.errors.pesan[0]?.message ?? form.formState.errors.pesan.message}
              </p>
            )}
          </div>
          {hasil && (
            <div className="grid gap-1.5 rounded-md border bg-muted/40 px-3 py-2.5 text-sm">
              <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
                Jawaban {hasil.modelKode} · {formatDurasiAi(hasil.durasiMs)} · biaya{" "}
                {formatUangAi(hasil.biaya, hasil.mataUang)}
              </span>
              <p className="whitespace-pre-wrap">{hasil.teks}</p>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => tutup(false)}>
              Tutup
            </Button>
            <Button type="submit" disabled={aksi.isPending}>
              <Send className="size-4" />
              {aksi.isPending ? "Memanggil…" : "Kirim"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
