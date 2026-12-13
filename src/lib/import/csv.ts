// Reads the import file (CSV). Pure: no database, no browser, so it is tested on its own.
// Rules (plan 2026-12-07, Phase D): UTF-8, comma separated, at most 1 MB and 2,000 rows,
// fixed English header names.

export const CSV_MAX_BYTES = 1_000_000;
export const CSV_MAX_ROWS = 2_000;

export const CSV_COLUMNS = [
  'parent_phone',
  'parent_name',
  'student_name',
  'gender',
  'grade',
  'address_note',
  'route_name',
] as const;
export type CsvColumn = (typeof CSV_COLUMNS)[number];
/**
 * Ignored columns: the extra ones of the "problem rows" download (so it can be fixed and uploaded again), and the old
 * home columns (owner rule 2026-12-13: only the parent sets the home), so an old file still loads.
 */
export const CSV_IGNORED = ['row', 'problem', 'home_lat', 'home_lng'] as const;
export const CSV_REQUIRED: readonly CsvColumn[] = ['parent_phone', 'parent_name', 'student_name'];

export type CsvError = 'csvEmpty' | 'csvTooBig' | 'csvTooManyRows' | 'csvBadQuote' | 'csvBadHeader' | 'csvSemicolon' | 'csvNotText';

export type CsvRecord = Record<CsvColumn, string> & { rowNo: number };

export type ParseResult = { ok: true; rows: CsvRecord[] } | { ok: false; error: CsvError };

/** Bytes → text. Refuses a file that is not UTF-8 (for example an old Excel "ANSI" save). */
export function decodeCsv(bytes: Uint8Array): { ok: true; text: string } | { ok: false; error: CsvError } {
  if (bytes.byteLength > CSV_MAX_BYTES) return { ok: false, error: 'csvTooBig' };
  try {
    return { ok: true, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { ok: false, error: 'csvNotText' };
  }
}

/** Splits CSV text into cells. Handles "quoted, cells", "" inside quotes and CRLF line ends. */
function splitCells(text: string): string[][] | null {
  const lines: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i += 1;
        continue;
      }
      cell += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      if (cell.trim() !== '') return null; // a quote in the middle of a cell
      cell = '';
      quoted = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      lines.push(row);
      row = [];
      cell = '';
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
    } else {
      cell += ch;
    }
    i += 1;
  }
  if (quoted) return null;
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    lines.push(row);
  }
  return lines;
}

export function parseCsv(input: string): ParseResult {
  if (new TextEncoder().encode(input).byteLength > CSV_MAX_BYTES) return { ok: false, error: 'csvTooBig' };
  const text = input.replace(/^﻿/, '');
  if (text.trim() === '') return { ok: false, error: 'csvEmpty' };

  const lines = splitCells(text);
  if (!lines) return { ok: false, error: 'csvBadQuote' };
  const filled = lines.map((cells, index) => ({ cells, lineNo: index + 1 })).filter((l) => l.cells.some((c) => c.trim() !== ''));
  const [first, ...body] = filled;
  if (!first) return { ok: false, error: 'csvEmpty' };

  const header = first.cells.map((h) => h.trim().toLowerCase().replace(/\*$/, ''));
  if (header.length === 1 && (header[0] ?? '').includes(';')) return { ok: false, error: 'csvSemicolon' };
  const known = new Set<string>([...CSV_COLUMNS, ...CSV_IGNORED]);
  if (header.some((h) => !known.has(h)) || new Set(header).size !== header.length) return { ok: false, error: 'csvBadHeader' };
  if (CSV_REQUIRED.some((c) => !header.includes(c))) return { ok: false, error: 'csvBadHeader' };

  if (body.length === 0) return { ok: false, error: 'csvEmpty' };
  if (body.length > CSV_MAX_ROWS) return { ok: false, error: 'csvTooManyRows' };

  // rowNo = the row number the admin sees in Excel (the header is row 1).
  const rows = body.map(({ cells, lineNo }) => {
    const record = { rowNo: lineNo } as CsvRecord;
    for (const column of CSV_COLUMNS) record[column] = '';
    header.forEach((column, i) => {
      if ((CSV_IGNORED as readonly string[]).includes(column)) return;
      // A leading ' was added by our own problem-rows file (formula guard): take it off again.
      record[column as CsvColumn] = (cells[i] ?? '').trim().replace(/^'(?=[=+\-@])/, '');
    });
    return record;
  });
  return { ok: true, rows };
}
