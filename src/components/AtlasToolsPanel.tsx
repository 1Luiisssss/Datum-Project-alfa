import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  RotateCcw,
} from 'lucide-react';
import {
  computeMsptBudget,
  convertPortalCoords,
  detectPortalConflicts,
  MSPT_LIMIT,
} from '../lib/atlasTools';
import { AtlasPortalMap } from './AtlasPortalMap';
import type { AtlasMachine } from '../types/atlas';
import type { FarmCard } from '../types/datum';

interface AtlasToolsPanelProps {
  machines: AtlasMachine[];
  farmCards: FarmCard[];
  onCopyText: (text: string) => void;
}

type ToolTab = 'mspt' | 'portals';

export function AtlasToolsPanel({ machines, farmCards, onCopyText }: AtlasToolsPanelProps) {
  const [open, setOpen] = useState(true);
  const [activeTool, setActiveTool] = useState<ToolTab>('mspt');

  // MSPT what-if simulator overrides (ephemeral, never mutates saved Atlas statuses)
  const [simOverrides, setSimOverrides] = useState<Record<string, boolean>>({});
  const hasOverrides = Object.keys(simOverrides).length > 0;

  // Portal calculator state
  const [sourceDim, setSourceDim] = useState<'Overworld' | 'Nether'>('Overworld');
  const [px, setPx] = useState('142');
  const [py, setPy] = useState('64');
  const [pz, setPz] = useState('-216');

  const mspt = useMemo(
    () => computeMsptBudget(machines, farmCards, simOverrides),
    [machines, farmCards, simOverrides]
  );

  const portalConv = useMemo(() => {
    const parsedX = Number(px);
    const parsedY = py.trim() === '' ? 64 : Number(py);
    const parsedZ = Number(pz);
    return convertPortalCoords(
      sourceDim,
      Number.isFinite(parsedX) ? parsedX : 0,
      Number.isFinite(parsedY) ? parsedY : 64,
      Number.isFinite(parsedZ) ? parsedZ : 0
    );
  }, [sourceDim, px, py, pz]);

  const portalScan = useMemo(
    () => detectPortalConflicts(portalConv.netherCoords.x, portalConv.netherCoords.z, machines),
    [portalConv.netherCoords.x, portalConv.netherCoords.z, machines]
  );

  const toggleSim = (machineId: string, currentActive: boolean) => {
    setSimOverrides((prev) => ({ ...prev, [machineId]: !currentActive }));
  };

  const statusColor =
    mspt.status === 'critical'
      ? 'text-[#ff6b6b]'
      : mspt.status === 'warn'
        ? 'text-[#f5b84a]'
        : 'text-[#52d19a]';

  const barColor =
    mspt.status === 'critical'
      ? 'bg-[#ff6b6b]'
      : mspt.status === 'warn'
        ? 'bg-[#f5b84a]'
        : 'bg-[#52d19a]';

  return (
    <div className="rounded-[20px] border border-white/[0.08] bg-[#111114] overflow-hidden">
      {/* Compact header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-white/[0.07]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveTool('mspt');
              setOpen(true);
            }}
            className={`inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${
              activeTool === 'mspt' && open
                ? 'bg-[#f2f2f0] text-[#0b0b0d]'
                : 'border border-white/10 bg-[#0b0b0f] text-[#b2b2b8] hover:text-[#f2f2f0]'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            Presupuesto MSPT
            <span className={`font-mono text-[11px] tabular-nums ${activeTool === 'mspt' && open ? 'text-[#0b0b0d]/70' : statusColor}`}>
              {mspt.totalMspt}/{MSPT_LIMIT}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTool('portals');
              setOpen(true);
            }}
            className={`inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${
              activeTool === 'portals' && open
                ? 'bg-[#f2f2f0] text-[#0b0b0d]'
                : 'border border-white/10 bg-[#0b0b0f] text-[#b2b2b8] hover:text-[#f2f2f0]'
            }`}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Portales Nether ↔ Overworld
            {portalScan.conflicts.some((c) => c.severity === 'conflict') && (
              <span className="h-1.5 w-1.5 rounded-full bg-[#ff6b6b]" />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1 rounded-[8px] border border-white/10 bg-[#0b0b0f] px-2.5 py-1 text-[11.5px] text-[#b2b2b8] hover:text-[#f2f2f0]"
        >
          {open ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              Ocultar
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              Abrir herramientas
            </>
          )}
        </button>
      </div>

      {open && activeTool === 'mspt' && (
        <div className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <span className={`text-[28px] font-bold leading-none tabular-nums ${statusColor}`}>
                  {mspt.totalMspt.toFixed(1)}
                </span>
                <span className="font-mono text-[13px] text-[#85858e] tabular-nums">
                  / {MSPT_LIMIT} mspt ({mspt.budgetPct}%) · ~{mspt.estimatedTps} TPS est.
                </span>
              </div>
              <p className="text-[12.5px] text-[#85858e]">
                Suma conservadora del <span className="font-mono">mspt_promedio</span> de las FarmCards vinculadas a tus máquinas activas.
                {mspt.activeUnmeasuredCount > 0 && (
                  <span className="text-[#f4d9a4]">
                    {' '}
                    ({mspt.activeUnmeasuredCount} máquina{mspt.activeUnmeasuredCount === 1 ? '' : 's'} activa{mspt.activeUnmeasuredCount === 1 ? '' : 's'} sin FarmCard vinculada.)
                  </span>
                )}
              </p>
            </div>

            {hasOverrides && (
              <button
                type="button"
                onClick={() => setSimOverrides({})}
                className="inline-flex items-center gap-1.5 rounded-[9px] border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[12px] font-medium text-[#f2f2f0] hover:bg-white/[0.08]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Volver al estado real
              </button>
            )}
          </div>

          {/* 50 mspt budget bar */}
          <div className="space-y-1.5">
            <div className="relative h-3 w-full overflow-hidden rounded-full bg-white/[0.07]">
              <div
                style={{ width: `${mspt.budgetPct}%` }}
                className={`h-full rounded-full transition-all duration-200 ${barColor}`}
              />
              {/* 35 mspt caution marker (70%) */}
              <div
                title="Umbral de precaución: 35 mspt"
                className="absolute top-0 bottom-0 left-[70%] w-px bg-white/30"
              />
              {/* 45 mspt critical marker (90%) */}
              <div
                title="Umbral crítico: 45 mspt"
                className="absolute top-0 bottom-0 left-[90%] w-px bg-[#ff6b6b]/70"
              />
            </div>
            <div className="relative h-4 whitespace-nowrap font-mono text-[10px] text-[#85858e] tabular-nums">
              <span className="absolute left-0">0 mspt</span>
              <span className="absolute left-[70%] -translate-x-1/2">
                35<span className="hidden sm:inline"> mspt (ajustado)</span>
              </span>
              <span className="absolute left-[90%] -translate-x-1/2">
                45<span className="hidden sm:inline"> mspt (límite)</span>
              </span>
              <span className="absolute right-0">
                50<span className="hidden sm:inline"> mspt (20 TPS)</span>
              </span>
            </div>
          </div>

          {/* Interactive machine simulator list */}
          {mspt.items.length === 0 ? (
            <p className="py-4 text-center text-[13px] text-[#85858e]">
              Registra máquinas y vincúlalas a una FarmCard para simular el presupuesto de MSPT.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
              {mspt.items.map(({ machine, mspt: val, simulatedActive }) => (
                <button
                  key={machine.id}
                  type="button"
                  onClick={() => toggleSim(machine.id, simulatedActive)}
                  className={`flex items-center justify-between gap-2.5 rounded-[11px] border px-3 py-2 text-left transition-colors ${
                    simulatedActive
                      ? 'border-[#f2f2f0]/35 bg-[#f2f2f0]/[0.06] hover:bg-[#f2f2f0]/[0.1]'
                      : 'border-white/[0.07] bg-[#0b0b0f] opacity-65 hover:opacity-100'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          simulatedActive ? 'bg-[#52d19a]' : 'bg-[#85858e]'
                        }`}
                      />
                      <span className="truncate text-[12.5px] font-semibold text-[#f2f2f0]">
                        {machine.name}
                      </span>
                    </div>
                    <p className="mt-0.5 pl-3.5 font-mono text-[10.5px] text-[#85858e]">
                      {simulatedActive ? 'Simulada: encendida' : 'Simulada: apagada'}
                      {machine.id in simOverrides ? ' *' : ''}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[12px] font-semibold text-[#f2f2f0] tabular-nums">
                    {val !== null ? `${val.toFixed(1)} ms` : 's/d'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {open && activeTool === 'portals' && (
        <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Controls & results */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-[10px] border border-white/10 bg-[#0b0b0f] p-1 text-[12px]">
                <button
                  type="button"
                  onClick={() => setSourceDim('Overworld')}
                  className={`rounded-[7px] px-3 py-1.5 font-medium transition-colors ${
                    sourceDim === 'Overworld'
                      ? 'bg-[#f2f2f0] text-[#0b0b0d] font-semibold'
                      : 'text-[#85858e] hover:text-[#f2f2f0]'
                  }`}
                >
                  Overworld → Nether
                </button>
                <button
                  type="button"
                  onClick={() => setSourceDim('Nether')}
                  className={`rounded-[7px] px-3 py-1.5 font-medium transition-colors ${
                    sourceDim === 'Nether'
                      ? 'bg-[#f2f2f0] text-[#0b0b0d] font-semibold'
                      : 'text-[#85858e] hover:text-[#f2f2f0]'
                  }`}
                >
                  Nether → Overworld
                </button>
              </div>
              <span className="font-mono text-[10.5px] text-[#85858e]">
                Escala vanilla 1:8 · Radio de enlace ±16 Nether
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <label className="grid gap-1 text-[11.5px] text-[#b2b2b8]">
                <span className="font-mono uppercase">X ({sourceDim})</span>
                <input
                  type="number"
                  value={px}
                  onChange={(e) => setPx(e.target.value)}
                  className="rounded-[10px] border border-white/12 bg-[#0b0b0f] px-3 py-2 font-mono text-[14px] text-[#f2f2f0] tabular-nums focus:border-[#f2f2f0]/50 focus:outline-none"
                />
              </label>
              <label className="grid gap-1 text-[11.5px] text-[#b2b2b8]">
                <span className="font-mono uppercase">Y</span>
                <input
                  type="number"
                  value={py}
                  onChange={(e) => setPy(e.target.value)}
                  className="rounded-[10px] border border-white/12 bg-[#0b0b0f] px-3 py-2 font-mono text-[14px] text-[#f2f2f0] tabular-nums focus:border-[#f2f2f0]/50 focus:outline-none"
                />
              </label>
              <label className="grid gap-1 text-[11.5px] text-[#b2b2b8]">
                <span className="font-mono uppercase">Z ({sourceDim})</span>
                <input
                  type="number"
                  value={pz}
                  onChange={(e) => setPz(e.target.value)}
                  className="rounded-[10px] border border-white/12 bg-[#0b0b0f] px-3 py-2 font-mono text-[14px] text-[#f2f2f0] tabular-nums focus:border-[#f2f2f0]/50 focus:outline-none"
                />
              </label>
            </div>

            {/* Output pair */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="rounded-[12px] border border-[#f2f2f0]/35 bg-[#f2f2f0]/[0.07] px-3.5 py-3 space-y-1.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.07em] text-[#e5a93c]">
                  Portal destino · {portalConv.targetDim}
                </p>
                <p className="font-mono text-[18px] font-bold text-[#f2f2f0] tabular-nums">
                  {portalConv.target.x}, {portalConv.target.y}, {portalConv.target.z}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onCopyText(
                      `/tp @s ${portalConv.target.x} ${portalConv.target.y} ${portalConv.target.z}`
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-[7px] border border-[#f2f2f0]/35 bg-[#0b0b0f]/70 px-2 py-1 font-mono text-[10.5px] text-[#e5a93c] hover:bg-[#0b0b0f]"
                >
                  <Copy className="h-3 w-3" />
                  Copiar /tp {portalConv.targetDim}
                </button>
              </div>

              <div className="rounded-[12px] border border-white/[0.08] bg-[#0b0b0f] px-3.5 py-3 space-y-1.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.07em] text-[#85858e]">
                  Origen · {portalConv.sourceDim}
                </p>
                <p className="font-mono text-[18px] font-bold text-[#f2f2f0] tabular-nums">
                  {portalConv.source.x}, {portalConv.source.y}, {portalConv.source.z}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onCopyText(
                      `/tp @s ${portalConv.source.x} ${portalConv.source.y} ${portalConv.source.z}`
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-[7px] border border-white/10 bg-white/[0.04] px-2 py-1 font-mono text-[10.5px] text-[#b2b2b8] hover:text-[#f2f2f0]"
                >
                  <Copy className="h-3 w-3" />
                  Copiar /tp {portalConv.sourceDim}
                </button>
              </div>
            </div>

            {/* Conflict detector */}
            <div
              className={`rounded-[12px] border px-3.5 py-2.5 text-[12.5px] space-y-1.5 ${
                portalScan.conflicts.some((c) => c.severity === 'conflict')
                  ? 'border-[#ff6b6b]/35 bg-[#ff6b6b]/[0.08] text-[#ffb3ad]'
                  : portalScan.conflicts.length > 0
                    ? 'border-[#f5b84a]/35 bg-[#f5b84a]/[0.08] text-[#f4d9a4]'
                    : 'border-[#52d19a]/30 bg-[#52d19a]/[0.06] text-[#8be6be]'
              }`}
            >
              {portalScan.conflicts.length === 0 ? (
                <p className="inline-flex items-center gap-2 font-medium">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Sin riesgo de cruce con ninguna máquina registrada en Atlas.
                </p>
              ) : (
                <>
                  <p className="inline-flex items-center gap-2 font-semibold">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    {portalScan.conflicts.some((c) => c.severity === 'conflict')
                      ? '¡Riesgo alto de cruce de portales!'
                      : 'Máquina cercana en el mapa de portales'}
                  </p>
                  <ul className="space-y-1 text-[12px]">
                    {portalScan.conflicts.map((c) => (
                      <li key={c.machine.id} className="font-mono tabular-nums">
                        • {c.machine.name} ({c.machine.dimension}) — a {c.netherDistance} bloq. en Nether ({c.overworldDistance} en Overworld)
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>

          {/* Interactive tactical Minecraft chunk radar */}
          <div className="lg:col-span-5">
            <AtlasPortalMap
              portalNetherX={portalConv.netherCoords.x}
              portalNetherZ={portalConv.netherCoords.z}
              portalOverworldX={portalConv.overworldCoords.x}
              portalOverworldZ={portalConv.overworldCoords.z}
              plottedMachines={portalScan.plottedMachines}
              farmCards={farmCards}
              onSelectCoords={(dim, x, y, z) => {
                setSourceDim(dim);
                setPx(String(x));
                setPy(String(y));
                setPz(String(z));
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
