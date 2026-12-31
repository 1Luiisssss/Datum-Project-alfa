export type ModLoader = 'fabric' | 'neoforge' | 'forge' | 'quilt';

export interface ModrinthGameVersion {
  version: string;
  version_type: 'release' | 'snapshot' | 'alpha' | 'beta';
  major: boolean;
}

export interface ModrinthSearchHit {
  project_id: string;
  slug: string;
  title: string;
  description: string;
  icon_url?: string;
  categories?: string[];
  author?: string;
  downloads?: number;
  follows?: number;
  latest_version?: string;
  versions?: string[];
}

export interface ModrinthDependency {
  version_id?: string | null;
  project_id?: string | null;
  file_name?: string | null;
  dependency_type: 'required' | 'optional' | 'incompatible' | 'embedded';
}

export interface ModrinthVersionFile {
  hashes: {
    sha1: string;
    sha512: string;
  };
  url: string;
  filename: string;
  primary: boolean;
  size: number;
}

export interface ModrinthProjectVersion {
  id: string;
  name: string;
  version_number: string;
  version_type: 'release' | 'beta' | 'alpha';
  date_published: string;
  game_versions: string[];
  loaders: string[];
  dependencies?: ModrinthDependency[];
  files?: ModrinthVersionFile[];
}

export type ModEnvSupport = 'required' | 'optional' | 'unsupported';

export interface CanaryResolvedFile {
  filename: string;
  url: string;
  size: number;
  sha1: string;
  sha512: string;
}

export type ModCheckStatus =
  | 'idle'
  | 'checking'
  | 'compatible'
  | 'prerelease'
  | 'missing'
  | 'not_found'
  | 'error';

export interface CanaryModEntry {
  id: string;
  query: string; // slug, Modrinth id, or guessed name from jar
  slug?: string;
  title: string;
  required: boolean;
  iconUrl?: string;
  /** Original .jar filename when imported from disk/folder */
  fileName?: string;
  /** Lowercase hex SHA-1 digest of the imported .jar */
  sha1?: string;
  /** Installed version number detected via Modrinth hash API */
  currentVersion?: string;
  /** True when the entry was resolved by exact SHA-1 match */
  hashMatched?: boolean;
}

export interface CanaryCheckResult {
  status: ModCheckStatus;
  projectId?: string;
  matchedSlug?: string;
  matchedTitle?: string;
  matchedVersion?: string;
  matchedVersionId?: string;
  matchedVersionType?: 'release' | 'beta' | 'alpha';
  latestAvailableMcVersions?: string[];
  dependencies?: ModrinthDependency[];
  file?: CanaryResolvedFile;
  clientSide?: ModEnvSupport;
  serverSide?: ModEnvSupport;
  iconUrl?: string;
  url?: string;
  message?: string;
  checkedAt?: string;
  /** True when target version was resolved via Modrinth SHA-1 update API */
  hashVerified?: boolean;
}

export interface ModrinthProjectSummary {
  id: string;
  slug: string;
  title: string;
  description?: string;
  icon_url?: string;
  client_side?: ModEnvSupport;
  server_side?: ModEnvSupport;
}

export type ModEnvBucket = 'server_only' | 'client_only' | 'both' | 'unknown';

export interface ModPerfProfile {
  role: 'tps_opt' | 'fps_opt' | 'diag' | 'tech' | 'utility' | 'content';
  label: string;
  /** Relative estimated load: negative reduces load, positive adds load */
  impactScore: number;
  note: string;
}

export interface ModrinthVersionByHash extends ModrinthProjectVersion {
  project_id: string;
}

const API_BASE = 'https://api.modrinth.com/v2';

