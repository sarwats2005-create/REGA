// Fails if code uses left/right classes or CSS instead of start/end.
// Left/right break the Kurdish and Arabic (right-to-left) layout.  Runs inside `npm run lint`.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

const ROOT = join(process.cwd(), 'src');

// Tailwind classes with a physical direction (use ms-/me-/ps-/pe-/start-/end-/text-start… instead).
const PHYSICAL_CLASS =
  /^-?(?:ml|mr|pl|pr|left|right|text-left|text-right|float-left|float-right|rounded-l|rounded-r|rounded-tl|rounded-tr|rounded-bl|rounded-br|border-l|border-r|scroll-ml|scroll-mr|scroll-pl|scroll-pr)(?:-|$)/;
// CSS properties with a physical direction.
const PHYSICAL_CSS = /\b(?:margin|padding|border)-(?:left|right)\b|(?:^|[\s;{])(?:left|right)\s*:|text-align\s*:\s*(?:left|right)\b|float\s*:\s*(?:left|right)\b/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const problems: string[] = [];

for (const file of walk(ROOT)) {
  const ext = extname(file);
  const text = readFileSync(file, 'utf8');
  const lines = text.split(/\r?\n/);

  if (ext === '.tsx' || ext === '.ts') {
    lines.forEach((line, index) => {
      // Look only inside className values and buttonClass(...) strings.
      // One flat character class (no nested repeats), so long lines cannot make the check hang.
      const chunks = [...line.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})|['"`]([\w:[\]()/.%\s-]+)['"`]/g)];
      for (const chunk of chunks) {
        const value = chunk[1] ?? chunk[2] ?? chunk[3] ?? '';
        if (!chunk[1] && !chunk[2] && !line.includes('className')) continue;
        for (const token of value.split(/\s+/)) {
          const base = token.split(':').pop() ?? '';
          if (PHYSICAL_CLASS.test(base)) {
            problems.push(`${relative(process.cwd(), file)}:${index + 1}  "${token}" → use start/end (ms-, me-, ps-, pe-, start-, end-, text-start)`);
          }
        }
      }
    });
  }

  if (ext === '.css') {
    lines.forEach((line, index) => {
      const code = line.replace(/\/\*.*?\*\//g, '');
      if (PHYSICAL_CSS.test(code)) {
        problems.push(`${relative(process.cwd(), file)}:${index + 1}  "${code.trim()}" → use inline-start / inline-end`);
      }
    });
  }
}

if (problems.length > 0) {
  console.error(`\n✗ Right-to-left check: ${problems.length} problem(s)\n`);
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log('✓ Right-to-left check passed (no left/right classes).');
