// Makes every app icon from one drawing.  Run:  npm run icons
// To use a school's or your own logo later, replace the SVG below and run it again.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const OUT = join(process.cwd(), 'public', 'icons');
mkdirSync(OUT, { recursive: true });

// Colours of design system v3 "Court" (docs/design-system.md).
const BLUE = '#0250B0';
const LIME = '#D0FF41';
const SILVER = '#C6D0DD';
const NAVY = '#0B1A33';

/** White school-bus front with lime lights, drawn on a 512 × 512 grid. */
function busGlyph(color: string, accent: string, lights: string): string {
  return `
    <rect x="104" y="168" width="26" height="70" rx="12" fill="${accent === 'transparent' ? color : SILVER}"/>
    <rect x="382" y="168" width="26" height="70" rx="12" fill="${accent === 'transparent' ? color : SILVER}"/>
    <rect x="130" y="96" width="252" height="290" rx="52" fill="${color}"/>
    <rect x="162" y="140" width="188" height="118" rx="22" fill="${accent}"/>
    <circle cx="190" cy="314" r="22" fill="${lights}" stroke="${accent === 'transparent' ? 'none' : NAVY}" stroke-width="6"/>
    <circle cx="322" cy="314" r="22" fill="${lights}" stroke="${accent === 'transparent' ? 'none' : NAVY}" stroke-width="6"/>
    <rect x="156" y="374" width="62" height="54" rx="16" fill="${color}"/>
    <rect x="294" y="374" width="62" height="54" rx="16" fill="${color}"/>`;
}

/** Elite Blue tile, the bus, a lime road line and (on the rounded icon) a lime ring in the corner. */
function iconSvg({ rounded, scale }: { rounded: boolean; scale: number }): string {
  const rx = rounded ? 116 : 0;
  const ring = rounded
    ? `<circle cx="440" cy="72" r="130" fill="none" stroke="${LIME}" stroke-width="10" clip-path="url(#tile)"/>`
    : '';
  const lineWidth = Math.round(320 * (scale / 0.78));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs><clipPath id="tile"><rect width="512" height="512" rx="${rx}"/></clipPath></defs>
  <rect width="512" height="512" rx="${rx}" fill="${BLUE}"/>
  ${ring}
  <g transform="translate(256 248) scale(${scale}) translate(-256 -256)">${busGlyph('#FFFFFF', NAVY, LIME)}</g>
  <rect x="${256 - lineWidth / 2}" y="${248 + 190 * scale}" width="${lineWidth}" height="${Math.round(14 * (scale / 0.78))}" rx="7" fill="${LIME}"/>
</svg>`;
}

/** Notification badge: white shape on transparent (Android tints it). */
function badgeSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <g transform="translate(256 256) scale(1.05) translate(-256 -256)">${busGlyph('#ffffff', 'transparent', 'transparent')}</g>
</svg>`;
}

async function png(svg: string, size: number, file: string): Promise<void> {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(join(OUT, file));
  console.log(`  ✓ public/icons/${file}`);
}

async function main(): Promise<void> {
  console.log('Making icons…');
  const normal = iconSvg({ rounded: true, scale: 0.78 });
  // Maskable: phone may cut it into a circle, so the bus stays inside the middle 60 %.
  const maskable = iconSvg({ rounded: false, scale: 0.62 });
  const apple = iconSvg({ rounded: false, scale: 0.72 });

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
