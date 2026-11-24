"use client";

/**
 * Form masuk member — auth CORE (username = email member). Aksi via
 * useAuthAksi; redirect `lanjut` dari query param.
 */

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuthAksi } from "@/modules/shop/hooks/auth-aksi-hooks";

export function FormMasuk() {
  const params = useSearchParams();
  const lanjut = params.get("lanjut") ?? undefined;
  const { masuk, sedangProses } = useAuthAksi();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void masuk(username.trim(), password, lanjut);
      }}
    >
      <div>
        <label htmlFor="masuk-username" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
          Email / Username
        </label>
        <Input
          id="masuk-username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="nama@email.com"
          autoComplete="username"
          required
        />
      </div>
      <div>
        <label htmlFor="masuk-sandi" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
          Sandi
        </label>
        <Input
          id="masuk-sandi"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          autoComplete="current-password"
          required
        />
      </div>

      <div className="flex justify-end">
        <Link href="/lupa-sandi" className="text-xs font-bold text-brand-700 hover:underline">
          Lupa sandi?
        </Link>
      </div>

      <Button type="submit" ukuran="lg" memuat={sedangProses} className="w-full">
        Masuk
      </Button>

      <p className="text-center text-sm text-slate-500">
        Belum punya akun?{" "}
        <Link href="/daftar" className="font-bold text-brand-700 hover:underline">
          Daftar member
        </Link>
      </p>
    </form>
  );
}
