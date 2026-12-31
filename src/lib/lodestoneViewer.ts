import {
  BlockState,
  createResourcesFromPack,
  type BlockPos,
  type PlacedBlock,
  type Resources,
  type StructureProvider,
} from '@mattzh72/lodestone';
import * as THREE from 'three';
import type { SchematicVoxelData } from '../types/datum';

const MC_ATLAS_URL = '/assets/mc-atlas.png';
/** Native 32x32 packed shelf sheets stored in rows 34-35 of mc-atlas.png: [pxX, pxY, w, h] */
const SHELF_SHEET_RECTS: Record<string, [number, number, number, number]> = {
  acacia_shelf: [2, 614, 32, 32],
  bamboo_shelf: [38, 614, 32, 32],
  birch_shelf: [74, 614, 32, 32],
  cherry_shelf: [110, 614, 32, 32],
  crimson_shelf: [146, 614, 32, 32],
  dark_oak_shelf: [182, 614, 32, 32],
  jungle_shelf: [218, 614, 32, 32],
  mangrove_shelf: [254, 614, 32, 32],
  oak_shelf: [290, 614, 32, 32],
  pale_oak_shelf: [326, 614, 32, 32],
  poplar_shelf: [362, 614, 32, 32],
  spruce_shelf: [398, 614, 32, 32],
  warped_shelf: [434, 614, 32, 32],
};

const EXTRA_FULL_OPAQUE_BLOCKS = [
  'minecraft:acacia_log',
  'minecraft:black_wool',
  'minecraft:budding_amethyst',
  'minecraft:muddy_mangrove_roots',
  'minecraft:reinforced_deepslate',
];

export interface PickedVoxelInfo {
  x: number;
  y: number;
  z: number;
  itemId: string;
  rawBlockId: string;
  name: string;
  colorHex: string;
  props?: Record<string, string>;
}

export type ViewerEnvPreset = 'day' | 'studio';

interface DefaultPackAssets {
  blockstates: Record<string, unknown>;
  models: Record<string, unknown>;
  textures: Record<string, [number, number, number, number]>;
}

export interface LoadedDatumPack {
  resources: Resources;
  knownBlockIds: Set<string>;
}

const PACK_BASE_URL = '/assets/lodestone-pack/';
const ATLAS_SIZE = 2048;

let cachedPackPromise: Promise<LoadedDatumPack> | null = null;

/**
 * Fallback aliases for Minecraft 1.21.4+ / 26.x blocks not present in Lodestone's
 * bundled 1.21 default pack so newer schematics still render cleanly without gaps.
 */
const MODERN_BLOCK_ALIASES: Record<string, string> = {
  pale_oak_planks: 'birch_planks',
  pale_oak_log: 'birch_log',
  stripped_pale_oak_log: 'stripped_birch_log',
  pale_oak_wood: 'birch_wood',
  stripped_pale_oak_wood: 'stripped_birch_wood',
  pale_oak_stairs: 'birch_stairs',
  pale_oak_slab: 'birch_slab',
  pale_oak_fence: 'birch_fence',
  pale_oak_fence_gate: 'birch_fence_gate',
  pale_oak_door: 'birch_door',
  pale_oak_trapdoor: 'birch_trapdoor',
  pale_oak_button: 'birch_button',
  pale_oak_pressure_plate: 'birch_pressure_plate',
  pale_oak_sign: 'birch_sign',
  pale_oak_wall_sign: 'birch_wall_sign',
  pale_oak_hanging_sign: 'birch_hanging_sign',
  pale_oak_wall_hanging_sign: 'birch_wall_hanging_sign',
  pale_oak_leaves: 'birch_leaves',
  pale_oak_sapling: 'birch_sapling',
  pale_hanging_moss: 'vine',
  pale_moss_block: 'moss_block',
  pale_moss_carpet: 'moss_carpet',
  creaking_heart: 'oak_log',
  resin_block: 'orange_terracotta',
  resin_bricks: 'bricks',
  resin_brick_stairs: 'brick_stairs',
  resin_brick_slab: 'brick_slab',
  resin_brick_wall: 'brick_wall',
  chiseled_resin_bricks: 'chiseled_red_sandstone',
  resin_clump: 'orange_carpet',
  closed_eyeblossom: 'oxeye_daisy',
  open_eyeblossom: 'orange_tulip',
  firefly_bush: 'short_grass',
  bush: 'short_grass',
  short_dry_grass: 'short_grass',
  tall_dry_grass: 'tall_grass',
  leaf_litter: 'dead_bush',
  wildflowers: 'dandelion',
  cactus_flower: 'pink_tulip',
  test_block: 'smooth_stone',
  test_instance_block: 'structure_block',
};

