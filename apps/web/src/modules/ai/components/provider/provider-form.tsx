"use client";

/**
 * Dialog tambah/ubah provider LLM — form murni; wiring di
 * `useProviderFormAksi` (resolver schema paket). API key = password input;
 * EDIT: kosong = tidak mengubah (dikirim null), badge "Kunci tersimpan"
 * tampil bila view `apiKeyDisimpan`. Seksi "Uji Koneksi" (EDIT saja —
 * CREATE: simpan dulu): pilih model provider ini → panggilan nyata kecil
 * via `useUjiModelProviderAksi` (tercatat pemakaian UJI_KONEKSI); hasil
 * ringkas ditampilkan di dalam form (state lokal).
 */
import { useState } from "react";
import { FlaskConical, KeyRound } from "@/components/icons";
import { GuardedButton } from "@/lib/ui-guard";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { ENVIRONMENT_AI, LABEL_ENVIRONMENT_AI } from "@nexierp/schemas";
import type { ProviderAiView, UjiModelHasilAiView } from "@nexierp/schemas";
import { useProviderFormAksi, useUjiModelProviderAksi } from "@/modules/ai/hooks/provider-aksi-hooks";
import { useModelList } from "@/modules/ai/hooks/model-hooks";
import { formatUangAi } from "@/modules/ai/types/pemakaian-types";

