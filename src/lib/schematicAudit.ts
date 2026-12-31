import type { SchematicVoxelData } from '../types/datum';

export type AuditSeverity = 'error' | 'warning' | 'info';

export type AuditIssueKind =
  | 'flammable_near_lava'
  | 'water_near_redstone'
  | 'gravity_unsupported'
  | 'hopper_pointing_air'
  | 'dimension_note';

export interface SchematicAuditIssue {
  id: string;
  kind: AuditIssueKind;
  severity: AuditSeverity;
  title: string;
  detail: string;
  itemId?: string;
  x?: number;
  y?: number;
  z?: number;
}

export interface SchematicAuditReport {
  issues: SchematicAuditIssue[];
  counts: {
    error: number;
    warning: number;
    info: number;
    total: number;
  };
  byKind: Record<AuditIssueKind, number>;
  elapsedMs: number;
}

const MAX_DENSE_VOLUME = 4_500_000;
const MAX_ISSUES_PER_KIND = 40;

function rawIdOf(block: { rawBlockId?: string; itemId: string }): string {
  return (block.rawBlockId || block.itemId).replace(/^minecraft:/, '').toLowerCase();
}

function isLava(id: string): boolean {
  return id === 'lava' || id === 'flowing_lava';
}

function isWater(id: string): boolean {
  return id === 'water' || id === 'flowing_water';
}

function isFlammable(id: string): boolean {
  if (
    id === 'bamboo_block' ||
    id === 'stripped_bamboo_block' ||
    id === 'bamboo_mosaic' ||
    id === 'bookshelf' ||
    id === 'hay_block' ||
    id === 'target' ||
    id === 'dried_kelp_block' ||
    id === 'scaffolding' ||
    id === 'coal_block' ||
    id === 'moss_block' ||
    id === 'moss_carpet' ||
    id === 'vine' ||
    id === 'glow_lichen' ||
    id === 'tnt' ||
    id === 'bee_nest' ||
    id === 'beehive' ||
    id === 'composter' ||
    id === 'lectern' ||
    id === 'crafting_table'
  ) {
    return true;
  }
  // Crimson / warped wood is fireproof in vanilla Minecraft
  if (id.startsWith('crimson_') || id.startsWith('warped_')) return false;
  return (
    id.endsWith('_planks') ||
    id.endsWith('_log') ||
    id.endsWith('_wood') ||
    id.endsWith('_wool') ||
    id.endsWith('_carpet') ||
    id.endsWith('_fence') ||
    id.endsWith('_fence_gate') ||
    id.endsWith('_leaves') ||
    id.endsWith('_shelf') ||
    id.endsWith('_slab') && /(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|bamboo|pale_oak)_/.test(id) ||
    id.endsWith('_stairs') && /(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|bamboo|pale_oak)_/.test(id) ||
    id.endsWith('_trapdoor') && /(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|bamboo|pale_oak)_/.test(id) ||
    id.endsWith('_door') && /(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|bamboo|pale_oak)_/.test(id)
  );
}

function isFragileRedstone(id: string): boolean {
  return (
    id === 'redstone_wire' ||
    id === 'redstone_torch' ||
    id === 'redstone_wall_torch' ||
    id === 'repeater' ||
    id === 'comparator' ||
    id === 'lever' ||
    id === 'tripwire' ||
    id === 'tripwire_hook' ||
    id === 'rail' ||
    id === 'powered_rail' ||
    id === 'detector_rail' ||
    id === 'activator_rail' ||
    id.endsWith('_button') ||
    id.endsWith('_pressure_plate')
  );
}

function isGravityBlock(id: string): boolean {
  return (
    id === 'sand' ||
    id === 'red_sand' ||
    id === 'gravel' ||
    id.endsWith('_concrete_powder') ||
    id === 'anvil' ||
    id === 'chipped_anvil' ||
    id === 'damaged_anvil' ||
    id === 'dragon_egg' ||
    id === 'suspicious_sand' ||
    id === 'suspicious_gravel'
  );
}

const ORTHO_OFFSETS: ReadonlyArray<[number, number, number]> = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

const FACING_VECTORS: Record<string, [number, number, number]> = {
  down: [0, -1, 0],
  up: [0, 1, 0],
  north: [0, 0, -1],
  south: [0, 0, 1],
  west: [-1, 0, 0],
  east: [1, 0, 0],
};

/**
 * Runs a fast local design & redstone audit over sparse voxel arrays.
 * Designed to avoid false positives: skips schematic outer boundaries for hoppers
 * and skips y === 0 for gravity blocks.
 */
