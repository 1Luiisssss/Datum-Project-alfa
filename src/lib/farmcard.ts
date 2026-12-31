import { dump, load } from 'js-yaml';
import { normalizeItemId } from '../data/recipes';
import type { FarmCard, FarmCardOutput } from '../types/datum';

export interface FarmCardValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export function serializeFarmCardToYaml(card: FarmCard): string {
  const doc = {
    maquina: card.maquina,
    version_minecraft: String(card.version_minecraft),
    medicion: {
      duracion_horas: card.medicion.duracion_horas,
      tps: card.medicion.tps,
      mspt_promedio: card.medicion.mspt_promedio,
      distancia_afk: card.medicion.distancia_afk,
      chunk_loading: card.medicion.chunk_loading,
      semilla: card.medicion.semilla,
    },
    resultados: card.resultados.map((r) => ({
      item: normalizeItemId(r.item),
      por_hora: {
        promedio: r.por_hora.promedio,
        minimo: r.por_hora.minimo,
        maximo: r.por_hora.maximo,
      },
    })),
    ...(card.notas?.trim() ? { notas: card.notas.trim() } : {}),
  };

  return dump(doc, { indent: 2, lineWidth: 100, noRefs: true });
}

export function validateFarmCard(card: Partial<FarmCard>): FarmCardValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!card.maquina || !card.maquina.trim()) {
    errors.push('Falta el identificador de la máquina (maquina).');
  }

  if (!card.version_minecraft || !String(card.version_minecraft).trim()) {
    warnings.push('No se indicó la versión de Minecraft (version_minecraft).');
  }

  if (!card.medicion) {
    errors.push('Falta el bloque "medicion".');
  } else {
    if (card.medicion.tps <= 0 || card.medicion.tps > 20) {
      errors.push('El TPS debe estar entre 0.1 y 20.');
    } else if (card.medicion.tps < 19.5) {
      warnings.push(
        `TPS medido de ${card.medicion.tps}: la tasa puede no ser comparable con mediciones a 20 TPS.`
      );
    }

    if (card.medicion.duracion_horas <= 0) {
      warnings.push('La duración de medición debe ser mayor a 0 horas.');
    } else if (card.medicion.duracion_horas < 0.5) {
      warnings.push('Medición menor a 30 min: en granjas aleatorias conviene medir al menos 1–3 h.');
    }

    if (card.medicion.mspt_promedio > 50) {
      warnings.push(`MSPT alto (${card.medicion.mspt_promedio} ms): el servidor estuvo con lag.`);
    }
  }

  if (!card.resultados || card.resultados.length === 0) {
    errors.push('Debe incluir al menos un ítem en "resultados".');
  } else {
    for (const r of card.resultados) {
      if (!r.item || !r.item.trim()) {
        errors.push('Hay un resultado sin identificador de ítem.');
        continue;
      }
      const { minimo, promedio, maximo } = r.por_hora;
      if (promedio <= 0) {
        errors.push(`"${r.item}": el promedio por hora debe ser mayor a 0.`);
      }
      if (minimo > promedio || promedio > maximo) {
        errors.push(`"${r.item}": el orden debe cumplir minimo <= promedio <= maximo.`);
      }
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

export function parseFarmCardText(rawText: string): FarmCard {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('El contenido YAML/JSON está vacío.');
  }

  let parsed: unknown;
  try {
    parsed = load(trimmed);
  } catch (err) {
    throw new Error(`YAML inválido: ${err instanceof Error ? err.message : 'error de sintaxis'}`);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('La ficha FarmCard debe ser un objeto con "maquina", "medicion" y "resultados".');
  }

  const obj = parsed as Record<string, unknown>;
  const med = (obj['medicion'] as Record<string, unknown> | undefined) ?? {};
  const rawResults = Array.isArray(obj['resultados']) ? obj['resultados'] : [];

  const resultados: FarmCardOutput[] = rawResults.map((entry) => {
    const r = (entry ?? {}) as Record<string, unknown>;
    const ph = (r['por_hora'] as Record<string, unknown> | undefined) ?? {};
    const avg = Number(ph['promedio'] ?? 0);
    const min = ph['minimo'] !== undefined ? Number(ph['minimo']) : avg;
    const max = ph['maximo'] !== undefined ? Number(ph['maximo']) : avg;
    return {
      item: normalizeItemId(String(r['item'] ?? '')),
      por_hora: {
        promedio: Number.isFinite(avg) ? avg : 0,
        minimo: Number.isFinite(min) ? min : avg,
        maximo: Number.isFinite(max) ? max : avg,
      },
    };
  });

  const maquina = String(obj['maquina'] ?? '').trim();
  const card: FarmCard = {
    id: `fc-${normalizeItemId(maquina || 'maquina')}-${Date.now().toString(36)}`,
    maquina,
    version_minecraft: String(obj['version_minecraft'] ?? '26.3'),
    medicion: {
      duracion_horas: Number(med['duracion_horas'] ?? 1),
      tps: Number(med['tps'] ?? 20),
      mspt_promedio: Number(med['mspt_promedio'] ?? 10),
      distancia_afk: Number(med['distancia_afk'] ?? 24),
      chunk_loading: String(med['chunk_loading'] ?? 'jugador cerca'),
      semilla: String(med['semilla'] ?? ''),
    },
    resultados,
    notas: obj['notas'] ? String(obj['notas']) : undefined,
    isSample: false,
    updatedAt: new Date().toISOString(),
  };

  const validation = validateFarmCard(card);
  if (!validation.valid) {
    throw new Error(validation.errors[0]);
  }

  return card;
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
