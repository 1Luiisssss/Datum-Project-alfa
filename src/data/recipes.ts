import type {
  FarmCard,
  MaterialEntry,
  RecipeDefinition,
  RecipeTreeNode,
  StackSize,
} from '../types/datum';

/** Normalize a Minecraft item/block id to lowercase snake_case without namespace prefix. */
export function normalizeItemId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^minecraft:/, '')
    .replace(/\[.*\]$/, '')
    .replace(/\s+/g, '_');
}

/** Curated Spanish names for common technical Minecraft items and blocks. */
const ITEM_NAMES_ES: Record<string, string> = {
  iron_ingot: 'Lingote de hierro',
  iron_block: 'Bloque de hierro',
  iron_nugget: 'Pepita de hierro',
  raw_iron: 'Hierro en bruto',
  gold_ingot: 'Lingote de oro',
  gold_block: 'Bloque de oro',
  gold_nugget: 'Pepita de oro',
  copper_ingot: 'Lingote de cobre',
  copper_block: 'Bloque de cobre',
  redstone: 'Polvo de redstone',
  redstone_block: 'Bloque de redstone',
  redstone_torch: 'Antorcha de redstone',
  redstone_lamp: 'Lámpara de redstone',
  repeater: 'Repetidor',
  comparator: 'Comparador',
  observer: 'Observador',
  piston: 'Pistón',
  sticky_piston: 'Pistón pegajoso',
  hopper: 'Tolva',
  dropper: 'Soltador',
  dispenser: 'Dispensador',
  chest: 'Cofre',
  trapped_chest: 'Cofre con trampa',
  barrel: 'Barril',
  shulker_box: 'Caja de shulker',
  crafter: 'Crafter',
  rail: 'Raíl',
  powered_rail: 'Raíl propulsor',
  detector_rail: 'Raíl detector',
  activator_rail: 'Raíl activador',
  minecart: 'Vagoneta',
  hopper_minecart: 'Vagoneta con tolva',
  chest_minecart: 'Vagoneta con cofre',
  lever: 'Palanca',
  stone_button: 'Botón de piedra',
  oak_button: 'Botón de roble',
  target: 'Diana',
  note_block: 'Bloque musical',
  slime_block: 'Bloque de slime',
  slime_ball: 'Bola de slime',
  honey_block: 'Bloque de miel',
  honey_bottle: 'Frasco de miel',
  quartz: 'Cuarzo del Nether',
  quartz_block: 'Bloque de cuarzo',
  smooth_quartz: 'Cuarzo liso',
  glowstone_dust: 'Polvo de piedra luminosa',
  glowstone: 'Piedra luminosa',
  cobblestone: 'Adoquín',
  stone: 'Piedra',
  smooth_stone: 'Piedra lisa',
  smooth_stone_slab: 'Losa de piedra lisa',
  stone_bricks: 'Ladrillos de piedra',
  stone_brick_slab: 'Losa de ladrillos de piedra',
  stone_brick_stairs: 'Escaleras de ladrillos de piedra',
  deepslate: 'Pizarra profunda',
  cobbled_deepslate: 'Pizarra profunda labrada',
  deepslate_bricks: 'Ladrillos de pizarra profunda',
  polished_deepslate: 'Pizarra profunda pulida',
  deepslate_tiles: 'Baldosas de pizarra profunda',
  basalt: 'Basalto',
  polished_basalt: 'Basalto pulido',
  obsidian: 'Obsidiana',
  crying_obsidian: 'Obsidiana llorosa',
  glass: 'Cristal',
  tinted_glass: 'Cristal opaco',
  white_stained_glass: 'Cristal tintado blanco',
  gray_stained_glass: 'Cristal tintado gris',
  sand: 'Arena',
  soul_sand: 'Arena de almas',
  soul_soil: 'Tierra de almas',
  gravel: 'Grava',
  dirt: 'Tierra',
  oak_log: 'Tronco de roble',
  oak_planks: 'Tablones de roble',
  spruce_log: 'Tronco de abeto',
  spruce_planks: 'Tablones de abeto',
  stick: 'Palo',
  oak_trapdoor: 'Trampilla de roble',
  iron_trapdoor: 'Trampilla de hierro',
  oak_fence_gate: 'Puerta de valla de roble',
  oak_sign: 'Cartel de roble',
  oak_slab: 'Losa de roble',
  oak_stairs: 'Escaleras de roble',
  spruce_slab: 'Losa de abeto',
  spruce_trapdoor: 'Trampilla de abeto',
  string: 'Hilo',
  tripwire_hook: 'Gancho de cable trampa',
  lava_bucket: 'Cubo de lava',
  water_bucket: 'Cubo de agua',
  bucket: 'Cubo',
  composter: 'Compostador',
  lectern: 'Atril',
  bookshelf: 'Librería',
  book: 'Libro',
  paper: 'Papel',
  sugar_cane: 'Caña de azúcar',
  leather: 'Cuero',
  coal: 'Carbón',
  charcoal: 'Carbón vegetal',
  gunpowder: 'Pólvora',
  bone: 'Hueso',
  bone_meal: 'Polvo de hueso',
  ender_pearl: 'Perla de Ender',
  blaze_rod: 'Vara de blaze',
  emerald: 'Esmeralda',
  diamond: 'Diamante',
  netherite_ingot: 'Lingote de netherite',
  amethyst_shard: 'Fragmento de amatista',
  scaffolding: 'Andamio',
  bamboo: 'Bambú',
  bamboo_planks: 'Tablones de bambú',
  item_frame: 'Marco',
  glow_item_frame: 'Marco brillante',
  sea_lantern: 'Linterna marina',
  lantern: 'Farol',
  soul_lantern: 'Farol de almas',
  torch: 'Antorcha',
  ice: 'Hielo',
  packed_ice: 'Hielo compacto',
  blue_ice: 'Hielo azul',
  white_concrete: 'Hormigón blanco',
  gray_concrete: 'Hormigón gris',
  light_gray_concrete: 'Hormigón gris claro',
  black_concrete: 'Hormigón negro',
  orange_concrete: 'Hormigón naranja',
  terracotta: 'Terracota',
  white_wool: 'Lana blanca',
  white_carpet: 'Alfombra blanca',
  bed: 'Cama',
  white_bed: 'Cama blanca',
  cauldron: 'Caldero',
  furnace: 'Horno',
  blast_furnace: 'Alto horno',
  crafting_table: 'Mesa de crafteo',
  stonecutter: 'Cortapiedras',
  bell: 'Campana',
  powered_copper: 'Cobre',
  waxed_copper_block: 'Bloque de cobre encerado',
  copper_bulb: 'Bombilla de cobre',
  daylight_detector: 'Detector de luz solar',
  hay_block: 'Bala de heno',
  wheat: 'Trigo',
  oak_shelf: 'Estantería de roble',
  spruce_shelf: 'Estantería de abeto',
  birch_shelf: 'Estantería de abedul',
  jungle_shelf: 'Estantería de jungla',
  acacia_shelf: 'Estantería de acacia',
  dark_oak_shelf: 'Estantería de roble oscuro',
  mangrove_shelf: 'Estantería de mangle',
  cherry_shelf: 'Estantería de cerezo',
  pale_oak_shelf: 'Estantería de roble pálido',
  bamboo_shelf: 'Estantería de bambú',
  crimson_shelf: 'Estantería carmesí',
  warped_shelf: 'Estantería distorsionada',
};

