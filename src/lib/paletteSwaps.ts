import { getItemName, getItemStackSize, normalizeItemId } from '../data/recipes';
import { computeForecast, computeFullPlanAnalysis } from './planner';
import type { FarmCard, MaterialEntry, ProjectPlan, RecipeDefinition } from '../types/datum';

export interface PaletteFamily {
  id: string;
  label: string;
  description: string;
  members: string[];
  notes?: Partial<Record<string, string>>;
  pairWarnings?: Array<{ from?: string; to?: string; message: string }>;
}

export const PALETTE_FAMILIES: PaletteFamily[] = [
  {
    id: 'structural_dark',
    label: 'Piedra y bloques estructurales',
    description: 'Bloques sólidos no inflamables para muros, plataformas y carcasas.',
    members: [
      'cobblestone',
      'stone',
      'smooth_stone',
      'stone_bricks',
      'cobbled_deepslate',
      'deepslate',
      'polished_deepslate',
      'deepslate_bricks',
      'deepslate_tiles',
      'polished_basalt',
      'gray_concrete',
      'light_gray_concrete',
      'black_concrete',
    ],
    notes: {
      cobblestone: 'Fácil de automatizar con generador de piedra.',
      stone: 'Requiere fundir adoquín o usar Toque de seda.',
      stone_bricks: 'Se craftea 4:4 desde piedra en mesa o cortapiedras.',
      smooth_stone: 'Doble horneado; encarece combustible y tiempo.',
      deepslate_bricks: 'Alto costo de minado manual sin granja dedicada.',
    },
  },
  {
    id: 'light_blocks',
    label: 'Bloques claros y acabado',
    description: 'Superficies blancas o neutras para salas técnicas y fachadas.',
    members: [
      'quartz_block',
      'smooth_quartz',
      'white_concrete',
      'smooth_stone',
      'white_wool',
    ],
    pairWarnings: [
      {
        to: 'white_wool',
        message: 'La lana es inflamable y más blanda frente a explosiones.',
      },
      {
        from: 'quartz_block',
        to: 'smooth_stone',
        message: 'Ahorra cuarzo del Nether usando piedra cocinada.',
      },
    ],
  },
  {
    id: 'planks',
    label: 'Tablones de madera',
    description: 'Alternativas equivalentes en resistencia y crafteo.',
    members: [
      'oak_planks',
      'spruce_planks',
      'birch_planks',
      'jungle_planks',
      'acacia_planks',
      'dark_oak_planks',
      'bamboo_planks',
    ],
    notes: {
      oak_planks: 'Granja clásica de árboles de roble.',
      spruce_planks: 'Alto rendimiento con abetos 2×2.',
      bamboo_planks: 'Totalmente automatizable sin jugador.',
    },
  },
  {
    id: 'wood_slabs',
    label: 'Losas de madera',
    description: 'Losas para evitar spawns o rematar techos.',
    members: ['oak_slab', 'spruce_slab', 'stone_brick_slab', 'smooth_stone_slab'],
    pairWarnings: [
      {
        to: 'stone_brick_slab',
        message: 'Cambia madera inflamable por piedra ignífuga.',
      },
      {
        to: 'smooth_stone_slab',
        message: 'Cambia madera inflamable por piedra ignífuga.',
      },
    ],
  },
  {
    id: 'trapdoors',
    label: 'Trampillas',
    description: 'Trampillas para granjas de mobs y canalizaciones.',
    members: ['oak_trapdoor', 'spruce_trapdoor'],
    notes: {
      oak_trapdoor: 'Equivalente funcional a cualquier trampilla de madera.',
      spruce_trapdoor: 'Suele rendir mejor si tienes granja de abeto 2×2.',
    },
  },
  {
    id: 'glass',
    label: 'Cristales',
    description: 'Cerramientos transparentes y control de luz.',
    members: ['glass', 'white_stained_glass', 'gray_stained_glass', 'tinted_glass'],
    pairWarnings: [
      {
        from: 'tinted_glass',
        message: 'El cristal opaco bloquea la luz: verifica que no afecte spawns en oscuridad.',
      },
      {
        to: 'tinted_glass',
        message: 'Requiere amatista, pero bloquea luz sin ocultar el interior.',
      },
    ],
  },
  {
    id: 'storage',
    label: 'Almacenamiento simple',
    description: 'Contenedores de 27 ranuras para almacenamiento y filtros.',
    members: ['chest', 'barrel'],
    notes: {
      barrel: 'Más barato (6 tablones + 2 losas), se abre con bloque sólido encima y menos lag de render.',
      chest: 'Permite cofres dobles de 54 ranuras.',
    },
    pairWarnings: [
      {
        from: 'chest',
        to: 'barrel',
        message: 'Si algún módulo depende de cofres dobles, no reemplaces esos cofres por barriles.',
      },
    ],
  },
  {
    id: 'warm_accent',
    label: 'Acentos cálidos y cobre',
    description: 'Bloques decorativos cálidos para contraste visual.',
    members: ['copper_block', 'waxed_copper_block', 'terracotta', 'orange_concrete'],
    pairWarnings: [
      {
        from: 'waxed_copper_block',
        to: 'copper_block',
        message: 'Sin cera se oxidará con el tiempo.',
      },
      {
        from: 'copper_block',
        to: 'terracotta',
        message: 'La terracota es mucho más barata si no tienes granja de cobre.',
      },
    ],
  },
  {
    id: 'lighting',
    label: 'Iluminación',
    description: 'Fuentes de luz fija con distintas resistencias y costo.',
    members: ['torch', 'lantern', 'glowstone', 'sea_lantern'],
    pairWarnings: [
      {
        from: 'lantern',
        to: 'torch',
        message: 'Ahorra pepitas de hierro a cambio de estética.',
      },
      {
        from: 'sea_lantern',
        to: 'glowstone',
        message: 'Ambos dan luz 15; la piedra luminosa se obtiene más fácil en early-game.',
      },
    ],
  },
];

