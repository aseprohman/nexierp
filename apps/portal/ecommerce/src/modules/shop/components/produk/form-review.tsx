"use client";

/**
 * Form tulis ulasan (dialog) — untuk pesanan SELESAI di halaman detail
 * pesanan. Validasi schema satu sumber (ecomReviewBuatSchema) di hook aksi.
 */

import { useState } from "react";
import { Star } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { usePesananAksi } from "@/modules/shop/hooks/pesanan-aksi-hooks";

export function FormReview({
  nomorPesanan,
  slugProduk,
  produkJudul,
  terbuka,
  tutup,
  onSelesai,
}: {
  nomorPesanan: string;
  slugProduk: string;
  produkJudul: string;
  terbuka: boolean;
  tutup: () => void;
  /** Dipanggil bila ulasan terkirim (refetch detail). */
  onSelesai: () => void;
}) {
  const [rating, setRating] = useState(5);
  const [isi, setIsi] = useState("");
  const { tulisReview, sedangProses } = usePesananAksi();

  const kirim = async () => {
    const ok = await tulisReview({ nomorPesanan, slugProduk, rating, isi });
    if (ok) {
      setIsi("");
      setRating(5);
      tutup();
      onSelesai();
    }
  };

  return (
    <Dialog terbuka={terbuka} tutup={tutup} judul={`Ulasan — ${produkJudul}`}>
      <div className="space-y-4">
        <div>
          <span className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
            Rating
          </span>
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setRating(n)}
                aria-label={`Beri rating ${n}`}
                className="transition hover:scale-110"
              >
                <Star
                  className={`size-7 ${n <= rating ? "fill-amber-400 text-amber-400" : "text-slate-300"}`}
                  aria-hidden
                />
              </button>
            ))}
          </div>
        </div>
        <div>
          <label
            htmlFor="isi-ulasan"
            className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase"
          >
            Ulasan Anda
          </label>
          <Textarea
            id="isi-ulasan"
            value={isi}
            onChange={(e) => setIsi(e.target.value)}
            rows={4}
            placeholder="Bagaimana kualitas produk & pengirimannya?"
            maxLength={5000}
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button varian="outline" onClick={tutup}>
            Batal
          </Button>
          <Button onClick={() => void kirim()} memuat={sedangProses} disabled={!isi.trim()}>
            Kirim Ulasan
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
