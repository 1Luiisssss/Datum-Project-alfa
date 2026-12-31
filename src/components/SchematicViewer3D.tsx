import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ThreeStructureRenderer,
} from '@mattzh72/lodestone';
import { vec3 } from 'gl-matrix';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  AlertTriangle,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Droplets,
  Info,
  Layers,
  List,
  Moon,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import {
  applyDatumStructureFilter,
  buildLodestoneSunlight,
  createDatumFlatMaterials,
  createDatumStructureCache,
  drawDatumFlatStructure,
  loadDatumLodestoneResources,
  pickDatumVoxel,
  type DatumFlatMaterials,
  type DatumStructureCache,
  type DatumStructureHandle,
  type PickedVoxelInfo,
  type ViewerEnvPreset,
} from '../lib/lodestoneViewer';
import { formatNumber } from '../lib/planner';
import {
  auditSchematicVoxels,
  type AuditSeverity,
  type SchematicAuditIssue,
} from '../lib/schematicAudit';
import { buildSamplePreviewVoxels } from '../lib/voxelStore';
import type { SchematicVoxelData } from '../types/datum';
import { CubeIcon } from './CubeIcon';

interface SchematicViewer3DProps {
  projectName: string;
  isLitematic: boolean;
  voxelData: SchematicVoxelData | null;
  loading: boolean;
  onRequestImportFile: () => void;
}

type LayerMode = 'cumulative' | 'single';
type CameraPreset = 'iso' | 'front' | 'top';

const ENV_STORAGE_KEY = 'datum:viewer-env';

function readInitialEnvPreset(): ViewerEnvPreset {
  try {
    const saved = window.localStorage.getItem(ENV_STORAGE_KEY);
    return saved === 'studio' ? 'studio' : 'day';
  } catch {
    return 'day';
  }
}

function detectSoftwareWebGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function toVec3Sunlight(raw: ReturnType<typeof buildLodestoneSunlight>) {
  return {
    ...raw,
    direction: vec3.fromValues(raw.direction[0], raw.direction[1], raw.direction[2]),
  };
}

