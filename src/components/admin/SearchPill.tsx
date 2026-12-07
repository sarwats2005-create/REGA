'use client';

import { AnimateIcon, Search01 } from '@/components/icons/animated';

/** Round search bar with a search icon. The label is read by screen readers; the placeholder says what to type. */
export function SearchPill({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <AnimateIcon animateOnHover asChild>
      <label className="search-pill min-w-0 flex-1">
        <Search01 aria-hidden size={20} className="flex-none" />
        <span className="sr-only">{label}</span>
        <input type="search" value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
      </label>
    </AnimateIcon>
  );
}
