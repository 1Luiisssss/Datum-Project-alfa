import { useState } from 'react';
import { CheckCircle2, Plus, RotateCcw } from 'lucide-react';
import { CubeIcon } from './CubeIcon';
import { formatEquivalenceShort, formatNumber } from '../lib/planner';
import type { ManualOverride, PlannedMaterialRow } from '../types/datum';

interface GapsViewProps {
  rows: PlannedMaterialRow[];
  onSetManualOverride: (itemId: string, override: ManualOverride | null) => void;
  onQuickCreateFarmCard: (itemId: string) => void;
}

export function GapsView({
  rows,
  onSetManualOverride,
  onQuickCreateFarmCard,
}: GapsViewProps) {
  const [rateDrafts, setRateDrafts] = useState<Record<string, string>>({});

  const missingRows = rows.filter((r) => r.missing > 0);
  const coveredCount = missingRows.filter((r) => r.status === 'covered').length;
  const manualCount = missingRows.filter((r) => r.status === 'manual').length;
  const gapRows = missingRows
    .filter((r) => r.status === 'gap')
    .sort((a, b) => b.missing - a.missing);
  const manualRows = missingRows
    .filter((r) => r.status === 'manual')
    .sort((a, b) => b.missing - a.missing);

  const total = Math.max(1, missingRows.length);
  const coveredPct = (coveredCount / total) * 100;
  const manualPct = (manualCount / total) * 100;
  const gapPct = (gapRows.length / total) * 100;

  return (
    <div className="space-y-4">
      <div className="rounded-[16px] border border-white/[0.08] bg-[#111114] p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#f2f2f0]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#f2f2f0]" />
              Cobertura de producción del servidor
            </h2>
            <p className="mt-1 text-[13px] text-[#85858e]">
              Detecta qué materiales faltantes no produce ninguna FarmCard antes de iniciar la obra.
            </p>
          </div>
          <div className="font-mono text-[12px] text-[#b2b2b8] tabular-nums">
            {coveredCount} cubiertos · {manualCount} manuales · {gapRows.length} huecos
          </div>
        </div>

        <div className="mt-4 flex h-2.5 w-full overflow-hidden rounded-full bg-[#0e0e11]">
          {coveredPct > 0 && (
            <div style={{ width: `${coveredPct}%` }} className="bg-[#52d19a] transition-all" />
          )}
          {manualPct > 0 && (
            <div style={{ width: `${manualPct}%` }} className="bg-[#f5b84a] transition-all" />
          )}
          {gapPct > 0 && (
            <div style={{ width: `${gapPct}%` }} className="bg-[#ff6b6b] transition-all" />
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-5 text-[12.5px] text-[#b2b2b8]">
          <span>
            <strong className="font-medium text-[#52d19a]">Cubiertos:</strong>{' '}
            <span className="font-mono tabular-nums">{coveredCount}</span>
          </span>
          <span>
            <strong className="font-medium text-[#f5b84a]">Manuales:</strong>{' '}
            <span className="font-mono tabular-nums">{manualCount}</span>
          </span>
          <span>
            <strong className="font-medium text-[#ff6b6b]">Huecos:</strong>{' '}
            <span className="font-mono tabular-nums">{gapRows.length}</span>
          </span>
        </div>
      </div>

      {gapRows.length === 0 ? (
        <div className="rounded-[16px] border border-white/[0.08] bg-[#111114] px-6 py-10 text-center">
          <CheckCircle2 className="mx-auto w-7 h-7 text-[#52d19a]" />
          <h3 className="mt-3 text-[15px] font-semibold text-[#f2f2f0]">
            Sin huecos de producción pendientes
          </h3>
          <p className="mt-1 text-[13px] text-[#85858e]">
            Todos los materiales faltantes están cubiertos por una FarmCard o marcados como recolección manual.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {gapRows.map((row) => (
            <li
              key={row.itemId}
              className="flex flex-wrap md:flex-nowrap items-center gap-3.5 rounded-[13px] border border-white/[0.08] bg-[#111114] px-4 py-3 hover:border-white/15 transition-colors"
            >
              <CubeIcon itemId={row.itemId} className="w-[40px] h-[44px]" />
              <div className="min-w-0 flex-1 basis-[180px]">
                <div className="text-[15px] font-semibold text-[#f2f2f0] truncate">{row.name}</div>
                <div className="font-mono text-[11.5px] text-[#85858e]">
                  {row.itemId} · {formatEquivalenceShort(row.missing, row.stackSize)}
                </div>
              </div>

              <div className="text-right font-mono tabular-nums min-w-[74px]">
                <div className="text-[18px] font-bold text-[#f2f2f0]">{formatNumber(row.missing)}</div>
                <div className="text-[10px] uppercase tracking-[0.06em] text-[#85858e]">faltan</div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={0}
                  placeholder="ítems/h"
                  value={rateDrafts[row.itemId] ?? ''}
                  onChange={(e) =>
                    setRateDrafts((prev) => ({ ...prev, [row.itemId]: e.target.value }))
                  }
                  className="w-24 rounded-[10px] border border-white/12 bg-[#0e0e11] px-2.5 py-1.5 font-mono text-[12px] tabular-nums text-[#f2f2f0] placeholder:text-[#85858e] focus:border-[#f2f2f0] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const rate = Math.max(0, Number(rateDrafts[row.itemId] || 0));
                    onSetManualOverride(row.itemId, {
                      mode: 'manual',
                      ratePerHour: rate,
                      note: 'Recolección manual',
                    });
                  }}
                  className="rounded-[10px] border border-white/15 bg-white/[0.04] px-3 py-1.5 text-[12.5px] font-semibold text-[#f5b84a] hover:bg-white/[0.08] whitespace-nowrap"
                >
                  Manual
                </button>
                <button
                  type="button"
                  onClick={() => onQuickCreateFarmCard(row.itemId)}
                  className="inline-flex items-center gap-1 rounded-[10px] bg-[#f2f2f0] px-3 py-1.5 text-[12.5px] font-semibold text-[#09090b] hover:bg-[#ffffff] whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Crear FarmCard
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {manualRows.length > 0 && (
        <div className="rounded-[16px] border border-white/[0.08] bg-[#111114] p-4 space-y-2.5">
          <h3 className="flex items-center gap-2 text-[14px] font-semibold text-[#f2f2f0]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#f5b84a]" />
            Marcados como recolección manual ({manualRows.length})
          </h3>
          <ul className="divide-y divide-white/[0.06]">
            {manualRows.map((row) => (
              <li key={row.itemId} className="flex items-center justify-between gap-3 py-2.5 text-[13.5px]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CubeIcon itemId={row.itemId} className="w-7 h-8" />
                  <div className="min-w-0">
                    <div className="font-medium text-[#f2f2f0] truncate">{row.name}</div>
                    <div className="font-mono text-[11px] text-[#85858e]">
                      {row.itemId} · faltan {formatNumber(row.missing)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-[12px] text-[#f5b84a] whitespace-nowrap">
                    {row.manualOverride?.ratePerHour
                      ? `${formatNumber(row.manualOverride.ratePerHour)}/h`
                      : 'Sin tasa'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSetManualOverride(row.itemId, null)}
                    className="inline-flex items-center gap-1 rounded-[8px] px-2 py-1 text-[12px] text-[#b2b2b8] hover:text-[#f2f2f0] hover:bg-white/[0.06] whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Revertir
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