export function SchematicViewer3D({
  projectName,
  isLitematic,
  voxelData,
  loading,
  onRequestImportFile,
}: SchematicViewer3DProps) {
  const [previewData, setPreviewData] = useState<SchematicVoxelData | null>(null);
  const activeData = voxelData ?? previewData;

  const maxY = activeData ? Math.max(0, activeData.height - 1) : 0;
  const [layerY, setLayerY] = useState<number>(maxY);
  const [layerMode, setLayerMode] = useState<LayerMode>('cumulative');
  const [playing, setPlaying] = useState(false);
  const [highlightItem, setHighlightItem] = useState<string>('__all__');
  const [useRealTextures, setUseRealTextures] = useState(true);
  const [showFluids, setShowFluids] = useState(true);
  const [hasFluids, setHasFluids] = useState(false);
  const [selectedVoxel, setSelectedVoxel] = useState<PickedVoxelInfo | null>(null);
  const [envPreset, setEnvPreset] = useState<ViewerEnvPreset>(() => readInitialEnvPreset());
  const [dockOpen, setDockOpen] = useState(true);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditFilter, setAuditFilter] = useState<'all' | AuditSeverity>('all');
  const [layerListOpen, setLayerListOpen] = useState(false);
  const [layerListScope, setLayerListScope] = useState<'single' | 'cumulative'>('single');
  const [copiedLayer, setCopiedLayer] = useState(false);
  const [buildingScene, setBuildingScene] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // Persist preferred environment mode locally
  useEffect(() => {
    try {
      window.localStorage.setItem(ENV_STORAGE_KEY, envPreset);
    } catch {
      // Ignore storage quota errors
    }
  }, [envPreset]);

  // Reset controls when switching schematics
  useEffect(() => {
    setPlaying(false);
    setHighlightItem('__all__');
    setShowFluids(true);
    setSelectedVoxel(null);
    setAuditOpen(false);
    setAuditFilter('all');
    setLayerListOpen(false);
    setLayerY(activeData ? Math.max(0, activeData.height - 1) : 0);
  }, [activeData]);

  // Auto-play layer stepping (paused automatically when tab is hidden)
  useEffect(() => {
    if (!playing || !activeData) return;
    const interval = window.setInterval(() => {
      if (document.hidden) return;
      setLayerY((prev) => {
        if (prev >= activeData.height - 1) return 0;
        return prev + 1;
      });
    }, 360);
    return () => window.clearInterval(interval);
  }, [playing, activeData]);

  // Keyboard shortcuts: H hides dock, Escape closes inspector, Arrows step layers
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === 'h' || e.key === 'H') {
        setDockOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setSelectedVoxel(null);
      } else if (e.key === 'ArrowUp' && activeData) {
        setLayerY((y) => Math.min(activeData.height - 1, y + 1));
      } else if (e.key === 'ArrowDown' && activeData) {
        setLayerY((y) => Math.max(0, y - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeData]);

  const mountRef = useRef<HTMLDivElement>(null);
  const viewerRefs = useRef<{
    lodestone?: ThreeStructureRenderer;
    camera?: THREE.PerspectiveCamera;
    controls?: OrbitControls;
    cache?: DatumStructureCache;
    handle?: DatumStructureHandle;
    lastFilterKey?: string;
    center?: THREE.Vector3;
    baseRadius?: number;
    maxDim?: number;
    softwareGl?: boolean;
    transitionGoal?: { pos: THREE.Vector3; target: THREE.Vector3 } | null;
    requestRender?: () => void;
    rebuildStructure?: () => void;
    applyEnv?: (preset: ViewerEnvPreset) => void;
    flatMaterials?: DatumFlatMaterials;
  }>({});

  // Compute current layer counts & shulker estimate
  const stats = useMemo(() => {
    if (!activeData) return { visible: 0, layerOnly: 0, shulkers: 0 };
    const safeY = Math.min(Math.max(0, layerY), Math.max(0, activeData.height - 1));
    const layerOnly = activeData.layerCounts[safeY] ?? 0;
    let visible = 0;
    if (layerMode === 'single') {
      visible = layerOnly;
    } else {
      for (let i = 0; i <= safeY; i++) visible += activeData.layerCounts[i] ?? 0;
    }
    const shulkers = visible / (64 * 27);
    return { visible, layerOnly, shulkers };
  }, [activeData, layerY, layerMode]);

  // Deduplicated material dropdown summary
  const sortedPalette = useMemo(() => {
    if (!activeData) return [];
    const merged = new Map<string, { itemId: string; name: string; count: number }>();
    for (const p of activeData.palette) {
      const existing = merged.get(p.itemId);
      if (existing) {
        existing.count += p.count;
      } else {
        merged.set(p.itemId, { itemId: p.itemId, name: p.name, count: p.count });
      }
    }
    return Array.from(merged.values()).sort((a, b) => b.count - a.count).slice(0, 60);
  }, [activeData]);

  // Automatic local redstone & design issue audit
  const auditReport = useMemo(() => auditSchematicVoxels(activeData), [activeData]);
  const visibleAuditIssues = useMemo(() => {
    if (auditFilter === 'all') return auditReport.issues;
    return auditReport.issues.filter((i) => i.severity === auditFilter);
  }, [auditReport.issues, auditFilter]);

  // Coalesce rapid Y-slider drags before recomputing the materials breakdown below, mirroring
  // the same 55ms debounce already used for the 3D structure rebuild. Without this, every tick
  // of the range input re-scans the whole voxel array just to update a side-panel count.
  const [materialsLayerY, setMaterialsLayerY] = useState(layerY);
  useEffect(() => {
    const timer = window.setTimeout(() => setMaterialsLayerY(layerY), 55);
    return () => window.clearTimeout(timer);
  }, [layerY]);

  // Exact material counts for the active Y layer (or cumulative up to Y)
  const layerMaterials = useMemo(() => {
    if (!activeData) return { items: [], total: 0 };
    const safeY = Math.min(Math.max(0, materialsLayerY), Math.max(0, activeData.height - 1));
    const counts = new Map<string, { itemId: string; name: string; count: number }>();
    let total = 0;
    const { ys, paletteIdx, palette, voxelCount } = activeData;
    for (let i = 0; i < voxelCount; i++) {
      const y = ys[i];
      if (layerListScope === 'single' ? y !== safeY : y > safeY) continue;
      const p = palette[paletteIdx[i]];
      if (!p) continue;
      total += 1;
      const prev = counts.get(p.itemId);
      if (prev) prev.count += 1;
      else counts.set(p.itemId, { itemId: p.itemId, name: p.name, count: 1 });
    }
    const items = Array.from(counts.values()).sort((a, b) => b.count - a.count);
    return { items, total };
  }, [activeData, materialsLayerY, layerListScope]);

  const copyLayerMaterials = async () => {
    if (!activeData || layerMaterials.items.length === 0) return;
    const safeY = Math.min(Math.max(0, materialsLayerY), Math.max(0, activeData.height - 1));
    const header =
      layerListScope === 'single'
        ? `# ${projectName} — Capa Y ${safeY + 1}/${activeData.height} (${formatNumber(layerMaterials.total)} bloques)`
        : `# ${projectName} — Capas Y 1 a ${safeY + 1}/${activeData.height} (${formatNumber(layerMaterials.total)} bloques)`;
    const lines = [
      header,
      ...layerMaterials.items.map((it) => `- ${it.name}: ${formatNumber(it.count)}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedLayer(true);
      window.setTimeout(() => setCopiedLayer(false), 1800);
    } catch {
      // Ignore clipboard permission errors silently inside iframe
    }
  };

  // Keep latest reactive state in a ref for the imperative render loop
  const stateRef = useRef({
    layerY,
    layerMode,
    highlightItem,
    useRealTextures,
    showFluids,
    envPreset,
    selectedVoxel,
  });
  useEffect(() => {
    stateRef.current = {
      layerY,
      layerMode,
      highlightItem,
      useRealTextures,
      showFluids,
      envPreset,
      selectedVoxel,
    };
  }, [layerY, layerMode, highlightItem, useRealTextures, showFluids, envPreset, selectedVoxel]);

  // Mount Lodestone ThreeStructureRenderer once per active schematic
  useEffect(() => {
    const container = mountRef.current;
    if (!container || !activeData) return;

    let disposed = false;
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastFrameTime = performance.now();
    let resizeObserver: ResizeObserver | null = null;
    let cleanupEvents: (() => void) | null = null;

    setContextLost(false);
    setLoadError(null);
    setBuildingScene(true);
    setHasFluids(false);

    const softwareGl = detectSoftwareWebGl();
    const width = Math.max(320, container.clientWidth);
    const height = Math.max(360, container.clientHeight);
    const maxDim = Math.max(activeData.width, activeData.height, activeData.depth, 8);
    const center = new THREE.Vector3(
      activeData.width * 0.5,
      activeData.height * 0.42,
      activeData.depth * 0.5
    );
    const baseRadius = Math.max(11, maxDim * 1.38);

    const canvas = document.createElement('canvas');
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';
    container.replaceChildren();
    container.appendChild(canvas);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, Math.max(600, maxDim * 18));
    camera.position.set(
      center.x + baseRadius * 0.68,
      center.y + baseRadius * 0.52,
      center.z + baseRadius * 0.72
    );

    const controls = new OrbitControls(camera, canvas);
    controls.target.copy(center);
    controls.enableDamping = !softwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 2.0;
    controls.maxDistance = Math.max(120, maxDim * 7.5);
    controls.maxPolarAngle = Math.PI * 0.96;
    controls.update();

    const _raycaster = new THREE.Raycaster();
    const _ndc = new THREE.Vector2();
    const _camGoalPos = new THREE.Vector3();

    const onContextLost = (e: Event) => {
      e.preventDefault();
      if (!disposed) setContextLost(true);
    };
    const onContextRestored = () => {
      if (!disposed) {
        setContextLost(false);
        viewerRefs.current.requestRender?.();
      }
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    const scheduleAfterDraw = (gl: WebGLRenderingContext | WebGL2RenderingContext | null, cb: () => void) => {
      if (!gl || !('fenceSync' in gl)) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const gl2 = gl as WebGL2RenderingContext;
      const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl2.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl2.deleteSync(sync);
          return;
        }
        const status = sync && gl2.getSyncParameter(sync, gl2.SYNC_STATUS);
        if (status === gl2.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl2.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    };

    const init = async () => {
      try {
        const pack = await loadDatumLodestoneResources();
        if (disposed) return;

        const st = stateRef.current;
        const safeY = Math.min(Math.max(0, st.layerY), Math.max(0, activeData.height - 1));
        const cache = createDatumStructureCache(activeData, pack.knownBlockIds);
        const initialFilterKey = `${safeY}|${st.layerMode}|${st.showFluids}|${st.highlightItem}`;
        const handle = applyDatumStructureFilter(cache, activeData, {
          layerY: safeY,
          layerMode: st.layerMode,
          showFluids: st.showFluids,
          highlightItem: st.highlightItem,
        });

        setHasFluids(handle.hasFluids);

        const lodestone = new ThreeStructureRenderer(
          canvas,
          handle.provider,
          pack.resources,
          {
            chunkSize: 16,
            antialias: !softwareGl,
            preserveDrawingBuffer: false,
            asyncBuild: true,
            asyncChunkBuildTimeMs: softwareGl ? 8 : 16,
            sunlight: toVec3Sunlight(buildLodestoneSunlight(st.envPreset, maxDim, softwareGl)),
          }
        );

        const flatMaterials: DatumFlatMaterials = createDatumFlatMaterials(
          (lodestone as unknown as { atlasTexture: THREE.Texture }).atlasTexture
        );
        viewerRefs.current.flatMaterials = flatMaterials;

        const glCtx = canvas.getContext('webgl2') || canvas.getContext('webgl');
        const getPixelRatio = () => (softwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
        let lastW = 0;
        let lastH = 0;

        const syncViewport = () => {
          const w = Math.max(320, container.clientWidth);
          const h = Math.max(360, container.clientHeight);
          if (w === lastW && h === lastH) return;
          lastW = w;
          lastH = h;
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          lodestone.setFOV(camera.fov);
          lodestone.setViewport(0, 0, w, h, getPixelRatio());
        };
        syncViewport();

        const drawFrame = () => {
          if (disposed) return;
          const now = performance.now();
          const dt = Math.min(0.08, (now - lastFrameTime) / 1000);
          lastFrameTime = now;

          let needsMore = false;
          const goal = viewerRefs.current.transitionGoal;
          if (goal) {
            const lambda = 9.0;
            camera.position.x = THREE.MathUtils.damp(camera.position.x, goal.pos.x, lambda, dt);
            camera.position.y = THREE.MathUtils.damp(camera.position.y, goal.pos.y, lambda, dt);
            camera.position.z = THREE.MathUtils.damp(camera.position.z, goal.pos.z, lambda, dt);
            controls.target.x = THREE.MathUtils.damp(controls.target.x, goal.target.x, lambda, dt);
            controls.target.y = THREE.MathUtils.damp(controls.target.y, goal.target.y, lambda, dt);
            controls.target.z = THREE.MathUtils.damp(controls.target.z, goal.target.z, lambda, dt);
            _camGoalPos.copy(goal.pos);
            if (
              camera.position.distanceTo(_camGoalPos) < 0.08 &&
              controls.target.distanceTo(goal.target) < 0.08
            ) {
              camera.position.copy(goal.pos);
              controls.target.copy(goal.target);
              viewerRefs.current.transitionGoal = null;
            } else {
              needsMore = true;
            }
          }

          if (controls.update()) {
            needsMore = true;
          }

          lodestone.lookAt(
            [camera.position.x, camera.position.y, camera.position.z],
            [controls.target.x, controls.target.y, controls.target.z],
            [0, 1, 0]
          );

          const cur = stateRef.current;
          if (cur.useRealTextures) {
            lodestone.drawStructure();
          } else {
            drawDatumFlatStructure(lodestone, flatMaterials, cur.envPreset);
          }

          if (cur.envPreset === 'studio') {
            lodestone.drawGrid();
          }

          if (cur.selectedVoxel) {
            lodestone.drawOutline([cur.selectedVoxel.x, cur.selectedVoxel.y, cur.selectedVoxel.z]);
          }

          return needsMore;
        };

        const requestRender = () => {
          if (disposed) return;
          if (renderBusy) {
            renderDirty = true;
            return;
          }
          renderBusy = true;
          frameId = window.requestAnimationFrame(() => {
            renderDirty = false;
            const more = drawFrame();
            const done = () => {
              renderBusy = false;
              if (!disposed && (renderDirty || more)) {
                requestRender();
              }
            };
            if (softwareGl) {
              scheduleAfterDraw(glCtx, done);
            } else {
              done();
            }
          });
        };

        const rebuildStructure = () => {
          if (disposed || !viewerRefs.current.lodestone || !viewerRefs.current.cache) return;
          const cur = stateRef.current;
          const nextSafeY = Math.min(Math.max(0, cur.layerY), Math.max(0, activeData.height - 1));
          const key = `${nextSafeY}|${cur.layerMode}|${cur.showFluids}|${cur.highlightItem}`;
          if (key === viewerRefs.current.lastFilterKey) return;
          viewerRefs.current.lastFilterKey = key;

          const nextHandle = applyDatumStructureFilter(viewerRefs.current.cache, activeData, {
            layerY: nextSafeY,
            layerMode: cur.layerMode,
            showFluids: cur.showFluids,
            highlightItem: cur.highlightItem,
          });
          viewerRefs.current.handle = nextHandle;
          if (
            cur.selectedVoxel &&
            !nextHandle.getPaletteEntryAt(
              cur.selectedVoxel.x,
              cur.selectedVoxel.y,
              cur.selectedVoxel.z
            )
          ) {
            setSelectedVoxel(null);
          }
          lodestone.setStructure(nextHandle.provider);
          requestRender();
          lodestone.whenReady().then(() => {
            if (!disposed) requestRender();
          });
        };

        const applyEnv = (preset: ViewerEnvPreset) => {
          lodestone.setSunlight(toVec3Sunlight(buildLodestoneSunlight(preset, maxDim, softwareGl)));
          requestRender();
        };

        viewerRefs.current = {
          lodestone,
          camera,
          controls,
          cache,
          handle,
          lastFilterKey: initialFilterKey,
          center,
          baseRadius,
          maxDim,
          softwareGl,
          transitionGoal: null,
          requestRender,
          rebuildStructure,
          applyEnv,
        };

        // Cancel scripted camera transition immediately when user grabs the scene
        const onControlStart = () => {
          viewerRefs.current.transitionGoal = null;
          canvas.style.cursor = 'grabbing';
        };
        const onControlChange = () => {
          requestRender();
        };
        const onControlEnd = () => {
          canvas.style.cursor = 'grab';
        };
        controls.addEventListener('start', onControlStart);
        controls.addEventListener('change', onControlChange);
        controls.addEventListener('end', onControlEnd);

        // Fast click-to-inspect voxel picking via 3D DDA
        let downX = 0;
        let downY = 0;
        const onPointerDown = (e: PointerEvent) => {
          downX = e.clientX;
          downY = e.clientY;
        };
        const onPointerUp = (e: PointerEvent) => {
          if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
          const curHandle = viewerRefs.current.handle;
          if (!curHandle) return;
          const rect = canvas.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return;
          _ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          _ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          _raycaster.setFromCamera(_ndc, camera);
          const hit = pickDatumVoxel(_raycaster.ray.origin, _raycaster.ray.direction, activeData, curHandle);
          setSelectedVoxel(hit);
          requestRender();
        };
        canvas.addEventListener('pointerdown', onPointerDown);
        canvas.addEventListener('pointerup', onPointerUp);

        let resizeRafId = 0;
        resizeObserver = new ResizeObserver(() => {
          if (disposed || resizeRafId) return;
          resizeRafId = window.requestAnimationFrame(() => {
            resizeRafId = 0;
            if (disposed) return;
            syncViewport();
            requestRender();
          });
        });
        resizeObserver.observe(container);

        cleanupEvents = () => {
          if (resizeRafId) {
            window.cancelAnimationFrame(resizeRafId);
            resizeRafId = 0;
          }
          controls.removeEventListener('start', onControlStart);
          controls.removeEventListener('change', onControlChange);
          controls.removeEventListener('end', onControlEnd);
          canvas.removeEventListener('pointerdown', onPointerDown);
          canvas.removeEventListener('pointerup', onPointerUp);
        };

        // Initial progressive chunk mesh build
        requestRender();
        await lodestone.whenReady();
        if (!disposed) {
          setBuildingScene(false);
          requestRender();
        }
      } catch (err) {
        if (!disposed) {
          console.error('[Datum Lodestone]', err);
          setLoadError(
            err instanceof Error
              ? err.message
              : 'No se pudo inicializar el visor 3D con Lodestone.'
          );
          setBuildingScene(false);
        }
      }
    };

    void init();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver?.disconnect();
      cleanupEvents?.();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      viewerRefs.current.flatMaterials?.dispose();
      viewerRefs.current.lodestone?.dispose();
      viewerRefs.current = {};
    };
  }, [activeData]);

  // Rebuild Lodestone chunk buffers whenever slice / highlight / fluid visibility changes
  // Coalesce rapid Y-slider drags (55ms) so Lodestone doesn't thrash intermediate chunk meshes
  const lastDiscreteRef = useRef({ layerMode, highlightItem, showFluids });
  useEffect(() => {
    const prev = lastDiscreteRef.current;
    const discreteChanged =
      prev.layerMode !== layerMode ||
      prev.highlightItem !== highlightItem ||
      prev.showFluids !== showFluids;
    lastDiscreteRef.current = { layerMode, highlightItem, showFluids };

    if (discreteChanged) {
      viewerRefs.current.rebuildStructure?.();
      return;
    }
    const timer = window.setTimeout(() => {
      viewerRefs.current.rebuildStructure?.();
    }, 55);
    return () => window.clearTimeout(timer);
  }, [layerY, layerMode, highlightItem, showFluids]);

  // Switch Día Minecraft / Estudio oscuro lighting live
  useEffect(() => {
    viewerRefs.current.applyEnv?.(envPreset);
  }, [envPreset]);

  // Redraw immediately when toggling Texturas / Planos or selection outline
  useEffect(() => {
    viewerRefs.current.requestRender?.();
  }, [useRealTextures, selectedVoxel]);

  const applyCameraPreset = (preset: CameraPreset) => {
    const { baseRadius, center, controls, requestRender } = viewerRefs.current;
    if (!controls || !center || !baseRadius) return;
    let pos: THREE.Vector3;
    if (preset === 'front') {
      pos = new THREE.Vector3(center.x, center.y + baseRadius * 0.16, center.z + baseRadius * 1.05);
    } else if (preset === 'top') {
      pos = new THREE.Vector3(center.x + 0.01, center.y + baseRadius * 1.18, center.z + 0.01);
    } else {
      pos = new THREE.Vector3(
        center.x + baseRadius * 0.68,
        center.y + baseRadius * 0.52,
        center.z + baseRadius * 0.72
      );
    }
    viewerRefs.current.transitionGoal = { pos, target: center.clone() };
    requestRender?.();
  };

  const focusAuditIssue = (issue: SchematicAuditIssue) => {
    if (issue.x === undefined || issue.y === undefined || issue.z === undefined || !activeData) return;
    const { controls, requestRender, handle } = viewerRefs.current;
    // Reveal the target block if clipped by the current Y slice
    setPlaying(false);
    if (issue.y > layerY) setLayerY(issue.y);
    if (layerMode === 'single' && issue.y !== layerY) setLayerMode('cumulative');
    if (highlightItem !== '__all__') setHighlightItem('__all__');
    if (handle) {
      const entry = handle.getPaletteEntryAt(issue.x, issue.y, issue.z);
      if (entry) {
        setSelectedVoxel({
          x: issue.x,
          y: issue.y,
          z: issue.z,
          itemId: entry.itemId,
          rawBlockId: entry.rawBlockId ?? entry.itemId,
          name: entry.name,
          colorHex: entry.colorHex,
          props: entry.props,
        });
      }
    }
    if (controls) {
      const target = new THREE.Vector3(issue.x + 0.5, issue.y + 0.5, issue.z + 0.5);
      const pos = new THREE.Vector3(issue.x + 5.5, issue.y + 4.2, issue.z + 5.8);
      viewerRefs.current.transitionGoal = { pos, target };
      requestRender?.();
    }
  };

  if (loading) {
    return (
      <div className="grid place-items-center rounded-[16px] border border-white/[0.08] bg-[#0b0b0f] py-28 text-center">
        <span className="h-7 w-7 rounded-full border-2 border-white/15 border-t-[#f2f2f0] animate-spin" />
        <p className="mt-3 text-[13.5px] text-[#b2b2b8]">Cargando geometría 3D desde la caché local…</p>
      </div>
    );
  }

  if (!activeData) {
    return (
      <div className="grid place-items-center rounded-[16px] border border-dashed border-white/15 bg-[#0b0b0f] px-6 py-20 text-center">
        <div className="grid h-12 w-12 place-items-center rounded-[14px] border border-white/10 bg-[#111114]">
          <Box className="h-6 w-6 text-[#f2f2f0]" />
        </div>
        <h3 className="mt-4 text-[18px] font-semibold text-[#f2f2f0]">
          {isLitematic
            ? 'Este proyecto no tiene geometría 3D guardada aún'
            : 'El visor 3D necesita un schematic (.litematic / .schem / .schematic)'}
        </h3>
        <p className="mt-1.5 max-w-[54ch] text-[13.5px] leading-[1.6] text-[#85858e]">
          {isLitematic
            ? 'Vuelve a importar tu archivo original para generar el modelo 3D con texturas reales, formas y orientaciones exactas en IndexedDB.'
            : `«${projectName}» proviene de una lista de texto o proyecto de ejemplo. Sube un .litematic, .schem o .schematic para verlo capa por capa con bloques originales, o prueba el módulo técnico de muestra.`}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={onRequestImportFile}
            className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#f2f2f0] px-4 py-2 text-[13px] font-semibold text-[#09090b] hover:bg-[#ffffff]"
          >
            <Upload className="h-3.5 w-3.5" />
            Cargar schematic
          </button>
          <button
            type="button"
            onClick={() => setPreviewData(buildSamplePreviewVoxels())}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/15 bg-white/[0.04] px-4 py-2 text-[13px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08]"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#f2f2f0]" />
            Probar módulo de ejemplo
          </button>
        </div>
      </div>
    );
  }

  const safeLayerY = Math.min(Math.max(0, layerY), Math.max(0, activeData.height - 1));
  const isLegacyV1 = activeData.formatVersion !== 2;

  return (
    <div className="space-y-3">
      {/* Subtle 1-line notice only for pre-upgrade cached schematics */}
      {isLegacyV1 && voxelData && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#f5b84a]/30 bg-[#1c160b] px-3 py-2 text-[12px] text-[#f4d9a4]">
          <span className="inline-flex items-center gap-1.5">
            <Info className="h-3.5 w-3.5 shrink-0 text-[#f5b84a]" />
            Este modelo fue guardado con la versión anterior. Vuelve a importar el archivo para ver orientaciones exactas, camas, puertas, losas, escaleras y agua/lava.
          </span>
          <button
            type="button"
            onClick={onRequestImportFile}
            className="shrink-0 font-semibold text-[#e5a93c] hover:underline"
          >
            Re-importar archivo
          </button>
        </div>
      )}

      {/* Main unobstructed 3D viewport powered by Lodestone */}
      <div className="relative h-[520px] sm:h-[580px] w-full overflow-hidden rounded-[16px] border border-white/[0.08] bg-[#09090b]">
        <div ref={mountRef} className="h-full w-full" />

        {/* Subtle corner label + Diagnóstico toggle (no backdrop-blur over WebGL) */}
        <div className="absolute left-3.5 top-3.5 z-10 flex flex-col items-start gap-2">
          <div className="pointer-events-none flex flex-wrap items-center gap-2">
            <span className="rounded-[8px] border border-white/10 bg-[#111114]/90 px-2.5 py-1 font-mono text-[11px] text-[#f2f2f0] tabular-nums">
              {previewData && !voxelData ? 'Módulo de ejemplo' : projectName} · {activeData.width}×{activeData.height}×{activeData.depth}
            </span>
            {activeData.sampled && (
              <span className="rounded-[8px] border border-[#f5b84a]/35 bg-[#20190c]/90 px-2 py-1 font-mono text-[10.5px] text-[#f4d9a4]">
                Muestreado ({formatNumber(activeData.voxelCount)} bloques visibles)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setAuditOpen((v) => {
                  const next = !v;
                  if (next) setLayerListOpen(false);
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors tabular-nums ${
                auditReport.counts.error > 0
                  ? 'border-[#ff6b6b]/45 bg-[#231012]/95 text-[#ffb3ad] hover:bg-[#2c1417]'
                  : auditReport.counts.warning > 0
                    ? 'border-[#f5b84a]/40 bg-[#21190c]/95 text-[#f4d9a4] hover:bg-[#2b2010]'
                    : 'border-[#52d19a]/35 bg-[#0e1b16]/95 text-[#8be6be] hover:bg-[#13241d]'
              }`}
            >
              {auditReport.counts.error > 0 ? (
                <ShieldAlert className="h-3.5 w-3.5 text-[#ff6b6b]" />
              ) : auditReport.counts.warning > 0 ? (
                <AlertTriangle className="h-3.5 w-3.5 text-[#f5b84a]" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-[#52d19a]" />
              )}
              <span>
                Diagnóstico · {auditReport.counts.total}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setLayerListOpen((v) => {
                  const next = !v;
                  if (next) setAuditOpen(false);
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors tabular-nums ${
                layerListOpen
                  ? 'border-[#f2f2f0]/50 bg-[#24130c]/95 text-[#e5a93c]'
                  : 'border-white/12 bg-[#111114]/95 text-[#f2f2f0] hover:bg-[#1b1b24]'
              }`}
            >
              <List className="h-3.5 w-3.5 text-[#f2f2f0]" />
              <span>
                Capa Y{safeLayerY + 1} · {layerMaterials.items.length}{' '}
                {layerMaterials.items.length === 1 ? 'ítem' : 'ítems'}
              </span>
            </button>
          </div>

          {layerListOpen && (
            <div className="w-[290px] sm:w-[320px] max-h-[340px] flex flex-col rounded-[12px] border border-white/15 bg-[#111114]/95 shadow-[0_14px_30px_rgba(0,0,0,0.58)] overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-3 py-2">
                <div className="min-w-0">
                  <p className="text-[12.5px] font-semibold text-[#f2f2f0]">
                    Materiales · Y {safeLayerY + 1}/{activeData.height}
                  </p>
                  <p className="font-mono text-[10px] text-[#85858e] tabular-nums">
                    {formatNumber(layerMaterials.total)} bloques · {layerMaterials.items.length} tipos
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Cerrar materiales de capa"
                  onClick={() => setLayerListOpen(false)}
                  className="rounded-[6px] p-1 text-[#85858e] hover:bg-white/[0.06] hover:text-[#f2f2f0]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-2.5 py-2">
                <div className="inline-flex rounded-[7px] border border-white/10 bg-[#0b0b0f] p-0.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setLayerListScope('single')}
                    className={`rounded-[5px] px-2 py-0.5 font-medium transition-colors ${
                      layerListScope === 'single'
                        ? 'bg-[#f2f2f0] text-[#0b0b0d]'
                        : 'text-[#85858e] hover:text-[#f2f2f0]'
                    }`}
                  >
                    Solo capa Y
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayerListScope('cumulative')}
                    className={`rounded-[5px] px-2 py-0.5 font-medium transition-colors ${
                      layerListScope === 'cumulative'
                        ? 'bg-[#f2f2f0] text-[#0b0b0d]'
                        : 'text-[#85858e] hover:text-[#f2f2f0]'
                    }`}
                  >
                    Hasta Y{safeLayerY + 1}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void copyLayerMaterials()}
                  disabled={layerMaterials.items.length === 0}
                  className="inline-flex items-center gap-1 rounded-[7px] border border-white/10 bg-[#0b0b0f] px-2 py-1 font-mono text-[10px] text-[#b2b2b8] hover:text-[#f2f2f0] disabled:opacity-40"
                >
                  {copiedLayer ? (
                    <>
                      <Check className="h-3 w-3 text-[#52d19a]" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copiar
                    </>
                  )}
                </button>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
                {layerMaterials.items.length === 0 ? (
                  <p className="px-3.5 py-6 text-center text-[12px] text-[#85858e]">
                    No hay bloques en esta capa Y.
                  </p>
                ) : (
                  layerMaterials.items.map((item) => {
                    const active = highlightItem === item.itemId;
                    const stacks = Math.floor(item.count / 64);
                    const rem = item.count % 64;
                    const stackText =
                      stacks > 0
                        ? rem > 0
                          ? `${stacks} st + ${rem}`
                          : `${stacks} st`
                        : `${item.count}`;
                    return (
                      <button
                        key={item.itemId}
                        type="button"
                        onClick={() =>
                          setHighlightItem((cur) => (cur === item.itemId ? '__all__' : item.itemId))
                        }
                        className={`flex w-full items-center justify-between gap-2.5 px-3 py-2 text-left transition-colors ${
                          active ? 'bg-[#f2f2f0]/[0.14]' : 'hover:bg-white/[0.05]'
                        }`}
                        title="Clic para resaltar este material en el modelo 3D"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <CubeIcon itemId={item.itemId} className="w-5 h-5 shrink-0" />
                          <span className="truncate text-[12px] font-medium text-[#f2f2f0]">
                            {item.name}
                          </span>
                        </div>
                        <div className="shrink-0 text-right font-mono tabular-nums">
                          <span className={`block text-[11.5px] font-semibold ${active ? 'text-[#e5a93c]' : 'text-[#f2f2f0]'}`}>
                            {formatNumber(item.count)}
                          </span>
                          {stacks > 0 && (
                            <span className="block text-[9.5px] text-[#85858e]">
                              {stackText}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {auditOpen && (
            <div className="w-[290px] sm:w-[320px] max-h-[340px] flex flex-col rounded-[12px] border border-white/15 bg-[#111114]/95 shadow-[0_14px_30px_rgba(0,0,0,0.58)] overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-3 py-2">
                <div className="min-w-0">
                  <p className="text-[12.5px] font-semibold text-[#f2f2f0]">
                    Auditoría de diseño y redstone
                  </p>
                  <p className="font-mono text-[10px] text-[#85858e] tabular-nums">
                    {auditReport.elapsedMs} ms · {auditReport.counts.error} crít. · {auditReport.counts.warning} avisos · {auditReport.counts.info} notas
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Cerrar diagnóstico"
                  onClick={() => setAuditOpen(false)}
                  className="rounded-[6px] p-1 text-[#85858e] hover:bg-white/[0.06] hover:text-[#f2f2f0]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {auditReport.counts.total > 0 && (
                <div className="flex flex-wrap gap-1 border-b border-white/[0.07] px-2.5 py-2">
                  {(
                    [
                      { id: 'all', label: `Todos (${auditReport.issues.length})` },
                      ...(auditReport.counts.error > 0
                        ? [{ id: 'error' as const, label: `Crít. (${auditReport.counts.error})` }]
                        : []),
                      ...(auditReport.counts.warning > 0
                        ? [{ id: 'warning' as const, label: `Avisos (${auditReport.counts.warning})` }]
                        : []),
                      ...(auditReport.counts.info > 0
                        ? [{ id: 'info' as const, label: `Info (${auditReport.counts.info})` }]
                        : []),
                    ] as const
                  ).map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setAuditFilter(chip.id)}
                      className={`rounded-[6px] border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                        auditFilter === chip.id
                          ? 'border-[#f2f2f0]/45 bg-[#f2f2f0]/[0.14] text-[#e5a93c]'
                          : 'border-white/10 bg-[#0b0b0f] text-[#85858e] hover:text-[#f2f2f0]'
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
                {visibleAuditIssues.length === 0 ? (
                  <div className="px-3.5 py-6 text-center">
                    <CheckCircle2 className="mx-auto h-6 w-6 text-[#52d19a]" />
                    <p className="mt-2 text-[12.5px] font-medium text-[#f2f2f0]">
                      Sin problemas detectados
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-[#85858e]">
                      No hay inflamables junto a lava, agua sobre redstone ni tolvas sueltas.
                    </p>
                  </div>
                ) : (
                  visibleAuditIssues.map((issue) => {
                    const clickable = issue.x !== undefined && issue.y !== undefined && issue.z !== undefined;
                    return (
                      <button
                        key={issue.id}
                        type="button"
                        disabled={!clickable}
                        onClick={() => focusAuditIssue(issue)}
                        className={`w-full px-3 py-2.5 text-left transition-colors ${
                          clickable ? 'hover:bg-white/[0.05] cursor-pointer' : 'cursor-default'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          {issue.severity === 'error' ? (
                            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#ff6b6b]" />
                          ) : issue.severity === 'warning' ? (
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#f5b84a]" />
                          ) : (
                            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8bb8ff]" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[12px] font-semibold text-[#f2f2f0]">
                              {issue.title}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-[1.35] text-[#b2b2b8]">
                              {issue.detail}
                            </p>
                            {clickable && (
                              <p className="mt-1 font-mono text-[10px] text-[#f2f2f0] tabular-nums">
                                Ir a X{issue.x} Y{issue.y} Z{issue.z} →
                              </p>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Interactive Block Inspector card */}
        {selectedVoxel && (
          <div className="absolute right-3.5 top-3.5 z-10 w-[250px] rounded-[12px] border border-white/15 bg-[#111114]/95 p-3 shadow-[0_14px_30px_rgba(0,0,0,0.55)]">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border border-white/10 bg-[#0b0b0f]">
                  <CubeIcon itemId={selectedVoxel.itemId} className="h-7 w-7" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-[#f2f2f0]">
                    {selectedVoxel.name}
                  </p>
                  <p className="truncate font-mono text-[10.5px] text-[#85858e]">
                    {selectedVoxel.rawBlockId}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Cerrar inspector"
                onClick={() => setSelectedVoxel(null)}
                className="rounded-[6px] p-1 text-[#85858e] hover:bg-white/[0.06] hover:text-[#f2f2f0]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-2.5 flex items-center justify-between border-t border-white/[0.07] pt-2 font-mono text-[11px] text-[#b2b2b8] tabular-nums">
              <span>X {selectedVoxel.x}</span>
              <span>Y {selectedVoxel.y}</span>
              <span>Z {selectedVoxel.z}</span>
            </div>

            {selectedVoxel.props && Object.keys(selectedVoxel.props).length > 0 && (
              <div className="mt-2 grid max-h-[120px] grid-cols-1 gap-1 overflow-y-auto border-t border-white/[0.07] pt-2 font-mono text-[10.5px]">
                {Object.entries(selectedVoxel.props)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between gap-2">
                      <span className="text-[#85858e]">{k}</span>
                      <span className="truncate text-[#f2f2f0]">{v}</span>
                    </div>
                  ))}
              </div>
            )}

            <button
              type="button"
              onClick={() =>
                setHighlightItem((cur) =>
                  cur === selectedVoxel.itemId ? '__all__' : selectedVoxel.itemId
                )
              }
              className={`mt-2.5 w-full rounded-[7px] px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors ${
                highlightItem === selectedVoxel.itemId
                  ? 'border border-white/15 bg-white/[0.06] text-[#f2f2f0] hover:bg-white/[0.1]'
                  : 'bg-[#f2f2f0] text-[#09090b] hover:bg-[#ffffff]'
              }`}
            >
              {highlightItem === selectedVoxel.itemId
                ? 'Mostrar todos los bloques'
                : 'Resaltar este material'}
            </button>
          </div>
        )}

        {/* Loading overlay */}
        {buildingScene && !loadError && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center bg-[#09090b]/75">
            <div className="flex flex-col items-center rounded-[14px] border border-white/10 bg-[#111114] px-5 py-4">
              <span className="h-6 w-6 rounded-full border-2 border-white/15 border-t-[#f2f2f0] animate-spin" />
              <p className="mt-2.5 text-[12.5px] text-[#b2b2b8]">
                Cargando modelos oficiales con Lodestone…
              </p>
            </div>
          </div>
        )}

        {/* Error fallback */}
        {loadError && (
          <div className="absolute inset-0 grid place-items-center bg-[#09090b]/95 p-6 text-center">
            <div className="max-w-md">
              <p className="text-[15px] font-semibold text-[#f2f2f0]">
                No se pudo cargar el visor 3D
              </p>
              <p className="mt-1 text-[13px] text-[#85858e]">{loadError}</p>
            </div>
          </div>
        )}

        {/* Context lost fallback */}
        {contextLost && (
          <div className="absolute inset-0 grid place-items-center bg-[#09090b]/95 p-6 text-center">
            <div>
              <p className="text-[15px] font-semibold text-[#f2f2f0]">
                Se perdió el contexto WebGL temporalmente
              </p>
              <p className="mt-1 text-[13px] text-[#85858e]">
                El navegador liberó la GPU. Recarga la pestaña si no vuelve automáticamente.
              </p>
            </div>
          </div>
        )}

        {/* Collapsible bottom dock (solid opaque rgba surface, zero backdrop-filter) */}
        <div className="absolute bottom-3 left-3 right-3 z-10 flex flex-col items-center">
          {!dockOpen ? (
            <button
              type="button"
              onClick={() => setDockOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/15 bg-[#111114]/95 px-3.5 py-1.5 text-[12px] font-semibold text-[#f2f2f0] hover:bg-[#191922]"
            >
              <ChevronUp className="h-3.5 w-3.5 text-[#f2f2f0]" />
              Controles · Capa Y {safeLayerY + 1}/{activeData.height}
            </button>
          ) : (
            <div className="w-full max-w-[940px] rounded-[14px] border border-white/12 bg-[#111114]/95 px-3.5 py-3 shadow-[0_14px_34px_rgba(0,0,0,0.55)]">
              {/* Row 1: Layer slider + play + mode + hide */}
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex items-center gap-1.5 font-mono text-[11.5px] font-semibold text-[#f2f2f0] tabular-nums shrink-0">
                  <Layers className="h-3.5 w-3.5 text-[#f2f2f0]" />
                  <span>
                    Y {safeLayerY + 1}/{activeData.height}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label="Capa anterior"
                    onClick={() => {
                      setPlaying(false);
                      setLayerY((y) => Math.max(0, y - 1));
                    }}
                    className="rounded-[7px] border border-white/10 bg-[#0b0b0f] p-1 text-[#b2b2b8] hover:text-[#f2f2f0]"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={playing ? 'Pausar recorrido de capas' : 'Reproducir por capas'}
                    onClick={() => setPlaying((p) => !p)}
                    className="rounded-[7px] border border-[#f2f2f0]/40 bg-[#f2f2f0]/15 p-1 text-[#e5a93c] hover:bg-[#f2f2f0]/25"
                  >
                    {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    aria-label="Capa siguiente"
                    onClick={() => {
                      setPlaying(false);
                      setLayerY((y) => Math.min(activeData.height - 1, y + 1));
                    }}
                    className="rounded-[7px] border border-white/10 bg-[#0b0b0f] p-1 text-[#b2b2b8] hover:text-[#f2f2f0]"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <input
                  type="range"
                  min={0}
                  max={Math.max(0, activeData.height - 1)}
                  value={safeLayerY}
                  onChange={(e) => {
                    setPlaying(false);
                    setLayerY(Number(e.target.value));
                  }}
                  aria-label="Selector de capa vertical Y"
                  className="flex-1 min-w-[140px] accent-[#f2f2f0]"
                />

                <div className="inline-flex rounded-[8px] border border-white/10 bg-[#0b0b0f] p-0.5 text-[11px] shrink-0">
                  <button
                    type="button"
                    onClick={() => setLayerMode('cumulative')}
                    className={`rounded-[6px] px-2 py-1 font-medium transition-colors ${
                      layerMode === 'cumulative'
                        ? 'bg-[#f2f2f0] text-[#0b0b0d]'
                        : 'text-[#85858e] hover:text-[#f2f2f0]'
                    }`}
                  >
                    Acumulado
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayerMode('single')}
                    className={`rounded-[6px] px-2 py-1 font-medium transition-colors ${
                      layerMode === 'single'
                        ? 'bg-[#f2f2f0] text-[#0b0b0d]'
                        : 'text-[#85858e] hover:text-[#f2f2f0]'
                    }`}
                  >
                    Solo capa
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setDockOpen(false)}
                  aria-label="Ocultar controles"
                  className="inline-flex items-center gap-1 rounded-[7px] border border-white/10 bg-[#0b0b0f] px-2 py-1 text-[11px] text-[#b2b2b8] hover:text-[#f2f2f0]"
                >
                  <ChevronDown className="h-3 w-3" />
                  <span className="hidden sm:inline">Ocultar</span>
                </button>
              </div>

              {/* Row 2: Camera presets + env + render mode + fluid toggle + material filter + live stats */}
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-2 text-[11.5px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyCameraPreset('iso')}
                    className="rounded-[7px] border border-white/10 bg-[#0b0b0f] px-2.5 py-1 text-[#b2b2b8] hover:text-[#f2f2f0]"
                  >
                    Iso
                  </button>
                  <button
                    type="button"
                    onClick={() => applyCameraPreset('front')}
                    className="rounded-[7px] border border-white/10 bg-[#0b0b0f] px-2.5 py-1 text-[#b2b2b8] hover:text-[#f2f2f0]"
                  >
                    Frente
                  </button>
                  <button
                    type="button"
                    onClick={() => applyCameraPreset('top')}
                    className="rounded-[7px] border border-white/10 bg-[#0b0b0f] px-2.5 py-1 text-[#b2b2b8] hover:text-[#f2f2f0]"
                  >
                    Superior
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLayerY(activeData.height - 1);
                      setLayerMode('cumulative');
                      setHighlightItem('__all__');
                      applyCameraPreset('iso');
                    }}
                    className="inline-flex items-center gap-1 rounded-[7px] border border-white/10 bg-[#0b0b0f] px-2 py-1 text-[#b2b2b8] hover:text-[#f2f2f0]"
                    title="Centrar vista"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Centrar
                  </button>

                  <div className="ml-0.5 inline-flex rounded-[7px] border border-white/10 bg-[#0b0b0f] p-0.5 text-[10.5px]">
                    <button
                      type="button"
                      onClick={() => setEnvPreset('day')}
                      aria-label="Ambiente Día Minecraft"
                      className={`inline-flex items-center gap-1 rounded-[5px] px-2 py-0.5 font-medium transition-colors ${
                        envPreset === 'day'
                          ? 'bg-[#f2f2f0] text-[#0b0b0d]'
                          : 'text-[#85858e] hover:text-[#f2f2f0]'
                      }`}
                    >
                      <Sun className="h-3 w-3" />
                      Día
                    </button>
                    <button
                      type="button"
                      onClick={() => setEnvPreset('studio')}
                      aria-label="Ambiente Estudio oscuro"
                      className={`inline-flex items-center gap-1 rounded-[5px] px-2 py-0.5 font-medium transition-colors ${
                        envPreset === 'studio'
                          ? 'bg-[#f2f2f0] text-[#0b0b0d]'
                          : 'text-[#85858e] hover:text-[#f2f2f0]'
                      }`}
                    >
                      <Moon className="h-3 w-3" />
                      Estudio
                    </button>
                  </div>

                  <div className="inline-flex rounded-[7px] border border-white/10 bg-[#0b0b0f] p-0.5 text-[10.5px]">
                    <button
                      type="button"
                      onClick={() => setUseRealTextures(true)}
                      className={`rounded-[5px] px-2 py-0.5 font-medium transition-colors ${
                        useRealTextures
                          ? 'bg-[#f2f2f0] text-[#09090b]'
                          : 'text-[#85858e] hover:text-[#f2f2f0]'
                      }`}
                    >
                      Texturas
                    </button>
                    <button
                      type="button"
                      onClick={() => setUseRealTextures(false)}
                      className={`rounded-[5px] px-2 py-0.5 font-medium transition-colors ${
                        !useRealTextures
                          ? 'bg-[#f2f2f0] text-[#09090b]'
                          : 'text-[#85858e] hover:text-[#f2f2f0]'
                      }`}
                    >
                      Planos
                    </button>
                  </div>

                  {hasFluids && (
                    <button
                      type="button"
                      onClick={() => setShowFluids((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-[7px] border px-2 py-1 text-[11px] transition-colors ${
                        showFluids
                          ? 'border-[#3f76e4]/45 bg-[#12203a] text-[#a7c4ff]'
                          : 'border-white/10 bg-[#0b0b0f] text-[#85858e] hover:text-[#f2f2f0]'
                      }`}
                      title="Mostrar u ocultar agua y lava"
                    >
                      <Droplets className="h-3 w-3" />
                      Agua/Lava
                    </button>
                  )}

                  <select
                    value={highlightItem}
                    onChange={(e) => setHighlightItem(e.target.value)}
                    aria-label="Resaltar material en el modelo 3D"
                    className="max-w-[190px] rounded-[7px] border border-white/12 bg-[#0b0b0f] px-2 py-1 text-[11.5px] text-[#f2f2f0] focus:border-[#f2f2f0]/50 focus:outline-none"
                  >
                    <option value="__all__">Todos los bloques</option>
                    {sortedPalette.map((p) => (
                      <option key={p.itemId} value={p.itemId}>
                        {p.name} ({formatNumber(p.count)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="font-mono text-[11px] text-[#b2b2b8] tabular-nums">
                  <strong className="text-[#f2f2f0]">{formatNumber(stats.visible)}</strong> bloques visibles ·{' '}
                  {stats.shulkers >= 0.05 ? `${stats.shulkers.toFixed(1)} shulkers` : '< 0.1 shulker'}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Footer note */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#85858e]">
        <span>
          Clic en un bloque para inspeccionar · Arrastra para rotar · Rueda para zoom · Tecla{' '}
          <kbd className="rounded border border-white/15 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10.5px] text-[#b2b2b8]">
            H
          </kbd>{' '}
          oculta controles.
        </span>
        {previewData && !voxelData && (
          <button
            type="button"
            onClick={onRequestImportFile}
            className="text-[12px] font-semibold text-[#f2f2f0] hover:underline"
          >
            Importar tu propio schematic
          </button>
        )}
      </div>
    </div>
  );
}
