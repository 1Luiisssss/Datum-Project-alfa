import { getCubePalette } from '../components/CubeIcon';
import { getItemName, getItemStackSize, normalizeItemId } from '../data/recipes';
import type { MaterialEntry, SchematicMeta, SchematicVoxelData } from '../types/datum';

/**
 * Minimal browser-side NBT binary reader (big-endian Java format)
 * tailored for Litematica `.litematic` files.
 */
type NbtValue =
  | number
  | bigint
  | string
  | Int8Array
  | Int32Array
  | BigInt64Array
  | NbtValue[]
  | NbtCompound;

interface NbtCompound {
  [key: string]: NbtValue;
}

class BinaryReader {
  private view: DataView;
  private bytes: Uint8Array;
  private offset = 0;
  private decoder = new TextDecoder('utf-8');

  constructor(buffer: ArrayBuffer) {
    this.view = new DataView(buffer);
    this.bytes = new Uint8Array(buffer);
  }

  readByte(): number {
    const val = this.view.getInt8(this.offset);
    this.offset += 1;
    return val;
  }

  readUByte(): number {
    const val = this.view.getUint8(this.offset);
    this.offset += 1;
    return val;
  }

  readShort(): number {
    const val = this.view.getInt16(this.offset, false);
    this.offset += 2;
    return val;
  }

  readUShort(): number {
    const val = this.view.getUint16(this.offset, false);
    this.offset += 2;
    return val;
  }

  readInt(): number {
    const val = this.view.getInt32(this.offset, false);
    this.offset += 4;
    return val;
  }

  readLong(): bigint {
    const val = this.view.getBigInt64(this.offset, false);
    this.offset += 8;
    return val;
  }

  readFloat(): number {
    const val = this.view.getFloat32(this.offset, false);
    this.offset += 4;
    return val;
  }

  readDouble(): number {
    const val = this.view.getFloat64(this.offset, false);
    this.offset += 8;
    return val;
  }

  readString(): string {
    const len = this.readUShort();
    const slice = this.bytes.subarray(this.offset, this.offset + len);
    this.offset += len;
    return this.decoder.decode(slice);
  }

  readByteArray(): Int8Array {
    const len = this.readInt();
    const arr = new Int8Array(len);
    for (let i = 0; i < len; i++) arr[i] = this.readByte();
    return arr;
  }

  readIntArray(): Int32Array {
    const len = this.readInt();
    const arr = new Int32Array(len);
    for (let i = 0; i < len; i++) arr[i] = this.readInt();
    return arr;
  }

  readLongArray(): BigInt64Array {
    const len = this.readInt();
    const arr = new BigInt64Array(len);
    for (let i = 0; i < len; i++) arr[i] = this.readLong();
    return arr;
  }

  readTagPayload(tagType: number): NbtValue {
    switch (tagType) {
      case 1:
        return this.readByte();
      case 2:
        return this.readShort();
      case 3:
        return this.readInt();
      case 4:
        return this.readLong();
      case 5:
        return this.readFloat();
      case 6:
        return this.readDouble();
      case 7:
        return this.readByteArray();
      case 8:
        return this.readString();
      case 9: {
        const elemType = this.readUByte();
        const len = this.readInt();
        const list: NbtValue[] = [];
        for (let i = 0; i < len; i++) {
          list.push(this.readTagPayload(elemType));
        }
        return list;
      }
      case 10:
        return this.readCompound();
      case 11:
        return this.readIntArray();
      case 12:
        return this.readLongArray();
      default:
        throw new Error(`Etiqueta NBT desconocida: ${tagType}`);
    }
  }

  readCompound(): NbtCompound {
    const obj: NbtCompound = {};
    while (this.offset < this.bytes.length) {
      const tagType = this.readUByte();
      if (tagType === 0) break; // TAG_End
      const name = this.readString();
      obj[name] = this.readTagPayload(tagType);
    }
    return obj;
  }

  readRoot(): NbtCompound {
    const rootType = this.readUByte();
    if (rootType !== 10) {
      throw new Error('El archivo no contiene un nodo raíz NBT válido (TAG_Compound).');
    }
    this.readString(); // root tag name
    return this.readCompound();
  }
}

