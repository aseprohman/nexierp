"use client";

/**
 * Kontrol list server-side modul INV — pola live-tabel-server:
 * search debounce 300 ms, sort per kolom (toggle arah), state halaman
 * turunan dari fingerprint filter (`useServerPage` — ganti filter kembali
 * ke halaman 1 tanpa setState di effect), clamp halaman di pemanggil.
 */
import { ArrowUpDown } from "@/components/icons";
import {
  TableHead,
} from "@/components/ui/table";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useServerPage } from "@/hooks/use-server-page";
import { cn } from "@/lib/utils";
import { useState } from "react";

export function useListControls(defaultStatus = "all") {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(defaultStatus);
  const [sort, setSort] = useState<string>("-createdAt");

  const debouncedSearch = useDebouncedValue(search, 300);
  const pageKey = `${debouncedSearch}|${sort}|${status}`;
  const { requestedPage, setPage } = useServerPage(pageKey);

  const toggleSort = (field: string) =>
    setSort((cur) => (cur === field ? `-${field}` : field));

  return {
    search,
    setSearch,
    debouncedSearch,
    status,
    setStatus,
    sort,
    toggleSort,
    pageKey,
    requestedPage,
    setPage,
  };
}

/** Header kolom sortable — klik toggle arah, indikator ▲/▼ + aria-label. */
export function SortableHead(props: {
  field: string;
  sort: string;
  onToggle: (field: string) => void;
  children: React.ReactNode;
  className?: string;
}) {
  const active = props.sort.replace("-", "") === props.field;
  const desc = props.sort.startsWith("-");
  return (
    <TableHead className={props.className}>
      <button
        type="button"
        aria-label={`Urutkan ${props.field} ${active && desc ? "menurun" : "menaik"}`}
        onClick={() => props.onToggle(props.field)}
        className={cn(
          "inline-flex items-center gap-1 hover:text-foreground",
          active ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {props.children}
        <ArrowUpDown className="size-3" aria-hidden />
        {active && <span className="text-[10px]">{desc ? "▼" : "▲"}</span>}
      </button>
    </TableHead>
  );
}
