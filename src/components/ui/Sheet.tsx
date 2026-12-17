'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { AnimateIcon, Cancel01 } from '@/components/icons/animated';

/** Bottom sheet that slides up, like a native app. Uses <dialog>, so focus and Escape just work. */
export function Sheet({
  open,
  onClose,
  title,
  closeLabel,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onClose={onClose}
      onClick={(event) => {
        // A tap on the dark area outside the panel closes the sheet.
        if (event.target === ref.current) onClose();
      }}
    >
      <div className="sheet-panel">
        <div aria-hidden className="mx-auto mb-3 h-[5px] w-[42px] rounded-full bg-line-2" />
        <div className="sheet-heading mb-4 flex items-center gap-2">
          <h2 className="screen-name flex-1">{title}</h2>
          <AnimateIcon animateOnHover animateOnTap asChild>
            <button type="button" onClick={onClose} className="btn btn-secondary btn-icon" aria-label={closeLabel}>
              <Cancel01 aria-hidden size={20} />
            </button>
          </AnimateIcon>
        </div>
        {children}
      </div>
    </dialog>
  );
}
