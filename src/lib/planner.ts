import {
  canStoreInShulker,
  expandMaterialsToRaw,
  getItemName,
  normalizeItemId,
} from '../data/recipes';
import type {
  FarmCard,
  FarmCardOutput,
  ForecastResult,
  MaterialEntry,
  PlannedMaterialRow,
  ProjectPlan,
  RecipeDefinition,
  RecipeTreeNode,
  RoiResult,
  StackSize,
  UsedRecipeCard,
} from '../types/datum';

/** Compute exact shulker boxes (27 stacks), leftover stacks, and individual items. */
export function computeEquivalence(count: number, stackSize: StackSize) {
  const safe = Math.max(0, Math.round(count));
  const perShulker = stackSize * 27;
  const shulkers = Math.floor(safe / perShulker);
  const afterShulkers = safe % perShulker;
  const remainderStacks = Math.floor(afterShulkers / stackSize);
  const remainderItems = afterShulkers % stackSize;
  const totalStacks = safe / stackSize;
  return { shulkers, remainderStacks, remainderItems, totalStacks, perShulker };
}

export function formatEquivalenceShort(count: number, stackSize: StackSize): string {
  if (count <= 0) return '0';
  const { shulkers, remainderStacks, remainderItems } = computeEquivalence(count, stackSize);
  const parts: string[] = [];
  if (shulkers > 0) parts.push(`${shulkers} ${shulkers === 1 ? 'caja' : 'cajas'}`);
  if (remainderStacks > 0) parts.push(`${remainderStacks} ${remainderStacks === 1 ? 'pila' : 'pilas'}`);
  if (remainderItems > 0) parts.push(`${remainderItems}`);
  return parts.join(' + ') || '0';
}

export function formatStacksOnly(count: number, stackSize: StackSize): string {
  if (count <= 0) return '0 pilas';
  const totalFull = Math.floor(count / stackSize);
  const rem = count % stackSize;
  if (totalFull === 0) return `${rem} ${rem === 1 ? 'ítem' : 'ítems'}`;
  const label = `${formatNumber(totalFull)} ${totalFull === 1 ? 'pila' : 'pilas'}`;
  return rem > 0 ? `${label} + ${rem}` : label;
}

export function formatDuration(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours)) return '—';
  if (hours === 0) return '0 min';
  const totalMinutes = Math.round(hours * 60);
  if (totalMinutes < 1) return '< 1 min';
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h < 48) {
    return m === 0 ? `${h} h` : `${h} h ${m} m`;
  }
  const days = Math.floor(h / 24);
  const remH = h % 24;
  return remH === 0 ? `${days} d` : `${days} d ${remH} h`;
}

export function formatNumber(val: number): string {
  return new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 }).format(val);
}

export function formatShortDate(date: Date): string {
  return new Intl.DateTimeFormat('es-CL', {
    day: 'numeric',
    month: 'short',
  }).format(date);
}

