import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Dices,
  ExternalLink,
  Grid3x3,
  Maximize2,
  Minus,
  Plus,
} from 'lucide-react';
import { CubeIcon } from './CubeIcon';
import {
  hashSeed,
  renderBiomeImageData,
  sampleWorldAt,
  type BiomeDimension,
} from '../lib/biomeMapRenderer';
import type { AtlasMachine } from '../types/atlas';
import type { FarmCard } from '../types/datum';

export interface PlottedAtlasMachine {
  machine: AtlasMachine;
  netherX: number;
  netherZ: number;
  distance: number;
  status: 'conflict' | 'close' | 'safe';
}

interface AtlasPortalMapProps {
  portalNetherX: number;
  portalNetherZ: number;
  portalOverworldX: number;
  portalOverworldZ: number;
  plottedMachines: PlottedAtlasMachine[];
  farmCards: FarmCard[];
  onSelectCoords?: (dim: 'Overworld' | 'Nether', x: number, y: number, z: number) => void;
}

const NETHER_ZOOMS = [48, 96, 192, 384, 768];
const CANVAS_RES = 160; // crisp pixelated Minecraft filled-map resolution
const VIEW_SIZE = 320;
const SEED_STORAGE_KEY = 'datum_atlas_world_seed';

function loadSavedSeed(): string {
  try {
    return localStorage.getItem(SEED_STORAGE_KEY) ?? '-4815162342';
  } catch {
    return '-4815162342';
  }
}

