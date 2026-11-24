"use client";

/**
 * Form HALAMAN buat/ubah dokumen mutasi (entry bukan popup — keputusan
 * pemilik 2026-11-16; pola detail pemasok PUR: id terenkripsi `token` di URL).
 * Dipakai dua halaman dengan cakupan jenis berbeda via props `jenisOptions`/
 * `jenisAwal`: Mutasi InOut (PENERIMAAN+PENGIRIMAN) & Mutasi Transfer
 * (TRANSFER_INTERNAL). Header + items repeater (satu UoW di server); mode
 * ubah membawa `token` — detail by token di-fetch (items + version selalu
 * terkini). Sukses → kembali ke halaman daftar (backHref).
 */
import { useRouter } from "next/navigation";
import { Plus } from "@/components/icons";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import {
  LABEL_JENIS_GERAKAN,
  type JenisMutasi,
} from "@nexierp/schemas";
import { useDokumenMutasiFormAksi } from "@/modules/inv/hooks/gerakan-mutasi-dokumen-aksi-hooks";
import { type MutasiForm } from "@/modules/inv/hooks/gerakan-hooks";
import { LokasiPicker } from "@/modules/inv/components/picker/lokasi-picker";
import { ItemBaris } from "@/modules/inv/components/gerakan/mutasi-dokumen-item-baris";

export function DokumenMutasiForm(props: {
  /** "baru" = buat; selain itu token terenkripsi (pk-cipher) / numeric id. */
  id?: string;
  jenisOptions: readonly JenisMutasi[];
  jenisAwal: JenisMutasi;
  judul: string;
  deskripsi: string;
  /** Tujuan tombol kembali & navigasi pasca-simpan (halaman daftar). */
  backHref: string;
}) {
  const router = useRouter();
  const editing = props.id !== undefined && props.id !== "baru";
  const idToken = editing ? (props.id as number | string) : null;
  const aksi = useDokumenMutasiFormAksi(idToken, true, { jenisAwal: props.jenisAwal });
  const { form, fields, append, remove, sumber, unitOptions } = aksi;

  const onSimpan = form.handleSubmit(async (v) => {
    if (await aksi.submit(v)) {
      router.push(props.backHref);
    }
  });

  return (
    <div>
      <PageHeader
        title={props.judul}
        description={props.deskripsi}
        backHref={props.backHref}
      />
      {editing && !sumber ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Memuat draft…</p>
      ) : (
        <Card>
          <CardContent>
            <form className="grid gap-4" onSubmit={onSimpan}>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label>Jenis</Label>
                  <Select
                    value={form.watch("jenis")}
                    onValueChange={(v) => form.setValue("jenis", v as MutasiForm["jenis"])}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {props.jenisOptions.map((j) => (
                        <SelectItem key={j} value={j}>{LABEL_JENIS_GERAKAN[j]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="md-tgl">Tanggal dokumen</Label>
                  <DatePicker id="md-tgl" value={form.watch("tanggalDokumen") ?? ""} onValueChange={(v) => form.setValue("tanggalDokumen", v, { shouldValidate: true })} />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label>Lokasi sumber</Label>
                  <LokasiPicker
                    value={form.watch("idLokasiSumber") || null}
                    onValueChange={(id) => form.setValue("idLokasiSumber", id ?? 0)}
                    placeholder="Dari lokasi…"
                  />
                  {form.formState.errors.idLokasiSumber && (
                    <p className="text-xs text-destructive">
                      {form.formState.errors.idLokasiSumber.message}
                    </p>
                  )}
                </div>
                <div className="grid gap-1.5">
                  <Label>Lokasi tujuan</Label>
                  <LokasiPicker
                    value={form.watch("idLokasiTujuan") || null}
                    onValueChange={(id) => form.setValue("idLokasiTujuan", id ?? 0)}
                    placeholder="Ke lokasi…"
                  />
                  {form.formState.errors.idLokasiTujuan && (
                    <p className="text-xs text-destructive">
                      {form.formState.errors.idLokasiTujuan.message}
                    </p>
                  )}
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="md-alasan">Catatan (opsional)</Label>
                <Input id="md-alasan" {...form.register("alasan")} />
              </div>

              <div className="rounded-lg border">
                <div className="flex items-center justify-between border-b px-3 py-2">
                  <p className="text-sm font-medium">Item mutasi ({fields.length})</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      append({ idInvProduk: 0, idInvLotSerial: null, idInvUnitUkur: 0, qtyDiminta: 1 })
                    }
                  >
                    <Plus className="size-3.5" /> Tambah Item
                  </Button>
                </div>
                <div className="space-y-3 p-3">
                  {fields.length === 0 && (
                    <p className="py-4 text-center text-sm text-muted-foreground">
                      Belum ada item — minimal satu produk (server menolak tanpa baris).
                    </p>
                  )}
                  {fields.map((field, idx) => (
                    <ItemBaris
                      key={field.id}
                      form={form}
                      idx={idx}
                      unitOptions={unitOptions}
                      // Patch 59 — harga PO readonly per baris (bila dari GR).
                      hargaSatuanPo={sumber?.items?.[idx]?.hargaSatuanPo}
                      onRemove={() => remove(idx)}
                    />
                  ))}
                </div>
              </div>

              {/* Penanda sumber GR pada draft hasil generate (patch 59). */}
              {sumber?.idPurPenerimaan != null && (
                <Badge variant="outline" className="w-fit font-mono text-[10px]">
                  GR {sumber.nomorGr ?? "—"} · {sumber.nomorPo ?? "—"}
                </Badge>
              )}

              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => router.push(props.backHref)}
                >
                  Batal
                </Button>
                <Button type="submit" disabled={aksi.isPending}>
                  {aksi.isPending ? "Menyimpan…" : "Simpan sebagai Draft"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