async function decompressGzipIfNeeded(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  const header = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  const isGzip = header.length >= 2 && header[0] === 0x1f && header[1] === 0x8b;
  if (!isGzip) return buffer;

  if (typeof DecompressionStream === 'undefined') {
    throw new Error(
      'Tu navegador no soporta descompresión GZIP nativa (DecompressionStream). Prueba Chrome, Edge o Firefox reciente.'
    );
  }

  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

const SKIP_BLOCKS = new Set([
  'air',
  'cave_air',
  'void_air',
  'water',
  'flowing_water',
  'lava',
  'flowing_lava',
  'bubble_column',
  'fire',
  'soul_fire',
  'structure_void',
  'barrier',
  'light',
]);

const DATA_VERSION_MAP: Array<[number, string]> = [
  [4671, '1.21.11'],
  [4556, '1.21.9'],
  [4440, '1.21.8'],
  [4435, '1.21.7'],
  [4430, '1.21.6'],
  [4325, '1.21.5'],
  [4189, '1.21.4'],
  [4082, '1.21.3'],
  [4080, '1.21.2'],
  [3955, '1.21.1'],
  [3953, '1.21'],
  [3839, '1.20.6'],
  [3837, '1.20.5'],
  [3700, '1.20.4'],
  [3578, '1.20.2'],
  [3465, '1.20.1'],
  [3463, '1.20'],
  [3337, '1.19.4'],
  [3120, '1.19.2'],
  [2975, '1.18.2'],
  [2730, '1.17.1'],
  [2586, '1.16.5'],
];

function formatDataVersion(dataVersion: number | undefined): string | undefined {
  if (!dataVersion || !Number.isFinite(dataVersion)) return undefined;
  const exact = DATA_VERSION_MAP.find(([dv]) => dv === dataVersion);
  if (exact) return exact[1];
  // Match nearest lower known release in the same minor family if close
  const nearest = DATA_VERSION_MAP.find(([dv]) => dataVersion > dv && dataVersion - dv <= 15);
  if (nearest) return `~${nearest[1]}`;
  return `DV ${dataVersion}`;
}

const TALL_DOUBLE_PLANTS = new Set([
  'tall_grass',
  'large_fern',
  'sunflower',
  'lilac',
  'rose_bush',
  'peony',
  'pitcher_plant',
  'small_dripleaf',
  'tall_seagrass',
]);

/** Convert placed block states (e.g. double slabs, beds, doors, tall plants, wall variants) into survival item counts. */
function mapBlockStateToItem(
  rawName: string,
  properties?: NbtCompound
): { itemId: string; multiplier: number } | null {
  const id = normalizeItemId(rawName);
  if (!id || SKIP_BLOCKS.has(id)) return null;

  if (id === 'redstone_wire') return { itemId: 'redstone', multiplier: 1 };
  if (id === 'wall_torch') return { itemId: 'torch', multiplier: 1 };
  if (id === 'redstone_wall_torch') return { itemId: 'redstone_torch', multiplier: 1 };
  if (id === 'soul_wall_torch') return { itemId: 'soul_torch', multiplier: 1 };
  if (id === 'copper_wall_torch') return { itemId: 'copper_torch', multiplier: 1 };
  if (id === 'tripwire') return { itemId: 'string', multiplier: 1 };
  if (id.endsWith('_wall_hanging_sign')) {
    return { itemId: id.replace('_wall_hanging_sign', '_hanging_sign'), multiplier: 1 };
  }
  if (id.endsWith('_wall_sign')) {
    return { itemId: id.replace('_wall_sign', '_sign'), multiplier: 1 };
  }
  if (id.endsWith('_wall_banner')) {
    return { itemId: id.replace('_wall_banner', '_banner'), multiplier: 1 };
  }
  if (id.endsWith('_wall_skull')) {
    return { itemId: id.replace('_wall_skull', '_skull'), multiplier: 1 };
  }
  if (id.endsWith('_wall_head')) {
    return { itemId: id.replace('_wall_head', '_head'), multiplier: 1 };
  }
  if (id.endsWith('_wall_fan')) {
    return { itemId: id.replace('_wall_fan', '_fan'), multiplier: 1 };
  }
  if (id === 'water_cauldron' || id === 'lava_cauldron' || id === 'powder_snow_cauldron') {
    return { itemId: 'cauldron', multiplier: 1 };
  }
  if (id === 'piston_head' || id === 'moving_piston') return null;

  // Doors, beds, and 2-block tall plants occupy 2 blocks — only count the lower half / foot
  if (
    (id.endsWith('_door') && properties?.half === 'upper') ||
    (id.endsWith('_bed') && properties?.part === 'head') ||
    (TALL_DOUBLE_PLANTS.has(id) && properties?.half === 'upper')
  ) {
    return null;
  }

  // Double slabs require 2 slab items
  if (id.endsWith('_slab') && properties?.type === 'double') {
    return { itemId: id, multiplier: 2 };
  }

  return { itemId: id, multiplier: 1 };
}

const PURE_AIR_BLOCKS = new Set([
  'air',
  'cave_air',
  'void_air',
  'structure_void',
  'barrier',
  'light',
]);

const RELEVANT_STATE_PROPS = new Set([
  'facing',
  'half',
  'type',
  'open',
  'part',
  'hinge',
  'axis',
  'shape',
  'powered',
  'lit',
  'extended',
  'level',
  'power',
  'layers',
  'face',
  'attachment',
  'hanging',
  'north',
  'south',
  'east',
  'west',
  'in_wall',
  'short',
  'mode',
  'delay',
  'orientation',
  'waterlogged',
  'candles',
  'side_chain',
  'eye',
]);

function extractVisualProps(rawProps?: NbtCompound): Record<string, string> | undefined {
  if (!rawProps || typeof rawProps !== 'object') return undefined;
  let out: Record<string, string> | undefined;
  for (const key of Object.keys(rawProps)) {
    if (!RELEVANT_STATE_PROPS.has(key)) continue;
    const val = rawProps[key];
    if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
      if (!out) out = {};
      out[key] = String(val);
    }
  }
  return out;
}

function buildVisualStateKey(rawId: string, props?: Record<string, string>): string {
  if (!props) return rawId;
  const keys = Object.keys(props).sort();
  if (keys.length === 0) return rawId;
  return `${rawId}[${keys.map((k) => `${k}=${props[k]}`).join(',')}]`;
}

/**
 * Returns a clean visual itemId (for icon/texture lookup) for placed blocks that
 * should appear in 3D (including fluids, doors, beds, piston heads, redstone wire).
 */
function mapRawBlockToVisualItemId(rawId: string): string {
  if (rawId === 'redstone_wire') return 'redstone';
  if (rawId === 'wall_torch') return 'torch';
  if (rawId === 'redstone_wall_torch') return 'redstone_torch';
  if (rawId === 'soul_wall_torch') return 'soul_torch';
  if (rawId === 'copper_wall_torch') return 'copper_torch';
  if (rawId === 'tripwire') return 'string';
  if (rawId === 'piston_head' || rawId === 'moving_piston') return 'piston';
  if (rawId === 'water_cauldron' || rawId === 'lava_cauldron' || rawId === 'powder_snow_cauldron') {
    return 'cauldron';
  }
  if (rawId.endsWith('_wall_hanging_sign')) {
    return rawId.replace('_wall_hanging_sign', '_hanging_sign');
  }
  if (rawId.endsWith('_wall_sign')) return rawId.replace('_wall_sign', '_sign');
  if (rawId.endsWith('_wall_banner')) return rawId.replace('_wall_banner', '_banner');
  if (rawId.endsWith('_wall_skull')) return rawId.replace('_wall_skull', '_skull');
  if (rawId.endsWith('_wall_head')) return rawId.replace('_wall_head', '_head');
  if (rawId.endsWith('_wall_fan')) return rawId.replace('_wall_fan', '_fan');
  if (rawId.startsWith('potted_')) return rawId.slice('potted_'.length);
  return rawId;
}