export function AtlasPortalMap({
  portalNetherX,
  portalNetherZ,
  portalOverworldX,
  portalOverworldZ,
  plottedMachines,
  farmCards,
  onSelectCoords,
}: AtlasPortalMapProps) {
  const [mapDim, setMapDim] = useState<BiomeDimension>('Overworld');
  const [zoomIdx, setZoomIdx] = useState<number>(1); // ±96 Nether / ±768 Overworld
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [seedInput, setSeedInput] = useState<string>(loadSavedSeed);
  const [appliedSeed, setAppliedSeed] = useState<string>(loadSavedSeed);

  // Pan offset in current dimension blocks relative to the target portal
  const [panOffset, setPanOffset] = useState<{ x: number; z: number }>({ x: 0, z: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origZ: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [hoverInfo, setHoverInfo] = useState<{
    x: number;
    z: number;
    biomeLabel: string;
    biomeRgb: [number, number, number];
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);

  const isNether = mapDim === 'Nether';
  const scale = isNether ? 1 : 8;
  const portalX = isNether ? portalNetherX : portalOverworldX;
  const portalZ = isNether ? portalNetherZ : portalOverworldZ;
  const centerX = portalX + panOffset.x;
  const centerZ = portalZ + panOffset.z;
  const halfBlocks = NETHER_ZOOMS[zoomIdx] * scale;
  const linkRadius = isNether ? 16 : 128;

  const seedHash = useMemo(() => hashSeed(appliedSeed), [appliedSeed]);

  // Reset pan smoothly when switching dimensions so the portal stays centered
  const switchDimension = (next: BiomeDimension) => {
    setMapDim(next);
    setPanOffset({ x: 0, z: 0 });
  };

  // Persist applied seed locally
  const applySeed = (raw: string) => {
    const clean = raw.trim() || '-4815162342';
    setSeedInput(clean);
    setAppliedSeed(clean);
    try {
      localStorage.setItem(SEED_STORAGE_KEY, clean);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  };

  const handleRandomSeed = () => {
    const rnd = String(Math.floor((Math.random() - 0.5) * 2_000_000_000));
    applySeed(rnd);
  };

  // Paint pixelated Minecraft biome & terrain canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = renderBiomeImageData(
      ctx,
      CANVAS_RES,
      centerX,
      centerZ,
      halfBlocks,
      mapDim,
      seedHash
    );
    ctx.putImageData(img, 0, 0);
  }, [centerX, centerZ, halfBlocks, mapDim, seedHash]);

  // Coordinate projection helpers (percentage & SVG space across full square canvas)
  const toNormX = (wx: number) => 0.5 + (wx - centerX) / (halfBlocks * 2);
  const toNormZ = (wz: number) => 0.5 + (wz - centerZ) / (halfBlocks * 2);

  const fcIconMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const fc of farmCards) {
      const item = fc.resultados[0]?.item;
      if (item) map.set(fc.id, item);
    }
    return map;
  }, [farmCards]);

  // Chunk-aligned grid lines (power-of-2 multiples of 16 so lines stay readable at every zoom)
  const gridLines = useMemo(() => {
    const step =
      halfBlocks <= 64
        ? 16
        : halfBlocks <= 128
          ? 32
          : halfBlocks <= 256
            ? 64
            : halfBlocks <= 512
              ? 128
              : halfBlocks <= 1024
                ? 256
                : 512;
    const xLines: Array<{ world: number; svg: number; isAxis: boolean }> = [];
    for (let x = Math.ceil((centerX - halfBlocks) / step) * step; x <= centerX + halfBlocks; x += step) {
      xLines.push({ world: x, svg: toNormX(x) * VIEW_SIZE, isAxis: x === 0 });
    }
    const zLines: Array<{ world: number; svg: number; isAxis: boolean }> = [];
    for (let z = Math.ceil((centerZ - halfBlocks) / step) * step; z <= centerZ + halfBlocks; z += step) {
      zLines.push({ world: z, svg: toNormZ(z) * VIEW_SIZE, isAxis: z === 0 });
    }
    return { step, xLines, zLines };
  }, [centerX, centerZ, halfBlocks]);

  const handleAutoFit = () => {
    let maxNetherDist = 36;
    for (const pm of plottedMachines) {
      const dx = Math.abs(pm.netherX - portalNetherX);
      const dz = Math.abs(pm.netherZ - portalNetherZ);
      if (dx <= 700 && dz <= 700) {
        maxNetherDist = Math.max(maxNetherDist, dx + 22, dz + 22);
      }
    }
    const idx = NETHER_ZOOMS.findIndex((z) => z >= maxNetherDist);
    setZoomIdx(idx >= 0 ? idx : NETHER_ZOOMS.length - 1);
    setPanOffset({ x: 0, z: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: panOffset.x,
      origZ: panOffset.z,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    if (dragRef.current) {
      const dxPx = e.clientX - dragRef.current.startX;
      const dyPx = e.clientY - dragRef.current.startY;
      const blocksPerPxX = (halfBlocks * 2) / rect.width;
      const blocksPerPxZ = (halfBlocks * 2) / rect.height;
      setPanOffset({
        x: Math.round(dragRef.current.origX - dxPx * blocksPerPxX),
        z: Math.round(dragRef.current.origZ - dyPx * blocksPerPxZ),
      });
    }

    const nx = (e.clientX - rect.left) / rect.width;
    const nz = (e.clientY - rect.top) / rect.height;
    const wx = Math.round(centerX + (nx - 0.5) * halfBlocks * 2);
    const wz = Math.round(centerZ + (nz - 0.5) * halfBlocks * 2);
    const sample = sampleWorldAt(wx, wz, mapDim, seedHash);
    setHoverInfo({
      x: wx,
      z: wz,
      biomeLabel: sample.biome.label,
      biomeRgb: sample.biome.rgb,
    });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
    setIsDragging(false);
  };

  // Non-passive wheel listener so zooming over the map never scrolls the page
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.deltaY < 0) {
        setZoomIdx((i) => Math.max(0, i - 1));
      } else if (e.deltaY > 0) {
        setZoomIdx((i) => Math.min(NETHER_ZOOMS.length - 1, i + 1));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const portalNormX = toNormX(portalX);
  const portalNormZ = toNormZ(portalZ);
  const portalSvgX = portalNormX * VIEW_SIZE;
  const portalSvgZ = portalNormZ * VIEW_SIZE;
  const linkHalfPx = (linkRadius / (halfBlocks * 2)) * VIEW_SIZE;
  const portalVisible =
    portalNormX >= -0.02 && portalNormX <= 1.02 && portalNormZ >= -0.02 && portalNormZ <= 1.02;

  const selectedMachine = plottedMachines.find((pm) => pm.machine.id === selectedId) ?? null;

  const chunkbaseUrl = useMemo(() => {
    const dimParam = isNether ? 'nether' : 'overworld';
    return `https://www.chunkbase.com/apps/seed-map#seed=${encodeURIComponent(
      appliedSeed
    )}&platform=java_1_21_4&dimension=${dimParam}&x=${Math.round(portalX)}&z=${Math.round(
      portalZ
    )}&zoom=${isNether ? 0.5 : 0.25}`;
  }, [appliedSeed, isNether, portalX, portalZ]);

  return (
    <div className="rounded-[14px] border border-white/[0.08] bg-[#0b0b0f] p-3.5 space-y-2.5">
      {/* Top toolbar: Dimension toggle + Map controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-[8px] border border-white/10 bg-[#09090b] p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => switchDimension('Overworld')}
            className={`rounded-[6px] px-2.5 py-1 font-medium transition-colors ${
              !isNether
                ? 'bg-[#52d19a] text-[#071610] font-semibold'
                : 'text-[#85858e] hover:text-[#f2f2f0]'
            }`}
          >
            Overworld
          </button>
          <button
            type="button"
            onClick={() => switchDimension('Nether')}
            className={`rounded-[6px] px-2.5 py-1 font-medium transition-colors ${
              isNether
                ? 'bg-[#f2f2f0] text-[#09090b] font-semibold'
                : 'text-[#85858e] hover:text-[#f2f2f0]'
            }`}
          >
            Nether
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowGrid((g) => !g)}
            aria-label="Mostrar u ocultar cuadrícula de chunks"
            title="Cuadrícula de chunks"
            className={`rounded-[6px] border p-1 transition-colors ${
              showGrid
                ? 'border-white/25 bg-white/10 text-[#f2f2f0]'
                : 'border-white/10 bg-[#09090b] text-[#85858e] hover:text-[#f2f2f0]'
            }`}
          >
            <Grid3x3 className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setPanOffset({ x: 0, z: 0 })}
            aria-label="Centrar en el portal"
            title="Centrar en el portal"
            className="rounded-[6px] border border-white/10 bg-[#09090b] p-1 text-[#b2b2b8] hover:text-[#f2f2f0]"
          >
            <Crosshair className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setZoomIdx((i) => Math.max(0, i - 1))}
            disabled={zoomIdx === 0}
            aria-label="Acercar mapa"
            className="rounded-[6px] border border-white/10 bg-[#09090b] p-1 text-[#b2b2b8] hover:text-[#f2f2f0] disabled:opacity-35"
          >
            <Plus className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={handleAutoFit}
            aria-label="Ajustar zoom a máquinas"
            title="Ajustar zoom a máquinas cercanas"
            className="rounded-[6px] border border-white/10 bg-[#09090b] p-1 text-[#b2b2b8] hover:text-[#f2f2f0]"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setZoomIdx((i) => Math.min(NETHER_ZOOMS.length - 1, i + 1))}
            disabled={zoomIdx === NETHER_ZOOMS.length - 1}
            aria-label="Alejar mapa"
            className="rounded-[6px] border border-white/10 bg-[#09090b] p-1 text-[#b2b2b8] hover:text-[#f2f2f0] disabled:opacity-35"
          >
            <Minus className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Seed input bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          applySeed(seedInput);
        }}
        className="flex items-center gap-1.5"
      >
        <label className="flex flex-1 items-center gap-1.5 rounded-[8px] border border-white/10 bg-[#09090b] px-2.5 py-1 text-[11px] focus-within:border-white/30">
          <span className="shrink-0 font-mono text-[10px] uppercase text-[#85858e]">Semilla</span>
          <input
            type="text"
            value={seedInput}
            onChange={(e) => setSeedInput(e.target.value)}
            onBlur={() => {
              if (seedInput.trim() && seedInput.trim() !== appliedSeed) {
                applySeed(seedInput);
              }
            }}
            placeholder="-4815162342"
            className="min-w-0 flex-1 bg-transparent font-mono text-[11.5px] text-[#f2f2f0] tabular-nums focus:outline-none"
          />
        </label>
        <button
          type="button"
          onClick={handleRandomSeed}
          title="Generar semilla aleatoria"
          aria-label="Generar semilla aleatoria"
          className="rounded-[8px] border border-white/10 bg-[#09090b] p-1.5 text-[#b2b2b8] hover:text-[#f2f2f0]"
        >
          <Dices className="h-3.5 w-3.5" />
        </button>
        <a
          href={chunkbaseUrl}
          target="_blank"
          rel="noopener noreferrer"
          title="Abrir esta semilla y coordenadas exactas en Chunkbase"
          className="inline-flex shrink-0 items-center gap-1 rounded-[8px] border border-white/10 bg-[#09090b] px-2 py-1.5 font-mono text-[10px] text-[#b2b2b8] hover:border-white/25 hover:text-[#f2f2f0]"
        >
          Chunkbase
          <ExternalLink className="h-2.5 w-2.5" />
        </a>
      </form>

      {/* Pixelated Minecraft Biome Map Canvas + Overlays */}
      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          handlePointerUp();
          setHoverInfo(null);
        }}
        className={`relative aspect-square w-full overflow-hidden rounded-[11px] border border-white/15 bg-[#09090b] select-none touch-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <canvas
          ref={canvasRef}
          width={CANVAS_RES}
          height={CANVAS_RES}
          className="block h-full w-full [image-rendering:pixelated]"
        />

        {/* Crisp SVG grid, link box & distance lines */}
        <svg
          viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}
          className="pointer-events-none absolute inset-0 h-full w-full"
          role="img"
          aria-label={`Mapa de biomas y portales en ${mapDim}`}
        >
          {showGrid &&
            gridLines.xLines.map((gl) => (
              <line
                key={`gx-${gl.world}`}
                x1={gl.svg}
                y1={0}
                x2={gl.svg}
                y2={VIEW_SIZE}
                stroke={gl.isAxis ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.16)'}
                strokeWidth={gl.isAxis ? 1.1 : 0.6}
              />
            ))}
          {showGrid &&
            gridLines.zLines.map((gl) => (
              <line
                key={`gz-${gl.world}`}
                x1={0}
                y1={gl.svg}
                x2={VIEW_SIZE}
                y2={gl.svg}
                stroke={gl.isAxis ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.16)'}
                strokeWidth={gl.isAxis ? 1.1 : 0.6}
              />
            ))}

          {/* Vanilla portal search square (±16 Nether / ±128 Overworld) */}
          <rect
            x={portalSvgX - linkHalfPx}
            y={portalSvgZ - linkHalfPx}
            width={linkHalfPx * 2}
            height={linkHalfPx * 2}
            fill={isNether ? 'rgba(242, 242, 240, 0.16)' : 'rgba(168, 85, 247, 0.14)'}
            stroke={isNether ? 'rgba(255, 196, 152, 0.92)' : 'rgba(233, 213, 255, 0.92)'}
            strokeWidth="1.4"
            strokeDasharray="4 2.5"
          />

          {/* Distance lines from target portal to visible machines */}
          {plottedMachines.map((pm) => {
            const mx = isNether ? pm.netherX : pm.netherX * 8;
            const mz = isNether ? pm.netherZ : pm.netherZ * 8;
            const tx = toNormX(mx) * VIEW_SIZE;
            const tz = toNormZ(mz) * VIEW_SIZE;
            if (tx < -12 || tx > VIEW_SIZE + 12 || tz < -12 || tz > VIEW_SIZE + 12) return null;
            const stroke =
              pm.status === 'conflict'
                ? '#ff6b6b'
                : pm.status === 'close'
                  ? '#ffd166'
                  : 'rgba(255,255,255,0.75)';
            const distLabel = isNether ? Math.round(pm.distance) : Math.round(pm.distance * 8);
            const midX = (portalSvgX + tx) / 2;
            const midY = (portalSvgZ + tz) / 2;
            return (
              <g key={`ln-${pm.machine.id}`}>
                <line
                  x1={portalSvgX}
                  y1={portalSvgZ}
                  x2={tx}
                  y2={tz}
                  stroke="#09090b"
                  strokeOpacity="0.65"
                  strokeWidth="2.8"
                  strokeDasharray="3.5 2.5"
                />
                <line
                  x1={portalSvgX}
                  y1={portalSvgZ}
                  x2={tx}
                  y2={tz}
                  stroke={stroke}
                  strokeWidth="1.3"
                  strokeDasharray="3.5 2.5"
                />
                {pm.distance >= 4 && (
                  <text
                    x={midX}
                    y={midY - 3}
                    textAnchor="middle"
                    fontSize="8.5"
                    fontWeight="700"
                    fontFamily="monospace"
                    fill="#f2f2f0"
                    stroke="#09090b"
                    strokeWidth="2.4"
                    paintOrder="stroke"
                  >
                    {distLabel}m
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {/* Compass badges */}
        <span className="pointer-events-none absolute top-1.5 left-1/2 -translate-x-1/2 rounded-[4px] bg-[#09090b]/75 px-1.5 py-px font-mono text-[8.5px] font-bold text-[#f2f2f0]">
          N
        </span>
        <span className="pointer-events-none absolute top-1.5 right-1.5 rounded-[4px] bg-[#09090b]/75 px-1.5 py-px font-mono text-[8.5px] text-[#b2b2b8] tabular-nums">
          ±{halfBlocks} · {gridLines.step}m
        </span>

        {/* Nether Portal obsidian/purple frame marker */}
        {portalVisible && (
          <div
            style={{ left: `${portalNormX * 100}%`, top: `${portalNormZ * 100}%` }}
            title={`Portal (${mapDim}) · ${Math.round(portalX)}, ${Math.round(portalZ)}`}
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
          >
            <div className="h-5 w-4 rounded-[3px] border-[2px] border-[#1f122b] bg-[#9b4dca] shadow-[0_0_12px_rgba(168,85,247,0.9)] flex items-center justify-center">
              <div className="h-2.5 w-1.5 rounded-[1px] bg-[#e9b3ff]" />
            </div>
            <span className="mt-0.5 rounded-[3px] bg-[#09090b]/85 px-1 py-px font-mono text-[8px] font-bold text-[#f2f2f0] tabular-nums">
              {Math.round(portalX)}, {Math.round(portalZ)}
            </span>
          </div>
        )}

        {/* Atlas machine pins with real CubeIcons */}
        {plottedMachines.map((pm) => {
          const mx = isNether ? pm.netherX : pm.netherX * 8;
          const mz = isNether ? pm.netherZ : pm.netherZ * 8;
          const nx = toNormX(mx);
          const nz = toNormZ(mz);
          const outOfBounds = nx < 0.03 || nx > 0.97 || nz < 0.03 || nz > 0.97;
          const leftPct = Math.max(4, Math.min(96, nx * 100));
          const topPct = Math.max(4, Math.min(96, nz * 100));
          const iconId = pm.machine.linkedFarmCardId
            ? fcIconMap.get(pm.machine.linkedFarmCardId)
            : undefined;
          const isSelected = selectedId === pm.machine.id;

          const borderClass =
            pm.status === 'conflict'
              ? 'border-[#ff6b6b] bg-[#2a1111]'
              : pm.status === 'close'
                ? 'border-[#f5b84a] bg-[#261d0e]'
                : 'border-[#52d19a] bg-[#0e2019]';

          return (
            <button
              key={pm.machine.id}
              type="button"
              onClick={() => {
                setSelectedId(pm.machine.id);
                if (onSelectCoords) {
                  const targetDim = pm.machine.dimension === 'Nether' ? 'Nether' : 'Overworld';
                  onSelectCoords(
                    targetDim,
                    pm.machine.coords.x,
                    pm.machine.coords.y,
                    pm.machine.coords.z
                  );
                }
              }}
              style={{ left: `${leftPct}%`, top: `${topPct}%` }}
              title={`${pm.machine.name} (${pm.machine.dimension}) · ${pm.machine.coords.x}, ${pm.machine.coords.y}, ${pm.machine.coords.z}`}
              className={`group absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-0.5 focus:outline-none ${
                outOfBounds ? 'opacity-70' : ''
              }`}
            >
              <span
                className={`grid h-6 w-6 place-items-center rounded-[7px] border-[2px] shadow-[0_3px_10px_rgba(0,0,0,0.75)] transition-transform group-hover:scale-110 ${borderClass} ${
                  isSelected ? 'ring-2 ring-[#f2f2f0]' : ''
                }`}
              >
                {iconId ? (
                  <CubeIcon itemId={iconId} className="h-4 w-4" />
                ) : (
                  <span
                    className={`h-2 w-2 rounded-full ${
                      pm.status === 'conflict'
                        ? 'bg-[#ff6b6b]'
                        : pm.status === 'close'
                          ? 'bg-[#f5b84a]'
                          : 'bg-[#52d19a]'
                    }`}
                  />
                )}
              </span>
              {!outOfBounds && (
                <span className="max-w-[96px] truncate rounded-[3px] bg-[#09090b]/85 px-1 py-px font-mono text-[8.5px] font-semibold text-[#f2f2f0] shadow-sm">
                  {pm.machine.name}
                </span>
              )}
            </button>
          );
        })}

        {/* Live hover coordinate + biome readout */}
        {hoverInfo && (
          <div className="pointer-events-none absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between gap-2 rounded-[6px] border border-white/15 bg-[#09090b]/85 px-2 py-1 font-mono text-[9.5px] text-[#f2f2f0]">
            <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
              <span
                style={{
                  backgroundColor: `rgb(${hoverInfo.biomeRgb[0]}, ${hoverInfo.biomeRgb[1]}, ${hoverInfo.biomeRgb[2]})`,
                }}
                className="h-2.5 w-2.5 shrink-0 rounded-[2px] border border-white/30"
              />
              <span className="truncate">{hoverInfo.biomeLabel}</span>
            </span>
            <span className="shrink-0 text-[#b2b2b8] tabular-nums">
              {hoverInfo.x}, {hoverInfo.z} · C({Math.floor(hoverInfo.x / 16)},{' '}
              {Math.floor(hoverInfo.z / 16)})
            </span>
          </div>
        )}
      </div>

      {/* Selected machine card or concise legend + honest note */}
      {selectedMachine ? (
        <div className="flex items-center justify-between gap-2 rounded-[8px] border border-white/10 bg-[#09090b] px-2.5 py-1.5 text-[11px]">
          <div className="min-w-0">
            <p className="truncate font-semibold text-[#f2f2f0]">{selectedMachine.machine.name}</p>
            <p className="font-mono text-[10px] text-[#85858e] tabular-nums">
              {selectedMachine.machine.dimension} {selectedMachine.machine.coords.x},{' '}
              {selectedMachine.machine.coords.y}, {selectedMachine.machine.coords.z} · dist{' '}
              {isNether
                ? Math.round(selectedMachine.distance)
                : Math.round(selectedMachine.distance * 8)}{' '}
              bloq.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="shrink-0 font-mono text-[10px] text-[#85858e] hover:text-[#f2f2f0]"
          >
            Cerrar
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-1.5 font-mono text-[9.5px] text-[#85858e]">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-[2px] bg-[#9b4dca]" /> Portal
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#ff6b6b]" /> Cruce
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#52d19a]" /> Segura
            </span>
          </div>
          <span>Terreno aprox. · arrastra para mover</span>
        </div>
      )}
    </div>
  );
}
