"use client";

/**
 * KPI dashboard biaya AI — 4 kartu rekap (Total Biaya Bulan Ini, Total
 * Keseluruhan, Model Terpakai, Model Teratas — config murni
 * `bangunKartuRekapAi`) + kartu realisasi budget per model dengan badge
 * merah "≥ ambang" bila lewatAmbang (CFG-AI-02). Label hanya memakai nilai
 * uang (biaya/budget) — satuan hitung internal tidak diekspos (keputusan
 * pemilik 2026-11-23).
 */
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { KpiCard } from "@/components/shared/kpi-card";
import { StateBlock } from "@/components/shared/table-states";
import { LABEL_SUMBER_PEMAKAIAN_AI } from "@nexierp/schemas";
import type { RekapPemakaianAiView } from "@nexierp/schemas";
import { bangunKartuRekapAi, formatUangAi } from "@/modules/ai/types/pemakaian-types";

export function PemakaianKpi(props: {
  rekap?: RekapPemakaianAiView;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  return (
    <StateBlock
      isLoading={props.isLoading}
      error={props.error}
      isEmpty={props.rekap == null}
      onRetry={props.onRetry}
      emptyTitle="Belum ada rekap pemakaian"
      emptyDescription="Rekap bulanan muncul setelah ada panggilan LLM tercatat."
    >
      {props.rekap && <KpiIsi rekap={props.rekap} />}
    </StateBlock>
  );
}

/** Isi KPI — kartu rekap utama + kartu budget per model + ringkas per sumber. */
function KpiIsi({ rekap }: { rekap: RekapPemakaianAiView }) {
  const kartu = bangunKartuRekapAi(rekap);
  const perSumber = rekap.perSumber ?? [];
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {kartu.map((k, i) => (
          <KpiCard
            key={k.label}
            label={k.label}
            value={k.value}
            hint={k.hint}
            icon={k.ikon}
            loading={false}
            index={i}
          />
        ))}
      </div>

      {rekap.perModel.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rekap.perModel.map((m) => (
            <Card key={m.modelKode}>
              <CardContent className="space-y-1.5 px-4 py-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{m.modelNama}</p>
                    <p className="truncate font-mono text-[11px] text-muted-foreground">
                      {m.providerNama} · {m.modelKode}
                    </p>
                  </div>
                  {m.lewatAmbang && (
                    <Badge variant="destructive" className="shrink-0">
                      ≥ ambang {rekap.ambangAlert}%
                    </Badge>
                  )}
                </div>
                <p className="text-sm">
                  <span className="font-bold">{formatUangAi(m.biayaBulanIni, rekap.mataUang)}</span>
                  <span className="text-muted-foreground"> bulan ini</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  Budget:{" "}
                  {m.budgetBulanan != null
                    ? `${formatUangAi(m.budgetBulanan, rekap.mataUang)} / bulan`
                    : "tanpa batas"}
                  {m.realisasiPersen != null && ` · realisasi ${m.realisasiPersen.toFixed(0)}%`}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {perSumber.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Per sumber:{" "}
          {perSumber
            .map(
              (s) =>
                `${LABEL_SUMBER_PEMAKAIAN_AI[s.sumber as keyof typeof LABEL_SUMBER_PEMAKAIAN_AI] ?? s.sumber} ${s.jumlahPanggilan}× (${formatUangAi(s.biayaBulanIni, rekap.mataUang)})`,
            )
            .join(" · ")}
        </p>
      )}
    </div>
  );
}
