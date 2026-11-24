import Image from "next/image";
import { cn } from "@/lib/utils";

/** Tanda tangan logo aplikasi (tanpa wordmark) — dipakai di splash & hero login. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <Image
      src="/images/brand-logo.png"
      alt=""
      aria-hidden
      width={96}
      height={85}
      priority
      className={cn("object-contain", className)}
    />
  );
}

/** Logo aplikasi NexiERP — dipakai di gate modul & halaman aplikasi. */
export function BrandLogo({
  size = "md",
  withWordmark = true,
  className,
}: {
  size?: "sm" | "md" | "lg";
  withWordmark?: boolean;
  className?: string;
}) {
  const boxSize =
    size === "lg" ? "size-16" : size === "sm" ? "size-8" : "size-10";
  const textSize =
    size === "lg" ? "text-4xl" : size === "sm" ? "text-sm" : "text-base";
  const taglineSize =
    size === "lg" ? "text-base" : size === "sm" ? "text-[10px]" : "text-xs";
  const stroke = size === "lg" ? "1px" : "0.6px";

  return (
    <span className={cn("flex items-center gap-[2px]", className)}>
      <BrandMark className={boxSize} />
      {withWordmark && (
        <span className="flex flex-col leading-tight">
          {/* Wordmark border huruf abu tua — gaya referensi branding (gate modul & panel login) */}
          <span
            aria-label="NexiERP"
            className={cn(
              "leading-none font-bold tracking-tight text-white drop-shadow-[0_2px_6px_rgba(30,64,175,0.35)]",
              textSize,
            )}
            style={{ WebkitTextStroke: `${stroke} rgb(55, 65, 81)` }}
          >
            <span aria-hidden>
              Nexi
              <span
                className="text-sky-300"
                style={{ WebkitTextStroke: `${stroke} rgb(55, 65, 81)` }}
              >
                ERP
              </span>
            </span>
          </span>
          <span className={cn("text-muted-foreground", taglineSize)}>
            Integrated Business Suite
          </span>
        </span>
      )}
    </span>
  );
}

/**
 * Wordmark dua warna — "Nexi" netral + "ERP" biru. Warna aksen menyesuaikan
 * konteks terang/gelap.
 */
export function BrandText({
  className,
  accentClassName,
}: {
  className?: string;
  accentClassName?: string;
}) {
  return (
    <span className={className}>
      Nexi
      <span className={accentClassName ?? "text-blue-600 dark:text-blue-400"}>
        ERP
      </span>
    </span>
  );
}
