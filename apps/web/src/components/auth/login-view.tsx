"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  Eye,
  EyeOff,
  LoadingSpinner,
  LockKeyhole,
  UserRound,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandLogo } from "@/components/brand-logo";
import { LoginBrandPanel } from "@/components/auth/login-brand-panel";
import { useAuthStore } from "@/stores/auth-store";
import { loginSchema, type LoginInput as LoginValues } from "@nexierp/schemas";

/** Halaman login NexiERP — panel kiri branding (LoginBrandPanel), panel kanan form. */
export function LoginView() {
  const router = useRouter();
  const login = useAuthStore((s) => s.login);
  const user = useAuthStore((s) => s.user);
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: "", password: "" },
  });

  /** Kredensial demo — isi form sekali klik (dev/demo environment). */
  const fillDemo = () => {
    setValue("username", "admin", { shouldValidate: true });
    setValue("password", "admin123", { shouldValidate: true });
  };

  useEffect(() => {
    if (user) router.replace("/");
  }, [user, router]);

  const onSubmit = async (values: LoginValues) => {
    const result = await login(values.username, values.password);
    if (!result.ok) {
      toast.error("Login gagal", { description: result.message });
      return;
    }
    const found = useAuthStore.getState().user;
    toast.success(`Selamat datang, ${found?.name ?? values.username}!`, {
      description:
        found && found.roles.length > 1
          ? `Multi-role: ${found.roles.map((r) => r.label).join(" + ")}`
          : "Anda berhasil masuk ke NexiERP.",
    });
    router.replace("/");
  };

  return (
    <div className="flex min-h-svh flex-col lg:flex-row">
      {/* Panel kiri — branding + showcase modul */}
      <LoginBrandPanel />

      {/* Panel kanan — form login */}
      <div className="flex flex-1 items-center justify-center bg-background px-6 py-10">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="w-full max-w-md"
        >
          {/* Branding aplikasi di atas form — komponen BrandLogo, gaya sama dengan gate modul */}
          <div className="flex justify-center">
            <BrandLogo size="lg" />
          </div>
          {/* Badge status proyek — di bawah logo & wordmark NexiERP, di atas form */}
          <div className="mt-3 mb-8 flex justify-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-300/80 bg-amber-100 px-3.5 py-1 text-[11px] font-semibold uppercase tracking-widest text-amber-800 shadow-sm">
              <span className="relative flex size-1.5" aria-hidden>
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-amber-400 opacity-75" />
                <span className="relative inline-flex size-1.5 rounded-full bg-amber-500" />
              </span>
              Under Development Project
            </span>
          </div>

          <div className="rounded-2xl border border-border/60 bg-gradient-to-b from-white to-slate-200 p-8 shadow-xl shadow-black/5">
            <div className="mb-6">
              <h2 className="text-2xl font-bold tracking-tight">
                Masuk ke akun Anda
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Gunakan kredensial perusahaan Anda untuk melanjutkan.
              </p>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor="username">Username</Label>
                <div className="relative">
                  <UserRound className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="username"
                    placeholder="Masukkan username"
                    autoComplete="username"
                    className="h-11 rounded-lg bg-background pl-10 shadow-xs placeholder:text-slate-400 focus-visible:border-primary focus-visible:ring-primary/20"
                    {...register("username")}
                  />
                </div>
                {errors.username && (
                  <p className="text-xs text-destructive">
                    {errors.username.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  <button
                    type="button"
                    onClick={() =>
                      toast.info("Lupa password?", {
                        description:
                          "Hubungi administrator perusahaan Anda untuk mereset password melalui modul System & Authorization.",
                      })
                    }
                    className="cursor-pointer text-xs font-medium text-primary hover:underline"
                  >
                    Lupa password?
                  </button>
                </div>
                <div className="relative">
                  <LockKeyhole className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    className="h-11 rounded-lg bg-background px-10 shadow-xs placeholder:text-slate-400 focus-visible:border-primary focus-visible:ring-primary/20"
                    {...register("password")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute top-1/2 right-3.5 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                    aria-label={
                      showPassword
                        ? "Sembunyikan password"
                        : "Tampilkan password"
                    }
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </button>
                </div>
                {errors.password && (
                  <p className="text-xs text-destructive">
                    {errors.password.message}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                className="h-11 w-full cursor-pointer text-sm font-semibold"
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <LoadingSpinner className="size-4 animate-spin" />{" "}
                    Memproses…
                  </>
                ) : (
                  "Masuk"
                )}
              </Button>

              {/* Info kredensial demo — hapus blok ini sebelum produksi */}
              <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed bg-muted/40 px-3 py-2.5 text-xs">
                <div className="min-w-0">
                  <p className="font-medium text-foreground">Akun demo</p>
                  <p className="truncate text-muted-foreground">
                    <span className="font-mono">admin</span> /{" "}
                    <span className="font-mono">admin123</span>
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    fillDemo();
                    toast.info("Kredensial demo terisi — tekan Masuk.");
                  }}
                >
                  Gunakan
                </Button>
              </div>
            </form>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
