"use client";

import * as React from "react";
import { Check, ChevronDown, LoadingSpinner, Search, X } from "@/components/icons";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * Combobox editable — pengganti Select ketika daftar opsi panjang: trigger
 * seperti Select, tapi popover berisi kotak pencarian yang menyaring opsi
 * (ketik untuk mencari), navigasi ↑ ↓ Enter Esc, dan opsi terpilih bertanda.
 *
 * Drop-in ala Select: `<Combobox options value onValueChange placeholder />`
 * — `value` dikosongkan (`""`) lewat tombol hapus bila `clearable`.
 *
 * Dua mode data:
 *  - STATIS (default): `options` penuh dari pemanggil; pencarian menyaring
 *    lokal (filter klien).
 *  - SERVER (lazy load): `muatOpsi(query)` dipanggil saat popover dibuka
 *    (query "") dan di-debounce saat mengetik — hasil server OTORITATIF
 *    (filter klien dimatikan). `muatLagi(query, opsiSaatIni)` opsional untuk
 *    pagination: dipicu otomatis saat listbox di-scroll ke dasar; return
 *    array kosong berarti habis. Label trigger tetap tampil walau opsi
 *    terpilih tak ada di halaman aktif (pilihan terakhir diingat); pemanggil
 *    juga boleh mengirim `options` berisi item awal agar label terisi saat
 *    value di-set dari luar.
 *
 * `onValueChange(value, option?)` — argumen kedua opsional (backward
 * compatible): opsi yang dipilih, berguna di mode server agar pemanggil
 * mendapat label/objek tanpa fetch ulang.
 */

export interface ComboboxOption {
  value: string;
  label: string;
  /** Teks kecil di bawah label (opsional). */
  hint?: string;
  /** true = header grup non-pilih (ditampilkan hanya saat pencarian kosong). */
  disabled?: boolean;
  /** Level indentasi (px = indent × 14) — utk opsi bertingkat. */
  indent?: number;
}

interface ComboboxProps {
  options: ComboboxOption[];
  value?: string;
  onValueChange?: (value: string, option?: ComboboxOption) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  /** Tampilkan tombol kosongkan di trigger (onValueChange dipanggil dengan ""). */
  clearable?: boolean;
  className?: string;
  contentClassName?: string;
  align?: "start" | "center" | "end";
  /**
   * Opsi TERPILIH yang diketahui pemanggil saat value prefill dari data
   * (mode ubah) — menjaga label trigger sebelum daftar server termuat;
   * nilai bisa jadi tidak ada di halaman pertama list server. Hanya
   * dipakai bila `opsiAwal.value === value`.
   */
  opsiAwal?: ComboboxOption | null;
  /**
   * Loader opsi SERVER (lazy) — dipanggil saat popover dibuka & di-debounce
   * saat query berubah; filter klien dimatikan (server otoritatif).
   */
  muatOpsi?: (query: string) => Promise<ComboboxOption[]>;
  /**
   * Muat halaman berikutnya (pagination) — dipicu scroll listbox ke dasar;
   * return opsi TAMBAHAN (array kosong = habis). Hanya aktif bersama
   * `muatOpsi`.
   */
  muatLagi?: (
    query: string,
    opsiSaatIni: ComboboxOption[],
  ) => Promise<ComboboxOption[]>;
  /** Jeda debounce server search (ms) — default 300. */
  debounceMs?: number;
  /** Teks baris memuat di listbox — default "Memuat…". */
  memuatTeks?: string;
}

