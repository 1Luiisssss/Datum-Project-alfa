import type { ForecastResult, PlannedMaterialRow, UsedRecipeCard } from '../types/datum';

export interface AfkBottleneckItem {
  itemId: string;
  name: string;
  farmName: string;
  hoursExpected: number;
  sharePct: number;
  missing: number;
  shulkers: number;
  isCritical: boolean;
}

export interface SubFarmRecommendation {
  rank: number;
  itemId: string;
  name: string;
  missing: number;
  shulkers: number;
  recipeFanOut: number;
  originNames: string[];
  reason: string;
  score: number;
  priority: 'alta' | 'media' | 'baja';
}

export interface BottleneckAnalysis {
  afkBottlenecks: AfkBottleneckItem[];
  recommendedSubFarms: SubFarmRecommendation[];
  totalSequentialHours: number;
  parallelGainPct: number;
}

/**
 * Analyzes raw material rows, recipe graph fan-out, and forecast timeline to surface:
 * 1) Top AFK bottlenecks ranked by share of total expected time.
 * 2) Prioritized missing sub-farms (FarmCards) that unlock the most downstream materials.
 */
export function analyzeBottlenecksAndSubFarms(
  rawRows: PlannedMaterialRow[],
  usedRecipes: UsedRecipeCard[],
  forecast: ForecastResult
): BottleneckAnalysis {
  // 1) AFK bottlenecks from rows with expected rates
  const timedRows = rawRows
    .filter((r) => r.missing > 0 && r.hoursExpected !== null && r.hoursExpected > 0)
    .sort((a, b) => (b.hoursExpected ?? 0) - (a.hoursExpected ?? 0));

  const totalSequentialHours = timedRows.reduce((sum, r) => sum + (r.hoursExpected ?? 0), 0);
  const criticalId = forecast.criticalItem?.itemId ?? timedRows[0]?.itemId ?? null;

  const afkBottlenecks: AfkBottleneckItem[] = timedRows.slice(0, 6).map((row) => {
    const hrs = row.hoursExpected ?? 0;
    const sharePct =
      totalSequentialHours > 0 ? Math.min(100, Math.round((hrs / totalSequentialHours) * 100)) : 0;
    return {
      itemId: row.itemId,
      name: row.name,
      farmName: row.farmCard?.maquina ?? 'Tasa manual',
      hoursExpected: hrs,
      sharePct,
      missing: row.missing,
      shulkers: row.shulkers + row.remainderStacks / 27,
      isCritical: row.itemId === criticalId,
    };
  });

  const parallelGainPct =
    totalSequentialHours > 0 && forecast.executionMode === 'parallel'
      ? Math.max(0, Math.round(((totalSequentialHours - forecast.totalHoursExpected) / totalSequentialHours) * 100))
      : 0;

  // 2) Recipe fan-out map: how many distinct recipes consume each raw material
  const fanOutMap = new Map<string, Set<string>>();
  for (const recipe of usedRecipes) {
    for (const ing of recipe.ingredients) {
      const id = ing.id.toLowerCase();
      let set = fanOutMap.get(id);
      if (!set) {
        set = new Set();
        fanOutMap.set(id, set);
      }
      set.add(recipe.id);
    }
  }

  const gapRows = rawRows.filter((r) => r.missing > 0 && r.status === 'gap');
  const maxMissing = Math.max(1, ...gapRows.map((r) => r.missing));

  const scored: Array<Omit<SubFarmRecommendation, 'rank'>> = gapRows.map((row) => {
    const recipeSet = fanOutMap.get(row.itemId.toLowerCase());
    const originList = row.origins ?? [];
    const originNames = originList
      .slice(0, 3)
      .map((o) => o.name);
    const fanOut = Math.max(recipeSet?.size ?? 0, originList.length);
    const shulkers = row.shulkers + row.remainderStacks / 27;

    // Score balances downstream dependency fan-out (unlocks multiple blocks) + volume needed
    const volumeScore = (row.missing / maxMissing) * 55;
    const fanOutScore = Math.min(45, fanOut * 12);
    const score = Math.round(volumeScore + fanOutScore);

    const priority: 'alta' | 'media' | 'baja' =
      score >= 60 || fanOut >= 3 || shulkers >= 2 ? 'alta' : score >= 32 ? 'media' : 'baja';

    const reasonParts: string[] = [];
    if (fanOut > 1) reasonParts.push(`desbloquea ${fanOut} recetas/materiales`);
    else if (fanOut === 1) reasonParts.push('usado en 1 receta');
    if (shulkers >= 0.5) reasonParts.push(`${shulkers.toFixed(1)} shulkers`);
    else reasonParts.push(`${row.missing.toLocaleString('es-CL')} ${row.missing === 1 ? 'ítem' : 'ítems'}`);

    return {
      itemId: row.itemId,
      name: row.name,
      missing: row.missing,
      shulkers,
      recipeFanOut: fanOut,
      originNames,
      reason: reasonParts.join(' · '),
      score,
      priority,
    };
  });

  scored.sort((a, b) => b.score - a.score || b.missing - a.missing);

  const recommendedSubFarms: SubFarmRecommendation[] = scored
    .slice(0, 6)
    .map((item, idx) => ({ ...item, rank: idx + 1 }));

  return {
    afkBottlenecks,
    recommendedSubFarms,
    totalSequentialHours,
    parallelGainPct,
  };
}