export function formatFullDate(date: Date): string {
  return new Intl.DateTimeFormat('es-CL', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

/** Finds all FarmCards that produce a given normalized itemId. */
export function getFarmCardsForItem(
  itemId: string,
  farmCards: FarmCard[]
): Array<{ farmCard: FarmCard; output: FarmCardOutput }> {
  const id = normalizeItemId(itemId);
  const matches: Array<{ farmCard: FarmCard; output: FarmCardOutput }> = [];
  for (const fc of farmCards) {
    const out = fc.resultados.find((r) => normalizeItemId(r.item) === id);
    if (out && out.por_hora.promedio > 0) {
      matches.push({ farmCard: fc, output: out });
    }
  }
  return matches.sort((a, b) => b.output.por_hora.promedio - a.output.por_hora.promedio);
}

function buildRowsFromList(
  list: MaterialEntry[],
  project: ProjectPlan,
  farmCards: FarmCard[],
  opts: {
    isRaw: boolean;
    rawExact?: Record<string, number>;
    rawOrigins?: Record<string, import('../types/datum').RawOrigin[]>;
    trees?: Record<string, RecipeTreeNode>;
  }
): PlannedMaterialRow[] {
  return list.map((mat) => {
    const id = normalizeItemId(mat.itemId);
    const stock = Math.max(0, Math.round(project.stock[id] ?? 0));
    const missing = Math.max(0, mat.count - stock);
    const eq = computeEquivalence(missing, mat.stackSize);
    const storable = canStoreInShulker(id);

    const candidates = getFarmCardsForItem(id, farmCards);
    const assignedId = project.assignedFarmCards[id];
    const selected =
      (assignedId ? candidates.find((c) => c.farmCard.id === assignedId) : undefined) ??
      candidates[0];
    const manualOverride = project.manualOverrides[id];

    let status: PlannedMaterialRow['status'] = 'gap';
    let hoursOptimistic: number | null = null;
    let hoursExpected: number | null = null;
    let hoursPessimistic: number | null = null;

    if (missing === 0) {
      status = 'complete';
      hoursOptimistic = 0;
      hoursExpected = 0;
      hoursPessimistic = 0;
    } else if (manualOverride) {
      status = 'manual';
      if (manualOverride.ratePerHour > 0) {
        const h = missing / manualOverride.ratePerHour;
        hoursOptimistic = h;
        hoursExpected = h;
        hoursPessimistic = h;
      }
    } else if (selected) {
      status = 'covered';
      const maxRate = Math.max(selected.output.por_hora.maximo, selected.output.por_hora.promedio, 1);
      const avgRate = Math.max(selected.output.por_hora.promedio, 1);
      const minRate = Math.max(
        selected.output.por_hora.minimo > 0 ? selected.output.por_hora.minimo : avgRate,
        1
      );
      hoursOptimistic = missing / maxRate;
      hoursExpected = missing / avgRate;
      hoursPessimistic = missing / minRate;
    }

    return {
      itemId: id,
      name: mat.name || getItemName(id),
      totalRequired: mat.count,
      exactRequired: opts.rawExact?.[id],
      stock,
      missing,
      stackSize: mat.stackSize,
      storableInShulker: storable,
      shulkers: storable ? eq.shulkers : 0,
      remainderStacks: eq.remainderStacks,
      remainderItems: eq.remainderItems,
      status,
      farmCard: selected?.farmCard,
      farmOutput: selected?.output,
      manualOverride,
      hoursOptimistic,
      hoursExpected,
      hoursPessimistic,
      recipeTree: opts.trees?.[id],
      origins: opts.rawOrigins?.[id],
      isRaw: opts.isRaw,
    };
  });
}

export function computeFullPlanAnalysis(
  project: ProjectPlan,
  farmCards: FarmCard[],
  recipeMap: Map<string, RecipeDefinition>
): {
  materialRows: PlannedMaterialRow[];
  rawRows: PlannedMaterialRow[];
  usedRecipes: UsedRecipeCard[];
  materialBoxes: number;
  rawBoxes: number;
} {
  const expanded = expandMaterialsToRaw(project.materials, recipeMap, farmCards, true);
  const materialRows = buildRowsFromList(project.materials, project, farmCards, {
    isRaw: false,
    trees: expanded.trees,
  });
  const rawRows = buildRowsFromList(expanded.rawMaterials, project, farmCards, {
    isRaw: true,
    rawExact: expanded.rawExact,
    rawOrigins: expanded.rawOrigins,
    trees: expanded.trees,
  });

  const calcBoxes = (rows: PlannedMaterialRow[]) => {
    const slots = rows.reduce((acc, r) => {
      if (!r.storableInShulker || r.missing <= 0) return acc;
      return acc + Math.ceil(r.missing / r.stackSize);
    }, 0);
    return Math.ceil(slots / 27);
  };

  return {
    materialRows,
    rawRows,
    usedRecipes: expanded.usedRecipes,
    materialBoxes: calcBoxes(materialRows),
    rawBoxes: calcBoxes(rawRows),
  };
}

function addDays(baseDateStr: string, days: number): Date {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 12) - 1, d || 24);
  dt.setDate(dt.getDate() + Math.ceil(days));
  return dt;
}

