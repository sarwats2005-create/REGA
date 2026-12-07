// Makes the drawn avatars every account can choose from.  Run:  npm run avatars
// Style: "Notionists" by Zoish via DiceBear, licence CC0 1.0 (free for commercial use, no credit needed).
// The SVGs have no background: the app paints the soft colour of the account type behind them.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createAvatar } from '@dicebear/core';
import * as notionists from '@dicebear/notionists';
import { AVATAR_SETS } from '../src/lib/avatars';

const OUT = join(process.cwd(), 'public', 'avatars');
mkdirSync(OUT, { recursive: true });

/** Looks per set: staff more often wear glasses, kids more often have a picture on their shirt. */
const LOOK = {
  p: { glassesProbability: 20, bodyIconProbability: 25 },
  d: { glassesProbability: 20, bodyIconProbability: 10 },
  s: { glassesProbability: 40, bodyIconProbability: 15 },
  k: { glassesProbability: 10, bodyIconProbability: 45 },
} as const;

/** Friendly faces only: clear glasses (no sunglasses), calm or smiling mouths, no beards. */
const FRIENDLY: Partial<notionists.Options> = {
  beardProbability: 0,
  gestureProbability: 0,
  glasses: ['variant03', 'variant08', 'variant11'],
  lips: ['variant03', 'variant13', 'variant14', 'variant17', 'variant22', 'variant23'],
};

let count = 0;
for (const [set, keys] of Object.entries(AVATAR_SETS)) {
  for (const key of keys) {
    const svg = createAvatar(notionists, { seed: `rega-${key}`, ...FRIENDLY, ...LOOK[set as keyof typeof LOOK] }).toString();
    writeFileSync(join(OUT, `${key}.svg`), svg);
    count += 1;
  }
}
console.log(`✓ ${count} avatars in public/avatars`);
