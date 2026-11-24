"use client";

/**
 * Panel aktivasi akun — membawa token dari tautan email (?token=…) lalu
 * memanggil POST /auth/aktivasi SEKALI otomatis saat mount (wiring toast/
 * error tetap di hook aksi; komponen hanya pemicu + render status). Sukses →
 * arahkan masuk; gagal → arahan minta tautan baru (kirim ulang di /masuk).
 */

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Loader2, MailCheck, ShieldX } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useAuthAksi } from "@/modules/shop/hooks/auth-aksi-hooks";

type StatusAktivasi = "memproses" | "sukses" | "gagal";

export function PanelAktivasi() {
  const params = useSearchParams();
  const token = params.get("token")?.trim() ?? "";
  const { aktivasi, sedangProses } = useAuthAksi();
  const [status, setStatus] = useState<StatusAktivasi>(token ? "memproses" : "gagal");
  // Pemicu otomatis SEKALI per mount — tidak mengulang saat re-render.
  const sudahDijalankan = useRef(false);

  useEffect(() => {
    if (!token || sudahDijalankan.current) return;
    sudahDijalankan.current = true;
    void aktivasi(token).then((ok) => setStatus(ok ? "sukses" : "gagal"));
  }, [token, aktivasi]);

  if (status === "sukses") {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
          <MailCheck className="size-7" aria-hidden />
        </span>
        <p className="text-sm font-extrabold text-slate-900">Akun berhasil diaktivasi</p>
        <p className="max-w-xs text-sm text-slate-500">
          Akun Anda sudah aktif. Masuk dengan email dan sandi yang Anda daftarkan.
        </p>
        <Link href="/masuk" className="mt-2 text-sm font-bold text-brand-700 hover:underline">
          Masuk sekarang →
        </Link>
      </div>
    );
  }

  if (status === "memproses") {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <Loader2 className="size-7 animate-spin text-brand-700" aria-hidden />
        <p className="text-sm font-bold text-slate-500">Memproses aktivasi akun…</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3 py-6 text-center">
      <span className="grid size-14 place-items-center rounded-2xl bg-rose-50 text-rose-600">
        <ShieldX className="size-7" aria-hidden />
      </span>
      <p className="text-sm font-extrabold text-slate-900">
        {token ? "Aktivasi gagal" : "Tautan aktivasi tidak ditemukan"}
      </p>
      <p className="max-w-xs text-sm text-slate-500">
        {token
          ? "Tautan tidak valid, sudah terpakai, atau kedaluwarsa. Minta tautan baru melalui halaman masuk."
          : "Buka tautan aktivasi yang dikirim ke email Anda — tautan membawa token aktivasi."}
      </p>
      {token ? (
        <Button
          ukuran="sm"
          memuat={sedangProses}
          className="mt-1"
          onClick={() => {
            setStatus("memproses");
            void aktivasi(token).then((ok) => setStatus(ok ? "sukses" : "gagal"));
          }}
        >
          Coba lagi
        </Button>
      ) : null}
      <Link href="/masuk" className="mt-2 text-sm font-bold text-brand-700 hover:underline">
        Kembali ke halaman masuk
      </Link>
    </div>
  );
}