export function ProviderForm(props: {
  open: boolean;
  row?: ProviderAiView;
  onOpenChange: (open: boolean) => void;
  onVersiBentrok: () => void;
}) {
  const editing = Boolean(props.row);
  const aksi = useProviderFormAksi({ row: props.row, onVersiBentrok: props.onVersiBentrok });
  const form = aksi.form;

  // Seksi uji koneksi — state lokal UI murni (hasil ringkas ditampilkan di form).
  const [idModelUji, setIdModelUji] = useState<number | null>(null);
  const [hasilUji, setHasilUji] = useState<UjiModelHasilAiView | null>(null);
  const ujiAksi = useUjiModelProviderAksi();
  // Opsi model provider INI — lazy: hanya saat dialog terbuka dalam mode edit.
  const opsiModel = useModelList(
    { idAiProvider: props.row?.id, limit: 200, sort: "kode" },
    editing && props.open,
  );

  const jalankanUji = () => {
    if (idModelUji == null || !props.row) return;
    void ujiAksi
      .uji(props.row.id, { idAiModel: idModelUji, version: props.row.version })
      .then((hasil) => setHasilUji(hasil));
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? "Ubah Provider" : "Tambah Provider"}</DialogTitle>
          <DialogDescription>
            Provider baru lahir DRAFT — isi API key, uji koneksi, lalu aktifkan
            agar bisa dipakai model (AI-005 provider tidak aktif ditolak server).
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={form.handleSubmit((v) => {
            void aksi.submit(v).then((ok) => ok && props.onOpenChange(false));
          })}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="pv-kode">Kode</Label>
              <Input id="pv-kode" placeholder="Mis. openai" {...form.register("kode")} />
              {form.formState.errors.kode && (
                <p className="text-xs text-destructive">{form.formState.errors.kode.message}</p>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="pv-nama">Nama</Label>
              <Input id="pv-nama" placeholder="Mis. OpenAI" {...form.register("nama")} />
              {form.formState.errors.nama && (
                <p className="text-xs text-destructive">{form.formState.errors.nama.message}</p>
              )}
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>Environment</Label>
            <Select
              value={form.watch("environment")}
              onValueChange={(v) => form.setValue("environment", v as (typeof ENVIRONMENT_AI)[number])}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ENVIRONMENT_AI.map((e) => (
                  <SelectItem key={e} value={e}>
                    {LABEL_ENVIRONMENT_AI[e]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pv-url">Base URL (opsional)</Label>
            <Input
              id="pv-url"
              type="url"
              placeholder="https://api.openai.com/v1"
              {...form.register("baseUrl", { setValueAs: (v) => (v === "" || v == null ? null : String(v)) })}
            />
            {form.formState.errors.baseUrl && (
              <p className="text-xs text-destructive">{form.formState.errors.baseUrl.message}</p>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pv-key" className="flex items-center gap-2">
              API key
              {editing && props.row?.apiKeyDisimpan && (
                <Badge variant="success" className="gap-1 font-normal">
                  <KeyRound className="size-3" /> Kunci tersimpan
                </Badge>
              )}
            </Label>
            <Input
              id="pv-key"
              type="password"
              autoComplete="new-password"
              placeholder={editing ? "kosongkan = tidak mengubah" : "sk-…"}
              {...form.register("apiKey", { setValueAs: (v) => (v === "" || v == null ? undefined : String(v).trim()) })}
            />
            {form.formState.errors.apiKey && (
              <p className="text-xs text-destructive">{form.formState.errors.apiKey.message}</p>
            )}
            <p className="text-xs text-muted-foreground">
              Kunci disimpan terenkripsi dan tidak pernah tampil kembali.
            </p>
          </div>

          {/* Seksi Uji Koneksi — hanya saat EDIT (provider sudah punya id); CREATE: simpan dulu. */}
          {editing && props.row ? (
            <div className="grid gap-2 rounded-md border p-3">
              <Label className="flex items-center gap-2">
                <FlaskConical className="size-4" /> Uji Koneksi
              </Label>
              <Select
                value={idModelUji != null ? String(idModelUji) : ""}
                onValueChange={(v) => setIdModelUji(Number(v))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Pilih model untuk uji…" />
                </SelectTrigger>
                <SelectContent>
                  {(opsiModel.data?.rows ?? []).map((m) => (
                    <SelectItem key={m.id} value={String(m.id)}>
                      {m.nama} ({m.kode})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <GuardedButton
                type="button"
                variant="outline"
                permission={{ method: "POST", path: "/ai/provider" }}
                disabled={ujiAksi.isPending || idModelUji == null}
                onClick={jalankanUji}
              >
                {ujiAksi.isPending ? "Menguji…" : "Uji Model Terpilih"}
              </GuardedButton>
              <p className="text-xs text-muted-foreground">
                Uji nyata kecil — tercatat sebagai pemakaian (sumber UJI_KONEKSI).
              </p>
              {hasilUji && (
                <div className="grid gap-1 rounded-md bg-muted/50 p-2 text-xs">
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge variant={hasilUji.hasil === "LULUS" ? "success" : "destructive"}>
                      {hasilUji.hasil}
                    </Badge>
                    <span className="font-mono">
                      {hasilUji.providerKode}/{hasilUji.modelKode}
                    </span>
                    {hasilUji.durasiMs != null && (
                      <span className="text-muted-foreground">{hasilUji.durasiMs} ms</span>
                    )}
                  </span>
                  {hasilUji.teks && (
                    <span className="line-clamp-3 text-muted-foreground">&ldquo;{hasilUji.teks}&rdquo;</span>
                  )}
                  <span className="text-muted-foreground">{hasilUji.detail}</span>
                  {hasilUji.biaya != null && (
                    <span>
                      Biaya uji: {formatUangAi(hasilUji.biaya, hasilUji.mataUang ?? "USD")}
                    </span>
                  )}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Simpan provider dulu untuk menguji koneksi dengan model.
            </p>
          )}

          <div className="grid gap-1.5">
            <Label htmlFor="pv-ket">Keterangan (opsional)</Label>
            <Textarea
              id="pv-ket"
              rows={2}
              {...form.register("keterangan", { setValueAs: (v) => (v === "" || v == null ? null : String(v)) })}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => props.onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={aksi.isPending}>
              {aksi.isPending ? "Menyimpan…" : editing ? "Simpan Perubahan" : "Simpan Provider"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
