import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Route, Smartphone, Users, X } from 'lucide-react';
import { CubeIcon } from './CubeIcon';
import { acquireBodyScrollLock } from '../lib/bodyScrollLock';
import { formatNumber } from '../lib/planner';
import { SHULKER_PACKED_STORAGE_KEY } from '../lib/storage';
import type { PlannedMaterialRow } from '../types/datum';

interface ShulkerPlanViewProps {
  projectId: string;
  rows: PlannedMaterialRow[];
  projectName: string;
  layerCounts?: number[];
  projectHeight?: number;
  onCopyText: (text: string) => void;
}

type PackingMode = 'grouped' | 'route' | 'compact';
type SplitMode = 'shulkers' | 'layers';

const TEAM_STORAGE_KEY = 'datum_builder_names_v1';

interface ShulkerSlot {
  itemId: string;
  name: string;
  count: number;
  stackSize: number;
  full: boolean;
}

interface PackedBox {
  index: number;
  category: string;
  slots: ShulkerSlot[];
  usedSlots: number;
}

function classifyItem(itemId: string): string {
  const id = itemId.toLowerCase();
  if (
    /redstone|repeater|comparator|observer|piston|dropper|dispenser|crafter|lever|button|target|note_block|daylight|rail|minecart|slime|honey|bulb|lamp/.test(
      id
    )
  ) {
    return 'Redstone y mecanismos';
  }
  if (/chest|barrel|hopper|sign|frame|furnace|crafting_table|stonecutter|composter|lectern|cauldron|bed|bucket|scaffolding/.test(id)) {
    return 'Logística y utilidad';
  }
  return 'Construcción y estructura';
}

const CATEGORY_ORDER = [
  'Redstone y mecanismos',
  'Logística y utilidad',
  'Construcción y estructura',
];

const ROUTE_AISLES = [
  'Piedra y construcción',
  'Maderas y derivados',
  'Redstone y técnica',
  'Metales y minerales',
  'Cristal y decoración',
  'Nether y End',
  'Contenedores y utilidad',
  'Otros',
];

function classifyStorageAisle(itemId: string): string {
  const id = itemId.toLowerCase();
  if (
    /redstone|repeater|comparator|observer|piston|dropper|dispenser|crafter|lever|button|target|note_block|daylight|rail|minecart|slime|honey|bulb|lamp|tripwire|string/.test(
      id
    )
  ) {
    return 'Redstone y técnica';
  }
  if (
    /chest|barrel|hopper|shulker|sign|frame|furnace|smoker|crafting_table|stonecutter|composter|lectern|cauldron|bed|bucket|scaffolding|anvil|grindstone|smithing/.test(
      id
    )
  ) {
    return 'Contenedores y utilidad';
  }
  if (
    /iron|gold|copper|diamond|emerald|lapis|coal|amethyst|raw_|ingot|nugget|chain|bars|lantern/.test(
      id
    )
  ) {
    return 'Metales y minerales';
  }
  if (
    /nether|soul_|quartz|blackstone|basalt|crimson|warped|obsidian|glowstone|shroomlight|end_|purpur|chorus|magma|blaze|ghast/.test(
      id
    )
  ) {
    return 'Nether y End';
  }
  if (
    /glass|stained|wool|carpet|concrete|terracotta|banner|candle|flower|leaves|moss|coral|glow_lichen/.test(
      id
    )
  ) {
    return 'Cristal y decoración';
  }
  if (
    /oak|spruce|birch|jungle|acacia|mangrove|cherry|bamboo|pale_oak|planks|log|wood|stick|shelf|fence|door|trapdoor/.test(
      id
    )
  ) {
    return 'Maderas y derivados';
  }
  if (
    /stone|cobble|deepslate|andesite|diorite|granite|tuff|calcite|brick|mud|sand|gravel|dirt|clay|prismarine|calcite|dripstone|wall|slab|stairs/.test(
      id
    )
  ) {
    return 'Piedra y construcción';
  }
  return 'Otros';
}

