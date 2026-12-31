export type StackSize = 1 | 16 | 64;

export type MaterialViewMode = 'blocks' | 'raw';

export type ExecutionMode = 'parallel' | 'sequential';

export type CoverageStatus = 'complete' | 'covered' | 'manual' | 'gap';

export type PlanTab = 'materials' | 'gaps' | 'roi' | 'forecast';

export type AppSection = 'plan' | 'farmcards' | 'transfer';

export interface MaterialEntry {
  itemId: string; // e.g., "minecraft:iron_ingot" normalized to "iron_ingot"
  name: string;
  count: number;
  stackSize: StackSize;
}

export interface RecipeInput {
  itemId: string;
  count: number;
}

export interface RecipeDefinition {
  outputId: string;
  outputCount: number;
  inputs: RecipeInput[];
  station?: 'mesa_crafteo' | 'horno' | 'alto_horno' | 'cortapiedras';
  isCustom?: boolean;
}

export interface FarmCardMeasurement {
  duracion_horas: number;
  tps: number;
  mspt_promedio: number;
  distancia_afk: number;
  chunk_loading: string;
  semilla: string;
}

export interface FarmCardOutput {
  item: string; // itemId without minecraft: prefix
  por_hora: {
    promedio: number;
    minimo: number;
    maximo: number;
  };
}

export interface FarmCard {
  id: string;
  maquina: string;
  version_minecraft: string;
  medicion: FarmCardMeasurement;
  resultados: FarmCardOutput[];
  notas?: string;
  isSample?: boolean;
  updatedAt: string;
}

export interface ManualOverride {
  mode: 'manual';
  ratePerHour: number; // 0 means manual gathering without rate estimate
  note?: string;
}

export interface RoiConfig {
  enabled: boolean;
  outputItemId: string;
  outputPerHour: number;
  referenceCostUnit: 'same_item' | 'hours_equiv';
  /** If output item isn't in build cost, user can specify equivalent iron/h value or direct build hours override */
  valueWeightVsAverageFarm: number;
}

export interface ForecastConfig {
  startDate: string; // YYYY-MM-DD
  hoursPerDay: number;
  executionMode: ExecutionMode;
}

export interface SchematicMeta {
  fileName: string;
  format: 'litematic' | 'schem' | 'schematic' | 'txt' | 'csv' | 'manual' | 'sample';
  mcVersion?: string;
  dimensions?: { x: number; y: number; z: number };
  regionCount?: number;
  totalBlocks?: number;
  uniqueBlocks?: number;
  author?: string;
  importedAt: string;
}

export interface ProjectPlan {
  id: string;
  name: string;
  description: string;
  serverName: string;
  materials: MaterialEntry[];
  /** Keyed by normalized itemId */
  stock: Record<string, number>;
  /** Assigned FarmCard id per itemId */
  assignedFarmCards: Record<string, string>;
  /** Manual gathering overrides per itemId */
  manualOverrides: Record<string, ManualOverride>;
  viewMode: MaterialViewMode;
  forecast: ForecastConfig;
  roi: RoiConfig;
  afk?: AfkPlanConfig;
  meta: SchematicMeta;
  isSample?: boolean;
  updatedAt: string;
}

export interface AfkParticipant {
  id: string;
  name: string;
  hoursPerDay: number;
  role?: string;
}

export interface AfkPlanConfig {
  players: AfkParticipant[];
  webhookUrl?: string;
  respectAtlasWarnings?: boolean;
}

export interface AfkTaskAssignment {
  itemId: string;
  itemName: string;
  farmName: string;
  farmCardId?: string;
  missingCount: number;
  hoursRequired: number;
  playerId: string;
  playerName: string;
  startHour: number;
  endHour: number;
  atlasMachineId?: string;
  atlasMachineName?: string;
  atlasDimension?: 'Overworld' | 'Nether' | 'End';
  atlasCoords?: { x: number; y: number; z: number };
  atlasStatus?: 'operativa' | 'mantenimiento' | 'apagada' | 'fallos';
  hasKillSwitch?: boolean;
}

export interface AfkAtlasWarning {
  id: string;
  severity: 'warn' | 'critical';
  title: string;
  detail: string;
  machineIds: string[];
}

