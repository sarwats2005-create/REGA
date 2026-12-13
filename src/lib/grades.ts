// Classes (owner 2026-12-12): kindergarten or class 1–12, picked from buttons, never typed.
// Stored as text: 'KG' or '1' … '12'. Same list as the database (migration 0021, grade_ok).
//   KG      → kindergarten (باخچەی ساوایان)
//   1–6     → primary (سەرەتایی)
//   7–9     → middle (دواناوەندی)
//   10–12   → secondary (ئامادەیی)
import { normalizeDigits } from '@/lib/phone';

export const GRADES = ['KG', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'] as const;
export type Grade = (typeof GRADES)[number];

export const STAGES = ['kg', 'primary', 'middle', 'secondary'] as const;
export type Stage = (typeof STAGES)[number];

/** The classes of each stage, in order (for the grouped buttons). */
export const STAGE_GRADES: Record<Stage, readonly Grade[]> = {
  kg: ['KG'],
  primary: ['1', '2', '3', '4', '5', '6'],
  middle: ['7', '8', '9'],
  secondary: ['10', '11', '12'],
};

export function isGrade(value: string): value is Grade {
  return (GRADES as readonly string[]).includes(value);
}

/** The stage of a saved class, or null for an old class that is not on the list. */
export function stageOf(grade: string): Stage | null {
  if (!isGrade(grade)) return null;
  if (grade === 'KG') return 'kg';
  const n = Number(grade);
  return n <= 6 ? 'primary' : n <= 9 ? 'middle' : 'secondary';
}

/** The translator (root namespace) as gradeText needs it. */
export type GradeT = (
  key: 'students.gradeMissing' | 'students.classOf' | `students.stages.${Stage}`,
  values?: { grade: string; stage: string },
) => string;

/**
 * How a class is shown everywhere (owner 2026-12-12): "Class 3 · Primary"; kindergarten = the stage name only;
 * an old class that is not on the list = "Class missing".
 */
export function gradeText(t: GradeT, grade: string | null | undefined): string {
  const stage = stageOf(grade ?? '');
  if (!stage) return t('students.gradeMissing');
  if (stage === 'kg') return t('students.stages.kg');
  return t('students.classOf', { grade: grade ?? '', stage: t(`students.stages.${stage}`) });
}

const KG_WORDS = new Set(['kg', 'kindergarten', 'باخچە', 'باخچەی ساوایان', 'ساوایان', 'روضة', 'الروضة', 'anaokulu']);

/**
 * Reads a class written by a person (import file, old free text): 1–12 in any digits
 * (also Kurdish/Arabic ٣), or a kindergarten word. Anything else = null.
 */
export function readGrade(value: string): Grade | null {
  const text = normalizeDigits(value).trim().toLowerCase().replace(/\s+/g, ' ');
  if (KG_WORDS.has(text)) return 'KG';
  if (!/^\d{1,2}$/.test(text)) return null;
  const n = String(Number(text));
  return isGrade(n) ? n : null;
}
