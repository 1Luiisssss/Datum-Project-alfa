import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { CubeIcon } from './CubeIcon';
import { getItemName, normalizeItemId } from '../data/recipes';
import {
  computePaletteSuggestions,
  evaluateSwap,
  type SwapCandidate,
} from '../lib/paletteSwaps';
import {
  computeForecast,
  computeFullPlanAnalysis,
  formatDuration,
  formatNumber,
} from '../lib/planner';
import type { FarmCard, ProjectPlan, RecipeDefinition } from '../types/datum';

interface PaletteSwapViewProps {
  project: ProjectPlan;
  farmCards: FarmCard[];
  recipeMap: Map<string, RecipeDefinition>;
  canUndo: boolean;
  undoLabel: string | null;
  onApplySwap: (fromId: string, toId: string, label: string) => void;
  onUndoSwap: () => void;
}

function formatHoursDelta(hoursDelta: number): string {
  const abs = Math.abs(hoursDelta);
  if (abs < 0.005) return 'Mismo tiempo';
  const sign = hoursDelta < 0 ? '−' : '+';
  return `${sign}${formatDuration(abs)}`;
}

export function PaletteSwapView({
  project,
  farmCards,
  recipeMap,
  canUndo,
  undoLabel,
  onApplySwap,
  onUndoSwap,
}: PaletteSwapViewProps) {
  const [selectedFamily, setSelectedFamily] = useState<string>('all');
  const [onlyBetter, setOnlyBetter] = useState<boolean>(false);

  // Manual custom swap state
  const [manualFrom, setManualFrom] = useState<string>(project.materials[0]?.itemId ?? '');
  const [manualTo, setManualTo] = useState<string>('');

  const suggestions = useMemo(
    () => computePaletteSuggestions(project, farmCards, recipeMap),
    [project, farmCards, recipeMap]
  );

  const familyTabs = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of suggestions) {
      map.set(s.familyId, s.familyLabel);
    }
    return Array.from(map.entries());
  }, [suggestions]);

  const filtered = useMemo(() => {
    return suggestions.filter((s) => {
      if (selectedFamily !== 'all' && s.familyId !== selectedFamily) return false;
      if (onlyBetter) {
        const b = s.bestCandidate;
        return Boolean(b && (b.hoursDelta < -0.005 || b.uncoveredDelta < 0));
      }
      return true;
    });
  }, [suggestions, selectedFamily, onlyBetter]);

  const improvingCount = useMemo(
    () =>
      suggestions.filter(
        (s) =>
          s.bestCandidate &&
          (s.bestCandidate.hoursDelta < -0.005 || s.bestCandidate.uncoveredDelta < 0)
      ).length,
    [suggestions]
  );

  const potentialHoursSaved = useMemo(
    () =>
      suggestions.reduce((acc, s) => {
        const d = s.bestCandidate?.hoursDelta ?? 0;
        return d < 0 ? acc + Math.abs(d) : acc;
      }, 0),
    [suggestions]
  );

  const manualPreview: SwapCandidate | null = useMemo(() => {
    const fromId = normalizeItemId(manualFrom || project.materials[0]?.itemId || '');
    const toId = normalizeItemId(manualTo);
    if (!fromId || !toId || fromId === toId) return null;
    if (!project.materials.some((m) => normalizeItemId(m.itemId) === fromId)) return null;

    const baseAnalysis = computeFullPlanAnalysis(project, farmCards, recipeMap);
    const baseForecast = computeForecast(project, baseAnalysis.rawRows);

    return evaluateSwap(
      project,
      farmCards,
      recipeMap,
      fromId,
      toId,
      baseForecast.totalHoursExpected,
      baseForecast.uncoveredCount,
      baseAnalysis.rawRows.length
    );
  }, [manualFrom, manualTo, project, farmCards, recipeMap]);

  const activeManualFrom = project.materials.some(
    (m) => normalizeItemId(m.itemId) === normalizeItemId(manualFrom)
  )
    ? normalizeItemId(manualFrom)
    : project.materials[0]
      ? normalizeItemId(project.materials[0].itemId)
      : '';

  return (
    <div className="space-y-4">
      {/* Header + undo */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-[#f2f2f0]">
            Fase 5 · Sustituciones inteligentes de paleta
          </p>
          <h2 className="mt-0.5 text-[22px] font-bold tracking-[-0.025em] text-[#f2f2f0]">
            Optimiza bloques sin tocar la función
          </h2>
          <p className="mt-1 max-w-[68ch] text-[13.5px] leading-[1.55] text-[#b2b2b8]">
            Detecta familias equivalentes (piedra, madera, cristal, almacenamiento, iluminación) y
            simula el impacto real en horas de granja y huecos FarmCard antes de cambiar un bloque.
          </p>
        </div>

        {canUndo && (
          <button
            type="button"
            onClick={onUndoSwap}
            className="inline-flex items-center gap-1.5 rounded-[11px] border border-[#f5b84a]/35 bg-[#f5b84a]/[0.09] px-3.5 py-2 text-[13px] font-semibold text-[#f4d9a4] hover:bg-[#f5b84a]/[0.16] whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Deshacer{undoLabel ? ` «${undoLabel}»` : ''}
          </button>
        )}
      </div>

      {/* Summary KPI mini strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="rounded-[13px] border border-white/[0.08] bg-[#111114] px-4 py-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.07em] text-[#85858e]">
            Bloques intercambiables
          </p>
          <p className="mt-1 text-[24px] font-bold tracking-[-0.02em] text-[#f2f2f0] tabular-nums">
            {suggestions.length}
          </p>
        </div>

        <div className="rounded-[13px] border border-[#52d19a]/25 bg-[#52d19a]/[0.05] px-4 py-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.07em] text-[#8be6be]">
            Con mejora detectada
          </p>
          <p className="mt-1 text-[24px] font-bold tracking-[-0.02em] text-[#52d19a] tabular-nums">
            {improvingCount}
          </p>
        </div>

        <div className="rounded-[13px] border border-[#f2f2f0]/30 bg-[#f2f2f0]/[0.06] px-4 py-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.07em] text-[#b2b2b8]">
            Ahorro estimado (top swaps)
          </p>
          <p className="mt-1 text-[24px] font-bold tracking-[-0.02em] text-[#f2f2f0] tabular-nums">
            {potentialHoursSaved > 0.005 ? formatDuration(potentialHoursSaved) : '0 min'}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedFamily('all')}
            className={`rounded-full border px-3 py-1 text-[12px] font-medium transition-colors ${
              selectedFamily === 'all'
                ? 'border-[#f2f2f0]/45 bg-[#f2f2f0]/[0.14] text-[#e5a93c]'
                : 'border-white/[0.08] bg-[#111114] text-[#b2b2b8] hover:text-[#f2f2f0]'
            }`}
          >
            Todas ({suggestions.length})
          </button>
          {familyTabs.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSelectedFamily(id)}
              className={`rounded-full border px-3 py-1 text-[12px] font-medium transition-colors ${
                selectedFamily === id
                  ? 'border-[#f2f2f0]/45 bg-[#f2f2f0]/[0.14] text-[#e5a93c]'
                  : 'border-white/[0.08] bg-[#111114] text-[#b2b2b8] hover:text-[#f2f2f0]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] text-[#b2b2b8]">
          <input
            type="checkbox"
            checked={onlyBetter}
            onChange={(e) => setOnlyBetter(e.target.checked)}
            className="accent-[#f2f2f0]"
          />
          Solo cambios que ahorran tiempo o cubren huecos
        </label>
      </div>

      {/* Suggestion cards */}
      {filtered.length === 0 ? (
        <div className="grid place-items-center rounded-[16px] border border-white/[0.08] bg-[#111114] px-6 py-12 text-center">
          <Sparkles className="h-8 w-8 text-[#85858e]" />
          <p className="mt-2.5 text-[15px] font-semibold text-[#f2f2f0]">
            {suggestions.length === 0
              ? 'No hay bloques decorativos sustituibles en esta lista'
              : 'Ningún cambio cumple el filtro actual'}
          </p>
          <p className="mt-1 max-w-[46ch] text-[13px] text-[#85858e]">
            {suggestions.length === 0
              ? 'Puedes usar el reemplazo manual de abajo para probar cualquier cambio personalizado.'
              : 'Desactiva el filtro de ahorro para explorar todas las equivalencias disponibles.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-3">
          {filtered.map((item) => (
            <article
              key={`${item.familyId}-${item.sourceId}`}
              className="rounded-[16px] border border-white/[0.08] bg-[#111114] p-4"
            >
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
                <div className="flex items-center gap-3 min-w-0">
                  <CubeIcon itemId={item.sourceId} className="h-10 w-10" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[16px] font-semibold text-[#f2f2f0]">
                        {item.sourceName}
                      </h3>
                      <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10.5px] text-[#b2b2b8] tabular-nums">
                        ×{formatNumber(item.count)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12px] text-[#85858e]">
                      {item.familyLabel}
                      {item.sourceNote ? ` · ${item.sourceNote}` : ''}
                    </p>
                  </div>
                </div>
              </header>

              <div className="mt-3 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                {item.candidates.slice(0, 6).map((cand) => {
                  const savesTime = cand.hoursDelta < -0.005;
                  const closesGap = cand.uncoveredDelta < 0;
                  const worsensTime = cand.hoursDelta > 0.005;
                  const isRecommended = savesTime || closesGap;

                  return (
                    <div
                      key={cand.targetId}
                      className={`flex flex-col justify-between gap-2.5 rounded-[12px] border p-3 transition-colors ${
                        isRecommended
                          ? 'border-[#52d19a]/35 bg-[#52d19a]/[0.05]'
                          : 'border-white/[0.07] bg-white/[0.02]'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <CubeIcon itemId={cand.targetId} className="h-7 w-7" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13.5px] font-semibold text-[#f2f2f0]">
                              {cand.targetName}
                            </p>
                            <p className="truncate font-mono text-[10.5px] text-[#85858e]">
                              {cand.targetId}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1">
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[10.5px] font-medium tabular-nums ${
                              savesTime
                                ? 'bg-[#52d19a]/15 text-[#8be6be]'
                                : worsensTime
                                  ? 'bg-[#ff6b6b]/15 text-[#ffb3ad]'
                                  : 'bg-white/[0.07] text-[#b2b2b8]'
                            }`}
                          >
                            {formatHoursDelta(cand.hoursDelta)}
                          </span>

                          {cand.uncoveredDelta < 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#52d19a]/15 px-2 py-0.5 font-mono text-[10.5px] text-[#8be6be]">
                              <CheckCircle2 className="h-3 w-3" />
                              −{Math.abs(cand.uncoveredDelta)} hueco(s)
                            </span>
                          )}
                          {cand.uncoveredDelta > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#f5b84a]/15 px-2 py-0.5 font-mono text-[10.5px] text-[#f4d9a4]">
                              <AlertTriangle className="h-3 w-3" />+{cand.uncoveredDelta} hueco(s)
                            </span>
                          )}
                        </div>

                        {(cand.note || cand.warnings.length > 0) && (
                          <div className="space-y-1 text-[11.5px] leading-[1.45]">
                            {cand.note && <p className="text-[#b2b2b8]">{cand.note}</p>}
                            {cand.warnings.map((w, idx) => (
                              <p key={idx} className="text-[#f4d9a4]">
                                ⚠ {w}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          onApplySwap(
                            item.sourceId,
                            cand.targetId,
                            `${item.sourceName} → ${cand.targetName}`
                          )
                        }
                        className={`inline-flex w-full items-center justify-center gap-1.5 rounded-[9px] px-3 py-1.5 text-[12px] font-semibold transition-colors ${
                          isRecommended
                            ? 'bg-[#f2f2f0] text-[#09090b] hover:bg-[#ffffff]'
                            : 'border border-white/15 bg-white/[0.04] text-[#f2f2f0] hover:bg-white/[0.09]'
                        }`}
                      >
                        <RefreshCw className="h-3 w-3" />
                        Aplicar cambio
                      </button>
                    </div>
                  );
                })}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Manual swap box */}
      {project.materials.length > 0 && (
        <section className="rounded-[16px] border border-white/[0.08] bg-[#111114] p-4">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#85858e]">
            Reemplazo manual personalizado
          </p>
          <p className="mt-1 text-[13px] text-[#b2b2b8]">
            Prueba cualquier intercambio directo entre un bloque de tu lista y otro ID de Minecraft.
          </p>

          <div className="mt-3 grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto] items-end gap-2.5">
            <label className="grid gap-1 text-[12px] text-[#b2b2b8]">
              <span>Reemplazar</span>
              <select
                value={activeManualFrom}
                onChange={(e) => setManualFrom(e.target.value)}
                className="rounded-[10px] border border-white/10 bg-[#0b0b0f] px-3 py-2 text-[13px] text-[#f2f2f0] focus:border-[#f2f2f0]/50 focus:outline-none"
              >
                {project.materials.map((m) => (
                  <option key={m.itemId} value={normalizeItemId(m.itemId)}>
                    {m.name} (×{formatNumber(m.count)})
                  </option>
                ))}
              </select>
            </label>

            <ArrowRight className="hidden md:block mb-2.5 h-4 w-4 text-[#85858e]" />

            <label className="grid gap-1 text-[12px] text-[#b2b2b8]">
              <span>Por ID de bloque / ítem</span>
              <input
                type="text"
                value={manualTo}
                onChange={(e) => setManualTo(e.target.value)}
                placeholder="ej. stone_bricks, barrel, birch_planks"
                className="rounded-[10px] border border-white/10 bg-[#0b0b0f] px-3 py-2 font-mono text-[13px] text-[#f2f2f0] placeholder:text-[#85858e] focus:border-[#f2f2f0]/50 focus:outline-none"
              />
            </label>

            <button
              type="button"
              disabled={!manualPreview}
              onClick={() => {
                if (!manualPreview) return;
                onApplySwap(
                  activeManualFrom,
                  manualPreview.targetId,
                  `${getItemName(activeManualFrom)} → ${manualPreview.targetName}`
                );
                setManualTo('');
              }}
              className="rounded-[10px] bg-[#f2f2f0] px-4 py-2 text-[13px] font-semibold text-[#09090b] hover:bg-[#ffffff] disabled:opacity-45 whitespace-nowrap"
            >
              Reemplazar
            </button>
          </div>

          {manualPreview && (
            <div className="mt-3 flex flex-wrap items-center gap-3 rounded-[11px] border border-white/[0.08] bg-[#0b0b0f] px-3.5 py-2.5 text-[12.5px]">
              <div className="inline-flex items-center gap-2">
                <CubeIcon itemId={activeManualFrom} className="h-6 w-6" />
                <span className="text-[#b2b2b8]">{getItemName(activeManualFrom)}</span>
                <ArrowRight className="h-3.5 w-3.5 text-[#f2f2f0]" />
                <CubeIcon itemId={manualPreview.targetId} className="h-6 w-6" />
                <strong className="text-[#f2f2f0]">{manualPreview.targetName}</strong>
              </div>
              <span className="font-mono text-[11.5px] text-[#b2b2b8]">
                {formatHoursDelta(manualPreview.hoursDelta)}
              </span>
              {manualPreview.uncoveredDelta !== 0 && (
                <span
                  className={`font-mono text-[11.5px] ${
                    manualPreview.uncoveredDelta < 0 ? 'text-[#52d19a]' : 'text-[#f5b84a]'
                  }`}
                >
                  {manualPreview.uncoveredDelta > 0 ? '+' : ''}
                  {manualPreview.uncoveredDelta} hueco(s)
                </span>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
