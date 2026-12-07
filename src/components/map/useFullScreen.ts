'use client';

import { useEffect, useState, type RefObject } from 'react';

/**
 * Full screen for a map box: Escape closes it, and Tab stays inside the map (the page behind it is covered).
 * The map redraws for its new size by itself (useMap watches the box).
 */
export function useFullScreen(containerRef: RefObject<HTMLDivElement | null>) {
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!full) return;
    const box = containerRef.current?.parentElement;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFull(false);
        return;
      }
      if (event.key !== 'Tab' || !box) return;
      const items = [...box.querySelectorAll<HTMLElement>('button, a[href], [tabindex]:not([tabindex="-1"])')].filter(
        (el) => !el.hasAttribute('disabled') && el.offsetParent !== null,
      );
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const inside = box.contains(document.activeElement);
      if (event.shiftKey && (document.activeElement === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [full, containerRef]);
  return [full, setFull] as const;
}
