import { getItemName, getItemStackSize } from './recipes';
import type { FarmCard, MaterialEntry, ProjectPlan, WorkspaceState } from '../types/datum';

function mat(itemId: string, count: number): MaterialEntry {
  return {
    itemId,
    name: getItemName(itemId),
    count,
    stackSize: getItemStackSize(itemId),
  };
}

export const SAMPLE_FARMCARDS: FarmCard[] = [
  {
    id: 'fc-granja-de-hierro-1',
    maquina: 'granja-de-hierro-1',
    version_minecraft: '26.3',
    medicion: {
      duracion_horas: 3,
      tps: 20,
      mspt_promedio: 12.4,
      distancia_afk: 24,
      chunk_loading: 'jugador cerca',
      semilla: '123456',
    },
    resultados: [
      {
        item: 'iron_ingot',
        por_hora: { promedio: 1980, minimo: 1710, maximo: 2200 },
      },
    ],
    notas: 'Ficha de referencia del servidor Quasi SMP con interruptor de apagado.',
    isSample: true,
    updatedAt: '2026-12-22T12:00:00.000Z',
  },
  {
    id: 'fc-cantera-piedra-sur',
    maquina: 'cantera-piedra-sur',
    version_minecraft: '26.3',
    medicion: {
      duracion_horas: 2,
      tps: 20,
      mspt_promedio: 9.8,
      distancia_afk: 16,
      chunk_loading: 'jugador cerca',
      semilla: '123456',
    },
    resultados: [
      {
        item: 'cobblestone',
        por_hora: { promedio: 36000, minimo: 32500, maximo: 38400 },
      },
      {
        item: 'stone',
        por_hora: { promedio: 14400, minimo: 13200, maximo: 15200 },
      },
    ],
    notas: 'Generador compacto de 6 módulos con fundición integrada.',
    isSample: true,
    updatedAt: '2026-12-22T12:00:00.000Z',
  },
  {
    id: 'fc-granja-madera-roble',
    maquina: 'granja-madera-roble',
    version_minecraft: '26.3',
    medicion: {
      duracion_horas: 1.5,
      tps: 20,
      mspt_promedio: 11.2,
      distancia_afk: 12,
      chunk_loading: 'jugador cerca',
      semilla: '123456',
    },
    resultados: [
      {
        item: 'oak_log',
        por_hora: { promedio: 9200, minimo: 8100, maximo: 10400 },
      },
    ],
    notas: 'Granja semiautomática con cámara de TNT.',
    isSample: true,
    updatedAt: '2026-12-22T12:00:00.000Z',
  },
  {
    id: 'fc-granja-brujas-pantano',
    maquina: 'granja-brujas-pantano',
    version_minecraft: '26.3',
    medicion: {
      duracion_horas: 4,
      tps: 20,
      mspt_promedio: 14.1,
      distancia_afk: 118,
      chunk_loading: 'jugador cerca',
      semilla: '123456',
    },
    resultados: [
      {
        item: 'redstone',
        por_hora: { promedio: 2450, minimo: 1850, maximo: 3100 },
      },
      {
        item: 'glowstone_dust',
        por_hora: { promedio: 1100, minimo: 820, maximo: 1420 },
      },
      {
        item: 'gunpowder',
        por_hora: { promedio: 980, minimo: 740, maximo: 1250 },
      },
    ],
    notas: 'Variación alta por naturaleza aleatoria de drops.',
    isSample: true,
    updatedAt: '2026-12-22T12:00:00.000Z',
  },
  {
    id: 'fc-granja-oro-techo',
    maquina: 'granja-oro-techo',
    version_minecraft: '26.3',
    medicion: {
      duracion_horas: 3,
      tps: 19.8,
      mspt_promedio: 16.5,
      distancia_afk: 120,
      chunk_loading: 'jugador cerca',
      semilla: '123456',
    },
    resultados: [
      {
        item: 'gold_ingot',
        por_hora: { promedio: 1650, minimo: 1400, maximo: 1920 },
      },
    ],
    notas: 'Techo del Nether. Límite de mobs respetado con interruptor.',
    isSample: true,
    updatedAt: '2026-12-22T12:00:00.000Z',
  },
  {
    id: 'fc-fundicion-arena-vidrio',
    maquina: 'fundicion-industrial-norte',
    version_minecraft: '26.3',
    medicion: {
      duracion_horas: 1,
      tps: 20,
      mspt_promedio: 10.6,
      distancia_afk: 32,
      chunk_loading: 'chunk loader',
      semilla: '123456',
    },
    resultados: [
      {
        item: 'glass',
        por_hora: { promedio: 7200, minimo: 6800, maximo: 7600 },
      },
    ],
    notas: 'Superefundidor de 64 hornos con combustible de bambú.',
    isSample: true,
    updatedAt: '2026-12-22T12:00:00.000Z',
  },
];

