// Copies the map's background worker into public/, so the browser can load it
// (bundlers cannot find it on their own). Runs before every build (npm "prebuild").
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = join(process.cwd(), 'node_modules', 'maplibre-gl', 'dist');
const { version } = JSON.parse(readFileSync(join(process.cwd(), 'node_modules', 'maplibre-gl', 'package.json'), 'utf8')) as {
  version: string;
};
const target = join(process.cwd(), 'public', 'vendor', 'maplibre', version);
mkdirSync(target, { recursive: true });
// Library code (not ours): the first line tells the code-style check to skip it.
const worker = readFileSync(join(dist, 'maplibre-gl-worker.mjs'), 'utf8');
writeFileSync(join(target, 'maplibre-gl-worker.mjs'), `/* eslint-disable */\n${worker}`);
console.log(`✓ Map worker copied (maplibre ${version}).`);
