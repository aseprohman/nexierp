"use client";

import * as React from "react";
import { format, isValid, parseISO } from "date-fns";
import { id as localeId } from "date-fns/locale";
import { CalendarClock, ChevronDown, X } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * Date+time picker — trigger berisi tanggal-jam terformat + popover berisi
 * Calendar dan segmen waktu (input `HH:mm`). Nilai berformat
 * `yyyy-MM-ddTHH:mm` (paritas `<Input type="datetime-local">`), dikosongkan
 * → `""` bila `clearable`. Waktu menit terpotong kelipatan 5 menit? — TIDAK:
 * nilai dipertahankan apa adanya; granularitas ditentukan pemakai.
 */

interface DateTimePickerProps {
  /** Nilai `yyyy-MM-ddTHH:mm` (string kosong = kosong). */
  value?: string;
  onValueChange?: (value: string) => void;
  /** Id trigger — asosiasi `<Label htmlFor>` dari form pemakai. */
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  /** Tampilkan tombol kosongkan. */
  clearable?: boolean;
  /** Nonaktifkan tanggal-jam sebelum sekarang (mis. untuk jadwal). */
  disablePast?: boolean;
  className?: string;
  contentClassName?: string;
  align?: "start" | "center" | "end";
}

/** Baca bagian "HH:mm" dari nilai datetime-local. */
function jamOf(value?: string): string {
  const m = /T(\d{2}:\d{2})/.exec(value ?? "");
  return m?.[1] ?? "09:00";
}

function parseValue(value?: string): Date | undefined {
  if (!value) return undefined;
  const parsed = parseISO(value);
  return isValid(parsed) ? parsed : undefined;
}

export function DateTimePicker({
  value,
  onValueChange,
  id,
  placeholder = "Pilih tanggal & jam…",
  disabled,
  clearable = false,
  disablePast = false,
  className,
  contentClassName,
  align = "start",
}: DateTimePickerProps) {
  const [open, setOpen] = React.useState(false);
  const selected = parseValue(value);
  // Jam menempel: sementara sebelum tanggal dipilih, lalu dari nilai form.
  const [jamSementara, setJamSementara] = React.useState("09:00");
  const jam = value ? jamOf(value) : jamSementara;

  /** Terbitkan nilai: tanggal terpilih + jam segmen (jam dipertahankan
   *  antar pemilihan tanggal; kosong → ""). */
  const terbitkan = (tanggal: Date | undefined, jamBaru?: string) => {
    if (!tanggal) {
      onValueChange?.("");
      return;
    }
    const j = jamBaru ?? jam;
    onValueChange?.(
      `${format(tanggal, "yyyy-MM-dd")}T${j}`,
    );
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            "border-input data-[placeholder]:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 flex w-full items-center justify-between gap-2 rounded-md border bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs transition-[color,box-shadow] outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer",
            className,
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            <CalendarClock className="size-4 shrink-0 opacity-50" />
            <span
              className={cn("truncate", !selected && "text-muted-foreground")}
            >
              {selected
                ? format(selected, "d MMM yyyy · HH:mm", { locale: localeId })
                : placeholder}
            </span>
          </span>
          <span className="flex items-center gap-1">
            {clearable && selected && (
              <span
                role="button"
                tabIndex={-1}
                aria-label="Kosongkan tanggal & jam"
                className="rounded-sm p-0.5 hover:bg-muted"
                onClick={(event) => {
                  event.stopPropagation();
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
        className={cn("w-auto p-0", contentClassName)}
      >
        <Calendar
          selected={selected}
          defaultMonth={selected}
          disabled={
            disablePast
              ? (day) => {
                  const akhirHari = new Date(day);
                  akhirHari.setHours(23, 59, 59, 999);
                  return akhirHari.getTime() < Date.now();
                }
              : undefined
          }
          onSelect={(day) => terbitkan(day)}
        />
        {/* Segmen waktu — jam menempel saat memilih tanggal; commit langsung
            per ubahan agar nilai form selalu sinkron tanpa tombol terap. */}
        <div className="flex items-center gap-2 border-t px-3 py-2">
          <label
            htmlFor={id ? `${id}-jam` : undefined}
            className="text-xs font-medium text-muted-foreground"
          >
            Jam
          </label>
          <input
            id={id ? `${id}-jam` : undefined}
            type="time"
            value={jam}
            disabled={disabled}
            onChange={(e) => {
              const j = e.target.value || "00:00";
              if (selected) terbitkan(selected, j);
              else setJamSementara(j); // belum ada tanggal — jam disimpan dulu
            }}
            className="h-8 rounded-md border bg-transparent px-2 text-sm tabular-nums shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