export async function fetchMcReleaseVersions(): Promise<string[]> {
  const res = await fetch(`${API_BASE}/tag/game_version`);
  if (!res.ok) {
    throw new Error(`No se pudo consultar versiones en Modrinth (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as ModrinthGameVersion[];
  return data
    .filter((v) => v.version_type === 'release')
    .slice(0, 35)
    .map((v) => v.version);
}

export interface ModrinthSearchOptions {
  loader?: ModLoader;
  limit?: number;
  signal?: AbortSignal;
}

export async function searchModrinthMods(
  query: string,
  options: ModrinthSearchOptions = {}
): Promise<ModrinthSearchHit[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const facets: string[][] = [['project_type:mod']];
  if (options.loader) {
    facets.push([`categories:${options.loader}`]);
  }
  const params = new URLSearchParams({
    query: trimmed,
    limit: String(options.limit ?? 10),
    facets: JSON.stringify(facets),
  });
  const res = await fetch(`${API_BASE}/search?${params.toString()}`, {
    signal: options.signal,
  });
  if (!res.ok) {
    throw new Error(`Error al buscar en Modrinth (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as { hits?: ModrinthSearchHit[] };
  return data.hits ?? [];
}

export function formatCompactDownloads(downloads?: number): string {
  if (!downloads || downloads <= 0) return '';
  if (downloads >= 1_000_000) return `${(downloads / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (downloads >= 1_000) return `${(downloads / 1_000).toFixed(downloads >= 10_000 ? 0 : 1).replace(/\.0$/, '')}k`;
  return String(downloads);
}

async function resolveProjectSlug(entry: CanaryModEntry): Promise<{
  id?: string;
  slug: string;
  title: string;
  iconUrl?: string;
  clientSide?: ModEnvSupport;
  serverSide?: ModEnvSupport;
} | null> {
  const candidate = (entry.slug || entry.query).trim().toLowerCase();
  if (!candidate) return null;

  // Try direct project lookup first (works for exact slugs / IDs)
  const direct = await fetch(`${API_BASE}/project/${encodeURIComponent(candidate)}`);
  if (direct.ok) {
    const json = (await direct.json()) as {
      id: string;
      slug: string;
      title: string;
      icon_url?: string;
      client_side?: ModEnvSupport;
      server_side?: ModEnvSupport;
    };
    return {
      id: json.id,
      slug: json.slug,
      title: json.title,
      iconUrl: json.icon_url,
      clientSide: json.client_side,
      serverSide: json.server_side,
    };
  }

  // Fallback to search API for free-text names or guessed jar slugs
  const hits = await searchModrinthMods(entry.query);
  if (hits.length === 0) return null;
  return {
    id: hits[0].project_id,
    slug: hits[0].slug,
    title: hits[0].title,
    iconUrl: hits[0].icon_url,
  };
}

export async function fetchModrinthProjectsByIds(
  ids: string[]
): Promise<ModrinthProjectSummary[]> {
  const unique = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
  if (unique.length === 0) return [];
  const results: ModrinthProjectSummary[] = [];
  const CHUNK = 100;
  for (let i = 0; i < unique.length; i += CHUNK) {
    const slice = unique.slice(i, i + CHUNK);
    const res = await fetch(
      `${API_BASE}/projects?ids=${encodeURIComponent(JSON.stringify(slice))}`
    );
    if (!res.ok) continue;
    const data = (await res.json()) as ModrinthProjectSummary[];
    if (Array.isArray(data)) results.push(...data);
  }
  return results;
}

export async function fetchLatestLoaderVersion(
  loader: ModLoader,
  mcVersion: string
): Promise<string | null> {
  try {
    if (loader === 'fabric') {
      const res = await fetch(
        `https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mcVersion)}`
      );
      if (res.ok) {
        const list = (await res.json()) as Array<{ loader?: { version?: string; stable?: boolean } }>;
        const stable = list.find((item) => item.loader?.stable)?.loader?.version;
        return stable ?? list[0]?.loader?.version ?? null;
      }
    }
    if (loader === 'quilt') {
      const res = await fetch(
        `https://meta.quiltmc.org/v3/versions/loader/${encodeURIComponent(mcVersion)}`
      );
      if (res.ok) {
        const list = (await res.json()) as Array<{ loader?: { version?: string } }>;
        return list[0]?.loader?.version ?? null;
      }
    }
  } catch {
    // Fallback gracefully; user can type loader version manually in export dialog.
  }
  return null;
}

