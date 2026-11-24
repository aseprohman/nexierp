"use client";

import * as React from "react";
import {
  addMonths,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  startOfWeek,
} from "date-fns";
import { id as localeId } from "date-fns/locale";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Kalender bulanan (locale Indonesia, minggu mulai Senin) — dasar DatePicker.
 * API ringkas ala react-day-picker: `selected` + `onSelect`.
 * Prop `defaultMonth` hanya menentukan bulan awal tampil (ubah dari luar
 * memakai key remount).
 */

export interface CalendarProps {
  /** Tanggal terpilih. */
  selected?: Date;
  onSelect?: (date: Date | undefined) => void;
  /** Bulan awal tampil — default bulan dari `selected` / hari ini. */
  defaultMonth?: Date;
  /** Nonaktifkan tanggal tertentu (mis. tanggal lampau). */
  disabled?: (date: Date) => boolean;
  className?: string;
}

const WEEKDAY_LABELS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

export function Calendar({
  selected,
  onSelect,
  defaultMonth,
  disabled,
  className,
}: CalendarProps) {
  const [viewMonth, setViewMonth] = React.useState<Date>(
    () => defaultMonth ?? selected ?? new Date(),
  );

  const gridStart = startOfWeek(viewMonth, { weekStartsOn: 1 });
  const days = Array.from({ length: 42 }, (_, i) => {
    const day = new Date(gridStart);
    day.setDate(day.getDate() + i);
    return day;
  });

  return (
    <div className={cn("p-3", className)}>
      <div className="mb-2 flex items-center justify-between">
        <span className="flex items-center">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label="Tahun sebelumnya"
            onClick={() => setViewMonth(addMonths(viewMonth, -12))}
          >
            <ChevronsLeft className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label="Bulan sebelumnya"
            onClick={() => setViewMonth(addMonths(viewMonth, -1))}
          >
            <ChevronLeft className="size-4" />
          </Button>
        </span>
        <p className="text-sm font-semibold capitalize">
          {format(viewMonth, "MMMM yyyy", { locale: localeId })}
        </p>
        <span className="flex items-center">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label="Bulan berikutnya"
            onClick={() => setViewMonth(addMonths(viewMonth, 1))}
          >
            <ChevronRight className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label="Tahun berikutnya"
            onClick={() => setViewMonth(addMonths(viewMonth, 12))}
          >
            <ChevronsRight className="size-3.5" />
          </Button>
        </span>
      </div>

      <div className="grid grid-cols-7 gap-y-1">
        {WEEKDAY_LABELS.map((label) => (
          <p
            key={label}
            className="py-1 text-center text-[11px] font-medium text-muted-foreground"
          >
            {label}
          </p>
        ))}
        {days.map((day) => {
          const isDisabled = disabled?.(day) ?? false;
          const isSelected = selected ? isSameDay(day, selected) : false;
          return (
            <button
              key={day.getTime()}
              type="button"
              disabled={isDisabled}
              onClick={() => onSelect?.(day)}
              className={cn(
                "mx-auto flex size-8 items-center justify-center rounded-md text-sm tabular-nums transition-colors",
                !isSameMonth(day, viewMonth) && "text-muted-foreground/50",
                isToday(day) && !isSelected && "font-semibold text-primary",
                isSelected &&
                  "bg-primary font-semibold text-primary-foreground",
                !isSelected &&
                  !isDisabled &&
                  "hover:bg-accent hover:text-accent-foreground",
                isDisabled && "cursor-not-allowed opacity-35 line-through",
              )}
            >
              {format(day, "d")}
            </button>
          );
        })}
      </div>

      {/* Preset cepat — kembali ke hari ini (tanggal hari ini tetap tampil
          walau berada di luar bulan aktif; klik langsung memilih). */}
      <div className="mt-2 flex justify-center border-t pt-2">
        <button
          type="button"
          disabled={disabled?.(new Date()) ?? false}
          onClick={() => {
            setViewMonth(new Date());
            onSelect?.(new Date());
          }}
          className="rounded-md px-3 py-1 text-xs font-semibold text-primary transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-35"
        >
          Hari ini
        </button>
      </div>
    </div>
  );
}
