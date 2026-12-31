import type { AtlasMachine, MachineDimension } from '../types/atlas';
import type { FarmCard } from '../types/datum';

export interface MsptBreakdownItem {
  machine: AtlasMachine;
  farmCard?: FarmCard;
  mspt: number | null;
  simulatedActive: boolean;
}

export interface MsptBudgetSummary {
  totalMspt: number;
  budgetPct: number;
  estimatedTps: number;
  status: 'ok' | 'warn' | 'critical';
  activeMeasuredCount: number;
  activeUnmeasuredCount: number;
  items: MsptBreakdownItem[];
}

export const MSPT_LIMIT = 50;

/**
 * Estimates combined MSPT load from active Atlas machines using their linked FarmCards.
 * `simOverrides` lets users toggle machines on/off temporarily without altering Atlas status.
 */
export function computeMsptBudget(
  machines: AtlasMachine[],
  farmCards: FarmCard[],
  simOverrides: Record<string, boolean>
): MsptBudgetSummary {
  const fcMap = new Map<string, FarmCard>();
  for (const fc of farmCards) fcMap.set(fc.id, fc);

  let totalMspt = 0;
  let activeMeasuredCount = 0;
  let activeUnmeasuredCount = 0;

  const items: MsptBreakdownItem[] = machines.map((machine) => {
    const fc = machine.linkedFarmCardId ? fcMap.get(machine.linkedFarmCardId) : undefined;
    const rawMspt = fc?.medicion?.mspt_promedio;
    const mspt = typeof rawMspt === 'number' && Number.isFinite(rawMspt) && rawMspt > 0 ? rawMspt : null;
    const simulatedActive =
      machine.id in simOverrides ? simOverrides[machine.id] : machine.status === 'operativa';

    if (simulatedActive) {
      if (mspt !== null) {
        totalMspt += mspt;
        activeMeasuredCount += 1;
      } else {
        activeUnmeasuredCount += 1;
      }
    }

    return { machine, farmCard: fc, mspt, simulatedActive };
  });

  // Sort simulated-active first, then heaviest MSPT
  items.sort((a, b) => {
    if (a.simulatedActive !== b.simulatedActive) return a.simulatedActive ? -1 : 1;
    return (b.mspt ?? -1) - (a.mspt ?? -1);
  });

  const rounded = Math.round(totalMspt * 10) / 10;
  const budgetPct = Math.min(100, Math.round((rounded / MSPT_LIMIT) * 100));
  const estimatedTps =
    rounded <= MSPT_LIMIT ? 20 : Math.max(1, Math.round((1000 / rounded) * 10) / 10);
  const status: 'ok' | 'warn' | 'critical' =
    rounded > 45 ? 'critical' : rounded >= 35 ? 'warn' : 'ok';

  return {
    totalMspt: rounded,
    budgetPct,
    estimatedTps,
    status,
    activeMeasuredCount,
    activeUnmeasuredCount,
    items,
  };
}

export interface PortalConversionResult {
  sourceDim: MachineDimension;
  targetDim: MachineDimension;
  source: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  netherCoords: { x: number; z: number };
  overworldCoords: { x: number; z: number };
}

export interface PortalConflictWarning {
  machine: AtlasMachine;
  netherX: number;
  netherZ: number;
  netherDistance: number;
  overworldDistance: number;
  severity: 'conflict' | 'close';
}

export function convertPortalCoords(
  sourceDim: 'Overworld' | 'Nether',
  x: number,
  y: number,
  z: number
): PortalConversionResult {
  const safeX = Number.isFinite(x) ? x : 0;
  const safeY = Number.isFinite(y) ? y : 64;
  const safeZ = Number.isFinite(z) ? z : 0;

  if (sourceDim === 'Overworld') {
    const nx = Math.floor(safeX / 8);
    const nz = Math.floor(safeZ / 8);
    return {
      sourceDim: 'Overworld',
      targetDim: 'Nether',
      source: { x: Math.round(safeX), y: Math.round(safeY), z: Math.round(safeZ) },
      target: { x: nx, y: Math.min(255, Math.max(0, Math.round(safeY))), z: nz },
      netherCoords: { x: nx, z: nz },
      overworldCoords: { x: Math.round(safeX), z: Math.round(safeZ) },
    };
  }

  const ox = Math.round(safeX * 8);
  const oz = Math.round(safeZ * 8);
  return {
    sourceDim: 'Nether',
    targetDim: 'Overworld',
    source: { x: Math.round(safeX), y: Math.round(safeY), z: Math.round(safeZ) },
    target: { x: ox, y: Math.min(319, Math.max(-64, Math.round(safeY))), z: oz },
    netherCoords: { x: Math.round(safeX), z: Math.round(safeZ) },
    overworldCoords: { x: ox, z: oz },
  };
}

/**
 * Checks existing Atlas machines (excluding End) for portal link interference.
 * Vanilla Minecraft searches ±16 blocks in the Nether and ±128 blocks in the Overworld.
 */
export function detectPortalConflicts(
  netherX: number,
  netherZ: number,
  machines: AtlasMachine[]
): {
  conflicts: PortalConflictWarning[];
  plottedMachines: Array<{
    machine: AtlasMachine;
    netherX: number;
    netherZ: number;
    distance: number;
    status: 'conflict' | 'close' | 'safe';
  }>;
} {
  const plottedMachines: Array<{
    machine: AtlasMachine;
    netherX: number;
    netherZ: number;
    distance: number;
    status: 'conflict' | 'close' | 'safe';
  }> = [];
  const conflicts: PortalConflictWarning[] = [];

  for (const m of machines) {
    if (m.dimension === 'End') continue;
    const mx = m.dimension === 'Nether' ? m.coords.x : m.coords.x / 8;
    const mz = m.dimension === 'Nether' ? m.coords.z : m.coords.z / 8;
    const dx = Math.abs(mx - netherX);
    const dz = Math.abs(mz - netherZ);
    const dist = Math.hypot(dx, dz);

    // Vanilla checks square radius of 16 in Nether (or 128 in Overworld).
    const isConflict = dx <= 16 && dz <= 16;
    const isClose = !isConflict && dx <= 32 && dz <= 32;
    const status = isConflict ? 'conflict' : isClose ? 'close' : 'safe';

    plottedMachines.push({
      machine: m,
      netherX: Math.round(mx * 10) / 10,
      netherZ: Math.round(mz * 10) / 10,
      distance: Math.round(dist * 10) / 10,
      status,
    });

    if (isConflict || isClose) {
      conflicts.push({
        machine: m,
        netherX: Math.round(mx),
        netherZ: Math.round(mz),
        netherDistance: Math.round(dist * 10) / 10,
        overworldDistance: Math.round(dist * 8),
        severity: isConflict ? 'conflict' : 'close',
      });
    }
  }

  conflicts.sort((a, b) => a.netherDistance - b.netherDistance);
  return { conflicts, plottedMachines };
}