function packRowsIntoBoxes(rows: PlannedMaterialRow[], mode: PackingMode): {
  boxes: PackedBox[];
  excluded: PlannedMaterialRow[];
} {
  const excluded = rows.filter((r) => !r.storableInShulker && r.missing > 0);
  const storable = rows.filter((r) => r.storableInShulker && r.missing > 0);

  const buckets: Array<{ category: string; items: PlannedMaterialRow[] }> =
    mode === 'grouped'
      ? CATEGORY_ORDER.map((category) => ({
          category,
          items: storable
            .filter((r) => classifyItem(r.itemId) === category)
            .sort((a, b) => b.missing - a.missing),
        })).filter((b) => b.items.length > 0)
      : mode === 'route'
        ? ROUTE_AISLES.map((category) => ({
            category,
            items: storable
              .filter((r) => classifyStorageAisle(r.itemId) === category)
              .sort((a, b) => b.missing - a.missing),
          })).filter((b) => b.items.length > 0)
        : [
            {
              category: 'Empaquetado compacto',
              items: [...storable].sort((a, b) => b.missing - a.missing),
            },
          ];

  const boxes: PackedBox[] = [];
  let boxCounter = 1;

  for (const bucket of buckets) {
    let currentSlots: ShulkerSlot[] = [];

    const flush = () => {
      if (currentSlots.length === 0) return;
      boxes.push({
        index: boxCounter++,
        category: bucket.category,
        slots: currentSlots,
        usedSlots: currentSlots.length,
      });
      currentSlots = [];
    };

    for (const row of bucket.items) {
      let remaining = row.missing;
      while (remaining > 0) {
        if (currentSlots.length >= 27) flush();
        const qty = Math.min(remaining, row.stackSize);
        currentSlots.push({
          itemId: row.itemId,
          name: row.name,
          count: qty,
          stackSize: row.stackSize,
          full: qty === row.stackSize,
        });
        remaining -= qty;
      }
    }

    flush();
  }

  return { boxes, excluded };
}

