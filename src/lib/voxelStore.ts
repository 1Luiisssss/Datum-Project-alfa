import type { SchematicVoxelData } from '../types/datum';

const DB_NAME = 'datum_voxels_v1';
const DB_VERSION = 1;
const STORE_NAME = 'schematics';

interface StoredVoxelRecord {
  projectId: string;
  data: SchematicVoxelData;
}

function openVoxelDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no está disponible en este navegador.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'projectId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('No se pudo abrir la caché 3D.'));
  });
}

export async function saveProjectVoxels(
  projectId: string,
  data: SchematicVoxelData
): Promise<void> {
  try {
    const db = await openVoxelDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: StoredVoxelRecord = { projectId, data };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Error al guardar geometría 3D.'));
    });
    db.close();
  } catch {
    // Gracefully skip caching if IndexedDB quota or private browsing blocks writes.
  }
}

export async function loadProjectVoxels(
  projectId: string
): Promise<SchematicVoxelData | null> {
  try {
    const db = await openVoxelDb();
    const record = await new Promise<StoredVoxelRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(projectId);
      req.onsuccess = () => resolve(req.result as StoredVoxelRecord | undefined);
      req.onerror = () => reject(req.error ?? new Error('Error al leer geometría 3D.'));
    });
    db.close();
    if (!record?.data) return null;
    const d = record.data;
    // Ensure typed arrays remain intact after structured clone
    return {
      ...d,
      xs: d.xs instanceof Uint16Array ? d.xs : new Uint16Array(d.xs),
      ys: d.ys instanceof Uint16Array ? d.ys : new Uint16Array(d.ys),
      zs: d.zs instanceof Uint16Array ? d.zs : new Uint16Array(d.zs),
      paletteIdx: d.paletteIdx instanceof Uint16Array ? d.paletteIdx : new Uint16Array(d.paletteIdx),
    };
  } catch {
    return null;
  }
}

export async function deleteProjectVoxels(projectId: string): Promise<void> {
  try {
    const db = await openVoxelDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(projectId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Error al eliminar geometría 3D.'));
    });
    db.close();
  } catch {
    // ignore cleanup failures
  }
}

/**
 * Generates a compact technical demo iron-farm / storage module voxel model
 * so users without a local `.litematic` handy can immediately inspect the 3D layer viewer.
 */
