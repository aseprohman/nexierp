"use client";

/**
 * Dialog tambah/ubah model LLM — form murni; wiring di `useModelFormAksi`
 * (resolver schema paket). Provider dipilih dari `useOpsiProvider`; budget
 * number opsional (kosong = tanpa batas) DALAM UANG per bulan; mata uang &
 * status mengikuti default schema (USD / AKTIF). KonteksWindow & maxOutput
 * TIDAK diedit di form — nilai dari seed resmi per model (grid read-only).
 */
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
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ModelAiView } from "@nexierp/schemas";
import { useModelFormAksi } from "@/modules/ai/hooks/model-aksi-hooks";
import { useOpsiProvider } from "@/modules/ai/hooks/provider-hooks";
import { angkaOpsional } from "@/modules/ai/types/model-types";

export function ModelForm(props: {
  open: boolean;
  row?: ModelAiView;
  onOpenChange: (open: boolean) => void;
  onVersiBentrok: () => void;
}) {
  const editing = Boolean(props.row);
  const aksi = useModelFormAksi({ row: props.row, onVersiBentrok: props.onVersiBentrok });
  const form = aksi.form;
  const opsiProvider = useOpsiProvider(props.open);

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? "Ubah Model" : "Tambah Model"}</DialogTitle>
          <DialogDescription>
            Model mengikat ke provider AKTIF — biaya panggilan dihitung dari
            baris harga berlaku × faktor markup, dibatasi budget bulanan.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={form.handleSubmit((v) => {
            void aksi.submit(v).then((ok) => ok && props.onOpenChange(false));
          })}
        >
          <div className="grid gap-1.5">
            <Label>Provider</Label>
            <Select
              value={form.watch("idAiProvider") ? String(form.watch("idAiProvider")) : ""}
              onValueChange={(v) => form.setValue("idAiProvider", Number(v), { shouldValidate: true })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Pilih provider…" />
              </SelectTrigger>
              <SelectContent>
                {(opsiProvider.data ?? []).map((o) => (
                  <SelectItem key={o.id} value={String(o.id)}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {form.formState.errors.idAiProvider && (
              <p className="text-xs text-destructive">{form.formState.errors.idAiProvider.message}</p>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="md-kode">Kode model</Label>
              <Input id="md-kode" placeholder="Mis. gpt-4o-mini" {...form.register("kode")} />
              {form.formState.errors.kode && (
                <p className="text-xs text-destructive">{form.formState.errors.kode.message}</p>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="md-nama">Nama tampilan</Label>
              <Input id="md-nama" placeholder="Mis. GPT-4o mini" {...form.register("nama")} />
              {form.formState.errors.nama && (
                <p className="text-xs text-destructive">{form.formState.errors.nama.message}</p>
              )}
            </div>
          </div>
          {/* konteksWindow & maxOutput sengaja tanpa input — nilai dari seed resmi per model, tidak dimoderasi di form (grid menampilkannya read-only). */}
          <div className="grid gap-1.5">
            <Label htmlFor="md-budget">Budget bulanan</Label>
            <Input
              id="md-budget"
              type="number"
              step="any"
              min={0}
              placeholder="Tanpa batas"
              {...form.register("budgetBulanan", { setValueAs: angkaOpsional })}
            />
            <p className="text-xs text-muted-foreground">per bulan, dalam uang (USD)</p>
            {form.formState.errors.budgetBulanan && (
              <p className="text-xs text-destructive">{form.formState.errors.budgetBulanan.message}</p>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="md-ket">Keterangan (opsional)</Label>
            <Textarea
              id="md-ket"
              rows={2}
              {...form.register("keterangan", { setValueAs: (v) => (v === "" || v == null ? null : String(v)) })}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => props.onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={aksi.isPending}>
              {aksi.isPending ? "Menyimpan…" : editing ? "Simpan Perubahan" : "Simpan Model"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
