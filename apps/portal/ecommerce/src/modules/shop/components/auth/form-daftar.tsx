"use client";

/**
 * Form daftar member — POST /auth/register core (payload ecomMemberDaftar-
 * Schema). Akun dibuat NONAKTIF + tautan aktivasi dikirim ke email (ddl/81);
 * masuk dibuka setelah tautan diklik. Hook aksi menangani alur & toast;
 * komponen UI murni.
 */

import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuthAksi } from "@/modules/shop/hooks/auth-aksi-hooks";

export function FormDaftar() {
  const { daftar, sedangProses } = useAuthAksi();
  const [email, setEmail] = useState("");
  const [nama, setNama] = useState("");
  const [telepon, setTelepon] = useState("");
  const [sandi, setSandi] = useState("");
  const [ulangi, setUlangi] = useState("");

  const kirim = () => {
    if (sandi !== ulangi) return; // tombol disabled saat beda — guard ganda
    void daftar({ email: email.trim(), nama: nama.trim(), telepon: telepon.trim() || null, sandi });
  };

  const beda = ulangi.length > 0 && sandi !== ulangi;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!beda) kirim();
      }}
    >
      <div>
        <label htmlFor="daftar-nama" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
          Nama Lengkap
        </label>
        <Input
          id="daftar-nama"
          value={nama}
          onChange={(e) => setNama(e.target.value)}
          placeholder="Budi Santoso"
          required
        />
      </div>
      <div>
        <label htmlFor="daftar-email" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
          Email
        </label>
        <Input
          id="daftar-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="nama@email.com"
          autoComplete="email"
          required
        />
      </div>
      <div>
        <label htmlFor="daftar-telepon" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
          Telepon (opsional)
        </label>
        <Input
          id="daftar-telepon"
          value={telepon}
          onChange={(e) => setTelepon(e.target.value)}
          placeholder="08xxxxxxxxxx"
          inputMode="tel"
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="daftar-sandi" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
            Sandi (min. 8)
          </label>
          <Input
            id="daftar-sandi"
            type="password"
            value={sandi}
            onChange={(e) => setSandi(e.target.value)}
            placeholder="••••••••"
            minLength={8}
            autoComplete="new-password"
            required
          />
        </div>
        <div>
          <label htmlFor="daftar-ulangi" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
            Ulangi Sandi
          </label>
          <Input
            id="daftar-ulangi"
            type="password"
            value={ulangi}
            onChange={(e) => setUlangi(e.target.value)}
            placeholder="••••••••"
            autoComplete="new-password"
            required
          />
          {beda ? (
            <p className="mt-1 text-[11px] font-bold text-rose-600">Konfirmasi sandi tidak sama.</p>
          ) : null}
        </div>
      </div>

      <Button type="submit" ukuran="lg" memuat={sedangProses} disabled={beda} className="w-full">
        Buat Akun Member
      </Button>

      <p className="text-xs leading-relaxed text-slate-500">
        Setelah mendaftar, kami mengirim tautan aktivasi ke email Anda — akun
        bisa dipakai setelah tautan tersebut dibuka.
      </p>

      <p className="text-center text-sm text-slate-500">
        Sudah punya akun?{" "}
        <Link href="/masuk" className="font-bold text-brand-700 hover:underline">
          Masuk
        </Link>
      </p>
    </form>
  );
}
