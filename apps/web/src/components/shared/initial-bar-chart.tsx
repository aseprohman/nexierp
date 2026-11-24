"use client";

import { BarChart } from "@tremor/react";
import { AXIS_SCALE_NOTE, formatAxisIDR } from "@/lib/format";

/* ------------------------------------------------------------------ */
/* InitialBarChart — BarChart Tremor dengan label sumbu singkat.        */
/* Sumbu kategori menampilkan inisial (mis. "GA" untuk "Gemz Arcade")   */
/* agar tidak menumpuk; nama lengkap + nilai tampil di tooltip hover.   */
/* Dipakai chart bar bertipe "nama panjang di sumbu" di semua modul.    */
/* ------------------------------------------------------------------ */

/** Inisial 2 huruf; dua kata pertama diambil huruf awalnya, satu kata → 2 karakter awal. */
function makeShortLabels(values: string[]): string[] {
  const used = new Map<string, number>();
  return values.map((raw) => {
    const clean = (raw ?? "—").toString().trim() || "—";
    // abaikan token non huruf/angka (mis. "&", "dan", tanda baca) saat memilih inisial
    const words = clean
      .split(/\s+/)
      .filter((w) => /[A-Za-z0-9]/.test(w) && w.toLowerCase() !== "dan");
    let base =
      words.length >= 2
        ? words
            .slice(0, 2)
            .map((w) => Array.from(w)[0] ?? "")
            .join("")
            .toUpperCase()
        : Array.from(clean.replace(/[^A-Za-z0-9]/g, ""))
            .slice(0, 2)
            .join("")
            .toUpperCase();
    if (!base) base = clean.slice(0, 2).toUpperCase();
    const n = used.get(base) ?? 0;
    used.set(base, n + 1);
    return n === 0 ? base : `${base}-${n + 1}`;
  });
}

const defaultFormat = (v: number) => new Intl.NumberFormat("id-ID").format(v);

type TooltipPayloadItem = {
  name?: unknown;
  value?: unknown;
  color?: string;
  payload?: Record<string, unknown>;
};

function FullLabelTooltip({
  active,
  payload,
  fullNameField,
  valueFormatter,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  fullNameField: string;
  valueFormatter: (v: number) => string;
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  const label = String(row?.[fullNameField] ?? "—");
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="max-w-60 font-semibold leading-snug">{label}</p>
      <div className="mt-1 space-y-0.5">
        {payload.map((item, i) => (
          <p key={i} className="flex items-center gap-1.5">
            <span
              className="inline-block size-2 shrink-0 rounded-full"
              style={{ background: item.color ?? "var(--primary)" }}
            />
            <span className="text-muted-foreground">
              {String(item.name ?? "")}
            </span>
            <span className="ml-auto font-semibold tabular-nums">
              {valueFormatter(Number(item.value ?? 0))}
            </span>
          </p>
        ))}
      </div>
    </div>
  );
}

export interface InitialBarChartProps {
  /** baris data bebas bentuk — field `index` wajib berisi label */
  data: object[];
  /** field nama pada data — inisial di sumbu, nama lengkap di tooltip */
  index: string;
  categories: string[];
  colors?: string[];
  valueFormatter?: (v: number) => string;
  className?: string;
  layout?: "vertical" | "horizontal";
  showLegend?: boolean;
  stack?: boolean;
  /** default 48 saat vertical (cukup untuk inisial) */
  yAxisWidth?: number;
}

export function InitialBarChart({
  data,
  index,
  categories,
  colors,
  valueFormatter = defaultFormat,
  className,
  layout,
  showLegend,
  stack,
  yAxisWidth,
}: InitialBarChartProps) {
  const rows = data as Record<string, unknown>[];
  const shorts = makeShortLabels(rows.map((row) => String(row[index] ?? "—")));
  const fullField = `${index}Full`;
  const chartData = rows.map((row, i) => ({
    ...row,
    [index]: shorts[i],
    [fullField]: String(row[index] ?? "—"),
  }));

  const Tooltip = (props: {
    active?: boolean;
    payload?: TooltipPayloadItem[];
    label?: unknown;
  }) => (
    <FullLabelTooltip
      {...props}
      fullNameField={fullField}
      valueFormatter={valueFormatter}
    />
  );

  return (
    <div className={className}>
      <BarChart
        className="h-64"
        data={chartData}
        index={index}
        categories={categories}
        colors={colors}
        // Sumbu dipaksa skala singkat (jt/rb) agar label kiri tidak terpotong;
        // tooltip tetap memakai formatter dari pemanggil.
        valueFormatter={formatAxisIDR}
        layout={layout}
        showLegend={showLegend}
        stack={stack}
        yAxisWidth={yAxisWidth ?? (layout === "vertical" ? 48 : undefined)}
        showTooltip
        customTooltip={Tooltip}
      />
      <p className="mt-1 text-right text-[10px] text-muted-foreground">
        {AXIS_SCALE_NOTE}
      </p>
    </div>
  );
}
