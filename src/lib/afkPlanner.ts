import type { AtlasMachine } from '../types/atlas';
import type {
  AfkAtlasWarning,
  AfkParticipant,
  AfkScheduleResult,
  AfkTaskAssignment,
  PlannedMaterialRow,
  ProjectPlan,
} from '../types/datum';
import { formatDuration, formatNumber } from './planner';

export function createDefaultAfkPlayers(baseHoursPerDay: number): AfkParticipant[] {
  const safeHours = Math.max(0.5, Math.min(24, Number(baseHoursPerDay) || 2));
  return [
    { id: 'afk-1', name: 'Jugador 1', hoursPerDay: safeHours, role: 'Principal' },
    { id: 'afk-2', name: 'Bot / Jugador 2', hoursPerDay: Math.max(1, safeHours), role: 'AFK' },
  ];
}

function matchAtlasMachine(
  row: PlannedMaterialRow,
  projectId: string,
  atlasMachines: AtlasMachine[]
): AtlasMachine | undefined {
  if (atlasMachines.length === 0) return undefined;
  const fcId = row.farmCard?.id;
  if (fcId) {
    const byFarmCard = atlasMachines.find((m) => m.linkedFarmCardId === fcId);
    if (byFarmCard) return byFarmCard;
  }
  const byProject = atlasMachines.find(
    (m) => m.linkedProjectId === projectId && m.category === 'Granja'
  );
  if (byProject) return byProject;
  // Soft name overlap fallback for clarity
  const farmNameLower = row.farmCard?.maquina?.toLowerCase() ?? '';
  if (farmNameLower) {
    return atlasMachines.find((m) => {
      const mName = m.name.toLowerCase();
      return mName.includes(farmNameLower) || farmNameLower.includes(mName);
    });
  }
  return undefined;
}

/**
 * Schedules missing farm/manual-rate tasks across multiple AFK participants
 * using Longest-Processing-Time (LPT) weighted by each participant's hours/day.
 */
export function computeAfkSchedule(
  project: ProjectPlan,
  rawRows: PlannedMaterialRow[],
  players: AfkParticipant[],
  atlasMachines: AtlasMachine[]
): AfkScheduleResult {
  const safePlayers =
    players.length > 0
      ? players.map((p) => ({
          ...p,
          name: p.name.trim() || 'Jugador',
          hoursPerDay: Math.max(0.5, Math.min(24, Number(p.hoursPerDay) || 1)),
        }))
      : createDefaultAfkPlayers(project.forecast.hoursPerDay);

  const tasks = rawRows
    .filter((r) => r.missing > 0 && r.hoursExpected !== null && r.hoursExpected > 0)
    .sort((a, b) => (b.hoursExpected ?? 0) - (a.hoursExpected ?? 0));

  const unassignedRowsCount = rawRows.filter(
    (r) => r.missing > 0 && (r.hoursExpected === null || r.hoursExpected <= 0)
  ).length;

  const totalSequentialHours = tasks.reduce((sum, t) => sum + (t.hoursExpected ?? 0), 0);
  const firstPlayerHoursPerDay = safePlayers[0].hoursPerDay;
  const singlePlayerDays =
    totalSequentialHours > 0 ? totalSequentialHours / firstPlayerHoursPerDay : 0;

  // Track cumulative hours & days per player lane
  const laneState = safePlayers.map((p) => ({
    player: p,
    totalHours: 0,
    tasksCount: 0,
  }));

  const assignments: AfkTaskAssignment[] = [];

  for (const row of tasks) {
    const duration = row.hoursExpected ?? 0;
    // Choose the player whose finishing DAY (projected with this task) is smallest
    let bestIdx = 0;
    let bestProjectedDays = Infinity;
    for (let i = 0; i < laneState.length; i++) {
      const lane = laneState[i];
      const projected = (lane.totalHours + duration) / lane.player.hoursPerDay;
      if (projected < bestProjectedDays) {
        bestProjectedDays = projected;
        bestIdx = i;
      }
    }

    const chosen = laneState[bestIdx];
    const startHour = chosen.totalHours;
    const endHour = startHour + duration;
    chosen.totalHours = endHour;
    chosen.tasksCount += 1;

    const machine = matchAtlasMachine(row, project.id, atlasMachines);
    assignments.push({
      itemId: row.itemId,
      itemName: row.name,
      farmName: row.farmCard?.maquina || (row.status === 'manual' ? 'Recolección manual' : 'Granja'),
      farmCardId: row.farmCard?.id,
      missingCount: row.missing,
      hoursRequired: duration,
      playerId: chosen.player.id,
      playerName: chosen.player.name,
      startHour,
      endHour,
      atlasMachineId: machine?.id,
      atlasMachineName: machine?.name,
      atlasDimension: machine?.dimension,
      atlasCoords: machine?.coords,
      atlasStatus: machine?.status,
      hasKillSwitch: machine?.hasKillSwitch,
    });
  }

  const playerLoads = laneState.map((lane) => ({
    playerId: lane.player.id,
    playerName: lane.player.name,
    hoursPerDay: lane.player.hoursPerDay,
    totalHours: lane.totalHours,
    daysNeeded: lane.totalHours / lane.player.hoursPerDay,
    tasksCount: lane.tasksCount,
  }));

  const optimizedWallDays = playerLoads.reduce(
    (max, l) => Math.max(max, l.daysNeeded),
    0
  );
  const savedDays = Math.max(0, singlePlayerDays - optimizedWallDays);

  // Cross-reference Atlas warnings
  const warnings: AfkAtlasWarning[] = [];
  const seenMachineWarn = new Set<string>();

  for (const a of assignments) {
    if (!a.atlasMachineId) continue;
    if (!seenMachineWarn.has(a.atlasMachineId)) {
      seenMachineWarn.add(a.atlasMachineId);

      if (a.atlasStatus === 'fallos' || a.atlasStatus === 'mantenimiento') {
        warnings.push({
          id: `status-${a.atlasMachineId}`,
          severity: 'critical',
          title: `${a.atlasMachineName} en estado «${a.atlasStatus}»`,
          detail: `Está programada para ${a.playerName} (${a.itemName}). Conviene repararla antes de iniciar turnos AFK.`,
          machineIds: [a.atlasMachineId],
        });
      } else if (a.atlasStatus === 'apagada') {
        warnings.push({
          id: `off-${a.atlasMachineId}`,
          severity: 'warn',
          title: `${a.atlasMachineName} figura apagada en Atlas`,
          detail: `Recuerda encenderla antes del turno de ${a.playerName}.`,
          machineIds: [a.atlasMachineId],
        });
      }

      if (a.hasKillSwitch === false) {
        warnings.push({
          id: `ks-${a.atlasMachineId}`,
          severity: 'warn',
          title: `${a.atlasMachineName} sin interruptor de apagado`,
          detail: 'Atlas registra que esta máquina no tiene kill switch documentado. Riesgo de lag durante AFK largo.',
          machineIds: [a.atlasMachineId],
        });
      }
    }
  }

  // Detect spatial chunk / mob-cap overlap between concurrent machines of different players
  const seenPairs = new Set<string>();
  for (let i = 0; i < assignments.length; i++) {
    const a = assignments[i];
    if (!a.atlasMachineId || !a.atlasDimension || !a.atlasCoords) continue;
    for (let j = i + 1; j < assignments.length; j++) {
      const b = assignments[j];
      if (!b.atlasMachineId || !b.atlasDimension || !b.atlasCoords) continue;
      if (a.playerId === b.playerId || a.atlasMachineId === b.atlasMachineId) continue;
      if (a.atlasDimension !== b.atlasDimension) continue;

      const dist = Math.hypot(
        a.atlasCoords.x - b.atlasCoords.x,
        a.atlasCoords.z - b.atlasCoords.z
      );
      if (dist <= 128) {
        const key = [a.atlasMachineId, b.atlasMachineId].sort().join('::');
        if (!seenPairs.has(key)) {
          seenPairs.add(key);
          warnings.push({
            id: `prox-${key}`,
            severity: 'warn',
            title: `Posible choque de mob cap (${Math.round(dist)} bloques)`,
            detail: `${a.atlasMachineName} (${a.playerName}) y ${b.atlasMachineName} (${b.playerName}) comparten ${a.atlasDimension} a menos de 128 bloques.`,
            machineIds: [a.atlasMachineId, b.atlasMachineId],
          });
        }
      }
    }
  }

  return {
    assignments,
    playerLoads,
    totalSequentialHours,
    optimizedWallDays,
    singlePlayerDays,
    savedDays,
    warnings,
    unassignedRowsCount,
  };
}

