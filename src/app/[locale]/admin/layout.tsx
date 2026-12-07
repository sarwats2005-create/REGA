import type { ReactNode } from 'react';
import { RoleNavLayout } from '@/components/shell/RoleNav';

/** Every admin screen shares the menus, so they stay put between pages (each page still checks access). */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <RoleNavLayout role="admin">{children}</RoleNavLayout>;
}