function parseBlockList(text: string): Set<string> {
  const ids = new Set<string>();
  const tokens = text.split(/\s+/).map((t) => t.trim()).filter(Boolean);
  for (const token of tokens) {
    ids.add(token.startsWith('minecraft:') ? token : `minecraft:${token}`);
  }
  return ids;
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`No se pudo cargar ${url}`));
    img.src = url;
  });
}

function buildShelfModel(textureId: string, frontUv: [number, number, number, number]) {
  // Exact 3-part Minecraft shelf geometry facing +Z (south), matching the 32x32 sheet layout
  return {
    textures: {
      shelf: textureId,
      particle: textureId,
    },
    elements: [
      {
        from: [0, 0, 0],
        to: [16, 16, 3],
        faces: {
          north: { uv: [8, 0, 16, 8], texture: '#shelf' },
          east: { uv: [8, 0, 9.5, 8], texture: '#shelf' },
          west: { uv: [14.5, 0, 16, 8], texture: '#shelf' },
          up: { uv: [8, 3.5, 16, 5], texture: '#shelf' },
          down: { uv: [8, 4.5, 16, 6], texture: '#shelf' },
          south: { uv: frontUv, texture: '#shelf' },
        },
      },
      {
        from: [0, 0, 3],
        to: [16, 4, 5],
        faces: {
          south: { uv: [0, 6, 8, 8], texture: '#shelf' },
          east: { uv: [1.5, 6, 2.5, 8], texture: '#shelf' },
          west: { uv: [5.5, 6, 6.5, 8], texture: '#shelf' },
          up: { uv: [8, 3.5, 16, 4.5], texture: '#shelf' },
          down: { uv: [8, 3.5, 16, 4.5], texture: '#shelf' },
        },
      },
      {
        from: [0, 12, 3],
        to: [16, 16, 5],
        faces: {
          south: { uv: [0, 0, 8, 2], texture: '#shelf' },
          east: { uv: [1.5, 0, 2.5, 2], texture: '#shelf' },
          west: { uv: [5.5, 0, 6.5, 2], texture: '#shelf' },
          up: { uv: [8, 5, 16, 6], texture: '#shelf' },
          down: { uv: [8, 5, 16, 6], texture: '#shelf' },
        },
      },
    ],
  };
}

function registerModernBlocksIntoPack(
  assets: DefaultPackAssets,
  ctx: CanvasRenderingContext2D,
  mcAtlasImg: HTMLImageElement | null,
  nonSelfCulling: Set<string>,
  transparent: Set<string>
): void {
  // Silence harmless "parent minecraft:builtin/entity does not exist!" warnings for item/* models
  if (!assets.models['builtin/entity']) {
    assets.models['builtin/entity'] = {};
  }

  // 1. Register native 32x32 Minecraft 26.4.1 shelf sheets in the empty bottom band (y=1280) of Lodestone's 2048x2048 atlas
  if (mcAtlasImg) {
    const shelfNames = Object.keys(SHELF_SHEET_RECTS);
    shelfNames.forEach((shelfName, idx) => {
      const [sx, sy, sw, sh] = SHELF_SHEET_RECTS[shelfName];
      const dx = idx * 32;
      const dy = 1280;
      if (dx + sw > ATLAS_SIZE || dy + sh > ATLAS_SIZE) return;

      ctx.drawImage(mcAtlasImg, sx, sy, sw, sh, dx, dy, sw, sh);
      const texKey = `block/${shelfName}`;
      const texRef = `minecraft:${texKey}`;
      assets.textures[texKey] = [dx, dy, sw, sh];

      const unpoweredModel = `block/${shelfName}_unpowered`;
      const leftModel = `block/${shelfName}_left`;
      const centerModel = `block/${shelfName}_center`;
      const rightModel = `block/${shelfName}_right`;
      const singleModel = `block/${shelfName}_single`;

      assets.models[unpoweredModel] = buildShelfModel(texRef, [0, 2, 8, 6]);
      assets.models[leftModel] = buildShelfModel(texRef, [0, 8, 8, 12]);
      assets.models[centerModel] = buildShelfModel(texRef, [0, 12, 8, 16]);
      assets.models[rightModel] = buildShelfModel(texRef, [8, 8, 16, 12]);
      assets.models[singleModel] = buildShelfModel(texRef, [8, 12, 16, 16]);

      const facingRotations: Record<string, number> = {
        south: 0,
        west: 90,
        north: 180,
        east: 270,
      };
      const variants: Record<string, { model: string; y?: number }> = {};
      for (const [facing, yRot] of Object.entries(facingRotations)) {
        const rotObj = yRot ? { y: yRot } : {};
        variants[`facing=${facing},powered=false`] = { model: `minecraft:${unpoweredModel}`, ...rotObj };
        variants[`facing=${facing},powered=true,side_chain=unconnected`] = { model: `minecraft:${singleModel}`, ...rotObj };
        variants[`facing=${facing},powered=true,side_chain=left`] = { model: `minecraft:${leftModel}`, ...rotObj };
        variants[`facing=${facing},powered=true,side_chain=center`] = { model: `minecraft:${centerModel}`, ...rotObj };
        variants[`facing=${facing},powered=true,side_chain=right`] = { model: `minecraft:${rightModel}`, ...rotObj };
      }

      assets.blockstates[shelfName] = { variants };
      nonSelfCulling.add(`minecraft:${shelfName}`);
      transparent.add(`minecraft:${shelfName}`);
    });
  }

  // 2. Register clean aliases for any other 1.21.4+ / 26.x blocks absent from Lodestone's default pack
  for (const [modernId, fallbackId] of Object.entries(MODERN_BLOCK_ALIASES)) {
    if (!assets.blockstates[modernId] && assets.blockstates[fallbackId]) {
      assets.blockstates[modernId] = assets.blockstates[fallbackId];
    }
  }
}

