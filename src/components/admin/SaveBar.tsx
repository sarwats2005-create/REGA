'use client';

import { useTranslations } from 'next-intl';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { CheckmarkCircle02, Loading03 } from '@/components/icons/animated';

/**
 * Dark bar at the bottom of an edit screen (Shopify-style "contextual save bar").
 * It appears only when something changed, stays in view while scrolling, and says "Saved" for a moment after.
 */
export function SaveBar({
  formId,
  dirty,
  busy,
  saved,
  onUndo,
}: {
  formId: string;
  dirty: boolean;
  busy: boolean;
  saved: boolean;
  onUndo: () => void;
}) {
  const t = useTranslations('common');
  const reduce = useReducedMotion();
  const show = dirty || busy || saved;
  return (
    <>
      {show ? <div aria-hidden className="h-20" /> : null}
      <AnimatePresence>
        {show ? (
          <motion.div
            key="savebar"
            className="savebar"
            role="region"
            aria-label={t('unsaved')}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 24 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            {saved && !dirty && !busy ? (
              <p className="flex flex-1 items-center gap-2 font-medium" role="status">
                <CheckmarkCircle02 aria-hidden size={20} className="text-lime" />
                {t('saved')}
              </p>
            ) : (
              <>
                <p className="min-w-0 flex-1 truncate">{t('unsaved')}</p>
                <button type="button" className="savebar-undo" onClick={onUndo} disabled={busy}>
                  {t('undo')}
                </button>
                <button type="submit" form={formId} className="savebar-save" disabled={busy}>
                  {busy ? <Loading03 aria-hidden size={18} animate loop /> : null}
                  {busy ? t('saving') : t('save')}
                </button>
              </>
            )}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
