import type { ReactNode } from 'react';
import { RoleNavLayout } from '@/components/shell/RoleNav';

/** Every owner screen shares the menus, so they stay put between pages (each page still checks access). */
export default function OwnerLayout({ children }: { children: ReactNode }) {
  return <RoleNavLayout role="owner">{children}</RoleNavLayout>;
}
