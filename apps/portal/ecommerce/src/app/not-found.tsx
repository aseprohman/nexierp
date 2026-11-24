import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-slate-100 px-4">
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <p className="text-6xl font-black text-brand-700">404</p>
        <h1 className="text-lg font-extrabold text-slate-900">
          Halaman tidak ditemukan
        </h1>
        <p className="max-w-sm text-sm text-slate-500">
          Halaman yang kamu cari mungkin sudah dipindah atau tidak pernah ada.
        </p>
        <Link
          href="/"
          className="rounded-full bg-brand-600 px-6 py-3 text-sm font-bold text-white shadow-md transition hover:bg-brand-700"
        >
          Kembali ke beranda
        </Link>
      </div>
    </main>
  );
}