export function loadDatumLodestoneResources(): Promise<LoadedDatumPack> {
  if (cachedPackPromise) return cachedPackPromise;

  cachedPackPromise = (async () => {
    const [assetsRes, atlasRes, opaqueRes, transparentRes, nonSelfCullingRes, emissiveRes, mcAtlasImg] =
      await Promise.all([
        fetch(`${PACK_BASE_URL}assets.json`),
        fetch(`${PACK_BASE_URL}atlas.png`),
        fetch(`${PACK_BASE_URL}block-flags/opaque.txt`),
        fetch(`${PACK_BASE_URL}block-flags/transparent.txt`),
        fetch(`${PACK_BASE_URL}block-flags/non_self_culling.txt`),
        fetch(`${PACK_BASE_URL}block-flags/emissive.json`),
        loadImage(MC_ATLAS_URL).catch(() => null),
      ]);

    if (!assetsRes.ok || !atlasRes.ok) {
      throw new Error('No se pudieron cargar los recursos locales de Lodestone.');
    }

    const [assets, atlasBlob, opaqueTxt, transparentTxt, nonSelfCullingTxt, emissiveJson] =
      await Promise.all([
        assetsRes.json() as Promise<DefaultPackAssets>,
        atlasRes.blob(),
        opaqueRes.ok ? opaqueRes.text() : Promise.resolve(''),
        transparentRes.ok ? transparentRes.text() : Promise.resolve(''),
        nonSelfCullingRes.ok ? nonSelfCullingRes.text() : Promise.resolve(''),
        emissiveRes.ok
          ? (emissiveRes.json() as Promise<Record<string, { intensity?: number; conditional?: string }>>)
          : Promise.resolve({}),
      ]);

    const bitmap = await createImageBitmap(atlasBlob);
    const canvas = document.createElement('canvas');
    canvas.width = ATLAS_SIZE;
    canvas.height = ATLAS_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      throw new Error('No se pudo inicializar el contexto 2D para el atlas de texturas.');
    }
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();

    const opaque = parseBlockList(opaqueTxt);
    const transparent = parseBlockList(transparentTxt);
    const nonSelfCulling = parseBlockList(nonSelfCullingTxt);

    registerModernBlocksIntoPack(assets, ctx, mcAtlasImg, nonSelfCulling, transparent);

    // Fix Lodestone's default block-flags: non-full blocks (trapdoors, doors, stairs, slabs,
    // shelves, fences, walls, panes, chests, hoppers, etc.) must NEVER self-cull against neighbors
    // of the same block type, otherwise adjacent pieces render with transparent holes.
    const nonFullOpaqueBlacklist = [
      '_wall',
      '_stairs',
      '_slab',
      '_trapdoor',
      '_door',
      '_fence',
      '_fence_gate',
      '_pane',
      '_bars',
      '_shelf',
      '_carpet',
      '_button',
      '_pressure_plate',
      'powder_snow',
    ];
    for (const id of Array.from(opaque)) {
      if (nonFullOpaqueBlacklist.some((suffix) => id.endsWith(suffix))) {
        opaque.delete(id);
      }
    }
    for (const fullId of EXTRA_FULL_OPAQUE_BLOCKS) {
      opaque.add(fullId);
    }

    const isSeamlessFullTranslucent = (bareId: string): boolean => {
      if (
        bareId === 'glass' ||
        bareId === 'tinted_glass' ||
        bareId === 'ice' ||
        bareId === 'packed_ice' ||
        bareId === 'blue_ice' ||
        bareId === 'frosted_ice' ||
        bareId === 'slime_block' ||
        bareId === 'honey_block' ||
        bareId === 'water' ||
        bareId === 'lava' ||
        bareId === 'bubble_column'
      ) {
        return true;
      }
      return bareId.endsWith('_stained_glass');
    };

    for (const bareId of Object.keys(assets.blockstates)) {
      const fullId = `minecraft:${bareId}`;
      if (opaque.has(fullId)) continue;
      if (isSeamlessFullTranslucent(bareId)) continue;
      nonSelfCulling.add(fullId);
    }

    const imageData = ctx.getImageData(0, 0, ATLAS_SIZE, ATLAS_SIZE);
    const resources = createResourcesFromPack({
      assets,
      atlas: { imageData, atlasSize: ATLAS_SIZE },
      flags: {
        opaque,
        transparent,
        nonSelfCulling,
        emissive: emissiveJson,
      },
    });

    const knownBlockIds = new Set<string>(Object.keys(assets.blockstates));
    return { resources, knownBlockIds };
  })();

  return cachedPackPromise;
}

