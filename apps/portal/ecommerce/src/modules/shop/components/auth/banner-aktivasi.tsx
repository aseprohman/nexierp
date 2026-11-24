"use client";

/**
 * Banner info pasca-registrasi di halaman masuk (?daftar=1) — tautan
 * aktivasi telah dikirim ke email + aksi kirim ulang. Tidak tampil tanpa
 * query; wiring toast/error tetap di hook aksi.
 */

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { MailCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuthAksi } from "@/modules/shop/hooks/auth-aksi-hooks";

export function BannerAktivasi() {
  const params = useSearchParams();
  const { kirimUlangAktivasi, sedangProses } = useAuthAksi();
  const emailDaftar = params.get("email") ?? "";
  const [bukaForm, setBukaForm] = useState(false);
  const [email, setEmail] = useState(emailDaftar);
  const [terkirim, setTerkirim] = useState(false);

  if (params.get("daftar") !== "1") return null;

  return (
    <div className="mb-5 rounded-xl bg-emerald-50 p-4 ring-1 ring-emerald-100">
      <div className="flex items-start gap-3">
        <MailCheck className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-hidden />
        <div className="text-sm">
          <p className="font-extrabold text-emerald-900">Registrasi berhasil!</p>
          <p className="mt-0.5 text-emerald-800">
            Kami mengirim tautan aktivasi ke{" "}
            <strong>{emailDaftar || "email Anda"}</strong> — tautan berlaku 24
            jam. Buka tautan tersebut untuk mengaktifkan akun sebelum masuk.
          </p>
          {!terkirim ? (
            bukaForm ? (
              <form
                className="mt-3 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!email.trim()) return;
                  void kirimUlangAktivasi(email.trim()).then((ok) => {
                    if (ok) setTerkirim(true);
                  });
                }}
              >
                <Input
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  type="email"
                  placeholder="nama@email.com"
                  aria-label="Email untuk kirim ulang tautan aktivasi"
                  required
                  className="bg-white"
                />
                <Button type="submit" varian="sekunder" ukuran="sm" memuat={sedangProses}>
                  Kirim ulang
                </Button>
              </form>
            ) : (
              <button
                type="button"
                className="mt-2 text-xs font-bold text-emerald-700 underline underline-offset-2 hover:text-emerald-900"
                onClick={() => setBukaForm(true)}
              >
                Tidak menerima email? Kirim ulang tautan
              </button>
            )
          ) : (
            <p className="mt-2 text-xs font-bold text-emerald-700">
              Permintaan kirim ulang diterima — periksa kotak masuk (dan folder
              spam) email Anda.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
