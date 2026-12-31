import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { ArrowLeft, Copy, Download, FolderOpen, Plus, X } from 'lucide-react';
import { CubeIcon } from './components/CubeIcon';
import { DatumEyeLoader } from './components/DatumEyeLoader';
import { DatumMark } from './components/DatumMark';
import { HeroView } from './components/HeroView';
import { LandingView } from './components/LandingView';
import { MaterialsView } from './components/MaterialsView';

const loadSchematicViewer3D = () =>
  import('./components/SchematicViewer3D').then((m) => ({ default: m.SchematicViewer3D }));

const AfkPlannerView = lazy(() =>
  import('./components/AfkPlannerView').then((m) => ({ default: m.AfkPlannerView }))
);
const ArchiveView = lazy(() =>
  import('./components/ArchiveView').then((m) => ({ default: m.ArchiveView }))
);
const AtlasView = lazy(() =>
  import('./components/AtlasView').then((m) => ({ default: m.AtlasView }))
);
const CanaryView = lazy(() =>
  import('./components/CanaryView').then((m) => ({ default: m.CanaryView }))
);
const FarmCardsView = lazy(() =>
  import('./components/FarmCardsView').then((m) => ({ default: m.FarmCardsView }))
);
const ForecastView = lazy(() =>
  import('./components/ForecastView').then((m) => ({ default: m.ForecastView }))
);
const GapsView = lazy(() =>
  import('./components/GapsView').then((m) => ({ default: m.GapsView }))
);
const GoogleDriveModal = lazy(() =>
  import('./components/GoogleDriveModal').then((m) => ({ default: m.GoogleDriveModal }))
);
const PaletteSwapView = lazy(() =>
  import('./components/PaletteSwapView').then((m) => ({ default: m.PaletteSwapView }))
);
const RecipesView = lazy(() =>
  import('./components/RecipesView').then((m) => ({ default: m.RecipesView }))
);
const RoiView = lazy(() =>
  import('./components/RoiView').then((m) => ({ default: m.RoiView }))
);
const SchematicViewer3D = lazy(loadSchematicViewer3D);
const ShulkerPlanView = lazy(() =>
  import('./components/ShulkerPlanView').then((m) => ({ default: m.ShulkerPlanView }))
);

function LazyPanelFallback({ label = 'Cargando módulo…' }: { label?: string }) {
  return (
    <div className="grid place-items-center rounded-[16px] border border-white/[0.06] bg-[#0b0b0f]/70 py-20 text-center">
      <span className="h-6 w-6 rounded-full border-2 border-white/15 border-t-[#f2f2f0] animate-spin" />
      <p className="mt-2.5 text-[13px] text-[#85858e]">{label}</p>
    </div>
  );
}
import { buildRecipeMap, normalizeItemId } from './data/recipes';
import { forceReleaseAllBodyScrollLocks } from './lib/bodyScrollLock';
import { downloadTextFile, parseFarmCardText } from './lib/farmcard';
import {
  clearCachedToken,
  googleSignIn,
  initAuth,
  logoutGoogle,
} from './lib/googleDrive';
import { useIconRegistry } from './lib/iconStore';
import { applyMaterialSwap } from './lib/paletteSwaps';
import { extractDatumZip } from './lib/zipImporter';
import {
  parseAnySchematicFile,
  parseMaterialListText,
  type ParsedSchematicResult,
} from './lib/litematicParser';
import {
  computeForecast,
  computeFullPlanAnalysis,
  computeRoi,
  exportPlanToCsv,
  exportPlanToMarkdown,
  formatDuration,
  formatNumber,
  formatShortDate,
} from './lib/planner';
import {
  clearAtlasState,
  clearCanaryState,
  clearWorkspaceState,
  loadWorkspaceState,
  readCanaryBackup,
  saveWorkspaceState,
  type RestoreBackupResult,
} from './lib/storage';
import { loadProjectVoxels, saveProjectVoxels } from './lib/voxelStore';
import type {
  AfkPlanConfig,
  FarmCard,
  ForecastConfig,
  ManualOverride,
  MaterialEntry,
  ProjectPlan,
  RecipeDefinition,
  RoiConfig,
  SchematicVoxelData,
  WorkspaceState,
} from './types/datum';

type ActiveTab =
  | 'materiales'
  | 'materias'
  | 'recetas'
  | 'paleta'
  | 'shulkers'
  | 'visor3d'
  | 'afk'
  | 'huecos'
  | 'roi'
  | 'pronostico'
  | 'farmcards'
  | 'archivo';