const STACK_SIZE_16 = new Set([
  'ender_pearl',
  'snowball',
  'egg',
  'bucket',
  'oak_sign',
  'spruce_sign',
  'birch_sign',
  'jungle_sign',
  'acacia_sign',
  'dark_oak_sign',
  'mangrove_sign',
  'cherry_sign',
  'bamboo_sign',
  'crimson_sign',
  'warped_sign',
  'honey_bottle',
  'armor_stand',
  'white_banner',
]);

const STACK_SIZE_1_SUBSTRINGS = [
  '_bed',
  'shulker_box',
  'minecart',
  'water_bucket',
  'lava_bucket',
  'milk_bucket',
  'powder_snow_bucket',
  '_boat',
  'totem_of_undying',
  'elytra',
  '_sword',
  '_pickaxe',
  '_axe',
  '_shovel',
  '_hoe',
  'bow',
  'crossbow',
  'shield',
  'shears',
  'flint_and_steel',
];

const WOOD_LABELS_ES: Record<string, string> = {
  oak: 'roble',
  spruce: 'abeto',
  birch: 'abedul',
  jungle: 'jungla',
  acacia: 'acacia',
  dark_oak: 'roble oscuro',
  mangrove: 'mangle',
  cherry: 'cerezo',
  pale_oak: 'roble pálido',
  bamboo: 'bambú',
  crimson: 'carmesí',
  warped: 'distorsionado',
};

const COLOR_LABELS_ES: Record<string, [string, string]> = {
  white: ['blanco', 'blanca'],
  orange: ['naranja', 'naranja'],
  magenta: ['magenta', 'magenta'],
  light_blue: ['azul claro', 'azul claro'],
  yellow: ['amarillo', 'amarilla'],
  lime: ['lima', 'lima'],
  pink: ['rosa', 'rosa'],
  gray: ['gris', 'gris'],
  light_gray: ['gris claro', 'gris claro'],
  cyan: ['cian', 'cian'],
  purple: ['morado', 'morada'],
  blue: ['azul', 'azul'],
  brown: ['marrón', 'marrón'],
  green: ['verde', 'verde'],
  red: ['rojo', 'roja'],
  black: ['negro', 'negra'],
};

const MATERIAL_BASE_ES: Record<string, string> = {
  cobblestone: 'adoquín',
  mossy_cobblestone: 'adoquín musgoso',
  stone: 'piedra',
  smooth_stone: 'piedra lisa',
  stone_brick: 'ladrillos de piedra',
  mossy_stone_brick: 'ladrillos de piedra musgosos',
  granite: 'granito',
  polished_granite: 'granito pulido',
  diorite: 'diorita',
  polished_diorite: 'diorita pulida',
  andesite: 'andesita',
  polished_andesite: 'andesita pulida',
  cobbled_deepslate: 'pizarra profunda labrada',
  polished_deepslate: 'pizarra profunda pulida',
  deepslate_brick: 'ladrillos de pizarra profunda',
  deepslate_tile: 'baldosas de pizarra profunda',
  brick: 'ladrillos',
  mud_brick: 'ladrillos de barro',
  sandstone: 'arenisca',
  smooth_sandstone: 'arenisca lisa',
  cut_sandstone: 'arenisca cortada',
  red_sandstone: 'arenisca roja',
  smooth_red_sandstone: 'arenisca roja lisa',
  cut_red_sandstone: 'arenisca roja cortada',
  prismarine: 'prismarina',
  prismarine_brick: 'ladrillos de prismarina',
  dark_prismarine: 'prismarina oscura',
  nether_brick: 'ladrillos del Nether',
  red_nether_brick: 'ladrillos rojos del Nether',
  blackstone: 'piedra negra',
  polished_blackstone: 'piedra negra pulida',
  polished_blackstone_brick: 'ladrillos de piedra negra pulida',
  end_stone_brick: 'ladrillos de piedra del End',
  purpur: 'purpur',
  quartz: 'cuarzo',
  smooth_quartz: 'cuarzo liso',
  tuff: 'toba',
  polished_tuff: 'toba pulida',
  tuff_brick: 'ladrillos de toba',
  resin_brick: 'ladrillos de resina',
  cut_copper: 'cobre cortado',
  exposed_cut_copper: 'cobre cortado expuesto',
  weathered_cut_copper: 'cobre cortado desgastado',
  oxidized_cut_copper: 'cobre cortado oxidado',
};

