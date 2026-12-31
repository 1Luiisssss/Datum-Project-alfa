/**
 * Client-side Minecraft-style top-down biome & terrain map renderer.
 * Produces crisp, pixelated map tiles reminiscent of in-game filled maps / Xaero's Minimap
 * using deterministic multi-noise driven by a user-provided seed.
 *
 * NOTE: This uses a fast JS multi-noise approximation (not Mojang/Cubiomes 1:1 parity).
 * The UI labels it clearly and links directly to Chunkbase for exact vanilla verification.
 */

export type BiomeDimension = 'Overworld' | 'Nether';

export interface BiomeInfo {
  id: string;
  label: string;
  rgb: [number, number, number];
  isLiquid?: boolean;
}

const OVERWORLD_BIOMES: Record<string, BiomeInfo> = {
  deep_ocean: { id: 'deep_ocean', label: 'Océano profundo', rgb: [24, 52, 108], isLiquid: true },
  ocean: { id: 'ocean', label: 'Océano', rgb: [38, 86, 152], isLiquid: true },
  lukewarm_ocean: { id: 'lukewarm_ocean', label: 'Océano templado', rgb: [44, 122, 162], isLiquid: true },
  frozen_ocean: { id: 'frozen_ocean', label: 'Océano helado', rgb: [122, 158, 198], isLiquid: true },
  river: { id: 'river', label: 'Río', rgb: [52, 114, 182], isLiquid: true },
  beach: { id: 'beach', label: 'Playa', rgb: [212, 196, 134] },
  snowy_beach: { id: 'snowy_beach', label: 'Playa nevada', rgb: [214, 224, 224] },
  stony_shore: { id: 'stony_shore', label: 'Costa rocosa', rgb: [132, 136, 138] },
  plains: { id: 'plains', label: 'Llanuras', rgb: [126, 174, 86] },
  sunflower_plains: { id: 'sunflower_plains', label: 'Llanura de girasoles', rgb: [148, 184, 78] },
  meadow: { id: 'meadow', label: 'Pradera', rgb: [108, 168, 96] },
  forest: { id: 'forest', label: 'Bosque', rgb: [68, 132, 58] },
  birch_forest: { id: 'birch_forest', label: 'Bosque de abedules', rgb: [102, 148, 72] },
  dark_forest: { id: 'dark_forest', label: 'Bosque oscuro', rgb: [48, 92, 42] },
  flower_forest: { id: 'flower_forest', label: 'Bosque floral', rgb: [96, 154, 74] },
  cherry_grove: { id: 'cherry_grove', label: 'Cerezal', rgb: [204, 138, 164] },
  taiga: { id: 'taiga', label: 'Taiga', rgb: [64, 112, 82] },
  old_taiga: { id: 'old_taiga', label: 'Taiga antigua', rgb: [78, 102, 72] },
  snowy_taiga: { id: 'snowy_taiga', label: 'Taiga nevada', rgb: [152, 176, 168] },
  snowy_plains: { id: 'snowy_plains', label: 'Llanuras nevadas', rgb: [218, 228, 232] },
  desert: { id: 'desert', label: 'Desierto', rgb: [218, 192, 128] },
  savanna: { id: 'savanna', label: 'Sabana', rgb: [164, 156, 78] },
  badlands: { id: 'badlands', label: 'Tierras baldías', rgb: [192, 112, 66] },
  jungle: { id: 'jungle', label: 'Jungla', rgb: [74, 148, 42] },
  swamp: { id: 'swamp', label: 'Pantano', rgb: [82, 104, 68] },
  mangrove_swamp: { id: 'mangrove_swamp', label: 'Manglar', rgb: [72, 114, 78] },
  stony_peaks: { id: 'stony_peaks', label: 'Picos rocosos', rgb: [138, 140, 144] },
  jagged_peaks: { id: 'jagged_peaks', label: 'Picos nevados', rgb: [208, 216, 222] },
};