export default function App() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [workspace, setWorkspace] = useState<WorkspaceState>(() => loadWorkspaceState());
  const [moduleView, setModuleView] = useState<'home' | 'plan' | 'canary' | 'atlas'>('home');
  const [view, setView] = useState<'hero' | 'results'>('hero');
  const [tab, setTab] = useState<ActiveTab>('materiales');
  const [prefillFarmItem, setPrefillFarmItem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadingText, setLoadingText] = useState('Procesando archivo en tu navegador…');
  const [alert, setAlert] = useState<{ title: string; text: string } | null>(null);
  const [toast, setToast] = useState<{ text: string; isError: boolean } | null>(null);
  const [copyDialogText, setCopyDialogText] = useState<string | null>(null);
  const [swapUndoStack, setSwapUndoStack] = useState<
    Array<{ projectId: string; materials: MaterialEntry[]; label: string }>
  >([]);

  // Google Drive client-side auth state (access token lives strictly in memory)
  const [driveOpen, setDriveOpen] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [storageRevision, setStorageRevision] = useState(0);
  const [introReplayToken, setIntroReplayToken] = useState(0);
  const [leavingModule, setLeavingModule] = useState(false);
  const [returnedHome, setReturnedHome] = useState(false);
  const navTimerRef = useRef<number | null>(null);
  const [activeVoxels, setActiveVoxels] = useState<SchematicVoxelData | null>(null);
  const [loadingVoxels, setLoadingVoxels] = useState(false);
  const loadedVoxelsForIdRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const latestWorkspaceRef = useRef(workspace);
  latestWorkspaceRef.current = workspace;
  const { saveIcons } = useIconRegistry();

  // Debounce localStorage writes so rapid edits never stall the main thread
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveWorkspaceState(workspace);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [workspace]);

  useEffect(() => {
    return () => {
      if (navTimerRef.current !== null) window.clearTimeout(navTimerRef.current);
    };
  }, []);

  const goHome = useCallback(() => {
    // Safety net: if some view ever left the page scroll stuck on `overflow: hidden` (e.g. an
    // intro-animation or fullscreen-dialog lock that never got released), going Home should
    // always recover from it rather than leaving the user stuck even after navigating away.
    forceReleaseAllBodyScrollLocks();
    setAlert(null);
    if (moduleView === 'home' || leavingModule) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setReturnedHome(false);
      setModuleView('home');
      setView('hero');
      window.scrollTo({ top: 0 });
      return;
    }
    setLeavingModule(true);
    navTimerRef.current = window.setTimeout(() => {
      navTimerRef.current = null;
      setLeavingModule(false);
      setReturnedHome(true);
      setModuleView('home');
      setView('hero');
      window.scrollTo({ top: 0 });
    }, 195);
  }, [leavingModule, moduleView]);

  useEffect(() => {
    const flush = () => saveWorkspaceState(latestWorkspaceRef.current);
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, []);

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setDriveUser(signedInUser);
        setDriveToken(accessToken);
        setIsCheckingAuth(false);
      },
      () => {
        setDriveUser(null);
        setDriveToken(null);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  const showToast = useCallback((text: string, isError = false) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ text, isError });
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast(null);
    }, 3000);
  }, []);

  const activeProject = useMemo(
    () =>
      workspace.projects.find((p) => p.id === workspace.activeProjectId) ??
      workspace.projects[0],
    [workspace.projects, workspace.activeProjectId]
  );

  // Lazily load cached 3D voxel snapshot from IndexedDB only when opening the Visor 3D tab
  useEffect(() => {
    if (moduleView !== 'plan' || view !== 'results' || tab !== 'visor3d') return;
    if (loadedVoxelsForIdRef.current === activeProject.id) return;

    let active = true;
    setActiveVoxels(null);
    setLoadingVoxels(true);
    loadProjectVoxels(activeProject.id)
      .then((data) => {
        if (!active) return;
        loadedVoxelsForIdRef.current = activeProject.id;
        setActiveVoxels(data);
      })
      .finally(() => {
        if (active) setLoadingVoxels(false);
      });
    return () => {
      active = false;
    };
  }, [activeProject.id, moduleView, view, tab]);

  const canaryTargetVersion = useMemo(() => {
    void storageRevision;
    void moduleView;
    return readCanaryBackup()?.targetVersion;
  }, [storageRevision, moduleView]);

  const normalizedProjectMc = activeProject.meta.mcVersion?.replace(/^~/, '').trim();
  const hasCanaryVersionMismatch = Boolean(
    normalizedProjectMc &&
      canaryTargetVersion &&
      /^\d+\.\d+/.test(normalizedProjectMc) &&
      normalizedProjectMc !== canaryTargetVersion
  );

  const recipeMap = useMemo(
    () => buildRecipeMap(workspace.customRecipes),
    [workspace.customRecipes]
  );

  const analysis = useMemo(
    () => computeFullPlanAnalysis(activeProject, workspace.farmCards, recipeMap),
    [activeProject, workspace.farmCards, recipeMap]
  );

  const forecast = useMemo(
    () => computeForecast(activeProject, analysis.rawRows),
    [activeProject, analysis.rawRows]
  );

  const roi = useMemo(
    () => computeRoi(activeProject, analysis.rawRows, workspace.farmCards),
    [activeProject, analysis.rawRows, workspace.farmCards]
  );

  const previewRows = useMemo(() => {
    const out = [];
    for (const r of analysis.materialRows.slice(0, 2)) out.push(r);
    const topRaw = analysis.rawRows[0];
    if (topRaw) out.push(topRaw);
    return out;
  }, [analysis.materialRows, analysis.rawRows]);

  const updateActiveProject = useCallback((updater: (proj: ProjectPlan) => ProjectPlan) => {
    setWorkspace((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === prev.activeProjectId
          ? { ...updater(p), updatedAt: new Date().toISOString() }
          : p
      ),
    }));
  }, []);

  const addParsedProject = useCallback(
    (parsed: ParsedSchematicResult) => {
      const newProj: ProjectPlan = {
        id: `proj-${Date.now().toString(36)}`,
        name: parsed.suggestedName,
        description: parsed.description,
        serverName: workspace.serverName,
        materials: parsed.materials,
        stock: {},
        assignedFarmCards: {},
        manualOverrides: {},
        viewMode: 'raw',
        forecast: {
          startDate: new Date().toISOString().slice(0, 10),
          hoursPerDay: 2,
          executionMode: 'parallel',
        },
        roi: {
          enabled: true,
          outputItemId: 'iron_ingot',
          outputPerHour: 1980,
          referenceCostUnit: 'hours_equiv',
          valueWeightVsAverageFarm: 1,
        },
        meta: parsed.meta,
        isSample: false,
        updatedAt: new Date().toISOString(),
      };
      if (parsed.voxelData) {
        loadedVoxelsForIdRef.current = newProj.id;
        setActiveVoxels(parsed.voxelData);
        void saveProjectVoxels(newProj.id, parsed.voxelData);
      } else {
        loadedVoxelsForIdRef.current = newProj.id;
        setActiveVoxels(null);
      }
      setWorkspace((prev) => ({
        ...prev,
        activeProjectId: newProj.id,
        projects: [newProj, ...prev.projects],
      }));
      setTab('materiales');
      setView('results');
    },
    [workspace.serverName]
  );

  const handleSaveFarmCard = useCallback(
    (card: FarmCard) => {
      setWorkspace((prev) => {
        const exists = prev.farmCards.some((c) => c.id === card.id);
        return {
          ...prev,
          farmCards: exists
            ? prev.farmCards.map((c) => (c.id === card.id ? card : c))
            : [card, ...prev.farmCards],
        };
      });
      showToast(`FarmCard «${card.maquina}» guardada.`);
    },
    [showToast]
  );

  const handleFiles = useCallback(
    async (files: FileList | File[] | null) => {
      if (!files || files.length === 0) return;
      setAlert(null);
      setBusy(true);
      try {
        const pendingIcons: Array<{ name: string; blob: Blob }> = [];
        for (const file of Array.from(files)) {
          const lower = file.name.toLowerCase();
          if (
            lower.endsWith('.litematic') ||
            lower.endsWith('.schem') ||
            lower.endsWith('.schematic')
          ) {
            setLoadingText(`Descomprimiendo y leyendo «${file.name}»…`);
            const parsed = await parseAnySchematicFile(file);
            addParsedProject(parsed);
            showToast(`«${parsed.suggestedName}» cargado (${parsed.materials.length} materiales).`);
          } else if (lower.endsWith('.yaml') || lower.endsWith('.yml') || lower.endsWith('.json')) {
            setLoadingText(`Validando FarmCard «${file.name}»…`);
            const text = await file.text();
            const card = parseFarmCardText(text);
            handleSaveFarmCard(card);
            setTab('farmcards');
            setView('results');
          } else if (lower.endsWith('.txt') || lower.endsWith('.csv')) {
            setLoadingText(`Importando lista «${file.name}»…`);
            const text = await file.text();
            const parsed = parseMaterialListText(text, file.name);
            addParsedProject(parsed);
            showToast(`Lista «${parsed.suggestedName}» importada.`);
          } else if (lower.endsWith('.png')) {
            pendingIcons.push({ name: file.name, blob: file });
          } else if (lower.endsWith('.zip')) {
            setLoadingText(`Extrayendo paquete «${file.name}»…`);
            const extracted = await extractDatumZip(file);
            let savedIconCount = 0;
            if (extracted.icons.length > 0) {
              savedIconCount = await saveIcons(extracted.icons);
            }
            let importedFilesCount = 0;
            for (const inner of extracted.datumFiles) {
              const innerLower = inner.name.toLowerCase();
              try {
                if (
                  innerLower.endsWith('.litematic') ||
                  innerLower.endsWith('.schem') ||
                  innerLower.endsWith('.schematic')
                ) {
                  const parsed = await parseAnySchematicFile(inner);
                  addParsedProject(parsed);
                  importedFilesCount += 1;
                } else if (
                  innerLower.endsWith('.yaml') ||
                  innerLower.endsWith('.yml') ||
                  innerLower.endsWith('.json')
                ) {
                  const card = parseFarmCardText(await inner.text());
                  handleSaveFarmCard(card);
                  importedFilesCount += 1;
                } else if (innerLower.endsWith('.txt') || innerLower.endsWith('.csv')) {
                  const parsed = parseMaterialListText(await inner.text(), inner.name);
                  addParsedProject(parsed);
                  importedFilesCount += 1;
                }
              } catch {
                // Skip non-matching inner files gracefully when unpacking full project zips.
              }
            }
            if (savedIconCount === 0 && importedFilesCount === 0) {
              throw new Error(
                `«${file.name}» no contenía archivos .litematic/.schem/.schematic, FarmCards ni íconos .png compatibles.`
              );
            }
            const parts: string[] = [];
            if (importedFilesCount > 0) {
              parts.push(`${importedFilesCount} archivo(s) de proyecto`);
            }
            if (savedIconCount > 0) {
              parts.push(`${savedIconCount} íconos de Minecraft`);
            }
            showToast(`ZIP importado: ${parts.join(' y ')}.`);
          } else {
            throw new Error(
              `«${file.name}» no es un formato compatible. Usa .litematic, .schem, .schematic, .txt, .csv, .yaml FarmCard, .zip o .png.`
            );
          }
        }
        if (pendingIcons.length > 0) {
          const saved = await saveIcons(pendingIcons);
          showToast(`Se importaron ${saved} ícono(s) original(es) de Minecraft.`);
        }
      } catch (err) {
        setAlert({
          title: 'No se pudo leer el archivo',
          text: err instanceof Error ? err.message : 'Ocurrió un error al procesar el archivo.',
        });
      } finally {
        setBusy(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    },
    [addParsedProject, handleSaveFarmCard, saveIcons, showToast]
  );

  const handleDriveSignIn = useCallback(async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      setDriveUser(result.user);
      setDriveToken(result.accessToken);
      showToast('Google Drive conectado en modo de solo lectura.');
    } catch (err) {
      console.error('Google sign-in error:', err);
      setAuthNotice(
        'No se completó el inicio de sesión o se bloqueó la ventana emergente. Permite ventanas emergentes e inténtalo de nuevo.'
      );
    } finally {
      setIsSigningIn(false);
    }
  }, [showToast]);

  const handleDriveSignOut = useCallback(async () => {
    await logoutGoogle();
    setDriveUser(null);
    setDriveToken(null);
    showToast('Sesión de Google Drive cerrada.');
  }, [showToast]);

  const handleDriveAuthExpired = useCallback((message: string) => {
    clearCachedToken();
    setDriveToken(null);
    setDriveUser(null);
    setAuthNotice(message);
  }, []);

  // Global drag-and-drop support anywhere on results view
  useEffect(() => {
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
      }
    };
    const onDrop = (e: DragEvent) => {
      if (view !== 'results') return;
      if (e.dataTransfer?.files?.length) {
        e.preventDefault();
        void handleFiles(e.dataTransfer.files);
      }
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, [view, handleFiles]);

  const handleOpenPicker = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleCopySummary = async () => {
    const text = exportPlanToMarkdown(activeProject, analysis.rawRows, forecast);
    try {
      await navigator.clipboard.writeText(text);
      showToast('Resumen copiado al portapapeles.');
    } catch {
      setCopyDialogText(text);
    }
  };

  const handleNewBlankProject = () => {
    const newProj: ProjectPlan = {
      id: `proj-${Date.now().toString(36)}`,
      name: `Proyecto ${workspace.projects.length + 1}`,
      description: 'Lista manual. Añade ítems o arrastra un .litematic.',
      serverName: workspace.serverName,
      materials: [],
      stock: {},
      assignedFarmCards: {},
      manualOverrides: {},
      viewMode: 'raw',
      forecast: {
        startDate: new Date().toISOString().slice(0, 10),
        hoursPerDay: 2,
        executionMode: 'parallel',
      },
      roi: {
        enabled: true,
        outputItemId: 'iron_ingot',
        outputPerHour: 1500,
        referenceCostUnit: 'hours_equiv',
        valueWeightVsAverageFarm: 1,
      },
      meta: {
        fileName: 'lista_manual',
        format: 'manual',
        importedAt: new Date().toISOString(),
      },
      isSample: false,
      updatedAt: new Date().toISOString(),
    };
    setWorkspace((prev) => ({
      ...prev,
      activeProjectId: newProj.id,
      projects: [newProj, ...prev.projects],
    }));
    setTab('materiales');
    setView('results');
    showToast('Proyecto nuevo creado.');
  };

  const handleQuickCreateFarmCard = (itemId: string) => {
    setPrefillFarmItem(itemId);
    setTab('farmcards');
    setView('results');
  };

  const handleAddMaterial = (entry: MaterialEntry) => {
    updateActiveProject((p) => {
      const idx = p.materials.findIndex((m) => normalizeItemId(m.itemId) === entry.itemId);
      if (idx >= 0) {
        const next = [...p.materials];
        next[idx] = { ...next[idx], count: next[idx].count + entry.count };
        return { ...p, materials: next };
      }
      return { ...p, materials: [entry, ...p.materials] };
    });
    showToast(`Añadido ${entry.name} (${formatNumber(entry.count)}).`);
  };

  const handleSetManualOverride = (itemId: string, override: ManualOverride | null) => {
    const id = normalizeItemId(itemId);
    updateActiveProject((p) => {
      const next = { ...p.manualOverrides };
      if (override === null) delete next[id];
      else next[id] = override;
      return { ...p, manualOverrides: next };
    });
  };

  const topIconId = analysis.materialRows[0]?.itemId ?? 'copper_block';
  const totalBlocks =
    activeProject.meta.totalBlocks ??
    activeProject.materials.reduce((acc, m) => acc + m.count, 0);

  const handleSaveCustomRecipe = (recipe: RecipeDefinition) => {
    const id = normalizeItemId(recipe.outputId);
    setWorkspace((prev) => {
      const rest = prev.customRecipes.filter((r) => normalizeItemId(r.outputId) !== id);
      return { ...prev, customRecipes: [{ ...recipe, outputId: id, isCustom: true }, ...rest] };
    });
    showToast(`Receta personalizada para «${id}» guardada.`);
  };

  const handleDeleteCustomRecipe = (outputId: string) => {
    const id = normalizeItemId(outputId);
    setWorkspace((prev) => ({
      ...prev,
      customRecipes: prev.customRecipes.filter((r) => normalizeItemId(r.outputId) !== id),
    }));
    showToast('Receta personalizada eliminada.');
  };

  const handleCopyPlain = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('Lista de cajas copiada al portapapeles.');
    } catch {
      setCopyDialogText(text);
    }
  };

  const currentProjectUndo = swapUndoStack
    .slice()
    .reverse()
    .find((entry) => entry.projectId === activeProject.id);

  const handleApplyPaletteSwap = (fromId: string, toId: string, label: string) => {
    const prevMaterials = activeProject.materials.map((m) => ({ ...m }));
    setSwapUndoStack((prev) => [
      ...prev.slice(-19),
      { projectId: activeProject.id, materials: prevMaterials, label },
    ]);
    updateActiveProject((p) => ({
      ...p,
      materials: applyMaterialSwap(p.materials, fromId, toId),
    }));
    showToast(`Paleta actualizada: ${label}.`);
  };

  const handleUndoPaletteSwap = () => {
    const idx = (() => {
      for (let i = swapUndoStack.length - 1; i >= 0; i--) {
        if (swapUndoStack[i].projectId === activeProject.id) return i;
      }
      return -1;
    })();
    if (idx < 0) return;
    const entry = swapUndoStack[idx];
    updateActiveProject((p) => ({ ...p, materials: entry.materials }));
    setSwapUndoStack((prev) => prev.filter((_, i) => i !== idx));
    showToast(`Se deshizo «${entry.label}».`);
  };

  const tabs: Array<{ id: ActiveTab; label: string; count?: number }> = [
    { id: 'materiales', label: 'Materiales', count: analysis.materialRows.length },
    { id: 'materias', label: 'Materias primas', count: analysis.rawRows.length },
    { id: 'recetas', label: 'Recetas', count: analysis.usedRecipes.length },
    { id: 'paleta', label: 'Paleta' },
    { id: 'shulkers', label: 'Shulkers', count: analysis.materialBoxes },
    { id: 'visor3d', label: 'Visor 3D' },
    { id: 'afk', label: 'AFK y Turnos' },
    { id: 'huecos', label: 'Huecos', count: forecast.uncoveredCount },
    { id: 'roi', label: 'ROI' },
    { id: 'pronostico', label: 'Pronóstico' },
    { id: 'farmcards', label: 'FarmCards', count: workspace.farmCards.length },
    { id: 'archivo', label: 'Archivo' },
  ];

  return (
    <div className="relative min-h-screen flex flex-col bg-[#09090b] text-[#f2f2f0]">
      {/* ASCII robot-eye intro preloader (once per session, replayable from hero) */}
      <DatumEyeLoader replayToken={introReplayToken} />

      {/* Exact Datum ambient glow + masked 64px architectural grid */}
      <div className="datum-backdrop" aria-hidden="true">
        <div className="datum-backdrop-glow" />
        <div className="datum-backdrop-grid" />
      </div>

      {/* Hidden shared file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".litematic,.schem,.schematic,.txt,.csv,.yaml,.yml,.json,.zip,.png"
        className="hidden"
        onChange={(e) => void handleFiles(e.target.files)}
      />

      {/* Sticky translucent header matching user's index.html */}
      <header className="sticky top-0 z-40 h-16 border-b border-white/[0.06] bg-[#09090b]/95">
        <div className="mx-auto flex h-full w-full max-w-[1140px] items-center justify-between px-4 sm:px-6">
          <button
            type="button"
            onClick={goHome}
            className="group inline-flex items-center gap-2.5 text-[#f2f2f0] rounded-[10px] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2f2f0] cursor-pointer"
            aria-label="Datum, volver al inicio"
          >
            <DatumMark className="w-[34px] h-[34px] transition-transform duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.04]" />
            <span className="text-[21px] font-bold leading-none tracking-[-0.02em] text-[#e8edf2] whitespace-nowrap shrink-0">
              Datum
            </span>
            {moduleView !== 'home' && (
              <span className="rounded-full border border-[#f2f2f0]/40 bg-[#f2f2f0]/[0.13] px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[#f2f2f0]">
                {moduleView === 'plan' ? 'Plan' : moduleView === 'canary' ? 'Canary' : 'Atlas'}
              </span>
            )}
          </button>

          <div className="flex items-center gap-2 sm:gap-2.5">
            {moduleView !== 'home' && (
              <button
                type="button"
                onClick={goHome}
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/15 bg-white/[0.04] px-3 py-1.5 text-[13px] font-medium text-[#b2b2b8] hover:border-white/25 hover:text-[#f2f2f0] whitespace-nowrap cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Inicio</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setDriveOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/15 bg-white/[0.04] px-3 py-1.5 text-[13px] font-medium text-[#f2f2f0] hover:border-[#f2f2f0]/45 hover:bg-white/[0.08] whitespace-nowrap cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[#f2f2f0]" />
              <span className="hidden sm:inline">Drive</span>
              {driveToken && (
                <span
                  className="h-1.5 w-1.5 rounded-full bg-[#52d19a]"
                  aria-label="Conectado"
                />
              )}
            </button>
            {moduleView === 'plan' && view === 'hero' && (
              <button
                type="button"
                onClick={() => {
                  setTab('farmcards');
                  setView('results');
                }}
                className="hidden md:inline-flex rounded-[10px] border border-white/15 bg-white/[0.04] px-3 py-1.5 text-[13px] font-medium text-[#f2f2f0] hover:bg-white/[0.08] whitespace-nowrap cursor-pointer"
              >
                FarmCards ({workspace.farmCards.length})
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Error alert banner */}
      {alert && (
        <div className="relative z-20 mx-auto w-full max-w-[1140px] px-4 sm:px-6 pt-4">
          <div
            role="alert"
            className="flex items-start gap-3 rounded-[14px] border border-[#ff6b6b]/35 bg-[#ff5a5a]/[0.08] px-3.5 py-3 animate-rise"
          >
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#ff6e6e]/20 font-mono text-[13px] font-bold text-[#ffb3ad]">
              !
            </span>
            <div className="flex-1 min-w-0">
              <strong className="block text-[14px] text-[#f2f2f0]">{alert.title}</strong>
              <p className="mt-0.5 text-[13px] text-[#f0c9c5] break-words">{alert.text}</p>
            </div>
            <button
              type="button"
              onClick={() => setAlert(null)}
              aria-label="Cerrar aviso"
              className="rounded-[8px] p-1 text-[#f0c9c5] hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main views */}
      <main className="relative z-10 flex-1">
        {moduleView === 'home' ? (
          <LandingView
            animateReturn={returnedHome}
            onOpenPlan={() => {
              setModuleView('plan');
              setView('hero');
              window.scrollTo({ top: 0 });
            }}
            onOpenCanary={() => {
              setModuleView('canary');
              window.scrollTo({ top: 0 });
            }}
            onOpenAtlas={() => {
              setModuleView('atlas');
              window.scrollTo({ top: 0 });
            }}
            onReplayIntro={() => setIntroReplayToken((n) => n + 1)}
          />
        ) : (
          <div
            key={`${moduleView}-${view === 'results' ? 'results' : 'entry'}`}
            className={leavingModule ? 'animate-view-out' : 'animate-view-in'}
          >
            {moduleView === 'canary' ? (
              <Suspense fallback={<div className="mx-auto max-w-[1140px] px-4 sm:px-6 pt-10"><LazyPanelFallback label="Cargando Canary…" /></div>}>
                <CanaryView
                  key={`canary-${storageRevision}`}
                  serverName={workspace.serverName}
                  activeProjectMcVersion={activeProject.meta.mcVersion}
                  onCopyText={(txt) => void handleCopyPlain(txt)}
                  onToast={showToast}
                />
              </Suspense>
            ) : moduleView === 'atlas' ? (
              <Suspense fallback={<div className="mx-auto max-w-[1140px] px-4 sm:px-6 pt-10"><LazyPanelFallback label="Cargando Atlas…" /></div>}>
                <AtlasView
                  key={`atlas-${storageRevision}`}
                  serverName={workspace.serverName}
                  projects={workspace.projects}
                  farmCards={workspace.farmCards}
                  onOpenProject={(id) => {
                    setWorkspace((prev) => ({ ...prev, activeProjectId: id }));
                    setModuleView('plan');
                    setTab('materiales');
                    setView('results');
                  }}
                  onOpenFarmCards={() => {
                    setModuleView('plan');
                    setTab('farmcards');
                    setView('results');
                  }}
                  onCopyText={(txt) => void handleCopyPlain(txt)}
                  onToast={showToast}
                />
              </Suspense>
            ) : view === 'hero' ? (
              <HeroView
                previewProject={activeProject}
                previewMaterialCount={analysis.materialRows.length}
                previewRawCount={analysis.rawRows.length}
                previewBoxes={analysis.materialBoxes}
                previewRows={previewRows}
                projects={workspace.projects}
                onPickFiles={(files) => void handleFiles(files)}
                onOpenProject={(id) => {
                  setWorkspace((prev) => ({ ...prev, activeProjectId: id }));
                  setTab('materiales');
                  setView('results');
                }}
                onOpenFarmCards={() => {
                  setTab('farmcards');
                  setView('results');
                }}
                onOpenDrive={() => setDriveOpen(true)}
                busy={busy}
              />
            ) : null}
          </div>
        )}
        {moduleView === 'plan' && view === 'results' && (
          <section className={`mx-auto w-full max-w-[1140px] px-4 sm:px-6 pt-7 pb-16 ${leavingModule ? 'animate-view-out' : 'animate-view-in'}`}>
            {/* Filebar card matching user's exact .filebar */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-[22px] border border-white/[0.08] bg-[#111114] px-5 py-5">
              <div className="flex items-center gap-4 min-w-0 flex-1">
                <CubeIcon itemId={topIconId} className="w-[52px] h-[56px]" />
                <div className="min-w-0 flex-1">
                  <p className="mb-0.5 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-[#85858e]">
                    Schematic analizado
                  </p>
                  <input
                    type="text"
                    value={activeProject.name}
                    onChange={(e) =>
                      updateActiveProject((p) => ({ ...p, name: e.target.value }))
                    }
                    aria-label="Nombre del proyecto"
                    className="w-full max-w-lg bg-transparent text-[clamp(1.35rem,2.4vw,1.85rem)] font-bold leading-[1.12] tracking-[-0.028em] text-[#f2f2f0] focus:outline-none focus:underline decoration-[#f2f2f0]"
                  />
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[13px] text-[#b2b2b8]">
                    <span className="font-mono">{activeProject.meta.fileName}</span>
                    <span className="text-[#85858e]">·</span>
                    <span>{activeProject.serverName}</span>
                    {activeProject.meta.mcVersion && (
                      <>
                        <span className="text-[#85858e]">·</span>
                        <span>Minecraft {activeProject.meta.mcVersion}</span>
                      </>
                    )}
                    {activeProject.meta.dimensions && (
                      <>
                        <span className="text-[#85858e]">·</span>
                        <span className="font-mono">
                          {activeProject.meta.dimensions.x} × {activeProject.meta.dimensions.y} ×{' '}
                          {activeProject.meta.dimensions.z}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setView('hero')}
                  className="rounded-[10px] border border-white/15 bg-white/[0.04] px-3 py-2 text-[13px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08] whitespace-nowrap"
                >
                  Inicio
                </button>
                <button
                  type="button"
                  onClick={handleNewBlankProject}
                  className="inline-flex items-center gap-1 rounded-[10px] border border-white/15 bg-white/[0.04] px-3 py-2 text-[13px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08] whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nuevo
                </button>
                <button
                  type="button"
                  onClick={() => setDriveOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/15 bg-white/[0.04] px-3 py-2 text-[13px] font-semibold text-[#f2f2f0] hover:border-[#f2f2f0]/45 hover:bg-white/[0.08] whitespace-nowrap"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[#f2f2f0]" />
                  Google Drive
                </button>
                <button
                  type="button"
                  onClick={handleOpenPicker}
                  className="rounded-[10px] bg-[#f2f2f0] px-3.5 py-2 text-[13px] font-semibold text-[#09090b] shadow-[0_8px_24px_rgba(242,242,240,0.22)] hover:bg-[#ffffff] whitespace-nowrap"
                >
                  Cambiar archivo
                </button>
              </div>
            </div>

            {/* Project switcher strip when multiple projects exist */}
            {workspace.projects.length > 1 && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[12px]">
                <span className="mr-1 text-[#85858e]">Proyectos:</span>
                {workspace.projects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      setWorkspace((prev) => ({ ...prev, activeProjectId: p.id }))
                    }
                    className={`rounded-full border px-3 py-1 font-medium transition-colors whitespace-nowrap ${
                      p.id === activeProject.id
                        ? 'border-[#f2f2f0]/45 bg-[#f2f2f0]/[0.13] text-[#e5a93c]'
                        : 'border-white/[0.08] bg-[#111114] text-[#b2b2b8] hover:border-white/20 hover:text-[#f2f2f0]'
                    }`}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            )}

            {/* Status / compatibility banner */}
            <div
              role="status"
              className={`mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-[13px] border px-3.5 py-2.5 text-[13.5px] ${
                forecast.uncoveredCount === 0
                  ? 'border-[#52d19a]/25 bg-[#52d19a]/[0.06] text-[#b6ebd4]'
                  : 'border-[#f5b84a]/30 bg-[#f5b84a]/[0.07] text-[#f4d9a4]'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-[7px] h-2 w-2 shrink-0 rounded-full bg-current" />
                <span>
                  {forecast.uncoveredCount === 0
                    ? `Cobertura completa: todas las materias primas faltantes tienen FarmCard o tasa manual (${formatDuration(forecast.totalHoursExpected)} estimadas).`
                    : `Hay ${forecast.uncoveredCount} ${forecast.uncoveredCount === 1 ? 'materia prima' : 'materias primas'} sin FarmCard asignada. Revísalas en la pestaña Huecos para completar el pronóstico.`}
                </span>
              </div>
              {hasCanaryVersionMismatch && normalizedProjectMc && (
                <button
                  type="button"
                  onClick={() => setModuleView('canary')}
                  className="font-mono text-[11.5px] font-semibold text-[#f2f2f0] underline decoration-[#f2f2f0]/70 hover:text-[#e5a93c] whitespace-nowrap"
                >
                  MC {normalizedProjectMc} ≠ Canary {canaryTargetVersion} →
                </button>
              )}
            </div>

            {/* 4-column KPI strip matching user's exact .kpis */}
            <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <article className="rounded-[14px] border border-white/[0.08] bg-gradient-to-b from-white/[0.036] to-white/[0.014] px-[18px] py-4">
                <p className="mb-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#85858e]">
                  Materiales
                </p>
                <p className="flex items-baseline gap-2 text-[36px] font-bold leading-none tracking-[-0.03em] text-[#f2f2f0] tabular-nums">
                  {formatNumber(analysis.materialRows.length)}
                  <span className="text-[13px] font-medium tracking-normal text-[#b2b2b8]">
                    distintos
                  </span>
                </p>
                <p className="mt-2.5 text-[12.5px] text-[#85858e]">
                  {formatNumber(totalBlocks)} bloques en el schematic
                </p>
              </article>

              <article className="rounded-[14px] border border-white/[0.08] bg-gradient-to-b from-white/[0.036] to-white/[0.014] px-[18px] py-4">
                <p className="mb-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#85858e]">
                  Materias primas
                </p>
                <p className="flex items-baseline gap-2 text-[36px] font-bold leading-none tracking-[-0.03em] text-[#f2f2f0] tabular-nums">
                  {formatNumber(analysis.rawRows.length)}
                  <span className="text-[13px] font-medium tracking-normal text-[#b2b2b8]">
                    por receta
                  </span>
                </p>
                <p className="mt-2.5 text-[12.5px] text-[#85858e]">
                  {formatNumber(analysis.usedRecipes.length)} recetas en la cadena
                </p>
              </article>

              <article className="rounded-[14px] border border-[#f2f2f0]/40 bg-gradient-to-b from-[#f2f2f0]/[0.1] to-[#f2f2f0]/[0.03] px-[18px] py-4">
                <p className="mb-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#85858e]">
                  Cajas de shulker
                </p>
                <p className="flex items-baseline gap-2 text-[36px] font-bold leading-none tracking-[-0.03em] text-[#f2f2f0] tabular-nums">
                  {formatNumber(analysis.materialBoxes)}
                  <span className="text-[13px] font-medium tracking-normal text-[#b2b2b8]">
                    para materiales
                  </span>
                </p>
                <p className="mt-2.5 text-[12.5px] text-[#b2b2b8]">
                  Materias primas: {formatNumber(analysis.rawBoxes)} cajas aprox.
                </p>
              </article>

              <article className="rounded-[14px] border border-white/[0.08] bg-gradient-to-b from-white/[0.036] to-white/[0.014] px-[18px] py-4">
                <p className="mb-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#85858e]">
                  Pronóstico
                </p>
                <p className="flex items-baseline gap-2 text-[28px] font-bold leading-[1.15] tracking-[-0.03em] text-[#f2f2f0] tabular-nums">
                  {forecast.timelineRows.length > 0
                    ? `${formatShortDate(forecast.earliestDate)} – ${formatShortDate(forecast.latestDate)}`
                    : 'Listo'}
                </p>
                <p className="mt-2.5 text-[12.5px] text-[#85858e]">
                  {formatDuration(forecast.totalHoursExpected)} · {forecast.uncoveredCount} huecos
                </p>
              </article>
            </div>

            {/* Tabs bar + export buttons matching user's exact .tabs-bar */}
            <div className="mt-7 mb-3.5 flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Vistas del plan"
                className="flex max-w-full gap-1 overflow-x-auto rounded-[14px] border border-white/[0.08] bg-[#111114] p-1"
              >
                {tabs.map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTab(item.id)}
                      onMouseEnter={
                        item.id === 'visor3d' ? () => void loadSchematicViewer3D() : undefined
                      }
                      onFocus={
                        item.id === 'visor3d' ? () => void loadSchematicViewer3D() : undefined
                      }
                      className={`inline-flex items-center gap-2 rounded-[10px] px-3.5 py-2 text-[13.5px] whitespace-nowrap transition-colors ${
                        active
                          ? 'bg-[#f2f2f0] font-semibold text-[#0b0b0d]'
                          : 'font-medium text-[#b2b2b8] hover:text-[#f2f2f0]'
                      }`}
                    >
                      {item.label}
                      {item.count !== undefined && (
                        <span
                          className={`rounded-full px-1.5 py-px font-mono text-[11px] font-semibold tabular-nums ${
                            active
                              ? 'bg-[#09090b]/12 text-[#0b0b0d]'
                              : item.id === 'huecos' && item.count > 0
                                ? 'bg-[#ff6b6b]/20 text-[#ffb3ad]'
                                : 'bg-white/[0.08] text-[#b2b2b8]'
                          }`}
                        >
                          {item.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopySummary()}
                  className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/15 bg-white/[0.04] px-3 py-2 text-[12.5px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08] whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copiar resumen
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadTextFile(
                      `datum-materiales-${activeProject.id}.csv`,
                      '\uFEFF' + exportPlanToCsv(analysis.materialRows),
                      'text/csv;charset=utf-8'
                    );
                    showToast('CSV de materiales descargado.');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/15 bg-white/[0.04] px-3 py-2 text-[12.5px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08] whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV materiales
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadTextFile(
                      `datum-materias-primas-${activeProject.id}.csv`,
                      '\uFEFF' + exportPlanToCsv(analysis.rawRows),
                      'text/csv;charset=utf-8'
                    );
                    showToast('CSV de materias primas descargado.');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/15 bg-white/[0.04] px-3 py-2 text-[12.5px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08] whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV mat. primas
                </button>
              </div>
            </div>

            {/* Active panel container matching user's .panel */}
            <div className="rounded-[20px] border border-white/[0.08] bg-[#0e0e12]/65 p-4 sm:p-[18px]">
              {tab === 'materiales' && (
                <MaterialsView
                  rows={analysis.materialRows}
                  isRaw={false}
                  farmCards={workspace.farmCards}
                  onUpdateStock={(itemId, stock) =>
                    updateActiveProject((p) => ({
                      ...p,
                      stock: { ...p.stock, [normalizeItemId(itemId)]: stock },
                    }))
                  }
                  onAssignFarmCard={(itemId, fcId) =>
                    updateActiveProject((p) => ({
                      ...p,
                      assignedFarmCards: {
                        ...p.assignedFarmCards,
                        [normalizeItemId(itemId)]: fcId,
                      },
                    }))
                  }
                  onAddMaterial={handleAddMaterial}
                  onRemoveMaterial={(itemId) =>
                    updateActiveProject((p) => ({
                      ...p,
                      materials: p.materials.filter(
                        (m) => normalizeItemId(m.itemId) !== normalizeItemId(itemId)
                      ),
                    }))
                  }
                  onQuickCreateFarmCard={handleQuickCreateFarmCard}
                />
              )}

              {tab === 'materias' && (
                <MaterialsView
                  rows={analysis.rawRows}
                  isRaw={true}
                  farmCards={workspace.farmCards}
                  onUpdateStock={(itemId, stock) =>
                    updateActiveProject((p) => ({
                      ...p,
                      stock: { ...p.stock, [normalizeItemId(itemId)]: stock },
                    }))
                  }
                  onAssignFarmCard={(itemId, fcId) =>
                    updateActiveProject((p) => ({
                      ...p,
                      assignedFarmCards: {
                        ...p.assignedFarmCards,
                        [normalizeItemId(itemId)]: fcId,
                      },
                    }))
                  }
                  onQuickCreateFarmCard={handleQuickCreateFarmCard}
                />
              )}

              <Suspense fallback={<LazyPanelFallback label={tab === 'visor3d' ? 'Cargando motor 3D Lodestone…' : 'Cargando pestaña…'} />}>
                {tab === 'recetas' && (
                  <RecipesView
                    recipes={analysis.usedRecipes}
                    customRecipes={workspace.customRecipes}
                    onSaveCustomRecipe={handleSaveCustomRecipe}
                    onDeleteCustomRecipe={handleDeleteCustomRecipe}
                  />
                )}

                {tab === 'paleta' && (
                  <PaletteSwapView
                    project={activeProject}
                    farmCards={workspace.farmCards}
                    recipeMap={recipeMap}
                    canUndo={Boolean(currentProjectUndo)}
                    undoLabel={currentProjectUndo?.label ?? null}
                    onApplySwap={handleApplyPaletteSwap}
                    onUndoSwap={handleUndoPaletteSwap}
                  />
                )}

                {tab === 'shulkers' && (
                  <ShulkerPlanView
                    projectId={activeProject.id}
                    rows={analysis.materialRows}
                    projectName={activeProject.name}
                    layerCounts={
                      loadedVoxelsForIdRef.current === activeProject.id
                        ? activeVoxels?.layerCounts
                        : undefined
                    }
                    projectHeight={activeProject.meta.dimensions?.y}
                    onCopyText={(txt) => void handleCopyPlain(txt)}
                  />
                )}

                {tab === 'visor3d' && (
                  <SchematicViewer3D
                    projectName={activeProject.name}
                    isLitematic={
                      activeProject.meta.format === 'litematic' ||
                      activeProject.meta.format === 'schem' ||
                      activeProject.meta.format === 'schematic'
                    }
                    voxelData={activeVoxels}
                    loading={loadingVoxels}
                    onRequestImportFile={handleOpenPicker}
                  />
                )}

                {tab === 'afk' && (
                  <AfkPlannerView
                    project={activeProject}
                    rawRows={analysis.rawRows}
                    storageRevision={storageRevision}
                    onUpdateAfkConfig={(afk: AfkPlanConfig) =>
                      updateActiveProject((p) => ({ ...p, afk }))
                    }
                    onOpenAtlas={() => setModuleView('atlas')}
                    onCopyText={(txt) => void handleCopyPlain(txt)}
                    onToast={showToast}
                  />
                )}

                {tab === 'huecos' && (
                  <GapsView
                    rows={analysis.rawRows}
                    onSetManualOverride={handleSetManualOverride}
                    onQuickCreateFarmCard={handleQuickCreateFarmCard}
                  />
                )}

                {tab === 'roi' && (
                  <RoiView
                    project={activeProject}
                    rawRows={analysis.rawRows}
                    roi={roi}
                    onUpdateRoi={(patch: Partial<RoiConfig>) =>
                      updateActiveProject((p) => ({ ...p, roi: { ...p.roi, ...patch } }))
                    }
                  />
                )}

                {tab === 'pronostico' && (
                  <ForecastView
                    config={activeProject.forecast}
                    forecast={forecast}
                    rawRows={analysis.rawRows}
                    usedRecipes={analysis.usedRecipes}
                    onQuickCreateFarmCard={handleQuickCreateFarmCard}
                    onUpdateConfig={(patch: Partial<ForecastConfig>) =>
                      updateActiveProject((p) => ({
                        ...p,
                        forecast: { ...p.forecast, ...patch },
                      }))
                    }
                    onCopyMarkdown={() => void handleCopySummary()}
                    onDownloadMarkdown={() =>
                      downloadTextFile(
                        `${activeProject.name}-plan.md`,
                        exportPlanToMarkdown(activeProject, analysis.rawRows, forecast),
                        'text/markdown;charset=utf-8'
                      )
                    }
                    onDownloadCsv={() =>
                      downloadTextFile(
                        `datum-materias-primas-${activeProject.id}.csv`,
                        '\uFEFF' + exportPlanToCsv(analysis.rawRows),
                        'text/csv;charset=utf-8'
                      )
                    }
                  />
                )}

                {tab === 'farmcards' && (
                  <FarmCardsView
                    farmCards={workspace.farmCards}
                    prefillItemId={prefillFarmItem}
                    onClearPrefill={() => setPrefillFarmItem(null)}
                    onSaveFarmCard={handleSaveFarmCard}
                    onDeleteFarmCard={(id) => {
                      setWorkspace((prev) => ({
                        ...prev,
                        farmCards: prev.farmCards.filter((c) => c.id !== id),
                      }));
                      showToast('FarmCard eliminada.');
                    }}
                  />
                )}

                {tab === 'archivo' && (
                  <ArchiveView
                    project={activeProject}
                    workspace={workspace}
                    storageRevision={storageRevision}
                    onUpdateServerName={(name) =>
                      setWorkspace((prev) => ({ ...prev, serverName: name }))
                    }
                    onRestoreBackup={(res: RestoreBackupResult) => {
                      setWorkspace(res.plan);
                      setStorageRevision((n) => n + 1);
                      const parts = [
                        `${res.plan.projects.length} proyectos`,
                        `${res.plan.farmCards.length} FarmCards`,
                      ];
                      if (res.restoredCanary) parts.push(`${res.canaryCount} mods (Canary)`);
                      if (res.restoredAtlas) parts.push(`${res.atlasCount} máquinas (Atlas)`);
                      showToast(`Respaldo restaurado: ${parts.join(' · ')}.`);
                    }}
                    onResetWorkspace={() => {
                      setWorkspace(clearWorkspaceState());
                      showToast('Ejemplos restablecidos.');
                    }}
                    onResetModules={() => {
                      clearCanaryState();
                      clearAtlasState();
                      setStorageRevision((n) => n + 1);
                      showToast('Canary y Atlas restablecidos.');
                    }}
                  />
                )}
              </Suspense>
            </div>
          </section>
        )}
      </main>

      {/* Footer matching user's index.html */}
      <footer className="relative z-10 mt-6 border-t border-white/[0.08] py-7">
        <div className="mx-auto grid w-full max-w-[1140px] gap-2.5 px-4 sm:px-6">
          <div className="flex items-center gap-2.5 text-[13.5px] text-[#b2b2b8]">
            <DatumMark className="w-[22px] h-[22px]" />
            <span>
              <strong className="font-semibold text-[#e8edf2]">Datum</strong> · Plan · Canary · Atlas (v0.3.0) —
              herramientas abiertas para máquinas de Minecraft técnico.
            </span>
          </div>
          <p className="max-w-[100ch] text-[12.5px] leading-[1.6] text-[#85858e]">
            Plan it. Build it. Prove it. Todo se calcula en tu navegador y se guarda localmente, con
            importación opcional en modo de solo lectura desde Google Drive. Servidor de referencia:{' '}
            {workspace.serverName}.
          </p>
        </div>
      </footer>

      {/* Copy-fallback dialog */}
      {copyDialogText !== null && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-[660px] rounded-[20px] border border-white/15 bg-[#111114] p-5 shadow-[0_24px_60px_rgba(0,0,0,0.45)] space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#85858e]">
                  Resumen para Discord o chat
                </p>
                <h2 className="mt-0.5 text-[20px] font-semibold text-[#f2f2f0]">
                  Copia el resumen a mano
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCopyDialogText(null)}
                aria-label="Cerrar"
                className="rounded-[8px] p-1 text-[#b2b2b8] hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-[13px] text-[#b2b2b8]">
              Tu navegador no permitió copiar automáticamente. Selecciona el texto y pulsa Ctrl+C.
            </p>
            <textarea
              readOnly
              value={copyDialogText}
              rows={12}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full rounded-[12px] border border-white/10 bg-[#0b0b0f] p-3.5 font-mono text-[12px] text-[#b2b2b8]"
            />
          </div>
        </div>
      )}

      {/* Loading overlay */}
      {busy && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-[#09090b]/72 p-5 backdrop-blur-sm">
          <div className="flex items-center gap-4 rounded-[18px] border border-white/15 bg-[#111114] px-6 py-5 shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
            <span className="h-7 w-7 shrink-0 rounded-full border-[3px] border-white/15 border-t-[#f2f2f0] animate-spin" />
            <div>
              <strong className="block text-[15px] text-[#f2f2f0]">Procesando archivo…</strong>
              <p className="mt-0.5 text-[13px] text-[#b2b2b8]">{loadingText}</p>
            </div>
          </div>
        </div>
      )}

      {/* Google Drive read-only importer modal (lazy-mounted only when opened) */}
      {driveOpen && (
        <Suspense fallback={null}>
          <GoogleDriveModal
            open={driveOpen}
            user={driveUser}
            accessToken={driveToken}
            isCheckingAuth={isCheckingAuth}
            isSigningIn={isSigningIn}
            authNotice={authNotice}
            onSignIn={handleDriveSignIn}
            onSignOut={handleDriveSignOut}
            onAuthExpired={handleDriveAuthExpired}
            onImportFiles={(files) => handleFiles(files)}
            onClose={() => setDriveOpen(false)}
            onToast={showToast}
          />
        </Suspense>
      )}

      {/* Warm white toast matching user's exact .toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-[12px] px-4 py-2.5 text-[13.5px] font-medium shadow-[0_16px_40px_rgba(0,0,0,0.5)] ${
            toast.isError ? 'bg-[#ffd9d4] text-[#57120c]' : 'bg-[#f2f2f0] text-[#0b0b0d]'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
