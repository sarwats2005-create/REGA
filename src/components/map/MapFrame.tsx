'use client';

import type { ReactNode, RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { MapPinOff } from 'lucide-react';

/** Map box with a loading shimmer and a clear message if the map cannot load. */
export function MapFrame({
  containerRef,
  ready,
  failed,
  label,
  tall = false,
  hero = false,
  full = false,
  className = '',
  children,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  ready: boolean;
  failed: boolean;
  label: string;
  tall?: boolean;
  /** Map-first screens: a tall map with a sheet card over its lower edge. */
  hero?: boolean;
  /** Full screen (Uber style). */
  full?: boolean;
  className?: string;
  /** Buttons and labels over the map. */
  children?: ReactNode;
}) {
  const t = useTranslations('map');
  return (
    <div
      className={`map-box ${full ? 'map-box-full' : hero ? 'map-box-hero' : tall ? 'map-box-tall' : ''} ${className}`}
      role="region"
      aria-label={label}
    >
      {/* Full width + height (not "absolute"): the map's own CSS makes its container position:relative. */}
      <div ref={containerRef} className="h-full w-full" />
      {!ready && !failed ? <div aria-hidden className="skeleton absolute inset-0 rounded-none" /> : null}
      {failed ? (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-soft p-4 text-center">
          <MapPinOff aria-hidden className="size-7 text-muted" />
          <p className="font-semibold">{t('mapFailed')}</p>
        </div>
      ) : null}
      {children}
    </div>
  );
}