export interface AfkScheduleResult {
  assignments: AfkTaskAssignment[];
  playerLoads: Array<{
    playerId: string;
    playerName: string;
    hoursPerDay: number;
    totalHours: number;
    daysNeeded: number;
    tasksCount: number;
  }>;
  totalSequentialHours: number;
  optimizedWallDays: number;
  singlePlayerDays: number;
  savedDays: number;
  warnings: AfkAtlasWarning[];
  unassignedRowsCount: number;
}

export interface SchematicVoxelPaletteItem {
  itemId: string;
  /** Original placed block ID without minecraft: prefix (e.g. wall_torch, redstone_wire, water, piston_head) */
  rawBlockId?: string;
  name: string;
  colorHex: string;
  count: number;
  /** NBT BlockState Properties (facing, half, type, open, part, hinge, axis, shape, powered, lit, etc.) */
  props?: Record<string, string>;
}

export interface SchematicVoxelData {
  formatVersion?: number;
  width: number;
  height: number;
  depth: number;
  palette: SchematicVoxelPaletteItem[];
  /** Flat sparse arrays for compact IndexedDB storage (length === voxelCount) */
  xs: Uint16Array;
  ys: Uint16Array;
  zs: Uint16Array;
  paletteIdx: Uint16Array;
  /** Number of surface voxels per Y layer (length === height) */
  layerCounts: number[];
  /** Total non-air solid blocks inside the original schematic */
  totalSolidBlocks: number;
  voxelCount: number;
  sampled: boolean;
  updatedAt: string;
}

export interface RecipeTreeNode {
  itemId: string;
  name: string;
  required: number;
  craftsNeeded?: number;
  outputCount?: number;
  station?: string;
  stoppedAtFarmCard?: boolean;
  children: RecipeTreeNode[];
}

export interface RawOrigin {
  id: string;
  name: string;
  exact: number;
  share: number;
  color: string;
}

export interface UsedRecipeCard {
  id: string;
  name: string;
  outputCount: number;
  kind: 'craft' | 'smelt' | 'blast' | 'stonecut';
  kindLabel: string;
  ingredients: Array<{ id: string; name: string; qty: number }>;
  note?: string;
}

export interface PlannedMaterialRow {
  itemId: string;
  name: string;
  totalRequired: number;
  exactRequired?: number;
  stock: number;
  missing: number;
  stackSize: StackSize;
  storableInShulker: boolean;
  shulkers: number;
  remainderStacks: number;
  remainderItems: number;
  status: CoverageStatus;
  farmCard?: FarmCard;
  farmOutput?: FarmCardOutput;
  manualOverride?: ManualOverride;
  /** Collection hours using min / avg / max output rates */
  hoursOptimistic: number | null; // uses max rate
  hoursExpected: number | null; // uses avg rate
  hoursPessimistic: number | null; // uses min rate
  recipeTree?: RecipeTreeNode;
  origins?: RawOrigin[];
  isRaw: boolean;
}

export interface ForecastResult {
  startDate: string;
  hoursPerDay: number;
  executionMode: ExecutionMode;
  totalHoursOptimistic: number;
  totalHoursExpected: number;
  totalHoursPessimistic: number;
  daysOptimistic: number;
  daysExpected: number;
  daysPessimistic: number;
  earliestDate: Date;
  expectedDate: Date;
  latestDate: Date;
  criticalItem: PlannedMaterialRow | null;
  timelineRows: PlannedMaterialRow[];
  uncoveredCount: number;
  manualWithoutRateCount: number;
}

export interface RoiResult {
  outputItemId: string;
  outputItemName: string;
  outputPerHour: number;
  buildCostHoursExpected: number;
  buildCostHoursOptimistic: number;
  buildCostHoursPessimistic: number;
  /** Direct self-payback if the build uses the item it produces */
  sameItemRequired: number;
  sameItemPaybackHours: number | null;
  /** Effective payback comparing total build time against machine's productive value */
  effectivePaybackHours: number | null;
  hasData: boolean;
  missingInputsWarning: number;
  note: string;
  curvePoints: Array<{
    hour: number;
    costLine: number;
    produced: number;
    netValueHours: number;
  }>;
}

export interface WorkspaceState {
  version: number;
  serverName: string;
  activeProjectId: string;
  projects: ProjectPlan[];
  farmCards: FarmCard[];
  customRecipes: RecipeDefinition[];
}

export interface ToastMessage {
  id: string;
  tone: 'success' | 'info' | 'warning' | 'error';
  text: string;
}
