// Drawn avatars (no photos). Every account and every student shows one.
// The key is saved in profiles.avatar / students.avatar; empty = a default picked from the id.
// The files are made by `npm run avatars` (scripts/make-avatars.ts) into public/avatars/<key>.svg.

export type AvatarSet = 'p' | 'd' | 's' | 'k';
export type AvatarKind = 'parent' | 'driver' | 'admin' | 'owner' | 'student';

const keys = (set: AvatarSet) => Array.from({ length: 12 }, (_, i) => `${set}${String(i + 1).padStart(2, '0')}`);

/** 12 avatars per set: parents, drivers, school staff (admins + owner), kids. */
export const AVATAR_SETS: Record<AvatarSet, string[]> = { p: keys('p'), d: keys('d'), s: keys('s'), k: keys('k') };

export function avatarSet(kind: AvatarKind): AvatarSet {
  return kind === 'parent' ? 'p' : kind === 'driver' ? 'd' : kind === 'student' ? 'k' : 's';
}

/** A saved key is used only when it belongs to the person's own set. */
export function isAvatarKey(kind: AvatarKind, key: string | null | undefined): key is string {
  return !!key && AVATAR_SETS[avatarSet(kind)].includes(key);
}

/** The same default every time for the same id. Mirrors `public.avatar_default()` in SQL (last 8 hex digits mod 12). */
export function defaultAvatar(kind: AvatarKind, id: string): string {
  const hex = id.replace(/-/g, '').slice(-8);
  const n = Number.parseInt(hex, 16);
  const set = AVATAR_SETS[avatarSet(kind)];
  return set[(Number.isFinite(n) ? n : 0) % set.length] ?? set[0]!;
}

export function avatarKey(kind: AvatarKind, id: string, saved?: string | null): string {
  return isAvatarKey(kind, saved) ? saved : defaultAvatar(kind, id);
}

export function avatarSrc(key: string): string {
  return `/avatars/${key}.svg`;
}
