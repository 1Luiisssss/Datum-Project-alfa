import { useMemo, useState } from 'react';
import { ChevronDown, Plus, Search, Trash2 } from 'lucide-react';
import { CubeIcon } from './CubeIcon';
import { getItemName, getItemStackSize, normalizeItemId } from '../data/recipes';
import {
  formatDuration,
  formatNumber,
  formatStacksOnly,
  getFarmCardsForItem,
} from '../lib/planner';
import type {
  FarmCard,
  MaterialEntry,
  PlannedMaterialRow,
} from '../types/datum';

interface MaterialsViewProps {
  rows: PlannedMaterialRow[];
  isRaw: boolean;
  farmCards: FarmCard[];
  onUpdateStock: (itemId: string, stock: number) => void;
  onAssignFarmCard: (itemId: string, farmCardId: string) => void;
  onAddMaterial?: (entry: MaterialEntry) => void;
  onRemoveMaterial?: (itemId: string) => void;
  onQuickCreateFarmCard: (itemId: string) => void;
}

type SortKey = 'count-desc' | 'count-asc' | 'name-asc' | 'name-desc' | 'time-desc';

const PAGE_SIZE = 100;

export function MaterialsView({
  rows,
  isRaw,
  farmCards,
  onUpdateStock,
  onAssignFarmCard,
  onAddMaterial,
  onRemoveMaterial,
  onQuickCreateFarmCard,
}: MaterialsViewProps) {
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('count-desc');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});
  const [addingOpen, setAddingOpen] = useState(false);
  const [newItemId, setNewItemId] = useState('');
  const [newItemCount, setNewItemCount] = useState('64');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (!q) return true;
        if (r.name.toLowerCase().includes(q) || r.itemId.toLowerCase().includes(q)) return true;
        if (isRaw && r.origins?.some((o) => o.name.toLowerCase().includes(q) || o.id.toLowerCase().includes(q))) {
          return true;
        }
        return false;
      })
      .sort((a, b) => {
        if (sortKey === 'count-asc') return a.missing - b.missing || a.totalRequired - b.totalRequired;
        if (sortKey === 'name-asc') return a.name.localeCompare(b.name, 'es');
        if (sortKey === 'name-desc') return b.name.localeCompare(a.name, 'es');
        if (sortKey === 'time-desc') return (b.hoursExpected ?? -1) - (a.hoursExpected ?? -1);
        return b.missing - a.missing || b.totalRequired - a.totalRequired;
      });
  }, [rows, query, sortKey, isRaw]);

  const shown = filtered.slice(0, limit);
  const remaining = filtered.length - shown.length;

  const toggleOpen = (id: string) => {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddMaterial) return;
    const id = normalizeItemId(newItemId);
    const count = Math.max(1, parseInt(newItemCount, 10) || 0);
    if (!id || count <= 0) return;
    onAddMaterial({
      itemId: id,
      name: getItemName(id),
      count,
      stackSize: getItemStackSize(id),
    });
    setNewItemId('');
    setNewItemCount('64');
    setAddingOpen(false);
  };

  return (
    <div>
      {/* List tools bar matching user's exact .list-tools */}
      <div className="flex flex-wrap items-center gap-2.5">
        <label className="flex flex-1 min-w-[230px] h-[42px] items-center gap-2.5 rounded-[11px] border border-white/[0.08] bg-[#0e0e11] px-3 text-[#85858e] focus-within:border-[#f2f2f0]/40 focus-within:text-[#b2b2b8] transition-colors">
          <Search className="w-4 h-4 shrink-0" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE_SIZE);
            }}
            placeholder={isRaw ? 'Buscar materia prima o id…' : 'Buscar material o id…'}
            className="h-full w-full min-w-0 bg-transparent text-[14px] font-medium text-[#f2f2f0] placeholder:font-normal placeholder:text-[#85858e] focus:outline-none"
          />
        </label>

        <label className="flex h-[42px] items-center gap-2 rounded-[11px] border border-white/[0.08] bg-[#0e0e11] pl-3 pr-2 focus-within:border-[#f2f2f0]/40">
          <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#85858e]">
            Ordenar
          </span>
          <select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
            className="bg-transparent pr-1 text-[13.5px] font-medium text-[#f2f2f0] focus:outline-none cursor-pointer"
          >
            <option value="count-desc" className="bg-[#16161a]">Mayor cantidad</option>
            <option value="count-asc" className="bg-[#16161a]">Menor cantidad</option>
            <option value="time-desc" className="bg-[#16161a]">Mayor tiempo</option>
            <option value="name-asc" className="bg-[#16161a]">Nombre (A–Z)</option>
            <option value="name-desc" className="bg-[#16161a]">Nombre (Z–A)</option>
          </select>
        </label>

        {!isRaw && onAddMaterial && (
          <button
            type="button"
            onClick={() => setAddingOpen((v) => !v)}
            className="inline-flex h-[42px] items-center gap-1.5 rounded-[11px] border border-white/15 bg-white/[0.04] px-3.5 text-[13px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08] whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#f2f2f0]" />
            Añadir ítem
          </button>
        )}

        <p className="ml-auto font-mono text-[12px] font-medium text-[#85858e] tabular-nums whitespace-nowrap">
          {filtered.length === rows.length
            ? `${formatNumber(rows.length)} ${isRaw ? (rows.length === 1 ? 'materia prima' : 'materias primas') : rows.length === 1 ? 'material' : 'materiales'}`
            : `${formatNumber(filtered.length)} de ${formatNumber(rows.length)}`}
        </p>
      </div>

      <p className="my-3.5 max-w-[88ch] text-[13px] leading-[1.55] text-[#85858e]">
        {isRaw ? (
          <>
            Todo lo que hay que juntar si fabricas cada material desde cero. Las cantidades con{' '}
            <strong className="font-semibold text-[#f2f2f0]">≈</strong> se redondean hacia arriba;
            abre <em className="not-italic text-[#b2b2b8]">Origen</em> para ver qué material aporta
            cada materia prima.
          </>
        ) : (
          <>
            Ítems colocables que necesitas. Las pilas se calculan con el tamaño real del ítem (64,
            16 o 1) y las cajas de shulker con 27 espacios. Ajusta el stock para recalcular tiempos.
          </>
        )}
      </p>

      {/* Inline add material form */}
      {addingOpen && (
        <form
          onSubmit={handleAddSubmit}
          className="mb-3.5 flex flex-wrap items-end gap-3 rounded-[13px] border border-white/10 bg-[#111114] p-4"
        >
          <div className="flex-1 min-w-[200px]">
            <label className="mb-1 block font-mono text-[11px] uppercase tracking-[0.06em] text-[#85858e]">
              ID de Minecraft (ej. iron_ingot, hopper)
            </label>
            <input
              type="text"
              required
              value={newItemId}
              onChange={(e) => setNewItemId(e.target.value)}
              placeholder="redstone"
              className="w-full rounded-[10px] border border-white/10 bg-[#0e0e11] px-3 py-2 font-mono text-[13px] text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
            />
          </div>
          <div className="w-28">
            <label className="mb-1 block font-mono text-[11px] uppercase tracking-[0.06em] text-[#85858e]">
              Cantidad
            </label>
            <input
              type="number"
              min={1}
              required
              value={newItemCount}
              onChange={(e) => setNewItemCount(e.target.value)}
              className="w-full rounded-[10px] border border-white/10 bg-[#0e0e11] px-3 py-2 font-mono tabular-nums text-[13px] text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-[10px] bg-[#f2f2f0] px-4 py-2 text-[13px] font-semibold text-[#09090b] hover:bg-[#ffffff]"
          >
            Agregar
          </button>
          <button
            type="button"
            onClick={() => setAddingOpen(false)}
            className="rounded-[10px] px-3 py-2 text-[13px] text-[#b2b2b8] hover:text-[#f2f2f0]"
          >
            Cancelar
          </button>
        </form>
      )}

      {/* Item cards list */}
      <ul className="flex flex-col gap-2">
        {shown.length === 0 ? (
          <li className="rounded-[14px] border border-dashed border-white/15 bg-white/[0.02] px-5 py-9 text-center text-[14px] text-[#b2b2b8]">
            {rows.length === 0 ? (
              <p>Este proyecto todavía no tiene materiales. Arrastra un archivo .litematic o añade ítems arriba.</p>
            ) : (
              <>
                <p className="mb-3">
                  Sin resultados para «<strong className="text-[#f2f2f0]">{query.trim()}</strong>».
                </p>
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="rounded-[10px] border border-white/15 bg-white/[0.04] px-3 py-1.5 text-[13px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08]"
                >
                  Limpiar búsqueda
                </button>
              </>
            )}
          </li>
        ) : (
          shown.map((row) => {
            const approx =
              row.exactRequired !== undefined &&
              Math.abs(row.exactRequired - row.totalRequired) > 1e-6;
            const displayCount = row.missing;
            const isOpen = Boolean(openIds[row.itemId]);
            const candidates = getFarmCardsForItem(row.itemId, farmCards);
            const hasOrigins = isRaw && row.origins && row.origins.length > 0;

            return (
              <li
                key={row.itemId}
                className={`group rounded-[13px] border px-3.5 py-3 transition-colors ${
                  isOpen
                    ? 'border-[#f2f2f0]/40 bg-[#16161a]'
                    : 'border-white/[0.08] bg-[#111114] hover:border-white/15 hover:bg-[#16161a]'
                }`}
              >
                <div className="flex flex-wrap md:flex-nowrap items-center gap-3.5">
                  {/* Isometric cube icon */}
                  <CubeIcon itemId={row.itemId} className="w-[42px] h-[46px] drop-shadow-[0_4px_6px_rgba(0,0,0,0.35)]" />

                  {/* Main title + metadata + inline stock */}
                  <div className="min-w-0 flex-1 basis-[200px]">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-[15.5px] font-semibold tracking-[-0.01em] text-[#f2f2f0]">
                        {row.name}
                      </span>
                      <code className="font-mono text-[11.5px] text-[#85858e]">{row.itemId}</code>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#85858e]">
                      <label className="inline-flex items-center gap-1.5">
                        <span>Stock</span>
                        <input
                          type="number"
                          min={0}
                          value={row.stock}
                          aria-label={`Stock de ${row.name}`}
                          onChange={(e) =>
                            onUpdateStock(row.itemId, Math.max(0, parseInt(e.target.value, 10) || 0))
                          }
                          className="w-16 rounded-[6px] border border-white/10 bg-[#0e0e11] px-1.5 py-0.5 text-right font-mono text-[11.5px] tabular-nums text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
                        />
                      </label>
                      <span className="font-mono tabular-nums">
                        Total {formatNumber(row.totalRequired)}
                      </span>
                      {row.stackSize !== 64 && (
                        <span>Pila de {row.stackSize}</span>
                      )}
                      {approx && row.exactRequired !== undefined && (
                        <span>Exacto: {formatNumber(row.exactRequired)}</span>
                      )}
                    </div>
                  </div>

                  {/* Equivalence chips & FarmCard origin */}
                  <div className="flex flex-wrap items-center justify-start md:justify-end gap-1.5">
                    {row.missing > 0 && (
                      <span className="inline-flex items-center rounded-full border border-white/12 bg-white/[0.05] px-2.5 py-1 font-mono text-[12px] font-medium text-[#f2f2f0] whitespace-nowrap">
                        {formatStacksOnly(displayCount, row.stackSize)}
                      </span>
                    )}

                    {!row.storableInShulker ? (
                      <span className="inline-flex items-center rounded-full border border-dashed border-white/15 px-2.5 py-1 font-mono text-[12px] text-[#85858e] whitespace-nowrap">
                        No va en caja
                      </span>
                    ) : (
                      row.shulkers > 0 && (
                        <span className="inline-flex items-center rounded-full border border-[#f2f2f0]/40 bg-[#f2f2f0]/[0.13] px-2.5 py-1 font-mono text-[12px] font-medium text-[#e5a93c] whitespace-nowrap">
                          {row.shulkers} {row.shulkers === 1 ? 'caja' : 'cajas'}
                        </span>
                      )
                    )}

                    {row.status === 'complete' ? (
                      <span className="inline-flex items-center rounded-full border border-[#52d19a]/35 bg-[#52d19a]/[0.08] px-2.5 py-1 font-mono text-[11.5px] font-medium text-[#52d19a] whitespace-nowrap">
                        Completo
                      </span>
                    ) : row.status === 'manual' ? (
                      <span className="inline-flex items-center rounded-full border border-[#f5b84a]/35 bg-[#f5b84a]/[0.09] px-2.5 py-1 font-mono text-[11.5px] font-medium text-[#f5b84a] whitespace-nowrap">
                        Manual · {formatDuration(row.hoursExpected)}
                      </span>
                    ) : candidates.length > 1 ? (
                      <select
                        value={row.farmCard?.id ?? ''}
                        onChange={(e) => onAssignFarmCard(row.itemId, e.target.value)}
                        aria-label={`FarmCard para ${row.name}`}
                        className="max-w-[175px] rounded-full border border-white/15 bg-[#0e0e11] px-2.5 py-1 font-mono text-[11.5px] text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
                      >
                        {candidates.map((c) => (
                          <option key={c.farmCard.id} value={c.farmCard.id} className="bg-[#16161a]">
                            {c.farmCard.maquina} ({formatNumber(c.output.por_hora.promedio)}/h)
                          </option>
                        ))}
                      </select>
                    ) : row.farmCard ? (
                      <span className="inline-flex items-center rounded-full border border-[#52d19a]/30 bg-[#52d19a]/[0.07] px-2.5 py-1 font-mono text-[11.5px] text-[#b6ebd4] whitespace-nowrap">
                        {row.farmCard.maquina} · {formatDuration(row.hoursExpected)}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onQuickCreateFarmCard(row.itemId)}
                        className="inline-flex items-center rounded-full border border-[#ff6b6b]/35 bg-[#ff6b6b]/[0.08] px-2.5 py-1 font-mono text-[11.5px] font-medium text-[#ffb3ad] hover:bg-[#ff6b6b]/15 whitespace-nowrap"
                      >
                        Hueco · asignar granja
                      </button>
                    )}

                    {hasOrigins && (
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => toggleOpen(row.itemId)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[12px] font-medium transition-colors whitespace-nowrap ${
                          isOpen
                            ? 'border-[#f2f2f0]/40 bg-[#f2f2f0]/[0.13] text-[#f2f2f0]'
                            : 'border-white/15 text-[#b2b2b8] hover:border-white/25 hover:text-[#f2f2f0]'
                        }`}
                      >
                        Origen
                        <span className="rounded-full bg-white/[0.08] px-1.5 py-px text-[10.5px]">
                          {row.origins?.length ?? 0}
                        </span>
                        <ChevronDown
                          className={`w-3 h-3 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                        />
                      </button>
                    )}
                  </div>

                  {/* Count right-aligned */}
                  <div className="min-w-[82px] text-right ml-auto md:ml-0">
                    <span className="block text-[21px] font-bold leading-[1.1] tracking-[-0.02em] text-[#f2f2f0] tabular-nums">
                      {approx && <span className="mr-0.5 font-semibold text-[#f2f2f0]">≈</span>}
                      {formatNumber(displayCount)}
                    </span>
                    <span className="mt-0.5 block font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#85858e]">
                      {displayCount === 1 ? 'unidad' : 'unidades'}
                    </span>
                  </div>

                  {!isRaw && onRemoveMaterial && (
                    <button
                      type="button"
                      onClick={() => onRemoveMaterial(row.itemId)}
                      aria-label={`Quitar ${row.name}`}
                      className="p-1 text-[#85858e] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-[#ff6b6b] transition-opacity"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Expandable Origins panel with colored percentage bars */}
                {hasOrigins && isOpen && row.origins && (
                  <div className="mt-3 md:ml-[56px] grid gap-2 rounded-[11px] border border-white/[0.08] bg-[#0e0e11] px-3.5 py-3">
                    {row.origins.map((origin) => {
                      const width = Math.max(0, Math.min(100, origin.share * 100));
                      return (
                        <div
                          key={origin.id}
                          className="grid grid-cols-[8px_minmax(0,145px)_1fr_76px_52px] items-center gap-2.5 text-[13px]"
                        >
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: origin.color }}
                          />
                          <span className="truncate text-[#b2b2b8]" title={origin.name}>
                            {origin.name}
                          </span>
                          <span className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                            <i
                              className="block h-full min-w-[3px] rounded-full"
                              style={{
                                width: `${width.toFixed(1)}%`,
                                backgroundColor: origin.color,
                              }}
                            />
                          </span>
                          <span className="text-right font-mono text-[12px] text-[#f2f2f0] tabular-nums whitespace-nowrap">
                            {formatNumber(origin.exact)}
                          </span>
                          <span className="text-right font-mono text-[11.5px] text-[#85858e] tabular-nums">
                            {Math.round(origin.share * 100)}%
                          </span>
                        </div>
                      );
                    })}
                    <p className="mt-1 border-t border-dashed border-white/[0.08] pt-2 text-[12px] text-[#85858e]">
                      {row.origins.length === 1 && row.origins[0].id === row.itemId
                        ? 'Se usa tal cual en el schematic: esta materia prima no se expande en receta.'
                        : `Aporte de ${row.origins.length} ${row.origins.length === 1 ? 'material' : 'materiales'} según la receta elegida.`}
                    </p>
                  </div>
                )}
              </li>
            );
          })
        )}
      </ul>

      {remaining > 0 && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={() => setLimit((prev) => prev + PAGE_SIZE)}
            className="rounded-[10px] border border-white/15 bg-white/[0.04] px-4 py-2 text-[13px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08]"
          >
            Mostrar {Math.min(PAGE_SIZE, remaining)} más · {remaining} restantes
          </button>
        </div>
      )}
    </div>
  );
}
