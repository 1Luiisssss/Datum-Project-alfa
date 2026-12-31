import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  MapPin,
  Plus,
  Send,
  Trash2,
  Users,
} from 'lucide-react';
import { CubeIcon } from './CubeIcon';
import {
  buildAfkDiscordMarkdown,
  computeAfkSchedule,
  createDefaultAfkPlayers,
  isValidDiscordWebhookUrl,
  sendDiscordWebhookMessage,
} from '../lib/afkPlanner';
import { formatDuration, formatNumber } from '../lib/planner';
import { readAtlasBackup } from '../lib/storage';
import type {
  AfkParticipant,
  AfkPlanConfig,
  PlannedMaterialRow,
  ProjectPlan,
} from '../types/datum';

interface AfkPlannerViewProps {
  project: ProjectPlan;
  rawRows: PlannedMaterialRow[];
  storageRevision: number;
  onUpdateAfkConfig: (config: AfkPlanConfig) => void;
  onOpenAtlas: () => void;
  onCopyText: (text: string) => void;
  onToast: (text: string, isError?: boolean) => void;
}

const LANE_COLORS = ['#f2f2f0', '#52d19a', '#5da9ff', '#e0a94d', '#b88aff'];

export function AfkPlannerView({
  project,
  rawRows,
  storageRevision,
  onUpdateAfkConfig,
  onOpenAtlas,
  onCopyText,
  onToast,
}: AfkPlannerViewProps) {
  const players = useMemo<AfkParticipant[]>(
    () =>
      project.afk?.players && project.afk.players.length > 0
        ? project.afk.players
        : createDefaultAfkPlayers(project.forecast.hoursPerDay),
    [project.afk, project.forecast.hoursPerDay]
  );

  const atlasMachines = useMemo(() => {
    void storageRevision;
    return readAtlasBackup() ?? [];
  }, [storageRevision]);

  const schedule = useMemo(
    () => computeAfkSchedule(project, rawRows, players, atlasMachines),
    [project, rawRows, players, atlasMachines]
  );

  const [newName, setNewName] = useState('');
  const [newHours, setNewHours] = useState('3');
  const [showWebhook, setShowWebhook] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState(project.afk?.webhookUrl ?? '');
  const [sendingWebhook, setSendingWebhook] = useState(false);

  const savePlayers = (nextPlayers: AfkParticipant[]) => {
    onUpdateAfkConfig({
      players: nextPlayers,
      webhookUrl: webhookUrl.trim() || undefined,
    });
  };

  const handleAddPlayer = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    const hours = Math.max(0.5, Math.min(24, Number(newHours) || 2));
    savePlayers([
      ...players,
      {
        id: `afk-${Date.now().toString(36)}`,
        name,
        hoursPerDay: hours,
      },
    ]);
    setNewName('');
  };

  const handleSendWebhook = async () => {
    if (!isValidDiscordWebhookUrl(webhookUrl)) {
      onToast('Introduce una URL válida de webhook de Discord.', true);
      return;
    }
    setSendingWebhook(true);
    try {
      const md = buildAfkDiscordMarkdown(project, schedule);
      await sendDiscordWebhookMessage(webhookUrl, md);
      onUpdateAfkConfig({ players, webhookUrl: webhookUrl.trim() });
      onToast('Resumen de turnos enviado a Discord.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'No se pudo enviar al webhook.', true);
    } finally {
      setSendingWebhook(false);
    }
  };

  const maxLaneDays = Math.max(
    0.5,
    ...schedule.playerLoads.map((l) => l.daysNeeded)
  );

  return (
    <div className="space-y-4">
      {/* Header + actions */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-[17px] font-semibold text-[#f2f2f0]">
            <Users className="h-4.5 w-4.5 text-[#f2f2f0]" />
            Planificador AFK multi-jugador
          </h3>
          <p className="mt-1 max-w-[66ch] text-[13px] text-[#85858e]">
            Reparte las granjas faltantes de <strong className="text-[#b2b2b8]">Plan</strong> entre
            varias cuentas o jugadores según su disponibilidad diaria y cruza coordenadas, estado e
            interruptores registrados en <strong className="text-[#b2b2b8]">Atlas</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onCopyText(buildAfkDiscordMarkdown(project, schedule))}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/15 bg-white/[0.04] px-3 py-2 text-[12.5px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08]"
          >
            <Copy className="h-3.5 w-3.5" />
            Copiar resumen
          </button>
          <button
            type="button"
            onClick={() => setShowWebhook((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#f2f2f0]/35 bg-[#f2f2f0]/[0.1] px-3 py-2 text-[12.5px] font-semibold text-[#e5a93c] hover:bg-[#f2f2f0]/[0.18]"
          >
            <Send className="h-3.5 w-3.5" />
            Discord (opcional)
          </button>
        </div>
      </div>

      {/* Optional client-side Discord webhook drawer */}
      {showWebhook && (
        <div className="rounded-[14px] border border-white/10 bg-[#111114] p-4 space-y-2.5">
          <p className="text-[12.5px] text-[#b2b2b8]">
            Pega tu propio webhook de Discord para publicar el horario directamente desde tu
            navegador. Datum no usa servidores intermedios ni almacena claves externas.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://discord.com/api/webhooks/..."
              className="flex-1 min-w-[240px] rounded-[10px] border border-white/12 bg-[#0b0b0f] px-3 py-2 font-mono text-[12px] text-[#f2f2f0] placeholder:text-[#85858e] focus:border-[#f2f2f0]/50 focus:outline-none"
            />
            <button
              type="button"
              disabled={sendingWebhook || !webhookUrl.trim()}
              onClick={() => void handleSendWebhook()}
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#f2f2f0] px-3.5 py-2 text-[12.5px] font-semibold text-[#09090b] hover:bg-[#ffffff] disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
              {sendingWebhook ? 'Enviando…' : 'Enviar horario'}
            </button>
          </div>
        </div>
      )}

      {/* 4-column summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <article className="rounded-[14px] border border-white/[0.08] bg-[#111114] p-4">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.07em] text-[#85858e]">
            Tiempo optimizado
          </p>
          <p className="mt-2 text-[28px] font-bold leading-none text-[#f2f2f0] tabular-nums">
            {schedule.optimizedWallDays.toFixed(1)}{' '}
            <span className="text-[13px] font-medium text-[#85858e]">días</span>
          </p>
        </article>
        <article className="rounded-[14px] border border-[#52d19a]/30 bg-[#52d19a]/[0.05] p-4">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.07em] text-[#8be6be]">
            Ahorro vs. 1 jugador
          </p>
          <p className="mt-2 text-[28px] font-bold leading-none text-[#52d19a] tabular-nums">
            {schedule.savedDays > 0 ? `-${schedule.savedDays.toFixed(1)}` : '0'}{' '}
            <span className="text-[13px] font-medium text-[#8be6be]">días</span>
          </p>
        </article>
        <article className="rounded-[14px] border border-white/[0.08] bg-[#111114] p-4">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.07em] text-[#85858e]">
            Tareas programadas
          </p>
          <p className="mt-2 text-[28px] font-bold leading-none text-[#f2f2f0] tabular-nums">
            {schedule.assignments.length}
            {schedule.unassignedRowsCount > 0 && (
              <span className="ml-2 text-[12px] font-medium text-[#f4d9a4]">
                ({schedule.unassignedRowsCount} sin tasa)
              </span>
            )}
          </p>
        </article>
        <article
          className={`rounded-[14px] border p-4 ${
            schedule.warnings.length > 0
              ? 'border-[#f5b84a]/35 bg-[#f5b84a]/[0.06]'
              : 'border-white/[0.08] bg-[#111114]'
          }`}
        >
          <p className="font-mono text-[10.5px] uppercase tracking-[0.07em] text-[#85858e]">
            Alertas Atlas
          </p>
          <p className="mt-2 text-[28px] font-bold leading-none text-[#f2f2f0] tabular-nums">
            {schedule.warnings.length}
          </p>
        </article>
      </div>

      {/* Players roster editor */}
      <div className="rounded-[16px] border border-white/[0.08] bg-[#111114] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.07em] text-[#85858e]">
            Equipo AFK ({players.length})
          </h4>
          <form onSubmit={handleAddPlayer} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nombre o bot AFK"
              className="w-[155px] rounded-[9px] border border-white/12 bg-[#0b0b0f] px-2.5 py-1.5 text-[12.5px] text-[#f2f2f0] placeholder:text-[#85858e] focus:border-[#f2f2f0]/50 focus:outline-none"
            />
            <input
              type="number"
              min="0.5"
              max="24"
              step="0.5"
              value={newHours}
              onChange={(e) => setNewHours(e.target.value)}
              aria-label="Horas por día"
              className="w-[70px] rounded-[9px] border border-white/12 bg-[#0b0b0f] px-2.5 py-1.5 font-mono text-[12.5px] text-[#f2f2f0] focus:border-[#f2f2f0]/50 focus:outline-none tabular-nums"
            />
            <span className="text-[11.5px] text-[#85858e]">h/día</span>
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-[9px] bg-[#f2f2f0] px-3 py-1.5 text-[12px] font-semibold text-[#09090b] hover:bg-[#ffffff]"
            >
              <Plus className="h-3.5 w-3.5" />
              Añadir
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {players.map((p, idx) => (
            <div
              key={p.id}
              className="flex items-center justify-between gap-2 rounded-[11px] border border-white/[0.08] bg-[#0b0b0f] px-3 py-2"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: LANE_COLORS[idx % LANE_COLORS.length] }}
                />
                <input
                  type="text"
                  value={p.name}
                  onChange={(e) =>
                    savePlayers(
                      players.map((item) =>
                        item.id === p.id ? { ...item, name: e.target.value } : item
                      )
                    )
                  }
                  aria-label="Editar nombre de participante"
                  className="min-w-0 flex-1 bg-transparent text-[13px] font-medium text-[#f2f2f0] focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <input
                  type="number"
                  min="0.5"
                  max="24"
                  step="0.5"
                  value={p.hoursPerDay}
                  onChange={(e) =>
                    savePlayers(
                      players.map((item) =>
                        item.id === p.id
                          ? { ...item, hoursPerDay: Math.max(0.5, Math.min(24, Number(e.target.value) || 0.5)) }
                          : item
                      )
                    )
                  }
                  className="w-[54px] rounded-[7px] border border-white/10 bg-[#111114] px-1.5 py-1 text-right font-mono text-[12px] text-[#f2f2f0] tabular-nums focus:outline-none"
                />
                <span className="font-mono text-[10.5px] text-[#85858e]">h/d</span>
                {players.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Quitar ${p.name}`}
                    onClick={() => savePlayers(players.filter((item) => item.id !== p.id))}
                    className="rounded-[6px] p-1 text-[#85858e] hover:text-[#ff6b6b]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Horizontal Gantt-style lane schedule */}
      <div className="rounded-[16px] border border-white/[0.08] bg-[#111114] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.07em] text-[#85858e]">
            Líneas de turno optimizadas (LPT)
          </h4>
          <span className="font-mono text-[11px] text-[#85858e] tabular-nums">
            Total trabajo: {formatDuration(schedule.totalSequentialHours)}
          </span>
        </div>

        {schedule.assignments.length === 0 ? (
          <div className="rounded-[12px] border border-dashed border-white/15 py-10 text-center text-[13px] text-[#85858e]">
            No hay materias primas faltantes con FarmCard o tasa manual asignada. Ve a{' '}
            <strong className="text-[#f2f2f0]">Huecos</strong> o{' '}
            <strong className="text-[#f2f2f0]">FarmCards</strong> para generar turnos.
          </div>
        ) : (
          <div className="space-y-4">
            {schedule.playerLoads.map((load, idx) => {
              const color = LANE_COLORS[idx % LANE_COLORS.length];
              const myTasks = schedule.assignments.filter((a) => a.playerId === load.playerId);

              return (
                <div key={load.playerId} className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: color }}
                      />
                      <strong className="text-[#f2f2f0]">{load.playerName}</strong>
                      <span className="font-mono text-[11px] text-[#85858e] tabular-nums">
                        {load.hoursPerDay} h/día
                      </span>
                    </div>
                    <span className="font-mono text-[11.5px] text-[#b2b2b8] tabular-nums">
                      {formatDuration(load.totalHours)} · {load.daysNeeded.toFixed(1)} días
                    </span>
                  </div>

                  {/* Proportional Gantt track */}
                  <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, (load.daysNeeded / maxLaneDays) * 100)}%`,
                        backgroundColor: color,
                      }}
                    />
                  </div>

                  {myTasks.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-0.5">
                      {myTasks.map((t) => (
                        <div
                          key={`${load.playerId}-${t.itemId}`}
                          className="flex items-center justify-between gap-3 rounded-[11px] border border-white/[0.07] bg-[#0b0b0f] px-3 py-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <CubeIcon itemId={t.itemId} className="h-7 w-7" />
                            <div className="min-w-0">
                              <p className="truncate text-[13px] font-semibold text-[#f2f2f0]">
                                {t.farmName}
                              </p>
                              <p className="truncate text-[11.5px] text-[#85858e] tabular-nums">
                                {formatNumber(t.missingCount)} {t.itemName}
                                {t.atlasCoords && (
                                  <span className="ml-1.5 inline-flex items-center gap-0.5 font-mono text-[10.5px] text-[#b2b2b8]">
                                    <MapPin className="h-2.5 w-2.5" />
                                    {t.atlasDimension} {t.atlasCoords.x},{t.atlasCoords.z}
                                  </span>
                                )}
                              </p>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-mono text-[12px] font-semibold text-[#f2f2f0] tabular-nums">
                              {formatDuration(t.hoursRequired)}
                            </p>
                            {t.atlasStatus && (
                              <span className="font-mono text-[10px] uppercase text-[#85858e]">
                                {t.atlasStatus}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Atlas cross-module warnings */}
      {schedule.warnings.length > 0 && (
        <div className="rounded-[16px] border border-[#f5b84a]/30 bg-[#f5b84a]/[0.06] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="inline-flex items-center gap-2 text-[14px] font-semibold text-[#f4d9a4]">
              <AlertTriangle className="h-4 w-4 text-[#f5b84a]" />
              Advertencias detectadas desde Atlas ({schedule.warnings.length})
            </h4>
            <button
              type="button"
              onClick={onOpenAtlas}
              className="text-[12px] font-semibold text-[#f2f2f0] hover:underline"
            >
              Abrir Atlas →
            </button>
          </div>
          <ul className="space-y-1.5 text-[12.5px] text-[#e8d9be]">
            {schedule.warnings.map((w) => (
              <li key={w.id} className="rounded-[10px] border border-white/[0.06] bg-[#0b0b0f]/75 px-3 py-2">
                <strong className={w.severity === 'critical' ? 'text-[#ffb3ad]' : 'text-[#f4d9a4]'}>
                  {w.severity === 'critical' ? '[CRÍTICO] ' : '[AVISO] '}
                  {w.title}:
                </strong>{' '}
                <span className="text-[#b2b2b8]">{w.detail}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
