"use client";

import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
  /** Tampilkan tombol kembali (ikon ArrowLeft) yang melompat ke halaman
   *  ini — pola halaman form/detail (entry bukan popup). */
  backHref?: string;
  labelKembali?: string;
}

export function PageHeader({
  title,
  description,
  actions,
  className,
  backHref,
  labelKembali = "Kembali",
}: PageHeaderProps) {
  const router = useRouter();
  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className={cn(
        "mb-6 flex flex-wrap items-end justify-between gap-3",
        className,
      )}
    >
      <div>
        {backHref && (
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2 mb-1 text-muted-foreground"
            onClick={() => router.push(backHref)}
          >
            <ArrowLeft className="size-4" /> {labelKembali}
          </Button>
        )}
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
          {title}
        </h1>
        {description && (
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </motion.div>
  );
}

export function ModeBadge() {
  return <Badge variant="info" />;
}