export function isFluidRawBlockId(rawBlockId: string): boolean {
  const id = rawBlockId.replace(/^minecraft:/, '');
  return id === 'water' || id === 'lava' || id === 'bubble_column';
}

function normalizeStateId(rawBlockId: string, knownBlockIds: Set<string>): string {
  const bare = rawBlockId.replace(/^minecraft:/, '');
  if (knownBlockIds.has(bare)) return `minecraft:${bare}`;

  const alias = MODERN_BLOCK_ALIASES[bare];
  if (alias && knownBlockIds.has(alias)) return `minecraft:${alias}`;

  if (bare.startsWith('waxed_')) {
    const unwaxed = bare.slice('waxed_'.length);
    if (knownBlockIds.has(unwaxed)) return `minecraft:${unwaxed}`;
  }

  return `minecraft:${bare}`;
}

export interface DatumStructureFilter {
  layerY: number;
  layerMode: 'cumulative' | 'single';
  showFluids: boolean;
  highlightItem: string;
}

export function preloadDatumLodestoneResources(): void {
  void loadDatumLodestoneResources().catch(() => {
    // Retry naturally when the user opens the 3D viewer tab
  });
}

export interface DatumStructureHandle {
  provider: StructureProvider;
  hasFluids: boolean;
  getPaletteEntryAt: (x: number, y: number, z: number) => SchematicVoxelData['palette'][number] | null;
}

export interface DatumStructureCache {
  width: number;
  height: number;
  depth: number;
  yStride: number;
  palette: SchematicVoxelData['palette'];
  blockStates: BlockState[];
  isFluidPalette: Uint8Array;
  hasFluids: boolean;
  allPlacedBlocks: Array<PlacedBlock | null>;
  denseGrid: Int32Array | null;
  sparseGrid: Map<number, number> | null;
  visibleBlocks: PlacedBlock[];
  handle: DatumStructureHandle;
  /** Original-array indices of every placeable voxel, grouped and sorted by Y layer */
  order: Uint32Array;
  /** order[yOffsets[y] .. yOffsets[y+1]) gives the voxels belonging to layer y; length === height + 1 */
  yOffsets: Uint32Array;
}

/**
 * Pre-allocates reusable BlockState, PlacedBlock, and occupancy buffers once per schematic so
 * scrubbing the Y-layer slider or toggling filters produces zero TypedArray/object churn.
 */
