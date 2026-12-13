'use client';

import type { ComponentType } from 'react';
import { Bus, GraduationCap, MapPinned, School, SteeringWheel } from 'lucide-react';
import { Calendar, Home03, Route, User, Users } from '@/components/icons/animated';

export interface NavIconProps {
  size?: number;
  className?: string;
  /** Animated icons play when this turns true (the tab becomes the current one). */
  animate?: boolean;
  initial?: boolean;
}

// Animated Hugeicons where Animate UI has one; the ones without (school, cap, bus, wheel) stay still (lucide).
const still = (Icon: typeof School) =>
  function StillIcon({ size = 24, className }: NavIconProps) {
    return <Icon size={size} strokeWidth={1.7} className={className} />;
  };

export const NAV_ICONS = {
  home: Home03,
  school: still(School),
  students: still(GraduationCap),
  parents: Users,
  buses: still(Bus),
  drivers: still(SteeringWheel),
  routes: Route,
  days: Calendar,
  area: still(MapPinned),
  account: User,
} satisfies Record<string, ComponentType<NavIconProps>>;

export type NavIcon = keyof typeof NAV_ICONS;

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
}

/** The item whose address matches the most of the current page (so /admin/students lights "Students"). */
export function activeNavHref(items: NavItem[], pathname: string): string | undefined {
  return items
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}
