"use client";

/**
 * Form profil member — nama & telepon (email readonly). PATCH /ecom/me/profil
 * via hook aksi (version optimistic). Isian di-init dari member lewat KEY
 * remount (tanpa setState di effect).
 */

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMember } from "@/modules/shop/hooks/member-hooks";
import { useProfilAksi } from "@/modules/shop/hooks/member-aksi-hooks";
import type { EcomMemberMeView } from "@nexierp/schemas";

export function ProfilForm() {
  const { member } = useMember();

  if (!member) {
    return <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-400">Memuat profil…</p>;
  }

  return <ProfilFormIsi key={member.id} member={member} />;
}

/** Isi form — di-mount saat member tersedia (init state dari props). */
function ProfilFormIsi({ member }: { member: EcomMemberMeView }) {
  const { simpan, sedangSimpan } = useProfilAksi();
  const [nama, setNama] = useState(member.nama);
  const [telepon, setTelepon] = useState(member.telepon ?? "");

  return (
    <form
      className="max-w-md space-y-4 rounded-2xl bg-white p-5 ring-1 ring-slate-200"
      onSubmit={(e) => {
        e.preventDefault();
        void simpan({
          version: member.version,
          nama: nama.trim(),
          telepon: telepon.trim() || null,
        });
      }}
    >
      <div>
        <label htmlFor="prof-email" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
          Email (tidak dapat diubah)
        </label>
        <Input id="prof-email" value={member.email} disabled />
      </div>
      <div>
        <label htmlFor="prof-nama" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
          Nama lengkap
        </label>
        <Input
          id="prof-nama"
          value={nama}
          onChange={(e) => setNama(e.target.value)}
          required
        />
      </div>
      <div>
        <label htmlFor="prof-telepon" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
          Telepon
        </label>
        <Input
          id="prof-telepon"
          value={telepon}
          onChange={(e) => setTelepon(e.target.value)}
          inputMode="tel"
          placeholder="08xxxxxxxxxx"
        />
      </div>
      <Button type="submit" memuat={sedangSimpan} disabled={!nama.trim()}>
        Simpan profil
      </Button>
    </form>
  );
}
