import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Copy,
  FileCode2,
  MapPin,
  Plus,
  Power,
  QrCode,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { AtlasQrModal } from './AtlasQrModal';
import { AtlasToolsPanel } from './AtlasToolsPanel';
import { CubeIcon } from './CubeIcon';
import type {
  AtlasMachine,
  MachineCategory,
  MachineDimension,
  MachineStatus,
} from '../types/atlas';
import type { FarmCard, ProjectPlan } from '../types/datum';

const STORAGE_KEY = 'datum_atlas_v1';

interface AtlasViewProps {
  serverName: string;
  projects: ProjectPlan[];
  farmCards: FarmCard[];
  initialMachineId?: string | null;
  onClearInitialMachine?: () => void;
  onOpenProject: (projectId: string) => void;
  onOpenFarmCards: () => void;
  onCopyText: (text: string) => void;
  onToast: (text: string, isError?: boolean) => void;
}

const CATEGORIES: MachineCategory[] = [
  'Granja',
  'Almacenamiento',
  'Procesamiento',
  'Transporte',
  'Utilidad',
];

const DIMENSIONS: MachineDimension[] = ['Overworld', 'Nether', 'End'];

const STATUS_META: Record<
  MachineStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  operativa: {
    label: 'Operativa',
    badgeClass: 'border-[#52d19a]/35 bg-[#52d19a]/[0.1] text-[#8be6be]',
    dotClass: 'bg-[#52d19a]',
  },
  mantenimiento: {
    label: 'En mantenimiento',
    badgeClass: 'border-[#f5b84a]/35 bg-[#f5b84a]/[0.1] text-[#f4d9a4]',
    dotClass: 'bg-[#f5b84a]',
  },
  apagada: {
    label: 'Apagada',
    badgeClass: 'border-white/15 bg-white/[0.05] text-[#b2b2b8]',
    dotClass: 'bg-[#85858e]',
  },
  fallos: {
    label: 'Con fallos',
    badgeClass: 'border-[#ff6b6b]/40 bg-[#ff6b6b]/[0.1] text-[#ffb3ad]',
    dotClass: 'bg-[#ff6b6b]',
  },
};

function createSampleMachines(
  projects: ProjectPlan[],
  farmCards: FarmCard[],
  serverName: string
): AtlasMachine[] {
  const ironProject = projects.find((p) => p.name.toLowerCase().includes('hierro'));
  const ironCard = farmCards.find(
    (f) => f.id === 'fc-granja-de-hierro-1' || f.maquina === 'granja-de-hierro-1'
  );
  const storageProject = projects.find((p) => p.name.toLowerCase().includes('almacen'));

  return [
    {
      id: 'atlas-iron-quad',
      name: 'Granja de Hierro Cuádruple',
      category: 'Granja',
      status: 'operativa',
      dimension: 'Overworld',
      coords: { x: 142, y: 98, z: -216 },
      owner: serverName,
      hasKillSwitch: true,
      mobLimitNote: '4 módulos · 12 aldeanos + 4 zombis (cumple límite por chunk)',
      description: 'Genera lingotes de hierro para tolvas, rieles y almacenamiento principal.',
      linkedProjectId: ironProject?.id,
      linkedFarmCardId: ironCard?.id,
      logs: [
        {
          id: 'log-1',
          date: '2026-12-22',
          author: 'ezryn',
          note: 'Medición de 3 h validada con TPS 20.0 y MSPT 12.4.',
        },
      ],
      updatedAt: new Date().toISOString(),
    },
    ...(storageProject
      ? [
          {
            id: 'atlas-storage-v2',
            name: storageProject.name,
            category: 'Almacenamiento' as MachineCategory,
            status: 'mantenimiento' as MachineStatus,
            dimension: 'Overworld' as MachineDimension,
            coords: { x: 0, y: 72, z: 0 },
            owner: serverName,
            hasKillSwitch: true,
            mobLimitNote: 'Sin entidades hostiles. Filtros con tolvas bloqueables.',
            description: 'Sala principal de clasificación y almacenamiento del spawn.',
            linkedProjectId: storageProject.id,
            logs: [
              {
                id: 'log-2',
                date: '2026-12-24',
                author: 'ezryn',
                note: 'Revisando filtros de cobre y losas superiores.',
              },
            ],
            updatedAt: new Date().toISOString(),
          },
        ]
      : []),
  ];
}