function capitalizeFirst(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : '';
}

function autoTranslateItemEs(id: string): string | null {
  // Handle waxed_ prefix cleanly
  if (id.startsWith('waxed_')) {
    const inner = autoTranslateItemEs(id.slice('waxed_'.length)) ?? ITEM_NAMES_ES[id.slice('waxed_'.length)];
    if (inner) return `${inner} encerado`;
  }

  // Match wood families
  for (const [woodKey, woodLabel] of Object.entries(WOOD_LABELS_ES)) {
    if (!id.startsWith(`${woodKey}_`)) continue;
    const rest = id.slice(woodKey.length + 1);
    const woodSuffixes: Record<string, string> = {
      log: `Tronco de ${woodLabel}`,
      stripped_log: `Tronco sin corteza de ${woodLabel}`,
      stem: `Tallo de ${woodLabel}`,
      wood: `Madera de ${woodLabel}`,
      hyphae: `Hifas de ${woodLabel}`,
      planks: `Tablones de ${woodLabel}`,
      slab: `Losa de ${woodLabel}`,
      stairs: `Escaleras de ${woodLabel}`,
      fence: `Valla de ${woodLabel}`,
      fence_gate: `Puerta de valla de ${woodLabel}`,
      door: `Puerta de ${woodLabel}`,
      trapdoor: `Trampilla de ${woodLabel}`,
      button: `Botón de ${woodLabel}`,
      pressure_plate: `Placa de presión de ${woodLabel}`,
      sign: `Cartel de ${woodLabel}`,
      hanging_sign: `Cartel colgante de ${woodLabel}`,
      leaves: `Hojas de ${woodLabel}`,
      sapling: `Brote de ${woodLabel}`,
      boat: `Barca de ${woodLabel}`,
      chest_boat: `Barca con cofre de ${woodLabel}`,
      shelf: `Estante de ${woodLabel}`,
    };
    if (woodSuffixes[rest]) return woodSuffixes[rest];
  }

  // Match color families (wool, carpet, concrete, terracotta, glass, bed, shulker, banner, candle, dye)
  for (const [colorKey, [masc, fem]] of Object.entries(COLOR_LABELS_ES)) {
    if (!id.startsWith(`${colorKey}_`)) continue;
    const rest = id.slice(colorKey.length + 1);
    const colorSuffixes: Record<string, string> = {
      wool: `Lana ${fem}`,
      carpet: `Alfombra ${fem}`,
      concrete: `Hormigón ${masc}`,
      concrete_powder: `Cemento ${masc}`,
      terracotta: `Terracota ${fem}`,
      glazed_terracotta: `Azulejo ${masc}`,
      stained_glass: `Cristal tintado ${masc}`,
      stained_glass_pane: `Panel de cristal ${masc}`,
      bed: `Cama ${fem}`,
      shulker_box: `Caja de shulker ${fem}`,
      banner: `Estandarte ${masc}`,
      candle: `Vela ${fem}`,
      dye: `Tinte ${masc}`,
      bundle: `Saco ${masc}`,
    };
    if (colorSuffixes[rest]) return colorSuffixes[rest];
  }

  // Match stone / brick / copper masonry variants
  for (const [suffix, label] of [
    ['_slab', 'Losa de'],
    ['_stairs', 'Escaleras de'],
    ['_wall', 'Muro de'],
  ] as const) {
    if (id.endsWith(suffix)) {
      const base = id.slice(0, -suffix.length);
      if (MATERIAL_BASE_ES[base]) return `${label} ${MATERIAL_BASE_ES[base]}`;
    }
  }
  if (id.endsWith('_bricks') && MATERIAL_BASE_ES[id.slice(0, -1)]) {
    return capitalizeFirst(MATERIAL_BASE_ES[id.slice(0, -1)]);
  }
  if (MATERIAL_BASE_ES[id]) return capitalizeFirst(MATERIAL_BASE_ES[id]);

  return null;
}