export interface SwapCandidate {
  targetId: string;
  targetName: string;
  hoursDelta: number;
  baseHours: number;
  newHours: number;
  uncoveredDelta: number;
  rawCountDelta: number;
  newTargetMissing: number;
  targetCovered: boolean;
  note?: string;
  warnings: string[];
  score: number; // lower is better (negative means clear improvement)
}

export interface PaletteSuggestion {
  sourceId: string;
  sourceName: string;
  count: number;
  familyId: string;
  familyLabel: string;
  familyDescription: string;
  sourceNote?: string;
  candidates: SwapCandidate[];
  bestCandidate: SwapCandidate | null;
}

export function applyMaterialSwap(
  materials: MaterialEntry[],
  fromId: string,
  toId: string
): MaterialEntry[] {
  const fromNorm = normalizeItemId(fromId);
  const toNorm = normalizeItemId(toId);
  if (!fromNorm || !toNorm || fromNorm === toNorm) return materials;

  const source = materials.find((m) => normalizeItemId(m.itemId) === fromNorm);
  if (!source) return materials;

  const next: MaterialEntry[] = [];
  let merged = false;

  for (const entry of materials) {
    const id = normalizeItemId(entry.itemId);
    if (id === fromNorm) {
      continue;
    }
    if (id === toNorm) {
      merged = true;
      next.push({
        ...entry,
        itemId: toNorm,
        name: getItemName(toNorm),
        count: entry.count + source.count,
      });
    } else {
      next.push(entry);
    }
  }

  if (!merged) {
    next.push({
      itemId: toNorm,
      name: getItemName(toNorm),
      count: source.count,
      stackSize: getItemStackSize(toNorm),
    });
  }

  return next.sort((a, b) => b.count - a.count);
}

