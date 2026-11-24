"use client";

/**
 * Form reset sandi — POST /auth/reset-password core ({token, sandiBaru}).
 * Token dibawa dari query (?token=...) atau diisi manual.
 */

import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuthAksi } from "@/modules/shop/hooks/auth-aksi-hooks";

export function FormResetSandi() {
  const params = useSearchParams();
  const { resetSandi, sedangProses } = useAuthAksi();
  const [token, setToken] = useState(params.get("token") ?? "");
  const [sandiBaru, setSandiBaru] = useState("");
  const [ulangi, setUlangi] = useState("");
  const [sukses, setSukses] = useState(false);

  const beda = ulangi.length > 0 && sandiBaru !== ulangi;

  if (sukses) {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <p className="text-sm font-extrabold text-emerald-700">
          Sandi berhasil diubah.
        </p>
        <a href="/masuk" className="text-sm font-bold text-brand-700 hover:underline">
          Masuk dengan sandi baru →
        </a>
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (beda || !token.trim()) return;
        void resetSandi(token.trim(), sandiBaru).then((ok) => setSukses(ok));
      }}
    >
      <div>
        <label htmlFor="reset-token" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
          Token Reset
        </label>
        <Input
          id="reset-token"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="Dari tautan email"
          required
        />
      </div>
      <div>
        <label htmlFor="reset-sandi" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
          Sandi Baru (min. 8)
        </label>
        <Input
          id="reset-sandi"
          type="password"
          value={sandiBaru}
          onChange={(e) => setSandiBaru(e.target.value)}
          placeholder="••••••••"
          minLength={8}
          autoComplete="new-password"
          required
        />
      </div>
      <div>
        <label htmlFor="reset-ulangi" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
          Ulangi Sandi Baru
        </label>
        <Input
          id="reset-ulangi"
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

      <Button type="submit" ukuran="lg" memuat={sedangProses} disabled={beda} className="w-full">
        Ubah Sandi
      </Button>
    </form>
  );
}
