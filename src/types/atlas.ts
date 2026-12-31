export type MachineStatus = 'operativa' | 'mantenimiento' | 'apagada' | 'fallos';

export type MachineDimension = 'Overworld' | 'Nether' | 'End';

export type MachineCategory =
  | 'Granja'
  | 'Almacenamiento'
  | 'Procesamiento'
  | 'Transporte'
  | 'Utilidad';

export interface MaintenanceLogEntry {
  id: string;
  date: string; // YYYY-MM-DD
  author: string;
  note: string;
}

export interface AtlasMachine {
  id: string;
  name: string;
  category: MachineCategory;
  status: MachineStatus;
  dimension: MachineDimension;
  coords: { x: number; y: number; z: number };
  owner: string;
  hasKillSwitch: boolean;
  mobLimitNote: string;
  description: string;
  linkedProjectId?: string;
  linkedFarmCardId?: string;
  logs: MaintenanceLogEntry[];
  updatedAt: string;
}