export function createDatumStructureCache(
  data: SchematicVoxelData,
  knownBlockIds: Set<string>
): DatumStructureCache {
  const { width, height, depth, xs, ys, zs, paletteIdx, palette } = data;
  const count = xs.length;
  const isFluidPalette = new Uint8Array(palette.length);
  let hasFluids = false;

  const blockStates = palette.map((entry, idx) => {
    const rawId = entry.rawBlockId ?? entry.itemId;
    if (isFluidRawBlockId(rawId)) {
      isFluidPalette[idx] = 1;
      hasFluids = true;
    }
    const resolvedName = normalizeStateId(rawId, knownBlockIds);
    return new BlockState(resolvedName, entry.props ?? {});
  });

  const allPlacedBlocks = new Array<PlacedBlock | null>(count);
  for (let i = 0; i < count; i++) {
    const pIdx = paletteIdx[i];
    const x = xs[i];
    const y = ys[i];
    const z = zs[i];
    if (
      !palette[pIdx] ||
      x < 0 ||
      y < 0 ||
      z < 0 ||
      x >= width ||
      y >= height ||
      z >= depth
    ) {
      allPlacedBlocks[i] = null;
      continue;
    }
    allPlacedBlocks[i] = {
      pos: [x, y, z],
      state: blockStates[pIdx],
    };
  }

  const volume = width * height * depth;
  const useDense = volume > 0 && volume <= 4_500_000;
  const denseGrid = useDense ? new Int32Array(volume) : null;
  const sparseGrid = useDense ? null : new Map<number, number>();
  const visibleBlocks: PlacedBlock[] = [];
  const yStride = width * depth;

  // Bucket every placeable voxel's original index by its Y layer (counting sort) so that
  // filtering by layer/slice later only has to touch the voxels actually in range, instead
  // of scanning the whole schematic on every Y-slider move or filter change.
  const safeHeight = Math.max(0, height);
  const yCounts = new Uint32Array(safeHeight);
  for (let i = 0; i < count; i++) {
    if (allPlacedBlocks[i] === null) continue;
    yCounts[ys[i]]++;
  }
  const yOffsets = new Uint32Array(safeHeight + 1);
  for (let y = 0; y < safeHeight; y++) yOffsets[y + 1] = yOffsets[y] + yCounts[y];
  const order = new Uint32Array(yOffsets[safeHeight]);
  const cursor = yOffsets.slice(0, safeHeight);
  for (let i = 0; i < count; i++) {
    if (allPlacedBlocks[i] === null) continue;
    const y = ys[i];
    order[cursor[y]++] = i;
  }

  const lookupPaletteIndex = (x: number, y: number, z: number): number => {
    if (x < 0 || y < 0 || z < 0 || x >= width || y >= height || z >= depth) return -1;
    const flatIdx = y * yStride + z * width + x;
    const raw = denseGrid ? denseGrid[flatIdx] : (sparseGrid!.get(flatIdx) ?? 0);
    return raw - 1;
  };

  const sizeTuple: BlockPos = [width, height, depth];
  const provider: StructureProvider = {
    getSize: () => sizeTuple,
    getBlocks: () => visibleBlocks,
    getBlock: (pos: BlockPos): PlacedBlock | null => {
      const pIdx = lookupPaletteIndex(pos[0], pos[1], pos[2]);
      if (pIdx < 0) return null;
      return {
        pos: [pos[0], pos[1], pos[2]],
        state: blockStates[pIdx],
      };
    },
  };

  const handle: DatumStructureHandle = {
    provider,
    hasFluids,
    getPaletteEntryAt: (x: number, y: number, z: number) => {
      const pIdx = lookupPaletteIndex(x, y, z);
      return pIdx >= 0 ? palette[pIdx] : null;
    },
  };

  return {
    width,
    height,
    depth,
    yStride,
    palette,
    blockStates,
    isFluidPalette,
    hasFluids,
    allPlacedBlocks,
    denseGrid,
    sparseGrid,
    visibleBlocks,
    handle,
    order,
    yOffsets,
  };
}

export function applyDatumStructureFilter(
  cache: DatumStructureCache,
  data: SchematicVoxelData,
  filter: DatumStructureFilter
): DatumStructureHandle {
  const { ys, zs, xs, paletteIdx } = data;
  const {
    width,
    height,
    yStride,
    palette,
    isFluidPalette,
    allPlacedBlocks,
    denseGrid,
    sparseGrid,
    visibleBlocks,
    order,
    yOffsets,
  } = cache;

  if (denseGrid) denseGrid.fill(0);
  else sparseGrid!.clear();
  visibleBlocks.length = 0;

  const isSingle = filter.layerMode === 'single';
  const safeTargetY = Math.min(Math.max(0, filter.layerY), Math.max(0, height - 1));
  const hideFluids = !filter.showFluids;
  const highlightItem = filter.highlightItem;
  const filterByItem = highlightItem !== '__all__';

  // Only walk the voxels that can possibly be visible for this layer/slice: a single Y layer's
  // bucket, or every bucket up to and including it for the cumulative view. Previously this
  // scanned every voxel in the whole schematic on every change.
  const rangeStart = isSingle ? yOffsets[safeTargetY] : 0;
  const rangeEnd = yOffsets[safeTargetY + 1];

  for (let k = rangeStart; k < rangeEnd; k++) {
    const i = order[k];
    const pIdx = paletteIdx[i];
    if (hideFluids && isFluidPalette[pIdx] === 1) continue;
    if (filterByItem && palette[pIdx].itemId !== highlightItem) continue;

    const flatIdx = ys[i] * yStride + zs[i] * width + xs[i];
    if (denseGrid) denseGrid[flatIdx] = pIdx + 1;
    else sparseGrid!.set(flatIdx, pIdx + 1);
    visibleBlocks.push(allPlacedBlocks[i]!);
  }

  return cache.handle;
}

/**
 * Fast 3D DDA voxel traversal (Amanatides & Woo) returning the first visible block
 * intersected by a world-space ray in Lodestone's [0..width, 0..height, 0..depth] coordinate space.
 */
