import { useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { CubeIcon } from './CubeIcon';
import { normalizeItemId } from '../data/recipes';
import { formatNumber } from '../lib/planner';
import type { RecipeDefinition, UsedRecipeCard } from '../types/datum';

interface RecipesViewProps {
  recipes: UsedRecipeCard[];
  customRecipes: RecipeDefinition[];
  onSaveCustomRecipe: (recipe: RecipeDefinition) => void;
  onDeleteCustomRecipe: (outputId: string) => void;
}

const KIND_STYLE: Record<UsedRecipeCard['kind'], string> = {
  craft: 'border-white/[0.08] text-[#b2b2b8]',
  smelt: 'border-[#ffaa50]/35 bg-[#ffaa50]/[0.08] text-[#ffc27a]',
  blast: 'border-[#ff824a]/35 bg-[#ff824a]/[0.08] text-[#ffb08a]',
  stonecut: 'border-[#78d2be]/35 bg-[#78d2be]/[0.08] text-[#9ad7c8]',
};

const KIND_ORDER: Record<UsedRecipeCard['kind'], number> = {
  craft: 0,
  smelt: 1,
  blast: 2,
  stonecut: 3,
};

export function RecipesView({
  recipes,
  customRecipes,
  onSaveCustomRecipe,
  onDeleteCustomRecipe,
}: RecipesViewProps) {
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<'name-asc' | 'name-desc' | 'kind'>('name-asc');
  const [formOpen, setFormOpen] = useState(false);

  const [outputId, setOutputId] = useState('');
  const [outputCount, setOutputCount] = useState('1');
  const [station, setStation] = useState<RecipeDefinition['station']>('mesa_crafteo');
  const [inputs, setInputs] = useState<Array<{ itemId: string; count: string }>>([
    { itemId: '', count: '1' },
  ]);

  const customSet = useMemo(
    () => new Set(customRecipes.map((r) => normalizeItemId(r.outputId))),
    [customRecipes]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return recipes
      .filter((r) => {
        if (!q) return true;
        if (r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q)) return true;
        return r.ingredients.some(
          (i) => i.name.toLowerCase().includes(q) || i.id.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortKey === 'name-desc') return b.name.localeCompare(a.name, 'es');
        if (sortKey === 'kind') {
          return KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name, 'es');
        }
        return a.name.localeCompare(b.name, 'es');
      });
  }, [recipes, query, sortKey]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const out = normalizeItemId(outputId);
    const outQty = Math.max(1, parseInt(outputCount, 10) || 1);
    const cleanInputs = inputs
      .map((inp) => ({
        itemId: normalizeItemId(inp.itemId),
        count: Math.max(1, parseInt(inp.count, 10) || 1),
      }))
      .filter((inp) => inp.itemId.length > 0);
    if (!out || cleanInputs.length === 0) return;

    onSaveCustomRecipe({
      outputId: out,
      outputCount: outQty,
      station,
      inputs: cleanInputs,
      isCustom: true,
    });
    setOutputId('');
    setOutputCount('1');
    setInputs([{ itemId: '', count: '1' }]);
    setFormOpen(false);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2.5">
        <label className="flex flex-1 min-w-[230px] h-[42px] items-center gap-2.5 rounded-[11px] border border-white/[0.08] bg-[#0e0e11] px-3 text-[#85858e] focus-within:border-[#f2f2f0]/40 focus-within:text-[#b2b2b8] transition-colors">
          <Search className="w-4 h-4 shrink-0" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar receta o ingrediente…"
            className="h-full w-full min-w-0 bg-transparent text-[14px] font-medium text-[#f2f2f0] placeholder:font-normal placeholder:text-[#85858e] focus:outline-none"
          />
        </label>

        <label className="flex h-[42px] items-center gap-2 rounded-[11px] border border-white/[0.08] bg-[#0e0e11] pl-3 pr-2 focus-within:border-[#f2f2f0]/40">
          <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#85858e]">
            Ordenar
          </span>
          <select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as typeof sortKey)}
            className="bg-transparent pr-1 text-[13.5px] font-medium text-[#f2f2f0] focus:outline-none cursor-pointer"
          >
            <option value="name-asc" className="bg-[#16161a]">Nombre (A–Z)</option>
            <option value="name-desc" className="bg-[#16161a]">Nombre (Z–A)</option>
            <option value="kind" className="bg-[#16161a]">Tipo de receta</option>
          </select>
        </label>

        <button
          type="button"
          onClick={() => setFormOpen((v) => !v)}
          className="inline-flex h-[42px] items-center gap-1.5 rounded-[11px] border border-white/15 bg-white/[0.04] px-3.5 text-[13px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08] whitespace-nowrap"
        >
          <Plus className="w-4 h-4 text-[#f2f2f0]" />
          Receta personalizada
        </button>

        <p className="ml-auto font-mono text-[12px] font-medium text-[#85858e] tabular-nums whitespace-nowrap">
          {filtered.length === recipes.length
            ? `${formatNumber(recipes.length)} ${recipes.length === 1 ? 'receta' : 'recetas'}`
            : `${formatNumber(filtered.length)} de ${formatNumber(recipes.length)}`}
        </p>
      </div>

      <p className="my-3.5 max-w-[88ch] text-[13px] leading-[1.55] text-[#85858e]">
        Recetas que usa el cálculo: una receta principal por ítem. Puedes añadir o sobrescribir recetas personalizadas si algún bloque de tu schematic no está en la base.
      </p>

      {/* Custom recipe editor */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="mb-4 space-y-3 rounded-[14px] border border-[#f2f2f0]/30 bg-[#111114] p-4"
        >
          <div className="text-[13.5px] font-semibold text-[#f2f2f0]">
            Nueva receta personalizada
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-5">
              <label className="mb-1 block text-[11px] text-[#85858e]">
                Resultado (item ID, ej. observer)
              </label>
              <input
                type="text"
                required
                value={outputId}
                onChange={(e) => setOutputId(e.target.value)}
                placeholder="iron_trapdoor"
                className="w-full rounded-[8px] border border-white/10 bg-[#0e0e11] px-2.5 py-1.5 font-mono text-[12.5px] text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="mb-1 block text-[11px] text-[#85858e]">Cantidad que rinde</label>
              <input
                type="number"
                min={1}
                required
                value={outputCount}
                onChange={(e) => setOutputCount(e.target.value)}
                className="w-full rounded-[8px] border border-white/10 bg-[#0e0e11] px-2.5 py-1.5 font-mono tabular-nums text-[12.5px] text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="mb-1 block text-[11px] text-[#85858e]">Estación</label>
              <select
                value={station}
                onChange={(e) => setStation(e.target.value as RecipeDefinition['station'])}
                className="w-full rounded-[8px] border border-white/10 bg-[#0e0e11] px-2.5 py-1.5 text-[12.5px] text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
              >
                <option value="mesa_crafteo" className="bg-[#16161a]">Mesa de trabajo</option>
                <option value="horno" className="bg-[#16161a]">Horno</option>
                <option value="alto_horno" className="bg-[#16161a]">Alto horno</option>
                <option value="cortapiedras" className="bg-[#16161a]">Cortapiedras</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[#85858e]">Ingredientes</span>
              <button
                type="button"
                onClick={() => setInputs((prev) => [...prev, { itemId: '', count: '1' }])}
                className="text-[12px] font-medium text-[#f2f2f0] hover:underline"
              >
                + Añadir ingrediente
              </button>
            </div>
            {inputs.map((inp, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  required
                  value={inp.itemId}
                  onChange={(e) =>
                    setInputs((prev) =>
                      prev.map((p, i) => (i === idx ? { ...p, itemId: e.target.value } : p))
                    )
                  }
                  placeholder="iron_ingot"
                  className="flex-1 rounded-[8px] border border-white/10 bg-[#0e0e11] px-2.5 py-1.5 font-mono text-[12.5px] text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
                />
                <input
                  type="number"
                  min={1}
                  required
                  value={inp.count}
                  onChange={(e) =>
                    setInputs((prev) =>
                      prev.map((p, i) => (i === idx ? { ...p, count: e.target.value } : p))
                    )
                  }
                  className="w-20 rounded-[8px] border border-white/10 bg-[#0e0e11] px-2.5 py-1.5 font-mono tabular-nums text-[12.5px] text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
                />
                {inputs.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setInputs((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label="Quitar ingrediente"
                    className="p-1.5 text-[#85858e] hover:text-[#ff6b6b]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              className="rounded-[10px] bg-[#f2f2f0] px-4 py-1.5 text-[12.5px] font-semibold text-[#09090b] hover:bg-[#ffffff]"
            >
              Guardar receta
            </button>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-[10px] px-3 py-1.5 text-[12.5px] text-[#b2b2b8] hover:text-[#f2f2f0]"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-[14px] border border-dashed border-white/15 bg-white/[0.02] px-5 py-9 text-center text-[14px] text-[#b2b2b8]">
          {recipes.length === 0
            ? 'Sin recetas: todos los materiales de este proyecto son materias primas directas.'
            : `Sin recetas para «${query.trim()}».`}
        </div>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {filtered.map((recipe) => {
            const isCustom = customSet.has(recipe.id);
            return (
              <li
                key={recipe.id}
                className="flex flex-col gap-3 rounded-[14px] border border-white/[0.08] bg-[#111114] px-4 py-3.5 hover:border-white/15 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <CubeIcon itemId={recipe.id} className="w-[38px] h-[41px]" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15.5px] font-semibold tracking-[-0.01em] text-[#f2f2f0]">
                      {recipe.name}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <code className="font-mono text-[11.5px] text-[#85858e]">{recipe.id}</code>
                      <span
                        className={`rounded-[7px] border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] whitespace-nowrap ${KIND_STYLE[recipe.kind]}`}
                      >
                        {recipe.kindLabel}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 font-mono text-[12.5px] font-semibold text-[#f2f2f0] tabular-nums whitespace-nowrap">
                      ×{formatNumber(recipe.outputCount)}
                    </span>
                    {isCustom && (
                      <button
                        type="button"
                        onClick={() => onDeleteCustomRecipe(recipe.id)}
                        aria-label={`Eliminar receta personalizada de ${recipe.name}`}
                        className="p-1 text-[#85858e] hover:text-[#ff6b6b]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <ul className="flex flex-wrap gap-1.5" aria-label="Ingredientes">
                  {recipe.ingredients.map((ing) => (
                    <li
                      key={`${recipe.id}-${ing.id}`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.035] pl-1.5 pr-2.5 py-1 text-[13px]"
                    >
                      <CubeIcon itemId={ing.id} className="w-[20px] h-[22px]" />
                      <span className="text-[#b2b2b8]">{ing.name}</span>
                      <span className="font-mono text-[12px] font-semibold text-[#e5a93c] tabular-nums">
                        ×{formatNumber(ing.qty)}
                      </span>
                    </li>
                  ))}
                </ul>

                {recipe.note && (
                  <p className="text-[12px] text-[#f2f2f0]">{recipe.note}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
