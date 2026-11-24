"use client";

/**
 * HierarchicalSelect — Select (ui kit shadcn) yang menampilkan opsi
 * BER-HIERARKI sebagai tree: anak ter-indentasi di bawah induknya dengan
 * glyph `└` (pola sama dengan tabel kategori/storage). Komposisi di atas
 * primitif Select — BUKAN primitif baru.
 *
 * Konteks data: relasi parent-child (storage gudang→area→rak→bin, kategori
 * induk→sub). Semantik nilai TIDAK berubah — yang berubah hanya cara opsi
 * tampil; pemilihan tetap mengirim `id` node.
 */
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface TreeNodeOption {
  id: string;
  label: string;
  /** Node induk — null/undefined = akar. */
  parentId?: string | null;
  /** Hint sekunder (mis. kode) — tampil mono redup sebelum label. */
  hint?: string;
  disabled?: boolean;
}

export interface FlatTreeOption extends TreeNodeOption {
  depth: number;
}

/**
 * Ratakan node ber-parent menjadi barisan tree (induk → anak-anaknya,
 * saudara urut label). Node yatim (induk tak ada) diletakkan paling bawah
 * depth 0 agar tidak lenyap. Anti-siklus (sibling visited guard).
 */
export function flattenTreeOptions(items: TreeNodeOption[]): FlatTreeOption[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const childrenOf = new Map<string, TreeNodeOption[]>();
  const roots: TreeNodeOption[] = [];
  const orphans: TreeNodeOption[] = [];
  for (const item of items) {
    if (!item.parentId || !byId.has(item.parentId)) {
      if (item.parentId) orphans.push(item);
      else roots.push(item);
      continue;
    }
    const arr = childrenOf.get(item.parentId) ?? [];
    arr.push(item);
    childrenOf.set(item.parentId, arr);
  }
  const byLabel = (a: TreeNodeOption, b: TreeNodeOption) =>
    a.label.localeCompare(b.label, "id", { numeric: true });
  roots.sort(byLabel);
  for (const arr of childrenOf.values()) arr.sort(byLabel);
  orphans.sort(byLabel);

  const out: FlatTreeOption[] = [];
  const walk = (node: TreeNodeOption, depth: number, seen: Set<string>) => {
    if (seen.has(node.id)) return;
    seen.add(node.id);
    out.push({ ...node, depth });
    for (const child of childrenOf.get(node.id) ?? [])
      walk(child, depth + 1, seen);
  };
  const seen = new Set<string>();
  for (const root of roots) walk(root, 0, seen);
  for (const o of orphans) walk(o, 0, seen);
  return out;
}

export interface HierarchicalSelectProps {
  /** Node mentah (boleh tak berurut) — diratakan jadi tree saat render. */
  options: TreeNodeOption[];
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  /** Opsi "tanpa pilihan" — value yang dikirim `onNoneValue` (default ""). */
  noneLabel?: string;
  onNoneValue?: string;
  disabled?: boolean;
  emptyLabel?: string;
  className?: string;
  ariaLabel?: string;
}

export function HierarchicalSelect({
  options,
  value,
  onValueChange,
  placeholder = "Pilih…",
  noneLabel,
  onNoneValue = "",
  disabled,
  emptyLabel,
  className,
  ariaLabel,
}: HierarchicalSelectProps) {
  const flat = flattenTreeOptions(options);
  const noneKey = "__none__";
  return (
    <Select
      value={value === onNoneValue || value === "" ? noneKey : value}
      onValueChange={(v) => onValueChange(v === noneKey ? onNoneValue : v)}
      disabled={disabled}
    >
      <SelectTrigger className={cn("w-full", className)} aria-label={ariaLabel}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {noneLabel && <SelectItem value={noneKey}>{noneLabel}</SelectItem>}
        {flat.length === 0 && !noneLabel && (
          <div className="px-3 py-2 text-xs text-muted-foreground">
            {emptyLabel ?? "Tidak ada pilihan"}
          </div>
        )}
        {flat.map((opt) => (
          <SelectItem
            key={opt.id}
            value={opt.id}
            disabled={opt.disabled}
            style={{ paddingLeft: `${12 + opt.depth * 18}px` }}
          >
            <span className="flex min-w-0 items-baseline gap-1.5">
              {opt.depth > 0 && (
                <span aria-hidden className="text-muted-foreground">
                  └
                </span>
              )}
              {opt.hint && (
                <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                  {opt.hint}
                </span>
              )}
              <span className="truncate">{opt.label}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
