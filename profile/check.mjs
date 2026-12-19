import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import sharp from 'sharp';

const here = dirname(fileURLToPath(import.meta.url));
const cardsDir = resolve(here, 'cards');
const files = (await readdir(cardsDir)).filter((name) => name.endsWith('.svg')).sort();
if (files.length !== 32) throw new Error(`Expected 32 light/dark SVG cards, found ${files.length}. Run npm run render first.`);
for (const file of files) {
  const bytes = await readFile(resolve(cardsDir, file));
  const svg = bytes.toString('utf8');
  if (!svg.startsWith('<svg')) throw new Error(`${file}: missing SVG root element.`);
  if (!svg.includes('data:font/woff2;base64,')) throw new Error(`${file}: embedded font subset missing.`);
  await sharp(bytes).resize({ width: 320 }).png().toBuffer();
  console.log(`✓ ${file}`);
}
console.log(`Validated ${files.length} SVG cards with Sharp.`);
