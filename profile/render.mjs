import { readFile, writeFile, mkdir, access, rm } from 'node:fs/promises';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import sharp from 'sharp';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const config = JSON.parse(await readFile(resolve(here, 'config.json'), 'utf8'));
const cardsDir = resolve(here, 'cards');
const previewDir = resolve(root, 'preview');
const dataPath = resolve(here, 'data/github.json');

const themes = {
  light: {
    bg: '#FBF3EC', border: '#EAD3CC', text: '#1E0B0C', muted: '#7A5E5A',
    empty: '#F1E2DD', squares: ['#F7C6BF', '#F4A69D', '#F08A80', '#E1141A', '#BC1017', '#9A0B10'],
    bright: '#E1141A', shadow: '#D5B5AE'
  },
  dark: {
    bg: '#140A0B', border: '#2E1A1C', text: '#FBF3EC', muted: '#A98F8B',
    empty: '#24100F', squares: ['#5A0D12', '#741017', '#9A1218', '#C3131A', '#E1141A', '#FF5A5E'],
    bright: '#FF5A5E', shadow: '#2E1A1C'
  }
};

const iconExportNames = {
  javascript: 'siJavascript', php: 'siPhp', java: 'siJava', react: 'siReact',
  html5: 'siHtml5', css3: 'siCss3', nodedotjs: 'siNodedotjs', mysql: 'siMysql',
  git: 'siGit', github: 'siGithub', visualstudiocode: 'siVisualstudiocode',
  figma: 'siFigma', canva: 'siCanva', tailwindcss: 'siTailwindcss', vite: 'siVite',
  xampp: 'siXampp', instagram: 'siInstagram', linkedin: 'siLinkedin'
};
let simpleIcons = null;
try {
  simpleIcons = await import('simple-icons');
} catch {
  console.warn('simple-icons is not installed in this runtime; using clean line-icon fallbacks for this local preview.');
}

let subsetFont = null;
const fontSubsetCache = new Map();
try {
  const module = await import('subset-font');
  subsetFont = module.default || module;
} catch {
  console.warn('subset-font is not installed in this runtime; using pyftsubset if available for this local preview.');
}

function esc(value = '') {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}
function xmlText(value = '') { return esc(value); }
function seeded(seed) {
  let x = seed >>> 0;
  return () => {
    x = (x * 1664525 + 1013904223) >>> 0;
    return x / 4294967296;
  };
}
function shortHash(value) {
  return createHash('sha1').update(String(value)).digest('hex').slice(0, 7);
}
function fmtDate(date) {
  if (!date) return '—';
  return new Intl.DateTimeFormat('en', { month: 'short', day: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}
function titleCase(value = '') { return String(value).replaceAll('-', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()); }

function svgBase(width, height, palette, content, extraCss = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">
  <title>${xmlText(config.fullName || config.name)} — animated GitHub profile card</title>
  <style>
    text{font-family:'JetBrains Mono',monospace;fill:${palette.text}}
    .muted{fill:${palette.muted}} .kicker{font-size:13px;letter-spacing:2px;font-weight:700}
    .label{font-size:14px;letter-spacing:.8px} .small{font-size:11px} .body{font-size:16px}
    .card-bg{fill:${palette.bg};stroke:${palette.border};stroke-width:2}
    .pixel{transform-box:fill-box;transform-origin:center;animation:pixelLoop 12.5s linear infinite;animation-delay:var(--delay,0s)}
    .flip{transform-box:fill-box;transform-origin:center;animation:flipLoop 12.5s ease-in-out infinite;animation-delay:var(--delay,0s)}
    .drop{transform-box:fill-box;transform-origin:center;animation:dropLoop 12.5s cubic-bezier(.2,.8,.2,1) infinite;animation-delay:var(--delay,0s)}
    .sweep{animation:sweepAcross 12.5s ease-in-out infinite;transform-box:fill-box}
    @keyframes pixelLoop{0%{opacity:0;transform:scale(.25)}24%{opacity:1;transform:scale(1)}82%{opacity:1;transform:scale(1)}94%{opacity:0;transform:scale(.25)}100%{opacity:0;transform:scale(.25)}}
    @keyframes flipLoop{0%{opacity:0;transform:rotateY(-90deg) scale(.8)}24%{opacity:1;transform:rotateY(0) scale(1)}82%{opacity:1;transform:rotateY(0) scale(1)}94%{opacity:0;transform:rotateY(90deg) scale(.8)}100%{opacity:0;transform:rotateY(90deg) scale(.8)}}
    @keyframes dropLoop{0%{opacity:0;transform:translateY(-20px)}24%{opacity:1;transform:translateY(0)}82%{opacity:1;transform:translateY(0)}94%{opacity:0;transform:translateY(10px)}100%{opacity:0;transform:translateY(10px)}}
    @keyframes sweepAcross{0%,22%{transform:translateX(-160%);opacity:0}28%{opacity:.65}52%{transform:translateX(170%);opacity:0}100%{transform:translateX(170%);opacity:0}}
    @media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important;transform:none!important;opacity:1!important}}
    ${extraCss}
  </style>
  <rect class="card-bg" x="1" y="1" width="${width - 2}" height="${height - 2}" rx="20"/>
  ${content}
</svg>`;
}

function text(x, y, content, cls = 'body', size) {
  const sizeAttr = size ? ` font-size="${size}"` : '';
  return `<text x="${x}" y="${y}" class="${cls}"${sizeAttr}>${xmlText(content)}</text>`;
}
function roundedRect(x, y, w, h, fill, radius = 5, extra = '') {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${fill}" ${extra}/>`;
}
function pale(hex) { return hex; }