export function computeForecast(
  project: ProjectPlan,
  rows: PlannedMaterialRow[]
): ForecastResult {
  const hoursPerDay = Math.max(0.25, project.forecast.hoursPerDay || 2);
  const mode = project.forecast.executionMode;

  const timedRows = rows
    .filter((r) => r.missing > 0 && r.hoursExpected !== null)
    .sort((a, b) => (b.hoursExpected ?? 0) - (a.hoursExpected ?? 0));

  const uncoveredCount = rows.filter((r) => r.status === 'gap').length;
  const manualWithoutRateCount = rows.filter(
    (r) => r.status === 'manual' && r.hoursExpected === null
  ).length;

  let totalHoursOptimistic = 0;
  let totalHoursExpected = 0;
  let totalHoursPessimistic = 0;

  if (mode === 'parallel') {
    for (const r of timedRows) {
      totalHoursOptimistic = Math.max(totalHoursOptimistic, r.hoursOptimistic ?? 0);
      totalHoursExpected = Math.max(totalHoursExpected, r.hoursExpected ?? 0);
      totalHoursPessimistic = Math.max(totalHoursPessimistic, r.hoursPessimistic ?? 0);
    }
  } else {
    for (const r of timedRows) {
      totalHoursOptimistic += r.hoursOptimistic ?? 0;
      totalHoursExpected += r.hoursExpected ?? 0;
      totalHoursPessimistic += r.hoursPessimistic ?? 0;
    }
  }

  const daysOptimistic = totalHoursOptimistic / hoursPerDay;
  const daysExpected = totalHoursExpected / hoursPerDay;
  const daysPessimistic = totalHoursPessimistic / hoursPerDay;

  return {
    startDate: project.forecast.startDate,
    hoursPerDay,
    executionMode: mode,
    totalHoursOptimistic,
    totalHoursExpected,
    totalHoursPessimistic,
    daysOptimistic,
    daysExpected,
    daysPessimistic,
    earliestDate: addDays(project.forecast.startDate, daysOptimistic),
    expectedDate: addDays(project.forecast.startDate, daysExpected),
    latestDate: addDays(project.forecast.startDate, daysPessimistic),
    criticalItem: timedRows[0] ?? null,
    timelineRows: timedRows,
    uncoveredCount,
    manualWithoutRateCount,
  };
}

/**
 * Computes Phase 3 Return on Investment (payback time) for a machine project.
 */
export function computeRoi(
  project: ProjectPlan,
  rawRows: PlannedMaterialRow[],
  farmCards: FarmCard[]
): RoiResult {
  const outputItemId = normalizeItemId(project.roi.outputItemId || 'iron_ingot');
  const outputItemName = getItemName(outputItemId);
  const outputPerHour = Math.max(1, project.roi.outputPerHour || 1);

  const buildCostHoursExpected = rawRows.reduce((acc, r) => acc + (r.hoursExpected ?? 0), 0);
  const buildCostHoursOptimistic = rawRows.reduce((acc, r) => acc + (r.hoursOptimistic ?? 0), 0);
  const buildCostHoursPessimistic = rawRows.reduce((acc, r) => acc + (r.hoursPessimistic ?? 0), 0);
  const missingInputsWarning = rawRows.filter((r) => r.status === 'gap').length;

  const sameItemRow = rawRows.find((r) => r.itemId === outputItemId);
  const sameItemRequired = sameItemRow?.totalRequired ?? 0;
  const sameItemPaybackHours =
    sameItemRequired > 0 ? sameItemRequired / outputPerHour : null;

  // Compare against existing server output rate for the same item if available
  const existingMatches = getFarmCardsForItem(outputItemId, farmCards);
  const baselineRate = existingMatches[0]?.output.por_hora.promedio;

  let effectivePaybackHours: number | null = null;
  let note = '';

  if (buildCostHoursExpected > 0) {
    if (project.roi.referenceCostUnit === 'same_item' && sameItemRequired > 0) {
      effectivePaybackHours = sameItemPaybackHours;
      note = `Calculado directamente sobre los ${formatNumber(sameItemRequired)} ${outputItemName.toLowerCase()} que consume esta construcción.`;
    } else if (baselineRate && baselineRate > 0) {
      const weight = Math.max(0.1, project.roi.valueWeightVsAverageFarm || 1);
      const speedFactor = (outputPerHour / baselineRate) * weight;
      effectivePaybackHours = buildCostHoursExpected / speedFactor;
      note = `Comparado contra tu referencia actual (${formatNumber(baselineRate)}/h en ${existingMatches[0].farmCard.maquina}).`;
    } else {
      effectivePaybackHours = buildCostHoursExpected;
      note = 'Sin una granja previa del mismo ítem: el tiempo mostrado equivale al costo total en horas de recolección.';
    }
  } else if (sameItemRequired > 0) {
    effectivePaybackHours = sameItemPaybackHours;
    note = `La máquina recupera su propio ${outputItemName.toLowerCase()} en ${formatDuration(sameItemPaybackHours)}.`;
  } else {
    note = 'Asigna FarmCards a los materiales faltantes para calcular las horas invertidas.';
  }

  // Build 12 payback curve points
  const horizonHours = Math.max(
    1,
    Math.ceil((effectivePaybackHours ?? buildCostHoursExpected ?? 10) * 1.8)
  );
  const curvePoints: RoiResult['curvePoints'] = [];
  const costRef =
    project.roi.referenceCostUnit === 'same_item' && sameItemRequired > 0
      ? sameItemRequired
      : buildCostHoursExpected;

  const rateForCurve =
    project.roi.referenceCostUnit === 'same_item' && sameItemRequired > 0
      ? outputPerHour
      : costRef > 0 && effectivePaybackHours && effectivePaybackHours > 0
        ? costRef / effectivePaybackHours
        : 0;

  for (let i = 0; i <= 10; i++) {
    const h = (horizonHours * i) / 10;
    curvePoints.push({
      hour: Math.round(h * 10) / 10,
      costLine: costRef,
      produced: h * rateForCurve,
      netValueHours: h * rateForCurve - costRef,
    });
  }

  return {
    outputItemId,
    outputItemName,
    outputPerHour,
    buildCostHoursExpected,
    buildCostHoursOptimistic,
    buildCostHoursPessimistic,
    sameItemRequired,
    sameItemPaybackHours,
    effectivePaybackHours,
    hasData: buildCostHoursExpected > 0 || sameItemRequired > 0,
    missingInputsWarning,
    note,
    curvePoints,
  };
}

