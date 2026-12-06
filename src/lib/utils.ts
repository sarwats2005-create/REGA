import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Joins class names and lets later Tailwind classes win (used by shadcn / Animate UI / React Bits parts). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
