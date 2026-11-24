import { ProfilForm } from "@/modules/shop/components/member/profil-form";

export const metadata = { title: "Profil Saya" };

export default function ProfilPage() {
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-black text-slate-900">Profil Saya</h1>
      <ProfilForm />
    </div>
  );
}