const NETHER_BIOMES: Record<string, BiomeInfo> = {
  lava_ocean: { id: 'lava_ocean', label: 'Océano de lava', rgb: [218, 86, 22], isLiquid: true },
  nether_wastes: { id: 'nether_wastes', label: 'Yermo del Nether', rgb: [112, 48, 44] },
  crimson_forest: { id: 'crimson_forest', label: 'Bosque carmesí', rgb: [152, 34, 42] },
  warped_forest: { id: 'warped_forest', label: 'Bosque deformado', rgb: [28, 126, 118] },
  soul_sand_valley: { id: 'soul_sand_valley', label: 'Valle de almas', rgb: [78, 64, 58] },
  basalt_deltas: { id: 'basalt_deltas', label: 'Delta de basalto', rgb: [72, 70, 78] },
};

/** Converts any text or numeric seed into a deterministic 32-bit unsigned integer (Java String.hashCode style). */
export function hashSeed(seedInput: string): number {
  const trimmed = seedInput.trim();
  if (!trimmed) return 48271;
  if (/^-?\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isSafeInteger(n)) return (n ^ 0x9e3779b9) >>> 0;
  }
  let h = 0;
  for (let i = 0; i < trimmed.length; i++) {
    h = (Math.imul(31, h) + trimmed.charCodeAt(i)) | 0;
  }
  return h >>> 0;
}

function hash2D(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smoothstep(x - ix);
  const fz = smoothstep(z - iz);

  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);

  const ab = a + (b - a) * fx;
  const cd = c + (d - c) * fx;
  return (ab + (cd - ab) * fz) * 2 - 1; // [-1, 1]
}

function fbm2D(x: number, z: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, z * freq, seed + i * 1013) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return sum / norm; // approx [-1, 1]
}

export interface SampledTerrain {
  biome: BiomeInfo;
  elevation: number; // roughly [0..1]
  detail: number; // [-1..1] block-level texture variation
}

