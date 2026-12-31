import { createInitialWorkspaceState } from '../data/samples';
import type { AtlasMachine } from '../types/atlas';
import type { WorkspaceState } from '../types/datum';
import type { CanaryModEntry, ModLoader } from './modrinth';

const STORAGE_KEY = 'datum_plan_workspace_v1';
export const CANARY_STORAGE_KEY = 'datum_canary_state_v1';
export const ATLAS_STORAGE_KEY = 'datum_atlas_v1';
export const SHULKER_PACKED_STORAGE_KEY = 'datum_shulker_packed_v1';

export interface PersistedCanaryBackup {
  targetVersion: string;
  loader: ModLoader;
  mods: CanaryModEntry[];
  results?: Record<string, unknown>;
  lastCheckedAt?: string;
}

export interface UnifiedBackupV2 {
  format: 'datum-backup';
  version: 2;
  exportedAt: string;
  serverName: string;
  plan: WorkspaceState;
  canary: PersistedCanaryBackup | null;
  atlas: AtlasMachine[] | null;
}

export interface RestoreBackupResult {
  plan: WorkspaceState;
  restoredCanary: boolean;
  restoredAtlas: boolean;
  canaryCount: number;
  atlasCount: number;
}

export function loadWorkspaceState(): WorkspaceState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialWorkspaceState();
    const parsed = JSON.parse(raw) as Partial<WorkspaceState>;
    if (!parsed || !Array.isArray(parsed.projects) || !Array.isArray(parsed.farmCards)) {
      return createInitialWorkspaceState();
    }
    const projects = parsed.projects.length > 0 ? parsed.projects : createInitialWorkspaceState().projects;
    const activeProjectId =
      parsed.activeProjectId && projects.some((p) => p.id === parsed.activeProjectId)
        ? parsed.activeProjectId
        : projects[0].id;
    return {
      version: 1,
      serverName: parsed.serverName || 'Quasi SMP',
      activeProjectId,
      projects,
      farmCards: parsed.farmCards,
      customRecipes: Array.isArray(parsed.customRecipes) ? parsed.customRecipes : [],
    };
  } catch {
    return createInitialWorkspaceState();
  }
}

export function saveWorkspaceState(state: WorkspaceState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function clearWorkspaceState(): WorkspaceState {
  localStorage.removeItem(STORAGE_KEY);
  return createInitialWorkspaceState();
}

export function clearCanaryState(): void {
  localStorage.removeItem(CANARY_STORAGE_KEY);
}

export function clearAtlasState(): void {
  localStorage.removeItem(ATLAS_STORAGE_KEY);
}

export function readCanaryBackup(): PersistedCanaryBackup | null {
  try {
    const raw = localStorage.getItem(CANARY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedCanaryBackup>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.mods)) return null;
    return {
      targetVersion: typeof parsed.targetVersion === 'string' ? parsed.targetVersion : '1.21.4',
      loader: parsed.loader || 'fabric',
      mods: parsed.mods,
      ...(parsed.results && typeof parsed.results === 'object' ? { results: parsed.results } : {}),
      ...(typeof parsed.lastCheckedAt === 'string' ? { lastCheckedAt: parsed.lastCheckedAt } : {}),
    };
  } catch {
    return null;
  }
}

export function readAtlasBackup(): AtlasMachine[] | null {
  try {
    const raw = localStorage.getItem(ATLAS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as AtlasMachine[]) : null;
  } catch {
    return null;
  }
}

export function readBackupModuleCounts(): { canaryMods: number; atlasMachines: number } {
  const canary = readCanaryBackup();
  const atlas = readAtlasBackup();
  return {
    canaryMods: canary ? canary.mods.length : 0,
    atlasMachines: atlas ? atlas.length : 0,
  };
}

export function buildUnifiedBackup(plan: WorkspaceState): UnifiedBackupV2 {
  return {
    format: 'datum-backup',
    version: 2,
    exportedAt: new Date().toISOString(),
    serverName: plan.serverName,
    plan,
    canary: readCanaryBackup(),
    atlas: readAtlasBackup(),
  };
}

function normalizePlanPayload(raw: Partial<WorkspaceState>): WorkspaceState {
  if (!raw || !Array.isArray(raw.projects) || !Array.isArray(raw.farmCards)) {
    throw new Error('El archivo JSON no tiene el formato de respaldo de Datum.');
  }
  const projects = raw.projects.length > 0 ? raw.projects : createInitialWorkspaceState().projects;
  const activeProjectId =
    raw.activeProjectId && projects.some((p) => p.id === raw.activeProjectId)
      ? raw.activeProjectId
      : projects[0].id;
  return {
    version: 1,
    serverName: raw.serverName || 'Quasi SMP',
    activeProjectId,
    projects,
    farmCards: raw.farmCards,
    customRecipes: Array.isArray(raw.customRecipes) ? raw.customRecipes : [],
  };
}

/** Parses either a unified v2 backup (Plan + Canary + Atlas) or a legacy v1 Plan-only backup. */
export function parseAndRestoreUnifiedBackup(jsonText: string): RestoreBackupResult {
  let rawParsed: unknown;
  try {
    rawParsed = JSON.parse(jsonText);
  } catch {
    throw new Error('El archivo seleccionado no es un JSON válido.');
  }
  const parsed = rawParsed as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('El archivo JSON no tiene el formato de respaldo de Datum.');
  }

  // v2 unified backup
  if (parsed.version === 2 && parsed.plan && typeof parsed.plan === 'object') {
    const plan = normalizePlanPayload(parsed.plan as Partial<WorkspaceState>);
    let restoredCanary = false;
    let restoredAtlas = false;
    let canaryCount = 0;
    let atlasCount = 0;

    if (parsed.canary && typeof parsed.canary === 'object') {
      const c = parsed.canary as Partial<PersistedCanaryBackup>;
      if (Array.isArray(c.mods)) {
        const validMods = c.mods.filter(
          (m): m is CanaryModEntry => Boolean(m) && typeof m === 'object'
        );
        const cleanCanary: PersistedCanaryBackup = {
          targetVersion: typeof c.targetVersion === 'string' ? c.targetVersion : '1.21.4',
          loader: c.loader || 'fabric',
          mods: validMods,
          ...(c.results && typeof c.results === 'object' ? { results: c.results } : {}),
          ...(typeof c.lastCheckedAt === 'string' ? { lastCheckedAt: c.lastCheckedAt } : {}),
        };
        try {
          localStorage.setItem(CANARY_STORAGE_KEY, JSON.stringify(cleanCanary));
          restoredCanary = true;
          canaryCount = cleanCanary.mods.length;
        } catch {
          // ignore quota error
        }
      }
    }

    if (Array.isArray(parsed.atlas)) {
      const validMachines = parsed.atlas.filter(
        (m): m is AtlasMachine => Boolean(m) && typeof m === 'object' && 'id' in m && 'name' in m
      );
      try {
        localStorage.setItem(ATLAS_STORAGE_KEY, JSON.stringify(validMachines));
        restoredAtlas = true;
        atlasCount = validMachines.length;
      } catch {
        // ignore quota error
      }
    }

    return { plan, restoredCanary, restoredAtlas, canaryCount, atlasCount };
  }

  // Legacy v1 Plan-only backup (preserves existing Canary & Atlas data)
  const plan = normalizePlanPayload(parsed as Partial<WorkspaceState>);
  return {
    plan,
    restoredCanary: false,
    restoredAtlas: false,
    canaryCount: 0,
    atlasCount: 0,
  };
}
