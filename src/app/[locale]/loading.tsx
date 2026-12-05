import { PageSkeleton } from '@/components/ui/Skeleton';

// Shown while any screen below /[locale] loads (same shape as the real page).
export default function Loading() {
  return <PageSkeleton />;
}