export function pickDatumVoxel(
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  data: SchematicVoxelData,
  handle: DatumStructureHandle
): PickedVoxelInfo | null {
  const maxX = data.width;
  const maxY = data.height;
  const maxZ = data.depth;

  const dx = direction.x;
  const dy = direction.y;
  const dz = direction.z;

  // Ray vs AABB [0..maxX, 0..maxY, 0..maxZ]
  let tMin = 0;
  let tMax = 10_000;

  const clipAxis = (o: number, d: number, minB: number, maxB: number): boolean => {
    if (Math.abs(d) < 1e-8) return o >= minB && o <= maxB;
    let t1 = (minB - o) / d;
    let t2 = (maxB - o) / d;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    return tMin <= tMax;
  };

  if (!clipAxis(origin.x, dx, 0, maxX)) return null;
  if (!clipAxis(origin.y, dy, 0, maxY)) return null;
  if (!clipAxis(origin.z, dz, 0, maxZ)) return null;

  const startT = Math.max(0, tMin) + 1e-4;
  const sx = origin.x + dx * startT;
  const sy = origin.y + dy * startT;
  const sz = origin.z + dz * startT;

  let x = Math.min(Math.max(Math.floor(sx), 0), maxX - 1);
  let y = Math.min(Math.max(Math.floor(sy), 0), maxY - 1);
  let z = Math.min(Math.max(Math.floor(sz), 0), maxZ - 1);

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;

  const tDeltaX = stepX !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = stepY !== 0 ? Math.abs(1 / dy) : Infinity;
  const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dz) : Infinity;

  let tMaxX = stepX > 0 ? (x + 1 - sx) * tDeltaX : stepX < 0 ? (sx - x) * tDeltaX : Infinity;
  let tMaxY = stepY > 0 ? (y + 1 - sy) * tDeltaY : stepY < 0 ? (sy - y) * tDeltaY : Infinity;
  let tMaxZ = stepZ > 0 ? (z + 1 - sz) * tDeltaZ : stepZ < 0 ? (sz - z) * tDeltaZ : Infinity;

  const maxSteps = maxX + maxY + maxZ + 12;
  for (let i = 0; i < maxSteps; i++) {
    if (x < 0 || y < 0 || z < 0 || x >= maxX || y >= maxY || z >= maxZ) break;
    const hit = handle.getPaletteEntryAt(x, y, z);
    if (hit) {
      return {
        x,
        y,
        z,
        itemId: hit.itemId,
        rawBlockId: hit.rawBlockId ?? hit.itemId,
        name: hit.name,
        colorHex: hit.colorHex,
        props: hit.props,
      };
    }

    if (tMaxX < tMaxY) {
      if (tMaxX < tMaxZ) {
        x += stepX;
        tMaxX += tDeltaX;
      } else {
        z += stepZ;
        tMaxZ += tDeltaZ;
      }
    } else if (tMaxY < tMaxZ) {
      y += stepY;
      tMaxY += tDeltaY;
    } else {
      z += stepZ;
      tMaxZ += tDeltaZ;
    }
  }

  return null;
}

