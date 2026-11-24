"use client";

import * as React from "react";
import { format, isValid, parseISO } from "date-fns";
import { id as localeId } from "date-fns/locale";
import { CalendarDays, ChevronDown, X } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * Date picker — trigger berisi tanggal terformat + popover Calendar.
 * Nilai berformat `yyyy-MM-dd` (paritas dengan `<Input type="date">`),
 * dikosongkan → `""` bila `clearable`.
 */

interface DatePickerProps {
  /** Tanggal terpilih, format `yyyy-MM-dd` (string kosong = kosong). */
  value?: string;
  onValueChange?: (value: string) => void;
  /** Id trigger — asosiasi `<Label htmlFor>` dari form pemakai. */
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  /** Tampilkan tombol kosongkan. */
  clearable?: boolean;
  /** Nonaktifkan tanggal sebelum hari ini (mis. untuk jadwal). */
  disablePast?: boolean;
  className?: string;
  contentClassName?: string;
  align?: "start" | "center" | "end";
}

function parseValue(value?: string): Date | undefined {
  if (!value) return undefined;
  const parsed = parseISO(value);
  return isValid(parsed) ? parsed : undefined;
}

export function DatePicker({
  value,
  onValueChange,
  id,
  placeholder = "Pilih tanggal…",
  disabled,
  clearable = false,
  disablePast = false,
  className,
  contentClassName,
  align = "start",
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false);
  const selected = parseValue(value);
  const startOfToday = React.useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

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
            <CalendarDays className="size-4 shrink-0 opacity-50" />
            <span
              className={cn("truncate", !selected && "text-muted-foreground")}
            >
              {selected
                ? format(selected, "d MMM yyyy", { locale: localeId })
                : placeholder}
            </span>
          </span>
          <span className="flex items-center gap-1">
            {clearable && selected && (
              <span
                role="button"
                tabIndex={-1}
                aria-label="Kosongkan tanggal"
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
              ? (day) => day.getTime() < startOfToday.getTime()
              : undefined
          }
          onSelect={(day) => {
            if (!day) return;
            onValueChange?.(format(day, "yyyy-MM-dd"));
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
