import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Fingerprint,
  FolderOpen,
  Gauge,
  Monitor,
  Package,
  Plus,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  checkModCompatibility,
  classifyModEnvironment,
  computeFileSha1,
  fetchLatestLoaderVersion,
  fetchMcReleaseVersions,
  fetchModrinthProjectsByIds,
  fetchModrinthUpdatesByHashes,
  formatCompactDownloads,
  getEnvBucketLabel,
  getModPerfProfile,
  guessSlugFromJarName,
  lookupModrinthByHashes,
  searchModrinthMods,
  TECHNICAL_SERVER_PRESET,
  type CanaryCheckResult,
  type CanaryModEntry,
  type CanaryResolvedFile,
  type ModEnvBucket,
  type ModLoader,
  type ModrinthProjectSummary,
  type ModrinthSearchHit,
} from '../lib/modrinth';
import { buildMrpackIndex, downloadMrpackArchive } from '../lib/mrpack';
import { downloadTextFile } from '../lib/farmcard';

const STORAGE_KEY = 'datum_canary_state_v1';

interface PersistedCanaryState {
  targetVersion: string;
  loader: ModLoader;
  mods: CanaryModEntry[];
  results?: Record<string, CanaryCheckResult>;
  lastCheckedAt?: string;
}

function loadCanaryState(): PersistedCanaryState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedCanaryState>;
      const cleanResults: Record<string, CanaryCheckResult> = {};
      if (parsed.results && typeof parsed.results === 'object') {
        for (const [k, v] of Object.entries(parsed.results)) {
          if (v && typeof v === 'object' && v.status !== 'checking') {
            cleanResults[k] = v;
          }
        }
      }
      return {
        targetVersion: parsed.targetVersion || '1.21.4',
        loader: parsed.loader || 'fabric',
        mods: Array.isArray(parsed.mods) ? parsed.mods : [],
        results: cleanResults,
        lastCheckedAt: typeof parsed.lastCheckedAt === 'string' ? parsed.lastCheckedAt : undefined,
      };
    }
  } catch {
    // ignore invalid storage
  }
  return {
    targetVersion: '1.21.4',
    loader: 'fabric',
    mods: [],
    results: {},
  };
}

interface CanaryViewProps {
  serverName: string;
  activeProjectMcVersion?: string;
  onCopyText: (text: string) => void;
  onToast: (text: string, isError?: boolean) => void;
}

const LOADERS: Array<{ id: ModLoader; label: string }> = [
  { id: 'fabric', label: 'Fabric' },
  { id: 'neoforge', label: 'NeoForge' },
  { id: 'quilt', label: 'Quilt' },
  { id: 'forge', label: 'Forge' },
];

const QUICK_SUGGESTIONS = ['lithium', 'carpet', 'sodium', 'litematica', 'servux', 'ferrite-core'];