/** True ONLY for solid opaque 1x1x1 cubes so transparent/partial blocks never hide neighbors behind them. */
function isOpaqueFullBlockForCulling(rawId: string, props?: Record<string, string>): boolean {
  if (PURE_AIR_BLOCKS.has(rawId)) return false;
  if (rawId === 'water' || rawId === 'flowing_water' || rawId === 'lava' || rawId === 'flowing_lava') {
    return false;
  }
  if (rawId === 'bubble_column' || rawId === 'fire' || rawId === 'soul_fire') return false;
  if (rawId.endsWith('_slab')) return props?.type === 'double';
  if (
    rawId.includes('glass') ||
    rawId.includes('ice') ||
    rawId.includes('leaves') ||
    rawId.endsWith('_stairs') ||
    rawId.endsWith('_carpet') ||
    rawId.endsWith('_pressure_plate') ||
    rawId.endsWith('_trapdoor') ||
    rawId.endsWith('_door') ||
    rawId.endsWith('_bed') ||
    rawId.endsWith('_fence') ||
    rawId.endsWith('_fence_gate') ||
    rawId.endsWith('_wall') ||
    rawId.endsWith('_pane') ||
    rawId.endsWith('_bars') ||
    rawId.endsWith('_button') ||
    rawId.endsWith('_rail') ||
    rawId.endsWith('_sign') ||
    rawId.endsWith('_banner') ||
    rawId.endsWith('_head') ||
    rawId.endsWith('_skull') ||
    rawId.endsWith('_torch') ||
    rawId.endsWith('_candle') ||
    rawId.endsWith('_shelf') ||
    rawId.endsWith('_sapling') ||
    rawId.endsWith('_plant') ||
    rawId.endsWith('_tulip') ||
    rawId.endsWith('_fern') ||
    rawId.endsWith('_grass') ||
    rawId.endsWith('_fan') ||
    rawId.endsWith('_coral') ||
    rawId.endsWith('_chain') ||
    rawId.endsWith('_lantern') ||
    rawId === 'chain' ||
    rawId === 'lantern' ||
    rawId === 'soul_lantern' ||
    rawId === 'iron_bars' ||
    rawId === 'hopper' ||
    rawId === 'chest' ||
    rawId === 'trapped_chest' ||
    rawId === 'ender_chest' ||
    rawId === 'cauldron' ||
    rawId === 'water_cauldron' ||
    rawId === 'lava_cauldron' ||
    rawId === 'powder_snow_cauldron' ||
    rawId === 'redstone_wire' ||
    rawId === 'repeater' ||
    rawId === 'comparator' ||
    rawId === 'torch' ||
    rawId === 'lever' ||
    rawId === 'rail' ||
    rawId === 'powered_rail' ||
    rawId === 'detector_rail' ||
    rawId === 'activator_rail' ||
    rawId === 'tripwire' ||
    rawId === 'tripwire_hook' ||
    rawId === 'ladder' ||
    rawId === 'vine' ||
    rawId === 'glow_lichen' ||
    rawId === 'scaffolding' ||
    rawId === 'slime_block' ||
    rawId === 'honey_block' ||
    rawId === 'piston' ||
    rawId === 'sticky_piston' ||
    rawId === 'piston_head' ||
    rawId === 'moving_piston' ||
    rawId === 'end_rod' ||
    rawId === 'bell' ||
    rawId === 'anvil' ||
    rawId === 'chipped_anvil' ||
    rawId === 'damaged_anvil' ||
    rawId === 'enchanting_table' ||
    rawId === 'brewing_stand' ||
    rawId === 'lectern' ||
    rawId === 'grindstone' ||
    rawId === 'stonecutter' ||
    rawId === 'campfire' ||
    rawId === 'soul_campfire' ||
    rawId === 'daylight_detector' ||
    rawId === 'snow' ||
    rawId === 'cactus' ||
    rawId === 'bamboo' ||
    rawId === 'sugar_cane' ||
    rawId === 'cobweb' ||
    rawId === 'beacon' ||
    rawId === 'flower_pot' ||
    rawId === 'pointed_dripstone' ||
    rawId === 'amethyst_cluster' ||
    rawId === 'small_amethyst_bud' ||
    rawId === 'medium_amethyst_bud' ||
    rawId === 'large_amethyst_bud' ||
    rawId === 'big_dripleaf' ||
    rawId === 'small_dripleaf' ||
    rawId === 'composter' ||
    rawId === 'cake' ||
    rawId === 'turtle_egg' ||
    rawId === 'sniffer_egg' ||
    rawId === 'lightning_rod' ||
    rawId.startsWith('potted_') ||
    rawId.includes('shulker_box')
  ) {
    return false;
  }
  return true;
}

export interface ParsedSchematicResult {
  suggestedName: string;
  description: string;
  materials: MaterialEntry[];
  meta: SchematicMeta;
  voxelData?: SchematicVoxelData;
}

const MAX_RENDER_VOXELS = 120_000;
const MAX_CULL_VOLUME = 4_000_000;

interface VisualPaletteEntry {
  key: string;
  rawBlockId: string;
  itemId: string;
  props?: Record<string, string>;
  opaque: boolean;
}

interface RegionVoxelCapture {
  rMinX: number;
  rMinY: number;
  rMinZ: number;
  sx: number;
  sy: number;
  sz: number;
  /** Local palette index -> visualPalette index (-1 = air/skip) */
  grid: Int32Array;
  palette: VisualPaletteEntry[];
}

