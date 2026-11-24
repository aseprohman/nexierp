import { useState } from "react";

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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { formatDate, formatNumber } from "@/lib/format";
import { type GerakanStokView } from "@nexierp/schemas";

import { useLotFefo } from "@/modules/inv/hooks/gerakan-hooks";
import {
  useGerakanBatalAksi,
  useGerakanKonfirmasiAksi,
} from "@/modules/inv/hooks/gerakan-aksi-hooks";

export function KonfirmasiDialog(props: {
  gerakan: GerakanStokView | null;
  onOpenChange: (open: boolean) => void;
  onVersiBentrok: () => void;
  onLangkahBelumSelesai: () => void;
}) {
  const g = props.gerakan;
  const [qtySelesai, setQtySelesai] = useState<number>(0);
  const [idLot, setIdLot] = useState<number | null>(null);
  const [nilaiPersatuan, setNilaiPersatuan] = useState<string>("");
  const [sisa, setSisa] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Set ulang form saat target gerakan berganti (dialog dibuka untuk baris lain).
  const [lastId, setLastId] = useState<number | null>(null);
  if (g && g.id !== lastId) {
    setLastId(g.id);
    setSisa(g.qtyDiminta - g.qtySelesai);
    setQtySelesai(g.qtyDiminta - g.qtySelesai);
    setIdLot(g.idInvLotSerial);
    setNilaiPersatuan(g.nilaiPersatuan != null ? String(g.nilaiPersatuan) : "");
    setError(null);
  }

  // Lot AKTIF produk — urut FEFO (kedaluwarsa terdekat dulu, null terakhir).
  const lotList = useLotFefo(g?.idInvProduk ?? null);

  const aksi = useGerakanKonfirmasiAksi({
    onVersiBentrok: () => props.onVersiBentrok(),
    onLangkahBelumSelesai: () => props.onLangkahBelumSelesai(),
  });

  const submit = async () => {
    if (!g) return;
    if (qtySelesai <= 0) {
      setError("Qty selesai harus > 0.");
      return;
    }
    setError(null);
    const pesan = await aksi.submit({
      id: g.id,
      body: {
        qtySelesai,
        idInvLotSerial: idLot,
        nilaiPersatuan: nilaiPersatuan !== "" ? Number(nilaiPersatuan) : null,
      },
    });
    if (pesan === null) props.onOpenChange(false);
    else setError(pesan);
  };

  return (
    <Dialog open={Boolean(g)} onOpenChange={props.onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Konfirmasi Mutasi</DialogTitle>
          <DialogDescription>
            {g ? `${g.nomorDokumen} — ${g.namaProduk} (sisa ${formatNumber(sisa)} ${g.kodeUnit})` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="gf-qty">Qty selesai</Label>
            <Input
              id="gf-qty"
              type="number"
              min={1}
              max={g?.qtyDiminta ?? undefined}
              value={qtySelesai}
              onChange={(e) => setQtySelesai(Number(e.target.value))}
            />
            <p className="text-xs text-muted-foreground">
              Kurang dari sisa → status SEBAGIAN (backorder sesuai CFG-INV-05); persis sisa → SELESAI.
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label>Lot / serial (urut FEFO — saran)</Label>
            <Select value={idLot != null ? String(idLot) : "none"} onValueChange={(v) => setIdLot(v === "none" ? null : Number(v))}>
              <SelectTrigger><SelectValue placeholder="Pilih lot (bila perlu)" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— Tanpa lot —</SelectItem>
                {(lotList.data ?? []).map((lot) => (
                  <SelectItem key={lot.id} value={String(lot.id)}>
                    {lot.kode}
                    {lot.tanggalKedaluwarsa ? ` · exp ${formatDate(lot.tanggalKedaluwarsa)}` : ""}
                    {` · stok ${formatNumber(lot.saldoOnHand)}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Daftar lot AKTIF produk diurut FEFO (INV-BR08) — produk terlacak wajib lot (server menolak tanpa lot).
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="gf-nilai">Nilai per satuan (opsional)</Label>
            <Input
              id="gf-nilai"
              type="number"
              step="any"
              placeholder="Kosong = pakai valuasi server"
              value={nilaiPersatuan}
              onChange={(e) => setNilaiPersatuan(e.target.value)}
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => props.onOpenChange(false)}>Batal</Button>
          <Button onClick={submit} disabled={aksi.isPending}>
            {aksi.isPending ? "Mengonfirmasi…" : "Konfirmasi"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Dialog batal — alasan wajib (STD-06)                                */
/* ------------------------------------------------------------------ */

export function BatalDialog(props: {
  gerakan: GerakanStokView | null;
  onOpenChange: (open: boolean) => void;
  onVersiBentrok: () => void;
}) {
  const g = props.gerakan;
  const [alasan, setAlasan] = useState("");
  const [error, setError] = useState<string | null>(null);
  const aksi = useGerakanBatalAksi({ onVersiBentrok: () => props.onVersiBentrok() });

  const submit = async () => {
    if (!g) return;
    if (alasan.trim().length < 3) {
      setError("Alasan pembatalan wajib (min. 3 karakter).");
      return;
    }
    setError(null);
    const pesan = await aksi.submit({ id: g.id, body: { alasan: alasan.trim() } });
    if (pesan === null) props.onOpenChange(false);
    else setError(pesan);
  };

  return (
    <Dialog open={Boolean(g)} onOpenChange={props.onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Batal Mutasi</DialogTitle>
          <DialogDescription>
            {g ? `${g.nomorDokumen} — ${g.namaProduk}` : ""} Aksi tercatat audit (STD-06).
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="gb-alasan">Alasan pembatalan</Label>
            <Input
              id="gb-alasan"
              placeholder="mis. salah input jadwal — duplikat dokumen"
              value={alasan}
              onChange={(e) => setAlasan(e.target.value)}
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => props.onOpenChange(false)}>Tutup</Button>
          <Button variant="destructive" onClick={submit} disabled={aksi.isPending}>
            {aksi.isPending ? "Membatalkan…" : "Batalkan Mutasi"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