function simpleLogo(icon, x, y, size, color) {
  const exportName = iconExportNames[icon] || `si${icon[0]?.toUpperCase() || ''}${icon.slice(1)}`;
  const item = simpleIcons?.[exportName];
  if (item?.path) {
    return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="${item.path}" fill="${color}"/></svg>`;
  }
  // Fallback line icon: simple, consistent and deliberately brand-neutral.
  const labels = { javascript: 'JS', php: 'PHP', java: 'J', react: 'R', html5: '5', css3: '3', nodedotjs: 'N', mysql: 'SQL', git: 'G', github: 'GH', visualstudiocode: 'VS', figma: 'F', canva: 'C', tailwindcss: 'TW', vite: 'V', xampp: 'X', instagram: 'IG', linkedin: 'in' };
  const label = labels[icon] || String(icon).slice(0, 2).toUpperCase();
  const frame = icon === 'react'
    ? `<ellipse cx="12" cy="12" rx="10" ry="4.2"/><ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(120 12 12)"/><circle cx="12" cy="12" r="1.8" fill="${color}"/>`
    : icon === 'git'
      ? `<path d="M5 5l14 14M5 19V5M19 19V5"/><circle cx="5" cy="5" r="2.2" fill="${pale(color)}"/><circle cx="19" cy="5" r="2.2" fill="${pale(color)}"/><circle cx="19" cy="19" r="2.2" fill="${pale(color)}"/>`
      : icon === 'mysql'
        ? `<path d="M4 7c0-3 16-3 16 0v10c0 3-16 3-16 0zM4 7c0 3 16 3 16 0M4 12c0 3 16 3 16 0"/>`
        : icon === 'figma'
          ? `<rect x="7" y="2" width="10" height="7" rx="3.5"/><rect x="7" y="9" width="10" height="7" rx="3.5"/><rect x="7" y="16" width="10" height="6" rx="3"/><path d="M12 9v7"/>`
          : icon === 'vite'
            ? `<path d="M3 4l9 17 9-17-10 4z"/><path d="M13 2l-3 10 5-2-3 12"/>`
            : icon === 'tailwindcss'
              ? `<path d="M3 9c3-5 8-5 11 0 2 3 4 3 7 0-3 6-8 6-11 1-2-3-4-3-7-1zM3 17c3-5 8-5 11 0 2 3 4 3 7 0-3 6-8 6-11 1-2-3-4-3-7-1z"/>`
              : icon === 'instagram'
                ? `<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="18" cy="6" r="1" fill="${color}"/>`
                : icon === 'linkedin'
                  ? `<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 10v7M7 7v.2M11 17v-7m0 3c0-4 6-4 6 0v4"/>`
                  : icon === 'github'
                    ? `<path d="M12 3a9 9 0 0 0-3 17v-2c-2 .4-3-1-3-2-1-1-1-2-2-2 2 0 2 2 4 2 1 0 2-.4 2-1-3 0-5-2-5-5 0-1 .4-2 1-3-.2-1 0-2 .5-3 1.5 0 2.5 1 3 1a9 9 0 0 1 3 0c.5-.5 1.5-1 3-1 .5 1 .7 2 .5 3 .6 1 1 2 1 3 0 3-2 5-5 5 1 1 1 2 1 3v2a9 9 0 0 0-3-17z"/>`
                    : `<rect x="2.5" y="2.5" width="19" height="19" rx="5"/><path d="M6 12h12M12 6v12"/>`;
  return `<g transform="translate(${x} ${y})" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${frame}<text x="12" y="15" text-anchor="middle" font-family="JetBrains Mono,monospace" font-size="${label.length > 2 ? 5 : 7}" fill="${color}" stroke="none">${esc(label)}</text></g>`;
}

async function fontPath() {
  const candidates = [
    process.env.JETBRAINS_MONO_PATH,
    resolve(here, 'assets/JetBrainsMono-Regular.otf'),
    '/usr/share/texlive/texmf-dist/fonts/opentype/SIL/jetbrainsmono-otf/JetBrainsMono-Regular.otf',
    '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Regular.ttf'
  ].filter(Boolean);
  for (const candidate of candidates) {
    try { await access(candidate); return candidate; } catch { /* continue */ }
  }
  const downloaded = resolve(here, 'data/JetBrainsMono-VF.ttf');
  try {
    await access(downloaded);
    return downloaded;
  } catch { /* download below */ }
  try {
    const response = await fetch('https://raw.githubusercontent.com/google/fonts/main/ofl/jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    await mkdir(dirname(downloaded), { recursive: true });
    await writeFile(downloaded, Buffer.from(await response.arrayBuffer()));
    return downloaded;
  } catch (error) {
    console.warn(`Could not obtain JetBrains Mono (${error.message}); using an installed monospace font fallback for local rendering.`);
    const fallback = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf';
    await access(fallback);
    return fallback;
  }
}

const sourceFontPath = await fontPath();
const sourceFont = await readFile(sourceFontPath);
async function subsetBuffer(textContent) {
  const chars = [...new Set((textContent || ' ').replace(/\s+/g, ' '))].sort().join('') || ' ';
  if (subsetFont) {
    if (fontSubsetCache.has(chars)) return fontSubsetCache.get(chars);
    const result = Buffer.from(await subsetFont(sourceFont, chars, { targetFormat: 'woff2', noHinting: true }));
    fontSubsetCache.set(chars, result);
    return result;
  }
  // Lightweight single-file fallback for offline previews. With the pinned
  // subset-font dependency installed, the exact per-card subset above is used.
  const fallbackKey = '__offline_ascii_subset__';
  if (fontSubsetCache.has(fallbackKey)) return fontSubsetCache.get(fallbackKey);
  const tmp = await import('node:fs/promises');
  const tmpPath = join(os.tmpdir(), `profile-font-${process.pid}.woff2`);
  const fallbackChars = String.fromCharCode(...Array.from({ length: 95 }, (_, index) => index + 32)) + '—·';
  const result = spawnSync('pyftsubset', [sourceFontPath, `--text=${fallbackChars}`, '--flavor=woff2', `--output-file=${tmpPath}`, '--no-hinting', '--no-layout-closure', '--layout-features='], { encoding: 'utf8', timeout: 30000 });
  if (result.status === 0) {
    const buffer = await readFile(tmpPath);
    await tmp.rm(tmpPath, { force: true });
    fontSubsetCache.set(fallbackKey, buffer);
    return buffer;
  }
  console.warn(`Font subsetting fallback failed: ${result.stderr || result.error?.message || 'pyftsubset unavailable'}`);
  fontSubsetCache.set(fallbackKey, sourceFont);
  return sourceFont;
}
async function embedSubsetFont(svg) {
  const visibleText = [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)]
    .map((match) => match[1].replace(/<[^>]+>/g, '').replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&apos;', "'"))
    .join(' ');
  const font = await subsetBuffer(visibleText);
  const css = `@font-face{font-family:'JetBrains Mono';src:url(data:font/woff2;base64,${font.toString('base64')}) format('woff2');font-style:normal;font-weight:100 900;font-display:block}`;
  return svg.replace('</style>', `${css}\n</style>`);
}

async function sampleData() {
  const today = new Date();
  const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 364);
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  const rng = seeded(20261215);
  const days = [];
  for (let i = 0; i < 371; i += 1) {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() + i);
    if (date > end) break;
    const weekday = date.getUTCDay();
    const chance = weekday === 0 || weekday === 6 ? .42 : .72;
    const count = rng() < chance ? 1 + Math.floor(rng() * 8) : 0;
    days.push({ date: date.toISOString().slice(0, 10), weekday, contributionCount: count });
  }
  const weeks = [];
  for (let i = 0; i < days.length; i += 7) weeks.push({ contributionDays: days.slice(i, i + 7) });
  const active = new Set(days.filter((day) => day.contributionCount > 0).map((day) => day.date));
  let longest = { count: 0, start: null, end: null }, run = null;
  for (const day of days) {
    if (day.contributionCount) {
      if (!run) run = { count: 0, start: day.date, end: day.date };
      run.count += 1; run.end = day.date;
      if (run.count > longest.count) longest = { ...run };
    } else run = null;
  }
  let current = { count: 0, start: null, end: null };
  let cursor = new Date(end);
  if (!active.has(cursor.toISOString().slice(0, 10))) cursor.setUTCDate(cursor.getUTCDate() - 1);
  current.end = active.has(cursor.toISOString().slice(0, 10)) ? cursor.toISOString().slice(0, 10) : null;
  while (active.has(cursor.toISOString().slice(0, 10))) {
    current.count += 1; current.start = cursor.toISOString().slice(0, 10); cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  const total = days.reduce((sum, day) => sum + day.contributionCount, 0);
  return {
    source: 'sample', login: config.githubUsername, followers: config.sampleData.metrics.followers,
    metrics: config.sampleData.metrics,
    contributions: { total, weeks, days, currentStreak: current, longestStreak: longest },
    languages: config.sampleData.languages.map((item) => ({ ...item, size: item.percent }))
  };
}

async function getData() {
  try {
    const data = JSON.parse(await readFile(dataPath, 'utf8'));
    if (data.source === 'github-graphql') return { ...data, sample: false };
  } catch { /* no fetched data */ }
  return { ...(await sampleData()), sample: true };
}

function faceFallback() {
  const cells = [];
  for (let y = 0; y < 40; y += 1) {
    for (let x = 0; x < 40; x += 1) {
      const dx = (x - 19.5) / 1.0, dy = (y - 17) / 1.0;
      const face = (dx * dx) / 92 + (dy * dy) / 165 < 1 && y > 5 && y < 32;
      const hair = y > 4 && y < 15 && x > 9 && x < 31 && (y < 10 || x < 13 || x > 27);
      const body = y >= 29 && y < 40 && x > 5 && x < 35 && ((x - 20) ** 2 / 210 + (y - 32) ** 2 / 130 < 1);
      let level = 0;
      if (hair) level = 7;
      else if (face || body) level = y < 14 ? 4 : 2 + ((x + y) % 4);
      if ((y === 20 && (x === 15 || x === 24)) || (y === 25 && x >= 17 && x <= 22)) level = 7;
      cells.push({ x, y, level });
    }
  }
  return cells;
}

async function photoCells() {
  const configuredPath = resolve(root, config.photo || 'profile/assets/photo.jpg');
  try {
    let imageSource = configuredPath;
    try {
      await access(configuredPath);
    } catch {
      if (!config.photoUrl) throw new Error('No local avatar or photoUrl is configured.');
      const response = await fetch(config.photoUrl, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error(`Avatar download failed: ${response.status}`);
      imageSource = Buffer.from(await response.arrayBuffer());
    }
    const { data, info } = await sharp(imageSource)
      .resize(40, 40, { fit: 'cover', position: 'attention' })
      .removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const at = (x, y) => {
      const i = (y * info.width + x) * info.channels;
      return [data[i], data[i + 1], data[i + 2]];
    };
    const corners = [at(0, 0), at(39, 0), at(0, 39), at(39, 39)];
    const bg = [0, 1, 2].map((channel) => corners.reduce((sum, rgb) => sum + rgb[channel], 0) / corners.length);
    const cells = [];
    for (let y = 0; y < 40; y += 1) {
      for (let x = 0; x < 40; x += 1) {
        const rgb = at(x, y);
        const distance = Math.sqrt(rgb.reduce((sum, value, channel) => sum + (value - bg[channel]) ** 2, 0));
        const luma = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
        const level = distance < 24 ? 0 : Math.max(1, Math.min(7, Math.round(1 + (1 - luma / 255) * 6)));
        cells.push({ x, y, level });
      }
    }
    return { cells, isPhoto: true };
  } catch {
    return { cells: faceFallback(), isPhoto: false };
  }
}

function interpolatePalette(stops, count) {
  const result = [];
  for (let i = 0; i < count; i += 1) {
    const p = i / (count - 1) * (stops.length - 1);
    const left = Math.floor(p), right = Math.min(stops.length - 1, left + 1), t = p - left;
    const a = stops[left].match(/[\da-f]{2}/gi).map((v) => parseInt(v, 16));
    const b = stops[right].match(/[\da-f]{2}/gi).map((v) => parseInt(v, 16));
    result.push('#' + a.map((v, j) => Math.round(v + (b[j] - v) * t).toString(16).padStart(2, '0')).join(''));
  }
  return result;
}

const pixelFont = {
  A: ['01110','10001','10001','11111','10001','10001','10001'], B: ['11110','10001','10001','11110','10001','10001','11110'],
  C: ['01111','10000','10000','10000','10000','10000','01111'], D: ['11110','10001','10001','10001','10001','10001','11110'],
  E: ['11111','10000','10000','11110','10000','10000','11111'], F: ['11111','10000','10000','11110','10000','10000','10000'],
  G: ['01111','10000','10000','10111','10001','10001','01111'], H: ['10001','10001','10001','11111','10001','10001','10001'],
  I: ['11111','00100','00100','00100','00100','00100','11111'], J: ['00111','00010','00010','00010','10010','10010','01100'],
  K: ['10001','10010','10100','11000','10100','10010','10001'], L: ['10000','10000','10000','10000','10000','10000','11111'],
  M: ['10001','11011','10101','10101','10001','10001','10001'], N: ['10001','11001','10101','10011','10001','10001','10001'],
  O: ['01110','10001','10001','10001','10001','10001','01110'], P: ['11110','10001','10001','11110','10000','10000','10000'],
  Q: ['01110','10001','10001','10001','10101','10010','01101'], R: ['11110','10001','10001','11110','10100','10010','10001'],
  S: ['01111','10000','10000','01110','00001','00001','11110'], T: ['11111','00100','00100','00100','00100','00100','00100'],
  U: ['10001','10001','10001','10001','10001','10001','01110'], V: ['10001','10001','10001','10001','10001','01010','00100'],
  W: ['10001','10001','10001','10101','10101','10101','01010'], X: ['10001','10001','01010','00100','01010','10001','10001'],
  Y: ['10001','10001','01010','00100','00100','00100','00100'], Z: ['11111','00001','00010','00100','01000','10000','11111'],
  ' ': ['00000','00000','00000','00000','00000','00000','00000']
};

function sampleLabel(p, x, y, value = 'SAMPLE DATA') {
  if (!p.sample) return '';
  return `<g>${roundedRect(x, y - 14, 115, 22, p.theme === 'dark' ? '#2A1012' : '#F7D9D3', 6)}${text(x + 9, y + 1, value, 'small muted')}</g>`;
}

function drawHeader(theme, face, username) {
  const p = themes[theme], facePalette = [p.empty, ...interpolatePalette(p.squares, 7)];
  const photoX = 48, photoY = 22, step = 9.25, cell = 7.7;
  const faceRects = face.cells.map(({ x, y, level }, index) => {
    const darkLevel = theme === 'dark' ? 8 - level : level;
    const fill = level === 0 ? p.bg : facePalette[Math.max(1, Math.min(7, darkLevel))];
    return `<rect class="pixel" style="--delay:${(index % 160) * .007}s" x="${photoX + x * step}" y="${photoY + y * step}" width="${cell}" height="${cell}" rx="2.1" fill="${fill}"/>`;
  }).join('');
  const name = (config.name || 'DAMAR').toUpperCase().slice(0, 8);
  const tile = 12, gap = 3, nameX = 536, nameY = 104;
  const namePattern = [];
  [...name].forEach((char, ci) => {
    const rows = pixelFont[char] || pixelFont[' '];
    rows.forEach((row, ri) => [...row].forEach((bit, xi) => {
      if (bit === '1') namePattern.push({ x: ci * 6 + xi, y: ri, order: ci * 35 + ri * 5 + xi });
    }));
  });
  const graphRng = seeded(90125);
  const graph = [];
  for (let y = 0; y < 7; y += 1) {
    for (let x = 0; x < 49; x += 1) {
      const probability = graphRng();
      const fill = probability > .78 ? p.squares[Math.floor(graphRng() * p.squares.length)] : p.empty;
      graph.push(`<rect x="${nameX + x * (tile + gap)}" y="${nameY + y * (tile + gap)}" width="${tile}" height="${tile}" rx="2.2" fill="${fill}" opacity="${probability > .78 ? .72 : .66}"/>`);
    }
  }
  const nameTiles = namePattern.map((item) => `<rect class="pixel" style="--delay:${item.order * .012}s" x="${nameX + item.x * (tile + gap)}" y="${nameY + item.y * (tile + gap)}" width="${tile}" height="${tile}" rx="2.3" fill="${p.bright}"/>`).join('');
  const content = `
    ${text(50, 17, face.isPhoto ? 'PIXEL AVATAR' : 'AVATAR FETCH PENDING', 'small muted')}
    ${faceRects}
    ${text(536, 62, 'HELLO, I AM', 'kicker muted')}
    ${graph.join('')}
    ${nameTiles}
    <defs><linearGradient id="headerSweep"><stop offset="0" stop-color="${p.bg}" stop-opacity="0"/><stop offset=".5" stop-color="${p.bg}" stop-opacity=".85"/><stop offset="1" stop-color="${p.bg}" stop-opacity="0"/></linearGradient></defs>
    <rect class="sweep" x="510" y="92" width="700" height="125" fill="url(#headerSweep)" opacity=".45"/>
    ${text(536, 280, config.role, 'body')}
    ${text(536, 316, `LOCATION / ${config.location}`, 'label muted')}
    ${text(536, 363, username, 'small muted')}
    ${text(48, 402, 'SQUARES / SIGNAL / SOFTWARE', 'small muted')}
    ${text(1228, 402, '01 — 09', 'small muted')}`;
  return svgBase(1280, 420, p, content);
}

function drawAbout(theme) {
  const p = themes[theme];
  const rows = [...(config.about || [])].slice(0, 4).map((item, index) => {
    const y = 82 + index * 44;
    const hash = shortHash(item.message + item.date);
    const head = index === 0;
    const date = item.date || '';
    const message = item.message.length > 76 ? `${item.message.slice(0, 73)}...` : item.message;
    return `<circle cx="76" cy="${y - 5}" r="5" fill="${p.bright}" stroke="${p.bg}" stroke-width="2"/>
      ${text(100, y, hash, 'small muted')}
      ${text(176, y, message, 'body')}
      ${head ? `<text x="900" y="${y}" class="small" fill="${p.bright}">(HEAD -&gt; main)</text>` : ''}
      ${text(1100, y, date, 'small muted')}`;
  }).join('');
  const content = `${text(48, 42, '02 / ABOUT — GIT LOG', 'kicker')}
    ${text(1120, 42, 'NEWEST FIRST', 'small muted')}
    <path d="M76 60 V228" stroke="${p.bright}" stroke-width="2" stroke-linecap="round" stroke-dasharray="3 6"/>
    ${rows}
    ${text(48, 246, 'A running log of what I am working on, learning, and building.', 'small muted')}`;
  return svgBase(1280, 270, p, content);
}

function drawStack(theme) {
  const p = themes[theme];
  const items = (config.stack || []).slice(0, 16);
  const colW = 140, gap = 12, left = 48, top = 70, tileH = 64;
  const cards = items.map((item, index) => {
    const col = index % 8, row = Math.floor(index / 8);
    const x = left + col * (colW + gap), y = top + row * (tileH + 13);
    const delay = (index * .12).toFixed(2);
    return `<g class="flip" style="--delay:${delay}s">
      ${roundedRect(x, y, colW, tileH, p.bg, 10, `stroke="${p.border}" stroke-width="1.5"`)}
      ${simpleLogo(item.icon, x + 14, y + 16, 27, p.bright)}
      ${text(x + 52, y + 38, item.name, 'label', 12)}
    </g>`;
  }).join('');
  const content = `${text(48, 42, '03 / STACK', 'kicker')}${text(1148, 42, `${items.length} TOOLS`, 'small muted')}${cards}`;
  return svgBase(1280, 230, p, content);
}

function formatNumber(value) { return new Intl.NumberFormat('en').format(Number(value || 0)); }
function drawStats(theme, data) {
  const p = themes[theme], values = [
    ['COMMITS', data.metrics.commits], ['PULL REQUESTS', data.metrics.pullRequests],
    ['ISSUES', data.metrics.issues], ['STARS', data.metrics.stars], ['REPOS', data.metrics.repositories]
  ];
  const max = Math.max(1, ...values.map((item) => Number(item[1] || 0)));
  const blocks = values.map(([label, value], index) => {
    const x = 74 + index * 111;
    const height = Math.max(1, Math.round(Math.log1p(Number(value || 0)) / Math.log1p(max) * 7));
    const baseY = 191;
    const tower = Array.from({ length: height }, (_, layer) => {
      const y = baseY - (layer + 1) * 14;
      const fill = p.squares[Math.min(p.squares.length - 1, Math.floor(layer / Math.max(1, height) * p.squares.length))];
      return `<rect class="drop" style="--delay:${(index * .15 + layer * .05).toFixed(2)}s" x="${x}" y="${y}" width="42" height="10" rx="2" fill="${fill}"/>`;
    }).join('');
    return `${tower}${text(x - 4, baseY - height * 14 - 8, formatNumber(value), 'body')}${text(x - 10, 215, label, 'small muted')}`;
  }).join('');
  const followers = `FOLLOWERS: ${formatNumber(data.followers || 0)}`;
  const content = `${text(34, 35, '04 / GITHUB STATS', 'kicker')}${text(34, 57, followers, 'small muted')}${data.sample ? sampleLabel({ sample: true, theme }, 485, 57) : ''}${blocks}`;
  return svgBase(630, 245, p, content);
}

function distributePercentages(languages) {
  const list = (languages || []).filter((item) => Number(item.percent) > 0).slice(0, 5);
  if (!list.length) return [{ name: 'No language data', percent: 100, color: '#8B6F68' }];
  const total = list.reduce((sum, item) => sum + Number(item.percent), 0) || 100;
  const raw = list.map((item) => ({ ...item, exact: Number(item.percent) / total * 100 }));
  raw.forEach((item) => { item.cells = Math.floor(item.exact); item.remainder = item.exact - item.cells; });
  let leftover = 100 - raw.reduce((sum, item) => sum + item.cells, 0);
  [...raw].sort((a, b) => b.remainder - a.remainder).slice(0, leftover).forEach((item) => { item.cells += 1; });
  return raw;
}

function drawLanguages(theme, data) {
  const p = themes[theme], languages = distributePercentages(data.languages);
  const cells = [];
  let idx = 0;
  for (const lang of languages) for (let i = 0; i < lang.cells; i += 1) cells.push({ ...lang, i: idx++ });
  while (cells.length < 100) cells.push({ name: 'Other', color: p.empty, cells: 0, i: cells.length });
  const cellSize = 10, gap = 3, x0 = 34, y0 = 72;
  const grid = cells.slice(0, 100).map((item, i) => {
    const x = x0 + (i % 10) * (cellSize + gap), y = y0 + Math.floor(i / 10) * (cellSize + gap);
    return `<rect class="pixel" style="--delay:${(i * .012).toFixed(3)}s" x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="2" fill="${item.color || p.bright}"/>`;
  }).join('');
  const legend = languages.slice(0, 5).map((lang, i) => {
    const x = 210 + (i % 2) * 190, y = 94 + Math.floor(i / 2) * 38;
    return `${roundedRect(x, y - 11, 10, 10, lang.color || p.bright, 2)}${text(x + 18, y, `${lang.name}  ${Math.round(lang.exact)}%`, 'small')}`;
  }).join('');
  const content = `${text(34, 35, '05 / LANGUAGES', 'kicker')}${data.sample ? sampleLabel({ sample: true, theme }, 485, 57) : ''}${grid}${legend}${text(210, 217, '100 squares · 1% each', 'small muted')}`;
  return svgBase(630, 245, p, content);
}

function drawStreak(theme, data) {
  const p = themes[theme];
  const days = data.contributions.days || [];
  const weeks = data.contributions.weeks?.length ? data.contributions.weeks : (() => {
    const result = [];
    for (let i = 0; i < days.length; i += 7) result.push({ contributionDays: days.slice(i, i + 7) });
    return result;
  })();
  const longest = data.contributions.longestStreak || { start: null, end: null, count: 0 };
  const dayList = weeks.flatMap((week) => week.contributionDays || []);
  const weekCount = Math.min(53, weeks.length);
  const size = 9, gap = 4, x0 = 48, y0 = 86;
  const intensity = (count) => count === 0 ? p.empty : p.squares[Math.min(p.squares.length - 1, Math.max(0, Math.ceil(Math.log2(count + 1)) - 1))];
  const boxes = dayList.map((day, index) => {
    const col = Math.floor(index / 7), row = index % 7;
    if (col >= weekCount) return '';
    const onStreak = longest.start && day.date >= longest.start && day.date <= longest.end;
    const delay = (index * .0012).toFixed(3);
    return `<rect class="pixel" style="--delay:${delay}s" x="${x0 + col * (size + gap)}" y="${y0 + row * (size + gap)}" width="${size}" height="${size}" rx="2" fill="${onStreak ? p.bright : intensity(day.contributionCount)}" stroke="${onStreak ? p.text : 'none'}" stroke-width="${onStreak ? .7 : 0}"/>`;
  }).join('');
  const current = data.contributions.currentStreak || { count: 0, start: null, end: null };
  const total = data.contributions.total ?? data.contributions.days?.reduce((sum, day) => sum + day.contributionCount, 0) ?? 0;
  const infoX = 850;
  const content = `${text(48, 42, '06 / CONTRIBUTION STREAK', 'kicker')}${data.sample ? sampleLabel({ sample: true, theme }, 1090, 43) : ''}${boxes}
    ${text(48, 67, `${fmtDate(days[0]?.date)}  to  ${fmtDate(days.at(-1)?.date)}`, 'small muted')}
    ${text(infoX, 100, formatNumber(total), 'body', 33)}${text(infoX, 122, 'TOTAL CONTRIBUTIONS', 'small muted')}
    ${text(infoX, 167, `${current.count} days`, 'body', 25)}${text(infoX, 189, 'CURRENT STREAK', 'small muted')}
    ${text(infoX, 227, `${longest.count || 0} days`, 'body', 25)}${text(infoX, 249, 'LONGEST STREAK', 'small muted')}
    ${text(48, 214, `Longest: ${fmtDate(longest.start)} — ${fmtDate(longest.end)}`, 'small muted')}
    ${text(48, 245, `Current: ${fmtDate(current.start)} — ${fmtDate(current.end)}`, 'small muted')}`;
  return svgBase(1280, 270, p, content);
}

function drawProjectHeading(theme) {
  const p = themes[theme];
  const content = `${text(48, 44, '07 / SELECTED PROJECTS', 'kicker')}${text(48, 76, 'A few things I have been working on.', 'body muted')}${text(1074, 62, '03 VERIFIED + MORE', 'small muted')}`;
  return svgBase(1280, 100, p, content);
}

const languageColors = {
  JavaScript: '#E9B949', PHP: '#777BB4', Java: '#E76F51', HTML: '#E66A3B', CSS: '#5A8DEE',
  TypeScript: '#3178C6', Python: '#3572A5', C: '#555555', 'C++': '#F34B7D', Other: '#8B6F68'
};
function drawProject(theme, project, index) {
  const p = themes[theme], languageColor = languageColors[project.language] || '#8B6F68';
  const tags = (project.tags || []).slice(0, 3).map((tag, i) => {
    const x = 36 + i * 118;
    return `${roundedRect(x, 137, Math.max(76, tag.length * 8 + 22), 20, theme === 'dark' ? '#271315' : '#F8E3DE', 5)}${text(x + 10, 151, tag, 'small muted')}`;
  }).join('');
  const desc = project.description || 'A small project I have been building.';
  const content = `${text(36, 47, project.name || `Project ${index + 1}`, 'body')}
    ${text(36, 78, desc.slice(0, 82), 'small muted')}
    <circle cx="42" cy="111" r="5" fill="${languageColor}"/>${text(55, 115, project.language || 'Other', 'small')}
    ${tags}${text(592, 30, String(index + 1).padStart(2, '0'), 'small muted')}`;
  return svgBase(630, 180, p, content);
}

function drawLink(theme, link, index) {
  const p = themes[theme];
  const label = link.label || ['Instagram', 'GitHub', 'LinkedIn', 'Email'][index];
  const icon = link.icon === 'mail' ? 'mail' : link.icon;
  const iconMarkup = icon === 'mail'
    ? `<g transform="translate(28 31)" fill="none" stroke="${p.bright}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="2" width="28" height="21" rx="4"/><path d="M3 5l12 9L27 5"/></g>`
    : simpleLogo(icon, 27, 29, 28, p.bright);
  const content = `${iconMarkup}${text(72, 53, label, 'body')}${text(72, 73, 'OPEN LINK', 'small muted')}`;
  return svgBase(290, 100, p, content);
}

function drawFooter(theme) {
  const p = themes[theme];
  const cols = Array.from({ length: 76 }, (_, i) => `<rect class="pixel" style="--delay:${(i * .018).toFixed(2)}s" x="${48 + i * 15}" y="70" width="10" height="10" rx="2" fill="${p.squares[i % p.squares.length]}"/>`).join('');
  const content = `${text(48, 38, '$ git push origin main', 'body')}${cols}${text(48, 108, 'Everything up-to-date', 'small muted')}${text(1140, 108, 'END OF LOG', 'small muted')}`;
  return svgBase(1280, 130, p, content);
}

async function writeCard(name, theme, svg) {
  const finalSvg = await embedSubsetFont(svg);
  const path = resolve(cardsDir, `${name}-${theme}.svg`);
  await writeFile(path, `${finalSvg}\n`);
  // sharp parses and rasterizes each generated SVG; malformed SVGs fail the build.
  await sharp(Buffer.from(finalSvg)).resize({ width: 320 }).png().toBuffer();
  return path;
}

function picture(name, alt, width = '100%') {
  const light = `profile/cards/${name}-light.svg`;
  const dark = `profile/cards/${name}-dark.svg`;
  return `<picture>\n  <source media="(prefers-color-scheme: dark)" srcset="${dark}">\n  <img src="${light}" alt="${esc(alt)}" width="${width}">\n</picture>`;
}

function buildReadme() {
  const username = config.githubUsername || 'YOUR_GITHUB_USERNAME';
  const projectLinks = (config.projects || []).slice(0, 4).map((project, i) => {
    const url = project.url || `https://github.com/${username}/${project.slug || ''}`;
    return `<td width="49%"><a href="${esc(url)}">${picture(`project-${i + 1}`, `${project.name}: ${project.description}`, '100%')}</a></td>`;
  });
  const linkCards = (config.links || []).slice(0, 4).map((link, i) => {
    return `<a style="display:inline-block;width:23%;margin:0 .6%" href="${esc(link.url || '#')}">${picture(`link-${i + 1}`, `${link.label} link`, '100%')}</a>`;
  });
  return `<!-- Generated by profile/render.mjs. Edit profile/config.json, then run npm run build. -->
<p align="center">
${picture('header', `${config.fullName} — ${config.role}, based in ${config.location}. Pixel portrait and square-grid name.`, '100%')}
</p>

<p align="center">
${picture('about', 'Git log style about panel with four recent commit messages.', '100%')}
</p>

<p align="center">
${picture('stack', 'Tools and technologies shown as a row of animated square logo tiles.', '100%')}
</p>

<table align="center" width="100%"><tr>
<td width="49%">${picture('stats', 'GitHub activity statistics: commits, pull requests, issues, stars and repositories.', '100%')}</td>
<td width="49%">${picture('languages', 'Programming language breakdown shown as one hundred one-percent squares.', '100%')}</td>
</tr></table>

<p align="center">
${picture('streak', 'Full-year contribution calendar with current and longest streak information.', '100%')}
</p>

<p align="center">
${picture('projects-heading', 'Selected projects heading card.', '100%')}
</p>

<table align="center" width="100%"><tr>${projectLinks.slice(0, 2).join('\n')}</tr><tr>${projectLinks.slice(2, 4).join('\n')}</tr></table>

<p align="center">
${linkCards.join('\n')}
</p>
${config.website ? `<p align="center">🌐 <a href="${esc(config.website)}">Portfolio Website</a></p>` : ''}

<p align="center">
${picture('footer', 'Terminal-style footer with git push origin main and Everything up-to-date.', '100%')}
</p>
`;
}

async function writePreview() {
  const html = `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GitHub Profile FaramDox — Preview</title>
<style>
:root{color-scheme:light dark;font-family:Inter,system-ui,sans-serif}*{box-sizing:border-box}body{margin:0;padding:28px;background:#eee7e3;color:#241516}body[data-theme="dark"]{background:#090506;color:#f8eeeb}.toolbar{max-width:1280px;margin:0 auto 20px;display:flex;gap:10px;align-items:center;justify-content:space-between}.toolbar button{border:1px solid #a98f8b;background:transparent;border-radius:999px;padding:9px 16px;cursor:pointer;color:inherit}.frame{max-width:1280px;margin:auto;background:#fff;padding:12px;border-radius:18px;box-shadow:0 12px 40px #0002}.frame img{display:block;width:100%;height:auto}.pair{display:grid;grid-template-columns:49% 49%;justify-content:space-between;gap:2%;margin:10px 0}.projects{display:grid;grid-template-columns:49% 49%;justify-content:space-between;gap:12px 2%;margin:10px 0}.links{display:grid;grid-template-columns:repeat(4,23%);justify-content:space-between;gap:1%;margin:10px 0}.links img{width:100%}.site{text-align:center;font-size:14px;margin:8px 0 14px}.site a{color:inherit}.caption{font-size:12px;color:#856e69;margin:14px 0 5px}@media(max-width:700px){body{padding:10px}.pair,.projects{grid-template-columns:1fr}.links{grid-template-columns:repeat(2,49%)}}
</style></head><body data-theme="light"><div class="toolbar"><div><strong>Preview README — FaramDox</strong><div class="caption">Lebar referensi 1280px · pratinjau tema terang dan gelap</div></div><div><button data-theme-button="light">Terang</button> <button data-theme-button="dark">Gelap</button></div></div><main class="frame">
<img data-card="header" src="../profile/cards/header-light.svg" alt="Header card"><img data-card="about" src="../profile/cards/about-light.svg" alt="About card"><img data-card="stack" src="../profile/cards/stack-light.svg" alt="Stack card"><div class="pair"><img data-card="stats" src="../profile/cards/stats-light.svg" alt="Statistics card"><img data-card="languages" src="../profile/cards/languages-light.svg" alt="Languages card"></div><img data-card="streak" src="../profile/cards/streak-light.svg" alt="Streak card"><img data-card="projects-heading" src="../profile/cards/projects-heading-light.svg" alt="Projects heading"><div class="projects">${(config.projects || []).slice(0, 4).map((project, i) => `<img data-card="project-${i + 1}" src="../profile/cards/project-${i + 1}-light.svg" alt="${esc(project.name)} project">`).join('')}</div><div class="links">${(config.links || []).slice(0, 4).map((link, i) => `<img data-card="link-${i + 1}" src="../profile/cards/link-${i + 1}-light.svg" alt="${esc(link.label)} link">`).join('')}</div>${config.website ? `<p class="site">🌐 <a href="${esc(config.website)}">Portfolio Website</a></p>` : ''}<img data-card="footer" src="../profile/cards/footer-light.svg" alt="Footer card"></main>
<script>document.querySelectorAll('[data-theme-button]').forEach(button=>button.addEventListener('click',()=>{const theme=button.dataset.themeButton;document.body.dataset.theme=theme;document.querySelectorAll('[data-card]').forEach(img=>{img.src=img.src.replace(/-(light|dark)\\.svg$/, '-' + theme + '.svg');});}));</script></body></html>`;
  await writeFile(resolve(previewDir, 'index.html'), html);

  // Keep a self-contained preview in sync with the generated SVGs.
  let standaloneHtml = html;
  const previewCards = [
    'header', 'about', 'stack', 'stats', 'languages', 'streak', 'projects-heading',
    ...(config.projects || []).slice(0, 4).map((_, index) => `project-${index + 1}`),
    ...(config.links || []).slice(0, 4).map((_, index) => `link-${index + 1}`),
    'footer'
  ];
  for (const card of previewCards) {
    const light = (await readFile(resolve(cardsDir, `${card}-light.svg`))).toString('base64');
    const dark = (await readFile(resolve(cardsDir, `${card}-dark.svg`))).toString('base64');
    const lightUri = `data:image/svg+xml;base64,${light}`;
    const darkUri = `data:image/svg+xml;base64,${dark}`;
    const pattern = new RegExp(`<img data-card="${card}" src="\\.\\./profile/cards/${card}-light\\.svg" alt="([^"]*)">`);
    standaloneHtml = standaloneHtml.replace(pattern, (_match, alt) =>
      `<img data-card="${card}" src="${lightUri}" data-light="${lightUri}" data-dark="${darkUri}" alt="${alt}">`
    );
  }
  standaloneHtml = standaloneHtml.replace(/<script>[\s\S]*?<\/script>/,
    `<script>document.querySelectorAll('[data-theme-button]').forEach(button=>button.addEventListener('click',()=>{const theme=button.dataset.themeButton;document.body.dataset.theme=theme;document.querySelectorAll('[data-card]').forEach(img=>{img.src=img.dataset[theme];});}));</script>`
  );
  await writeFile(resolve(previewDir, 'standalone.html'), standaloneHtml);
}

await mkdir(cardsDir, { recursive: true });
const data = await getData();
const username = `@${config.githubUsername || 'YOUR_GITHUB_USERNAME'}`;
const face = await photoCells();
const cardBuilders = [
  ['header', (theme) => drawHeader(theme, face, username)],
  ['about', (theme) => drawAbout(theme)],
  ['stack', (theme) => drawStack(theme)],
  ['stats', (theme) => drawStats(theme, data)],
  ['languages', (theme) => drawLanguages(theme, data)],
  ['streak', (theme) => drawStreak(theme, data)],
  ['projects-heading', (theme) => drawProjectHeading(theme)],
  ...((config.projects || []).slice(0, 4).map((project, i) => [`project-${i + 1}`, (theme) => drawProject(theme, project, i)])),
  ...((config.links || []).slice(0, 4).map((link, i) => [`link-${i + 1}`, (theme) => drawLink(theme, link, i)])),
  ['footer', (theme) => drawFooter(theme)]
];

const generated = [];
for (const [name, build] of cardBuilders) {
  for (const theme of ['light', 'dark']) {
    const started = Date.now();
    generated.push(await writeCard(name, theme, build(theme)));
    console.log(`  ✓ ${name}-${theme}.svg (${Date.now() - started} ms)`);
  }
}
await writeFile(resolve(root, 'README.md'), buildReadme());
await writePreview();

console.log(`Rendered ${generated.length} SVG cards (${cardBuilders.length} cards × light/dark).`);
console.log(`Data source: ${data.sample ? 'sample (cards are labelled)' : 'GitHub GraphQL'}.`);
console.log(`Photo: ${face.isPhoto ? 'profile photo detected' : 'placeholder portrait; add your photo at ' + config.photo}.`);
console.log(`README.md and preview/index.html updated.`);
console.log('Every SVG was parsed and rasterized by sharp.');