function buildVoxelDataFromCaptures(
  regionCaptures: RegionVoxelCapture[],
  minBX: number,
  minBY: number,
  minBZ: number,
  dims: { x: number; y: number; z: number },
  totalBlocks: number
): SchematicVoxelData | undefined {
  if (regionCaptures.length === 0 || dims.x <= 0 || dims.y <= 0 || dims.z <= 0) {
    return undefined;
  }

  const surfaceXs: number[] = [];
  const surfaceYs: number[] = [];
  const surfaceZs: number[] = [];
  const surfaceEntries: VisualPaletteEntry[] = [];

  for (const cap of regionCaptures) {
    const { grid, sx, sy, sz, palette } = cap;
    const offsetX = cap.rMinX - minBX;
    const offsetY = cap.rMinY - minBY;
    const offsetZ = cap.rMinZ - minBZ;
    const layerStride = sx * sz;

    const isOpaqueAt = (idx: number): boolean => {
      const p = grid[idx];
      return p >= 0 && palette[p]?.opaque === true;
    };

    for (let y = 0; y < sy; y++) {
      const yOff = y * layerStride;
      for (let z = 0; z < sz; z++) {
        const zOff = yOff + z * sx;
        for (let x = 0; x < sx; x++) {
          const idx = zOff + x;
          const localP = grid[idx];
          if (localP < 0) continue;
          const entry = palette[localP];
          if (!entry) continue;

          // Only cull a block if all 6 direct neighbors are opaque full cubes
          const hidden =
            entry.opaque &&
            x > 0 &&
            x < sx - 1 &&
            y > 0 &&
            y < sy - 1 &&
            z > 0 &&
            z < sz - 1 &&
            isOpaqueAt(idx - 1) &&
            isOpaqueAt(idx + 1) &&
            isOpaqueAt(idx - sx) &&
            isOpaqueAt(idx + sx) &&
            isOpaqueAt(idx - layerStride) &&
            isOpaqueAt(idx + layerStride);

          if (hidden) continue;

          surfaceXs.push(Math.min(65535, Math.max(0, offsetX + x)));
          surfaceYs.push(Math.min(65535, Math.max(0, offsetY + y)));
          surfaceZs.push(Math.min(65535, Math.max(0, offsetZ + z)));
          surfaceEntries.push(entry);
        }
      }
    }
  }

  if (surfaceXs.length === 0) return undefined;

  const sampled = surfaceXs.length > MAX_RENDER_VOXELS;
  const stride = sampled ? surfaceXs.length / MAX_RENDER_VOXELS : 1;
  const targetLen = sampled ? MAX_RENDER_VOXELS : surfaceXs.length;

  const globalPalette: SchematicVoxelData['palette'] = [];
  const globalPaletteMap = new Map<string, number>();
  const outXs = new Uint16Array(targetLen);
  const outYs = new Uint16Array(targetLen);
  const outZs = new Uint16Array(targetLen);
  const outP = new Uint16Array(targetLen);
  const layerCounts = new Array<number>(Math.max(1, dims.y)).fill(0);

  for (let outIdx = 0; outIdx < targetLen; outIdx++) {
    const srcIdx = sampled
      ? Math.min(surfaceXs.length - 1, Math.floor(outIdx * stride))
      : outIdx;
    const x = surfaceXs[srcIdx];
    const y = surfaceYs[srcIdx];
    const z = surfaceZs[srcIdx];
    const entry = surfaceEntries[srcIdx];

    let gp = globalPaletteMap.get(entry.key);
    if (gp === undefined) {
      gp = globalPalette.length;
      globalPaletteMap.set(entry.key, gp);
      globalPalette.push({
        itemId: entry.itemId,
        rawBlockId: entry.rawBlockId,
        name: getItemName(entry.itemId),
        colorHex: getCubePalette(entry.rawBlockId).top,
        count: 0,
        ...(entry.props ? { props: entry.props } : {}),
      });
    }
    globalPalette[gp].count += 1;
    outXs[outIdx] = x;
    outYs[outIdx] = y;
    outZs[outIdx] = z;
    outP[outIdx] = gp;
    if (y < layerCounts.length) layerCounts[y] += 1;
  }

  return {
    formatVersion: 2,
    width: dims.x,
    height: dims.y,
    depth: dims.z,
    palette: globalPalette,
    xs: outXs,
    ys: outYs,
    zs: outZs,
    paletteIdx: outP,
    layerCounts,
    totalSolidBlocks: totalBlocks,
    voxelCount: targetLen,
    sampled,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Parses a binary `.litematic` file using LitematicaBitArray spanning 64-bit longs.
 */
export async function parseLitematicFile(file: File): Promise<ParsedSchematicResult> {
  const rawBuffer = await file.arrayBuffer();
  const nbtBuffer = await decompressGzipIfNeeded(rawBuffer);
  const reader = new BinaryReader(nbtBuffer);
  const root = reader.readRoot();

  const regions = root['Regions'] as NbtCompound | undefined;
  if (!regions || typeof regions !== 'object') {
    throw new Error('No se encontró la sección "Regions" dentro del archivo .litematic.');
  }

  const metadata = (root['Metadata'] as NbtCompound | undefined) ?? {};
  const metaName = typeof metadata['Name'] === 'string' && metadata['Name'].trim()
    ? metadata['Name'].trim()
    : file.name.replace(/\.litematic$/i, '');
  const author = typeof metadata['Author'] === 'string' ? metadata['Author'].trim() : undefined;
  const desc = typeof metadata['Description'] === 'string' ? metadata['Description'].trim() : '';
  const dataVersion = typeof root['MinecraftDataVersion'] === 'number'
    ? root['MinecraftDataVersion']
    : undefined;

  const counts = new Map<string, number>();
  let totalBlocks = 0;
  let minBX = Infinity;
  let minBY = Infinity;
  let minBZ = Infinity;
  let maxBX = -Infinity;
  let maxBY = -Infinity;
  let maxBZ = -Infinity;
  const regionNames = Object.keys(regions);
  const regionCaptures: RegionVoxelCapture[] = [];

  for (const rName of regionNames) {
    const region = regions[rName] as NbtCompound;
    if (!region || typeof region !== 'object') continue;

    const size = region['Size'] as NbtCompound | undefined;
    const pos = region['Position'] as NbtCompound | undefined;
    const palette = region['BlockStatePalette'] as NbtCompound[] | undefined;
    const blockStates = region['BlockStates'] as BigInt64Array | undefined;
    if (!size || !palette || !blockStates) continue;

    const rawX = Number(size['x'] ?? 0);
    const rawY = Number(size['y'] ?? 0);
    const rawZ = Number(size['z'] ?? 0);
    const px = Number(pos?.['x'] ?? 0);
    const py = Number(pos?.['y'] ?? 0);
    const pz = Number(pos?.['z'] ?? 0);
    const sx = Math.abs(rawX);
    const sy = Math.abs(rawY);
    const sz = Math.abs(rawZ);

    // True bounding box corner math for signed Litematica region sizes
    const rMinX = rawX >= 0 ? px : px + rawX + 1;
    const rMaxX = rawX >= 0 ? px + rawX - 1 : px;
    const rMinY = rawY >= 0 ? py : py + rawY + 1;
    const rMaxY = rawY >= 0 ? py + rawY - 1 : py;
    const rMinZ = rawZ >= 0 ? pz : pz + rawZ + 1;
    const rMaxZ = rawZ >= 0 ? pz + rawZ - 1 : pz;
    if (sx > 0 && sy > 0 && sz > 0) {
      minBX = Math.min(minBX, rMinX);
      maxBX = Math.max(maxBX, rMaxX);
      minBY = Math.min(minBY, rMinY);
      maxBY = Math.max(maxBY, rMaxY);
      minBZ = Math.min(minBZ, rMinZ);
      maxBZ = Math.max(maxBZ, rMaxZ);
    }

    const volume = sx * sy * sz;
    if (volume === 0 || palette.length === 0) continue;

    const bitsPerEntry = Math.max(2, Math.ceil(Math.log2(palette.length)));
    const bpe = BigInt(bitsPerEntry);
    const mask = (1n << bpe) - 1n;

    // Pre-map survival item counts AND visual blockstate entries
    const mappedPalette = palette.map((entry) => {
      const name = typeof entry['Name'] === 'string' ? entry['Name'] : 'minecraft:air';
      const props = entry['Properties'] as NbtCompound | undefined;
      return mapBlockStateToItem(name, props);
    });

    const visualPalette: VisualPaletteEntry[] = [];
    const visualIndexByPaletteIdx = new Int32Array(palette.length).fill(-1);
    const visualKeyMap = new Map<string, number>();

    for (let pi = 0; pi < palette.length; pi++) {
      const entry = palette[pi];
      const rawName = typeof entry['Name'] === 'string' ? entry['Name'] : 'minecraft:air';
      const rawId = normalizeItemId(rawName);
      if (!rawId || PURE_AIR_BLOCKS.has(rawId)) continue;
      const props = extractVisualProps(entry['Properties'] as NbtCompound | undefined);
      const key = buildVisualStateKey(rawId, props);
      let vIdx = visualKeyMap.get(key);
      if (vIdx === undefined) {
        vIdx = visualPalette.length;
        visualKeyMap.set(key, vIdx);
        visualPalette.push({
          key,
          rawBlockId: rawId,
          itemId: mapRawBlockToVisualItemId(rawId),
          props,
          opaque: isOpaqueFullBlockForCulling(rawId, props),
        });
      }
      visualIndexByPaletteIdx[pi] = vIdx;
    }

    const safeVolume = Math.min(volume, 5_000_000);
    const canCaptureGrid = volume <= MAX_CULL_VOLUME;
    const grid = canCaptureGrid ? new Int32Array(volume).fill(-1) : null;

    for (let i = 0; i < safeVolume; i++) {
      const startBit = BigInt(i) * bpe;
      const startLongIdx = Number(startBit >> 6n);
      const endLongIdx = Number((startBit + bpe - 1n) >> 6n);
      const bitOffset = startBit & 63n;

      if (startLongIdx >= blockStates.length) break;

      const firstUnsigned = BigInt.asUintN(64, blockStates[startLongIdx]);
      let paletteIdx: number;

      if (startLongIdx === endLongIdx || endLongIdx >= blockStates.length) {
        paletteIdx = Number((firstUnsigned >> bitOffset) & mask);
      } else {
        const secondUnsigned = BigInt.asUintN(64, blockStates[endLongIdx]);
        const endOffset = 64n - bitOffset;
        paletteIdx = Number(((firstUnsigned >> bitOffset) | (secondUnsigned << endOffset)) & mask);
      }

      const mapped = mappedPalette[paletteIdx];
      if (mapped) {
        counts.set(mapped.itemId, (counts.get(mapped.itemId) ?? 0) + mapped.multiplier);
        totalBlocks += mapped.multiplier;
      }

      if (grid && paletteIdx < visualIndexByPaletteIdx.length) {
        grid[i] = visualIndexByPaletteIdx[paletteIdx];
      }
    }

    if (grid && sx > 0 && sy > 0 && sz > 0) {
      regionCaptures.push({
        rMinX,
        rMinY,
        rMinZ,
        sx,
        sy,
        sz,
        grid,
        palette: visualPalette,
      });
    }
  }

  const materials: MaterialEntry[] = Array.from(counts.entries())
    .map(([itemId, count]) => ({
      itemId,
      name: getItemName(itemId),
      count,
      stackSize: getItemStackSize(itemId),
    }))
    .sort((a, b) => b.count - a.count);

  if (materials.length === 0) {
    throw new Error('El archivo .litematic no contiene bloques sólidos para contabilizar.');
  }

  const dims =
    Number.isFinite(minBX) && Number.isFinite(maxBX)
      ? {
          x: Math.max(1, maxBX - minBX + 1),
          y: Math.max(1, maxBY - minBY + 1),
          z: Math.max(1, maxBZ - minBZ + 1),
        }
      : { x: 0, y: 0, z: 0 };

  const voxelData = buildVoxelDataFromCaptures(
    regionCaptures,
    minBX,
    minBY,
    minBZ,
    dims,
    totalBlocks
  );

  return {
    suggestedName: metaName,
    description: desc || `Importado desde ${file.name}`,
    materials,
    voxelData,
    meta: {
      fileName: file.name,
      format: 'litematic',
      mcVersion: formatDataVersion(dataVersion),
      dimensions: dims,
      regionCount: regionNames.length,
      totalBlocks,
      uniqueBlocks: materials.length,
      author,
      importedAt: new Date().toISOString(),
    },
  };
}

/** Parses a blockstate string like `minecraft:oak_stairs[facing=north,half=top]` */
function parseBlockStateString(raw: string): { rawId: string; props?: NbtCompound } {
  const bracketIdx = raw.indexOf('[');
  const namePart = bracketIdx >= 0 ? raw.slice(0, bracketIdx) : raw;
  const rawId = normalizeItemId(namePart);
  if (bracketIdx < 0 || !raw.endsWith(']')) {
    return { rawId };
  }
  const inner = raw.slice(bracketIdx + 1, -1);
  const props: NbtCompound = {};
  for (const pair of inner.split(',')) {
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const k = pair.slice(0, eq).trim();
    const v = pair.slice(eq + 1).trim();
    if (k && v) props[k] = v;
  }
  return { rawId, props };
}

/** Decodes Sponge Schematic varint-packed byte arrays. */
function decodeVarIntArray(bytes: Int8Array, expectedCount: number): Int32Array {
  const out = new Int32Array(expectedCount);
  let i = 0;
  let idx = 0;
  while (i < bytes.length && idx < expectedCount) {
    let value = 0;
    let varintLen = 0;
    while (i < bytes.length) {
      const b = bytes[i++] & 0xff;
      value |= (b & 0x7f) << (varintLen * 7);
      varintLen += 1;
      if (varintLen > 5) break;
      if ((b & 0x80) === 0) break;
    }
    out[idx++] = value;
  }
  return out;
}

/**
 * Parses Sponge Schematic `.schem` files (versions 1, 2, and 3) used by WorldEdit, Axiom & Litematica.
 */
export async function parseSpongeSchemFile(file: File): Promise<ParsedSchematicResult> {
  const rawBuffer = await file.arrayBuffer();
  const nbtBuffer = await decompressGzipIfNeeded(rawBuffer);
  const root = new BinaryReader(nbtBuffer).readRoot();

  // v3 wraps everything inside root.Schematic
  const schem = (root['Schematic'] as NbtCompound | undefined) ?? root;
  const width = Number(schem['Width'] ?? 0);
  const height = Number(schem['Height'] ?? 0);
  const length = Number(schem['Length'] ?? 0);

  if (width <= 0 || height <= 0 || length <= 0) {
    throw new Error('El archivo .schem no tiene dimensiones válidas (Width/Height/Length).');
  }

  const blocksObj = schem['Blocks'] as NbtCompound | undefined;
  const paletteObj = (blocksObj?.['Palette'] ?? schem['Palette']) as NbtCompound | undefined;
  const blockData = (blocksObj?.['Data'] ?? schem['BlockData']) as Int8Array | undefined;

  if (!paletteObj || !blockData) {
    throw new Error('El archivo .schem no contiene Palette o BlockData legibles.');
  }

  const invPalette: Array<{ rawName: string; rawId: string; props?: NbtCompound }> = [];
  for (const [stateStr, idVal] of Object.entries(paletteObj)) {
    const idNum = Number(idVal);
    if (!Number.isFinite(idNum) || idNum < 0) continue;
    const { rawId, props } = parseBlockStateString(stateStr);
    invPalette[idNum] = { rawName: stateStr, rawId, props };
  }

  const volume = width * height * length;
  const safeVolume = Math.min(volume, 5_000_000);
  const decoded = decodeVarIntArray(blockData, safeVolume);

  const counts = new Map<string, number>();
  let totalBlocks = 0;
  const visualPalette: VisualPaletteEntry[] = [];
  const visualIndexById = new Map<number, number>();
  const visualKeyMap = new Map<string, number>();

  for (let id = 0; id < invPalette.length; id++) {
    const info = invPalette[id];
    if (!info || !info.rawId || PURE_AIR_BLOCKS.has(info.rawId)) continue;
    const props = extractVisualProps(info.props);
    const key = buildVisualStateKey(info.rawId, props);
    let vIdx = visualKeyMap.get(key);
    if (vIdx === undefined) {
      vIdx = visualPalette.length;
      visualKeyMap.set(key, vIdx);
      visualPalette.push({
        key,
        rawBlockId: info.rawId,
        itemId: mapRawBlockToVisualItemId(info.rawId),
        props,
        opaque: isOpaqueFullBlockForCulling(info.rawId, props),
      });
    }
    visualIndexById.set(id, vIdx);
  }

  const grid = volume <= MAX_CULL_VOLUME ? new Int32Array(volume).fill(-1) : null;
  for (let i = 0; i < safeVolume; i++) {
    const id = decoded[i];
    const info = invPalette[id];
    if (!info) continue;
    const mapped = mapBlockStateToItem(info.rawId, info.props);
    if (mapped) {
      counts.set(mapped.itemId, (counts.get(mapped.itemId) ?? 0) + mapped.multiplier);
      totalBlocks += mapped.multiplier;
    }
    if (grid) {
      const vIdx = visualIndexById.get(id);
      if (vIdx !== undefined) grid[i] = vIdx;
    }
  }

  const materials: MaterialEntry[] = Array.from(counts.entries())
    .map(([itemId, count]) => ({
      itemId,
      name: getItemName(itemId),
      count,
      stackSize: getItemStackSize(itemId),
    }))
    .sort((a, b) => b.count - a.count);

  if (materials.length === 0) {
    throw new Error('El archivo .schem no contiene bloques sólidos.');
  }

  const dims = { x: width, y: height, z: length };
  const voxelData = grid
    ? buildVoxelDataFromCaptures(
        [{ rMinX: 0, rMinY: 0, rMinZ: 0, sx: width, sy: height, sz: length, grid, palette: visualPalette }],
        0,
        0,
        0,
        dims,
        totalBlocks
      )
    : undefined;

  const metadata = (schem['Metadata'] as NbtCompound | undefined) ?? {};
  const metaName =
    typeof metadata['Name'] === 'string' && metadata['Name'].trim()
      ? metadata['Name'].trim()
      : file.name.replace(/\.schem$/i, '');
  const dataVersion = typeof schem['DataVersion'] === 'number' ? schem['DataVersion'] : undefined;

  return {
    suggestedName: metaName,
    description: `Importado desde ${file.name} (Sponge .schem)`,
    materials,
    voxelData,
    meta: {
      fileName: file.name,
      format: 'schem',
      mcVersion: formatDataVersion(dataVersion),
      dimensions: dims,
      regionCount: 1,
      totalBlocks,
      uniqueBlocks: materials.length,
      importedAt: new Date().toISOString(),
    },
  };
}

const LEGACY_BLOCK_IDS: Record<number, string> = {
  1: 'stone',
  2: 'grass_block',
  3: 'dirt',
  4: 'cobblestone',
  5: 'oak_planks',
  6: 'oak_sapling',
  7: 'bedrock',
  8: 'water',
  9: 'water',
  10: 'lava',
  11: 'lava',
  12: 'sand',
  13: 'gravel',
  14: 'gold_ore',
  15: 'iron_ore',
  16: 'coal_ore',
  17: 'oak_log',
  18: 'oak_leaves',
  19: 'sponge',
  20: 'glass',
  21: 'lapis_ore',
  22: 'lapis_block',
  23: 'dispenser',
  24: 'sandstone',
  25: 'note_block',
  26: 'red_bed',
  27: 'powered_rail',
  28: 'detector_rail',
  29: 'sticky_piston',
  30: 'cobweb',
  33: 'piston',
  34: 'piston_head',
  35: 'white_wool',
  41: 'gold_block',
  42: 'iron_block',
  43: 'smooth_stone_slab',
  44: 'smooth_stone_slab',
  45: 'bricks',
  46: 'tnt',
  47: 'bookshelf',
  48: 'mossy_cobblestone',
  49: 'obsidian',
  50: 'torch',
  53: 'oak_stairs',
  54: 'chest',
  55: 'redstone_wire',
  56: 'diamond_ore',
  57: 'diamond_block',
  58: 'crafting_table',
  61: 'furnace',
  62: 'furnace',
  64: 'oak_door',
  65: 'ladder',
  66: 'rail',
  67: 'cobblestone_stairs',
  69: 'lever',
  70: 'stone_pressure_plate',
  71: 'iron_door',
  72: 'oak_pressure_plate',
  73: 'redstone_ore',
  75: 'redstone_torch',
  76: 'redstone_torch',
  77: 'stone_button',
  78: 'snow',
  79: 'ice',
  80: 'snow_block',
  81: 'cactus',
  82: 'clay',
  84: 'jukebox',
  85: 'oak_fence',
  86: 'pumpkin',
  87: 'netherrack',
  88: 'soul_sand',
  89: 'glowstone',
  92: 'cake',
  93: 'repeater',
  94: 'repeater',
  95: 'white_stained_glass',
  96: 'oak_trapdoor',
  98: 'stone_bricks',
  101: 'iron_bars',
  102: 'glass_pane',
  103: 'melon',
  107: 'oak_fence_gate',
  108: 'brick_stairs',
  109: 'stone_brick_stairs',
  112: 'nether_bricks',
  113: 'nether_brick_fence',
  114: 'nether_brick_stairs',
  116: 'enchanting_table',
  117: 'brewing_stand',
  118: 'cauldron',
  121: 'end_stone',
  123: 'redstone_lamp',
  124: 'redstone_lamp',
  125: 'oak_slab',
  126: 'oak_slab',
  128: 'sandstone_stairs',
  129: 'emerald_ore',
  130: 'ender_chest',
  131: 'tripwire_hook',
  133: 'emerald_block',
  134: 'spruce_stairs',
  135: 'birch_stairs',
  136: 'jungle_stairs',
  138: 'beacon',
  139: 'cobblestone_wall',
  143: 'oak_button',
  145: 'anvil',
  146: 'trapped_chest',
  147: 'light_weighted_pressure_plate',
  148: 'heavy_weighted_pressure_plate',
  149: 'comparator',
  150: 'comparator',
  151: 'daylight_detector',
  152: 'redstone_block',
  153: 'nether_quartz_ore',
  154: 'hopper',
  155: 'quartz_block',
  156: 'quartz_stairs',
  157: 'activator_rail',
  158: 'dropper',
  159: 'white_terracotta',
  160: 'white_stained_glass_pane',
  165: 'slime_block',
  167: 'iron_trapdoor',
  168: 'prismarine',
  169: 'sea_lantern',
  170: 'hay_block',
  171: 'white_carpet',
  172: 'terracotta',
  173: 'coal_block',
  174: 'packed_ice',
  179: 'red_sandstone',
  181: 'red_sandstone_slab',
  182: 'red_sandstone_slab',
  201: 'purpur_block',
  206: 'end_stone_bricks',
  208: 'dirt_path',
  213: 'magma_block',
  216: 'bone_block',
  218: 'observer',
  251: 'white_concrete',
  252: 'white_concrete_powder',
};

const LEGACY_COLORS = [
  'white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray',
  'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black',
];

function resolveLegacyBlockId(id: number, meta: number): string | null {
  if (id === 0) return null;
  if (id === 35) return `${LEGACY_COLORS[meta & 15] ?? 'white'}_wool`;
  if (id === 95) return `${LEGACY_COLORS[meta & 15] ?? 'white'}_stained_glass`;
  if (id === 159) return `${LEGACY_COLORS[meta & 15] ?? 'white'}_terracotta`;
  if (id === 160) return `${LEGACY_COLORS[meta & 15] ?? 'white'}_stained_glass_pane`;
  if (id === 171) return `${LEGACY_COLORS[meta & 15] ?? 'white'}_carpet`;
  if (id === 251) return `${LEGACY_COLORS[meta & 15] ?? 'white'}_concrete`;
  if (id === 252) return `${LEGACY_COLORS[meta & 15] ?? 'white'}_concrete_powder`;
  return LEGACY_BLOCK_IDS[id] ?? null;
}

/**
 * Parses legacy MCEdit `.schematic` files (numeric block IDs + metadata).
 */
export async function parseLegacySchematicFile(file: File): Promise<ParsedSchematicResult> {
  const rawBuffer = await file.arrayBuffer();
  const nbtBuffer = await decompressGzipIfNeeded(rawBuffer);
  const root = new BinaryReader(nbtBuffer).readRoot();

  const width = Number(root['Width'] ?? 0);
  const height = Number(root['Height'] ?? 0);
  const length = Number(root['Length'] ?? 0);
  const blocks = root['Blocks'] as Int8Array | undefined;
  const data = root['Data'] as Int8Array | undefined;
  const addBlocks = root['AddBlocks'] as Int8Array | undefined;

  if (width <= 0 || height <= 0 || length <= 0 || !blocks) {
    throw new Error('El archivo .schematic no tiene una estructura MCEdit válida.');
  }

  const volume = width * height * length;
  const safeVolume = Math.min(volume, blocks.length, 5_000_000);
  const counts = new Map<string, number>();
  let totalBlocks = 0;
  const visualPalette: VisualPaletteEntry[] = [];
  const visualKeyMap = new Map<string, number>();
  const grid = volume <= MAX_CULL_VOLUME ? new Int32Array(volume).fill(-1) : null;

  for (let i = 0; i < safeVolume; i++) {
    let blockId = blocks[i] & 0xff;
    if (addBlocks && (i >> 1) < addBlocks.length) {
      const add = addBlocks[i >> 1] & 0xff;
      blockId |= (i % 2 === 0 ? add & 0x0f : (add >> 4) & 0x0f) << 8;
    }
    const meta = data && i < data.length ? data[i] & 0x0f : 0;
    const rawId = resolveLegacyBlockId(blockId, meta);
    if (!rawId) continue;

    const mapped = mapBlockStateToItem(rawId);
    if (mapped) {
      counts.set(mapped.itemId, (counts.get(mapped.itemId) ?? 0) + mapped.multiplier);
      totalBlocks += mapped.multiplier;
    }

    if (grid) {
      let props: Record<string, string> | undefined;
      if (rawId.endsWith('_slab')) {
        props = { type: blockId === 43 || blockId === 125 || blockId === 181 ? 'double' : (meta & 8) ? 'top' : 'bottom' };
      } else if (rawId.endsWith('_stairs')) {
        const facings = ['east', 'west', 'south', 'north'];
        props = { facing: facings[meta & 3] ?? 'north', half: (meta & 4) ? 'top' : 'bottom' };
      }
      const key = buildVisualStateKey(rawId, props);
      let vIdx = visualKeyMap.get(key);
      if (vIdx === undefined) {
        vIdx = visualPalette.length;
        visualKeyMap.set(key, vIdx);
        visualPalette.push({
          key,
          rawBlockId: rawId,
          itemId: mapRawBlockToVisualItemId(rawId),
          props,
          opaque: isOpaqueFullBlockForCulling(rawId, props),
        });
      }
      grid[i] = vIdx;
    }
  }

  const materials: MaterialEntry[] = Array.from(counts.entries())
    .map(([itemId, count]) => ({
      itemId,
      name: getItemName(itemId),
      count,
      stackSize: getItemStackSize(itemId),
    }))
    .sort((a, b) => b.count - a.count);

  if (materials.length === 0) {
    throw new Error('El archivo .schematic no contiene bloques reconocibles.');
  }

  const dims = { x: width, y: height, z: length };
  const voxelData = grid
    ? buildVoxelDataFromCaptures(
        [{ rMinX: 0, rMinY: 0, rMinZ: 0, sx: width, sy: height, sz: length, grid, palette: visualPalette }],
        0,
        0,
        0,
        dims,
        totalBlocks
      )
    : undefined;

  return {
    suggestedName: file.name.replace(/\.schematic$/i, ''),
    description: `Importado desde ${file.name} (MCEdit .schematic)`,
    materials,
    voxelData,
    meta: {
      fileName: file.name,
      format: 'schematic',
      mcVersion: '1.12.2 (legacy)',
      dimensions: dims,
      regionCount: 1,
      totalBlocks,
      uniqueBlocks: materials.length,
      importedAt: new Date().toISOString(),
    },
  };
}

/** Auto-dispatches `.litematic`, Sponge `.schem`, and legacy `.schematic` files. */
export async function parseAnySchematicFile(file: File): Promise<ParsedSchematicResult> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.schem')) return parseSpongeSchemFile(file);
  if (lower.endsWith('.schematic')) return parseLegacySchematicFile(file);
  return parseLitematicFile(file);
}

/**
 * Parses Litematica exported text list (`.txt`) or CSV material list (`.csv`).
 */
export function parseMaterialListText(content: string, fileName: string): ParsedSchematicResult {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const counts = new Map<string, number>();

  for (const line of lines) {
    // Skip table borders and header lines
    if (
      line.startsWith('+') ||
      line.startsWith('=') ||
      /^(\|\s*)?(item|material|nombre)/i.test(line)
    ) {
      continue;
    }

    // Litematica ASCII table row: | Item Name | Total | Missing | Available |
    if (line.startsWith('|') && line.endsWith('|')) {
      const cols = line
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean);
      if (cols.length >= 2) {
        const name = cols[0];
        const qty = parseInt(cols[1].replace(/[.,_\s]/g, ''), 10);
        if (!Number.isNaN(qty) && qty > 0) {
          const id = normalizeItemId(name);
          counts.set(id, (counts.get(id) ?? 0) + qty);
        }
      }
      continue;
    }

    // CSV row: item,total,... or "Item Name",128,...
    const csvMatch = line.match(/^"?([^",;]+)"?\s*[,;\t]\s*"?(\d[\d._\s]*)"?/);
    if (csvMatch) {
      const rawName = csvMatch[1].trim();
      const qty = parseInt(csvMatch[2].replace(/[._\s]/g, ''), 10);
      if (!Number.isNaN(qty) && qty > 0) {
        const id = normalizeItemId(rawName);
        counts.set(id, (counts.get(id) ?? 0) + qty);
      }
    }
  }

  const materials: MaterialEntry[] = Array.from(counts.entries())
    .map(([itemId, count]) => ({
      itemId,
      name: getItemName(itemId),
      count,
      stackSize: getItemStackSize(itemId),
    }))
    .sort((a, b) => b.count - a.count);

  if (materials.length === 0) {
    throw new Error(
      'No se reconocieron filas de materiales válidas. Usa un .litematic, una tabla .txt de Litematica o un .csv con columnas "item,cantidad".'
    );
  }

  const totalBlocks = materials.reduce((acc, m) => acc + m.count, 0);
  const isCsv = fileName.toLowerCase().endsWith('.csv');

  return {
    suggestedName: fileName.replace(/\.(txt|csv)$/i, ''),
    description: `Lista importada desde ${fileName}`,
    materials,
    meta: {
      fileName,
      format: isCsv ? 'csv' : 'txt',
      totalBlocks,
      uniqueBlocks: materials.length,
      importedAt: new Date().toISOString(),
    },
  };
}