export async function checkModCompatibility(
  entry: CanaryModEntry,
  targetVersion: string,
  loader: ModLoader
): Promise<CanaryCheckResult> {
  try {
    const resolved = await resolveProjectSlug(entry);
    if (!resolved) {
      return {
        status: 'not_found',
        message: 'No se encontró en Modrinth. Prueba con su slug exacto.',
        checkedAt: new Date().toISOString(),
      };
    }

    const params = new URLSearchParams({
      loaders: JSON.stringify([loader]),
      game_versions: JSON.stringify([targetVersion]),
    });

    const verRes = await fetch(
      `${API_BASE}/project/${encodeURIComponent(resolved.slug)}/version?${params.toString()}`
    );
    if (!verRes.ok) {
      return {
        status: 'error',
        projectId: resolved.id,
        matchedSlug: resolved.slug,
        matchedTitle: resolved.title,
        iconUrl: resolved.iconUrl,
        clientSide: resolved.clientSide,
        serverSide: resolved.serverSide,
        url: `https://modrinth.com/mod/${resolved.slug}`,
        message: `HTTP ${verRes.status} al consultar versiones.`,
        checkedAt: new Date().toISOString(),
      };
    }

    const versions = (await verRes.json()) as ModrinthProjectVersion[];
    if (versions.length > 0) {
      const stable = versions.find((v) => v.version_type === 'release');
      const best = stable ?? versions[0];
      const primaryFile = best.files?.find((f) => f.primary) ?? best.files?.[0];
      const file: CanaryResolvedFile | undefined =
        primaryFile?.hashes?.sha1 && primaryFile?.hashes?.sha512 && primaryFile.url
          ? {
              filename: primaryFile.filename,
              url: primaryFile.url,
              size: primaryFile.size,
              sha1: primaryFile.hashes.sha1,
              sha512: primaryFile.hashes.sha512,
            }
          : undefined;

      return {
        status: best.version_type === 'release' ? 'compatible' : 'prerelease',
        projectId: resolved.id,
        matchedSlug: resolved.slug,
        matchedTitle: resolved.title,
        matchedVersion: best.version_number,
        matchedVersionId: best.id,
        matchedVersionType: best.version_type,
        dependencies: Array.isArray(best.dependencies) ? best.dependencies : [],
        file,
        clientSide: resolved.clientSide,
        serverSide: resolved.serverSide,
        iconUrl: resolved.iconUrl,
        url: `https://modrinth.com/mod/${resolved.slug}/version/${best.id}`,
        message:
          best.version_type === 'release'
            ? `Listo para ${targetVersion} (${loader}).`
            : `Solo disponible en ${best.version_type} para ${targetVersion}.`,
        checkedAt: new Date().toISOString(),
      };
    }

    // Fetch latest versions for the same loader to show where the mod currently stands.
    const latestParams = new URLSearchParams({
      loaders: JSON.stringify([loader]),
    });
    let latestMcVersions: string[] = [];
    const latestRes = await fetch(
      `${API_BASE}/project/${encodeURIComponent(resolved.slug)}/version?${latestParams.toString()}`
    );
    if (latestRes.ok) {
      const all = (await latestRes.json()) as ModrinthProjectVersion[];
      const seen = new Set<string>();
      for (const v of all.slice(0, 12)) {
        for (const gv of v.game_versions) {
          seen.add(gv);
          if (seen.size >= 3) break;
        }
        if (seen.size >= 3) break;
      }
      latestMcVersions = Array.from(seen);
    }

    return {
      status: 'missing',
      projectId: resolved.id,
      matchedSlug: resolved.slug,
      matchedTitle: resolved.title,
      latestAvailableMcVersions: latestMcVersions,
      clientSide: resolved.clientSide,
      serverSide: resolved.serverSide,
      iconUrl: resolved.iconUrl,
      url: `https://modrinth.com/mod/${resolved.slug}`,
      message:
        latestMcVersions.length > 0
          ? `Aún sin versión para ${targetVersion}. Últimas: ${latestMcVersions.join(', ')}.`
          : `Sin versiones publicadas para ${loader} en ${targetVersion}.`,
      checkedAt: new Date().toISOString(),
    };
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Error de red al consultar Modrinth.',
      checkedAt: new Date().toISOString(),
    };
  }
}