export function getItemName(itemId: string): string {
  const id = normalizeItemId(itemId);
  if (ITEM_NAMES_ES[id]) return ITEM_NAMES_ES[id];
  const auto = autoTranslateItemEs(id);
  if (auto) return auto;
  return id
    .split('_')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

export function getItemStackSize(itemId: string): StackSize {
  const id = normalizeItemId(itemId);
  if (STACK_SIZE_16.has(id)) return 16;
  if (id === 'bed' || STACK_SIZE_1_SUBSTRINGS.some((s) => id.includes(s))) {
    return 1;
  }
  return 64;
}

/** Curated Minecraft crafting and smelting recipes used for Phase 0 raw decomposition. */
export const DEFAULT_RECIPES: RecipeDefinition[] = [
  // Storage & logistics
  {
    outputId: 'chest',
    outputCount: 1,
    inputs: [{ itemId: 'oak_planks', count: 8 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'trapped_chest',
    outputCount: 1,
    inputs: [
      { itemId: 'chest', count: 1 },
      { itemId: 'tripwire_hook', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'tripwire_hook',
    outputCount: 2,
    inputs: [
      { itemId: 'iron_ingot', count: 1 },
      { itemId: 'stick', count: 1 },
      { itemId: 'oak_planks', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'barrel',
    outputCount: 1,
    inputs: [
      { itemId: 'oak_planks', count: 6 },
      { itemId: 'oak_slab', count: 2 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'hopper',
    outputCount: 1,
    inputs: [
      { itemId: 'iron_ingot', count: 5 },
      { itemId: 'chest', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'minecart',
    outputCount: 1,
    inputs: [{ itemId: 'iron_ingot', count: 5 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'hopper_minecart',
    outputCount: 1,
    inputs: [
      { itemId: 'hopper', count: 1 },
      { itemId: 'minecart', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'chest_minecart',
    outputCount: 1,
    inputs: [
      { itemId: 'chest', count: 1 },
      { itemId: 'minecart', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'bucket',
    outputCount: 1,
    inputs: [{ itemId: 'iron_ingot', count: 3 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'cauldron',
    outputCount: 1,
    inputs: [{ itemId: 'iron_ingot', count: 7 }],
    station: 'mesa_crafteo',
  },

  // Redstone components
  {
    outputId: 'redstone_torch',
    outputCount: 1,
    inputs: [
      { itemId: 'redstone', count: 1 },
      { itemId: 'stick', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'repeater',
    outputCount: 1,
    inputs: [
      { itemId: 'redstone_torch', count: 2 },
      { itemId: 'redstone', count: 1 },
      { itemId: 'stone', count: 3 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'comparator',
    outputCount: 1,
    inputs: [
      { itemId: 'redstone_torch', count: 3 },
      { itemId: 'quartz', count: 1 },
      { itemId: 'stone', count: 3 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'observer',
    outputCount: 1,
    inputs: [
      { itemId: 'cobblestone', count: 6 },
      { itemId: 'redstone', count: 2 },
      { itemId: 'quartz', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'piston',
    outputCount: 1,
    inputs: [
      { itemId: 'oak_planks', count: 3 },
      { itemId: 'cobblestone', count: 4 },
      { itemId: 'iron_ingot', count: 1 },
      { itemId: 'redstone', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'sticky_piston',
    outputCount: 1,
    inputs: [
      { itemId: 'piston', count: 1 },
      { itemId: 'slime_ball', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'dropper',
    outputCount: 1,
    inputs: [
      { itemId: 'cobblestone', count: 7 },
      { itemId: 'redstone', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'dispenser',
    outputCount: 1,
    inputs: [
      { itemId: 'cobblestone', count: 7 },
      { itemId: 'redstone', count: 1 },
      { itemId: 'stick', count: 3 },
      { itemId: 'string', count: 3 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'crafter',
    outputCount: 1,
    inputs: [
      { itemId: 'iron_ingot', count: 5 },
      { itemId: 'crafting_table', count: 1 },
      { itemId: 'redstone', count: 2 },
      { itemId: 'dropper', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'redstone_lamp',
    outputCount: 1,
    inputs: [
      { itemId: 'redstone', count: 4 },
      { itemId: 'glowstone', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'glowstone',
    outputCount: 1,
    inputs: [{ itemId: 'glowstone_dust', count: 4 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'target',
    outputCount: 1,
    inputs: [
      { itemId: 'hay_block', count: 1 },
      { itemId: 'redstone', count: 4 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'hay_block',
    outputCount: 1,
    inputs: [{ itemId: 'wheat', count: 9 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'note_block',
    outputCount: 1,
    inputs: [
      { itemId: 'oak_planks', count: 8 },
      { itemId: 'redstone', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'lever',
    outputCount: 1,
    inputs: [
      { itemId: 'stick', count: 1 },
      { itemId: 'cobblestone', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'stone_button',
    outputCount: 1,
    inputs: [{ itemId: 'stone', count: 1 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'rail',
    outputCount: 16,
    inputs: [
      { itemId: 'iron_ingot', count: 6 },
      { itemId: 'stick', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'powered_rail',
    outputCount: 6,
    inputs: [
      { itemId: 'gold_ingot', count: 6 },
      { itemId: 'stick', count: 1 },
      { itemId: 'redstone', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'slime_block',
    outputCount: 1,
    inputs: [{ itemId: 'slime_ball', count: 9 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'honey_block',
    outputCount: 1,
    inputs: [{ itemId: 'honey_bottle', count: 4 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'copper_bulb',
    outputCount: 4,
    inputs: [
      { itemId: 'copper_block', count: 3 },
      { itemId: 'blaze_rod', count: 1 },
      { itemId: 'redstone', count: 1 },
    ],
    station: 'mesa_crafteo',
  },

  // Compressed metal blocks
  {
    outputId: 'iron_block',
    outputCount: 1,
    inputs: [{ itemId: 'iron_ingot', count: 9 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'gold_block',
    outputCount: 1,
    inputs: [{ itemId: 'gold_ingot', count: 9 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'copper_block',
    outputCount: 1,
    inputs: [{ itemId: 'copper_ingot', count: 9 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'redstone_block',
    outputCount: 1,
    inputs: [{ itemId: 'redstone', count: 9 }],
    station: 'mesa_crafteo',
  },

  // Wood & planks
  {
    outputId: 'oak_planks',
    outputCount: 4,
    inputs: [{ itemId: 'oak_log', count: 1 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'spruce_planks',
    outputCount: 4,
    inputs: [{ itemId: 'spruce_log', count: 1 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'stick',
    outputCount: 4,
    inputs: [{ itemId: 'oak_planks', count: 2 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'crafting_table',
    outputCount: 1,
    inputs: [{ itemId: 'oak_planks', count: 4 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'oak_slab',
    outputCount: 6,
    inputs: [{ itemId: 'oak_planks', count: 3 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'oak_trapdoor',
    outputCount: 2,
    inputs: [{ itemId: 'oak_planks', count: 6 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'iron_trapdoor',
    outputCount: 1,
    inputs: [{ itemId: 'iron_ingot', count: 4 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'oak_fence_gate',
    outputCount: 1,
    inputs: [
      { itemId: 'stick', count: 4 },
      { itemId: 'oak_planks', count: 2 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'oak_sign',
    outputCount: 3,
    inputs: [
      { itemId: 'oak_planks', count: 6 },
      { itemId: 'stick', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'composter',
    outputCount: 1,
    inputs: [{ itemId: 'oak_slab', count: 7 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'white_bed',
    outputCount: 1,
    inputs: [
      { itemId: 'white_wool', count: 3 },
      { itemId: 'oak_planks', count: 3 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'bed',
    outputCount: 1,
    inputs: [
      { itemId: 'white_wool', count: 3 },
      { itemId: 'oak_planks', count: 3 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'item_frame',
    outputCount: 1,
    inputs: [
      { itemId: 'stick', count: 8 },
      { itemId: 'leather', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'scaffolding',
    outputCount: 6,
    inputs: [
      { itemId: 'bamboo', count: 6 },
      { itemId: 'string', count: 1 },
    ],
    station: 'mesa_crafteo',
  },

  // Stone, glass & building blocks
  {
    outputId: 'stone',
    outputCount: 1,
    inputs: [{ itemId: 'cobblestone', count: 1 }],
    station: 'horno',
  },
  {
    outputId: 'smooth_stone',
    outputCount: 1,
    inputs: [{ itemId: 'stone', count: 1 }],
    station: 'horno',
  },
  {
    outputId: 'smooth_stone_slab',
    outputCount: 6,
    inputs: [{ itemId: 'smooth_stone', count: 3 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'stone_bricks',
    outputCount: 4,
    inputs: [{ itemId: 'stone', count: 4 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'stone_brick_slab',
    outputCount: 6,
    inputs: [{ itemId: 'stone_bricks', count: 3 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'stone_brick_stairs',
    outputCount: 4,
    inputs: [{ itemId: 'stone_bricks', count: 6 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'polished_deepslate',
    outputCount: 4,
    inputs: [{ itemId: 'cobbled_deepslate', count: 4 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'deepslate_bricks',
    outputCount: 4,
    inputs: [{ itemId: 'polished_deepslate', count: 4 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'deepslate_tiles',
    outputCount: 4,
    inputs: [{ itemId: 'deepslate_bricks', count: 4 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'glass',
    outputCount: 1,
    inputs: [{ itemId: 'sand', count: 1 }],
    station: 'horno',
  },
  {
    outputId: 'tinted_glass',
    outputCount: 2,
    inputs: [
      { itemId: 'glass', count: 1 },
      { itemId: 'amethyst_shard', count: 4 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'quartz_block',
    outputCount: 1,
    inputs: [{ itemId: 'quartz', count: 4 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'smooth_quartz',
    outputCount: 1,
    inputs: [{ itemId: 'quartz_block', count: 1 }],
    station: 'horno',
  },
  {
    outputId: 'packed_ice',
    outputCount: 1,
    inputs: [{ itemId: 'ice', count: 9 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'blue_ice',
    outputCount: 1,
    inputs: [{ itemId: 'packed_ice', count: 9 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'white_concrete',
    outputCount: 8,
    inputs: [
      { itemId: 'sand', count: 4 },
      { itemId: 'gravel', count: 4 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'gray_concrete',
    outputCount: 8,
    inputs: [
      { itemId: 'sand', count: 4 },
      { itemId: 'gravel', count: 4 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'light_gray_concrete',
    outputCount: 8,
    inputs: [
      { itemId: 'sand', count: 4 },
      { itemId: 'gravel', count: 4 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'lantern',
    outputCount: 1,
    inputs: [
      { itemId: 'iron_nugget', count: 8 },
      { itemId: 'torch', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'torch',
    outputCount: 4,
    inputs: [
      { itemId: 'coal', count: 1 },
      { itemId: 'stick', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'furnace',
    outputCount: 1,
    inputs: [{ itemId: 'cobblestone', count: 8 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'blast_furnace',
    outputCount: 1,
    inputs: [
      { itemId: 'iron_ingot', count: 5 },
      { itemId: 'furnace', count: 1 },
      { itemId: 'smooth_stone', count: 3 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'bookshelf',
    outputCount: 1,
    inputs: [
      { itemId: 'oak_planks', count: 6 },
      { itemId: 'book', count: 3 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'book',
    outputCount: 1,
    inputs: [
      { itemId: 'paper', count: 3 },
      { itemId: 'leather', count: 1 },
    ],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'paper',
    outputCount: 3,
    inputs: [{ itemId: 'sugar_cane', count: 3 }],
    station: 'mesa_crafteo',
  },
  {
    outputId: 'iron_nugget',
    outputCount: 9,
    inputs: [{ itemId: 'iron_ingot', count: 1 }],
    station: 'mesa_crafteo',
  },
  ...buildFamilyRecipes(),
];

function buildFamilyRecipes(): RecipeDefinition[] {
  const out: RecipeDefinition[] = [];
  const woodFamilies = [
    'spruce',
    'birch',
    'jungle',
    'acacia',
    'dark_oak',
    'mangrove',
    'cherry',
    'pale_oak',
    'crimson',
    'warped',
  ];

  for (const w of woodFamilies) {
    const rawLog = w === 'crimson' || w === 'warped' ? `${w}_stem` : `${w}_log`;
    const planks = `${w}_planks`;
    if (w !== 'spruce') {
      out.push({ outputId: planks, outputCount: 4, inputs: [{ itemId: rawLog, count: 1 }], station: 'mesa_crafteo' });
    }
    out.push(
      { outputId: `${w}_slab`, outputCount: 6, inputs: [{ itemId: planks, count: 3 }], station: 'mesa_crafteo' },
      { outputId: `${w}_stairs`, outputCount: 4, inputs: [{ itemId: planks, count: 6 }], station: 'mesa_crafteo' },
      { outputId: `${w}_trapdoor`, outputCount: 2, inputs: [{ itemId: planks, count: 6 }], station: 'mesa_crafteo' },
      { outputId: `${w}_door`, outputCount: 3, inputs: [{ itemId: planks, count: 6 }], station: 'mesa_crafteo' },
      { outputId: `${w}_fence`, outputCount: 3, inputs: [{ itemId: planks, count: 4 }, { itemId: 'stick', count: 2 }], station: 'mesa_crafteo' },
      { outputId: `${w}_fence_gate`, outputCount: 1, inputs: [{ itemId: 'stick', count: 4 }, { itemId: planks, count: 2 }], station: 'mesa_crafteo' },
      { outputId: `${w}_sign`, outputCount: 3, inputs: [{ itemId: planks, count: 6 }, { itemId: 'stick', count: 1 }], station: 'mesa_crafteo' },
      { outputId: `${w}_button`, outputCount: 1, inputs: [{ itemId: planks, count: 1 }], station: 'mesa_crafteo' },
      { outputId: `${w}_pressure_plate`, outputCount: 1, inputs: [{ itemId: planks, count: 2 }], station: 'mesa_crafteo' },
    );
  }

  // Bamboo wood family
  out.push(
    { outputId: 'bamboo_planks', outputCount: 2, inputs: [{ itemId: 'bamboo_block', count: 1 }], station: 'mesa_crafteo' },
    { outputId: 'bamboo_block', outputCount: 1, inputs: [{ itemId: 'bamboo', count: 9 }], station: 'mesa_crafteo' },
    { outputId: 'bamboo_slab', outputCount: 6, inputs: [{ itemId: 'bamboo_planks', count: 3 }], station: 'mesa_crafteo' },
    { outputId: 'bamboo_stairs', outputCount: 4, inputs: [{ itemId: 'bamboo_planks', count: 6 }], station: 'mesa_crafteo' },
    { outputId: 'bamboo_trapdoor', outputCount: 2, inputs: [{ itemId: 'bamboo_planks', count: 6 }], station: 'mesa_crafteo' },
    { outputId: 'bamboo_door', outputCount: 3, inputs: [{ itemId: 'bamboo_planks', count: 6 }], station: 'mesa_crafteo' },
  );

  // Masonry shapes (slabs, stairs, walls)
  const masonrySets: Array<{ base: string; prefix: string; wall?: boolean }> = [
    { base: 'cobblestone', prefix: 'cobblestone', wall: true },
    { base: 'mossy_cobblestone', prefix: 'mossy_cobblestone', wall: true },
    { base: 'stone', prefix: 'stone', wall: false },
    { base: 'stone_bricks', prefix: 'stone_brick', wall: true },
    { base: 'cobbled_deepslate', prefix: 'cobbled_deepslate', wall: true },
    { base: 'polished_deepslate', prefix: 'polished_deepslate', wall: true },
    { base: 'deepslate_bricks', prefix: 'deepslate_brick', wall: true },
    { base: 'deepslate_tiles', prefix: 'deepslate_tile', wall: true },
    { base: 'blackstone', prefix: 'blackstone', wall: true },
    { base: 'polished_blackstone', prefix: 'polished_blackstone', wall: true },
    { base: 'polished_blackstone_bricks', prefix: 'polished_blackstone_brick', wall: true },
    { base: 'tuff', prefix: 'tuff', wall: true },
    { base: 'polished_tuff', prefix: 'polished_tuff', wall: true },
    { base: 'tuff_bricks', prefix: 'tuff_brick', wall: true },
    { base: 'bricks', prefix: 'brick', wall: true },
    { base: 'mud_bricks', prefix: 'mud_brick', wall: true },
    { base: 'sandstone', prefix: 'sandstone', wall: true },
    { base: 'red_sandstone', prefix: 'red_sandstone', wall: true },
    { base: 'prismarine', prefix: 'prismarine', wall: true },
    { base: 'prismarine_bricks', prefix: 'prismarine_brick', wall: false },
    { base: 'dark_prismarine', prefix: 'dark_prismarine', wall: false },
    { base: 'nether_bricks', prefix: 'nether_brick', wall: true },
    { base: 'red_nether_bricks', prefix: 'red_nether_brick', wall: true },
    { base: 'end_stone_bricks', prefix: 'end_stone_brick', wall: true },
    { base: 'quartz_block', prefix: 'quartz', wall: false },
    { base: 'smooth_quartz', prefix: 'smooth_quartz', wall: false },
    { base: 'purpur_block', prefix: 'purpur', wall: false },
    { base: 'granite', prefix: 'granite', wall: true },
    { base: 'polished_granite', prefix: 'polished_granite', wall: false },
    { base: 'diorite', prefix: 'diorite', wall: true },
    { base: 'polished_diorite', prefix: 'polished_diorite', wall: false },
    { base: 'andesite', prefix: 'andesite', wall: true },
    { base: 'polished_andesite', prefix: 'polished_andesite', wall: false },
    { base: 'cut_copper', prefix: 'cut_copper', wall: false },
  ];

  for (const m of masonrySets) {
    if (m.prefix !== 'stone_brick') {
      out.push(
        { outputId: `${m.prefix}_slab`, outputCount: 6, inputs: [{ itemId: m.base, count: 3 }], station: 'mesa_crafteo' },
        { outputId: `${m.prefix}_stairs`, outputCount: 4, inputs: [{ itemId: m.base, count: 6 }], station: 'mesa_crafteo' },
      );
    }
    if (m.wall) {
      out.push({ outputId: `${m.prefix}_wall`, outputCount: 6, inputs: [{ itemId: m.base, count: 6 }], station: 'mesa_crafteo' });
    }
  }

  // Polished / brick / cut progressions
  out.push(
    { outputId: 'polished_blackstone', outputCount: 4, inputs: [{ itemId: 'blackstone', count: 4 }], station: 'mesa_crafteo' },
    { outputId: 'polished_blackstone_bricks', outputCount: 4, inputs: [{ itemId: 'polished_blackstone', count: 4 }], station: 'mesa_crafteo' },
    { outputId: 'polished_tuff', outputCount: 4, inputs: [{ itemId: 'tuff', count: 4 }], station: 'mesa_crafteo' },
    { outputId: 'tuff_bricks', outputCount: 4, inputs: [{ itemId: 'polished_tuff', count: 4 }], station: 'mesa_crafteo' },
    { outputId: 'cut_copper', outputCount: 4, inputs: [{ itemId: 'copper_block', count: 4 }], station: 'mesa_crafteo' },
    { outputId: 'copper_grate', outputCount: 4, inputs: [{ itemId: 'copper_block', count: 4 }], station: 'mesa_crafteo' },
    { outputId: 'polished_granite', outputCount: 4, inputs: [{ itemId: 'granite', count: 4 }], station: 'mesa_crafteo' },
    { outputId: 'polished_diorite', outputCount: 4, inputs: [{ itemId: 'diorite', count: 4 }], station: 'mesa_crafteo' },
    { outputId: 'polished_andesite', outputCount: 4, inputs: [{ itemId: 'andesite', count: 4 }], station: 'mesa_crafteo' },
    { outputId: 'bricks', outputCount: 1, inputs: [{ itemId: 'brick', count: 4 }], station: 'mesa_crafteo' },
    { outputId: 'brick', outputCount: 1, inputs: [{ itemId: 'clay_ball', count: 1 }], station: 'horno' },
    { outputId: 'mud_bricks', outputCount: 4, inputs: [{ itemId: 'packed_mud', count: 4 }], station: 'mesa_crafteo' },
    { outputId: 'packed_mud', outputCount: 1, inputs: [{ itemId: 'mud', count: 1 }, { itemId: 'wheat', count: 1 }], station: 'mesa_crafteo' },
    { outputId: 'sandstone', outputCount: 1, inputs: [{ itemId: 'sand', count: 4 }], station: 'mesa_crafteo' },
    { outputId: 'red_sandstone', outputCount: 1, inputs: [{ itemId: 'red_sand', count: 4 }], station: 'mesa_crafteo' },
    { outputId: 'nether_bricks', outputCount: 1, inputs: [{ itemId: 'nether_brick', count: 4 }], station: 'mesa_crafteo' },
    { outputId: 'nether_brick', outputCount: 1, inputs: [{ itemId: 'netherrack', count: 1 }], station: 'horno' },
    { outputId: 'end_stone_bricks', outputCount: 4, inputs: [{ itemId: 'end_stone', count: 4 }], station: 'mesa_crafteo' },
    { outputId: 'prismarine', outputCount: 1, inputs: [{ itemId: 'prismarine_shard', count: 4 }], station: 'mesa_crafteo' },
    { outputId: 'prismarine_bricks', outputCount: 1, inputs: [{ itemId: 'prismarine_shard', count: 9 }], station: 'mesa_crafteo' },
    { outputId: 'sea_lantern', outputCount: 1, inputs: [{ itemId: 'prismarine_shard', count: 4 }, { itemId: 'prismarine_crystals', count: 5 }], station: 'mesa_crafteo' },
    { outputId: 'glass_pane', outputCount: 16, inputs: [{ itemId: 'glass', count: 6 }], station: 'mesa_crafteo' },
    { outputId: 'iron_bars', outputCount: 16, inputs: [{ itemId: 'iron_ingot', count: 6 }], station: 'mesa_crafteo' },
    { outputId: 'copper_bars', outputCount: 16, inputs: [{ itemId: 'copper_ingot', count: 6 }], station: 'mesa_crafteo' },
    { outputId: 'oak_door', outputCount: 3, inputs: [{ itemId: 'oak_planks', count: 6 }], station: 'mesa_crafteo' },
    { outputId: 'oak_fence', outputCount: 3, inputs: [{ itemId: 'oak_planks', count: 4 }, { itemId: 'stick', count: 2 }], station: 'mesa_crafteo' },
    { outputId: 'oak_button', outputCount: 1, inputs: [{ itemId: 'oak_planks', count: 1 }], station: 'mesa_crafteo' },
    { outputId: 'oak_pressure_plate', outputCount: 1, inputs: [{ itemId: 'oak_planks', count: 2 }], station: 'mesa_crafteo' },
    { outputId: 'stone_pressure_plate', outputCount: 1, inputs: [{ itemId: 'stone', count: 2 }], station: 'mesa_crafteo' },
  );

  // Colored carpets & stained glass panes & beds
  for (const color of Object.keys(COLOR_LABELS_ES)) {
    out.push(
      { outputId: `${color}_carpet`, outputCount: 3, inputs: [{ itemId: `${color}_wool`, count: 2 }], station: 'mesa_crafteo' },
      { outputId: `${color}_stained_glass_pane`, outputCount: 16, inputs: [{ itemId: `${color}_stained_glass`, count: 6 }], station: 'mesa_crafteo' },
    );
    if (color !== 'white') {
      out.push({
        outputId: `${color}_bed`,
        outputCount: 1,
        inputs: [{ itemId: `${color}_wool`, count: 3 }, { itemId: 'oak_planks', count: 3 }],
        station: 'mesa_crafteo',
      });
    }
  }

  return out;
}

export function buildRecipeMap(customRecipes: RecipeDefinition[]): Map<string, RecipeDefinition> {
  const map = new Map<string, RecipeDefinition>();
  for (const r of DEFAULT_RECIPES) {
    map.set(normalizeItemId(r.outputId), r);
  }
  for (const r of customRecipes) {
    map.set(normalizeItemId(r.outputId), { ...r, isCustom: true });
  }
  return map;
}

const ORIGIN_COLORS = [
  '#f2f2f0',
  '#52d19a',
  '#f5b84a',
  '#6ea8ff',
  '#c792ea',
  '#ff8a65',
  '#4dd0e1',
  '#a5d6a7',
];

export function canStoreInShulker(itemId: string): boolean {
  const id = normalizeItemId(itemId);
  return !id.includes('shulker_box');
}

/**
 * Recursively expands block/item requirements into base raw materials.
 * Also tracks exact fractional quantities, origin shares per raw material,
 * and every recipe used in the expansion chain.
 */
export function expandMaterialsToRaw(
  materials: MaterialEntry[],
  recipes: Map<string, RecipeDefinition>,
  farmCards: FarmCard[],
  stopAtFarmProduced = true
): {
  rawMaterials: MaterialEntry[];
  rawExact: Record<string, number>;
  rawOrigins: Record<string, Array<{ id: string; name: string; exact: number; share: number; color: string }>>;
  usedRecipes: Array<{
    id: string;
    name: string;
    outputCount: number;
    kind: 'craft' | 'smelt' | 'blast' | 'stonecut';
    kindLabel: string;
    ingredients: Array<{ id: string; name: string; qty: number }>;
    note?: string;
  }>;
  trees: Record<string, RecipeTreeNode>;
} {
  const producedItems = new Set<string>();
  if (stopAtFarmProduced) {
    for (const fc of farmCards) {
      for (const res of fc.resultados) {
        producedItems.add(normalizeItemId(res.item));
      }
    }
  }

  const rawExactTotals = new Map<string, number>();
  const originMap = new Map<string, Map<string, number>>();
  const usedRecipeMap = new Map<string, RecipeDefinition>();
  const trees: Record<string, RecipeTreeNode> = {};

  function addRaw(rawId: string, rootId: string, exactQty: number) {
    rawExactTotals.set(rawId, (rawExactTotals.get(rawId) ?? 0) + exactQty);
    let byRoot = originMap.get(rawId);
    if (!byRoot) {
      byRoot = new Map<string, number>();
      originMap.set(rawId, byRoot);
    }
    byRoot.set(rootId, (byRoot.get(rootId) ?? 0) + exactQty);
  }

  function resolve(
    itemId: string,
    exactQty: number,
    rootId: string,
    depth: number,
    visited: Set<string>,
    isRoot: boolean
  ): RecipeTreeNode {
    const id = normalizeItemId(itemId);
    const name = getItemName(id);
    const recipe = recipes.get(id);

    if (
      !recipe ||
      visited.has(id) ||
      depth > 6 ||
      (!isRoot && producedItems.has(id))
    ) {
      addRaw(id, rootId, exactQty);
      return {
        itemId: id,
        name,
        required: Math.ceil(exactQty - 1e-9),
        stoppedAtFarmCard: !isRoot && producedItems.has(id),
        children: [],
      };
    }

    usedRecipeMap.set(id, recipe);
    const batches = exactQty / recipe.outputCount;
    const nextVisited = new Set(visited);
    nextVisited.add(id);

    const children = recipe.inputs.map((inp) =>
      resolve(inp.itemId, batches * inp.count, rootId, depth + 1, nextVisited, false)
    );

    return {
      itemId: id,
      name,
      required: Math.ceil(exactQty - 1e-9),
      craftsNeeded: Math.ceil(batches - 1e-9),
      outputCount: recipe.outputCount,
      station: recipe.station,
      children,
    };
  }

  for (const mat of materials) {
    const id = normalizeItemId(mat.itemId);
    trees[id] = resolve(id, mat.count, id, 0, new Set(), true);
  }

  const rawExact: Record<string, number> = {};
  const rawOrigins: Record<string, Array<{ id: string; name: string; exact: number; share: number; color: string }>> = {};

  const rawMaterials: MaterialEntry[] = Array.from(rawExactTotals.entries())
    .map(([itemId, exactVal]) => {
      const rounded = Math.ceil(exactVal - 1e-9);
      rawExact[itemId] = exactVal;
      const byRoot = originMap.get(itemId);
      const totalForOrigins = exactVal > 0 ? exactVal : 1;
      const originsList = Array.from(byRoot?.entries() ?? [])
        .sort((a, b) => b[1] - a[1])
        .map(([srcId, srcExact], idx) => ({
          id: srcId,
          name: getItemName(srcId),
          exact: srcExact,
          share: srcExact / totalForOrigins,
          color: ORIGIN_COLORS[idx % ORIGIN_COLORS.length],
        }));
      rawOrigins[itemId] = originsList;

      return {
        itemId,
        name: getItemName(itemId),
        count: rounded,
        stackSize: getItemStackSize(itemId),
      };
    })
    .sort((a, b) => b.count - a.count);

  const stationToKind = (station?: RecipeDefinition['station']) => {
    if (station === 'horno') return { kind: 'smelt' as const, kindLabel: 'Horno' };
    if (station === 'alto_horno') return { kind: 'blast' as const, kindLabel: 'Alto horno' };
    if (station === 'cortapiedras') return { kind: 'stonecut' as const, kindLabel: 'Cortapiedras' };
    return { kind: 'craft' as const, kindLabel: 'Mesa de trabajo' };
  };

  const usedRecipes = Array.from(usedRecipeMap.values())
    .map((r) => {
      const meta = stationToKind(r.station);
      return {
        id: normalizeItemId(r.outputId),
        name: getItemName(r.outputId),
        outputCount: r.outputCount,
        kind: meta.kind,
        kindLabel: meta.kindLabel,
        ingredients: r.inputs.map((inp) => ({
          id: normalizeItemId(inp.itemId),
          name: getItemName(inp.itemId),
          qty: inp.count,
        })),
        note: r.isCustom ? 'Receta personalizada' : undefined,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));

  return { rawMaterials, rawExact, rawOrigins, usedRecipes, trees };
}
