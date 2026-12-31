import { useEffect, useState } from 'react';
import { AlertTriangle, Download, Plus, Save, Trash2 } from 'lucide-react';
import { CubeIcon } from './CubeIcon';
import { getItemName, normalizeItemId } from '../data/recipes';
import {
  downloadTextFile,
  parseFarmCardText,
  serializeFarmCardToYaml,
  validateFarmCard,
} from '../lib/farmcard';
import { formatNumber } from '../lib/planner';
import type { FarmCard, FarmCardOutput } from '../types/datum';

interface FarmCardsViewProps {
  farmCards: FarmCard[];
  prefillItemId?: string | null;
  onClearPrefill: () => void;
  onSaveFarmCard: (card: FarmCard) => void;
  onDeleteFarmCard: (id: string) => void;
}

function makeEmptyCard(itemId = 'iron_ingot'): FarmCard {
  const cleanItem = normalizeItemId(itemId || 'iron_ingot');
  return {
    id: `fc-new-${Date.now().toString(36)}`,
    maquina: `granja-${cleanItem.replace(/_/g, '-')}`,
    version_minecraft: '26.3',
    medicion: {
      duracion_horas: 2,
      tps: 20,
      mspt_promedio: 12,
      distancia_afk: 24,
      chunk_loading: 'jugador cerca',
      semilla: '123456',
    },
    resultados: [
      {
        item: cleanItem,
        por_hora: { promedio: 1200, minimo: 1000, maximo: 1400 },
      },
    ],
    notas: '',
    isSample: false,
    updatedAt: new Date().toISOString(),
  };
}

