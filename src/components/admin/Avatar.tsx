import { avatarKey, avatarSet, avatarSrc, type AvatarKind } from '@/lib/avatars';

/** First letter of the first and last word ("Test Student 1" → "T1"). Works for every script. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const firstWord = words[0] ?? '';
  const lastWord = words.length > 1 ? (words[words.length - 1] ?? '') : '';
  const first = Array.from(firstWord)[0] ?? '';
  const last = Array.from(lastWord)[0] ?? '';
  return (first + last).toUpperCase();
}

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

/**
 * A drawn avatar (never a photo). The background colour says the account type:
 * lime = parent, blue = driver, grey = school staff, warm = student.
 */
export function Avatar({ kind, id, avatar, size = 'md' }: { kind: AvatarKind; id: string; avatar?: string | null; size?: AvatarSize }) {
  return (
    <span aria-hidden className={`avatar ${size === 'md' ? '' : size}`} data-set={avatarSet(kind)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny local SVG, no optimisation needed */}
      <img src={avatarSrc(avatarKey(kind, id, avatar))} alt="" width={64} height={64} loading="lazy" decoding="async" />
    </span>
  );
}
