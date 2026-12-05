// Makes every app icon from one drawing.  Run:  npm run icons
// To use a school's or your own logo later, replace the SVG below and run it again.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const OUT = join(process.cwd(), 'public', 'icons');
mkdirSync(OUT, { recursive: true });

/** White school-bus front, drawn on a 512 × 512 grid. */
function busGlyph(color: string, accent: string): string {
  return `
    <rect x="112" y="160" width="24" height="64" rx="10" fill="${color}"/>
    <rect x="376" y="160" width="24" height="64" rx="10" fill="${color}"/>
    <rect x="136" y="104" width="240" height="264" rx="44" fill="${color}"/>
    <rect x="166" y="140" width="180" height="112" rx="18" fill="${accent}"/>
    <rect x="216" y="116" width="80" height="12" rx="6" fill="${accent}" opacity="0.55"/>
    <circle cx="190" cy="308" r="20" fill="#facc15"/>
    <circle cx="322" cy="308" r="20" fill="#facc15"/>
    <rect x="232" y="298" width="48" height="20" rx="8" fill="${accent}" opacity="0.35"/>
    <rect x="160" y="356" width="60" height="52" rx="16" fill="${color}"/>
    <rect x="292" y="356" width="60" height="52" rx="16" fill="${color}"/>`;
}

function iconSvg({ rounded, scale }: { rounded: boolean; scale: number }): string {
  const rx = rounded ? 112 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1e40af"/>
      <stop offset="1" stop-color="#2563eb"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${rx}" fill="url(#g)"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${busGlyph('#ffffff', '#1e40af')}</g>
</svg>`;
}

/** Notification badge: white shape on transparent (Android tints it). */
function badgeSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <g transform="translate(256 256) scale(1.05) translate(-256 -256)">${busGlyph('#ffffff', 'transparent')}</g>
</svg>`;
}

async function png(svg: string, size: number, file: string): Promise<void> {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(join(OUT, file));
  console.log(`  ✓ public/icons/${file}`);
}

async function main(): Promise<void> {
  console.log('Making icons…');
  const normal = iconSvg({ rounded: true, scale: 0.86 });
  // Maskable: phone may cut it into a circle, so the bus stays inside the middle 60 %.
  const maskable = iconSvg({ rounded: false, scale: 0.62 });
  const apple = iconSvg({ rounded: false, scale: 0.78 });

  writeFileSync(join(OUT, 'icon.svg'), normal);
  await png(normal, 192, 'icon-192.png');
  await png(normal, 512, 'icon-512.png');
  await png(maskable, 192, 'maskable-192.png');
  await png(maskable, 512, 'maskable-512.png');
  await png(apple, 180, 'apple-touch-icon.png');
  await png(normal, 32, 'favicon-32.png');
  await png(badgeSvg(), 72, 'badge-72.png');
  console.log('Done.');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