export function evaluateSwap(
  project: ProjectPlan,
  farmCards: FarmCard[],
  recipeMap: Map<string, RecipeDefinition>,
  fromId: string,
  toId: string,
  baseHours: number,
  baseUncovered: number,
  baseRawCount: number,
  family?: PaletteFamily
): SwapCandidate {
  const targetNorm = normalizeItemId(toId);
  const simulatedProject: ProjectPlan = {
    ...project,
    materials: applyMaterialSwap(project.materials, fromId, targetNorm),
  };

  const simAnalysis = computeFullPlanAnalysis(simulatedProject, farmCards, recipeMap);
  const simForecast = computeForecast(simulatedProject, simAnalysis.rawRows);

  const hoursDelta = simForecast.totalHoursExpected - baseHours;
  const uncoveredDelta = simForecast.uncoveredCount - baseUncovered;
  const rawCountDelta = simAnalysis.rawRows.length - baseRawCount;

  const targetRow = simAnalysis.rawRows.find((r) => normalizeItemId(r.itemId) === targetNorm);
  const targetCovered = targetRow ? targetRow.status !== 'gap' : true;
  const newTargetMissing = targetRow ? targetRow.missing : 0;

  const warnings: string[] = [];
  if (family?.pairWarnings) {
    for (const pw of family.pairWarnings) {
      const matchFrom = !pw.from || normalizeItemId(pw.from) === normalizeItemId(fromId);
      const matchTo = !pw.to || normalizeItemId(pw.to) === targetNorm;
      if (matchFrom && matchTo) warnings.push(pw.message);
    }
  }
  if (!targetCovered && newTargetMissing > 0) {
    warnings.push(`«${getItemName(targetNorm)}» no tiene FarmCard asignada.`);
  }

  // Score prioritizes closing gaps and saving real FarmCard hours.
  const score = hoursDelta * 10 + uncoveredDelta * 5 + (targetCovered ? 0 : 2);

  return {
    targetId: targetNorm,
    targetName: getItemName(targetNorm),
    hoursDelta,
    baseHours,
    newHours: simForecast.totalHoursExpected,
    uncoveredDelta,
    rawCountDelta,
    newTargetMissing,
    targetCovered,
    note: family?.notes?.[targetNorm],
    warnings,
    score,
  };
}

export function computePaletteSuggestions(
  project: ProjectPlan,
  farmCards: FarmCard[],
  recipeMap: Map<string, RecipeDefinition>
): PaletteSuggestion[] {
  const baseAnalysis = computeFullPlanAnalysis(project, farmCards, recipeMap);
  const baseForecast = computeForecast(project, baseAnalysis.rawRows);
  const baseHours = baseForecast.totalHoursExpected;
  const baseUncovered = baseForecast.uncoveredCount;
  const baseRawCount = baseAnalysis.rawRows.length;

  const suggestions: PaletteSuggestion[] = [];

  for (const entry of project.materials) {
    const id = normalizeItemId(entry.itemId);
    if (entry.count <= 0) continue;

    const family = PALETTE_FAMILIES.find((fam) => fam.members.includes(id));
    if (!family) continue;

    const otherMembers = family.members.filter((m) => m !== id);
    const candidates = otherMembers
      .map((targetId) =>
        evaluateSwap(
          project,
          farmCards,
          recipeMap,
          id,
          targetId,
          baseHours,
          baseUncovered,
          baseRawCount,
          family
        )
      )
      .sort((a, b) => a.score - b.score);

    const best = candidates[0] ?? null;

    suggestions.push({
      sourceId: id,
      sourceName: entry.name || getItemName(id),
      count: entry.count,
      familyId: family.id,
      familyLabel: family.label,
      familyDescription: family.description,
      sourceNote: family.notes?.[id],
      candidates,
      bestCandidate: best,
    });
  }

  return suggestions.sort((a, b) => {
    const aScore = a.bestCandidate?.score ?? 0;
    const bScore = b.bestCandidate?.score ?? 0;
    if (Math.abs(aScore - bScore) > 0.01) return aScore - bScore;
    return b.count - a.count;
  });
}
