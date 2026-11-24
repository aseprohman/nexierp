"use client";

/**
 * Orkestrator checkout 3 langkah — memegang SEMUA state langkah (bolak-balik
 * tidak menghilangkan isian), memanggil hook aksi (ongkir, checkout), dan
 * menyusun ringkasan. UI langkah murni menerima props.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ShoppingBag } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Kosong, Skeleton } from "@/components/ui/kosong";
import { CheckoutRingkasan } from "@/modules/shop/components/checkout/checkout-ringkasan";
import { CheckoutStepAlamat } from "@/modules/shop/components/checkout/checkout-step-alamat";
import { CheckoutStepKonfirmasi } from "@/modules/shop/components/checkout/checkout-step-konfirmasi";
import { CheckoutStepPengiriman } from "@/modules/shop/components/checkout/checkout-step-pengiriman";
import { CheckoutStepper } from "@/modules/shop/components/checkout/checkout-stepper";
import { useAlamat } from "@/modules/shop/hooks/member-hooks";
import { useKeranjang } from "@/modules/shop/hooks/keranjang-hooks";
import { useOngkirAksi, usePesananAksi } from "@/modules/shop/hooks/pesanan-aksi-hooks";
import { useChannelBayar } from "@/modules/shop/hooks/pesanan-hooks";
import {
  beratGramTotal,
  type AlamatKirimState,
  type LangkahCheckout,
  type OpsiKirimTerpilih,
} from "@/modules/shop/types/checkout-types";
import type { EcomOpsiKirimView, MetodeBayarEcom } from "@nexierp/schemas";

const ALAMAT_AWAL: AlamatKirimState = {
  penerima: "",
  telepon: "",
  alamatKirim: "",
  idCoreProvinsi: null,
  idCoreKota: null,
  idCoreKecamatan: null,
  idCoreKelurahanKirim: null,
  kodePosKirim: null,
  rantaiWilayah: null,
};

export function CheckoutView() {
  const router = useRouter();
  const [langkah, setLangkah] = useState<LangkahCheckout>(1);
  const [alamat, setAlamat] = useState<AlamatKirimState>(ALAMAT_AWAL);
  const [opsiKirim, setOpsiKirim] = useState<EcomOpsiKirimView | null>(null);
  const [terpilih, setTerpilih] = useState<OpsiKirimTerpilih | null>(null);
  const [metodeBayar, setMetodeBayar] = useState<MetodeBayarEcom>("GATEWAY");
  const [idPgwChannel, setIdPgwChannel] = useState<number | null>(null);
  const [poinDitukar, setPoinDitukar] = useState(0);
  const [catatan, setCatatan] = useState("");

  const { item, subtotal, diskonKupon, nilaiBayar, status } = useKeranjang();
  const { alamat: alamatTersimpan, muat: muatAlamat } = useAlamat();
  const { hitung, sedangHitung } = useOngkirAksi();
  const { checkout, sedangProses } = usePesananAksi();
  const { data: channels } = useChannelBayar();

  const berat = useMemo(() => beratGramTotal(item), [item]);

  const hitungOngkir = async () => {
    if (alamat.idCoreKelurahanKirim == null) return;
    const hasil = await hitung(alamat.idCoreKelurahanKirim, berat);
    if (hasil) {
      setOpsiKirim(hasil);
      setTerpilih(null);
    }
  };

  // Ongkir OTOMATIS (keputusan pemilik 2026-11-19 — tombol "Hitung ongkir"
  // dihapus): sekali masuk langkah 2 dengan kelurahan lengkap, dan setiap
  // kelurahan/berat berubah. Kunci (kelurahan+berat) mencegah panggilan
  // vendor berulang untuk input yang sama.
  const kunciHitung = `${alamat.idCoreKelurahanKirim ?? "-"}:${berat}`;
  const kunciHitungRef = useRef<string | null>(null);
  useEffect(() => {
    if (langkah !== 2 || alamat.idCoreKelurahanKirim == null) return;
    if (kunciHitungRef.current === kunciHitung) return;
    kunciHitungRef.current = kunciHitung;
    void hitungOngkir();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [langkah, kunciHitung]);

  const ongkirTerpilih = terpilih
    ? (opsiKirim?.opsi.find((o) => o.opsiRef === terpilih.opsiRef)?.harga ?? null)
    : null;

  // Pratinjau total: subtotal - kupon + ongkir (+ biaya layanan final dihitung
  // server); poin memotong pada transfer manual.
  const totalPratinjau =
    Math.max(
      0,
      (nilaiBayar + (ongkirTerpilih ?? 0)) - poinDitukar,
    );

  const submit = async () => {
    if (!terpilih || alamat.idCoreKelurahanKirim == null) return;
    await checkout({
      penerima: alamat.penerima.trim(),
      telepon: alamat.telepon.trim(),
      alamatKirim: alamat.alamatKirim.trim(),
      idCoreKelurahanKirim: alamat.idCoreKelurahanKirim,
      kodePosKirim: alamat.kodePosKirim,
      kalkulasiRef: terpilih.kalkulasiRef,
      opsiRef: terpilih.opsiRef,
      kodeKurir: terpilih.kodeKurir,
      kodeLayanan: terpilih.kodeLayanan,
      metodeBayar,
      idPgwChannel: metodeBayar === "GATEWAY" ? idPgwChannel : undefined,
      poinDitukar: metodeBayar === "TRANSFER_MANUAL" ? poinDitukar : 0,
      catatan: catatan.trim() || null,
    });
  };

  if (status !== "siap") {
    return (
      <div className="space-y-3">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (item.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <Kosong
          judul="Tidak ada yang bisa di-checkout"
          pesan="Keranjang kosong — tambahkan produk terlebih dahulu."
        />
        <Button onClick={() => router.push("/produk")}>
          <ShoppingBag className="size-4" aria-hidden /> Lihat produk
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        <CheckoutStepper current={langkah} onSelect={(s) => setLangkah(s)} />

        {langkah === 1 ? (
          <CheckoutStepAlamat
            state={alamat}
            onChange={setAlamat}
            alamatTersimpan={alamatTersimpan}
            onMuatAlamat={() => void muatAlamat()}
            onLanjut={() => setLangkah(2)}
          />
        ) : null}


        {langkah === 2 ? (
          <CheckoutStepPengiriman
            opsi={opsiKirim}
            memuat={sedangHitung}
            belumDihitung={alamat.idCoreKelurahanKirim == null && !sedangHitung}
            beratGram={berat}
            terpilih={terpilih}
            onPilih={setTerpilih}
            onLanjut={() => setLangkah(3)}
            onKembali={() => setLangkah(1)}
          />
        ) : null}

        {langkah === 3 ? (
          <CheckoutStepKonfirmasi
            item={item}
            metodeBayar={metodeBayar}
            onMetodeBayar={(m) => {
              setMetodeBayar(m);
              if (m === "GATEWAY") setPoinDitukar(0);
            }}
            channels={channels}
            idPgwChannel={idPgwChannel}
            onIdPgwChannel={setIdPgwChannel}
            poinDitukar={poinDitukar}
            onPoinDitukar={setPoinDitukar}
            catatan={catatan}
            onCatatan={setCatatan}
            total={totalPratinjau}
            sedangProses={sedangProses}
            onSubmit={() => void submit()}
            onKembali={() => setLangkah(2)}
          />
        ) : null}
      </div>

      <CheckoutRingkasan
        item={item}
        subtotal={subtotal}
        diskonKupon={diskonKupon}
        ongkir={ongkirTerpilih}
        beratGram={berat}
        biayaLayanan={0}
        poinDitukar={metodeBayar === "TRANSFER_MANUAL" ? poinDitukar : 0}
        total={totalPratinjau}
      />
    </div>
  );
}
