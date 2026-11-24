"use client";

/* ------------------------------------------------------------------ */
/* Satu baris item dokumen mutasi — barcode (scanner mode) + lot/serial
/* di-resolve by kode saat Enter/blur (semua via endpoint lookup yang
/* sudah ada; kontrak item tidak berubah — D-45/D-48 tetap).            */
/* ------------------------------------------------------------------ */

import { useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatIDR } from "@/lib/format";
import type { MutasiDokumenCreate } from "@nexierp/schemas";
import { type MutasiForm } from "@/modules/inv/hooks/gerakan-hooks";
import { ProdukPicker } from "@/modules/inv/components/picker/produk-picker";
import { fetchLot } from "@/modules/inv/api/lot-api";
import { fetchProdukLookup } from "@/modules/inv/api/produk-api";
import { lookupKemasan } from "@/modules/inv/api/kemasan-api";

type ItemForm = UseFormReturn<MutasiForm, unknown, MutasiDokumenCreate>;

export function ItemBaris(props: {
  form: ItemForm;
  idx: number;
  unitOptions: ComboboxOption[];
  /** Patch 59 — harga PO per satuan dasar bila baris berasal dari GR (readonly). */
  hargaSatuanPo?: number | null;
  onRemove: () => void;
}) {
  const { form, idx, unitOptions } = props;
  const [barcode, setBarcode] = useState("");
  const [lotKode, setLotKode] = useState("");
  const [pesan, setPesan] = useState<{ tipe: "ok" | "err"; teks: string } | null>(null);

  /** ProdukPicker memilih produk manual → reset lot (lot milik produk). */
  const pilihProdukManual = (id: number | null) => {
    form.setValue(`items.${idx}.idInvProduk`, id ?? 0);
    form.setValue(`items.${idx}.idInvLotSerial`, null);
    setLotKode("");
    setPesan(null);
  };

  /** Scanner mode — Enter/blur: barcode unit → produk; barcode kemasan →
   *  produk + qty = qtyIsi (paritas Scanner F15). */
  async function resolveBarcode() {
    const bc = barcode.trim();
    if (!bc) return;
    setPesan({ tipe: "ok", teks: "mencari barcode…" });
    try {
      const hasil = await fetchProdukLookup({ barcode: bc, limit: 5 });
      const p = hasil[0];
      if (p) {
        form.setValue(`items.${idx}.idInvProduk`, p.id);
        form.setValue(`items.${idx}.idInvUnitUkur`, p.idInvUnitUkur);
        setPesan({ tipe: "ok", teks: `${p.kodeProduk} — ${p.nama}` });
        return;
      }
    } catch {
      /* lanjut coba kemasan */
    }
    try {
      const lk = await lookupKemasan(bc);
      form.setValue(`items.${idx}.idInvProduk`, lk.produk.id);
      form.setValue(`items.${idx}.idInvUnitUkur`, lk.produk.idInvUnitUkur);
      form.setValue(`items.${idx}.qtyDiminta`, lk.qtyIsi);
      setPesan({ tipe: "ok", teks: `kemasan ${lk.kemasan.kode} — isi ${lk.qtyIsi} ${lk.produk.kodeProduk}` });
    } catch {
      setPesan({ tipe: "err", teks: `barcode "${bc}" tidak dikenal` });
    }
  }

  /** Lot/serial — Enter/blur: lookup by kode persis; produk mengikuti lot. */
  async function resolveLot() {
    const kode = lotKode.trim();
    if (!kode) {
      form.setValue(`items.${idx}.idInvLotSerial`, null);
      return;
    }
    setPesan({ tipe: "ok", teks: "mencari lot…" });
    try {
      const hal = await fetchLot({ search: kode, limit: 10 });
      const lot = hal.rows.find((l) => l.kode.toLowerCase() === kode.toLowerCase());
      if (!lot) {
        form.setValue(`items.${idx}.idInvLotSerial`, null);
        setPesan({ tipe: "err", teks: `lot "${kode}" tidak dikenal` });
        return;
      }
      form.setValue(`items.${idx}.idInvLotSerial`, lot.id);
      form.setValue(`items.${idx}.idInvProduk`, lot.idInvProduk);
      if (!form.watch(`items.${idx}.idInvUnitUkur`)) {
        const pl = await fetchProdukLookup({ search: lot.kodeProduk, limit: 1 });
        if (pl[0]?.idInvUnitUkur) form.setValue(`items.${idx}.idInvUnitUkur`, pl[0].idInvUnitUkur);
      }
      setPesan({ tipe: "ok", teks: `lot ${lot.kode} — ${lot.namaProduk}` });
    } catch {
      setPesan({ tipe: "err", teks: "gagal mencari lot" });
    }
  }

  const enterResolve = (fn: () => void) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault(); // jangan submit form dokumen
      void fn();
    }
  };

  return (
    <div className="rounded-md border p-2.5">
      <div className="grid gap-2 sm:grid-cols-6">
        <div className="col-span-2 grid gap-1">
          <Label className="text-xs" htmlFor={`it-bc-${idx}`}>Barcode (pindai)</Label>
          <Input
            id={`it-bc-${idx}`}
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            onBlur={() => void resolveBarcode()}
            onKeyDown={enterResolve(() => void resolveBarcode())}
            placeholder="Barcode produk/kemasan…"
            autoComplete="off"
          />
        </div>
        <div className="col-span-2 grid gap-1">
          <Label className="text-xs">Produk</Label>
          <ProdukPicker
            value={form.watch(`items.${idx}.idInvProduk`) || null}
            onValueChange={(id, produk) => {
              pilihProdukManual(id);
              if (produk?.idInvUnitUkur && !form.watch(`items.${idx}.idInvUnitUkur`)) {
                form.setValue(`items.${idx}.idInvUnitUkur`, produk.idInvUnitUkur);
              }
            }}
          />
        </div>
        <div className="col-span-2 grid gap-1">
          <Label className="text-xs" htmlFor={`it-lot-${idx}`}>Lot / Serial</Label>
          <Input
            id={`it-lot-${idx}`}
            value={lotKode}
            onChange={(e) => setLotKode(e.target.value)}
            onBlur={() => void resolveLot()}
            onKeyDown={enterResolve(() => void resolveLot())}
            placeholder="Kode lot… (Enter cari)"
            autoComplete="off"
          />
        </div>
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-6">
        <div className="col-span-2 grid gap-1">
          <Label className="text-xs">Unit</Label>
          <Combobox
            options={unitOptions}
            value={form.watch(`items.${idx}.idInvUnitUkur`) ? String(form.watch(`items.${idx}.idInvUnitUkur`)) : undefined}
            onValueChange={(v) => form.setValue(`items.${idx}.idInvUnitUkur`, Number(v))}
            placeholder="Unit…"
            emptyText="Unit tidak ditemukan."
          />
        </div>
        <div className="grid gap-1">
          <Label className="text-xs">Qty</Label>
          <Input type="number" min="1" {...form.register(`items.${idx}.qtyDiminta`, { valueAsNumber: true })} />
        </div>
        <div className="col-span-3 flex items-end justify-end">
          <Button type="button" variant="ghost" size="icon" aria-label={`Hapus item ${idx + 1}`} onClick={props.onRemove}>
            <Trash2 className="size-4 text-destructive" />
          </Button>
        </div>
      </div>
      {/* Patch 59 — harga PO readonly (info; undefined = baris manual/baru). */}
      {props.hargaSatuanPo !== undefined && (
        <p className="mt-1 text-[11px] text-muted-foreground">
          Harga PO: {props.hargaSatuanPo != null ? formatIDR(props.hargaSatuanPo) : "—"}
        </p>
      )}
      {pesan && (
        <p className={`mt-1.5 text-[11px] ${pesan.tipe === "err" ? "text-destructive" : "text-muted-foreground"}`}>
          {pesan.teks}
        </p>
      )}
    </div>
  );
}
