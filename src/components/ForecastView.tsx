import { useMemo } from 'react';
import { Copy, Download, Flame, GitBranch, Plus } from 'lucide-react';
import { CubeIcon } from './CubeIcon';
import { analyzeBottlenecksAndSubFarms } from '../lib/bottleneckAnalyzer';
import {
  formatDuration,
  formatFullDate,
  formatNumber,
  formatShortDate,
} from '../lib/planner';
import type {
  ForecastConfig,
  ForecastResult,
  PlannedMaterialRow,
  UsedRecipeCard,
} from '../types/datum';

interface ForecastViewProps {
  config: ForecastConfig;
  forecast: ForecastResult;
  rawRows?: PlannedMaterialRow[];
  usedRecipes?: UsedRecipeCard[];
  onQuickCreateFarmCard?: (itemId: string) => void;
  onUpdateConfig: (patch: Partial<ForecastConfig>) => void;
  onCopyMarkdown: () => void;
  onDownloadMarkdown: () => void;
  onDownloadCsv: () => void;
}

export function ForecastView({
  config,
  forecast,
  rawRows = [],
  usedRecipes = [],
  onQuickCreateFarmCard,
  onUpdateConfig,
  onCopyMarkdown,
  onDownloadMarkdown,
  onDownloadCsv,
}: ForecastViewProps) {
  const bottlenecks = useMemo(
    () => analyzeBottlenecksAndSubFarms(rawRows, usedRecipes, forecast),
    [rawRows, usedRecipes, forecast]
  );
  const maxPessimistic = Math.max(
    0.5,
    ...forecast.timelineRows.map((r) => r.hoursPessimistic ?? 0)
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 rounded-[16px] border border-white/[0.08] bg-[#111114] p-5 space-y-4">
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#f2f2f0]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#f2f2f0]" />
              Parámetros del pronóstico
            </h2>
            <p className="mt-1 text-[13px] text-[#85858e]">
              Usa los rangos mínimo, promedio y máximo de cada FarmCard para evitar fechas irreales.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#85858e]">
                Fecha de inicio
              </label>
              <input
                type="date"
                value={config.startDate}
                onChange={(e) => onUpdateConfig({ startDate: e.target.value })}
                className="w-full rounded-[10px] border border-white/10 bg-[#0e0e11] px-2.5 py-2 font-mono text-[12.5px] text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#85858e]">
                Horas activas / día
              </label>
              <input
                type="number"
                min={0.5}
                max={24}
                step={0.5}
                value={config.hoursPerDay}
                onChange={(e) =>
                  onUpdateConfig({
                    hoursPerDay: Math.min(24, Math.max(0.5, Number(e.target.value) || 2)),
                  })
                }
                className="w-full rounded-[10px] border border-white/10 bg-[#0e0e11] px-2.5 py-2 font-mono tabular-nums text-[12.5px] text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <span className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#85858e]">
              Ejecución de granjas
            </span>
            <div className="inline-flex w-full rounded-[11px] border border-white/[0.08] bg-[#0e0e11] p-1">
              <button
                type="button"
                onClick={() => onUpdateConfig({ executionMode: 'parallel' })}
                className={`flex-1 rounded-[8px] px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                  config.executionMode === 'parallel'
                    ? 'bg-[#f2f2f0] text-[#0b0b0d] font-semibold'
                    : 'text-[#b2b2b8] hover:text-[#f2f2f0]'
                }`}
              >
                En paralelo
              </button>
              <button
                type="button"
                onClick={() => onUpdateConfig({ executionMode: 'sequential' })}
                className={`flex-1 rounded-[8px] px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                  config.executionMode === 'sequential'
                    ? 'bg-[#f2f2f0] text-[#0b0b0d] font-semibold'
                    : 'text-[#b2b2b8] hover:text-[#f2f2f0]'
                }`}
              >
                Secuencial
              </button>
            </div>
            <p className="mt-1.5 text-[12px] text-[#85858e]">
              {config.executionMode === 'parallel'
                ? 'Varias granjas corren al mismo tiempo: manda la ruta crítica.'
                : 'Se suma el tiempo de cada material uno después de otro.'}
            </p>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-[16px] border border-white/[0.08] bg-[#111114] p-5 flex flex-col justify-between gap-5">
          <div>
            <div className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#85858e]">
              Ventana estimada de término
            </div>
            <div className="mt-1.5 text-[28px] sm:text-[34px] font-bold leading-tight tracking-[-0.03em] text-[#f2f2f0] tabular-nums">
              {formatShortDate(forecast.earliestDate)} – {formatFullDate(forecast.latestDate)}
            </div>
            <p className="mt-1.5 text-[13.5px] text-[#b2b2b8]">
              Escenario esperado:{' '}
              <span className="font-mono text-[#f2f2f0]">
                {formatFullDate(forecast.expectedDate)}
              </span>{' '}
              ({formatDuration(forecast.totalHoursExpected)} efectivas).
              {forecast.criticalItem && (
                <>
                  {' '}Cuello de botella:{' '}
                  <span className="inline-flex items-center gap-1 align-middle font-semibold text-[#f2f2f0]">
                    <CubeIcon itemId={forecast.criticalItem.itemId} className="w-4 h-4 inline-block" />
                    {forecast.criticalItem.name}
                  </span>.
                </>
              )}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 border-t border-white/[0.08] pt-4">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#85858e]">
                Optimista
              </div>
              <div className="mt-1 text-[20px] font-bold text-[#52d19a] tabular-nums">
                {formatDuration(forecast.totalHoursOptimistic)}
              </div>
              <div className="font-mono text-[11px] text-[#85858e]">
                {formatNumber(Math.ceil(forecast.daysOptimistic))} días
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#85858e]">
                Esperado
              </div>
              <div className="mt-1 text-[20px] font-bold text-[#f2f2f0] tabular-nums">
                {formatDuration(forecast.totalHoursExpected)}
              </div>
              <div className="font-mono text-[11px] text-[#85858e]">
                {formatNumber(Math.ceil(forecast.daysExpected))} días
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#85858e]">
                Pesimista
              </div>
              <div className="mt-1 text-[20px] font-bold text-[#f2f2f0] tabular-nums">
                {formatDuration(forecast.totalHoursPessimistic)}
              </div>
              <div className="font-mono text-[11px] text-[#85858e]">
                {formatNumber(Math.ceil(forecast.daysPessimistic))} días
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-4">
            <button
              type="button"
              onClick={onCopyMarkdown}
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#f2f2f0] px-3.5 py-2 text-[13px] font-semibold text-[#09090b] hover:bg-[#ffffff] whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              Copiar resumen (Discord)
            </button>
            <button
              type="button"
              onClick={onDownloadMarkdown}
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/15 bg-white/[0.04] px-3.5 py-2 text-[13px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Markdown
            </button>
            <button
              type="button"
              onClick={onDownloadCsv}
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/15 bg-white/[0.04] px-3.5 py-2 text-[13px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-[16px] border border-white/[0.08] bg-[#111114] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
          <div>
            <h3 className="flex items-center gap-2 text-[14.5px] font-semibold text-[#f2f2f0]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#f2f2f0]" />
              Rangos de tiempo por material
            </h3>
            <p className="text-[12.5px] text-[#85858e] mt-0.5">
              Extremo izquierdo = tasa máxima; derecho = tasa mínima; marca naranja = promedio esperado.
            </p>
          </div>
          {forecast.uncoveredCount > 0 && (
            <span className="font-mono text-[12px] text-[#ff6b6b]">
              {forecast.uncoveredCount} huecos excluidos
            </span>
          )}
        </div>

        {forecast.timelineRows.length === 0 ? (
          <div className="py-10 text-center text-[13.5px] text-[#85858e]">
            No hay materiales faltantes con FarmCard o tasa manual para calcular rangos.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {forecast.timelineRows.map((row) => {
              const opt = row.hoursOptimistic ?? 0;
              const exp = row.hoursExpected ?? 0;
              const pess = row.hoursPessimistic ?? 0;
              const leftPct = (opt / maxPessimistic) * 100;
              const widthPct = Math.max(1.8, ((pess - opt) / maxPessimistic) * 100);
              const avgPct = (exp / maxPessimistic) * 100;

              return (
                <div
                  key={row.itemId}
                  className="grid grid-cols-1 md:grid-cols-12 items-center gap-3 py-3"
                >
                  <div className="md:col-span-3 flex items-center gap-2.5 min-w-0">
                    <CubeIcon itemId={row.itemId} className="w-7 h-7" />
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold text-[#f2f2f0] truncate">
                        {row.name}
                      </div>
                      <div className="font-mono text-[11px] text-[#85858e] truncate">
                        {row.farmCard ? row.farmCard.maquina : 'Manual'}
                      </div>
                    </div>
                  </div>
                  <div className="md:col-span-6">
                    <div className="relative h-5 w-full flex items-center">
                      <div className="w-full h-1.5 rounded-full bg-white/[0.06]" />
                      <div
                        style={{
                          left: `${Math.min(leftPct, 98)}%`,
                          width: `${Math.min(widthPct, 100 - leftPct)}%`,
                        }}
                        className="absolute h-2 rounded-full bg-white/25"
                      />
                      <div
                        style={{ left: `${Math.min(avgPct, 99)}%` }}
                        className="absolute -translate-x-1/2 w-2.5 h-4 rounded-[3px] bg-[#f2f2f0]"
                      />
                    </div>
                  </div>
                  <div className="md:col-span-3 flex md:justify-end gap-2 font-mono text-[12px] tabular-nums whitespace-nowrap">
                    <span className="text-[#52d19a]">{formatDuration(opt)}</span>
                    <span className="text-[#85858e]">/</span>
                    <span className="font-semibold text-[#f2f2f0]">{formatDuration(exp)}</span>
                    <span className="text-[#85858e]">/</span>
                    <span className="text-[#b2b2b8]">{formatDuration(pess)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottlenecks & Sub-farms priority detector */}
      {(bottlenecks.afkBottlenecks.length > 0 || bottlenecks.recommendedSubFarms.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* AFK Bottlenecks */}
          <div className="rounded-[16px] border border-white/[0.08] bg-[#111114] p-5 space-y-3.5">
            <div className="flex items-start justify-between gap-2 border-b border-white/[0.07] pb-3">
              <div>
                <h3 className="flex items-center gap-2 text-[14.5px] font-semibold text-[#f2f2f0]">
                  <Flame className="h-4 w-4 text-[#f2f2f0]" />
                  Cuellos de botella AFK
                </h3>
                <p className="mt-0.5 text-[12.5px] text-[#85858e]">
                  Porcentaje del esfuerzo total que consume cada granja.
                </p>
              </div>
              {bottlenecks.parallelGainPct > 0 && (
                <span className="shrink-0 font-mono text-[11px] text-[#52d19a] tabular-nums">
                  −{bottlenecks.parallelGainPct}% en paralelo
                </span>
              )}
            </div>

            {bottlenecks.afkBottlenecks.length === 0 ? (
              <p className="py-5 text-center text-[13px] text-[#85858e]">
                Asigna FarmCards o tasas manuales para identificar los cuellos de botella.
              </p>
            ) : (
              <div className="space-y-2.5">
                {bottlenecks.afkBottlenecks.map((item) => (
                  <div key={item.itemId} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[12.5px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <CubeIcon itemId={item.itemId} className="w-5 h-5 shrink-0" />
                        <span className="truncate font-medium text-[#f2f2f0]">{item.name}</span>
                        {item.isCritical && (
                          <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.05em] text-[#f2f2f0]">
                            Ruta crítica
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 font-mono text-[11.5px] text-[#b2b2b8] tabular-nums">
                        {formatDuration(item.hoursExpected)} · {item.sharePct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        style={{ width: `${Math.max(3, item.sharePct)}%` }}
                        className={`h-full rounded-full ${
                          item.isCritical ? 'bg-[#f2f2f0]' : 'bg-white/30'
                        }`}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#85858e]">
                      <span className="truncate">{item.farmName}</span>
                      <span className="font-mono tabular-nums">
                        {formatNumber(item.missing)} ítems
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recommended Sub-farms / Missing FarmCards */}
          <div className="rounded-[16px] border border-white/[0.08] bg-[#111114] p-5 space-y-3.5">
            <div className="border-b border-white/[0.07] pb-3">
              <h3 className="flex items-center gap-2 text-[14.5px] font-semibold text-[#f2f2f0]">
                <GitBranch className="h-4 w-4 text-[#f5b84a]" />
                Orden sugerido de sub-granjas
              </h3>
              <p className="mt-0.5 text-[12.5px] text-[#85858e]">
                Prioriza los huecos que más materiales y recetas desbloquean en tu plan.
              </p>
            </div>

            {bottlenecks.recommendedSubFarms.length === 0 ? (
              <p className="py-5 text-center text-[13px] text-[#52d19a]">
                Todas las materias primas faltantes ya tienen cobertura asignada.
              </p>
            ) : (
              <ul className="divide-y divide-white/[0.06]">
                {bottlenecks.recommendedSubFarms.map((sub) => (
                  <li
                    key={sub.itemId}
                    className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-[7px] border border-white/10 bg-[#0b0b0f] font-mono text-[11px] font-semibold text-[#b2b2b8] tabular-nums">
                        {sub.rank}
                      </span>
                      <CubeIcon itemId={sub.itemId} className="w-6 h-6 shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-[13px] font-semibold text-[#f2f2f0]">
                            {sub.name}
                          </span>
                          <span
                            className={`shrink-0 font-mono text-[9.5px] uppercase tracking-[0.05em] ${
                              sub.priority === 'alta'
                                ? 'text-[#ff6b6b]'
                                : sub.priority === 'media'
                                  ? 'text-[#f5b84a]'
                                  : 'text-[#85858e]'
                            }`}
                          >
                            {sub.priority}
                          </span>
                        </div>
                        <p className="truncate text-[11.5px] text-[#85858e]">
                          {sub.reason}
                        </p>
                      </div>
                    </div>

                    {onQuickCreateFarmCard && (
                      <button
                        type="button"
                        onClick={() => onQuickCreateFarmCard(sub.itemId)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-[8px] border border-[#f2f2f0]/40 bg-[#f2f2f0]/[0.1] px-2.5 py-1 text-[11.5px] font-semibold text-[#e5a93c] hover:bg-[#f2f2f0]/[0.18]"
                      >
                        <Plus className="h-3 w-3" />
                        FarmCard
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
