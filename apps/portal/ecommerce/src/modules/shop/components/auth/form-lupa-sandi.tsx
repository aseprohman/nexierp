"use client";

/**
 * Form lupa sandi — POST /auth/forgot-password core ({email}). Sukses →
 * tampil arahan cek email.
 */

import Link from "next/link";
import { useState } from "react";
import { MailCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuthAksi } from "@/modules/shop/hooks/auth-aksi-hooks";

export function FormLupaSandi() {
  const { lupaSandi, sedangProses } = useAuthAksi();
  const [email, setEmail] = useState("");
  const [terkirim, setTerkirim] = useState(false);

  if (terkirim) {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
          <MailCheck className="size-7" aria-hidden />
        </span>
        <p className="text-sm font-extrabold text-slate-900">Periksa email Anda</p>
        <p className="max-w-xs text-sm text-slate-500">
          Tautan reset sandi telah dikirim ke{" "}
          <strong className="text-slate-700">{email}</strong>. Tautan berlaku
          terbatas — buka di perangkat ini untuk melanjutkan.
        </p>
        <Link href="/masuk" className="mt-2 text-sm font-bold text-brand-700 hover:underline">
          Kembali ke halaman masuk
        </Link>
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void lupaSandi(email.trim()).then((ok) => setTerkirim(ok));
      }}
    >
      <div>
        <label htmlFor="lupa-email" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
          Email Terdaftar
        </label>
        <Input
          id="lupa-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="nama@email.com"
          autoComplete="email"
          required
        />
        <p className="mt-2 text-xs text-slate-500">
          Kami akan mengirim tautan reset sandi ke email ini.
        </p>
      </div>

      <Button type="submit" ukuran="lg" memuat={sedangProses} className="w-full">
        Kirim Tautan Reset
      </Button>

      <p className="text-center text-sm text-slate-500">
        Sudah dapat token?{" "}
        <Link href="/reset-sandi" className="font-bold text-brand-700 hover:underline">
          Reset sekarang
        </Link>
      </p>
    </form>
  );
}
