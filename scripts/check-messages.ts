// Fails if a language file is missing a text, has an extra one, or uses different {placeholders}.
// English (en.json) is the reference.  Runs inside `npm run lint`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type Tree = { [key: string]: string | Tree };

const DIR = join(process.cwd(), 'src', 'messages');
const LOCALES = ['ckb', 'ar', 'en', 'tr'] as const;

function load(locale: string): Tree {
  return JSON.parse(readFileSync(join(DIR, `${locale}.json`), 'utf8')) as Tree;
}

function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out.set(path, value);
    else for (const [k, v] of flatten(value, path)) out.set(k, v);
  }
  return out;
}

/** Names of the {placeholders}: "{name}" or "{count, plural, …}". Words inside plural branches are not placeholders. */
function placeholders(text: string): string {
  const names = new Set([...text.matchAll(/\{\s*(\w+)\s*[,}]/g)].map((m) => m[1]));
  return [...names].sort().join(',');
}

const reference = flatten(load('en'));
const problems: string[] = [];

for (const locale of LOCALES) {
  if (locale === 'en') continue;
  const messages = flatten(load(locale));
  for (const [key, text] of reference) {
    const other = messages.get(key);
    if (other === undefined) problems.push(`${locale}.json is missing "${key}"`);
    else if (!other.trim()) problems.push(`${locale}.json has an empty "${key}"`);
    else if (placeholders(other) !== placeholders(text)) {
      problems.push(`${locale}.json "${key}" has placeholders {${placeholders(other)}} but English has {${placeholders(text)}}`);
    }
  }
  for (const key of messages.keys()) {
    if (!reference.has(key)) problems.push(`${locale}.json has extra "${key}" (not in en.json)`);
  }
}

if (problems.length > 0) {
  console.error(`\n✗ Language files: ${problems.length} problem(s)\n`);
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log(`✓ Language files match (${reference.size} texts × ${LOCALES.length} languages).`);
