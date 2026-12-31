import { AlertTriangle } from 'lucide-react';
import { CubeIcon } from './CubeIcon';
import { getItemName, normalizeItemId } from '../data/recipes';
import { formatDuration, formatNumber } from '../lib/planner';
import type { PlannedMaterialRow, ProjectPlan, RoiConfig, RoiResult } from '../types/datum';

interface RoiViewProps {
  project: ProjectPlan;
  rawRows: PlannedMaterialRow[];
  roi: RoiResult;
  onUpdateRoi: (patch: Partial<RoiConfig>) => void;
}

const COMMON_OUTPUTS = [
  'iron_ingot',
  'gold_ingot',
  'copper_ingot',
  'redstone',
  'cobblestone',
  'stone',
  'oak_log',
  'glass',
  'gunpowder',
  'bone_meal',
  'slime_ball',
  'quartz',
];

export function RoiView({ project, rawRows, roi, onUpdateRoi }: RoiViewProps) {
  const topCostRows = [...rawRows]
    .filter((r) => (r.hoursExpected ?? 0) > 0)
    .sort((a, b) => (b.hoursExpected ?? 0) - (a.hoursExpected ?? 0))
    .slice(0, 8);

  const width = 640;
  const height = 220;
  const padL = 56;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxHour = Math.max(1, ...roi.curvePoints.map((p) => p.hour));
  const maxVal = Math.max(1, ...roi.curvePoints.map((p) => Math.max(p.costLine, p.produced)));
  const xOf = (h: number) => padL + (h / maxHour) * plotW;
  const yOf = (v: number) => padT + plotH - (v / maxVal) * plotH;
  const costY = yOf(roi.curvePoints[0]?.costLine ?? 0);
  const producedPath = roi.curvePoints
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${xOf(p.hour).toFixed(1)} ${yOf(p.produced).toFixed(1)}`)
    .join(' ');
  const paybackX =
    roi.effectivePaybackHours !== null && roi.effectivePaybackHours <= maxHour
      ? xOf(roi.effectivePaybackHours)
      : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 rounded-[16px] border border-white/[0.08] bg-[#111114] p-5 space-y-4">
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#f2f2f0]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#f2f2f0]" />
              Retorno de inversión
            </h2>
            <p className="mt-1 text-[13px] text-[#85858e]">
              Indica qué producirá esta máquina y compáralo con el tiempo invertido en sus materiales.
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label className="mb-1 block font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#85858e]">
                Ítem principal producido
              </label>
              <div className="flex items-center gap-2">
                <CubeIcon
                  itemId={project.roi.outputItemId || 'iron_ingot'}
                  className="w-8 h-8 drop-shadow-[0_3px_5px_rgba(0,0,0,0.35)]"
                />
                <select
                  value={COMMON_OUTPUTS.includes(project.roi.outputItemId) ? project.roi.outputItemId : 'custom'}
                  onChange={(e) => {
                    if (e.target.value !== 'custom') onUpdateRoi({ outputItemId: e.target.value });
                  }}
                  className="flex-1 rounded-[10px] border border-white/10 bg-[#0e0e11] px-2.5 py-2 text-[13px] text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
                >
                  {COMMON_OUTPUTS.map((id) => (
                    <option key={id} value={id} className="bg-[#16161a]">
                      {getItemName(id)}
                    </option>
                  ))}
                  {!COMMON_OUTPUTS.includes(project.roi.outputItemId) && (
                    <option value="custom" className="bg-[#16161a]">
                      {project.roi.outputItemId}
                    </option>
                  )}
                </select>
                <input
                  type="text"
                  value={project.roi.outputItemId}
                  onChange={(e) => onUpdateRoi({ outputItemId: normalizeItemId(e.target.value) })}
                  aria-label="ID de ítem producido"
                  className="w-32 rounded-[10px] border border-white/10 bg-[#0e0e11] px-2.5 py-2 font-mono text-[12px] text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#85858e]">
                  Producción / h
                </label>
                <input
                  type="number"
                  min={1}
                  value={project.roi.outputPerHour}
                  onChange={(e) =>
                    onUpdateRoi({ outputPerHour: Math.max(1, Number(e.target.value) || 1) })
                  }
                  className="w-full rounded-[10px] border border-white/10 bg-[#0e0e11] px-3 py-2 font-mono text-[13px] tabular-nums text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#85858e]">
                  Base de cálculo
                </label>
                <select
                  value={project.roi.referenceCostUnit}
                  onChange={(e) =>
                    onUpdateRoi({
                      referenceCostUnit: e.target.value as RoiConfig['referenceCostUnit'],
                    })
                  }
                  className="w-full rounded-[10px] border border-white/10 bg-[#0e0e11] px-2.5 py-2 text-[13px] text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
                >
                  <option value="same_item" className="bg-[#16161a]">Mismo material</option>
                  <option value="hours_equiv" className="bg-[#16161a]">Horas equivalentes</option>
                </select>
              </div>
            </div>
          </div>

          {roi.missingInputsWarning > 0 && (
            <div className="flex items-start gap-2 rounded-[11px] border border-[#f5b84a]/35 bg-[#f5b84a]/[0.08] px-3 py-2.5 text-[12px] text-[#f4d9a4]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#f5b84a]" />
              <span>
                Hay {roi.missingInputsWarning} materiales sin FarmCard; el costo en horas no los incluye aún.
              </span>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 rounded-[16px] border border-white/[0.08] bg-[#111114] p-5 flex flex-col justify-between gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 border-b border-white/[0.08] pb-4">
            <div>
              <div className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#85858e]">
                Se paga sola en
              </div>
              <div className="mt-1.5 text-[28px] font-bold leading-none tracking-[-0.02em] text-[#f2f2f0] tabular-nums">
                {formatDuration(roi.effectivePaybackHours)}
              </div>
            </div>
            <div>
              <div className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#85858e]">
                Costo materiales
              </div>
              <div className="mt-1.5 text-[28px] font-bold leading-none tracking-[-0.02em] text-[#f2f2f0] tabular-nums">
                {formatDuration(roi.buildCostHoursExpected)}
              </div>
            </div>
            <div>
              <div className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#85858e]">
                {roi.sameItemRequired > 0 ? `${roi.outputItemName} usado` : 'Producción / h'}
              </div>
              <div className="mt-1.5 text-[28px] font-bold leading-none tracking-[-0.02em] text-[#f2f2f0] tabular-nums">
                {roi.sameItemRequired > 0
                  ? formatNumber(roi.sameItemRequired)
                  : formatNumber(roi.outputPerHour)}
              </div>
            </div>
          </div>

          <p className="text-[13px] text-[#b2b2b8]">{roi.note}</p>

          {roi.hasData ? (
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${width} ${height}`}
                className="w-full h-auto max-h-[220px]"
                role="img"
                aria-label="Curva de recuperación de inversión"
              >
                {[0, 0.5, 1].map((t) => {
                  const y = padT + plotH * (1 - t);
                  return (
                    <g key={t}>
                      <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
                      <text x={padL - 8} y={y + 4} textAnchor="end" fill="#85858e" fontSize="10" fontFamily="JetBrains Mono, monospace">
                        {formatNumber(Math.round(maxVal * t))}
                      </text>
                    </g>
                  );
                })}
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const h = maxHour * t;
                  return (
                    <text key={t} x={xOf(h)} y={height - 10} textAnchor="middle" fill="#85858e" fontSize="10" fontFamily="JetBrains Mono, monospace">
                      {formatNumber(Math.round(h * 10) / 10)} h
                    </text>
                  );
                })}
                <line x1={padL} y1={costY} x2={width - padR} y2={costY} stroke="#b2b2b8" strokeDasharray="4 4" strokeWidth="1.5" />
                <text x={width - padR} y={Math.max(12, costY - 6)} textAnchor="end" fill="#b2b2b8" fontSize="10">
                  Costo de construcción
                </text>
                <path d={producedPath} fill="none" stroke="#f2f2f0" strokeWidth="2.5" />
                {paybackX !== null && (
                  <g>
                    <line x1={paybackX} y1={costY} x2={paybackX} y2={padT + plotH} stroke="#52d19a" strokeDasharray="3 3" strokeWidth="1" />
                    <circle cx={paybackX} cy={costY} r="5.5" fill="#52d19a" stroke="#111114" strokeWidth="2" />
                  </g>
                )}
              </svg>
            </div>
          ) : (
            <div className="py-8 text-center text-[13px] text-[#85858e]">
              Sin datos suficientes para graficar la curva de retorno.
            </div>
          )}
        </div>
      </div>

      <div className="rounded-[16px] border border-white/[0.08] bg-[#111114] p-5">
        <h3 className="mb-3 flex items-center gap-2 text-[14.5px] font-semibold text-[#f2f2f0]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#f2f2f0]" />
          Principales costos en tiempo de recolección
        </h3>
        {topCostRows.length === 0 ? (
          <p className="text-[13px] text-[#85858e]">
            Todos los materiales con FarmCard ya están cubiertos en stock.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-white/[0.08] text-left font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#85858e]">
                  <th className="pb-2 pr-3">Material</th>
                  <th className="pb-2 px-3 text-right">Faltan</th>
                  <th className="pb-2 px-3">Origen</th>
                  <th className="pb-2 pl-3 text-right">Tiempo invertido</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {topCostRows.map((r) => (
                  <tr key={r.itemId}>
                    <td className="py-2.5 pr-3 font-medium text-[#f2f2f0]">
                      <div className="flex items-center gap-2.5">
                        <CubeIcon itemId={r.itemId} className="w-6 h-6" />
                        <span>{r.name}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#b2b2b8]">
                      {formatNumber(r.missing)}
                    </td>
                    <td className="py-2.5 px-3 text-[#b2b2b8]">
                      {r.farmCard ? r.farmCard.maquina : 'Manual'}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-[#f2f2f0]">
                      {formatDuration(r.hoursExpected)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