export function exportPlanToMarkdown(
  project: ProjectPlan,
  rows: PlannedMaterialRow[],
  forecast: ForecastResult
): string {
  const lines: string[] = [
    `# ${project.name} — ${project.serverName}`,
    '',
    `Vista: ${project.viewMode === 'raw' ? 'Materias primas base' : 'Bloques finales'} · Generado con **Datum**`,
    '',
    '## Pronóstico',
    `- **Ventana estimada**: entre ${formatFullDate(forecast.earliestDate)} y ${formatFullDate(forecast.latestDate)}`,
    `- **Tiempo esperado**: ${formatDuration(forecast.totalHoursExpected)} (${forecast.executionMode === 'parallel' ? 'granjas en paralelo' : 'secuencial'}, ${forecast.hoursPerDay} h/día)`,
    `- **Huecos sin granja**: ${forecast.uncoveredCount}`,
    '',
    '## Materiales',
    '| Material | Faltan | Shulkers | Granja / Estado | Tiempo est. |',
    '| --- | ---: | ---: | --- | ---: |',
  ];

  for (const r of rows) {
    const source =
      r.status === 'complete'
        ? 'Completo'
        : r.status === 'covered'
          ? r.farmCard?.maquina ?? 'Granja'
          : r.status === 'manual'
            ? 'Manual'
            : 'Hueco';
    lines.push(
      `| ${r.name} | ${formatNumber(r.missing)} | ${formatEquivalenceShort(r.missing, r.stackSize)} | ${source} | ${formatDuration(r.hoursExpected)} |`
    );
  }

  return lines.join('\n');
}

export function exportPlanToCsv(rows: PlannedMaterialRow[]): string {
  const header = 'item_id,nombre,total,stock,faltan,shulkers,stacks_extra,items_extra,estado,maquina,horas_opt,horas_esp,horas_pes';
  const body = rows.map((r) =>
    [
      r.itemId,
      `"${r.name.replace(/"/g, '""')}"`,
      r.totalRequired,
      r.stock,
      r.missing,
      r.shulkers,
      r.remainderStacks,
      r.remainderItems,
      r.status,
      r.farmCard ? `"${r.farmCard.maquina}"` : '',
      r.hoursOptimistic !== null ? r.hoursOptimistic.toFixed(2) : '',
      r.hoursExpected !== null ? r.hoursExpected.toFixed(2) : '',
      r.hoursPessimistic !== null ? r.hoursPessimistic.toFixed(2) : '',
    ].join(',')
  );
  return [header, ...body].join('\n');
}