export function buildAfkDiscordMarkdown(
  project: ProjectPlan,
  schedule: AfkScheduleResult
): string {
  const lines = [
    `# Plan de turnos AFK · ${project.name}`,
    `Servidor: **${project.serverName}** · Tiempo optimizado: **${schedule.optimizedWallDays.toFixed(1)} días** (vs. ${schedule.singlePlayerDays.toFixed(1)} d con 1 jugador)`,
    '',
  ];

  for (const load of schedule.playerLoads) {
    const mine = schedule.assignments.filter((a) => a.playerId === load.playerId);
    lines.push(
      `### ${load.playerName} (${load.hoursPerDay} h/día · ${formatDuration(load.totalHours)} total)`
    );
    if (mine.length === 0) {
      lines.push('- Sin tareas asignadas');
    } else {
      for (const t of mine) {
        const coords = t.atlasCoords
          ? ` · ${t.atlasDimension} (${t.atlasCoords.x}, ${t.atlasCoords.y}, ${t.atlasCoords.z})`
          : '';
        lines.push(
          `- **${t.farmName}** (${formatNumber(t.missingCount)} ${t.itemName}) — ${formatDuration(t.hoursRequired)}${coords}`
        );
      }
    }
    lines.push('');
  }

  if (schedule.warnings.length > 0) {
    lines.push('### Alertas de Atlas');
    for (const w of schedule.warnings) {
      lines.push(`- [${w.severity === 'critical' ? 'CRÍTICO' : 'AVISO'}] ${w.title}: ${w.detail}`);
    }
  }

  return lines.join('\n').trim();
}

export function isValidDiscordWebhookUrl(url: string): boolean {
  const trimmed = url.trim();
  return /^https:\/\/(discord\.com|discordapp\.com)\/api\/webhooks\/\d+\/[A-Za-z0-9_\-]+/.test(
    trimmed
  );
}

export async function sendDiscordWebhookMessage(
  webhookUrl: string,
  markdownContent: string
): Promise<void> {
  if (!isValidDiscordWebhookUrl(webhookUrl)) {
    throw new Error('La URL no parece un webhook válido de Discord.');
  }
  const truncated =
    markdownContent.length > 1950
      ? `${markdownContent.slice(0, 1940)}\n…`
      : markdownContent;
  const res = await fetch(webhookUrl.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: truncated }),
  });
  if (!res.ok) {
    throw new Error(`Discord devolvió HTTP ${res.status}. Verifica el webhook o permisos CORS.`);
  }
}