export function sampleWorldAt(
  wx: number,
  wz: number,
  dim: BiomeDimension,
  seedHash: number
): SampledTerrain {
  if (dim === 'Nether') {
    const t = fbm2D(wx / 220, wz / 220, seedHash ^ 0x1a2b3c, 3);
    const h = fbm2D(wx / 200, wz / 200, seedHash ^ 0x4d5e6f, 3);
    const lavaNoise = fbm2D(wx / 96, wz / 96, seedHash ^ 0x778899, 4);
    const detail = hash2D(Math.floor(wx), Math.floor(wz), seedHash ^ 0x55aa) * 2 - 1;

    // Lower areas become glowing lava seas
    if (lavaNoise < -0.18) {
      return { biome: NETHER_BIOMES.lava_ocean, elevation: 0.12, detail };
    }

    const elevation = 0.35 + (lavaNoise + 0.18) * 0.62;
    if (t > 0.14 && h < 0.04) {
      return { biome: NETHER_BIOMES.crimson_forest, elevation, detail };
    }
    if (t < -0.14 && h > 0.02) {
      return { biome: NETHER_BIOMES.warped_forest, elevation, detail };
    }
    if (t < -0.06 && h < -0.1) {
      return { biome: NETHER_BIOMES.soul_sand_valley, elevation, detail };
    }
    if (t > 0.06 && h > 0.12) {
      return { biome: NETHER_BIOMES.basalt_deltas, elevation: elevation + 0.15, detail };
    }
    return { biome: NETHER_BIOMES.nether_wastes, elevation, detail };
  }

  // Overworld multi-noise fields
  const warpX = fbm2D(wx / 320, wz / 320, seedHash ^ 0x1111, 2) * 38;
  const warpZ = fbm2D(wx / 320, wz / 320, seedHash ^ 0x2222, 2) * 38;
  const sx = wx + warpX;
  const sz = wz + warpZ;

  const cont = fbm2D(sx / 460, sz / 460, seedHash ^ 0xa1b2c3, 4);
  const temp = fbm2D(sx / 380, sz / 380, seedHash ^ 0xd4e5f6, 3);
  const hum = fbm2D(sx / 360, sz / 360, seedHash ^ 0x998877, 3);
  const weird = fbm2D(sx / 210, sz / 210, seedHash ^ 0x334455, 3);
  const riverField = Math.abs(fbm2D(sx / 260, sz / 260, seedHash ^ 0x667788, 3));
  const detail = hash2D(Math.floor(wx / 2), Math.floor(wz / 2), seedHash ^ 0xbeef) * 2 - 1;

  // Oceans
  if (cont < -0.18) {
    const biome =
      cont < -0.44
        ? OVERWORLD_BIOMES.deep_ocean
        : temp < -0.32
          ? OVERWORLD_BIOMES.frozen_ocean
          : temp > 0.24
            ? OVERWORLD_BIOMES.lukewarm_ocean
            : OVERWORLD_BIOMES.ocean;
    return { biome, elevation: 0.15 + (cont + 0.6) * 0.25, detail };
  }

  // Rivers cutting through inland terrain
  if (riverField < 0.032 && cont > -0.14 && cont < 0.42) {
    return { biome: OVERWORLD_BIOMES.river, elevation: 0.28, detail };
  }

  const elevation = Math.min(1, Math.max(0.3, 0.34 + (cont + 0.18) * 0.72 + Math.max(0, weird) * 0.22));

  // Coasts
  if (cont < -0.11) {
    const biome =
      temp < -0.3
        ? OVERWORLD_BIOMES.snowy_beach
        : cont < -0.15 && weird > 0.15
          ? OVERWORLD_BIOMES.stony_shore
          : OVERWORLD_BIOMES.beach;
    return { biome, elevation: 0.32, detail };
  }

  // High peaks
  if (elevation > 0.8) {
    const biome = temp < 0.05 ? OVERWORLD_BIOMES.jagged_peaks : OVERWORLD_BIOMES.stony_peaks;
    return { biome, elevation, detail };
  }

  // Climate biome selection
  if (temp < -0.28) {
    if (hum > 0.14) return { biome: OVERWORLD_BIOMES.snowy_taiga, elevation, detail };
    return { biome: OVERWORLD_BIOMES.snowy_plains, elevation, detail };
  }

  if (temp < -0.02) {
    if (hum > 0.22) return { biome: OVERWORLD_BIOMES.old_taiga, elevation, detail };
    if (hum > -0.05) return { biome: OVERWORLD_BIOMES.taiga, elevation, detail };
    if (elevation > 0.62 && weird > 0.15) return { biome: OVERWORLD_BIOMES.cherry_grove, elevation, detail };
    return { biome: OVERWORLD_BIOMES.meadow, elevation, detail };
  }

  if (temp < 0.26) {
    if (hum > 0.34) return { biome: OVERWORLD_BIOMES.dark_forest, elevation, detail };
    if (hum > 0.18) return { biome: OVERWORLD_BIOMES.birch_forest, elevation, detail };
    if (hum > 0.02) {
      return {
        biome: weird > 0.2 ? OVERWORLD_BIOMES.flower_forest : OVERWORLD_BIOMES.forest,
        elevation,
        detail,
      };
    }
    if (cont < 0.05 && hum < -0.12) {
      return {
        biome: weird > 0.08 ? OVERWORLD_BIOMES.mangrove_swamp : OVERWORLD_BIOMES.swamp,
        elevation,
        detail,
      };
    }
    return {
      biome: weird > 0.18 ? OVERWORLD_BIOMES.sunflower_plains : OVERWORLD_BIOMES.plains,
      elevation,
      detail,
    };
  }

  // Warm / hot climates
  if (hum > 0.2) return { biome: OVERWORLD_BIOMES.jungle, elevation, detail };
  if (hum > -0.04) return { biome: OVERWORLD_BIOMES.savanna, elevation, detail };
  if (weird > 0.16 && elevation > 0.48) return { biome: OVERWORLD_BIOMES.badlands, elevation, detail };
  return { biome: OVERWORLD_BIOMES.desert, elevation, detail };
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

/**
 * Renders the pixel-crisp Minecraft-style map onto an ImageData buffer with
 * authentic top-left relief shading (like in-game filled maps) and subtle block dithering.
 */
export function renderBiomeImageData(
  ctx: CanvasRenderingContext2D,
  resolution: number,
  centerX: number,
  centerZ: number,
  halfBlocks: number,
  dim: BiomeDimension,
  seedHash: number
): ImageData {
  const img = ctx.createImageData(resolution, resolution);
  const data = img.data;
  const step = (halfBlocks * 2) / resolution;
  const startX = centerX - halfBlocks;
  const startZ = centerZ - halfBlocks;

  const prevRowElev = new Float32Array(resolution);

  for (let py = 0; py < resolution; py++) {
    const wz = startZ + (py + 0.5) * step;
    let prevXElev = 0;

    for (let px = 0; px < resolution; px++) {
      const wx = startX + (px + 0.5) * step;
      const sample = sampleWorldAt(wx, wz, dim, seedHash);

      let [r, g, b] = sample.biome.rgb;

      if (sample.biome.isLiquid) {
        if (dim === 'Nether') {
          // Glowing lava veins / crust speckles
          const vein = sample.detail;
          if (vein > 0.58) {
            r = 252;
            g = 166;
            b = 48;
          } else if (vein < -0.58) {
            r = 168;
            g = 48;
            b = 14;
          } else {
            r += vein * 18;
            g += vein * 14;
          }
        } else {
          // Crisp water depth shimmer
          const wave = sample.detail * 7;
          r += wave;
          g += wave;
          b += wave * 1.1;
        }
      } else {
        // Minecraft-style NW hillshading using neighbor elevation deltas
        const elevN = py > 0 ? prevRowElev[px] : sample.elevation;
        const elevW = px > 0 ? prevXElev : sample.elevation;
        const slope = (sample.elevation - elevN) * 3.8 + (sample.elevation - elevW) * 2.4;
        const shade = Math.max(-28, Math.min(28, slope * 64));

        // Subtle pixel block speckle (tree canopies / sand / basalt grain)
        const grainAmt =
          sample.biome.id === 'dark_forest' ||
          sample.biome.id === 'forest' ||
          sample.biome.id === 'jungle' ||
          sample.biome.id === 'crimson_forest' ||
          sample.biome.id === 'warped_forest' ||
          sample.biome.id === 'basalt_deltas'
            ? 14
            : 7;
        const grain = sample.detail * grainAmt;

        // Occasional bright glowstone/wart/flower flecks for authenticity
        let fleck = 0;
        if (sample.biome.id === 'crimson_forest' && sample.detail > 0.88) {
          r = 232;
          g = 128;
          b = 42;
        } else if (sample.biome.id === 'warped_forest' && sample.detail > 0.89) {
          r = 104;
          g = 216;
          b = 198;
        } else if (sample.biome.id === 'basalt_deltas' && sample.detail < -0.88) {
          r = 224;
          g = 106;
          b = 26;
        } else if (sample.biome.id === 'flower_forest' && sample.detail > 0.86) {
          r = 232;
          g = 212;
          b = 98;
        } else if (sample.biome.id === 'badlands') {
          // Terracotta horizontal strata bands
          const band = Math.floor(sample.elevation * 26) % 4;
          if (band === 1) {
            r += 18;
            g -= 8;
            b -= 12;
          } else if (band === 2) {
            r -= 24;
            g -= 18;
            b -= 14;
          }
          fleck = grain;
        } else {
          fleck = grain;
        }

        r += shade + fleck;
        g += shade + fleck;
        b += shade + fleck;
      }

      prevRowElev[px] = sample.elevation;
      prevXElev = sample.elevation;

      const idx = (py * resolution + px) * 4;
      data[idx] = clampByte(r);
      data[idx + 1] = clampByte(g);
      data[idx + 2] = clampByte(b);
      data[idx + 3] = 255;
    }
  }

  return img;
}
