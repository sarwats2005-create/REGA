// Shapes the import screens and the server share.
import type { PlanTotals } from './plan';

/** One row as the screens show it (problem lists and the problem-rows download). */
export type ImportRowView = {
  rowNo: number;
  problem: string;
  parentPhone: string;
  parentName: string;
  fullName: string;
  /** The gender cell as written in the file (or the saved boy/girl). */
  gender: string;
  grade: string;
  addressNote: string;
  lat: number | null;
  lng: number | null;
};

export type ImportCheck =
  | { kind: 'already'; batchId: string }
  | { kind: 'plan'; totals: PlanTotals; problems: ImportRowView[]; duplicates: ImportRowView[] };

export type ImportProgress = { batchId: string; handled: number; toAdd: number; finished: boolean };

export type ImportResult = {
  batchId: string;
  finished: boolean;
  added: number;
  skipped: number;
  toAdd: number;
  handled: number;
  parentsNew: number;
  parentsReused: number;
  noHome: number;
  noRoute: number;
  notAdded: ImportRowView[];
};
