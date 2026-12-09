// The "problem rows" file: only the admin's own rows that were not added, with the reason.
// Same columns as the template, so the admin fixes it in Excel and uploads it again.
import { CSV_COLUMNS, type CsvColumn } from './csv';

/** Stops Excel from running a cell as a formula (=, +, -, @, tab, CR at the start). */
export function toCsvSafe(cell: string): string {
  return /^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell;
}

function quote(cell: string): string {
  const safe = toCsvSafe(cell);
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export type ProblemRow = { rowNo: number; problem: string } & Partial<Record<CsvColumn, string>>;

/** CSV text with a BOM, so Excel opens Kurdish and Arabic letters correctly. */
export function problemCsv(rows: ProblemRow[]): string {
  const header = ['row', ...CSV_COLUMNS, 'problem'];
  const lines = rows.map((r) => [String(r.rowNo), ...CSV_COLUMNS.map((c) => r[c] ?? ''), r.problem].map(quote).join(','));
  return `﻿${[header.join(','), ...lines].join('\r\n')}\r\n`;
}