export function Combobox({
  options,
  value,
  onValueChange,
  placeholder = "Pilih…",
  searchPlaceholder = "Cari…",
  emptyText = "Tidak ada opsi yang cocok.",
  disabled,
  clearable = false,
  className,
  contentClassName,
  align = "start",
  opsiAwal = null,
  muatOpsi,
  muatLagi,
  debounceMs = 300,
  memuatTeks = "Memuat…",
}: ComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const activeRef = React.useRef<HTMLButtonElement | null>(null);

  /* ---- Mode server (lazy load) ------------------------------------ */
  const serverMode = !!muatOpsi;
  const [opsiServer, setOpsiServer] = React.useState<ComboboxOption[]>([]);
  const [memuat, setMemuat] = React.useState(false);
  const [memuatLagi, setMemuatLagi] = React.useState(false);
  const [galat, setGalat] = React.useState<string | null>(null);
  /** Pilihan terakhir — menjaga label trigger di mode server. */
  const [pilihan, setPilihan] = React.useState<ComboboxOption | null>(null);
  const seqRef = React.useRef(0);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const habisRef = React.useRef(false);

  const selected = options.find((o) => o.value === value);
  const pilihanTersimpan = pilihan && pilihan.value === value ? pilihan : null;
  const opsiAwalCocok = opsiAwal && opsiAwal.value === value ? opsiAwal : null;
  const adaPilihan = !!(selected ?? pilihanTersimpan ?? opsiAwalCocok);
  const labelTampil =
    selected?.label ?? pilihanTersimpan?.label ?? opsiAwalCocok?.label ?? placeholder;

  const q = query.trim().toLowerCase();
  const filtered = React.useMemo(() => {
    if (serverMode) return opsiServer; // server otoritatif — tanpa filter klien
    if (!q)
      return options;
    // Saat mencari, header grup disembunyikan — hasil tetap ter-indent.
    return options.filter(
      (o) =>
        !o.disabled &&
        (o.label.toLowerCase().includes(q) ||
          o.value.toLowerCase().includes(q) ||
          o.hint?.toLowerCase().includes(q)),
    );
  }, [serverMode, opsiServer, options, q]);

  // Indeks opsi yang BISA dipilih (header dilewati navigasi keyboard).
  const selectableIdx = filtered
    .map((o, i) => (o.disabled ? null : i))
    .filter((i): i is number => i !== null);

  /** Muat opsi dari server (seq guard — respons lama dibuang). */
  function jalankanMuat(kueri: string) {
    if (!muatOpsi) return;
    const seq = ++seqRef.current;
    setMemuat(true);
    setMemuatLagi(false);
    muatOpsi(kueri)
      .then((hasil) => {
        if (seqRef.current !== seq) return;
        habisRef.current = false;
        setOpsiServer(hasil);
        setGalat(null);
        setMemuat(false);
      })
      .catch((e: Error) => {
        if (seqRef.current !== seq) return;
        setGalat(e.message);
        setMemuat(false);
      });
  }

  /** Muat halaman berikutnya (scroll listbox ke dasar; dedupe by value). */
  function jalankanMuatLagi() {
    if (!muatLagi || memuat || memuatLagi || habisRef.current) return;
    const seq = seqRef.current; // search baru meng-increment → append dibuang
    setMemuatLagi(true);
    muatLagi(query, filtered)
      .then((tambahan) => {
        if (seqRef.current !== seq) return;
        if (tambahan.length === 0) {
          habisRef.current = true;
          return;
        }
        setOpsiServer((prev) => {
          const ada = new Set(prev.map((o) => o.value));
          return [...prev, ...tambahan.filter((o) => !ada.has(o.value))];
        });
      })
      .catch(() => {
        // diam — pengguna bisa scroll lagi untuk mencoba ulang
      })
      .finally(() => {
        if (seqRef.current === seq) setMemuatLagi(false);
      });
  }

  // Debounce timer dibersihkan saat unmount.
  React.useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  React.useEffect(() => {
    // jaga opsi aktif tetap terlihat saat navigasi keyboard
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setQuery("");
      setActive(0);
      if (serverMode) {
        habisRef.current = false;
        setGalat(null);
        if (timerRef.current) clearTimeout(timerRef.current);
        jalankanMuat("");
      }
    }
  }

  function pick(option: ComboboxOption) {
    onValueChange?.(option.value, option);
    setPilihan(option);
    setOpen(false);
  }

  function moveTo(dir: 1 | -1) {
    const pos = selectableIdx.indexOf(active);
    const next =
      dir === 1
        ? selectableIdx.find((i) => i > active)
        : [...selectableIdx].reverse().find((i) => i < active);
    setActive(next ?? selectableIdx[dir === 1 ? 0 : selectableIdx.length - 1] ?? pos ?? 0);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveTo(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveTo(-1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const option = filtered[active];
      if (option && !option.disabled) pick(option);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  function ubahQuery(next: string) {
    setQuery(next);
    setActive(0);
    if (serverMode) {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => jalankanMuat(next), debounceMs);
    }
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            "border-input data-[placeholder]:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 flex w-full items-center justify-between gap-2 rounded-md border bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs transition-[color,box-shadow] outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer",
            className,
          )}
        >
          <span
            className={cn("truncate", !adaPilihan && "text-muted-foreground")}
          >
            {labelTampil}
          </span>
          <span className="flex items-center gap-1">
            {clearable && adaPilihan && (
              <span
                role="button"
                tabIndex={-1}
                aria-label="Kosongkan pilihan"
                className="rounded-sm p-0.5 hover:bg-muted"
                onClick={(event) => {
                  event.stopPropagation();
                  setPilihan(null);
                  onValueChange?.("");
                }}
              >
                <X className="size-3.5 opacity-60" />
              </span>
            )}
            <ChevronDown className="size-4 shrink-0 opacity-50" />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align={align}
        className={cn("p-0", contentClassName)}
        style={{ width: "var(--radix-popover-trigger-width)" }}
      >
        <div className="relative border-b">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            autoFocus
            value={query}
            onChange={(e) => ubahQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={searchPlaceholder}
            className="h-9 w-full bg-transparent pl-8 pr-3 text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <div
          role="listbox"
          className="max-h-64 overflow-y-auto p-1"
          onScroll={(e) => {
            const el = e.currentTarget;
            if (el.scrollTop + el.clientHeight >= el.scrollHeight - 8)
              jalankanMuatLagi();
          }}
        >
          {galat && filtered.length === 0 ? (
            <p className="py-6 text-center text-sm text-destructive">{galat}</p>
          ) : filtered.length === 0 ? (
            <p className="flex items-center justify-center gap-2 py-6 text-center text-sm text-muted-foreground">
              {memuat && (
                <LoadingSpinner className="size-4 animate-spin" aria-hidden />
              )}
              {memuat ? memuatTeks : emptyText}
            </p>
          ) : (
            <>
              {filtered.map((option, index) =>
                option.disabled ? (
                  <div
                    key={option.value}
                    className="mt-1 border-t px-2 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase first:mt-0 first:border-t-0 first:pt-1"
                  >
                    {option.label}
                  </div>
                ) : (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={option.value === value}
                    ref={index === active ? activeRef : undefined}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => pick(option)}
                    className={cn(
                      "flex w-full items-start gap-2 rounded-sm py-1.5 pr-2 text-left text-sm",
                      index === active && "bg-accent text-accent-foreground",
                      option.value === value && "font-medium",
                    )}
                    style={{ paddingLeft: 8 + (option.indent ?? 0) * 14 }}
                  >
                    <Check
                      className={cn(
                        "mt-0.5 size-4 shrink-0",
                        option.value === value ? "opacity-100" : "opacity-0",
                      )}
                    />
                    <span className="min-w-0">
                      <span className="block truncate">{option.label}</span>
                      {option.hint && (
                        <span className="block truncate text-xs text-muted-foreground">
                          {option.hint}
                        </span>
                      )}
                    </span>
                  </button>
                ),
              )}
              {(memuatLagi || (memuat && serverMode)) && (
                <p className="flex items-center justify-center gap-2 py-2 text-center text-xs text-muted-foreground">
                  <LoadingSpinner className="size-3.5 animate-spin" aria-hidden />
                  {memuatLagi ? `Memuat lagi…` : memuatTeks}
                </p>
              )}
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
