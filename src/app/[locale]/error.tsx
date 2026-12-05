'use client';

import { RouteError } from '@/components/shell/RouteError';

// Shown when any screen below /[locale] fails; "Try again" reloads just that part.
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError reset={reset} />;
}
