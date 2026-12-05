'use client';

import { useTranslations } from 'next-intl';
import type { ActionFail } from './result';

/** Turns a failed save into a plain sentence in the user's language. */
export function useErrorText(): (result: ActionFail) => string {
  const t = useTranslations('errors');
  return (result) => t(result.error, result.values ?? {});
}

/** The error for one form field, or null. */
export function fieldError(result: ActionFail | null, field: string, text: (r: ActionFail) => string): string | null {
  return result && result.field === field ? text(result) : null;
}