export function buildLodestoneSunlight(
  env: ViewerEnvPreset,
  maxDim: number,
  softwareGl: boolean
) {
  const frustumSize = Math.max(40, Math.min(260, maxDim * 1.6));
  if (env === 'day') {
    return {
      direction: [0.42, 0.82, 0.38] as [number, number, number],
      color: [1.0, 0.98, 0.92] as [number, number, number],
      ambientColor: [0.56, 0.68, 0.90] as [number, number, number],
      fillColor: [0.46, 0.56, 0.72] as [number, number, number],
      rimColor: [1.0, 0.94, 0.82] as [number, number, number],
      intensity: 1.25,
      ambientIntensity: 0.72,
      fillIntensity: 0.38,
      rimIntensity: 0.32,
      horizonFalloff: 0.85,
      exposure: 1.08,
      sky: {
        zenithColor: [0.22, 0.48, 0.88] as [number, number, number],
        horizonColor: [0.76, 0.89, 1.0] as [number, number, number],
        groundColor: [0.34, 0.48, 0.24] as [number, number, number],
        sunGlowColor: [1.0, 0.94, 0.78] as [number, number, number],
        sunGlowIntensity: 0.28,
        sunGlowExponent: 8.0,
        stars: { enabled: false, density: 0, brightness: 0 },
      },
      disc: {
        size: 16,
        distance: 210,
        coreColor: [1.0, 0.99, 0.92] as [number, number, number],
        glowColor: [1.0, 0.92, 0.70] as [number, number, number],
        coreIntensity: 1.35,
        glowIntensity: 0.75,
        softness: 0.3,
      },
      fog: {
        color: [0.76, 0.88, 0.98] as [number, number, number],
        density: 0.00018,
        heightFalloff: 0.0012,
      },
      shadow: {
        enabled: !softwareGl,
        mapSize: 2048,
        bias: 0.0005,
        normalBias: 0.025,
        intensity: 0.38,
        softness: 2.2,
        frustumSize,
      },
      emissive: {
        range: 8,
        intensity: 0.65,
        tint: [1.0, 0.88, 0.66] as [number, number, number],
      },
    };
  }

  // Estudio oscuro (Datum dark CAD aesthetic)
  return {
    direction: [0.55, 0.75, 0.45] as [number, number, number],
    color: [0.98, 0.95, 0.90] as [number, number, number],
    ambientColor: [0.22, 0.24, 0.32] as [number, number, number],
    fillColor: [0.24, 0.26, 0.36] as [number, number, number],
    rimColor: [1.0, 0.64, 0.44] as [number, number, number],
    intensity: 1.15,
    ambientIntensity: 0.62,
    fillIntensity: 0.42,
    rimIntensity: 0.42,
    horizonFalloff: 0.55,
    exposure: 1.05,
    sky: {
      zenithColor: [0.025, 0.025, 0.035] as [number, number, number],
      horizonColor: [0.065, 0.065, 0.085] as [number, number, number],
      groundColor: [0.02, 0.02, 0.028] as [number, number, number],
      sunGlowColor: [0.18, 0.14, 0.12] as [number, number, number],
      sunGlowIntensity: 0.08,
      sunGlowExponent: 10.0,
      stars: { enabled: false, density: 0, brightness: 0 },
    },
    disc: {
      size: 0,
      distance: 210,
      coreColor: [0, 0, 0] as [number, number, number],
      glowColor: [0, 0, 0] as [number, number, number],
      coreIntensity: 0,
      glowIntensity: 0,
      softness: 0.25,
    },
    fog: {
      color: [0.04, 0.04, 0.055] as [number, number, number],
      density: 0.00025,
      heightFalloff: 0.001,
    },
    shadow: {
      enabled: !softwareGl,
      mapSize: 2048,
      bias: 0.0005,
      normalBias: 0.025,
      intensity: 0.45,
      softness: 2.5,
      frustumSize,
    },
    emissive: {
      range: 12,
      intensity: 1.35,
      tint: [1.0, 0.85, 0.60] as [number, number, number],
    },
  };
}

export interface DatumFlatMaterials {
  opaque: THREE.RawShaderMaterial;
  transparent: THREE.RawShaderMaterial;
  dispose: () => void;
}

interface LodestoneInternalAccess {
  renderer: THREE.WebGLRenderer;
  structureScene: THREE.Scene;
  skyScene: THREE.Scene;
  skyCamera: THREE.Camera;
  camera: THREE.Camera;
  atlasTexture: THREE.Texture;
  cameraViewMatrix: Float32Array;
  chunkMeshes: Array<THREE.Mesh>;
  transparentMaterial: THREE.Material;
  prepareCamera: (viewMatrix: Float32Array) => void;
  updateSkyUniforms: (viewMatrix: Float32Array) => void;
  positionSunDisc: (viewMatrix: Float32Array) => void;
}

/**
 * Builds crisp flat-color CAD materials for the viewer's "Planos" mode.
 * Lodestone's built-in `drawColoredStructure()` is an internal GPU picking pass (`blockPos / 256.0`)
 * that renders small/medium builds almost completely black. This samples the average color of each
 * block face tile from the atlas, preserves cutout/water transparency, and adds architectural shading.
 */