export function guessSlugFromJarName(filename: string): string {
  const withoutExt = filename.replace(/\.jar$/i, '');
  // Strip common loader + version suffixes like "-fabric-mc1.21.4-0.15.0" or "+1.21.1"
  const cleaned = withoutExt
    .replace(/([+\-_](fabric|neoforge|forge|quilt|mc)[^a-z0-9]*.*$)/i, '')
    .replace(/[\-_]\d+\.\d+.*$/, '')
    .replace(/_/g, '-')
    .replace(/[^a-z0-9\-]/gi, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
  return cleaned || withoutExt.toLowerCase();
}

export const TECHNICAL_SERVER_PRESET: Array<{ query: string; slug: string; title: string; required: boolean }> = [
  { query: 'lithium', slug: 'lithium', title: 'Lithium', required: true },
  { query: 'carpet', slug: 'carpet', title: 'Carpet', required: true },
  { query: 'servux', slug: 'servux', title: 'Servux', required: false },
  { query: 'litematica', slug: 'litematica', title: 'Litematica', required: false },
  { query: 'malilib', slug: 'malilib', title: 'MaLiLib', required: false },
  { query: 'ferrite-core', slug: 'ferrite-core', title: 'FerriteCore', required: true },
  { query: 'krypton', slug: 'krypton', title: 'Krypton', required: false },
];

/**
 * Computes lowercase hexadecimal SHA-1 digest of a local file via Web Crypto API.
 * 100% client-side; zero bytes leave the browser except the resulting hash sent to Modrinth.
 */
export async function computeFileSha1(file: File): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    const buffer = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-1', buffer);
    const bytes = new Uint8Array(digest);
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  } catch {
    return null;
  }
}

/**
 * Resolves exact Modrinth versions for a batch of SHA-1 hashes (POST /v2/version_files).
 */
export async function lookupModrinthByHashes(
  hashes: string[]
): Promise<Record<string, ModrinthVersionByHash>> {
  const unique = Array.from(new Set(hashes.map((h) => h.trim().toLowerCase()).filter(Boolean)));
  if (unique.length === 0) return {};
  const merged: Record<string, ModrinthVersionByHash> = {};
  const CHUNK = 100;
  for (let i = 0; i < unique.length; i += CHUNK) {
    const slice = unique.slice(i, i + CHUNK);
    try {
      const res = await fetch(`${API_BASE}/version_files`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hashes: slice, algorithm: 'sha1' }),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as Record<string, ModrinthVersionByHash>;
      if (data && typeof data === 'object') {
        for (const [hash, ver] of Object.entries(data)) {
          if (ver && ver.project_id) merged[hash.toLowerCase()] = ver;
        }
      }
    } catch {
      // Ignore transient network errors for individual chunks; fallback handles unresolved mods.
    }
  }
  return merged;
}

/**
 * Queries Modrinth for target-version updates given SHA-1 hashes (POST /v2/version_files/update).
 */
