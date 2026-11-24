"use client";

/**
 * Dialog tambah baris harga model — form murni; wiring di `useHargaFormAksi`
 * (resolver schema paket `hargaAiBuatSchema`). Kontrak harga: harga baru =
 * baris baru `mulaiBerlaku`, TIDAK mengubah histori harga lama (audit biaya
 * tetap benar). 4 harga ber-step 0.000001 per 1 juta satuan.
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
import type { ModelAiView } from "@nexierp/schemas";
import { useHargaFormAksi } from "@/modules/ai/hooks/model-aksi-hooks";

/** Step input harga (harga vendor punya 6 desimal per 1jt satuan). */
const STEP_HARGA = "0.000001";

export function HargaForm(props: {
  model: ModelAiView;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onVersiBentrok: () => void;
}) {
  const aksi = useHargaFormAksi({ idModel: props.model.id, onVersiBentrok: props.onVersiBentrok });
  const form = aksi.form;
  const mu = props.model.mataUang;

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tambah Harga — {props.model.nama}</DialogTitle>
          <DialogDescription>
            Harga baru = baris baru mulai berlaku — tidak mengubah histori harga
            lama. Harga per 1 juta satuan ({mu}).
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={form.handleSubmit((v) => {
            void aksi.submit(v).then((ok) => ok && props.onOpenChange(false));
          })}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="hg-mulai">Mulai berlaku</Label>
            <Input id="hg-mulai" type="date" {...form.register("mulaiBerlaku")} />
            {form.formState.errors.mulaiBerlaku && (
              <p className="text-xs text-destructive">{form.formState.errors.mulaiBerlaku.message}</p>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="hg-input">Harga input ({mu}/1jt)</Label>
              <Input
                id="hg-input"
                type="number"
                step={STEP_HARGA}
                min={0}
                {...form.register("hargaInput1m", { valueAsNumber: true })}
              />
              {form.formState.errors.hargaInput1m && (
                <p className="text-xs text-destructive">{form.formState.errors.hargaInput1m.message}</p>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="hg-cache">Harga cache ({mu}/1jt)</Label>
              <Input
                id="hg-cache"
                type="number"
                step={STEP_HARGA}
                min={0}
                {...form.register("hargaCache1m", { valueAsNumber: true })}
              />
              {form.formState.errors.hargaCache1m && (
                <p className="text-xs text-destructive">{form.formState.errors.hargaCache1m.message}</p>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="hg-cachetulis">Harga cache tulis ({mu}/1jt)</Label>
              <Input
                id="hg-cachetulis"
                type="number"
                step={STEP_HARGA}
                min={0}
                {...form.register("hargaCacheTulis1m", { valueAsNumber: true })}
              />
              {form.formState.errors.hargaCacheTulis1m && (
                <p className="text-xs text-destructive">{form.formState.errors.hargaCacheTulis1m.message}</p>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="hg-output">Harga output ({mu}/1jt)</Label>
              <Input
                id="hg-output"
                type="number"
                step={STEP_HARGA}
                min={0}
                {...form.register("hargaOutput1m", { valueAsNumber: true })}
              />
              {form.formState.errors.hargaOutput1m && (
                <p className="text-xs text-destructive">{form.formState.errors.hargaOutput1m.message}</p>
              )}
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="hg-sumber">Sumber harga (opsional)</Label>
            <Input
              id="hg-sumber"
              placeholder="Mis. halaman pricing vendor 2026-11"
              {...form.register("sumberHarga", { setValueAs: (v) => (v === "" || v == null ? null : String(v)) })}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => props.onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={aksi.isPending}>
              {aksi.isPending ? "Menyimpan…" : "Tambah Baris Harga"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