export function createDatumFlatMaterials(atlasTexture: THREE.Texture): DatumFlatMaterials {
  const vertexShader = `
    precision highp float;
    uniform mat4 projectionMatrix;
    uniform mat4 modelViewMatrix;
    uniform mat4 modelMatrix;
    attribute vec3 position;
    attribute vec2 uv;
    attribute vec4 texLimit;
    attribute vec3 color;
    attribute vec3 normal;

    varying highp vec2 vTexCoord;
    varying highp vec4 vTexLimit;
    varying highp vec3 vTintColor;
    varying highp vec3 vWorldNormal;
    varying highp vec3 vWorldPos;

    void main(void) {
      vTexCoord = uv;
      vTexLimit = texLimit;
      vTintColor = color;
      vWorldNormal = normalize(mat3(modelMatrix) * normal);
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vWorldPos = worldPos.xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const fragmentShader = `
    precision highp float;
    varying highp vec2 vTexCoord;
    varying highp vec4 vTexLimit;
    varying highp vec3 vTintColor;
    varying highp vec3 vWorldNormal;
    varying highp vec3 vWorldPos;

    uniform sampler2D atlas;
    uniform float pixelSize;
    uniform float uAmbientBoost;

    void main(void) {
      vec2 clampedUv = clamp(
        vTexCoord,
        vTexLimit.xy + vec2(0.5) * pixelSize,
        vTexLimit.zw - vec2(0.5) * pixelSize
      );
      vec4 exact = texture2D(atlas, clampedUv);
      if (exact.a < 0.05) discard;

      // Average a 3x3 grid across the face's texture tile for a clean flat block color
      vec3 sumRgb = vec3(0.0);
      float sumA = 0.0;
      for (int iy = 0; iy < 3; iy++) {
        for (int ix = 0; ix < 3; ix++) {
          vec2 t = vec2(0.22 + float(ix) * 0.28, 0.22 + float(iy) * 0.28);
          vec2 sUv = mix(vTexLimit.xy + vec2(0.5) * pixelSize, vTexLimit.zw - vec2(0.5) * pixelSize, t);
          vec4 s = texture2D(atlas, sUv);
          if (s.a > 0.15) {
            sumRgb += s.rgb;
            sumA += 1.0;
          }
        }
      }

      vec3 flatRgb = sumA > 0.0 ? (sumRgb / sumA) : exact.rgb;
      vec3 baseColor = flatRgb * vTintColor;

      // Subtle architectural CAD directional shading so every face reads crisply
      vec3 n = normalize(vWorldNormal);
      float topShade = smoothstep(-1.0, 1.0, n.y);
      float sunKey = max(dot(n, normalize(vec3(0.52, 0.78, 0.42))), 0.0);
      float shade = mix(0.72, 1.06, topShade * 0.55 + sunKey * 0.45) + uAmbientBoost;

      // Razor-subtle voxel edge bevel along the two axes perpendicular to the face normal
      vec3 fp = abs(fract(vWorldPos + 0.0005) - 0.5);
      vec3 mask = 1.0 - abs(n);
      float edgeX = fp.x * mask.x;
      float edgeY = fp.y * mask.y;
      float edgeZ = fp.z * mask.z;
      float maxEdge = max(edgeX, max(edgeY, edgeZ));
      float border = smoothstep(0.455, 0.495, maxEdge);
      shade *= mix(1.0, 0.87, border);

      vec3 finalRgb = clamp(baseColor * shade, 0.0, 1.0);
      gl_FragColor = vec4(finalRgb, exact.a);
    }
  `;

  const makeMat = (transparent: boolean) =>
    new THREE.RawShaderMaterial({
      name: transparent ? 'datum-flat-transparent' : 'datum-flat-opaque',
      vertexShader,
      fragmentShader,
      uniforms: {
        atlas: { value: atlasTexture },
        pixelSize: { value: 1 / ATLAS_SIZE },
        uAmbientBoost: { value: 0.08 },
      },
      transparent,
      depthWrite: !transparent,
      depthTest: true,
      side: transparent ? THREE.DoubleSide : THREE.FrontSide,
    });

  const opaque = makeMat(false);
  const transparent = makeMat(true);

  return {
    opaque,
    transparent,
    dispose: () => {
      opaque.dispose();
      transparent.dispose();
    },
  };
}

export function drawDatumFlatStructure(
  lodestone: unknown,
  flatMaterials: DatumFlatMaterials,
  envPreset: ViewerEnvPreset
): void {
  const internal = lodestone as LodestoneInternalAccess;
  const viewMatrix = internal.cameraViewMatrix;

  internal.prepareCamera(viewMatrix);
  internal.positionSunDisc(viewMatrix);
  internal.updateSkyUniforms(viewMatrix);

  const ambientBoost = envPreset === 'day' ? 0.16 : 0.12;
  flatMaterials.opaque.uniforms.atlas.value = internal.atlasTexture;
  flatMaterials.opaque.uniforms.uAmbientBoost.value = ambientBoost;
  flatMaterials.transparent.uniforms.atlas.value = internal.atlasTexture;
  flatMaterials.transparent.uniforms.uAmbientBoost.value = ambientBoost;

  internal.renderer.setRenderTarget(null);
  internal.renderer.clear();
  internal.renderer.render(internal.skyScene, internal.skyCamera);

  const meshes = internal.chunkMeshes;
  const savedMaterials = new Array<THREE.Material | THREE.Material[]>(meshes.length);
  for (let i = 0; i < meshes.length; i++) {
    const m = meshes[i];
    savedMaterials[i] = m.material;
    m.material =
      m.material === internal.transparentMaterial
        ? flatMaterials.transparent
        : flatMaterials.opaque;
  }

  internal.structureScene.overrideMaterial = null;
  internal.renderer.render(internal.structureScene, internal.camera);

  for (let i = 0; i < meshes.length; i++) {
    meshes[i].material = savedMaterials[i];
  }
}