function summarizeBox(slots: ShulkerSlot[]) {
  const map = new Map<string, { itemId: string; name: string; count: number; slots: number }>();
  for (const s of slots) {
    const prev = map.get(s.itemId);
    if (prev) {
      prev.count += s.count;
      prev.slots += 1;
    } else {
      map.set(s.itemId, { itemId: s.itemId, name: s.name, count: s.count, slots: 1 });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.slots - a.slots || b.count - a.count);
}

function readPackedMap(projectId: string, mode: PackingMode): Record<number, boolean> {
  try {
    const raw = localStorage.getItem(SHULKER_PACKED_STORAGE_KEY);
    if (!raw) return {};
    const all = JSON.parse(raw) as Record<string, Record<number, boolean>>;
    return all[`${projectId}:${mode}`] ?? {};
  } catch {
    return {};
  }
}

function writePackedMap(projectId: string, mode: PackingMode, map: Record<number, boolean>): void {
  try {
    const raw = localStorage.getItem(SHULKER_PACKED_STORAGE_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, Record<number, boolean>>) : {};
    all[`${projectId}:${mode}`] = map;
    localStorage.setItem(SHULKER_PACKED_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage errors
  }
}

function readTeamNames(): string {
  try {
    return localStorage.getItem(TEAM_STORAGE_KEY) || 'Jugador 1, Jugador 2, Jugador 3';
  } catch {
    return 'Jugador 1, Jugador 2, Jugador 3';
  }
}

export function ShulkerPlanView({
  projectId,
  rows,
  projectName,
  layerCounts,
  projectHeight,
  onCopyText,
}: ShulkerPlanViewProps) {
  const [mode, setMode] = useState<PackingMode>('grouped');
  const [packedDone, setPackedDone] = useState<Record<number, boolean>>(() =>
    readPackedMap(projectId, 'grouped')
  );
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Team builder split state
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitMode, setSplitMode] = useState<SplitMode>('shulkers');
  const [teamNamesRaw, setTeamNamesRaw] = useState<string>(() => readTeamNames());

  // Second-screen / mobile build checklist mode
  const [fieldMode, setFieldMode] = useState(false);
  const [fieldFilter, setFieldFilter] = useState<'pending' | 'done' | 'all'>('pending');

  useEffect(() => {
    if (!fieldMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFieldMode(false);
    };
    // Shared, reference-counted lock (see lib/bodyScrollLock.ts): guarantees the background
    // scroll gets restored exactly once even if this effect unmounts in an unexpected order,
    // instead of the page staying permanently stuck on `overflow: hidden`.
    const releaseScrollLock = acquireBodyScrollLock();
    window.addEventListener('keydown', onKey);
    return () => {
      releaseScrollLock();
      window.removeEventListener('keydown', onKey);
    };
  }, [fieldMode]);

  useEffect(() => {
    try {
      localStorage.setItem(TEAM_STORAGE_KEY, teamNamesRaw);
    } catch {
      // ignore storage errors
    }
  }, [teamNamesRaw]);

  useEffect(() => {
    setPackedDone(readPackedMap(projectId, mode));
  }, [projectId, mode]);

  useEffect(() => {
    writePackedMap(projectId, mode, packedDone);
  }, [projectId, mode, packedDone]);

  const { boxes, excluded } = useMemo(() => packRowsIntoBoxes(rows, mode), [rows, mode]);

  const categories = useMemo(
    () => Array.from(new Set(boxes.map((b) => b.category))),
    [boxes]
  );

  const visibleBoxes =
    categoryFilter === 'all' ? boxes : boxes.filter((b) => b.category === categoryFilter);

  const completedCount = boxes.filter((b) => packedDone[b.index]).length;
  const progressPct = boxes.length > 0 ? Math.round((completedCount / boxes.length) * 100) : 0;

  const teamNames = useMemo(
    () =>
      teamNamesRaw
        .split(/[,\n]+/)
        .map((n) => n.trim())
        .filter(Boolean)
        .slice(0, 12),
    [teamNamesRaw]
  );

  const totalHeight = layerCounts?.length || projectHeight || 0;

  const teamAssignments = useMemo(() => {
    const names = teamNames.length > 0 ? teamNames : ['Jugador 1'];
    if (splitMode === 'layers' && totalHeight > 0) {
      const weights =
        layerCounts && layerCounts.length > 0
          ? layerCounts
          : Array.from({ length: totalHeight }, () => 1);
      const totalBlocks = Math.max(1, weights.reduce((a, b) => a + b, 0));
      const targetPerPlayer = totalBlocks / names.length;

      const bands: Array<{
        player: string;
        fromY: number;
        toY: number;
        blocks: number;
        boxes: PackedBox[];
        slots: number;
      }> = [];
      let cursorY = 0;
      for (let pi = 0; pi < names.length; pi++) {
        if (cursorY >= totalHeight) break;
        const startY = cursorY;
        let acc = 0;
        if (pi === names.length - 1) {
          while (cursorY < totalHeight) {
            acc += weights[cursorY] ?? 0;
            cursorY += 1;
          }
        } else {
          while (cursorY < totalHeight) {
            acc += weights[cursorY] ?? 0;
            cursorY += 1;
            const remainingPlayers = names.length - pi - 1;
            const remainingLayers = totalHeight - cursorY;
            if (acc >= targetPerPlayer || remainingLayers <= remainingPlayers) break;
          }
        }
        bands.push({
          player: names[pi],
          fromY: startY >= totalHeight ? 0 : startY + 1,
          toY: startY >= totalHeight ? 0 : cursorY,
          blocks: acc,
          boxes: [],
          slots: 0,
        });
      }
      return bands;
    }

    // Balanced greedy assignment of shulker boxes by slot weight
    const buckets = names.map((player) => ({
      player,
      fromY: 0,
      toY: 0,
      blocks: 0,
      boxes: [] as PackedBox[],
      slots: 0,
    }));
    const sorted = [...boxes].sort((a, b) => b.usedSlots - a.usedSlots || a.index - b.index);
    for (const box of sorted) {
      let lightest = buckets[0];
      for (const b of buckets) {
        if (b.slots < lightest.slots) lightest = b;
      }
      lightest.boxes.push(box);
      lightest.slots += box.usedSlots;
    }
    for (const b of buckets) {
      b.boxes.sort((a, c) => a.index - c.index);
    }
    return buckets;
  }, [teamNames, splitMode, boxes, layerCounts, totalHeight]);

  const formatPlayerDiscord = (entry: (typeof teamAssignments)[number]) => {
    if (splitMode === 'layers' && totalHeight > 0) {
      if (entry.fromY === 0 || entry.toY === 0) {
        return `**${entry.player}** — Sin capas asignadas`;
      }
      const approx = layerCounts?.length ? ` (~${formatNumber(entry.blocks)} bloques)` : '';
      return `**${entry.player}** — Capas Y ${entry.fromY} a ${entry.toY}${approx}`;
    }
    if (entry.boxes.length === 0) return `**${entry.player}** — Sin cajas asignadas`;
    const list = entry.boxes
      .map((b) => `Caja ${b.index} (${b.category}, ${b.usedSlots}/27)`)
      .join(', ');
    return `**${entry.player}** (${entry.boxes.length} caja${entry.boxes.length === 1 ? '' : 's'}, ${entry.slots} stack${entry.slots === 1 ? '' : 's'}) — ${list}`;
  };

  const copyTeamPlan = () => {
    const lines = [
      `# Reparto de obra — ${projectName}`,
      `Modo: ${splitMode === 'layers' && totalHeight > 0 ? 'Por capas Y' : 'Por cajas de shulker'}`,
      '',
      ...teamAssignments.map((e) => `- ${formatPlayerDiscord(e)}`),
    ];
    onCopyText(lines.join('\n'));
  };

  const copyChecklist = () => {
    const modeLabel =
      mode === 'grouped'
        ? 'por categoría'
        : mode === 'route'
          ? 'ruta de almacén'
          : 'compactado óptimo';
    const lines = [
      `# Plan de cajas de shulker — ${projectName}`,
      `Total: ${boxes.length} cajas (${modeLabel}) · Progreso: ${completedCount}/${boxes.length}`,
      '',
    ];
    if (mode === 'route') {
      let step = 1;
      for (const aisle of categories) {
        lines.push(`## Pasillo ${step++}: ${aisle}`);
        for (const box of boxes.filter((b) => b.category === aisle)) {
          const summary = summarizeBox(box.slots)
            .map((s) => `${s.name} (${formatNumber(s.count)} · ${s.slots} st)`)
            .join(', ');
          lines.push(`- [${packedDone[box.index] ? 'x' : ' '}] **Caja ${box.index}** (${box.usedSlots}/27): ${summary}`);
        }
        lines.push('');
      }
    } else {
      for (const box of boxes) {
        const summary = summarizeBox(box.slots)
          .map((s) => `${s.name} (${formatNumber(s.count)} · ${s.slots} st)`)
          .join(', ');
        lines.push(`- [${packedDone[box.index] ? 'x' : ' '}] **Caja ${box.index}** (${box.category}, ${box.usedSlots}/27): ${summary}`);
      }
    }
    onCopyText(lines.join('\n'));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-[11px] border border-white/[0.08] bg-[#0e0e11] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('grouped');
                setCategoryFilter('all');
              }}
              className={`rounded-[8px] px-3 py-1.5 text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                mode === 'grouped' ? 'bg-[#f2f2f0] text-[#0b0b0d] font-semibold' : 'text-[#b2b2b8] hover:text-[#f2f2f0]'
              }`}
            >
              Por categoría
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('route');
                setCategoryFilter('all');
              }}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                mode === 'route' ? 'bg-[#f2f2f0] text-[#0b0b0d] font-semibold' : 'text-[#b2b2b8] hover:text-[#f2f2f0]'
              }`}
            >
              <Route className="h-3.5 w-3.5" />
              Ruta de almacén
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('compact');
                setCategoryFilter('all');
              }}
              className={`rounded-[8px] px-3 py-1.5 text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                mode === 'compact' ? 'bg-[#f2f2f0] text-[#0b0b0d] font-semibold' : 'text-[#b2b2b8] hover:text-[#f2f2f0]'
              }`}
            >
              Compactado
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={boxes.length === 0}
            onClick={() => setFieldMode(true)}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#f2f2f0]/40 bg-[#f2f2f0]/[0.1] px-3 py-1.5 text-[12.5px] font-semibold text-[#e5a93c] hover:bg-[#f2f2f0]/[0.18] disabled:opacity-45 whitespace-nowrap"
            title="Vista simplificada a pantalla completa para móvil o segunda pantalla"
          >
            <Smartphone className="w-3.5 h-3.5" />
            Modo obra
          </button>
          <button
            type="button"
            onClick={() => setSplitOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-[10px] border px-3 py-1.5 text-[12.5px] font-semibold transition-colors whitespace-nowrap ${
              splitOpen
                ? 'border-[#f2f2f0]/45 bg-[#f2f2f0]/[0.12] text-[#e5a93c]'
                : 'border-white/15 bg-white/[0.04] text-[#f2f2f0] hover:bg-white/[0.08]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Reparto equipo
            {splitOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={copyChecklist}
            disabled={boxes.length === 0}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/15 bg-white/[0.04] px-3 py-1.5 text-[12.5px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08] disabled:opacity-50 whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            {mode === 'route' ? 'Copiar ruta' : 'Copiar lista'}
          </button>
        </div>
      </div>

      {/* Category / Storage aisle filter chips */}
      {(mode === 'grouped' || mode === 'route') && categories.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`rounded-[8px] border px-2.5 py-1 font-mono text-[11px] transition-colors whitespace-nowrap ${
              categoryFilter === 'all'
                ? 'border-[#f2f2f0]/45 bg-[#f2f2f0]/[0.13] text-[#e5a93c]'
                : 'border-white/10 bg-[#0b0b0f] text-[#b2b2b8] hover:text-[#f2f2f0]'
            }`}
          >
            {mode === 'route' ? 'Todos los pasillos' : 'Todas'} ({boxes.length})
          </button>
          {categories.map((cat, idx) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-[8px] border px-2.5 py-1 font-mono text-[11px] transition-colors whitespace-nowrap ${
                categoryFilter === cat
                  ? 'border-[#f2f2f0]/45 bg-[#f2f2f0]/[0.13] text-[#e5a93c]'
                  : 'border-white/10 bg-[#0b0b0f] text-[#b2b2b8] hover:text-[#f2f2f0]'
              }`}
            >
              {mode === 'route' ? `${idx + 1}. ${cat}` : cat}
            </button>
          ))}
        </div>
      )}

      {/* Progress bar */}
      {boxes.length > 0 && (
        <div className="rounded-[12px] border border-white/[0.07] bg-[#111114] px-4 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[12px]">
            <span className="text-[#b2b2b8]">
              {mode === 'route'
                ? 'Recorrido de recogida por pasillos de almacén'
                : 'Progreso de empaquetado en cajas de shulker'}
            </span>
            <span className="font-mono text-[#f2f2f0] tabular-nums">
              {completedCount}/{boxes.length} ({progressPct}%)
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
            <div
              style={{ width: `${progressPct}%` }}
              className="h-full rounded-full bg-[#52d19a] transition-all duration-200"
            />
          </div>
        </div>
      )}

      {/* Collapsible Team Split panel */}
      {splitOpen && (
        <div className="rounded-[15px] border border-white/[0.1] bg-[#111114] p-4 space-y-3.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-[14.5px] font-semibold text-[#f2f2f0]">
                Reparto automático entre constructores
              </h3>
              <p className="text-[12.5px] text-[#85858e]">
                Asigna cajas equilibradas por peso o franjas verticales de capas Y para coordinar en Discord.
              </p>
            </div>
            <button
              type="button"
              onClick={copyTeamPlan}
              disabled={splitMode === 'shulkers' && boxes.length === 0}
              className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#f2f2f0] px-3 py-1.5 text-[12px] font-semibold text-[#09090b] hover:bg-[#ffffff] disabled:opacity-45"
            >
              <Copy className="h-3.5 w-3.5" />
              Copiar reparto completo
            </button>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <label className="flex-1 min-w-[220px] grid gap-1 text-[12px] text-[#b2b2b8]">
              <span>Constructores (separados por coma)</span>
              <input
                type="text"
                value={teamNamesRaw}
                onChange={(e) => setTeamNamesRaw(e.target.value)}
                placeholder="Ej. Ana, Bruno, Carlos"
                className="rounded-[10px] border border-white/12 bg-[#0b0b0f] px-3 py-2 text-[13px] text-[#f2f2f0] focus:border-[#f2f2f0]/50 focus:outline-none"
              />
            </label>

            <div className="inline-flex rounded-[10px] border border-white/10 bg-[#0b0b0f] p-1 text-[12px]">
              <button
                type="button"
                onClick={() => setSplitMode('shulkers')}
                className={`rounded-[7px] px-3 py-1.5 font-medium transition-colors ${
                  splitMode === 'shulkers'
                    ? 'bg-[#f2f2f0] text-[#0b0b0d] font-semibold'
                    : 'text-[#85858e] hover:text-[#f2f2f0]'
                }`}
              >
                Por shulkers
              </button>
              <button
                type="button"
                disabled={totalHeight <= 0}
                title={totalHeight <= 0 ? 'Sube un schematic para conocer la altura Y' : 'Repartir en bandas de altura Y'}
                onClick={() => setSplitMode('layers')}
                className={`rounded-[7px] px-3 py-1.5 font-medium transition-colors disabled:opacity-40 ${
                  splitMode === 'layers'
                    ? 'bg-[#f2f2f0] text-[#0b0b0d] font-semibold'
                    : 'text-[#85858e] hover:text-[#f2f2f0]'
                }`}
              >
                Por capas Y
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {teamAssignments.map((entry) => (
              <div
                key={entry.player}
                className="flex flex-col justify-between gap-2 rounded-[12px] border border-white/[0.08] bg-[#0b0b0f] p-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <strong className="truncate text-[13.5px] text-[#f2f2f0]">
                      {entry.player}
                    </strong>
                    <button
                      type="button"
                      onClick={() => onCopyText(formatPlayerDiscord(entry))}
                      className="inline-flex shrink-0 items-center gap-1 rounded-[6px] border border-white/10 px-2 py-0.5 font-mono text-[10.5px] text-[#b2b2b8] hover:text-[#f2f2f0]"
                    >
                      <Copy className="h-3 w-3" />
                      Discord
                    </button>
                  </div>

                  {splitMode === 'layers' && totalHeight > 0 ? (
                    <div className="mt-1.5">
                      {entry.fromY === 0 || entry.toY === 0 ? (
                        <p className="font-mono text-[12px] text-[#85858e]">
                          Sin capas asignadas
                        </p>
                      ) : (
                        <>
                          <p className="font-mono text-[13px] font-semibold text-[#f2f2f0] tabular-nums">
                            Capas Y {entry.fromY} – {entry.toY}
                          </p>
                          {layerCounts && layerCounts.length > 0 && (
                            <p className="text-[11.5px] text-[#85858e] tabular-nums">
                              ~{formatNumber(entry.blocks)} bloque{entry.blocks === 1 ? '' : 's'} en su franja
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="mt-1.5 space-y-1">
                      <p className="font-mono text-[11.5px] text-[#f2f2f0] tabular-nums">
                        {entry.boxes.length} caja{entry.boxes.length === 1 ? '' : 's'} · {entry.slots} stack{entry.slots === 1 ? '' : 's'}
                      </p>
                      {entry.boxes.length > 0 && (
                        <p className="text-[11.5px] leading-[1.4] text-[#b2b2b8]">
                          {entry.boxes.map((b) => `#${b.index} ${b.category}`).join(' · ')}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <p className="text-[13px] leading-[1.55] text-[#85858e]">
        Fase 6 (opcional): distribuye los materiales faltantes en cajas de shulker de 27 espacios para llevar al sitio de obra sin desorden. Marca cada caja cuando la tengas empacada.
      </p>

      {excluded.length > 0 && (
        <div className="rounded-[12px] border border-dashed border-white/15 bg-white/[0.02] px-4 py-2.5 text-[12.5px] text-[#b2b2b8]">
          Excluidos por no caber en otra caja de shulker:{' '}
          <span className="text-[#f2f2f0]">
            {excluded.map((e) => `${e.name} (${formatNumber(e.missing)})`).join(', ')}
          </span>
          .
        </div>
      )}

      {visibleBoxes.length === 0 ? (
        <div className="rounded-[14px] border border-dashed border-white/15 bg-white/[0.02] px-5 py-10 text-center text-[14px] text-[#b2b2b8]">
          No hay materiales faltantes para empacar en cajas de shulker.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {visibleBoxes.map((box) => {
            const done = Boolean(packedDone[box.index]);
            const summary = summarizeBox(box.slots);
            return (
              <article
                key={box.index}
                className={`rounded-[15px] border p-4 transition-colors ${
                  done
                    ? 'border-[#52d19a]/35 bg-[#52d19a]/[0.05]'
                    : 'border-white/[0.08] bg-[#111114]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-[15px] font-semibold text-[#f2f2f0]">
                        Caja {box.index}
                      </h3>
                      <span className="font-mono text-[11px] text-[#85858e] tabular-nums">
                        {box.usedSlots}/27 espacios
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12px] text-[#b2b2b8]">{box.category}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setPackedDone((prev) => ({ ...prev, [box.index]: !prev[box.index] }))
                    }
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                      done
                        ? 'border-[#52d19a]/40 bg-[#52d19a]/15 text-[#52d19a]'
                        : 'border-white/15 text-[#b2b2b8] hover:text-[#f2f2f0]'
                    }`}
                  >
                    <Check className="w-3 h-3" />
                    {done ? 'Empacada' : 'Marcar lista'}
                  </button>
                </div>

                {/* 9x3 shulker slot visualization */}
                <div className="mt-3 grid grid-cols-9 gap-1 rounded-[10px] border border-white/[0.08] bg-[#0b0b0f] p-2">
                  {Array.from({ length: 27 }).map((_, slotIdx) => {
                    const slot = box.slots[slotIdx];
                    if (!slot) {
                      return (
                        <div
                          key={slotIdx}
                          className="aspect-square rounded-[4px] border border-white/[0.04] bg-white/[0.015]"
                        />
                      );
                    }
                    return (
                      <div
                        key={slotIdx}
                        title={`${slot.name}: ${slot.count}/${slot.stackSize}`}
                        className="relative aspect-square rounded-[4px] border border-white/[0.08] bg-[#16161a] flex items-center justify-center p-1"
                      >
                        <CubeIcon itemId={slot.itemId} className="w-full h-full" />
                        {slot.count > 1 && (
                          <span
                            className={`absolute bottom-[1px] right-[2px] rounded-[2px] bg-[#09090b]/75 px-[2px] py-[1px] font-mono text-[9px] font-bold leading-none tabular-nums ${
                              slot.full ? 'text-[#f2f2f0]' : 'text-[#e5a93c]'
                            }`}
                          >
                            {slot.count}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Compact contents summary */}
                <ul className="mt-3 flex flex-wrap gap-1.5">
                  {summary.map((s) => (
                    <li
                      key={s.itemId}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 text-[11.5px] text-[#b2b2b8]"
                    >
                      <span className="text-[#f2f2f0] font-medium">{s.name}</span>
                      <span className="font-mono text-[#f2f2f0] tabular-nums">
                        {formatNumber(s.count)}
                      </span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      )}

      {/* Full-screen second-screen / mobile build checklist mode */}
      {fieldMode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Modo obra para móvil o segunda pantalla"
          className="fixed inset-0 z-50 bg-[#09090b] overflow-y-auto flex flex-col"
        >
          <div className="sticky top-0 z-10 border-b border-white/10 bg-[#0e0e11]/95 px-4 sm:px-6 py-4 space-y-3">
            <div className="mx-auto flex max-w-[780px] items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#f2f2f0]">
                  Modo obra · Segunda pantalla
                </p>
                <h2 className="truncate text-[19px] sm:text-[22px] font-bold text-[#f2f2f0]">
                  {projectName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setFieldMode(false)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-[12px] border border-white/15 bg-white/[0.06] px-3.5 py-2 text-[13.5px] font-semibold text-[#f2f2f0] hover:bg-white/[0.12]"
              >
                <X className="h-4 w-4" />
                Salir
              </button>
            </div>

            <div className="mx-auto max-w-[780px] space-y-2.5">
              <div className="flex items-center justify-between text-[13px] font-mono tabular-nums">
                <span className="text-[#b2b2b8]">
                  {completedCount} de {boxes.length} cajas listas
                </span>
                <span className="font-bold text-[#52d19a]">{progressPct}%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  style={{ width: `${progressPct}%` }}
                  className="h-full rounded-full bg-[#52d19a] transition-all duration-200"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="inline-flex rounded-[10px] border border-white/10 bg-[#09090b] p-1 text-[12px]">
                  {(
                    [
                      { id: 'pending', label: `Pendientes (${boxes.length - completedCount})` },
                      { id: 'done', label: `Listas (${completedCount})` },
                      { id: 'all', label: `Todas (${boxes.length})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFieldFilter(f.id)}
                      className={`rounded-[7px] px-3 py-1.5 font-medium transition-colors whitespace-nowrap ${
                        fieldFilter === f.id
                          ? 'bg-[#f2f2f0] text-[#0b0b0d] font-semibold'
                          : 'text-[#85858e] hover:text-[#f2f2f0]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="inline-flex rounded-[10px] border border-white/10 bg-[#09090b] p-1 text-[12px]">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('route');
                      setCategoryFilter('all');
                    }}
                    className={`rounded-[7px] px-2.5 py-1.5 font-medium transition-colors ${
                      mode === 'route' ? 'bg-[#f2f2f0] text-[#09090b] font-semibold' : 'text-[#85858e] hover:text-[#f2f2f0]'
                    }`}
                  >
                    Pasillos
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('grouped');
                      setCategoryFilter('all');
                    }}
                    className={`rounded-[7px] px-2.5 py-1.5 font-medium transition-colors ${
                      mode === 'grouped' ? 'bg-[#f2f2f0] text-[#09090b] font-semibold' : 'text-[#85858e] hover:text-[#f2f2f0]'
                    }`}
                  >
                    Categoría
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('compact');
                      setCategoryFilter('all');
                    }}
                    className={`rounded-[7px] px-2.5 py-1.5 font-medium transition-colors ${
                      mode === 'compact' ? 'bg-[#f2f2f0] text-[#09090b] font-semibold' : 'text-[#85858e] hover:text-[#f2f2f0]'
                    }`}
                  >
                    Compacto
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="mx-auto w-full max-w-[780px] flex-1 px-4 sm:px-6 py-5 space-y-3">
            {(() => {
              const list = boxes.filter((b) => {
                const done = Boolean(packedDone[b.index]);
                if (fieldFilter === 'pending') return !done;
                if (fieldFilter === 'done') return done;
                return true;
              });

              if (list.length === 0) {
                return (
                  <div className="rounded-[18px] border border-dashed border-white/15 py-16 text-center px-6">
                    <Check className="mx-auto h-10 w-10 text-[#52d19a]" />
                    <p className="mt-3 text-[18px] font-bold text-[#f2f2f0]">
                      {fieldFilter === 'pending'
                        ? '¡Todo listo! No quedan cajas pendientes'
                        : 'No hay cajas en este filtro'}
                    </p>
                  </div>
                );
              }

              return list.map((box) => {
                const done = Boolean(packedDone[box.index]);
                const summary = summarizeBox(box.slots);
                return (
                  <button
                    key={box.index}
                    type="button"
                    onClick={() =>
                      setPackedDone((prev) => ({ ...prev, [box.index]: !prev[box.index] }))
                    }
                    className={`w-full min-h-[78px] rounded-[16px] border p-4 sm:p-5 text-left transition-colors flex items-start gap-4 ${
                      done
                        ? 'border-[#52d19a]/40 bg-[#52d19a]/[0.08]'
                        : 'border-white/12 bg-[#111114] active:bg-[#191922]'
                    }`}
                  >
                    <span
                      className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border-2 transition-colors ${
                        done
                          ? 'border-[#52d19a] bg-[#52d19a] text-[#08150f]'
                          : 'border-white/25 bg-[#0b0b0f] text-transparent'
                      }`}
                    >
                      <Check className="h-5 w-5 stroke-[3]" />
                    </span>

                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3
                          className={`text-[18px] font-bold ${
                            done ? 'text-[#8be6be] line-through' : 'text-[#f2f2f0]'
                          }`}
                        >
                          Caja {box.index}{' '}
                          <span className="text-[14px] font-medium text-[#b2b2b8] no-underline">
                            · {box.category}
                          </span>
                        </h3>
                        <span className="font-mono text-[13px] text-[#85858e] tabular-nums">
                          {box.usedSlots}/27
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {summary.map((s) => (
                          <span
                            key={s.itemId}
                            className="inline-flex items-center gap-1.5 rounded-[9px] border border-white/[0.08] bg-[#0b0b0f] px-2.5 py-1 text-[13.5px] text-[#f2f2f0]"
                          >
                            <CubeIcon itemId={s.itemId} className="h-5 w-5 shrink-0" />
                            <span>{s.name}</span>
                            <span className="font-mono font-semibold text-[#f2f2f0] tabular-nums">
                              {formatNumber(s.count)}
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  </button>
                );
              });
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
