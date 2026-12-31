import { useRef, useState } from 'react';
import { FolderOpen, Upload } from 'lucide-react';
import { CubeIcon } from './CubeIcon';
import { formatNumber, formatStacksOnly } from '../lib/planner';
import type { PlannedMaterialRow, ProjectPlan } from '../types/datum';

interface HeroViewProps {
  previewProject: ProjectPlan;
  previewMaterialCount: number;
  previewRawCount: number;
  previewBoxes: number;
  previewRows: PlannedMaterialRow[];
  projects: ProjectPlan[];
  onPickFiles: (files: FileList | null) => void;
  onOpenProject: (projectId: string) => void;
  onOpenFarmCards: () => void;
  onOpenDrive: () => void;
  busy: boolean;
}

export function HeroView({
  previewProject,
  previewMaterialCount,
  previewRawCount,
  previewBoxes,
  previewRows,
  projects,
  onPickFiles,
  onOpenProject,
  onOpenFarmCards,
  onOpenDrive,
  busy,
}: HeroViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const openPicker = () => {
    if (inputRef.current) {
      inputRef.current.value = '';
      inputRef.current.click();
    }
  };

  return (
    <section
      className="relative z-10 mx-auto grid w-full max-w-[1140px] grid-cols-1 lg:grid-cols-[minmax(0,1.04fr)_minmax(0,0.96fr)] gap-10 lg:gap-12 items-start px-4 sm:px-6 pt-8 sm:pt-12 pb-16 animate-rise"
      aria-labelledby="hero-title"
    >
      {/* Left copy column */}
      <div className="lg:pt-2">
        <p className="mb-4 font-mono text-[11.5px] font-medium uppercase tracking-[0.1em] text-[#e5a93c]">
          Módulo Plan · Fases 0–6
        </p>

        <h1
          id="hero-title"
          className="mb-5 text-[clamp(2.3rem,4.5vw,3.9rem)] font-bold leading-[1.03] tracking-[-0.04em] text-[#f2f2f0] [text-wrap:balance]"
        >
          De un <span className="text-[#e5a93c] whitespace-nowrap">.litematic</span> a tu lista de materiales.
        </h1>

        <p className="mb-7 max-w-[53ch] text-[16px] sm:text-[17.5px] leading-[1.6] text-[#b2b2b8]">
          Sube un schematic y mira al instante cuántos materiales necesitas, a cuántas{' '}
          <strong className="font-semibold text-[#f2f2f0]">pilas</strong> y{' '}
          <strong className="font-semibold text-[#f2f2f0]">cajas de shulker</strong> equivalen,
          y qué <strong className="font-semibold text-[#f2f2f0]">materias primas</strong> salen
          según receta — cruzadas con tus fichas{' '}
          <strong className="font-semibold text-[#f2f2f0]">FarmCard</strong>.
        </p>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={openPicker}
            className="inline-flex items-center justify-center gap-2 rounded-[14px] bg-[#f2f2f0] px-5 py-3 text-[15px] font-semibold text-[#09090b] shadow-[0_6px_18px_rgba(0,0,0,0.42)] hover:bg-[#ffffff] active:translate-y-[1px] disabled:opacity-60 transition-all whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-[18px] h-[18px]" />
            Elegir archivo .litematic
          </button>

          <button
            type="button"
            onClick={onOpenDrive}
            className="inline-flex items-center justify-center gap-2 rounded-[14px] border border-white/15 bg-white/[0.04] px-4 py-3 text-[15px] font-semibold text-[#f2f2f0] hover:border-[#f2f2f0]/45 hover:bg-white/[0.08] transition-colors whitespace-nowrap cursor-pointer"
          >
            <FolderOpen className="w-[18px] h-[18px] text-[#f2f2f0]" />
            Google Drive
          </button>

          <button
            type="button"
            onClick={() => onOpenProject(previewProject.id)}
            className="inline-flex items-center justify-center rounded-[14px] border border-white/15 bg-white/[0.04] px-5 py-3 text-[15px] font-semibold text-[#f2f2f0] hover:border-white/25 hover:bg-white/[0.08] transition-colors whitespace-nowrap cursor-pointer"
          >
            Probar con {previewProject.name.toLowerCase().includes('hierro') ? 'granja de hierro' : 'el ejemplo'}
          </button>
        </div>

        <p className="mt-3.5 max-w-[54ch] text-[13px] leading-[1.55] text-[#85858e]">
          Tu archivo se lee en tu navegador. Admite{' '}
          <span className="font-mono text-[#b2b2b8]">.litematic</span>,{' '}
          <span className="font-mono text-[#b2b2b8]">.schem/.schematic</span>, listas{' '}
          <span className="font-mono text-[#b2b2b8]">.txt/.csv</span>, fichas{' '}
          <span className="font-mono text-[#b2b2b8]">.yaml</span> FarmCard y paquetes{' '}
          <span className="font-mono text-[#b2b2b8]">.zip</span> (incluye íconos{' '}
          <span className="font-mono text-[#b2b2b8]">.png</span>) — local o desde Google Drive.
        </p>

        {/* Feature list 01 / 02 / 03 */}
        <ul className="mt-8 grid gap-3.5 border-t border-white/[0.08] pt-6">
          <li className="flex items-start gap-3.5 text-[13.5px] leading-[1.55] text-[#b2b2b8]">
            <span className="pt-0.5 font-mono text-[11.5px] tracking-[0.04em] text-[#f2f2f0]">01</span>
            <span>
              <strong className="font-semibold text-[#f2f2f0]">Materiales, pilas y shulkers</strong>{' '}
              con tamaño de pila real (64, 16 o 1) y sin contar cajas dentro de otras cajas.
            </span>
          </li>
          <li className="flex items-start gap-3.5 text-[13.5px] leading-[1.55] text-[#b2b2b8]">
            <span className="pt-0.5 font-mono text-[11.5px] tracking-[0.04em] text-[#f2f2f0]">02</span>
            <span>
              <strong className="font-semibold text-[#f2f2f0]">Materias primas y recetas</strong>{' '}
              con desglose de origen porcentual para saber qué bloque consume cada recurso.
            </span>
          </li>
          <li className="flex items-start gap-3.5 text-[13.5px] leading-[1.55] text-[#b2b2b8]">
            <span className="pt-0.5 font-mono text-[11.5px] tracking-[0.04em] text-[#f2f2f0]">03</span>
            <span>
              <strong className="font-semibold text-[#f2f2f0]">Tiempos reales, huecos, ROI y pronóstico</strong>{' '}
              apoyados en tus{' '}
              <button
                type="button"
                onClick={onOpenFarmCards}
                className="underline decoration-dotted underline-offset-4 text-[#f2f2f0] hover:text-[#ffffff] cursor-pointer"
              >
                fichas FarmCard
              </button>
              .
            </span>
          </li>
        </ul>

        {/* Quick saved projects switcher when user has multiple */}
        {projects.length > 0 && (
          <div className="mt-6 flex flex-wrap items-center gap-2 text-[12px] text-[#85858e]">
            <span>Proyectos guardados:</span>
            {projects.slice(0, 4).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onOpenProject(p.id)}
                className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1 font-medium text-[#b2b2b8] hover:border-[#f2f2f0]/40 hover:text-[#f2f2f0] transition-colors whitespace-nowrap cursor-pointer"
              >
                {p.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Right dropzone + preview card column */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-1">
        <div
          onClick={openPicker}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            onPickFiles(e.dataTransfer.files);
          }}
          className={`relative rounded-[20px] border-[1.5px] border-dashed px-6 py-7 text-center cursor-pointer transition-all ${
            dragging
              ? 'border-[#f2f2f0] border-solid bg-[#f2f2f0]/10 scale-[1.01]'
              : 'border-white/20 bg-[#111114]/75 hover:border-[#f2f2f0]/40 hover:bg-[#f2f2f0]/[0.05]'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".litematic,.schem,.schematic,.txt,.csv,.yaml,.yml,.json,.zip,.png"
            onChange={(e) => onPickFiles(e.target.files)}
            className="hidden"
          />
          <div
            className={`mx-auto mb-3.5 grid h-[68px] w-[68px] place-items-center rounded-[20px] border transition-colors ${
              dragging
                ? 'border-transparent bg-[#f2f2f0] text-[#09090b]'
                : 'border-white/[0.08] bg-gradient-to-b from-white/[0.06] to-white/[0.015] text-[#f2f2f0]'
            }`}
          >
            <Upload className="w-8 h-8" />
          </div>
          <p className="text-[18px] font-semibold tracking-[-0.015em] text-[#f2f2f0]">
            Arrastra tu{' '}
            <code className="rounded-[7px] bg-white/[0.07] px-1.5 py-0.5 font-mono text-[0.86em] font-medium text-[#f2f2f0]">
              .litematic
            </code>{' '}
            acá
          </p>
          <p className="mt-1 text-[14px] text-[#b2b2b8]">
            o{' '}
            <span className="font-semibold text-[#f2f2f0] underline decoration-dotted underline-offset-[3px]">
              búscalo en tu equipo
            </span>
          </p>
          <p className="mt-3 font-mono text-[11.5px] tracking-[0.02em] text-[#85858e]">
            .litematic · .schem · .schematic · .txt/.csv · .yaml · .zip / .png
          </p>
        </div>

        {/* Live preview card matching Datum design */}
        <article className="rounded-[20px] border border-white/[0.08] bg-gradient-to-b from-[#16161a]/95 to-[#0e0e11]/95 p-[18px] shadow-[0_24px_60px_rgba(0,0,0,0.32)]">
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="mb-1 font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] text-[#85858e]">
                Vista previa del resultado
              </p>
              <h2 className="truncate text-[19px] font-semibold tracking-[-0.02em] text-[#f2f2f0]">
                {previewProject.name}
              </h2>
            </div>
            <span className="shrink-0 whitespace-nowrap font-mono text-[10.5px] font-medium text-[#52d19a]">
              MC {previewProject.meta.mcVersion || '26.3'}
            </span>
          </header>

          <p className="mt-1.5 truncate font-mono text-[11.5px] text-[#85858e]">
            {previewProject.meta.fileName} · {previewProject.serverName}
            {previewProject.meta.dimensions
              ? ` · ${previewProject.meta.dimensions.x} × ${previewProject.meta.dimensions.y} × ${previewProject.meta.dimensions.z}`
              : ''}
          </p>

          <dl className="my-3.5 grid grid-cols-3 gap-2">
            <div className="rounded-[12px] border border-white/[0.08] bg-white/[0.03] px-2.5 py-2.5">
              <dt className="mb-1 font-mono text-[9.5px] uppercase tracking-[0.05em] text-[#85858e]">
                Materiales
              </dt>
              <dd className="text-[22px] font-bold leading-none tracking-[-0.02em] text-[#f2f2f0] tabular-nums">
                {formatNumber(previewMaterialCount)}
              </dd>
            </div>
            <div className="rounded-[12px] border border-white/[0.08] bg-white/[0.03] px-2.5 py-2.5">
              <dt className="mb-1 font-mono text-[9.5px] uppercase tracking-[0.05em] text-[#85858e]">
                Mat. primas
              </dt>
              <dd className="text-[22px] font-bold leading-none tracking-[-0.02em] text-[#f2f2f0] tabular-nums">
                {formatNumber(previewRawCount)}
              </dd>
            </div>
            <div className="rounded-[12px] border border-[#f2f2f0]/35 bg-[#f2f2f0]/[0.08] px-2.5 py-2.5">
              <dt className="mb-1 font-mono text-[9.5px] uppercase tracking-[0.05em] text-[#b2b2b8]">
                Shulkers
              </dt>
              <dd className="text-[22px] font-bold leading-none tracking-[-0.02em] text-[#f2f2f0] tabular-nums">
                {formatNumber(previewBoxes)}
              </dd>
            </div>
          </dl>

          <ul className="grid gap-1">
            {previewRows.slice(0, 3).map((row, idx) => (
              <li
                key={`${row.itemId}-${idx}`}
                className={`grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-[10px] px-2 py-1.5 ${
                  idx % 2 === 0 ? 'bg-white/[0.026]' : ''
                }`}
              >
                <CubeIcon itemId={row.itemId} className="w-7 h-[30px]" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[13.5px] font-medium text-[#f2f2f0]">
                    <span className="truncate">{row.name}</span>
                    {row.isRaw && (
                      <span className="shrink-0 font-mono text-[9.5px] uppercase tracking-[0.05em] text-[#e5a93c]">
                        · prima
                      </span>
                    )}
                  </div>
                  <span className="block truncate font-mono text-[11px] text-[#85858e]">
                    {formatStacksOnly(row.totalRequired, row.stackSize)}
                    {row.shulkers > 0 ? ` · ${row.shulkers} ${row.shulkers === 1 ? 'caja' : 'cajas'}` : ''}
                  </span>
                </div>
                <span className="font-mono text-[13.5px] font-semibold text-[#f2f2f0] tabular-nums whitespace-nowrap">
                  {row.exactRequired && Math.abs(row.exactRequired - row.totalRequired) > 1e-6 && (
                    <span className="mr-0.5 text-[#f2f2f0]">≈</span>
                  )}
                  {formatNumber(row.totalRequired)}
                </span>
              </li>
            ))}
          </ul>

          <footer className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.08] pt-2.5 text-[11.5px] text-[#85858e]">
            <span className="truncate">
              Muestra: {previewProject.name} ({previewProject.serverName}).
            </span>
            <button
              type="button"
              onClick={() => onOpenProject(previewProject.id)}
              className="shrink-0 font-medium text-[#f2f2f0] hover:underline whitespace-nowrap cursor-pointer"
            >
              Abrir análisis →
            </button>
          </footer>
        </article>
      </div>
    </section>
  );
}