export function auditSchematicVoxels(data: SchematicVoxelData | null): SchematicAuditReport {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const byKind: Record<AuditIssueKind, number> = {
    flammable_near_lava: 0,
    water_near_redstone: 0,
    gravity_unsupported: 0,
    hopper_pointing_air: 0,
    dimension_note: 0,
  };
  const issues: SchematicAuditIssue[] = [];

  if (!data || data.voxelCount === 0) {
    return {
      issues,
      counts: { error: 0, warning: 0, info: 0, total: 0 },
      byKind,
      elapsedMs: 0,
    };
  }

  const { width, height, depth, xs, ys, zs, paletteIdx, palette, voxelCount } = data;
  const volume = width * height * depth;
  const useDense = volume > 0 && volume <= MAX_DENSE_VOLUME;
  const denseGrid = useDense ? new Int32Array(volume).fill(-1) : null;
  const sparseGrid = useDense ? null : new Map<number, number>();
  const rawIds = palette.map(rawIdOf);

  const strideZ = width;
  const strideY = width * depth;
  const idxOf = (x: number, y: number, z: number) => y * strideY + z * strideZ + x;

  const getPaletteAt = (x: number, y: number, z: number): number => {
    if (x < 0 || y < 0 || z < 0 || x >= width || y >= height || z >= depth) return -2; // out of bounds
    const idx = idxOf(x, y, z);
    if (denseGrid) return denseGrid[idx];
    const hit = sparseGrid!.get(idx);
    return hit === undefined ? -1 : hit;
  };

  // Pre-classify palette entries once
  const palLava = new Uint8Array(palette.length);
  const palWater = new Uint8Array(palette.length);
  const palFlammable = new Uint8Array(palette.length);
  const palRedstone = new Uint8Array(palette.length);
  const palGravity = new Uint8Array(palette.length);
  const palHopper = new Uint8Array(palette.length);
  const palBed = new Uint8Array(palette.length);
  const palAnchor = new Uint8Array(palette.length);

  for (let p = 0; p < palette.length; p++) {
    const id = rawIds[p];
    if (isLava(id)) palLava[p] = 1;
    if (isWater(id)) palWater[p] = 1;
    if (isFlammable(id)) palFlammable[p] = 1;
    if (isFragileRedstone(id)) palRedstone[p] = 1;
    if (isGravityBlock(id)) palGravity[p] = 1;
    if (id === 'hopper') palHopper[p] = 1;
    if (id.endsWith('_bed')) palBed[p] = 1;
    if (id === 'respawn_anchor') palAnchor[p] = 1;
  }

  let waterCount = 0;
  let bedCount = 0;
  let anchorCount = 0;
  const lavaCoords: number[] = [];

  for (let i = 0; i < voxelCount; i++) {
    const x = xs[i];
    const y = ys[i];
    const z = zs[i];
    const p = paletteIdx[i];
    const flat = idxOf(x, y, z);
    if (denseGrid) denseGrid[flat] = p;
    else sparseGrid!.set(flat, p);

    if (palLava[p]) lavaCoords.push(i);
    if (palWater[p]) waterCount += 1;
    if (palBed[p]) bedCount += 1;
    if (palAnchor[p]) anchorCount += 1;
  }

  // 1. Flammable blocks within radius <= 2 of lava
  const flaggedFlammable = new Set<number>();
  for (let li = 0; li < lavaCoords.length; li++) {
    const vIdx = lavaCoords[li];
    const lx = xs[vIdx];
    const ly = ys[vIdx];
    const lz = zs[vIdx];
    for (let dy = -2; dy <= 2; dy++) {
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (dx === 0 && dy === 0 && dz === 0) continue;
          const nx = lx + dx;
          const ny = ly + dy;
          const nz = lz + dz;
          const np = getPaletteAt(nx, ny, nz);
          if (np < 0 || !palFlammable[np]) continue;
          const flat = idxOf(nx, ny, nz);
          if (flaggedFlammable.has(flat)) continue;
          flaggedFlammable.add(flat);
          byKind.flammable_near_lava += 1;
          if (byKind.flammable_near_lava <= MAX_ISSUES_PER_KIND) {
            const entry = palette[np];
            issues.push({
              id: `fire-${flat}`,
              kind: 'flammable_near_lava',
              severity: 'error',
              title: `${entry.name} cerca de lava`,
              detail: `Puede incendiarse (distancia ≤ 2 de lava en X${lx} Y${ly} Z${lz}).`,
              itemId: entry.itemId,
              x: nx,
              y: ny,
              z: nz,
            });
          }
        }
      }
    }
  }

  // 2. Fragile redstone adjacent to water, 3. Unsupported gravity blocks, 4. Hoppers pointing to air
  for (let i = 0; i < voxelCount; i++) {
    const p = paletteIdx[i];
    if (!palRedstone[p] && !palGravity[p] && !palHopper[p]) continue;
    const x = xs[i];
    const y = ys[i];
    const z = zs[i];
    const entry = palette[p];

    if (palRedstone[p]) {
      for (let o = 0; o < ORTHO_OFFSETS.length; o++) {
        const [dx, dy, dz] = ORTHO_OFFSETS[o];
        const np = getPaletteAt(x + dx, y + dy, z + dz);
        if (np >= 0 && palWater[np]) {
          byKind.water_near_redstone += 1;
          if (byKind.water_near_redstone <= MAX_ISSUES_PER_KIND) {
            issues.push({
              id: `water-rs-${i}`,
              kind: 'water_near_redstone',
              severity: 'warning',
              title: `${entry.name} junto a agua`,
              detail: 'El agua adyacente puede romper el circuito si fluye o se actualiza.',
              itemId: entry.itemId,
              x,
              y,
              z,
            });
          }
          break;
        }
      }
    }

    if (palGravity[p] && y > 0) {
      const below = getPaletteAt(x, y - 1, z);
      if (below === -1) {
        byKind.gravity_unsupported += 1;
        if (byKind.gravity_unsupported <= MAX_ISSUES_PER_KIND) {
          issues.push({
            id: `grav-${i}`,
            kind: 'gravity_unsupported',
            severity: 'warning',
            title: `${entry.name} sin soporte`,
            detail: 'Bloque con gravedad sobre aire; puede caer al actualizarse.',
            itemId: entry.itemId,
            x,
            y,
            z,
          });
        }
      }
    }

    if (palHopper[p]) {
      const facing = (entry.props?.facing || 'down').toLowerCase();
      const vec = FACING_VECTORS[facing];
      if (vec) {
        const tx = x + vec[0];
        const ty = y + vec[1];
        const tz = z + vec[2];
        // -2 means outside schematic bounding box (could connect externally) → skip
        const target = getPaletteAt(tx, ty, tz);
        if (target === -1) {
          byKind.hopper_pointing_air += 1;
          if (byKind.hopper_pointing_air <= MAX_ISSUES_PER_KIND) {
            issues.push({
              id: `hopper-${i}`,
              kind: 'hopper_pointing_air',
              severity: 'warning',
              title: `Tolva apuntando al aire (${facing})`,
              detail: 'No descarga en un cofre, tolva o contenedor dentro del schematic.',
              itemId: entry.itemId,
              x,
              y,
              z,
            });
          }
        }
      }
    }
  }

  // 5. Dimension placement notes (informational summary)
  if (waterCount > 0) {
    byKind.dimension_note += 1;
    issues.push({
      id: 'dim-water',
      kind: 'dimension_note',
      severity: 'info',
      title: `Contiene agua (${waterCount} bloque${waterCount === 1 ? '' : 's'})`,
      detail: 'No puede colocarse directamente en el Nether (se evapora); válida en Overworld/End.',
      itemId: 'water_bucket',
    });
  }
  if (bedCount > 0) {
    byKind.dimension_note += 1;
    issues.push({
      id: 'dim-bed',
      kind: 'dimension_note',
      severity: 'info',
      title: `Contiene camas (${bedCount} bloque${bedCount === 1 ? '' : 's'})`,
      detail: 'Explotan al usarlas en el Nether o el End.',
      itemId: 'red_bed',
    });
  }
  if (anchorCount > 0) {
    byKind.dimension_note += 1;
    issues.push({
      id: 'dim-anchor',
      kind: 'dimension_note',
      severity: 'info',
      title: `Nexo de reaparición (${anchorCount})`,
      detail: 'Explota al interactuar fuera del Nether.',
      itemId: 'respawn_anchor',
    });
  }

  const counts = {
    error: byKind.flammable_near_lava,
    warning: byKind.water_near_redstone + byKind.gravity_unsupported + byKind.hopper_pointing_air,
    info: byKind.dimension_note,
    total:
      byKind.flammable_near_lava +
      byKind.water_near_redstone +
      byKind.gravity_unsupported +
      byKind.hopper_pointing_air +
      byKind.dimension_note,
  };

  // Sort: errors first, then warnings, then informational notes
  const order: Record<AuditSeverity, number> = { error: 0, warning: 1, info: 2 };
  issues.sort((a, b) => order[a.severity] - order[b.severity]);

  const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { issues, counts, byKind, elapsedMs: Math.round((end - start) * 10) / 10 };
}