export function FarmCardsView({
  farmCards,
  prefillItemId,
  onClearPrefill,
  onSaveFarmCard,
  onDeleteFarmCard,
}: FarmCardsViewProps) {
  const [selectedId, setSelectedId] = useState<string>(farmCards[0]?.id ?? '');
  const [draft, setDraft] = useState<FarmCard>(() =>
    prefillItemId
      ? makeEmptyCard(prefillItemId)
      : farmCards[0]
        ? structuredClone(farmCards[0])
        : makeEmptyCard()
  );
  const [mode, setMode] = useState<'form' | 'yaml'>('form');
  const [yamlText, setYamlText] = useState(() => serializeFarmCardToYaml(draft));
  const [yamlError, setYamlError] = useState<string | null>(null);
  const [isNew, setIsNew] = useState<boolean>(Boolean(prefillItemId) || farmCards.length === 0);

  useEffect(() => {
    if (prefillItemId) {
      const fresh = makeEmptyCard(prefillItemId);
      setDraft(fresh);
      setYamlText(serializeFarmCardToYaml(fresh));
      setSelectedId('');
      setIsNew(true);
      setMode('form');
      setYamlError(null);
      onClearPrefill();
    }
  }, [prefillItemId, onClearPrefill]);

  const selectCard = (card: FarmCard) => {
    const clone = structuredClone(card);
    setSelectedId(card.id);
    setDraft(clone);
    setYamlText(serializeFarmCardToYaml(clone));
    setIsNew(false);
    setYamlError(null);
  };

  const handleNew = () => {
    const fresh = makeEmptyCard();
    setSelectedId('');
    setDraft(fresh);
    setYamlText(serializeFarmCardToYaml(fresh));
    setIsNew(true);
    setMode('form');
    setYamlError(null);
  };

  const switchMode = (next: 'form' | 'yaml') => {
    if (next === 'yaml') {
      setYamlText(serializeFarmCardToYaml(draft));
      setYamlError(null);
      setMode('yaml');
    } else {
      try {
        const parsed = parseFarmCardText(yamlText);
        setDraft({ ...parsed, id: draft.id, isSample: draft.isSample });
        setYamlError(null);
        setMode('form');
      } catch (err) {
        setYamlError(err instanceof Error ? err.message : 'Error en YAML');
      }
    }
  };

  const validation = validateFarmCard(draft);

  const handleSave = () => {
    let toSave = draft;
    if (mode === 'yaml') {
      try {
        const parsed = parseFarmCardText(yamlText);
        toSave = { ...parsed, id: isNew ? parsed.id : draft.id, isSample: false };
        setDraft(toSave);
        setYamlError(null);
      } catch (err) {
        setYamlError(err instanceof Error ? err.message : 'Error al validar YAML');
        return;
      }
    } else {
      if (!validation.valid) return;
      toSave = { ...draft, isSample: false, updatedAt: new Date().toISOString() };
    }
    onSaveFarmCard(toSave);
    setSelectedId(toSave.id);
    setIsNew(false);
    setYamlText(serializeFarmCardToYaml(toSave));
  };

  const updateOutput = (
    idx: number,
    patch: Partial<FarmCardOutput> & { rate?: Partial<FarmCardOutput['por_hora']> }
  ) => {
    setDraft((prev) => {
      const next = [...prev.resultados];
      const cur = next[idx];
      next[idx] = {
        ...cur,
        ...(patch.item !== undefined ? { item: normalizeItemId(patch.item) } : {}),
        por_hora: { ...cur.por_hora, ...(patch.rate ?? {}) },
      };
      return { ...prev, resultados: next };
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      <div className="lg:col-span-4 rounded-[16px] border border-white/[0.08] bg-[#111114] overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3.5">
          <div>
            <h2 className="text-[14.5px] font-semibold text-[#f2f2f0]">
              FarmCards ({farmCards.length})
            </h2>
            <p className="text-[11.5px] text-[#85858e]">Formato abierto YAML</p>
          </div>
          <button
            type="button"
            onClick={handleNew}
            className="inline-flex items-center gap-1 rounded-[10px] bg-[#f2f2f0] px-3 py-1.5 text-[12px] font-semibold text-[#09090b] hover:bg-[#ffffff] whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Nueva
          </button>
        </div>

        <div className="divide-y divide-white/[0.06] max-h-[600px] overflow-y-auto">
          {farmCards.map((card) => {
            const active = !isNew && card.id === selectedId;
            const v = validateFarmCard(card);
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => selectCard(card)}
                className={`w-full text-left px-4 py-3 transition-colors ${
                  active ? 'bg-[#16161a]' : 'hover:bg-white/[0.025]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <div className="shrink-0 mt-0.5 flex flex-col items-center gap-1">
                    <CubeIcon
                      itemId={card.resultados[0]?.item ?? 'chest'}
                      className="w-8 h-8 drop-shadow-[0_3px_5px_rgba(0,0,0,0.35)]"
                    />
                    {card.resultados.length > 1 && (
                      <div className="flex items-center -space-x-1.5">
                        {card.resultados.slice(1, 4).map((extra, i) => (
                          <CubeIcon
                            key={`${extra.item}-${i}`}
                            itemId={extra.item}
                            className="w-4 h-4 rounded-[3px] bg-[#0e0e11]/80 ring-1 ring-white/10"
                          />
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[13.5px] font-semibold truncate ${
                          active ? 'text-[#f2f2f0]' : 'text-[#f2f2f0]'
                        }`}
                      >
                        {card.maquina}
                      </span>
                      {v.warnings.length > 0 && (
                        <AlertTriangle className="w-3.5 h-3.5 text-[#f5b84a] shrink-0" />
                      )}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-[#85858e] tabular-nums truncate">
                      {card.version_minecraft} · TPS {card.medicion.tps} · MSPT {card.medicion.mspt_promedio} · {card.medicion.duracion_horas} h
                    </div>
                    <div className="mt-1 text-[12px] text-[#b2b2b8] truncate">
                      {card.resultados
                        .map((r) => `${getItemName(r.item)} ${formatNumber(r.por_hora.promedio)}/h`)
                        .join(' · ')}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="lg:col-span-8 rounded-[16px] border border-white/[0.08] bg-[#111114] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <h3 className="text-[15px] font-semibold text-[#f2f2f0]">
              {isNew ? 'Nueva ficha FarmCard' : draft.maquina}
            </h3>
            <div className="inline-flex rounded-[10px] border border-white/[0.08] bg-[#0e0e11] p-0.5">
              <button
                type="button"
                onClick={() => switchMode('form')}
                className={`rounded-[8px] px-2.5 py-1 text-[12px] font-medium transition-colors ${
                  mode === 'form' ? 'bg-[#f2f2f0] text-[#0b0b0d] font-semibold' : 'text-[#b2b2b8]'
                }`}
              >
                Formulario
              </button>
              <button
                type="button"
                onClick={() => switchMode('yaml')}
                className={`rounded-[8px] px-2.5 py-1 text-[12px] font-medium transition-colors ${
                  mode === 'yaml' ? 'bg-[#f2f2f0] text-[#0b0b0d] font-semibold' : 'text-[#b2b2b8]'
                }`}
              >
                YAML
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `${draft.maquina || 'farmcard'}.yaml`,
                  mode === 'yaml' ? yamlText : serializeFarmCardToYaml(draft),
                  'text/yaml;charset=utf-8'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/15 bg-white/[0.04] px-3 py-1.5 text-[12.5px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              YAML
            </button>
            {!isNew && (
              <button
                type="button"
                onClick={() => {
                  onDeleteFarmCard(draft.id);
                  const next = farmCards.find((c) => c.id !== draft.id);
                  if (next) selectCard(next);
                  else handleNew();
                }}
                aria-label="Eliminar ficha"
                className="rounded-[10px] border border-white/15 p-1.5 text-[#b2b2b8] hover:text-[#ff6b6b] hover:border-[#ff6b6b]/40"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={mode === 'form' && !validation.valid}
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#f2f2f0] px-3.5 py-1.5 text-[12.5px] font-semibold text-[#09090b] hover:bg-[#ffffff] disabled:opacity-50 whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              Guardar
            </button>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {mode === 'yaml' ? (
            <div className="space-y-3">
              <textarea
                value={yamlText}
                onChange={(e) => {
                  setYamlText(e.target.value);
                  setYamlError(null);
                }}
                spellCheck={false}
                rows={18}
                className="w-full rounded-[12px] border border-white/10 bg-[#0b0b0f] p-4 font-mono text-[12.5px] leading-relaxed text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
              />
              {yamlError && (
                <div className="rounded-[11px] border border-[#ff6b6b]/35 bg-[#ff6b6b]/10 px-3.5 py-2.5 text-[12.5px] text-[#ffb3ad]">
                  {yamlError}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#85858e]">
                    Nombre / ID de máquina
                  </label>
                  <input
                    type="text"
                    value={draft.maquina}
                    onChange={(e) => setDraft({ ...draft, maquina: e.target.value })}
                    className="w-full rounded-[10px] border border-white/10 bg-[#0e0e11] px-3 py-2 font-mono text-[13px] text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#85858e]">
                    Versión MC
                  </label>
                  <input
                    type="text"
                    value={draft.version_minecraft}
                    onChange={(e) => setDraft({ ...draft, version_minecraft: e.target.value })}
                    className="w-full rounded-[10px] border border-white/10 bg-[#0e0e11] px-3 py-2 font-mono text-[13px] text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
                  />
                </div>
              </div>

              <div className="border-t border-white/[0.08] pt-4">
                <div className="mb-3 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[#85858e]">
                  Condiciones de medición
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {[
                    { label: 'Duración (h)', value: draft.medicion.duracion_horas, step: '0.25', onChange: (v: string) => setDraft({ ...draft, medicion: { ...draft.medicion, duracion_horas: Number(v) || 0 } }) },
                    { label: 'TPS', value: draft.medicion.tps, step: '0.1', onChange: (v: string) => setDraft({ ...draft, medicion: { ...draft.medicion, tps: Number(v) || 0 } }) },
                    { label: 'MSPT prom.', value: draft.medicion.mspt_promedio, step: '0.1', onChange: (v: string) => setDraft({ ...draft, medicion: { ...draft.medicion, mspt_promedio: Number(v) || 0 } }) },
                    { label: 'Distancia AFK', value: draft.medicion.distancia_afk, step: '1', onChange: (v: string) => setDraft({ ...draft, medicion: { ...draft.medicion, distancia_afk: Number(v) || 0 } }) },
                  ].map((f) => (
                    <div key={f.label}>
                      <label className="mb-1 block text-[11.5px] text-[#85858e]">{f.label}</label>
                      <input
                        type="number"
                        step={f.step}
                        value={f.value}
                        onChange={(e) => f.onChange(e.target.value)}
                        className="w-full rounded-[10px] border border-white/10 bg-[#0e0e11] px-2.5 py-1.5 font-mono text-[12.5px] tabular-nums text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
                      />
                    </div>
                  ))}
                  <div>
                    <label className="mb-1 block text-[11.5px] text-[#85858e]">Chunk loading</label>
                    <input
                      type="text"
                      value={draft.medicion.chunk_loading}
                      onChange={(e) =>
                        setDraft({ ...draft, medicion: { ...draft.medicion, chunk_loading: e.target.value } })
                      }
                      className="w-full rounded-[10px] border border-white/10 bg-[#0e0e11] px-2.5 py-1.5 text-[12.5px] text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11.5px] text-[#85858e]">Semilla</label>
                    <input
                      type="text"
                      value={draft.medicion.semilla}
                      onChange={(e) =>
                        setDraft({ ...draft, medicion: { ...draft.medicion, semilla: e.target.value } })
                      }
                      className="w-full rounded-[10px] border border-white/10 bg-[#0e0e11] px-2.5 py-1.5 font-mono text-[12.5px] text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="border-t border-white/[0.08] pt-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[#85858e]">
                    Resultados por hora
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        resultados: [
                          ...prev.resultados,
                          { item: 'redstone', por_hora: { promedio: 500, minimo: 400, maximo: 600 } },
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#f2f2f0] hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Añadir salida
                  </button>
                </div>

                <div className="space-y-2.5">
                  {draft.resultados.map((res, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end rounded-[12px] border border-white/[0.08] bg-[#0e0e11] p-3"
                    >
                      <div className="sm:col-span-4">
                        <label className="mb-1 block text-[11px] text-[#85858e]">Ítem ID</label>
                        <div className="flex items-center gap-2">
                          <CubeIcon itemId={res.item || 'chest'} className="w-7 h-7" />
                          <input
                            type="text"
                            value={res.item}
                            onChange={(e) => updateOutput(idx, { item: e.target.value })}
                            className="w-full min-w-0 rounded-[8px] border border-white/10 bg-[#111114] px-2.5 py-1.5 font-mono text-[12px] text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
                          />
                        </div>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[11px] text-[#85858e]">Mín./h</label>
                        <input
                          type="number"
                          min={0}
                          value={res.por_hora.minimo}
                          onChange={(e) => updateOutput(idx, { rate: { minimo: Number(e.target.value) || 0 } })}
                          className="w-full rounded-[8px] border border-white/10 bg-[#111114] px-2 py-1.5 font-mono text-[12px] tabular-nums text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="mb-1 block text-[11px] text-[#85858e]">Promedio/h</label>
                        <input
                          type="number"
                          min={0}
                          value={res.por_hora.promedio}
                          onChange={(e) => updateOutput(idx, { rate: { promedio: Number(e.target.value) || 0 } })}
                          className="w-full rounded-[8px] border border-white/10 bg-[#111114] px-2 py-1.5 font-mono text-[12px] tabular-nums text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[11px] text-[#85858e]">Máx./h</label>
                        <input
                          type="number"
                          min={0}
                          value={res.por_hora.maximo}
                          onChange={(e) => updateOutput(idx, { rate: { maximo: Number(e.target.value) || 0 } })}
                          className="w-full rounded-[8px] border border-white/10 bg-[#111114] px-2 py-1.5 font-mono text-[12px] tabular-nums text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        {draft.resultados.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                resultados: prev.resultados.filter((_, i) => i !== idx),
                              }))
                            }
                            aria-label="Quitar salida"
                            className="p-1.5 text-[#85858e] hover:text-[#ff6b6b]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {validation.errors.length > 0 && (
            <div className="rounded-[11px] border border-[#ff6b6b]/35 bg-[#ff6b6b]/10 px-3.5 py-2.5 text-[12px] text-[#ffb3ad] space-y-1">
              {validation.errors.map((err, i) => (
                <div key={i}>{err}</div>
              ))}
            </div>
          )}

          {validation.warnings.length > 0 && (
            <div className="rounded-[11px] border border-[#f5b84a]/35 bg-[#f5b84a]/[0.08] px-3.5 py-2.5 text-[12px] text-[#f4d9a4] space-y-1">
              {validation.warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#f5b84a]" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Comparador de consistencia de mediciones */}
      {farmCards.length > 0 && (
        <div className="lg:col-span-12 rounded-[16px] border border-white/[0.08] bg-[#111114] p-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-[14.5px] font-semibold text-[#f2f2f0]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#f2f2f0]" />
                Comparador de mediciones
              </h3>
              <p className="mt-0.5 text-[12.5px] text-[#85858e]">
                Verifica si dos granjas fueron medidas en condiciones comparables (TPS, MSPT, duración y carga de chunks).
              </p>
            </div>
            <span className="font-mono text-[11.5px] text-[#85858e]">
              Referencia ideal: TPS 20 · duración ≥ 1 h
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-white/[0.08] text-left font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#85858e]">
                  <th className="pb-2 pr-3">Máquina</th>
                  <th className="pb-2 px-2">Versión</th>
                  <th className="pb-2 px-2 text-right">Duración</th>
                  <th className="pb-2 px-2 text-right">TPS</th>
                  <th className="pb-2 px-2 text-right">MSPT</th>
                  <th className="pb-2 px-2 text-right">AFK</th>
                  <th className="pb-2 px-2">Carga</th>
                  <th className="pb-2 pl-2">Salida principal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {farmCards.map((c) => {
                  const main = c.resultados[0];
                  const tpsWarn = c.medicion.tps < 19.5;
                  const msptWarn = c.medicion.mspt_promedio > 40;
                  const durWarn = c.medicion.duracion_horas < 0.5;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => selectCard(c)}
                      className="cursor-pointer hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="py-2.5 pr-3 font-medium text-[#f2f2f0] whitespace-nowrap">
                        {c.maquina}
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[12px] text-[#b2b2b8] whitespace-nowrap">
                        {c.version_minecraft}
                      </td>
                      <td className={`py-2.5 px-2 text-right font-mono tabular-nums text-[12px] whitespace-nowrap ${durWarn ? 'text-[#f5b84a]' : 'text-[#b2b2b8]'}`}>
                        {c.medicion.duracion_horas} h
                      </td>
                      <td className={`py-2.5 px-2 text-right font-mono tabular-nums text-[12px] whitespace-nowrap ${tpsWarn ? 'text-[#f5b84a]' : 'text-[#52d19a]'}`}>
                        {c.medicion.tps}
                      </td>
                      <td className={`py-2.5 px-2 text-right font-mono tabular-nums text-[12px] whitespace-nowrap ${msptWarn ? 'text-[#ff6b6b]' : 'text-[#b2b2b8]'}`}>
                        {c.medicion.mspt_promedio} ms
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[12px] text-[#b2b2b8] whitespace-nowrap">
                        {c.medicion.distancia_afk}
                      </td>
                      <td className="py-2.5 px-2 text-[12px] text-[#b2b2b8] whitespace-nowrap">
                        {c.medicion.chunk_loading}
                      </td>
                      <td className="py-2.5 pl-2 font-mono tabular-nums text-[12px] text-[#f2f2f0] whitespace-nowrap">
                        {main ? (
                          <span className="inline-flex items-center gap-1.5">
                            <CubeIcon itemId={main.item} className="w-5 h-5" />
                            <span>
                              {getItemName(main.item)} {formatNumber(main.por_hora.promedio)}/h
                            </span>
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