function loadAtlasMachines(
  projects: ProjectPlan[],
  farmCards: FarmCard[],
  serverName: string
): AtlasMachine[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AtlasMachine[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return createSampleMachines(projects, farmCards, serverName);
}

const EMPTY_FORM: Omit<AtlasMachine, 'id' | 'logs' | 'updatedAt'> = {
  name: '',
  category: 'Granja',
  status: 'operativa',
  dimension: 'Overworld',
  coords: { x: 0, y: 64, z: 0 },
  owner: '',
  hasKillSwitch: true,
  mobLimitNote: '',
  description: '',
  linkedProjectId: undefined,
  linkedFarmCardId: undefined,
};

export function AtlasView({
  serverName,
  projects,
  farmCards,
  initialMachineId,
  onClearInitialMachine,
  onOpenProject,
  onOpenFarmCards,
  onCopyText,
  onToast,
}: AtlasViewProps) {
  const [machines, setMachines] = useState<AtlasMachine[]>(() =>
    loadAtlasMachines(projects, farmCards, serverName)
  );
  const [search, setSearch] = useState('');
  const [dimFilter, setDimFilter] = useState<'all' | MachineDimension>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | MachineStatus>('all');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<Omit<AtlasMachine, 'id' | 'logs' | 'updatedAt'>>(EMPTY_FORM);
  const [qrMachine, setQrMachine] = useState<AtlasMachine | null>(null);

  const [logDrafts, setLogDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!initialMachineId) return;
    const found = machines.find((m) => m.id === initialMachineId);
    if (found) {
      setQrMachine(found);
    }
    onClearInitialMachine?.();
  }, [initialMachineId, machines, onClearInitialMachine]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(machines));
    } catch {
      // ignore
    }
  }, [machines]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return machines.filter((m) => {
      if (dimFilter !== 'all' && m.dimension !== dimFilter) return false;
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (q) {
        const hay = `${m.name} ${m.category} ${m.owner} ${m.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [machines, search, dimFilter, statusFilter]);

  const counts = useMemo(() => {
    return {
      total: machines.length,
      operativas: machines.filter((m) => m.status === 'operativa').length,
      conFallos: machines.filter((m) => m.status === 'fallos' || m.status === 'mantenimiento').length,
      conInterruptor: machines.filter((m) => m.hasKillSwitch).length,
    };
  }, [machines]);

  const openNew = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, owner: serverName });
    setShowForm(true);
  };

  const openEdit = (m: AtlasMachine) => {
    setEditingId(m.id);
    setForm({
      name: m.name,
      category: m.category,
      status: m.status,
      dimension: m.dimension,
      coords: { ...m.coords },
      owner: m.owner,
      hasKillSwitch: m.hasKillSwitch,
      mobLimitNote: m.mobLimitNote,
      description: m.description,
      linkedProjectId: m.linkedProjectId,
      linkedFarmCardId: m.linkedFarmCardId,
    });
    setShowForm(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      onToast('Escribe un nombre para la máquina.', true);
      return;
    }
    const now = new Date().toISOString();
    if (editingId) {
      setMachines((prev) =>
        prev.map((m) => (m.id === editingId ? { ...m, ...form, updatedAt: now } : m))
      );
      onToast(`Máquina «${form.name}» actualizada.`);
    } else {
      const next: AtlasMachine = {
        ...form,
        id: `atlas-${Date.now().toString(36)}`,
        logs: [
          {
            id: `log-${Date.now().toString(36)}`,
            date: now.slice(0, 10),
            author: form.owner || serverName,
            note: 'Registrada en el catálogo Atlas.',
          },
        ],
        updatedAt: now,
      };
      setMachines((prev) => [next, ...prev]);
      onToast(`Máquina «${form.name}» registrada en Atlas.`);
    }
    setShowForm(false);
    setEditingId(null);
  };

  const handleAddLog = (machineId: string) => {
    const note = (logDrafts[machineId] ?? '').trim();
    if (!note) return;
    setMachines((prev) =>
      prev.map((m) =>
        m.id === machineId
          ? {
              ...m,
              updatedAt: new Date().toISOString(),
              logs: [
                {
                  id: `log-${Date.now().toString(36)}`,
                  date: new Date().toISOString().slice(0, 10),
                  author: serverName,
                  note,
                },
                ...m.logs,
              ],
            }
          : m
      )
    );
    setLogDrafts((prev) => ({ ...prev, [machineId]: '' }));
    onToast('Nota de mantenimiento agregada.');
  };

  const handleCopyCard = (m: AtlasMachine) => {
    const fc = farmCards.find((f) => f.id === m.linkedFarmCardId);
    const out = fc?.resultados[0];
    const text = [
      `**${m.name}** · ${m.category} (${STATUS_META[m.status].label})`,
      `Ubicación: ${m.dimension} (${m.coords.x}, ${m.coords.y}, ${m.coords.z})`,
      `Interruptor de apagado: ${m.hasKillSwitch ? 'Sí' : 'Pendiente'}`,
      out
        ? `Rendimiento medido: ~${out.por_hora.promedio.toLocaleString('es-CL')}/h de ${out.item}`
        : null,
      m.mobLimitNote ? `Reglas: ${m.mobLimitNote}` : null,
      m.description ? `Notas: ${m.description}` : null,
    ]
      .filter(Boolean)
      .join('\n');
    onCopyText(text);
  };

  return (
    <section className="mx-auto w-full max-w-[1140px] px-4 sm:px-6 pt-7 pb-16 animate-rise space-y-4">
      {/* Header */}
      <div className="rounded-[22px] border border-white/[0.08] bg-[#111114] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#f2f2f0]">
              <Compass className="h-3.5 w-3.5" />
              Datum · Atlas Técnico · {serverName}
            </p>
            <h1 className="mt-1 text-[clamp(1.6rem,3vw,2.2rem)] font-bold tracking-[-0.03em] text-[#f2f2f0]">
              Catálogo vivo de máquinas
            </h1>
            <p className="mt-1.5 max-w-[65ch] text-[14px] leading-[1.6] text-[#b2b2b8]">
              Documenta ubicación, estado operativo, interruptor de apagado, límite de mobs por
              chunk e historial de mantenimiento vinculado a tus proyectos y fichas FarmCard.
            </p>
          </div>

          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 rounded-[12px] bg-[#f2f2f0] px-4 py-2.5 text-[13.5px] font-semibold text-[#09090b] shadow-[0_8px_24px_rgba(242,242,240,0.22)] hover:bg-[#ffffff] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Registrar máquina
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-2.5 border-t border-white/[0.07] pt-4">
          <div className="rounded-[12px] border border-white/[0.07] bg-white/[0.025] px-3.5 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.07em] text-[#85858e]">
              Registradas
            </p>
            <p className="mt-1 text-[24px] font-bold leading-none text-[#f2f2f0] tabular-nums">
              {counts.total}
            </p>
          </div>
          <div className="rounded-[12px] border border-[#52d19a]/25 bg-[#52d19a]/[0.05] px-3.5 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.07em] text-[#8be6be]">
              Operativas
            </p>
            <p className="mt-1 text-[24px] font-bold leading-none text-[#52d19a] tabular-nums">
              {counts.operativas}
            </p>
          </div>
          <div className="rounded-[12px] border border-[#f5b84a]/25 bg-[#f5b84a]/[0.05] px-3.5 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.07em] text-[#f4d9a4]">
              Mantenimiento / Fallos
            </p>
            <p className="mt-1 text-[24px] font-bold leading-none text-[#f5b84a] tabular-nums">
              {counts.conFallos}
            </p>
          </div>
          <div className="rounded-[12px] border border-[#f2f2f0]/30 bg-[#f2f2f0]/[0.06] px-3.5 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.07em] text-[#b2b2b8]">
              Con apagado
            </p>
            <p className="mt-1 text-[24px] font-bold leading-none text-[#f2f2f0] tabular-nums">
              {counts.conInterruptor}/{counts.total}
            </p>
          </div>
        </div>
      </div>

      {/* MSPT Budget & Nether/Overworld Portal Calculator */}
      <AtlasToolsPanel
        machines={machines}
        farmCards={farmCards}
        onCopyText={onCopyText}
      />

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#85858e]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar máquinas por nombre, categoría o responsable…"
            className="w-full rounded-[11px] border border-white/10 bg-[#111114] py-2 pl-9 pr-3 text-[13px] text-[#f2f2f0] placeholder:text-[#85858e] focus:border-[#f2f2f0]/50 focus:outline-none"
          />
        </div>

        <select
          value={dimFilter}
          onChange={(e) => setDimFilter(e.target.value as 'all' | MachineDimension)}
          className="rounded-[10px] border border-white/10 bg-[#111114] px-3 py-2 text-[12.5px] text-[#f2f2f0]"
        >
          <option value="all">Todas las dimensiones</option>
          {DIMENSIONS.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | MachineStatus)}
          className="rounded-[10px] border border-white/10 bg-[#111114] px-3 py-2 text-[12.5px] text-[#f2f2f0]"
        >
          <option value="all">Todos los estados</option>
          {(Object.keys(STATUS_META) as MachineStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_META[s].label}
            </option>
          ))}
        </select>
      </div>

      {/* Machine cards */}
      {filtered.length === 0 ? (
        <div className="grid place-items-center rounded-[18px] border border-dashed border-white/15 bg-[#0e0e12]/60 py-14 text-center">
          <Compass className="h-9 w-9 text-[#85858e]" />
          <p className="mt-2.5 text-[15px] font-semibold text-[#f2f2f0]">
            No hay máquinas que coincidan con el filtro
          </p>
          <p className="mt-1 text-[13px] text-[#85858e]">
            Registra una nueva máquina para empezar a documentar {serverName}.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {filtered.map((m) => {
            const st = STATUS_META[m.status];
            const linkedProject = projects.find((p) => p.id === m.linkedProjectId);
            const linkedCard = farmCards.find((f) => f.id === m.linkedFarmCardId);
            const mainOut = linkedCard?.resultados[0];

            return (
              <article
                key={m.id}
                className="flex flex-col justify-between gap-3 rounded-[18px] border border-white/[0.08] bg-[#111114] p-4 sm:p-5"
              >
                <div className="space-y-3">
                  <header className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      {mainOut && (
                        <CubeIcon
                          itemId={mainOut.item}
                          className="w-10 h-10 mt-0.5 drop-shadow-[0_4px_6px_rgba(0,0,0,0.38)]"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-medium ${st.badgeClass}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${st.dotClass}`} />
                            {st.label}
                          </span>
                          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10.5px] text-[#b2b2b8]">
                            {m.category}
                          </span>
                        </div>
                        <h2 className="mt-2 text-[18px] font-bold tracking-[-0.02em] text-[#f2f2f0]">
                          {m.name}
                        </h2>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setQrMachine(m)}
                        aria-label="Ver cartel QR"
                        title="Ver cartel QR"
                        className="rounded-[8px] border border-[#f2f2f0]/35 bg-[#f2f2f0]/[0.1] p-1.5 text-[#e5a93c] hover:bg-[#f2f2f0]/[0.2]"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyCard(m)}
                        aria-label="Copiar ficha para Discord"
                        className="rounded-[8px] border border-white/10 bg-white/[0.03] p-1.5 text-[#b2b2b8] hover:text-[#f2f2f0]"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(m)}
                        aria-label="Editar máquina"
                        className="rounded-[8px] border border-white/10 bg-white/[0.03] p-1.5 text-[#b2b2b8] hover:text-[#f2f2f0]"
                      >
                        <Wrench className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMachines((prev) => prev.filter((item) => item.id !== m.id));
                          onToast(`«${m.name}» eliminada de Atlas.`);
                        }}
                        aria-label="Eliminar máquina"
                        className="rounded-[8px] border border-white/10 bg-white/[0.03] p-1.5 text-[#b2b2b8] hover:border-[#ff6b6b]/40 hover:text-[#ffb3ad]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </header>

                  {m.description && (
                    <p className="text-[13.5px] leading-[1.55] text-[#b2b2b8]">{m.description}</p>
                  )}

                  {/* Coords + rules strip */}
                  <div className="flex flex-wrap items-center gap-2 text-[12px]">
                    <button
                      type="button"
                      onClick={() => onCopyText(`/tp @s ${m.coords.x} ${m.coords.y} ${m.coords.z}`)}
                      className="inline-flex items-center gap-1.5 rounded-[9px] border border-white/10 bg-[#0b0b0f] px-2.5 py-1 font-mono text-[#f2f2f0] hover:border-[#f2f2f0]/45"
                      title="Copiar comando /tp"
                    >
                      <MapPin className="h-3.5 w-3.5 text-[#f2f2f0]" />
                      {m.dimension} · {m.coords.x}, {m.coords.y}, {m.coords.z}
                    </button>

                    <span
                      className={`inline-flex items-center gap-1 rounded-[9px] border px-2.5 py-1 font-mono ${
                        m.hasKillSwitch
                          ? 'border-[#52d19a]/30 bg-[#52d19a]/[0.07] text-[#8be6be]'
                          : 'border-[#ff6b6b]/30 bg-[#ff6b6b]/[0.07] text-[#ffb3ad]'
                      }`}
                    >
                      <Power className="h-3 w-3" />
                      {m.hasKillSwitch ? 'Interruptor OK' : 'Sin interruptor'}
                    </span>

                    {mainOut && (
                      <span className="rounded-[9px] border border-white/10 bg-white/[0.03] px-2.5 py-1 font-mono text-[#f2f2f0]">
                        ~{mainOut.por_hora.promedio.toLocaleString('es-CL')}/h
                      </span>
                    )}
                    {linkedCard?.medicion?.mspt_promedio ? (
                      <span className="rounded-[9px] border border-white/10 bg-white/[0.03] px-2.5 py-1 font-mono text-[#b2b2b8] tabular-nums">
                        {linkedCard.medicion.mspt_promedio.toFixed(1)} mspt
                      </span>
                    ) : null}
                  </div>

                  {m.mobLimitNote && (
                    <p className="flex items-start gap-1.5 text-[12px] text-[#85858e]">
                      {m.hasKillSwitch ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#52d19a]" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#f5b84a]" />
                      )}
                      <span>{m.mobLimitNote}</span>
                    </p>
                  )}

                  {/* Linked Plan & FarmCard */}
                  {(linkedProject || linkedCard) && (
                    <div className="flex flex-wrap gap-1.5">
                      {linkedProject && (
                        <button
                          type="button"
                          onClick={() => onOpenProject(linkedProject.id)}
                          className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#f2f2f0]/35 bg-[#f2f2f0]/[0.08] px-2.5 py-1 text-[11.5px] font-medium text-[#e5a93c] hover:bg-[#f2f2f0]/[0.16]"
                        >
                          <FileCode2 className="h-3.5 w-3.5" />
                          Plan: {linkedProject.name}
                        </button>
                      )}
                      {linkedCard && (
                        <button
                          type="button"
                          onClick={onOpenFarmCards}
                          className="inline-flex items-center gap-1.5 rounded-[8px] border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11.5px] font-medium text-[#f2f2f0] hover:bg-white/[0.09]"
                        >
                          FarmCard: {linkedCard.maquina}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Maintenance log */}
                <div className="border-t border-white/[0.07] pt-3 space-y-2">
                  <p className="font-mono text-[10px] uppercase tracking-[0.07em] text-[#85858e]">
                    Historial ({m.logs.length})
                  </p>
                  <ul className="space-y-1 max-h-24 overflow-y-auto pr-1">
                    {m.logs.slice(0, 3).map((l) => (
                      <li key={l.id} className="text-[12px] text-[#b2b2b8]">
                        <span className="font-mono text-[11px] text-[#85858e]">{l.date}</span> ·{' '}
                        {l.note}
                      </li>
                    ))}
                  </ul>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleAddLog(m.id);
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      type="text"
                      value={logDrafts[m.id] ?? ''}
                      onChange={(e) =>
                        setLogDrafts((prev) => ({ ...prev, [m.id]: e.target.value }))
                      }
                      placeholder="Añadir nota de mantenimiento…"
                      className="flex-1 rounded-[9px] border border-white/10 bg-[#0b0b0f] px-2.5 py-1.5 text-[12px] text-[#f2f2f0] placeholder:text-[#85858e] focus:border-[#f2f2f0]/50 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded-[9px] border border-white/15 bg-white/[0.05] px-2.5 py-1.5 text-[12px] font-semibold text-[#f2f2f0] hover:bg-white/[0.1]"
                    >
                      Añadir
                    </button>
                  </form>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal form */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="w-full max-w-[600px] max-h-[90vh] overflow-y-auto rounded-[20px] border border-white/15 bg-[#111114] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.55)] space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#f2f2f0]">
                  Atlas Técnico
                </p>
                <h2 className="mt-0.5 text-[20px] font-bold text-[#f2f2f0]">
                  {editingId ? 'Editar máquina' : 'Registrar nueva máquina'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-[8px] p-1 text-[#b2b2b8] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="grid gap-1 text-[12px] text-[#b2b2b8] sm:col-span-2">
                <span>Nombre</span>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="ej. Granja de Oro en Techo del Nether"
                  className="rounded-[10px] border border-white/12 bg-[#0b0b0f] px-3 py-2 text-[13.5px] text-[#f2f2f0]"
                />
              </label>

              <label className="grid gap-1 text-[12px] text-[#b2b2b8]">
                <span>Categoría</span>
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, category: e.target.value as MachineCategory }))
                  }
                  className="rounded-[10px] border border-white/12 bg-[#0b0b0f] px-3 py-2 text-[13px] text-[#f2f2f0]"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="grid gap-1 text-[12px] text-[#b2b2b8]">
                <span>Estado</span>
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, status: e.target.value as MachineStatus }))
                  }
                  className="rounded-[10px] border border-white/12 bg-[#0b0b0f] px-3 py-2 text-[13px] text-[#f2f2f0]"
                >
                  {(Object.keys(STATUS_META) as MachineStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {STATUS_META[s].label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="grid gap-1 text-[12px] text-[#b2b2b8]">
                <span>Dimensión</span>
                <select
                  value={form.dimension}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, dimension: e.target.value as MachineDimension }))
                  }
                  className="rounded-[10px] border border-white/12 bg-[#0b0b0f] px-3 py-2 text-[13px] text-[#f2f2f0]"
                >
                  {DIMENSIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-3 gap-1.5">
                {(['x', 'y', 'z'] as const).map((axis) => (
                  <label key={axis} className="grid gap-1 text-[12px] text-[#b2b2b8]">
                    <span className="uppercase">{axis}</span>
                    <input
                      type="number"
                      value={form.coords[axis]}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          coords: { ...f.coords, [axis]: Number(e.target.value) || 0 },
                        }))
                      }
                      className="rounded-[10px] border border-white/12 bg-[#0b0b0f] px-2 py-2 font-mono text-[13px] text-[#f2f2f0]"
                    />
                  </label>
                ))}
              </div>

              <label className="grid gap-1 text-[12px] text-[#b2b2b8]">
                <span>Proyecto vinculado (Plan)</span>
                <select
                  value={form.linkedProjectId ?? ''}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      linkedProjectId: e.target.value || undefined,
                    }))
                  }
                  className="rounded-[10px] border border-white/12 bg-[#0b0b0f] px-3 py-2 text-[13px] text-[#f2f2f0]"
                >
                  <option value="">Ninguno</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="grid gap-1 text-[12px] text-[#b2b2b8]">
                <span>Ficha FarmCard vinculada</span>
                <select
                  value={form.linkedFarmCardId ?? ''}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      linkedFarmCardId: e.target.value || undefined,
                    }))
                  }
                  className="rounded-[10px] border border-white/12 bg-[#0b0b0f] px-3 py-2 text-[13px] text-[#f2f2f0]"
                >
                  <option value="">Ninguna</option>
                  {farmCards.map((fc) => (
                    <option key={fc.id} value={fc.id}>
                      {fc.maquina}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex items-center gap-2 text-[13px] text-[#f2f2f0] sm:col-span-2">
                <input
                  type="checkbox"
                  checked={form.hasKillSwitch}
                  onChange={(e) => setForm((f) => ({ ...f, hasKillSwitch: e.target.checked }))}
                  className="accent-[#f2f2f0]"
                />
                Tiene interruptor de apagado documentado (regla {serverName})
              </label>

              <label className="grid gap-1 text-[12px] text-[#b2b2b8] sm:col-span-2">
                <span>Notas de mobs / rendimiento</span>
                <input
                  type="text"
                  value={form.mobLimitNote}
                  onChange={(e) => setForm((f) => ({ ...f, mobLimitNote: e.target.value }))}
                  placeholder="ej. Máximo 24 mobs por chunk; apagar cuando no esté en uso."
                  className="rounded-[10px] border border-white/12 bg-[#0b0b0f] px-3 py-2 text-[13px] text-[#f2f2f0]"
                />
              </label>

              <label className="grid gap-1 text-[12px] text-[#b2b2b8] sm:col-span-2">
                <span>Descripción</span>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  className="rounded-[10px] border border-white/12 bg-[#0b0b0f] px-3 py-2 text-[13px] text-[#f2f2f0]"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-[10px] border border-white/15 px-4 py-2 text-[13px] font-medium text-[#b2b2b8] hover:text-[#f2f2f0]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-[10px] bg-[#f2f2f0] px-4 py-2 text-[13px] font-semibold text-[#09090b] hover:bg-[#ffffff]"
              >
                {editingId ? 'Guardar cambios' : 'Registrar'}
              </button>
            </div>
          </form>
        </div>
      )}
      <AtlasQrModal
        machine={qrMachine}
        serverName={serverName}
        farmCard={farmCards.find((fc) => fc.id === qrMachine?.linkedFarmCardId)}
        onClose={() => setQrMachine(null)}
        onCopyText={onCopyText}
      />
    </section>
  );
}
