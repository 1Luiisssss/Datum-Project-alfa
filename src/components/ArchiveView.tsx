import { useMemo, useRef, useState } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import { downloadTextFile } from '../lib/farmcard';
import { formatNumber } from '../lib/planner';
import {
  buildUnifiedBackup,
  parseAndRestoreUnifiedBackup,
  readBackupModuleCounts,
  type RestoreBackupResult,
} from '../lib/storage';
import type { ProjectPlan, WorkspaceState } from '../types/datum';

interface ArchiveViewProps {
  project: ProjectPlan;
  workspace: WorkspaceState;
  storageRevision: number;
  onUpdateServerName: (name: string) => void;
  onRestoreBackup: (result: RestoreBackupResult) => void;
  onResetWorkspace: () => void;
  onResetModules: () => void;
}

export function ArchiveView({
  project,
  workspace,
  storageRevision,
  onUpdateServerName,
  onRestoreBackup,
  onResetWorkspace,
  onResetModules,
}: ArchiveViewProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [restoreSummary, setRestoreSummary] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmResetModules, setConfirmResetModules] = useState(false);

  const moduleCounts = useMemo(() => {
    void storageRevision;
    return readBackupModuleCounts();
  }, [storageRevision]);

  const meta = project.meta;
  const totalBlocks = meta.totalBlocks ?? project.materials.reduce((a, m) => a + m.count, 0);

  const handleImportJson = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setRestoreSummary(null);
    try {
      const text = await file.text();
      const result = parseAndRestoreUnifiedBackup(text);
      onRestoreBackup(result);
      const parts = [
        `${result.plan.projects.length} proyectos`,
        `${result.plan.farmCards.length} FarmCards`,
        `${result.plan.customRecipes.length} recetas`,
      ];
      if (result.restoredCanary) parts.push(`${result.canaryCount} mods (Canary)`);
      if (result.restoredAtlas) parts.push(`${result.atlasCount} máquinas (Atlas)`);
      setRestoreSummary(
        result.restoredCanary || result.restoredAtlas
          ? `Respaldo unificado restaurado: ${parts.join(' · ')}.`
          : `Respaldo v1 de Plan restaurado: ${parts.join(' · ')}. Se conservaron Canary y Atlas locales.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo leer el respaldo JSON.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
      {/* Sobre el archivo */}
      <article className="rounded-[16px] border border-white/[0.08] bg-[#111114] p-[18px]">
        <h3 className="mb-3.5 flex items-center gap-2 text-[15px] font-semibold text-[#f2f2f0]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#f2f2f0]" />
          Sobre el archivo
        </h3>
        <dl className="grid grid-cols-[minmax(100px,135px)_1fr] gap-y-2 gap-x-3 text-[13.5px]">
          <dt className="text-[#85858e]">Nombre</dt>
          <dd className="text-[#f2f2f0] break-words">{project.name}</dd>
          <dt className="text-[#85858e]">Archivo</dt>
          <dd className="font-mono text-[12.5px] text-[#f2f2f0] break-all">{meta.fileName}</dd>
          <dt className="text-[#85858e]">Formato</dt>
          <dd className="font-mono text-[12.5px] text-[#b2b2b8]">{meta.format}</dd>
          <dt className="text-[#85858e]">Autor / Servidor</dt>
          <dd className="text-[#f2f2f0]">{meta.author || project.serverName}</dd>
          <dt className="text-[#85858e]">Dimensiones</dt>
          <dd className="font-mono text-[12.5px] text-[#f2f2f0] tabular-nums">
            {meta.dimensions
              ? `${meta.dimensions.x} × ${meta.dimensions.y} × ${meta.dimensions.z}`
              : 'Sin dato'}
          </dd>
          <dt className="text-[#85858e]">Bloques totales</dt>
          <dd className="font-mono text-[12.5px] text-[#f2f2f0] tabular-nums">
            {formatNumber(totalBlocks)}
          </dd>
          <dt className="text-[#85858e]">Versión MC</dt>
          <dd className="font-mono text-[12.5px] text-[#f2f2f0]">
            {meta.mcVersion || 'Sin dato'}
          </dd>
        </dl>
      </article>

      {/* Servidor & Respaldo local */}
      <article className="rounded-[16px] border border-white/[0.08] bg-[#111114] p-[18px] space-y-4">
        <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[#f2f2f0]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#f2f2f0]" />
          Servidor y respaldo local
        </h3>

        <div>
          <label className="mb-1 block font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#85858e]">
            Nombre del servidor
          </label>
          <input
            type="text"
            value={workspace.serverName}
            onChange={(e) => onUpdateServerName(e.target.value)}
            className="w-full rounded-[10px] border border-white/10 bg-[#0e0e11] px-3 py-2 text-[13.5px] text-[#f2f2f0] focus:border-[#f2f2f0] focus:outline-none"
          />
        </div>

        <p className="text-[12.5px] leading-[1.55] text-[#85858e]">
          Guardado automático en tu navegador ({workspace.projects.length} proyectos ·{' '}
          {workspace.farmCards.length} FarmCards · {workspace.customRecipes.length} recetas ·{' '}
          {moduleCounts.canaryMods} mods en Canary · {moduleCounts.atlasMachines} máquinas en Atlas).
          Descarga un JSON único para respaldar o compartir todo el servidor.
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                `datum-respaldo-${new Date().toISOString().slice(0, 10)}.json`,
                JSON.stringify(buildUnifiedBackup(workspace), null, 2),
                'application/json;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#f2f2f0] px-3.5 py-2 text-[12.5px] font-semibold text-[#09090b] hover:bg-[#ffffff] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Descargar JSON
          </button>

          <input
            ref={fileRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => void handleImportJson(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/15 bg-white/[0.04] px-3.5 py-2 text-[12.5px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08] whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Restaurar
          </button>

          {confirmReset ? (
            <button
              type="button"
              onClick={() => {
                onResetWorkspace();
                setConfirmReset(false);
              }}
              className="rounded-[10px] bg-[#ff6b6b] px-3 py-2 text-[12.5px] font-semibold text-[#2a0906] whitespace-nowrap"
            >
              Confirmar reinicio
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/10 px-3 py-2 text-[12.5px] text-[#b2b2b8] hover:text-[#ff6b6b] hover:border-[#ff6b6b]/40 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reiniciar Plan
            </button>
          )}

          {confirmResetModules ? (
            <button
              type="button"
              onClick={() => {
                onResetModules();
                setConfirmResetModules(false);
              }}
              className="rounded-[10px] bg-[#ff6b6b] px-3 py-2 text-[12.5px] font-semibold text-[#2a0906] whitespace-nowrap"
            >
              Confirmar Canary/Atlas
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmResetModules(true)}
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/10 px-3 py-2 text-[12.5px] text-[#b2b2b8] hover:text-[#ff6b6b] hover:border-[#ff6b6b]/40 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reiniciar Canary y Atlas
            </button>
          )}
        </div>

        {restoreSummary && (
          <div className="rounded-[10px] border border-[#52d19a]/35 bg-[#52d19a]/10 px-3 py-2 text-[12px] text-[#b6ebd4]">
            {restoreSummary}
          </div>
        )}

        {error && (
          <div className="rounded-[10px] border border-[#ff6b6b]/35 bg-[#ff6b6b]/10 px-3 py-2 text-[12px] text-[#ffb3ad]">
            {error}
          </div>
        )}
      </article>

      {/* Criterios y límites */}
      <article className="md:col-span-2 rounded-[16px] border border-white/[0.08] bg-[#111114] p-[18px]">
        <h3 className="mb-3.5 flex items-center gap-2 text-[15px] font-semibold text-[#f2f2f0]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#f2f2f0]" />
          Cómo se calcula: criterios y alcance (Fases 0–6)
        </h3>
        <ul className="grid gap-2.5 text-[13.5px] leading-[1.55] text-[#b2b2b8]">
          {[
            ['Normalización de bloques (Fase 0):', 'el cable de redstone cuenta como polvo de redstone; antorchas, letreros y estandartes de pared cuentan como su ítem; losas dobles suman 2; puertas y camas cuentan solo la mitad inferior; aire y fluidos se ignoran.'],
            ['Pilas y materias primas:', 'cada ítem respeta su pila real (64, 16 o 1) y las recetas se expanden recursivamente hasta materias primas base o ítems ya cubiertos por una FarmCard. Los valores fraccionarios se redondean hacia arriba al final (marcados con ≈).'],
            ['FarmCard, huecos, ROI y pronóstico (Fases 1–4):', 'formato YAML abierto con duración, TPS, MSPT, distancia AFK, chunk loading y tasas mínima, promedio y máxima para calcular tiempos reales, huecos de producción, retorno de inversión y ventana de fechas.'],
            ['Paleta y empaque en shulkers (Fases 5–6):', 'permite sustituir familias de bloques conservando conteos (con deshacer) y distribuir los faltantes en cajas de shulker de 27 espacios listas para llevar al sitio de obra.'],
            ['Visor 3D por capas y turnos AFK:', 'los archivos .litematic generan una vista 3D interactiva por capas guardada en IndexedDB (fuera del JSON de respaldo para mantenerlo ligero); el planificador AFK multi-jugador optimiza turnos LPT cruzando coordenadas, estado e interruptores de Atlas.'],
            ['Canary, Atlas e íconos locales:', 'Canary consulta compatibilidad, dependencias obligatorias y conflictos en Modrinth y exporta paquetes .mrpack locales; Atlas documenta coordenadas, estados, mantenimiento y carteles QR; los 1.537 íconos de Minecraft 26.2 están integrados en local con respaldo isométrico SVG.'],
            ['Privacidad y respaldo unificado:', 'todo se guarda en localStorage/IndexedDB sin servidores externos de cuentas (Discord webhook opcional directo desde el navegador). El respaldo JSON unificado incluye Plan, Canary y Atlas, y sigue aceptando respaldos v1 antiguos de solo Plan.'],
          ].map(([title, desc]) => (
            <li key={title} className="relative pl-4">
              <span className="absolute left-0 top-[0.58em] h-1.5 w-1.5 rounded-full bg-[#f2f2f0]/75" />
              <strong className="font-semibold text-[#f2f2f0]">{title}</strong> {desc}
            </li>
          ))}
        </ul>
      </article>
    </div>
  );
}