export const SAMPLE_PROJECTS: ProjectPlan[] = [
  {
    id: 'proj-almacen-principal',
    name: 'Sala de Almacenamiento v2',
    description: 'Clasificador masivo de 64 módulos con filtros de tolvas, cofres dobles, indicadores de cobre y acceso por shulkers.',
    serverName: 'Quasi SMP',
    materials: [
      mat('stone_bricks', 6912),
      mat('chest', 512),
      mat('hopper', 320),
      mat('comparator', 128),
      mat('repeater', 128),
      mat('observer', 96),
      mat('redstone', 640),
      mat('redstone_torch', 192),
      mat('glass', 1152),
      mat('copper_bulb', 64),
      mat('iron_block', 96),
      mat('quartz_block', 256),
      mat('smooth_stone_slab', 896),
      mat('barrel', 128),
      mat('sticky_piston', 32),
      mat('slime_block', 16),
      mat('oak_sign', 128),
      mat('item_frame', 64),
      mat('packed_ice', 128),
    ],
    stock: {
      chest: 120,
      stone_bricks: 1728,
      glass: 400,
      redstone: 256,
      cobblestone: 6400,
    },
    assignedFarmCards: {},
    manualOverrides: {
      packed_ice: {
        mode: 'manual',
        ratePerHour: 1200,
        note: 'Recolección manual con toque de seda en océano congelado.',
      },
    },
    viewMode: 'raw',
    forecast: {
      startDate: '2026-12-26',
      hoursPerDay: 2,
      executionMode: 'parallel',
    },
    roi: {
      enabled: true,
      outputItemId: 'iron_ingot',
      outputPerHour: 1980,
      referenceCostUnit: 'hours_equiv',
      valueWeightVsAverageFarm: 1,
    },
    meta: {
      fileName: 'sala_almacen_v2.litematic',
      format: 'sample',
      mcVersion: '26.3',
      dimensions: { x: 48, y: 22, z: 32 },
      regionCount: 1,
      totalBlocks: 11856,
      uniqueBlocks: 19,
      author: 'Quasi SMP',
      importedAt: '2026-12-22T12:00:00.000Z',
    },
    isSample: true,
    updatedAt: '2026-12-22T12:00:00.000Z',
  },
  {
    id: 'proj-granja-hierro-quad',
    name: 'Granja de Hierro Cuádruple',
    description: 'Ampliación modular con 4 núcleos de aldeanos, interruptor de apagado y transporte en hielo compacto.',
    serverName: 'Quasi SMP',
    materials: [
      mat('stone', 4200),
      mat('glass', 1850),
      mat('hopper', 48),
      mat('chest', 24),
      mat('iron_trapdoor', 16),
      mat('white_bed', 12),
      mat('oak_fence_gate', 32),
      mat('oak_sign', 64),
      mat('composter', 12),
      mat('observer', 8),
      mat('sticky_piston', 8),
      mat('redstone', 96),
      mat('powered_rail', 24),
      mat('rail', 128),
      mat('smooth_stone_slab', 640),
      mat('bucket', 16),
    ],
    stock: {
      glass: 600,
      stone: 1200,
    },
    assignedFarmCards: {},
    manualOverrides: {},
    viewMode: 'raw',
    forecast: {
      startDate: '2026-12-26',
      hoursPerDay: 2,
      executionMode: 'parallel',
    },
    roi: {
      enabled: true,
      outputItemId: 'iron_ingot',
      outputPerHour: 2000,
      referenceCostUnit: 'same_item',
      valueWeightVsAverageFarm: 1,
    },
    meta: {
      fileName: 'granja_hierro_quad.litematic',
      format: 'sample',
      mcVersion: '26.3',
      dimensions: { x: 29, y: 18, z: 29 },
      regionCount: 1,
      totalBlocks: 7138,
      uniqueBlocks: 16,
      author: 'Quasi SMP',
      importedAt: '2026-12-22T12:00:00.000Z',
    },
    isSample: true,
    updatedAt: '2026-12-22T12:00:00.000Z',
  },
];

export function createInitialWorkspaceState(): WorkspaceState {
  return {
    version: 1,
    serverName: 'Quasi SMP',
    activeProjectId: SAMPLE_PROJECTS[0].id,
    projects: SAMPLE_PROJECTS,
    farmCards: SAMPLE_FARMCARDS,
    customRecipes: [],
  };
}