export function buildSamplePreviewVoxels(): SchematicVoxelData {
  const width = 17;
  const height = 13;
  const depth = 17;

  interface SampleDef {
    itemId: string;
    rawBlockId: string;
    name: string;
    colorHex: string;
    props?: Record<string, string>;
  }

  const paletteDef: SampleDef[] = [
    { itemId: 'deepslate_bricks', rawBlockId: 'deepslate_bricks', name: 'Ladrillos de pizarra profunda', colorHex: '#4f535d' },
    { itemId: 'smooth_stone', rawBlockId: 'smooth_stone', name: 'Piedra lisa', colorHex: '#a3a6a8' },
    { itemId: 'tinted_glass', rawBlockId: 'tinted_glass', name: 'Cristal tintado', colorHex: '#6a5b7a' },
    { itemId: 'iron_block', rawBlockId: 'iron_block', name: 'Bloque de hierro', colorHex: '#dfe3ea' },
    { itemId: 'hopper', rawBlockId: 'hopper', name: 'Tolva', colorHex: '#464a52', props: { facing: 'north' } },
    { itemId: 'chest', rawBlockId: 'chest', name: 'Cofre', colorHex: '#b98241', props: { facing: 'south' } },
    { itemId: 'redstone_block', rawBlockId: 'redstone_block', name: 'Bloque de redstone', colorHex: '#d93824' },
    { itemId: 'copper_bulb', rawBlockId: 'copper_bulb', name: 'Bombilla de cobre', colorHex: '#e39649', props: { lit: 'true' } },
    { itemId: 'observer', rawBlockId: 'observer', name: 'Observador', colorHex: '#7e828b', props: { facing: 'south' } },
    { itemId: 'smooth_stone_slab', rawBlockId: 'smooth_stone_slab', name: 'Losa de piedra lisa', colorHex: '#a3a6a8', props: { type: 'bottom' } },
    { itemId: 'deepslate_brick_stairs', rawBlockId: 'deepslate_brick_stairs', name: 'Escaleras de pizarra', colorHex: '#4f535d', props: { facing: 'south', half: 'bottom' } },
    { itemId: 'water', rawBlockId: 'water', name: 'Agua', colorHex: '#3f76e4', props: { level: '0' } },
    { itemId: 'redstone_wire', rawBlockId: 'redstone_wire', name: 'Redstone', colorHex: '#e02c1c', props: { power: '15' } },
    { itemId: 'repeater', rawBlockId: 'repeater', name: 'Repetidor', colorHex: '#9d9fa3', props: { facing: 'north', powered: 'true' } },
    { itemId: 'torch', rawBlockId: 'torch', name: 'Antorcha', colorHex: '#ffd166' },
    { itemId: 'oak_planks', rawBlockId: 'oak_planks', name: 'Tablones de roble', colorHex: '#a2834e' },
    { itemId: 'red_bed', rawBlockId: 'red_bed', name: 'Cama roja', colorHex: '#c0392b', props: { facing: 'north', part: 'foot' } },
    { itemId: 'red_bed', rawBlockId: 'red_bed', name: 'Cama roja', colorHex: '#c0392b', props: { facing: 'north', part: 'head' } },
  ];

  const counts = new Array<number>(paletteDef.length).fill(0);
  const layerCounts = new Array<number>(height).fill(0);
  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];
  const pIdx: number[] = [];

  const push = (x: number, y: number, z: number, p: number) => {
    xs.push(x);
    ys.push(y);
    zs.push(z);
    pIdx.push(p);
    counts[p] += 1;
    layerCounts[y] += 1;
  };

  for (let y = 0; y < height; y++) {
    for (let z = 0; z < depth; z++) {
      for (let x = 0; x < width; x++) {
        const edgeX = x === 0 || x === width - 1;
        const edgeZ = z === 0 || z === depth - 1;
        const corner = edgeX && edgeZ;

        if (y === 0) {
          if (x >= 1 && x <= width - 2 && z >= 1 && z <= depth - 2) {
            push(x, y, z, corner ? 0 : (x + z) % 2 === 0 ? 0 : 1);
          }
          continue;
        }
        // Collection chests, hoppers, oak deck, beds & front stairs
        if (y === 1) {
          if (z === 1 && x >= 5 && x <= 11) {
            push(x, y, z, x % 2 === 0 ? 5 : 4);
          } else if (x >= 3 && x <= 13 && z >= 3 && z <= 13) {
            if (x === 8 && z >= 2 && z <= 12) push(x, y, z, 4);
            else if (z === 8 && x >= 3 && x <= 13) push(x, y, z, 4);
            else if (z === 13 && x >= 6 && x <= 10) push(x, y, z, 10);
          }
          if (x === 4 && z === 5) push(x, y, z, 16);
          if (x === 4 && z === 4) push(x, y, z, 17);
          if (x === 12 && z === 5) push(x, y, z, 16);
          if (x === 12 && z === 4) push(x, y, z, 17);
          if (corner) push(x, y, z, 0);
          continue;
        }
        // Redstone timing deck with real wire, repeaters, and torches
        if (y === 2) {
          if (x >= 2 && x <= 14 && z >= 2 && z <= 14) {
            if ((x === 2 || x === 14 || z === 2 || z === 14) && (x + z) % 2 === 0) {
              push(x, y, z, 7);
            } else if (x >= 6 && x <= 10 && z >= 6 && z <= 10 && (x === 6 || x === 10 || z === 6 || z === 10)) {
              push(x, y, z, 12);
            } else if (x === 8 && z === 8) {
              push(x, y, z, 8);
            } else if (x === 8 && z === 5) {
              push(x, y, z, 13);
            } else if ((x === 5 || x === 11) && (z === 5 || z === 11)) {
              push(x, y, z, 14);
            } else if (x === 5 || x === 11) {
              if (z >= 6 && z <= 10) push(x, y, z, 15);
            }
          }
          if (corner) push(x, y, z, 0);
          continue;
        }
        // Support pillars & tinted glass chamber + water channel
        if (y >= 3 && y <= 8) {
          if ((x === 2 || x === 14) && (z === 2 || z === 14)) {
            push(x, y, z, y % 3 === 0 ? 3 : 0);
          } else if (
            (x >= 3 && x <= 13 && (z === 3 || z === 13)) ||
            (z >= 3 && z <= 13 && (x === 3 || x === 13))
          ) {
            if (y === 3 || y === 8) push(x, y, z, 1);
            else if ((x + z + y) % 3 !== 0 || x === 3 || x === 13) push(x, y, z, 2);
          }
          // Inner spawning ring + water flushing platform
          if (y === 5 && x >= 5 && x <= 11 && z >= 5 && z <= 11) {
            if (x === 5 || x === 11 || z === 5 || z === 11) push(x, y, z, 3);
            else if (x >= 6 && x <= 10 && z >= 6 && z <= 10) push(x, y, z, 11);
          }
          continue;
        }
        // Upper copper bulb cap & slabs
        if (y === 9) {
          if (x >= 2 && x <= 14 && z >= 2 && z <= 14) {
            if (x === 2 || x === 14 || z === 2 || z === 14) push(x, y, z, 9);
            else if ((x === 5 || x === 11) && (z === 5 || z === 11)) push(x, y, z, 7);
          }
          continue;
        }
        if (y === 10) {
          if (x >= 4 && x <= 12 && z >= 4 && z <= 12 && (x === 4 || x === 12 || z === 4 || z === 12)) {
            push(x, y, z, 1);
          } else if (x >= 6 && x <= 10 && z >= 6 && z <= 10 && (x + z) % 2 === 0) {
            push(x, y, z, 8);
          }
          continue;
        }
        if (y === 11) {
          if (x >= 6 && x <= 10 && z >= 6 && z <= 10) {
            push(x, y, z, x === 8 && z === 8 ? 6 : 3);
          }
          continue;
        }
        if (y === 12 && x >= 7 && x <= 9 && z >= 7 && z <= 9) {
          push(x, y, z, x === 8 && z === 8 ? 7 : 9);
        }
      }
    }
  }

  return {
    width,
    height,
    depth,
    palette: paletteDef.map((p, idx) => ({ ...p, count: counts[idx] })),
    xs: new Uint16Array(xs),
    ys: new Uint16Array(ys),
    zs: new Uint16Array(zs),
    paletteIdx: new Uint16Array(pIdx),
    layerCounts,
    totalSolidBlocks: xs.length,
    voxelCount: xs.length,
    sampled: false,
    formatVersion: 2,
    updatedAt: new Date().toISOString(),
  };
}
