"use client";

/**
 * Toolbar list modul INV — baris kontrol di atas tabel: search debounce
 * (nilai masuk state, debounce pemanggil), select filter sederhana, dan
 * label jumlah data dari `meta.total` server.
 */
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TableSearch } from "@/components/shared/page-size-select";

export interface FilterSelect {
  value: string;
  onValueChange: (v: string) => void;
  options: { v: string; label: string }[];
  className?: string;
}

export function ListControlsRow(props: {
  search: string;
  onSearch: (v: string) => void;
  searchPlaceholder: string;
  filters?: FilterSelect[];
  total?: number;
  labelUnit?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <TableSearch
        value={props.search}
        onChange={props.onSearch}
        placeholder={props.searchPlaceholder}
      />
      {props.filters?.map((f, i) => (
        <Select key={i} value={f.value} onValueChange={f.onValueChange}>
          <SelectTrigger className={f.className ?? "w-52"}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {f.options.map((o) => (
              <SelectItem key={o.v} value={o.v}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
      {props.children}
      {props.total !== undefined && (
        <span className="text-sm text-muted-foreground">
          {props.total} {props.labelUnit ?? "data"}
        </span>
      )}
    </div>
  );
}
