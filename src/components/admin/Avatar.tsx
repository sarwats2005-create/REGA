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

/** A steady colour per person (from their id), so rows are easy to tell apart. */
function toneFor(seed: string): number {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return Math.abs(hash) % 5;
}

export function Avatar({ name, seed, small = false }: { name: string; seed: string; small?: boolean }) {
  return (
    <span aria-hidden className={`avatar ${small ? 'sm' : ''}`} data-tone={toneFor(seed)}>
      {initials(name)}
    </span>
  );
}