export async function fetchModrinthUpdatesByHashes(
  hashes: string[],
  targetVersion: string,
  loader: ModLoader
): Promise<Record<string, ModrinthVersionByHash>> {
  const unique = Array.from(new Set(hashes.map((h) => h.trim().toLowerCase()).filter(Boolean)));
  if (unique.length === 0) return {};
  const merged: Record<string, ModrinthVersionByHash> = {};
  const CHUNK = 100;
  for (let i = 0; i < unique.length; i += CHUNK) {
    const slice = unique.slice(i, i + CHUNK);
    try {
      const res = await fetch(`${API_BASE}/version_files/update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hashes: slice,
          algorithm: 'sha1',
          loaders: [loader],
          game_versions: [targetVersion],
        }),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as Record<string, ModrinthVersionByHash>;
      if (data && typeof data === 'object') {
        for (const [hash, ver] of Object.entries(data)) {
          if (ver && ver.project_id) merged[hash.toLowerCase()] = ver;
        }
      }
    } catch {
      // Caller falls back to per-project version lookup for unresolved entries.
    }
  }
  return merged;
}

/**
 * Classifies a mod into its deployment side using Modrinth client_side / server_side flags.
 */
export function classifyModEnvironment(
  clientSide?: ModEnvSupport,
  serverSide?: ModEnvSupport
): ModEnvBucket {
  if (!clientSide && !serverSide) return 'unknown';
  if (serverSide === 'unsupported') return 'client_only';
  if (clientSide === 'unsupported') return 'server_only';
  if (clientSide === 'required' || serverSide === 'required') return 'both';
  if (clientSide === 'optional' && serverSide === 'optional') return 'both';
  return 'unknown';
}

export function getEnvBucketLabel(bucket: ModEnvBucket): string {
  switch (bucket) {
    case 'server_only':
      return 'Solo servidor';
    case 'client_only':
      return 'Solo cliente';
    case 'both':
      return 'Ambos';
    default:
      return 'Sin clasificar';
  }
}

const KNOWN_MOD_PROFILES: Record<string, ModPerfProfile> = {
  lithium: { role: 'tps_opt', label: 'Optimiza TPS', impactScore: -2, note: 'Acelera física, IA, chunks y tick del servidor.' },
  'ferrite-core': { role: 'tps_opt', label: 'Optimiza RAM', impactScore: -2, note: 'Reduce consumo de memoria en cliente y servidor.' },
  modernfix: { role: 'tps_opt', label: 'Optimiza TPS/RAM', impactScore: -2, note: 'Reduce RAM y acelera arranque y carga.' },
  c2me: { role: 'tps_opt', label: 'Optimiza chunks', impactScore: -2, note: 'Paraleliza generación e I/O de chunks.' },
  'c2me-fabric': { role: 'tps_opt', label: 'Optimiza chunks', impactScore: -2, note: 'Paraleliza generación e I/O de chunks.' },
  krypton: { role: 'tps_opt', label: 'Optimiza red', impactScore: -1, note: 'Mejora compresión y tráfico de paquetes de red.' },
  starlight: { role: 'tps_opt', label: 'Optimiza luz', impactScore: -2, note: 'Reescribe motor de iluminación (1.16–1.19).' },
  scalablelux: { role: 'tps_opt', label: 'Optimiza luz', impactScore: -2, note: 'Paraleliza el motor de iluminación moderno.' },
  vmp: { role: 'tps_opt', label: 'Optimiza TPS', impactScore: -1, note: 'Optimiza rendimiento del servidor con muchos jugadores.' },
  noisium: { role: 'tps_opt', label: 'Optimiza chunks', impactScore: -1, note: 'Acelera generación de terreno vanilla.' },
  'alternate-current': { role: 'tps_opt', label: 'Optimiza redstone', impactScore: -2, note: 'Redstone más eficiente en MSPT (altera orden de polvo).' },
  memoryleakfix: { role: 'tps_opt', label: 'Optimiza RAM', impactScore: -1, note: 'Corrige fugas de memoria conocidas.' },
  sodium: { role: 'fps_opt', label: 'Optimiza FPS', impactScore: -2, note: 'Motor de renderizado de alto rendimiento en cliente.' },
  iris: { role: 'fps_opt', label: 'Shaders cliente', impactScore: 1, note: 'Permite shaders; requiere GPU decente en cliente.' },
  entityculling: { role: 'fps_opt', label: 'Optimiza FPS', impactScore: -1, note: 'No renderiza entidades ocultas tras muros.' },
  immediatelyfast: { role: 'fps_opt', label: 'Optimiza FPS', impactScore: -1, note: 'Acelera UI, texto y entidades en modo inmediato.' },
  'dynamic-fps': { role: 'fps_opt', label: 'Optimiza GPU', impactScore: -1, note: 'Reduce uso de CPU/GPU en segundo plano.' },
  moreculling: { role: 'fps_opt', label: 'Optimiza FPS', impactScore: -1, note: 'Mejora culling de caras en bloques no sólidos.' },
  badoptimizations: { role: 'fps_opt', label: 'Optimiza FPS', impactScore: -1, note: 'Micro-optimizaciones de renderizado en cliente.' },
  nvidium: { role: 'fps_opt', label: 'Optimiza FPS', impactScore: -2, note: 'Mesh shaders para GPUs NVIDIA.' },
  indium: { role: 'fps_opt', label: 'Render cliente', impactScore: 0, note: 'Puente Fabric Rendering API para Sodium.' },
  spark: { role: 'diag', label: 'Diagnóstico', impactScore: 0, note: 'Profiler de MSPT/TPS, CPU y memoria.' },
  observable: { role: 'diag', label: 'Diagnóstico', impactScore: 0, note: 'Mide qué entidades y tile entities consumen MSPT.' },
  chunky: { role: 'diag', label: 'Pre-generador', impactScore: 1, note: 'Pre-genera chunks (uso intenso mientras está activo).' },
  carpet: { role: 'tech', label: 'Utilidad técnica', impactScore: 0, note: 'Herramientas de servidor técnico, bots y /tick.' },
  'carpet-extra': { role: 'tech', label: 'Utilidad técnica', impactScore: 0, note: 'Reglas técnicas adicionales para Carpet.' },
  'carpet-tis-addition': { role: 'tech', label: 'Utilidad técnica', impactScore: 0, note: 'Utilidades de depuración y registro para Carpet.' },
  'carpet-ams-addition': { role: 'tech', label: 'Utilidad técnica', impactScore: 0, note: 'Extensiones técnicas de Carpet.' },
  servux: { role: 'tech', label: 'Puente técnico', impactScore: 0, note: 'Envía metadatos al cliente (Litematica/MiniHUD).' },
  syncmatica: { role: 'tech', label: 'Sincronización', impactScore: 0, note: 'Comparte schematics entre jugadores del servidor.' },
  ledger: { role: 'tech', label: 'Auditoría', impactScore: 1, note: 'Registra cambios en el mundo (usa base de datos/I/O).' },
  litematica: { role: 'tech', label: 'Utilidad técnica', impactScore: 0, note: 'Schematics y overlays en cliente.' },
  minihud: { role: 'tech', label: 'Utilidad técnica', impactScore: 0, note: 'HUD técnico (cajas de spawn, luz, regiones).' },
  tweakeroo: { role: 'tech', label: 'Utilidad técnica', impactScore: 0, note: 'Ajustes de construcción y calidad de vida.' },
  malilib: { role: 'utility', label: 'Librería', impactScore: 0, note: 'Dependencia base para mods de masa.' },
  'fabric-api': { role: 'utility', label: 'Librería', impactScore: 0, note: 'API base de Fabric.' },
  'architectury-api': { role: 'utility', label: 'Librería', impactScore: 0, note: 'API multi-loader.' },
  'cloth-config': { role: 'utility', label: 'Librería', impactScore: 0, note: 'Pantallas de configuración.' },
  yacl: { role: 'utility', label: 'Librería', impactScore: 0, note: 'YetAnotherConfigLib para menús.' },
  modmenu: { role: 'utility', label: 'Menú cliente', impactScore: 0, note: 'Lista de mods en el menú del cliente.' },
  replaymod: { role: 'utility', label: 'Grabación', impactScore: 1, note: 'Graba paquetes del cliente (impacto leve en I/O/FPS).' },
  'xaeros-minimap': { role: 'utility', label: 'Mapa cliente', impactScore: 0, note: 'Minimapa y waypoints en cliente.' },
  'xaeros-world-map': { role: 'utility', label: 'Mapa cliente', impactScore: 0, note: 'Mapa completo en cliente.' },
  'simple-voice-chat': { role: 'content', label: 'Voz posicional', impactScore: 1, note: 'Usa puerto UDP propio; bajo impacto en TPS.' },
  distanthorizons: { role: 'content', label: 'LOD / Carga alta', impactScore: 2, note: 'Genera LODs con uso alto de CPU, RAM y disco.' },
  'distant-horizons': { role: 'content', label: 'LOD / Carga alta', impactScore: 2, note: 'Genera LODs con uso alto de CPU, RAM y disco.' },
};

export function getModPerfProfile(slug?: string, query?: string): ModPerfProfile | null {
  const key = (slug || query || '').trim().toLowerCase();
  if (!key) return null;
  if (KNOWN_MOD_PROFILES[key]) return KNOWN_MOD_PROFILES[key];
  // Partial slug match for common families (e.g. carpet-extra-1.21, sodium-extra)
  if (key.startsWith('sodium-')) {
    return { role: 'fps_opt', label: 'Optimiza FPS', impactScore: -1, note: 'Extensión de renderizado de Sodium.' };
  }
  if (key.startsWith('carpet')) {
    return { role: 'tech', label: 'Utilidad técnica', impactScore: 0, note: 'Extensión de Carpet para servidor técnico.' };
  }
  if (key.includes('voicechat')) {
    return { role: 'content', label: 'Voz posicional', impactScore: 1, note: 'Tráfico UDP independiente del tick principal.' };
  }
  return null;
}