function ModIcon({
  src,
  title,
  sizeClass = 'h-10 w-10',
}: {
  src?: string;
  title: string;
  sizeClass?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const valid = Boolean(src && failedSrc !== src);
  const initial = (title || '?').trim().charAt(0).toUpperCase();

  return (
    <div
      className={`shrink-0 overflow-hidden rounded-[10px] border border-white/10 bg-[#0b0b0f] grid place-items-center ${sizeClass}`}
    >
      {valid ? (
        <img
          src={src}
          alt={title}
          loading="lazy"
          decoding="async"
          onError={() => setFailedSrc(src ?? null)}
          className="h-full w-full object-cover"
        />
      ) : initial && initial !== '?' ? (
        <span className="font-mono text-[13px] font-bold text-[#85858e] select-none">
          {initial}
        </span>
      ) : (
        <Package className="h-4 w-4 text-[#85858e]" />
      )}
    </div>
  );
}

export function CanaryView({
  serverName,
  activeProjectMcVersion,
  onCopyText,
  onToast,
}: CanaryViewProps) {
  const jarInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<PersistedCanaryState>(() => loadCanaryState());
  const [mcVersions, setMcVersions] = useState<string[]>([
    '1.21.5',
    '1.21.4',
    '1.21.3',
    '1.21.1',
    '1.20.6',
    '1.20.4',
  ]);
  const [loadingVersions, setLoadingVersions] = useState(false);

  const [results, setResults] = useState<Record<string, CanaryCheckResult>>(
    () => state.results ?? {}
  );
  const [lastCheckedAt, setLastCheckedAt] = useState<string | undefined>(state.lastCheckedAt);
  const [checkingAll, setCheckingAll] = useState(false);
  const [hashingProgress, setHashingProgress] = useState<{ done: number; total: number } | null>(null);
  const [envFilter, setEnvFilter] = useState<'all' | 'server_side' | ModEnvBucket>('all');
  const [isDraggingJar, setIsDraggingJar] = useState(false);

  // Set non-standard folder selection attributes cleanly for cross-browser TS compatibility
  useEffect(() => {
    const el = folderInputRef.current;
    if (!el) return;
    el.setAttribute('webkitdirectory', '');
    el.setAttribute('directory', '');
  }, []);

  // Search box state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<ModrinthSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [filterByLoader, setFilterByLoader] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  // Bulk paste dialog state
  const [showBulkPaste, setShowBulkPaste] = useState(false);
  const [bulkText, setBulkText] = useState('');

  // Dependency metadata cache + .mrpack export modal state
  const [depMetaMap, setDepMetaMap] = useState<Record<string, ModrinthProjectSummary>>({});
  const [loadingDeps, setLoadingDeps] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [packName, setPackName] = useState(`${serverName} Pack`);
  const [packVersion, setPackVersion] = useState('1.0.0');
  const [packSummary, setPackSummary] = useState('');
  const [loaderVersion, setLoaderVersion] = useState('');
  const [loadingLoaderVer, setLoadingLoaderVer] = useState(false);
  const [includeOptional, setIncludeOptional] = useState(true);
  const [serverOnly, setServerOnly] = useState(false);

  useEffect(() => {
    try {
      const persistedResults: Record<string, CanaryCheckResult> = {};
      for (const [k, v] of Object.entries(results)) {
        if (v && v.status !== 'checking') persistedResults[k] = v;
      }
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          targetVersion: state.targetVersion,
          loader: state.loader,
          mods: state.mods,
          results: persistedResults,
          lastCheckedAt,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [state, results, lastCheckedAt]);

  useEffect(() => {
    let active = true;
    setLoadingVersions(true);
    fetchMcReleaseVersions()
      .then((versions) => {
        if (!active || versions.length === 0) return;
        setMcVersions(versions);
        setState((prev) =>
          versions.includes(prev.targetVersion)
            ? prev
            : { ...prev, targetVersion: versions[0] }
        );
      })
      .catch(() => {
        // Keep curated fallback list of MC releases if Modrinth tag endpoint fails.
      })
      .finally(() => {
        if (active) setLoadingVersions(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const addModEntry = (entry: Omit<CanaryModEntry, 'id'>) => {
    const key = (entry.slug || entry.query).trim().toLowerCase();
    if (!key) return;
    setState((prev) => {
      if (prev.mods.some((m) => (m.slug || m.query).toLowerCase() === key)) {
        return prev;
      }
      return {
        ...prev,
        mods: [
          ...prev.mods,
          {
            ...entry,
            id: `mod-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          },
        ],
      };
    });
  };

  const handleLoadTechnicalPreset = () => {
    let added = 0;
    setState((prev) => {
      const existing = new Set(prev.mods.map((m) => (m.slug || m.query).toLowerCase()));
      const additions: CanaryModEntry[] = [];
      for (const p of TECHNICAL_SERVER_PRESET) {
        if (!existing.has(p.slug)) {
          added += 1;
          additions.push({
            id: `mod-${p.slug}-${Date.now().toString(36)}`,
            query: p.query,
            slug: p.slug,
            title: p.title,
            required: p.required,
          });
        }
      }
      return { ...prev, mods: [...prev.mods, ...additions] };
    });
    if (added > 0) onToast(`Se añadieron ${added} mods técnicos. Pulsa «Verificar ahora».`);
    else onToast('Todos los mods del preset ya están en la lista.');
  };

  const runSearch = async (queryText: string, loaderFilter: boolean) => {
    const trimmed = queryText.trim();
    if (!trimmed) {
      setSearchHits([]);
      setSearchError(null);
      setSearchOpen(false);
      return;
    }
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setSearching(true);
    setSearchOpen(true);
    setSearchError(null);
    try {
      const hits = await searchModrinthMods(trimmed, {
        loader: loaderFilter ? state.loader : undefined,
        limit: 10,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setSearchHits(hits);
      if (hits.length === 0) {
        setSearchError(
          loaderFilter
            ? `No se encontraron mods de ${state.loader} para «${trimmed}». Prueba desactivar el filtro de loader.`
            : `No se encontraron mods con «${trimmed}» en Modrinth.`
        );
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setSearchError(err instanceof Error ? err.message : 'Error al buscar en Modrinth.');
    } finally {
      if (!controller.signal.aborted) setSearching(false);
    }
  };

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      searchAbortRef.current?.abort();
      setSearching(false);
      if (!trimmed) {
        setSearchHits([]);
        setSearchError(null);
        setSearchOpen(false);
      }
      return;
    }
    const timer = window.setTimeout(() => {
      void runSearch(trimmed, filterByLoader);
    }, 300);
    return () => {
      window.clearTimeout(timer);
    };
  }, [searchQuery, filterByLoader, state.loader]);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
    };
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(searchQuery, filterByLoader);
  };

  const addedKeys = useMemo(() => {
    const set = new Set<string>();
    for (const m of state.mods) {
      if (m.slug) set.add(m.slug.toLowerCase());
      if (m.query) set.add(m.query.toLowerCase());
    }
    return set;
  }, [state.mods]);

  const handleImportJars = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    const jarFiles = Array.from(files).filter((f) => f.name.toLowerCase().endsWith('.jar'));
    if (jarInputRef.current) jarInputRef.current.value = '';
    if (folderInputRef.current) folderInputRef.current.value = '';

    if (jarFiles.length === 0) {
      onToast('No se encontraron archivos .jar en la selección.', true);
      return;
    }

    setHashingProgress({ done: 0, total: jarFiles.length });
    try {
      const hashedItems: Array<{ file: File; sha1: string | null; guessed: string }> = [];
      for (let i = 0; i < jarFiles.length; i++) {
        const f = jarFiles[i];
        const sha1 = await computeFileSha1(f);
        hashedItems.push({ file: f, sha1, guessed: guessSlugFromJarName(f.name) });
        if ((i + 1) % 3 === 0 || i + 1 === jarFiles.length) {
          setHashingProgress({ done: i + 1, total: jarFiles.length });
        }
      }

      const hashes = hashedItems.map((h) => h.sha1).filter((h): h is string => Boolean(h));
      const hashToVersion = hashes.length > 0 ? await lookupModrinthByHashes(hashes) : {};
      const projectIds = Array.from(new Set(Object.values(hashToVersion).map((v) => v.project_id)));
      const projects = projectIds.length > 0 ? await fetchModrinthProjectsByIds(projectIds) : [];
      const projectMap = new Map<string, ModrinthProjectSummary>();
      for (const p of projects) projectMap.set(p.id, p);

      const existingKeys = new Set(state.mods.map((m) => (m.slug || m.query).trim().toLowerCase()));
      const existingSha1 = new Set(state.mods.map((m) => m.sha1?.toLowerCase()).filter(Boolean) as string[]);
      const additions: CanaryModEntry[] = [];
      const initialResultsPatch: Record<string, CanaryCheckResult> = {};
      let exactMatches = 0;
      let skipped = 0;

      for (const item of hashedItems) {
        const verMatch = item.sha1 ? hashToVersion[item.sha1] : undefined;
        const projMeta = verMatch ? projectMap.get(verMatch.project_id) : undefined;
        const canonicalKey = (projMeta?.slug || item.guessed).trim().toLowerCase();
        if (!canonicalKey) continue;

        if ((item.sha1 && existingSha1.has(item.sha1)) || existingKeys.has(canonicalKey)) {
          skipped += 1;
          continue;
        }
        existingKeys.add(canonicalKey);
        if (item.sha1) existingSha1.add(item.sha1);

        const modId = `mod-${Date.now().toString(36)}-${additions.length}-${Math.random().toString(36).slice(2, 6)}`;
        if (verMatch && projMeta) exactMatches += 1;

        additions.push({
          id: modId,
          query: projMeta?.slug || item.guessed,
          slug: projMeta?.slug,
          title: projMeta?.title || item.guessed,
          required: true,
          iconUrl: projMeta?.icon_url,
          fileName: item.file.name,
          sha1: item.sha1 ?? undefined,
          currentVersion: verMatch?.version_number,
          hashMatched: Boolean(verMatch && projMeta),
        });

        if (projMeta) {
          initialResultsPatch[modId] = {
            status: 'idle',
            projectId: projMeta.id,
            matchedSlug: projMeta.slug,
            matchedTitle: projMeta.title,
            clientSide: projMeta.client_side,
            serverSide: projMeta.server_side,
            iconUrl: projMeta.icon_url,
            url: `https://modrinth.com/mod/${projMeta.slug}`,
            hashVerified: Boolean(verMatch),
            message: verMatch
              ? `Identificado por SHA-1 (instalado v${verMatch.version_number}).`
              : 'Identificado. Pulsa «Verificar ahora».',
          };
        }
      }

      if (additions.length > 0) {
        setState((prev) => ({ ...prev, mods: [...prev.mods, ...additions] }));
        if (Object.keys(initialResultsPatch).length > 0) {
          setResults((prev) => ({ ...prev, ...initialResultsPatch }));
        }
        const shaNote = exactMatches > 0 ? ` · ${exactMatches} exactos vía SHA-1` : '';
        const dupNote = skipped > 0 ? ` · ${skipped} ya en lista` : '';
        onToast(`Se añadieron ${additions.length} mod(s) .jar${shaNote}${dupNote}.`);
      } else {
        onToast(`Los ${skipped} archivo(s) .jar detectados ya estaban en la lista.`);
      }
    } finally {
      setHashingProgress(null);
    }
  };

  const handleDropDataTransfer = async (dataTransfer: DataTransfer) => {
    const items = dataTransfer.items ? Array.from(dataTransfer.items) : [];
    const entries = items
      .map((item) => (typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null))
      .filter((entry): entry is FileSystemEntry => entry !== null);

    if (entries.length === 0) {
      await handleImportJars(dataTransfer.files);
      return;
    }

    const readFile = (entry: FileSystemFileEntry): Promise<File | null> =>
      new Promise((resolve) => {
        entry.file(
          (file) => resolve(file),
          () => resolve(null)
        );
      });

    const readAllDirEntries = (dir: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> =>
      new Promise((resolve) => {
        const reader = dir.createReader();
        const collected: FileSystemEntry[] = [];
        const pump = () => {
          reader.readEntries(
            (batch) => {
              if (batch.length === 0) {
                resolve(collected);
              } else {
                collected.push(...batch);
                pump();
              }
            },
            () => resolve(collected)
          );
        };
        pump();
      });

    const collectedFiles: File[] = [];
    const walk = async (entry: FileSystemEntry) => {
      if (entry.isFile) {
        if (entry.name.toLowerCase().endsWith('.jar')) {
          const f = await readFile(entry as FileSystemFileEntry);
          if (f) collectedFiles.push(f);
        }
      } else if (entry.isDirectory) {
        const children = await readAllDirEntries(entry as FileSystemDirectoryEntry);
        for (const child of children) {
          await walk(child);
        }
      }
    };

    for (const entry of entries) {
      await walk(entry);
    }

    if (collectedFiles.length > 0) {
      await handleImportJars(collectedFiles);
    } else {
      await handleImportJars(dataTransfer.files);
    }
  };

  const handleBulkAdd = () => {
    const lines = bulkText
      .split(/\r?\n|,/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    for (const line of lines) {
      const clean = line.replace(/\.jar$/i, '');
      addModEntry({
        query: clean.includes(' ') ? clean : clean.toLowerCase(),
        title: clean,
        required: true,
      });
    }
    setBulkText('');
    setShowBulkPaste(false);
    onToast(`Se añadieron ${lines.length} entrada(s) a la lista.`);
  };

  const handleCheckOne = async (mod: CanaryModEntry) => {
    setResults((prev) => ({
      ...prev,
      [mod.id]: { status: 'checking' },
    }));
    const res = await checkModCompatibility(mod, state.targetVersion, state.loader);
    setResults((prev) => ({ ...prev, [mod.id]: res }));
    setLastCheckedAt(new Date().toISOString());
    if (res.matchedSlug || res.iconUrl) {
      setState((prev) => ({
        ...prev,
        mods: prev.mods.map((m) =>
          m.id === mod.id
            ? {
                ...m,
                ...(res.matchedSlug && !m.slug
                  ? { slug: res.matchedSlug, title: res.matchedTitle || m.title }
                  : {}),
                ...(res.iconUrl && !m.iconUrl ? { iconUrl: res.iconUrl } : {}),
              }
            : m
        ),
      }));
    }
  };

  const handleCheckAll = async () => {
    if (state.mods.length === 0) return;
    setCheckingAll(true);
    const prevResultsSnapshot = { ...results };
    const pending: Record<string, CanaryCheckResult> = {};
    for (const m of state.mods) {
      pending[m.id] = {
        ...(prevResultsSnapshot[m.id] ?? {}),
        status: 'checking',
      };
    }
    setResults(pending);

    // 1) Fast batch lookup via Modrinth SHA-1 update API for imported .jar mods
    const modsWithHash = state.mods.filter((m) => Boolean(m.sha1));
    const resolvedIds = new Set<string>();
    const checkedIso = new Date().toISOString();

    if (modsWithHash.length > 0) {
      const updatesByHash = await fetchModrinthUpdatesByHashes(
        modsWithHash.map((m) => m.sha1 as string),
        state.targetVersion,
        state.loader
      );
      const projectIdsToFetch = Array.from(
        new Set(Object.values(updatesByHash).map((v) => v.project_id))
      );
      const metaList =
        projectIdsToFetch.length > 0 ? await fetchModrinthProjectsByIds(projectIdsToFetch) : [];
      const metaMap = new Map<string, ModrinthProjectSummary>();
      for (const p of metaList) metaMap.set(p.id, p);

      const batchPatch: Record<string, CanaryCheckResult> = {};
      for (const mod of modsWithHash) {
        const hit = mod.sha1 ? updatesByHash[mod.sha1.toLowerCase()] : undefined;
        if (!hit) continue;
        const meta = metaMap.get(hit.project_id);
        const prev = prevResultsSnapshot[mod.id];
        const primaryFile = hit.files?.find((f) => f.primary) ?? hit.files?.[0];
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
        const slug = meta?.slug || prev?.matchedSlug || mod.slug || mod.query;
        const title = meta?.title || prev?.matchedTitle || mod.title;

        resolvedIds.add(mod.id);
        batchPatch[mod.id] = {
          status: hit.version_type === 'release' ? 'compatible' : 'prerelease',
          projectId: hit.project_id,
          matchedSlug: slug,
          matchedTitle: title,
          matchedVersion: hit.version_number,
          matchedVersionId: hit.id,
          matchedVersionType: hit.version_type,
          dependencies: Array.isArray(hit.dependencies) ? hit.dependencies : [],
          file,
          clientSide: meta?.client_side ?? prev?.clientSide,
          serverSide: meta?.server_side ?? prev?.serverSide,
          iconUrl: meta?.icon_url ?? prev?.iconUrl ?? mod.iconUrl,
          url: `https://modrinth.com/mod/${slug}/version/${hit.id}`,
          message:
            hit.version_type === 'release'
              ? `Listo para ${state.targetVersion} (${state.loader}) · SHA-1.`
              : `Solo ${hit.version_type} para ${state.targetVersion} · SHA-1.`,
          checkedAt: checkedIso,
          hashVerified: true,
        };
      }

      if (Object.keys(batchPatch).length > 0) {
        setResults((prev) => ({ ...prev, ...batchPatch }));
      }
    }

    // 2) Fallback per-project lookup for mods without hash or missing update result
    const remaining = state.mods.filter((m) => !resolvedIds.has(m.id));
    const BATCH = 4;
    for (let i = 0; i < remaining.length; i += BATCH) {
      const batch = remaining.slice(i, i + BATCH);
      await Promise.all(batch.map((mod) => handleCheckOne(mod)));
    }
    setLastCheckedAt(new Date().toISOString());
    setCheckingAll(false);
    const shaCount = resolvedIds.size;
    onToast(
      shaCount > 0
        ? `Verificado para MC ${state.targetVersion} (${shaCount} vía SHA-1 directo).`
        : `Verificación completada para Minecraft ${state.targetVersion} (${state.loader}).`
    );
  };

  const stats = useMemo(() => {
    let compatible = 0;
    let prerelease = 0;
    let missing = 0;
    let requiredMissing = 0;
    let checked = 0;

    for (const m of state.mods) {
      const r = results[m.id];
      if (!r || r.status === 'idle' || r.status === 'checking') continue;
      checked += 1;
      if (r.status === 'compatible') compatible += 1;
      else if (r.status === 'prerelease') prerelease += 1;
      else {
        missing += 1;
        if (m.required) requiredMissing += 1;
      }
    }
    return { compatible, prerelease, missing, requiredMissing, checked, total: state.mods.length };
  }, [state.mods, results]);

  const buildMarkdownReport = () => {
    const lines = [
      `# Canary Preflight · ${serverName}`,
      `Objetivo: **Minecraft ${state.targetVersion}** · Loader: **${state.loader}**`,
      `Estado: **${stats.compatible}/${stats.total} estables** · ${stats.prerelease} beta/alpha · ${stats.missing} pendientes`,
      '',
    ];
    for (const m of state.mods) {
      const r = results[m.id];
      const tag =
        r?.status === 'compatible'
          ? 'OK'
          : r?.status === 'prerelease'
            ? 'BETA'
            : r?.status === 'missing'
              ? 'PENDIENTE'
              : r?.status === 'not_found'
                ? 'NO HALLADO'
                : 'SIN VERIFICAR';
      const detail = r?.matchedVersion
        ? `\`${r.matchedVersion}\``
        : r?.message || '';
      lines.push(`- [${tag}] **${m.title}**${m.required ? ' (obligatorio)' : ''} ${detail}`);
    }
    return lines.join('\n');
  };

  // Dependency & conflict graph computed from checked Modrinth versions
  const packHealth = useMemo(() => {
    const trackedProjectIds = new Map<string, CanaryModEntry>();
    for (const m of state.mods) {
      const pid = results[m.id]?.projectId;
      if (pid) trackedProjectIds.set(pid, m);
    }

    const missingRequired = new Map<string, { projectId: string; requiredBy: string[] }>();
    const conflicts: Array<{ id: string; a: string; b: string }> = [];
    const seenConflicts = new Set<string>();

    for (const mod of state.mods) {
      const res = results[mod.id];
      if (!res || !res.dependencies || res.dependencies.length === 0) continue;
      const modTitle = res.matchedTitle || mod.title;

      for (const dep of res.dependencies) {
        if (!dep.project_id) continue;
        if (dep.dependency_type === 'required') {
          if (!trackedProjectIds.has(dep.project_id)) {
            const existing = missingRequired.get(dep.project_id);
            if (existing) {
              if (!existing.requiredBy.includes(modTitle)) existing.requiredBy.push(modTitle);
            } else {
              missingRequired.set(dep.project_id, {
                projectId: dep.project_id,
                requiredBy: [modTitle],
              });
            }
          }
        } else if (dep.dependency_type === 'incompatible') {
          const other = trackedProjectIds.get(dep.project_id);
          if (other && other.id !== mod.id) {
            const pairKey = [mod.id, other.id].sort().join('::');
            if (!seenConflicts.has(pairKey)) {
              seenConflicts.add(pairKey);
              conflicts.push({
                id: pairKey,
                a: modTitle,
                b: results[other.id]?.matchedTitle || other.title,
              });
            }
          }
        }
      }
    }

    return {
      missingRequired: Array.from(missingRequired.values()),
      conflicts,
    };
  }, [state.mods, results]);

  // Batch-resolve missing dependency project info (title, slug, icon)
  useEffect(() => {
    const unresolved = packHealth.missingRequired
      .map((d) => d.projectId)
      .filter((pid) => !depMetaMap[pid]);
    if (unresolved.length === 0) return;

    let active = true;
    setLoadingDeps(true);
    fetchModrinthProjectsByIds(unresolved)
      .then((projects) => {
        if (!active || projects.length === 0) return;
        setDepMetaMap((prev) => {
          const next = { ...prev };
          for (const p of projects) next[p.id] = p;
          return next;
        });
      })
      .finally(() => {
        if (active) setLoadingDeps(false);
      });
    return () => {
      active = false;
    };
  }, [packHealth.missingRequired, depMetaMap]);

  // Prefetch latest loader version whenever export modal opens
  useEffect(() => {
    if (!showExportModal) return;
    let active = true;
    setLoadingLoaderVer(true);
    fetchLatestLoaderVersion(state.loader, state.targetVersion)
      .then((ver) => {
        if (!active) return;
        if (ver) setLoaderVersion(ver);
      })
      .finally(() => {
        if (active) setLoadingLoaderVer(false);
      });
    return () => {
      active = false;
    };
  }, [showExportModal, state.loader, state.targetVersion]);

  const exportPreview = useMemo(
    () =>
      buildMrpackIndex(state.mods, results, {
        packName,
        versionId: packVersion,
        summary: packSummary,
        mcVersion: state.targetVersion,
        loader: state.loader,
        loaderVersion,
        includeOptional,
        serverOnly,
      }),
    [
      state.mods,
      state.targetVersion,
      state.loader,
      results,
      packName,
      packVersion,
      packSummary,
      loaderVersion,
      includeOptional,
      serverOnly,
    ]
  );

  const handleAddMissingDep = (projectId: string) => {
    const meta = depMetaMap[projectId];
    addModEntry({
      query: meta?.slug || projectId,
      slug: meta?.slug,
      title: meta?.title || projectId,
      required: true,
      iconUrl: meta?.icon_url,
    });
    onToast(`Dependencia «${meta?.title || projectId}» añadida. Pulsa «Verificar ahora».`);
  };

  const handleAddAllMissingDeps = () => {
    let added = 0;
    for (const item of packHealth.missingRequired) {
      const meta = depMetaMap[item.projectId];
      addModEntry({
        query: meta?.slug || item.projectId,
        slug: meta?.slug,
        title: meta?.title || item.projectId,
        required: true,
        iconUrl: meta?.icon_url,
      });
      added += 1;
    }
    if (added > 0) {
      onToast(`Se añadieron ${added} dependencia(s) obligatoria(s). Pulsa «Verificar ahora».`);
    }
  };

  const normalizedProjectMc = activeProjectMcVersion?.replace(/^~/, '').trim();
  const showMcMismatch = Boolean(
    normalizedProjectMc &&
      /^\d+\.\d+/.test(normalizedProjectMc) &&
      normalizedProjectMc !== state.targetVersion
  );

  // Client vs Server deployment & performance impact simulator
  const envSimulator = useMemo(() => {
    let serverOnly = 0;
    let clientOnly = 0;
    let both = 0;
    let unknown = 0;
    let tpsOptCount = 0;
    let fpsOptCount = 0;
    let heavyCount = 0;
    let serverScore = 0;
    let clientScore = 0;
    let shaCount = 0;

    const bucketByModId: Record<string, ModEnvBucket> = {};
    const serverMods: string[] = [];
    const clientMods: string[] = [];

    for (const mod of state.mods) {
      const res = results[mod.id];
      const bucket = classifyModEnvironment(res?.clientSide, res?.serverSide);
      bucketByModId[mod.id] = bucket;
      if (mod.sha1) shaCount += 1;

      const label = `${res?.matchedTitle || mod.title}${res?.matchedVersion ? ` (${res.matchedVersion})` : ''}`;
      if (bucket === 'server_only') {
        serverOnly += 1;
        serverMods.push(label);
      } else if (bucket === 'client_only') {
        clientOnly += 1;
        clientMods.push(label);
      } else if (bucket === 'both') {
        both += 1;
        serverMods.push(label);
        clientMods.push(label);
      } else {
        unknown += 1;
      }

      const profile = getModPerfProfile(res?.matchedSlug || mod.slug, mod.query);
      if (profile) {
        if (profile.role === 'tps_opt') {
          tpsOptCount += 1;
          serverScore += profile.impactScore;
        } else if (profile.role === 'fps_opt') {
          fpsOptCount += 1;
          clientScore += profile.impactScore;
        } else if (profile.impactScore >= 1) {
          if (profile.impactScore >= 2) heavyCount += 1;
          if (bucket !== 'client_only') serverScore += profile.impactScore;
          if (bucket !== 'server_only') clientScore += profile.impactScore;
        }
      }
    }

    const tpsVerdict =
      serverScore <= -4
        ? 'Muy ligero (óptimo para TPS)'
        : serverScore <= -1
          ? 'Optimizado'
          : serverScore >= 3
            ? 'Carga media-alta (vigilar MSPT)'
            : 'Neutro / estándar';

    const fpsVerdict =
      clientScore <= -2
        ? 'Mejorado para FPS'
        : clientScore >= 2
          ? 'Exigente en GPU/RAM'
          : 'Neutro / estándar';

    return {
      serverOnly,
      clientOnly,
      both,
      unknown,
      tpsOptCount,
      fpsOptCount,
      heavyCount,
      tpsVerdict,
      fpsVerdict,
      shaCount,
      bucketByModId,
      serverMods,
      clientMods,
    };
  }, [state.mods, results]);

  const filteredMods = useMemo(() => {
    if (envFilter === 'all') return state.mods;
    return state.mods.filter((mod) => {
      const b = envSimulator.bucketByModId[mod.id] ?? 'unknown';
      if (envFilter === 'server_side') return b === 'server_only' || b === 'both';
      return b === envFilter;
    });
  }, [state.mods, envFilter, envSimulator.bucketByModId]);

  const readyToUpdate =
    stats.total > 0 &&
    stats.checked === stats.total &&
    stats.requiredMissing === 0 &&
    packHealth.conflicts.length === 0;

  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDraggingJar) setIsDraggingJar(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingJar(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingJar(false);
        void handleDropDataTransfer(e.dataTransfer);
      }}
      className={`mx-auto w-full max-w-[1140px] px-4 sm:px-6 pt-7 pb-16 animate-rise space-y-4 rounded-[24px] transition-colors ${
        isDraggingJar ? 'ring-2 ring-dashed ring-[#f2f2f0]/70 bg-[#f2f2f0]/[0.03]' : ''
      }`}
    >
      {/* Header panel */}
      <div className="rounded-[22px] border border-white/[0.08] bg-[#111114] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#f2f2f0]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Datum · Canary Preflight · Modrinth API en vivo
            </p>
            <h1 className="mt-1 text-[clamp(1.6rem,3vw,2.2rem)] font-bold tracking-[-0.03em] text-[#f2f2f0]">
              ¿Ya puedo actualizar {serverName}?
            </h1>
            <p className="mt-1.5 max-w-[65ch] text-[14px] leading-[1.6] text-[#b2b2b8]">
              Comprueba en tiempo real contra Modrinth si tus mods ya tienen versión para tu
              próxima actualización de Minecraft antes de tocar el servidor.
            </p>
          </div>

          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
            <button
              type="button"
              onClick={() => {
                setPackName(`${serverName} Pack`);
                setShowExportModal(true);
              }}
              disabled={state.mods.length === 0 || stats.compatible + stats.prerelease === 0}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-[10px] border border-[#f2f2f0]/40 bg-[#f2f2f0]/[0.12] px-3 py-2 text-[12.5px] font-semibold text-[#e5a93c] hover:bg-[#f2f2f0]/[0.2] disabled:opacity-45"
            >
              <Package className="h-3.5 w-3.5" />
              Exportar .mrpack
            </button>
            <button
              type="button"
              onClick={() => onCopyText(buildMarkdownReport())}
              disabled={state.mods.length === 0}
              className="inline-flex items-center justify-center gap-1.5 rounded-[10px] border border-white/15 bg-white/[0.04] px-3 py-2 text-[12.5px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08] disabled:opacity-45"
            >
              <Copy className="h-3.5 w-3.5" />
              Copiar informe
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `canary-${state.targetVersion}-${state.loader}.md`,
                  buildMarkdownReport(),
                  'text/markdown;charset=utf-8'
                )
              }
              disabled={state.mods.length === 0}
              className="inline-flex items-center justify-center gap-1.5 rounded-[10px] border border-white/15 bg-white/[0.04] px-3 py-2 text-[12.5px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08] disabled:opacity-45"
            >
              <Download className="h-3.5 w-3.5" />
              .md
            </button>
          </div>
        </div>

        {/* Target controls */}
        <div className="mt-5 grid grid-cols-2 items-end gap-3 border-t border-white/[0.07] pt-4 sm:flex sm:flex-wrap">
          <label className="grid min-w-0 gap-1 text-[12px] text-[#b2b2b8]">
            <span>Versión de Minecraft</span>
            <select
              value={state.targetVersion}
              onChange={(e) => {
                setState((prev) => ({ ...prev, targetVersion: e.target.value }));
                setResults({});
              }}
              className="w-full sm:min-w-[160px] rounded-[10px] border border-white/12 bg-[#0b0b0f] px-3 py-2 font-mono text-[13.5px] text-[#f2f2f0] focus:border-[#f2f2f0]/50 focus:outline-none"
            >
              {mcVersions.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>

          <label className="grid min-w-0 gap-1 text-[12px] text-[#b2b2b8]">
            <span>Loader</span>
            <select
              value={state.loader}
              onChange={(e) => {
                setState((prev) => ({ ...prev, loader: e.target.value as ModLoader }));
                setResults({});
              }}
              className="w-full sm:min-w-[140px] rounded-[10px] border border-white/12 bg-[#0b0b0f] px-3 py-2 text-[13.5px] text-[#f2f2f0] focus:border-[#f2f2f0]/50 focus:outline-none"
            >
              {LOADERS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            disabled={checkingAll || state.mods.length === 0}
            onClick={() => void handleCheckAll()}
            className="col-span-2 inline-flex items-center justify-center gap-2 rounded-[11px] bg-[#f2f2f0] px-4 py-2.5 sm:py-2 text-[13.5px] font-semibold text-[#09090b] shadow-[0_8px_24px_rgba(242,242,240,0.22)] hover:bg-[#ffffff] disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${checkingAll ? 'animate-spin' : ''}`} />
            {checkingAll ? 'Consultando Modrinth…' : 'Verificar ahora'}
          </button>

          {loadingVersions ? (
            <span className="col-span-2 font-mono text-[11px] text-[#85858e]">
              Actualizando lista de versiones…
            </span>
          ) : lastCheckedAt && stats.checked > 0 ? (
            <span className="col-span-2 font-mono text-[11px] text-[#85858e]">
              Última verificación:{' '}
              {new Date(lastCheckedAt).toLocaleString('es-CL', {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          ) : (
            <span className="col-span-2 hidden font-mono text-[11px] text-[#85858e] sm:inline">
              También puedes arrastrar archivos .jar o tu carpeta mods aquí
            </span>
          )}
        </div>
      </div>

      {/* Cross-module MC version notice */}
      {showMcMismatch && normalizedProjectMc && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[13px] border border-white/12 bg-[#111114] px-4 py-2.5 text-[12.5px] text-[#b2b2b8]">
          <span>
            Tu proyecto activo en <strong className="text-[#f2f2f0]">Plan</strong> fue creado en{' '}
            <span className="font-mono text-[#f2f2f0]">Minecraft {normalizedProjectMc}</span>, distinto
            de tu objetivo en Canary (<span className="font-mono text-[#f2f2f0]">{state.targetVersion}</span>).
          </span>
          {mcVersions.includes(normalizedProjectMc) && (
            <button
              type="button"
              onClick={() => {
                setState((prev) => ({ ...prev, targetVersion: normalizedProjectMc }));
                setResults({});
              }}
              className="font-mono text-[11.5px] font-semibold text-[#f2f2f0] hover:underline"
            >
              Cambiar a {normalizedProjectMc}
            </button>
          )}
        </div>
      )}

      {/* Verdict banner */}
      {stats.checked > 0 && (
        <div
          role="status"
          className={`flex flex-wrap items-center justify-between gap-3 rounded-[14px] border px-4 py-3 text-[13.5px] ${
            readyToUpdate
              ? 'border-[#52d19a]/35 bg-[#52d19a]/[0.08] text-[#b6ebd4]'
              : 'border-[#f5b84a]/35 bg-[#f5b84a]/[0.08] text-[#f4d9a4]'
          }`}
        >
          <span className="inline-flex items-center gap-2 font-medium">
            {readyToUpdate ? (
              <CheckCircle2 className="h-4.5 w-4.5 text-[#52d19a]" />
            ) : (
              <AlertTriangle className="h-4.5 w-4.5 text-[#f5b84a]" />
            )}
            {readyToUpdate
              ? `¡Listo para pruebas en Minecraft ${state.targetVersion}! Todos los mods obligatorios tienen versión disponible.`
              : packHealth.conflicts.length > 0
                ? `Atención: se detectaron ${packHealth.conflicts.length} conflicto(s) entre mods y ${stats.requiredMissing} pendiente(s).`
                : `No actualizar todavía: hay ${stats.requiredMissing} mod(s) obligatorio(s) sin versión estable en ${state.targetVersion}.`}
          </span>
          <span className="font-mono text-[12px] tabular-nums">
            {stats.compatible} estables · {stats.prerelease} beta · {stats.missing} pendientes
          </span>
        </div>
      )}

      {/* Pack Health: Missing required dependencies & incompatible conflicts */}
      {(packHealth.missingRequired.length > 0 || packHealth.conflicts.length > 0) && (
        <div className="rounded-[18px] border border-white/[0.08] bg-[#111114] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[15px] font-semibold text-[#f2f2f0]">Salud del pack</h3>
              <p className="text-[12.5px] text-[#85858e]">
                Dependencias obligatorias faltantes y conflictos declarados por los mods verificados.
              </p>
            </div>
            {packHealth.missingRequired.length > 1 && (
              <button
                type="button"
                onClick={handleAddAllMissingDeps}
                className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#f2f2f0] px-3 py-1.5 text-[12px] font-semibold text-[#09090b] hover:bg-[#ffffff]"
              >
                <Plus className="h-3.5 w-3.5" />
                Añadir todas ({packHealth.missingRequired.length})
              </button>
            )}
          </div>

          {packHealth.conflicts.length > 0 && (
            <div className="rounded-[12px] border border-[#ff6b6b]/35 bg-[#ff6b6b]/[0.07] p-3 space-y-1.5">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#ffb3ad]">
                Conflictos incompatibles ({packHealth.conflicts.length})
              </p>
              <ul className="space-y-1 text-[13px] text-[#f0c9c5]">
                {packHealth.conflicts.map((c) => (
                  <li key={c.id} className="flex items-center gap-2">
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-[#ff6b6b]" />
                    <span>
                      <strong className="text-[#f2f2f0]">{c.a}</strong> y{' '}
                      <strong className="text-[#f2f2f0]">{c.b}</strong> están marcados como incompatibles.
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {packHealth.missingRequired.length > 0 && (
            <div className="space-y-2">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#f4d9a4]">
                Dependencias obligatorias faltantes ({packHealth.missingRequired.length})
                {loadingDeps ? ' · resolviendo nombres…' : ''}
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {packHealth.missingRequired.map((dep) => {
                  const meta = depMetaMap[dep.projectId];
                  const title = meta?.title || dep.projectId;
                  return (
                    <div
                      key={dep.projectId}
                      className="flex items-center justify-between gap-3 rounded-[11px] border border-white/[0.08] bg-[#0b0b0f] px-3 py-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ModIcon src={meta?.icon_url} title={title} sizeClass="h-8 w-8" />
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-semibold text-[#f2f2f0]">
                            {title}
                          </p>
                          <p className="truncate text-[11.5px] text-[#85858e]">
                            Requerido por: {dep.requiredBy.join(', ')}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddMissingDep(dep.projectId)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-[8px] border border-[#f2f2f0]/40 bg-[#f2f2f0]/[0.12] px-2.5 py-1 text-[11.5px] font-semibold text-[#e5a93c] hover:bg-[#f2f2f0]/[0.2]"
                      >
                        <Plus className="h-3 w-3" />
                        Añadir
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Search & add mods bar */}
      <div className="rounded-[20px] border border-white/[0.08] bg-[#0e0e12]/70 p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <form onSubmit={handleSearch} className="relative flex-1 lg:min-w-[240px]">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#85858e]" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setSearchQuery('');
                  setSearchHits([]);
                  setSearchError(null);
                  setSearchOpen(false);
                }
              }}
              placeholder="Buscar mod en Modrinth…"
              className="w-full rounded-[12px] border border-white/12 bg-[#0b0b0f] py-2.5 pl-10 pr-24 text-[13.5px] text-[#f2f2f0] placeholder:text-[#85858e] focus:border-[#f2f2f0]/60 focus:outline-none focus:ring-2 focus:ring-[#f2f2f0]/15 transition-all"
            />
            <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchHits([]);
                    setSearchError(null);
                    setSearchOpen(false);
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Limpiar búsqueda"
                  className="rounded-[7px] p-1 text-[#85858e] hover:bg-white/[0.08] hover:text-[#f2f2f0]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="submit"
                disabled={searching}
                className="rounded-[8px] bg-white/[0.08] px-3 py-1.5 text-[12px] font-semibold text-[#f2f2f0] hover:bg-white/[0.15] disabled:opacity-50"
              >
                {searching ? '…' : 'Buscar'}
              </button>
            </div>
          </form>

          <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center">
            <input
              ref={jarInputRef}
              type="file"
              multiple
              accept=".jar"
              className="hidden"
              onChange={(e) => void handleImportJars(e.target.files)}
            />
            <input
              ref={folderInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => void handleImportJars(e.target.files)}
            />
            <button
              type="button"
              disabled={Boolean(hashingProgress)}
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 rounded-[10px] border border-white/15 bg-white/[0.04] px-3 py-2 text-[12.5px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08] disabled:opacity-50"
              title="Seleccionar tu carpeta completa de mods y verificar vía SHA-1"
            >
              <FolderOpen className="h-3.5 w-3.5 text-[#f2f2f0]" />
              {hashingProgress ? `SHA-1 ${hashingProgress.done}/${hashingProgress.total}` : 'Cargar carpeta'}
            </button>
            <button
              type="button"
              disabled={Boolean(hashingProgress)}
              onClick={() => jarInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 rounded-[10px] border border-white/15 bg-white/[0.04] px-3 py-2 text-[12.5px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08] disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5 text-[#f2f2f0]" />
              Cargar .jar
            </button>
            <button
              type="button"
              onClick={() => setShowBulkPaste((v) => !v)}
              className="rounded-[10px] border border-white/15 bg-white/[0.04] px-3 py-2 text-[12.5px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08]"
            >
              Pegar lista
            </button>
            <button
              type="button"
              onClick={handleLoadTechnicalPreset}
              className="rounded-[10px] border border-[#f2f2f0]/35 bg-[#f2f2f0]/[0.1] px-3 py-2 text-[12.5px] font-semibold text-[#e5a93c] hover:bg-[#f2f2f0]/[0.18]"
            >
              + Preset técnico
            </button>
          </div>
        </div>

        {/* Search filter & quick suggestions row */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#85858e] mr-1">
              Rápidas:
            </span>
            {QUICK_SUGGESTIONS.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => {
                  setSearchQuery(term);
                  void runSearch(term, filterByLoader);
                }}
                className="rounded-[8px] border border-white/[0.08] bg-white/[0.025] px-2 py-0.5 font-mono text-[11.5px] text-[#b2b2b8] hover:border-white/20 hover:text-[#f2f2f0] transition-colors"
              >
                {term}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setFilterByLoader((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1 font-mono text-[11px] transition-colors ${
              filterByLoader
                ? 'border-[#52d19a]/35 bg-[#52d19a]/[0.08] text-[#8be6be]'
                : 'border-white/10 bg-white/[0.03] text-[#85858e] hover:text-[#f2f2f0]'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                filterByLoader ? 'bg-[#52d19a]' : 'bg-[#85858e]'
              }`}
            />
            {filterByLoader
              ? `Solo ${LOADERS.find((l) => l.id === state.loader)?.label ?? state.loader}`
              : 'Todos los loaders'}
          </button>
        </div>

        {showBulkPaste && (
          <div className="rounded-[12px] border border-white/10 bg-[#111114] p-3 space-y-2">
            <textarea
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              rows={4}
              placeholder="Un mod o slug por línea (ej: lithium, carpet, litematica, ferrite-core)…"
              className="w-full rounded-[9px] border border-white/10 bg-[#0b0b0f] p-2.5 font-mono text-[12.5px] text-[#f2f2f0] placeholder:text-[#85858e] focus:border-[#f2f2f0]/50 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBulkPaste(false)}
                className="rounded-[9px] border border-white/10 px-3 py-1.5 text-[12px] text-[#b2b2b8] hover:text-[#f2f2f0]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleBulkAdd}
                className="rounded-[9px] bg-[#f2f2f0] px-3 py-1.5 text-[12px] font-semibold text-[#09090b] hover:bg-[#ffffff]"
              >
                Añadir lista
              </button>
            </div>
          </div>
        )}

        {searchOpen && (
          <div className="rounded-[16px] border border-white/10 bg-[#111114] overflow-hidden animate-rise">
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <Search className="h-3.5 w-3.5 shrink-0 text-[#f2f2f0]" />
                <span className="truncate font-mono text-[11.5px] text-[#b2b2b8]">
                  {searching
                    ? `Buscando «${searchQuery.trim()}» en Modrinth…`
                    : `${searchHits.length} resultado${searchHits.length === 1 ? '' : 's'} para «${searchQuery.trim()}»`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label="Cerrar resultados"
                className="rounded-[7px] p-1 text-[#85858e] hover:bg-white/[0.08] hover:text-[#f2f2f0]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {searching ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 p-3.5">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="flex items-start gap-3 rounded-[12px] border border-white/[0.06] bg-[#0e0e11] p-3 animate-pulse"
                  >
                    <div className="h-12 w-12 shrink-0 rounded-[10px] bg-white/[0.06]" />
                    <div className="flex-1 space-y-2 py-0.5">
                      <div className="h-3.5 w-1/2 rounded bg-white/[0.08]" />
                      <div className="h-2.5 w-full rounded bg-white/[0.05]" />
                      <div className="h-2.5 w-2/3 rounded bg-white/[0.04]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : searchError ? (
              <div className="px-4 py-6 text-center space-y-2">
                <p className="text-[13px] text-[#ffb3ad]">{searchError}</p>
                {filterByLoader && (
                  <button
                    type="button"
                    onClick={() => setFilterByLoader(false)}
                    className="text-[12px] font-semibold text-[#f2f2f0] hover:underline"
                  >
                    Buscar en todos los loaders
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 p-3.5 max-h-[420px] overflow-y-auto">
                {searchHits.map((hit) => {
                  const alreadyAdded = addedKeys.has(hit.slug.toLowerCase());
                  const hasTargetMc = Boolean(
                    hit.versions && hit.versions.includes(state.targetVersion)
                  );
                  const dl = formatCompactDownloads(hit.downloads);
                  const tags = (hit.categories ?? [])
                    .filter((c) => !['fabric', 'forge', 'neoforge', 'quilt', 'liteloader'].includes(c))
                    .slice(0, 2);

                  return (
                    <article
                      key={hit.project_id}
                      className="group flex items-start gap-3 rounded-[13px] border border-white/[0.08] bg-[#0e0e11] p-3 hover:border-white/20 transition-colors"
                    >
                      <ModIcon
                        src={hit.icon_url}
                        title={hit.title}
                        sizeClass="h-12 w-12"
                      />

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <h4 className="truncate text-[14px] font-semibold text-[#f2f2f0]">
                                {hit.title}
                              </h4>
                              <a
                                href={`https://modrinth.com/mod/${hit.slug}`}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={`Ver ${hit.title} en Modrinth`}
                                className="shrink-0 text-[#85858e] hover:text-[#f2f2f0]"
                              >
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            </div>
                            <p className="truncate font-mono text-[10.5px] text-[#85858e]">
                              {hit.author ? `por ${hit.author}` : hit.slug}
                              {dl ? ` · ${dl} descargas` : ''}
                            </p>
                          </div>

                          <button
                            type="button"
                            disabled={alreadyAdded}
                            onClick={() => {
                              addModEntry({
                                query: hit.slug,
                                slug: hit.slug,
                                title: hit.title,
                                required: true,
                                iconUrl: hit.icon_url,
                              });
                              onToast(`«${hit.title}» añadido a Canary.`);
                            }}
                            className={`inline-flex shrink-0 items-center gap-1 rounded-[8px] px-2.5 py-1 text-[11.5px] font-semibold transition-colors ${
                              alreadyAdded
                                ? 'border border-[#52d19a]/30 bg-[#52d19a]/[0.1] text-[#8be6be] cursor-default'
                                : 'bg-[#f2f2f0] text-[#09090b] hover:bg-[#ffffff]'
                            }`}
                          >
                            {alreadyAdded ? (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                Añadido
                              </>
                            ) : (
                              <>
                                <Plus className="h-3.5 w-3.5" />
                                Añadir
                              </>
                            )}
                          </button>
                        </div>

                        <p className="line-clamp-2 text-[12px] leading-[1.45] text-[#b2b2b8]">
                          {hit.description}
                        </p>

                        {(hasTargetMc || tags.length > 0) && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5 font-mono text-[10.5px]">
                            {hasTargetMc && (
                              <span className="inline-flex items-center gap-1 text-[#52d19a]">
                                <span className="h-1.5 w-1.5 rounded-full bg-[#52d19a]" />
                                {state.targetVersion}
                              </span>
                            )}
                            {tags.map((tag) => (
                              <span key={tag} className="text-[#85858e]">
                                #{tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Client / Server & Performance Simulator */}
        {state.mods.length > 0 && (
          <div className="rounded-[15px] border border-white/[0.08] bg-[#111114] p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-medium uppercase tracking-[0.07em] text-[#f2f2f0]">
                  <Gauge className="h-3.5 w-3.5" />
                  Simulador de entorno e impacto
                </p>
                <p className="mt-0.5 text-[12.5px] text-[#85858e]">
                  Separa qué mods van al VPS y cuáles solo al cliente. Estimación orientativa basada en metadatos de Modrinth.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={envSimulator.serverMods.length === 0}
                  onClick={() =>
                    onCopyText(
                      `# Mods para SERVIDOR (${serverName} · MC ${state.targetVersion})\n${envSimulator.serverMods.map((s) => `- ${s}`).join('\n')}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-[8px] border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-[11.5px] font-medium text-[#f2f2f0] hover:bg-white/[0.08] disabled:opacity-40"
                >
                  <Server className="h-3 w-3 text-[#52d19a]" />
                  Copiar servidor ({envSimulator.serverMods.length})
                </button>
                <button
                  type="button"
                  disabled={envSimulator.clientMods.length === 0}
                  onClick={() =>
                    onCopyText(
                      `# Mods para CLIENTE (${serverName} · MC ${state.targetVersion})\n${envSimulator.clientMods.map((s) => `- ${s}`).join('\n')}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-[8px] border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-[11.5px] font-medium text-[#f2f2f0] hover:bg-white/[0.08] disabled:opacity-40"
                >
                  <Monitor className="h-3 w-3 text-[#8bb8ff]" />
                  Copiar cliente ({envSimulator.clientMods.length})
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-[12px]">
              <div className="rounded-[10px] border border-white/[0.06] bg-[#0b0b0f] px-3 py-2">
                <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#85858e]">
                  Servidor (TPS/RAM)
                </div>
                <div className="mt-0.5 font-semibold text-[#f2f2f0]">{envSimulator.tpsVerdict}</div>
                <div className="mt-0.5 font-mono text-[10.5px] text-[#52d19a] tabular-nums">
                  {envSimulator.tpsOptCount} optimizador(es)
                </div>
              </div>
              <div className="rounded-[10px] border border-white/[0.06] bg-[#0b0b0f] px-3 py-2">
                <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#85858e]">
                  Cliente (FPS/GPU)
                </div>
                <div className="mt-0.5 font-semibold text-[#f2f2f0]">{envSimulator.fpsVerdict}</div>
                <div className="mt-0.5 font-mono text-[10.5px] text-[#8bb8ff] tabular-nums">
                  {envSimulator.fpsOptCount} optimizador(es)
                </div>
              </div>
              <div className="rounded-[10px] border border-white/[0.06] bg-[#0b0b0f] px-3 py-2">
                <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#85858e]">
                  Verificación SHA-1
                </div>
                <div className="mt-0.5 font-semibold text-[#f2f2f0] tabular-nums">
                  {envSimulator.shaCount}/{state.mods.length} hashes
                </div>
                <div className="mt-0.5 font-mono text-[10.5px] text-[#85858e]">
                  {envSimulator.shaCount > 0 ? 'Match exacto por binario' : 'Por nombre / slug'}
                </div>
              </div>
              <div className="rounded-[10px] border border-white/[0.06] bg-[#0b0b0f] px-3 py-2">
                <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#85858e]">
                  Carga pesada
                </div>
                <div className="mt-0.5 font-semibold text-[#f2f2f0] tabular-nums">
                  {envSimulator.heavyCount} mod(s)
                </div>
                <div className="mt-0.5 font-mono text-[10.5px] text-[#85858e]">
                  {envSimulator.clientOnly} solo cliente (no subir)
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `Todos (${state.mods.length})` },
                  { id: 'server_side', label: `Va al servidor (${envSimulator.serverOnly + envSimulator.both})` },
                  { id: 'client_only', label: `Solo cliente (${envSimulator.clientOnly})` },
                  { id: 'server_only', label: `Solo servidor (${envSimulator.serverOnly})` },
                  { id: 'both', label: `Ambos (${envSimulator.both})` },
                  ...(envSimulator.unknown > 0
                    ? [{ id: 'unknown' as const, label: `Sin clasificar (${envSimulator.unknown})` }]
                    : []),
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setEnvFilter(pill.id)}
                  className={`rounded-[8px] border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                    envFilter === pill.id
                      ? 'border-[#f2f2f0]/45 bg-[#f2f2f0]/[0.13] text-[#e5a93c]'
                      : 'border-white/10 bg-[#0b0b0f] text-[#85858e] hover:text-[#f2f2f0]'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Tracked mods list */}
        <div className="pt-2">
          {state.mods.length === 0 ? (
            <div className="grid place-items-center rounded-[14px] border border-dashed border-white/15 py-12 text-center">
              <ShieldCheck className="h-9 w-9 text-[#85858e]" />
              <p className="mt-2.5 text-[15px] font-semibold text-[#f2f2f0]">
                Aún no hay mods en tu lista de comprobación
              </p>
              <p className="mt-1 max-w-[46ch] text-[13px] text-[#85858e]">
                Busca mods en Modrinth arriba, arrastra/carga los archivos <span className="font-mono">.jar</span>{' '}
                de tu carpeta de mods (con verificación SHA-1) o usa <strong className="text-[#f2f2f0]">+ Preset técnico</strong>.
              </p>
            </div>
          ) : filteredMods.length === 0 ? (
            <div className="rounded-[14px] border border-dashed border-white/15 py-8 text-center text-[13px] text-[#85858e]">
              No hay mods en el filtro seleccionado.{' '}
              <button
                type="button"
                onClick={() => setEnvFilter('all')}
                className="font-semibold text-[#f2f2f0] hover:underline"
              >
                Ver todos
              </button>
            </div>
          ) : (
            <ul className="grid gap-2">
              {filteredMods.map((mod) => {
                const res = results[mod.id];
                const status = res?.status ?? 'idle';
                const bucket = envSimulator.bucketByModId[mod.id] ?? 'unknown';
                const perf = getModPerfProfile(res?.matchedSlug || mod.slug, mod.query);

                return (
                  <li
                    key={mod.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[13px] border border-white/[0.08] bg-[#111114] px-4 py-3"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <ModIcon
                        src={mod.iconUrl || res?.iconUrl}
                        title={res?.matchedTitle || mod.title}
                        sizeClass="h-10 w-10"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="text-[14.5px] text-[#f2f2f0]">
                            {res?.matchedTitle || mod.title}
                          </strong>
                          <span className="font-mono text-[11px] text-[#85858e]">
                            {res?.matchedSlug || mod.slug || mod.query}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setState((prev) => ({
                                ...prev,
                                mods: prev.mods.map((m) =>
                                  m.id === mod.id ? { ...m, required: !m.required } : m
                                ),
                              }))
                            }
                            className={`rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.05em] ${
                              mod.required
                                ? 'border-[#f2f2f0]/40 bg-[#f2f2f0]/[0.12] text-[#e5a93c]'
                                : 'border-white/10 bg-white/[0.03] text-[#85858e]'
                            }`}
                          >
                            {mod.required ? 'Obligatorio' : 'Opcional'}
                          </button>
                          {bucket !== 'unknown' && (
                            <span
                              className={`font-mono text-[10px] uppercase tracking-[0.04em] px-1.5 py-0.5 rounded-[6px] border ${
                                bucket === 'server_only'
                                  ? 'border-[#52d19a]/30 bg-[#52d19a]/[0.08] text-[#8be6be]'
                                  : bucket === 'client_only'
                                    ? 'border-[#8bb8ff]/30 bg-[#8bb8ff]/[0.08] text-[#b4d2ff]'
                                    : 'border-white/12 bg-white/[0.04] text-[#b2b2b8]'
                              }`}
                            >
                              {getEnvBucketLabel(bucket)}
                            </span>
                          )}
                          {(mod.hashMatched || res?.hashVerified) && (
                            <span
                              title={mod.sha1 ? `SHA-1: ${mod.sha1}` : 'Verificado por hash SHA-1'}
                              className="inline-flex items-center gap-0.5 font-mono text-[10px] text-[#52d19a]"
                            >
                              <Fingerprint className="h-3 w-3" />
                              SHA-1
                            </span>
                          )}
                          {perf && (
                            <span
                              title={perf.note}
                              className={`font-mono text-[10px] ${
                                perf.impactScore < 0
                                  ? 'text-[#52d19a]'
                                  : perf.impactScore > 0
                                    ? 'text-[#f4d9a4]'
                                    : 'text-[#85858e]'
                              }`}
                            >
                              · {perf.label}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[12.5px] text-[#b2b2b8]">
                          {status === 'idle' && (res?.message || 'Pendiente de verificar en Modrinth.')}
                          {status === 'checking' && 'Consultando versiones…'}
                          {status !== 'idle' && status !== 'checking' && (
                            <>
                              {res?.message}
                              {res?.matchedVersion && (
                                <span className="ml-2 font-mono text-[11.5px] text-[#f2f2f0]">
                                  {mod.currentVersion && mod.currentVersion !== res.matchedVersion
                                    ? `v${mod.currentVersion} → v${res.matchedVersion}`
                                    : `v${res.matchedVersion}`}
                                </span>
                              )}
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {status === 'compatible' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#52d19a]/15 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#52d19a]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Compatible
                        </span>
                      )}
                      {status === 'prerelease' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#f5b84a]/15 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#f5b84a]">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Beta/Alpha
                        </span>
                      )}
                      {(status === 'missing' || status === 'not_found' || status === 'error') && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#ff6b6b]/15 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#ff6b6b]">
                          <XCircle className="h-3.5 w-3.5" />
                          {status === 'missing'
                            ? 'Pendiente'
                            : status === 'not_found'
                              ? 'No hallado'
                              : 'Error'}
                        </span>
                      )}

                      {res?.url && (
                        <a
                          href={res.url}
                          target="_blank"
                          rel="noreferrer"
                          aria-label="Abrir en Modrinth"
                          className="rounded-[8px] border border-white/10 bg-white/[0.03] p-1.5 text-[#b2b2b8] hover:text-[#f2f2f0]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleCheckOne(mod)}
                        aria-label={`Verificar ${mod.title}`}
                        className="rounded-[8px] border border-white/10 bg-white/[0.03] p-1.5 text-[#b2b2b8] hover:text-[#f2f2f0]"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${status === 'checking' ? 'animate-spin' : ''}`}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setState((prev) => ({
                            ...prev,
                            mods: prev.mods.filter((m) => m.id !== mod.id),
                          }));
                          setResults((prev) => {
                            const next = { ...prev };
                            delete next[mod.id];
                            return next;
                          });
                        }}
                        aria-label={`Quitar ${mod.title}`}
                        className="rounded-[8px] border border-white/10 bg-white/[0.03] p-1.5 text-[#b2b2b8] hover:border-[#ff6b6b]/40 hover:text-[#ffb3ad]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Export .mrpack modal */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <div className="w-full max-w-[540px] rounded-[20px] border border-white/15 bg-[#111114] p-5 shadow-[0_24px_60px_rgba(0,0,0,0.5)] space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#f2f2f0]">
                  Exportador local · Modrinth .mrpack
                </p>
                <h2 className="mt-0.5 text-[19px] font-semibold text-[#f2f2f0]">
                  Generar paquete para {state.targetVersion}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                aria-label="Cerrar exportador"
                className="rounded-[8px] p-1 text-[#b2b2b8] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-3 text-[13px]">
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_130px] gap-3">
                <label className="grid gap-1 text-[#b2b2b8]">
                  <span>Nombre del pack</span>
                  <input
                    type="text"
                    value={packName}
                    onChange={(e) => setPackName(e.target.value)}
                    className="rounded-[10px] border border-white/12 bg-[#0b0b0f] px-3 py-2 text-[#f2f2f0] focus:border-[#f2f2f0]/50 focus:outline-none"
                  />
                </label>
                <label className="grid gap-1 text-[#b2b2b8]">
                  <span>Versión</span>
                  <input
                    type="text"
                    value={packVersion}
                    onChange={(e) => setPackVersion(e.target.value)}
                    placeholder="1.0.0"
                    className="rounded-[10px] border border-white/12 bg-[#0b0b0f] px-3 py-2 font-mono text-[#f2f2f0] focus:border-[#f2f2f0]/50 focus:outline-none"
                  />
                </label>
              </div>

              <label className="grid gap-1 text-[#b2b2b8]">
                <span>Resumen (opcional)</span>
                <input
                  type="text"
                  value={packSummary}
                  onChange={(e) => setPackSummary(e.target.value)}
                  placeholder={`Pack verificado con Datum Canary para ${serverName}`}
                  className="rounded-[10px] border border-white/12 bg-[#0b0b0f] px-3 py-2 text-[#f2f2f0] focus:border-[#f2f2f0]/50 focus:outline-none"
                />
              </label>

              <label className="grid gap-1 text-[#b2b2b8]">
                <span>
                  Versión de {LOADERS.find((l) => l.id === state.loader)?.label ?? state.loader}
                  {loadingLoaderVer ? ' (consultando…)' : ''}
                </span>
                <input
                  type="text"
                  value={loaderVersion}
                  onChange={(e) => setLoaderVersion(e.target.value)}
                  placeholder="Ej. 0.16.10 (opcional si se define en el launcher)"
                  className="rounded-[10px] border border-white/12 bg-[#0b0b0f] px-3 py-2 font-mono text-[#f2f2f0] focus:border-[#f2f2f0]/50 focus:outline-none"
                />
              </label>

              <div className="flex flex-wrap gap-4 pt-1 text-[12.5px] text-[#b2b2b8]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeOptional}
                    onChange={(e) => setIncludeOptional(e.target.checked)}
                    className="accent-[#f2f2f0]"
                  />
                  Incluir mods opcionales
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={serverOnly}
                    onChange={(e) => setServerOnly(e.target.checked)}
                    className="accent-[#f2f2f0]"
                  />
                  Solo compatibles con servidor
                </label>
              </div>

              <div className="rounded-[12px] border border-white/[0.08] bg-[#0b0b0f] px-3.5 py-2.5 text-[12.5px] text-[#b2b2b8] tabular-nums">
                Se empaquetarán{' '}
                <strong className="text-[#f2f2f0]">{exportPreview.index.files.length}</strong>{' '}
                archivo(s) con hashes SHA-1 y SHA-512 verificados.
                {exportPreview.skippedCount > 0 && (
                  <span className="text-[#f4d9a4]">
                    {' '}
                    ({exportPreview.skippedCount} omitido(s) sin versión compatible o sin hash.)
                  </span>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="rounded-[10px] border border-white/12 px-3.5 py-2 text-[12.5px] font-medium text-[#b2b2b8] hover:text-[#f2f2f0]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={exportPreview.index.files.length === 0}
                onClick={() => {
                  const res = downloadMrpackArchive(state.mods, results, {
                    packName,
                    versionId: packVersion,
                    summary: packSummary,
                    mcVersion: state.targetVersion,
                    loader: state.loader,
                    loaderVersion,
                    includeOptional,
                    serverOnly,
                  });
                  setShowExportModal(false);
                  onToast(`Exportado «${res.filename}» (${res.fileCount} mods).`);
                }}
                className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#f2f2f0] px-4 py-2 text-[12.5px] font-semibold text-[#09090b] hover:bg-[#ffffff] disabled:opacity-45"
              >
                <Download className="h-3.5 w-3.5" />
                Descargar .mrpack
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
