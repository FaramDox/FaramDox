// Draws every card twice (light + dark) into profile/cards/ and writes README.md.
// Everything is made of squares. Animation = CSS keyframes inside each SVG only.
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';
import * as SI from 'simple-icons';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const OUT = path.join(HERE, 'cards');

const n = v => +(+v).toFixed(2);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sha = s => createHash('sha1').update(s).digest('hex');
const ADV = 0.6; // JetBrains Mono advance = 0.6 em
const rng = a => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const fmtDate = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const fmtMonth = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
function wrap(s, max) {
  const lines = []; let cur = '';
  for (const w of String(s).split(/\s+/)) {
    if (!cur) cur = w; else if ((cur + ' ' + w).length <= max) cur += ' ' + w; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

/* ───────────────────────── themes ───────────────────────── */
const THEMES = {
  light: { name: 'light', bg: '#FBF3EC', border: '#EAD3CC', text: '#1E0B0C', muted: '#7A5E5A', accent: '#E1141A', outline: '#1E0B0C',
    lv: ['#F1E2DD', '#F7C6BF', '#F08A80', '#E1141A', '#9A0B10'] },
  dark: { name: 'dark', bg: '#140A0B', border: '#2E1A1C', text: '#FBF3EC', muted: '#A98F8B', accent: '#E1141A', outline: '#FBF3EC',
    lv: ['#24100F', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E'] },
};
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const toHex = a => '#' + a.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
function shade7(t) { // 7 shades of the accent, interpolated from the 4 non-empty palette stops
  const stops = t.lv.slice(1).map(hex);
  return Array.from({ length: 7 }, (_, k) => {
    const pos = (k / 6) * 3, i = Math.min(2, Math.floor(pos)), f = pos - i;
    return toHex(stops[i].map((v, j) => v + (stops[i + 1][j] - v) * f));
  });
}

/* ───────────────────────── animation system ─────────────────────────
   Every element has its own keyframes with its start time baked into the percentages
   (no animation-delay), so the whole card builds in a ripple, holds, and clears together. */
const KF = {
  pop: { hid: 'opacity:0;transform:scale(0)', mid: 'opacity:1;transform:scale(1.3)', full: 'opacity:1;transform:scale(1)', dur: 0.4 },
  drop: { hid: 'opacity:0;transform:translateY(-70px)', full: 'opacity:1;transform:translateY(0)', dur: 0.5 },
  flip: { hid: 'opacity:0;transform:scaleX(0)', mid: 'opacity:1;transform:scaleX(1.1)', full: 'opacity:1;transform:scaleX(1)', dur: 0.5 },
  fade: { hid: 'opacity:0', full: 'opacity:1', dur: 0.6 },
  grow: { hid: 'transform:scaleY(0)', full: 'transform:scaleY(1)', dur: 1 },
};

function makeCtx(theme, P) {
  const c = { theme, P, out: [], kfs: new Map(), chars: { 400: new Set(' '), 700: new Set(' ') }, W: 0, H: 0 };
  const pc = v => +(v / P * 100).toFixed(3);
  c.anim = (type, s = 0, d = 0) => {
    const k = KF[type]; const dur = type === 'grow' ? d : k.dur;
    s = Math.round(clamp(s, 0, P * 0.78 - dur) * 10) / 10;
    const name = type + Math.round(s * 10) + (type === 'grow' ? '_' + Math.round(d * 10) : '');
    if (!c.kfs.has(name)) {
      let f = `@keyframes ${name}{0%,${pc(s)}%{${k.hid}}`;
      if (k.mid) f += `${pc(s + dur * 0.6)}%{${k.mid}}`;
      f += `${pc(s + dur)}%{${k.full}}88%{${k.full}}93%,100%{${k.hid}}}.${name}{animation:${name} ${P}s linear infinite}`;
      c.kfs.set(name, f);
    }
    return 'a ' + (type === 'grow' ? 'o ' : '') + name;
  };
  c.sweep = (s, travel) => {
    const name = 'sw' + Math.round(s * 10), dur = 2.4;
    if (!c.kfs.has(name))
      c.kfs.set(name, `@keyframes ${name}{0%,${pc(s)}%{opacity:0;transform:translateX(0)}${pc(s + 0.1)}%{opacity:1}${pc(s + dur)}%{opacity:1;transform:translateX(${travel}px)}${pc(s + dur + 0.1)}%,100%{opacity:0;transform:translateX(${travel}px)}}.${name}{animation:${name} ${P}s linear infinite}`);
    return name;
  };
  const cls = a => (a ? ` class="${c.anim(...a)}"` : '');
  c.frame = (W, H) => {
    c.W = W; c.H = H;
    c.out.push(`<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="8" fill="${theme.bg}" stroke="${theme.border}"/>`);
  };
  c.rect = (x, y, w, h, o = {}) => {
    c.out.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"${o.rx ? ` rx="${o.rx}"` : ''} fill="${o.fill || 'none'}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw || 1}"` : ''}${o.op != null ? ` opacity="${o.op}"` : ''}${o.extra || ''}${cls(o.a)}/>`);
  };
  c.text = (x, y, s, o = {}) => {
    const w = o.w || 400; s = String(s);
    for (const ch of s) c.chars[w].add(ch);
    c.out.push(`<text x="${n(x)}" y="${n(y)}" font-size="${o.size || 22}"${w === 700 ? ' font-weight="700"' : ''} fill="${o.fill || theme.text}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}${cls(o.a)}>${esc(s)}</text>`);
  };
  c.prompt = (x, y, cmd, size = 28, a) => {
    c.text(x, y, '$', { size, w: 700, fill: theme.accent, a });
    c.text(x + size * ADV * 2, y, cmd, { size, w: 700, a });
  };
  c.open = a => c.out.push(`<g${cls(a)}>`);
  c.close = () => c.out.push('</g>');
  c.sampleTag = (sample) => {
    if (!sample) return;
    c.text(c.W - 40, 44, 'Sample data', { size: 18, fill: theme.muted, anchor: 'end' });
    c.rect(c.W - 40 - 11 * 18 * ADV - 20, 31, 11, 11, { fill: theme.lv[2] });
  };
  return c;
}

/* ───────────────────────── fonts ───────────────────────── */
const FONT_FILES = { 400: 'JetBrainsMono-Regular.ttf', 700: 'JetBrainsMono-Bold.ttf' };
const fontBuf = {}; const fontCache = new Map();
async function subset(w, chars) {
  const text = [...chars].sort().join('');
  const key = w + text;
  if (!fontCache.has(key)) {
    fontBuf[w] ??= await readFile(path.join(HERE, 'assets/fonts', FONT_FILES[w]));
    fontCache.set(key, (await subsetFont(fontBuf[w], text, { targetFormat: 'woff2' })).toString('base64'));
  }
  return fontCache.get(key);
}
async function finish(c, title) {
  let css = '';
  for (const w of [400, 700]) {
    if (c.chars[w].size > 1) css += `@font-face{font-family:JB;font-weight:${w};src:url(data:font/woff2;base64,${await subset(w, c.chars[w])}) format('woff2')}`;
  }
  css += `text{font-family:JB,'JetBrains Mono',ui-monospace,monospace}.a{transform-box:fill-box;transform-origin:center}.o{transform-origin:50% 0}`;
  css += [...c.kfs.values()].join('');
  css += '@media (prefers-reduced-motion:reduce){*{animation:none!important}}';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${c.W} ${c.H}" width="${c.W}" height="${c.H}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title><style>${css}</style>${c.out.join('')}</svg>\n`;
}

/* ───────────────────────── icons ───────────────────────── */
const VENDORED = JSON.parse(await readFile(path.join(HERE, 'assets/icons.json'), 'utf8')); // monochrome logo paths (24x24), same data as simple-icons
const ICONS = new Map(Object.values(SI).filter(v => v && typeof v === 'object' && v.slug && v.path).map(v => [v.slug, v]));
const LINE = {
  code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>',
  flowchart: '<rect x="3" y="3" width="8" height="5" rx="1"/><path d="M7 8v4h10v3"/><rect x="13" y="15" width="8" height="6" rx="1"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  linkedin: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 10v7M8 7v.01M12 17v-7M12 13a3 3 0 0 1 6 0v4"/>',
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5v.01"/>',
};
function icon(c, specs, x, y, size, color) {
  for (const s of [].concat(specs)) {
    if (s.startsWith('line:')) {
      const l = LINE[s.slice(5)];
      if (l) { c.out.push(`<g transform="translate(${n(x)} ${n(y)}) scale(${n(size / 24)})" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${l}</g>`); return; }
    } else if (VENDORED[s]) { // fit the logo's bounding box into a size x size square and centre it, so every logo has the same visual size
      const { d, b } = VENDORED[s], k = size / Math.max(b[2], b[3]);
      c.out.push(`<path transform="translate(${n(x + size / 2 - (b[0] + b[2] / 2) * k)} ${n(y + size / 2 - (b[1] + b[3] / 2) * k)}) scale(${n(k)})" fill="${color}"${s === 'canva' ? ' fill-rule="evenodd"' : ''} d="${d}"/>`); return;
    } else if (ICONS.has(s)) {
      c.out.push(`<path transform="translate(${n(x)} ${n(y)}) scale(${n(size / 24)})" fill="${color}" d="${ICONS.get(s).path}"/>`); return;
    }
  }
  icon(c, 'line:code', x, y, size, color);
}

/* ───────────────────────── 5x7 pixel font ───────────────────────── */
const FONT5 = Object.fromEntries(Object.entries({
  A: '01110/10001/10001/11111/10001/10001/10001', B: '11110/10001/10001/11110/10001/10001/11110',
  C: '01110/10001/10000/10000/10000/10001/01110', D: '11110/10001/10001/10001/10001/10001/11110',
  E: '11111/10000/10000/11110/10000/10000/11111', F: '11111/10000/10000/11110/10000/10000/10000',
  G: '01110/10001/10000/10111/10001/10001/01111', H: '10001/10001/10001/11111/10001/10001/10001',
  I: '01110/00100/00100/00100/00100/00100/01110', J: '00111/00010/00010/00010/00010/10010/01100',
  K: '10001/10010/10100/11000/10100/10010/10001', L: '10000/10000/10000/10000/10000/10000/11111',
  M: '10001/11011/10101/10101/10001/10001/10001', N: '10001/11001/10101/10011/10001/10001/10001',
  O: '01110/10001/10001/10001/10001/10001/01110', P: '11110/10001/10001/11110/10000/10000/10000',
  Q: '01110/10001/10001/10001/10101/10010/01101', R: '11110/10001/10001/11110/10100/10010/10001',
  S: '01111/10000/10000/01110/00001/00001/11110', T: '11111/00100/00100/00100/00100/00100/00100',
  U: '10001/10001/10001/10001/10001/10001/01110', V: '10001/10001/10001/10001/10001/01010/00100',
  W: '10001/10001/10001/10101/10101/11011/10001', X: '10001/10001/01010/00100/01010/10001/10001',
  Y: '10001/10001/01010/00100/00100/00100/00100', Z: '11111/00001/00010/00100/01000/10000/11111',
  0: '01110/10001/10011/10101/11001/10001/01110', 1: '00100/01100/00100/00100/00100/00100/01110',
  2: '01110/10001/00001/00010/00100/01000/11111', 3: '11110/00001/00001/01110/00001/00001/11110',
  4: '00010/00110/01010/10010/11111/00010/00010', 5: '11111/10000/11110/00001/00001/10001/01110',
  6: '00110/01000/10000/11110/10001/10001/01110', 7: '11111/00001/00010/00100/01000/01000/01000',
  8: '01110/10001/10001/01110/10001/10001/01110', 9: '01110/10001/10001/01111/00001/00010/01100',
  '-': '00000/00000/00000/11111/00000/00000/00000', '.': '00000/00000/00000/00000/00000/01100/01100',
  ' ': '00000/00000/00000/00000/00000/00000/00000',
}).map(([k, v]) => [k, v.split('/')]));

/* ───────────────────────── face (photo → 40x40 grid) ───────────────────────── */
const N = 40;
function analyse(rgb, ch) { // rgb: raw pixels, N*N*ch. Returns luminance + background mask.
  const px = i => [rgb[i * ch], rgb[i * ch + 1], rgb[i * ch + 2]];
  const lum = Array.from({ length: N * N }, (_, i) => { const [r, g, b] = px(i); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; });
  const edge = [];
  for (let k = 0; k < N; k++) edge.push(k, (N - 1) * N + k, k * N, k * N + N - 1);
  const med = j => { const v = edge.map(i => px(i)[j]).sort((a, b) => a - b); return v[v.length >> 1]; };
  const bgc = [med(0), med(1), med(2)];
  const dist = (i, j) => Math.hypot(rgb[i * ch] - rgb[j * ch], rgb[i * ch + 1] - rgb[j * ch + 1], rgb[i * ch + 2] - rgb[j * ch + 2]) / 441;
  const toBg = i => Math.hypot(...px(i).map((v, j) => v - bgc[j])) / 441;
  const bg = new Array(N * N).fill(false); const q = [];
  for (const i of edge) if (toBg(i) < 0.3 && !bg[i]) { bg[i] = true; q.push(i); }
  while (q.length) { // flood fill from the border. A step to a neighbour must be small, so a soft gradient
    const i = q.pop(), x = i % N, y = (i / N) | 0; // (studio light, vignette) is background, but a hard edge (hair, shoulder) stops it.
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const j = ny * N + nx; if (!bg[j] && dist(i, j) < 0.045 && toBg(j) < 0.3) { bg[j] = true; q.push(j); }
    }
  }
  for (let i = 0; i < N * N; i++) { // drop specks: filled squares with at most one filled neighbour (stray hairs, noise)
    if (bg[i]) continue;
    const x = i % N, y = (i / N) | 0; let k = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if ((dx || dy) && nx >= 0 && ny >= 0 && nx < N && ny < N && !bg[ny * N + nx]) k++;
    }
    if (k <= 1) bg[i] = true;
  }
  return { lum, bg };
}
function placeholder() {
  const lum = [], bg = [];
  for (let r = 0; r < N; r++) for (let col = 0; col < N; col++) {
    const u = (col + 0.5) / N * 2 - 1, v = (r + 0.5) / N * 2 - 1;
    const head = ((u / 0.46) ** 2 + ((v + 0.12) / 0.58) ** 2) <= 1;
    const neck = Math.abs(u) < 0.17 && v > 0.4 && v < 0.75;
    const body = v > 0.55 && ((u / 0.98) ** 2 + ((v - 1.3) / 0.75) ** 2) <= 1;
    let l = 0.5;
    if (head) {
      l = 0.74 - 0.12 * u;
      if (v < -0.32 + 0.08 * Math.cos(u * 3)) l = 0.22;                       // hair
      if (Math.abs(v + 0.02) < 0.05 && Math.abs(Math.abs(u) - 0.2) < 0.06) l = 0.15; // eyes
      if (Math.abs(v - 0.28) < 0.035 && Math.abs(u) < 0.14) l = 0.35;          // mouth
    } else if (neck) l = 0.6; else if (body) l = 0.4;
    lum.push(l); bg.push(!(head || neck || body));
  }
  return { lum, bg, placeholder: true };
}
async function loadFace(cfg) {
  const p = path.resolve(ROOT, cfg.photo || 'profile/photo.jpg');
  let face = null;
  try { await access(p); } catch { console.warn(`render: no photo at ${path.relative(ROOT, p)}, drawing a placeholder avatar.`); return placeholder(); }
  try {
    const { default: sharp } = await import('sharp');
    let img = sharp(p).rotate(); let pos = sharp.strategy.attention;
    const cr = cfg.photoCrop;
    if (cr) { // optional manual crop: fractions of the photo { x, y, size }
      const buf = await img.toBuffer(); const m = await sharp(buf).metadata();
      const sz = Math.round(clamp(cr.size, 0.05, 1) * Math.min(m.width, m.height));
      img = sharp(buf).extract({ left: clamp(Math.round(cr.x * m.width), 0, m.width - sz), top: clamp(Math.round(cr.y * m.height), 0, m.height - sz), width: sz, height: sz });
      pos = 'centre';
    }
    const { data, info } = await img.resize(N, N, { fit: 'cover', position: pos }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
    face = analyse(data, info.channels);
  } catch (e) { console.warn('render: could not read the photo (' + e.message + '), drawing a placeholder avatar.'); return placeholder(); }
  return face;
}
function faceShades(face, themeName) { // 0 = empty square, 1..7 = shade. Flipped between light and dark so it reads as a face.
  const idx = face.lum.map((l, i) => [l, i]).filter(([, i]) => !face.bg[i]).sort((a, b) => a[0] - b[0]);
  const t = new Array(N * N).fill(0); // brightness rank 0..1 blended with linear level, so low-key photos still use all 7 shades
  const lo = idx[0]?.[0] ?? 0, hi = idx[idx.length - 1]?.[0] ?? 1;
  idx.forEach(([l, i], r) => { t[i] = 0.6 * (r / Math.max(1, idx.length - 1)) + 0.4 * ((l - lo) / Math.max(0.01, hi - lo)); });
  return face.lum.map((_, i) => (face.bg[i] ? 0 : 1 + Math.round((themeName === 'light' ? 1 - t[i] : t[i]) * 6)));
}

/* ───────────────────────── data ───────────────────────── */
function levelsFromCounts(days) {
  const nz = days.map(d => d.count).filter(v => v > 0).sort((a, b) => a - b);
  const q = f => nz[Math.floor((nz.length - 1) * f)] ?? 0;
  const [q1, q2, q3] = [q(0.25), q(0.5), q(0.75)];
  for (const d of days) d.level = d.count === 0 ? 0 : 1 + (d.count > q1) + (d.count > q2) + (d.count > q3);
}
function sampleData() {
  const r = rng(2024), now = new Date(); now.setUTCHours(0, 0, 0, 0);
  const start = new Date(now); start.setUTCDate(start.getUTCDate() - (52 * 7 + now.getUTCDay()));
  const days = []; let active = true;
  for (let d = new Date(start); d <= now; d.setUTCDate(d.getUTCDate() + 1)) {
    if (r() < (active ? 0.12 : 0.3)) active = !active;
    days.push({ date: d.toISOString().slice(0, 10), count: active && r() < 0.85 ? 1 + Math.floor(r() * r() * 14) : 0, level: 0 });
  }
  levelsFromCounts(days);
  return {
    sample: true,
    stats: { commits: 412, pullRequests: 18, issues: 6, stars: 9, repos: 14, followers: 7 },
    calendar: { total: days.reduce((a, d) => a + d.count, 0), days },
    languages: [{ name: 'JavaScript', size: 38 }, { name: 'CSS', size: 24 }, { name: 'HTML', size: 21 }, { name: 'PHP', size: 12 }, { name: 'Java', size: 5 }],
    repos: [],
  };
}
async function loadData() {
  try { return { sample: false, ...JSON.parse(await readFile(path.join(HERE, 'data/github.json'), 'utf8')) }; }
  catch { console.warn('render: no profile/data/github.json, using sample data (cards are labelled).'); return sampleData(); }
}
function streaks(days) {
  let best = { len: 0, s: -1, e: -1 }, cur = 0, start = -1;
  days.forEach((d, i) => {
    if (d.count > 0) { if (!cur) start = i; cur++; if (cur > best.len) best = { len: cur, s: start, e: i }; } else cur = 0;
  });
  let end = days.length - 1; if (end >= 0 && days[end].count === 0) end--;
  let len = 0; while (end - len >= 0 && days[end - len].count > 0) len++;
  return { best, current: { len, s: len ? end - len + 1 : -1, e: len ? end : -1 } };
}

/* ───────────────────────── cards ───────────────────────── */
function header(c, { cfg, face }) {
  const t = c.theme, W = 1280, H = 420;
  c.frame(W, H);
  // photo → 40x40 grid of rounded squares in 7 shades
  const sh = faceShades(face, t.name), pal = shade7(t), FX = 40, FY = 40, FP = 340 / N, FS = FP * 0.84;
  for (let r = 0; r < N; r++) for (let col = 0; col < N; col++) {
    const s = sh[r * N + col];
    c.rect(FX + col * FP, FY + r * FP, FS, FS, { rx: 1.8, fill: s ? pal[s - 1] : t.lv[0], a: s ? ['pop', (r + col) * 0.03] : null });
  }
  // name on a contribution-graph grid
  const name = String(cfg.name || '').toUpperCase(), nameCols = name.length * 6 - 1;
  const GX = 430, GW = 810, GY = 50, rows = 12;
  const pitch = Math.min(16, GW / (nameCols + 2)), cols = Math.floor(GW / pitch), S = pitch * 0.82;
  const off = Math.max(0, Math.floor((cols - nameCols) / 2)), rowOff = 2, lit = [];
  [...name].forEach((ch, i) => (FONT5[ch] || FONT5[' ']).forEach((line, r) => [...line].forEach((b, k) => { if (b === '1') lit.push([rowOff + r, off + i * 6 + k]); })));
  const rnd = rng(1337), W5 = [0.5, 0.3, 0.2]; // pale shades only, so the lit name stands out
  for (let r = 0; r < rows; r++) for (let col = 0; col < cols; col++) {
    let x = rnd(), lvl = 0; while (lvl < 2 && x > W5[lvl]) { x -= W5[lvl]; lvl++; }
    c.rect(GX + col * pitch, GY + r * pitch, S, S, { rx: 2, fill: t.lv[lvl], a: ['pop', col * 0.03] });
  }
  for (const [r, col] of lit) c.rect(GX + col * pitch, GY + r * pitch, S, S, { rx: 2, fill: t.accent, a: ['pop', 1 + col * 0.05] });
  // soft light sweeping across the lit squares
  c.out.push(`<defs><clipPath id="nm">${lit.map(([r, col]) => `<rect x="${n(GX + col * pitch)}" y="${n(GY + r * pitch)}" width="${n(S)}" height="${n(S)}" rx="2"/>`).join('')}</clipPath><linearGradient id="sg"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>`);
  c.out.push(`<g clip-path="url(#nm)"><rect x="${GX - 140}" y="${GY}" width="140" height="${n(rows * pitch)}" fill="url(#sg)" opacity="0" class="${c.sweep(1 + nameCols * 0.05 + 0.6, GW + 140)}"/></g>`);
  // role + location
  const roleSize = Math.min(30, 800 / (cfg.role.length * ADV));
  c.text(GX, 300, cfg.role, { size: roleSize, w: 700, a: ['fade', 2.4] });
  c.rect(GX, 326, 14, 14, { fill: t.accent, a: ['pop', 2.8] });
  c.text(GX + 28, 340, cfg.location, { size: 24, fill: t.muted, a: ['fade', 2.9] });
  c.text(GX, 384, `github.com/${cfg.username}`, { size: 20, fill: t.muted, a: ['fade', 3.3] });
  return { alt: `${name}, ${cfg.role}, ${cfg.location}. Photo and name drawn as a grid of squares like a contribution graph.` };
}

function about(c, { cfg }) {
  const t = c.theme, W = 1280, size = 22, adv = size * ADV, x0 = 100, LH = 32;
  const maxCh = Math.floor((1240 - x0) / adv);
  let y = 132;
  const blocks = cfg.about.map(it => { const b = { ...it, hash: sha(it.label + it.message).slice(0, 7), lines: wrap(it.message, maxCh), y }; y += LH * (1 + b.lines.length) + 30; return b; });
  const H = y + 6;
  c.frame(W, H);
  c.prompt(40, 66, 'git log --graph');
  const y0 = blocks[0].y - 8, yl = blocks[blocks.length - 1].y - 8;
  c.rect(61, y0, 4, Math.max(4, yl - y0), { fill: t.lv[3], a: ['grow', 0.3, (blocks.length - 1) * 0.9 + 0.2] });
  blocks.forEach((b, k) => {
    const s = 0.3 + k * 0.9;
    c.rect(55, b.y - 16, 16, 16, { fill: k === 0 ? t.accent : t.lv[4], a: ['pop', s] });
    c.text(x0, b.y, b.hash, { size, fill: t.lv[4], a: ['fade', s] });
    let cx = x0 + 8 * adv;
    if (k === 0) { c.text(cx, b.y, '(HEAD -> main)', { size, w: 700, fill: t.accent, a: ['fade', s] }); cx += 15 * adv; }
    c.text(cx, b.y, b.label, { size, w: 700, a: ['fade', s] });
    c.text(1240, b.y, b.date, { size, fill: t.muted, anchor: 'end', a: ['fade', s] });
    b.lines.forEach((ln, i) => c.text(x0, b.y + LH * (i + 1), ln, { size, fill: t.muted, a: ['fade', s + 0.15 + i * 0.1] }));
  });
  return { alt: 'git log --graph of recent activity: ' + blocks.map(b => `${b.label}: ${b.message}`).join(' ') };
}

function stack(c, { cfg }) {
  const t = c.theme, W = 1280, per = 8, gap = 16, T = (1200 - gap * (per - 1)) / per, items = cfg.stack;
  const rows = Math.ceil(items.length / per), H = 100 + rows * T + (rows - 1) * gap + 40;
  c.frame(W, H);
  c.prompt(40, 66, 'ls ./stack');
  items.forEach((it, i) => {
    const x = 40 + (i % per) * (T + gap), y = 100 + Math.floor(i / per) * (T + gap);
    c.open(['flip', 0.2 + i * 0.12]);
    c.rect(x, y, T, T, { rx: 8, fill: t.lv[0], stroke: t.border });
    icon(c, it.icon, x + (T - 56) / 2, y + 22, 56, t.accent);
    c.text(x + T / 2, y + T - 24, it.name, { size: Math.min(21, (T - 16) / (it.name.length * ADV)), w: 700, anchor: 'middle' });
    c.close();
  });
  return { alt: 'Tech stack: ' + items.map(i => i.name).join(', ') + '.' };
}

function stats(c, { data }) {
  const t = c.theme, W = 630, H = 490, s = data.stats;
  c.frame(W, H);
  c.prompt(40, 62, 'git stats');
  c.sampleTag(data.sample);
  const E = [['commits', s.commits], ['PRs', s.pullRequests], ['issues', s.issues], ['stars', s.stars], ['repos', s.repos]];
  const maxV = Math.max(1, ...E.map(e => e[1]));
  const blocksOf = v => (v <= 0 ? 0 : Math.max(1, Math.round(Math.log10(v + 1) / Math.log10(maxV + 1) * 10)));
  const rowLv = [1, 1, 2, 2, 2, 3, 3, 3, 4, 4], baseY = 410;
  E.forEach(([label, v], i) => {
    const cx = 95 + i * 110, bl = blocksOf(v), st = 0.3 + i * 0.3;
    for (let j = 0; j < bl; j++) for (const dx of [-26, 2])
      c.rect(cx + dx, baseY - 24 - j * 28, 24, 24, { fill: t.lv[rowLv[j]], a: ['drop', st + j * 0.07] });
    c.text(cx, baseY - bl * 28 - 8, String(v), { size: 28, w: 700, anchor: 'middle', a: ['fade', st + bl * 0.07 + 0.2] });
    c.text(cx, baseY + 32, label, { size: 21, fill: t.muted, anchor: 'middle' });
  });
  c.text(40, H - 16, 'log scale. commits = last 12 months', { size: 17, fill: t.muted });
  return { alt: `GitHub stats${data.sample ? ' (sample data)' : ''}: ${E.map(([l, v]) => `${v} ${l}`).join(', ')}.` };
}

function languages(c, { data }) {
  const t = c.theme, W = 630, H = 490;
  c.frame(W, H);
  c.prompt(40, 62, 'git lang');
  c.sampleTag(data.sample);
  const sorted = [...data.languages].sort((a, b) => b.size - a.size), tot = sorted.reduce((a, l) => a + l.size, 0);
  let ent = tot > 0 ? sorted.slice(0, 4) : [];
  const rest = tot > 0 ? sorted.slice(4).reduce((a, l) => a + l.size, 0) : 0;
  if (rest > 0) ent.push({ name: 'Other', size: rest, other: true });
  let counts = ent.map(e => Math.floor(e.size / tot * 100));
  const order = ent.map((e, i) => [i, e.size / tot * 100 - counts[i]]).sort((a, b) => b[1] - a[1]);
  for (let k = 0; tot > 0 && counts.reduce((a, b) => a + b, 0) < 100; k++) counts[order[k % order.length][0]]++;
  const cols = [t.lv[4], t.lv[3], t.lv[2], t.lv[1]];
  const sq = []; ent.forEach((e, i) => { for (let k = 0; k < counts[i]; k++) sq.push(i); });
  for (let i = 0; i < 100; i++) {
    const x = 40 + (i % 10) * 34, y = 100 + Math.floor(i / 10) * 34, e = sq[i];
    if (e == null) c.rect(x, y, 30, 30, { rx: 3, fill: t.lv[0] });
    else c.rect(x, y, 30, 30, { rx: 3, fill: ent[e].other ? t.lv[0] : cols[e], stroke: ent[e].other ? t.border : null, a: ['pop', 0.2 + i * 0.04] });
  }
  const LX = 412, maxLen = Math.max(8, ...ent.map((e, i) => e.name.length + 1 + String(counts[i]).length + 1));
  const size = Math.min(22, (W - 40 - LX - 28) / (maxLen * ADV));
  if (!ent.length) c.text(LX, 140, 'no language data', { size: 20, fill: t.muted });
  ent.forEach((e, i) => {
    const y = 128 + i * 48;
    c.rect(LX, y - 16, 16, 16, { fill: e.other ? t.lv[0] : cols[i], stroke: e.other ? t.border : null, a: ['pop', 0.4 + i * 0.4] });
    c.text(LX + 28, y, `${e.name} ${counts[i]}%`, { size, a: ['fade', 0.4 + i * 0.4] });
  });
  c.text(LX, 100 + 340 - 4, '1 square = 1%', { size: 17, fill: t.muted });
  return { alt: `Languages${data.sample ? ' (sample data)' : ''}: ${ent.map((e, i) => `${e.name} ${counts[i]}%`).join(', ')}.` };
}

function streak(c, { data }) {
  const t = c.theme, W = 1280, H = 420, days = data.calendar.days;
  c.frame(W, H);
  c.prompt(40, 66, 'git streak');
  c.sampleTag(data.sample);
  const { best, current } = streaks(days);
  const first = new Date(days[0].date + 'T00:00:00Z').getUTCDay(), GX = 40, GY = 130, cell = 13, pitch = 16;
  let lastLabel = -9;
  days.forEach((d, i) => {
    const col = Math.floor((i + first) / 7), row = (i + first) % 7;
    c.rect(GX + col * pitch, GY + row * pitch, cell, cell, { rx: 2, fill: t.lv[d.level], a: ['pop', col * 0.03 + row * 0.01] });
    if ((d.date.endsWith('-01') || i === 0) && col - lastLabel >= 3 && col < 51) { lastLabel = col; c.text(GX + col * pitch, GY - 12, fmtMonth(d.date), { size: 15, fill: t.muted, a: ['fade', col * 0.03] }); }
  });
  if (best.len) {
    const step = Math.min(0.1, 4 / best.len);
    for (let i = best.s; i <= best.e; i++) {
      const col = Math.floor((i + first) / 7), row = (i + first) % 7;
      c.rect(GX + col * pitch, GY + row * pitch, cell, cell, { rx: 2, fill: t.accent, stroke: t.outline, sw: 1.5, a: ['pop', 2.8 + (i - best.s) * step] });
    }
  }
  // legend + caption
  const ly = GY + 7 * pitch + 28;
  c.text(GX, ly + 11, 'Less', { size: 16, fill: t.muted });
  t.lv.forEach((col, i) => c.rect(GX + 56 + i * 19, ly, cell, cell, { rx: 2, fill: col }));
  c.text(GX + 56 + 5 * 19 + 6, ly + 11, 'More', { size: 16, fill: t.muted });
  const cap = best.len ? `Longest streak: ${fmtDate(days[best.s].date)} - ${fmtDate(days[best.e].date)} (${best.len} days)` : 'No streak in this period';
  c.text(GX, ly + 64, cap, { size: 22, a: ['fade', 2.8] });
  c.text(GX, ly + 96, 'public contributions, last 12 months', { size: 17, fill: t.muted });
  // numbers
  const RX = 935;
  const blocks = [
    ['Total contributions', String(data.calendar.total), `${fmtDate(days[0].date)} - ${fmtDate(days[days.length - 1].date)}`],
    ['Current streak', `${current.len} days`, current.len ? `${fmtDate(days[current.s].date)} - ${fmtDate(days[current.e].date)}` : 'no active streak'],
    ['Longest streak', `${best.len} days`, best.len ? `${fmtDate(days[best.s].date)} - ${fmtDate(days[best.e].date)}` : 'n/a'],
  ];
  blocks.forEach(([l, v, d], i) => {
    const y = 104 + i * 104, s = 1.2 + i * 0.5;
    c.text(RX, y, l, { size: 20, fill: t.muted, a: ['fade', s] });
    c.text(RX, y + 44, v, { size: 44, w: 700, fill: i === 2 ? t.accent : t.text, a: ['fade', s] });
    c.text(RX, y + 72, d, { size: 17, fill: t.muted, a: ['fade', s] });
  });
  return { alt: `Contribution streak${data.sample ? ' (sample data)' : ''}: ${blocks.map(b => `${b[0]} ${b[1]}, ${b[2]}`).join('. ')}.` };
}

function projectsTitle(c, { cfg }) {
  const t = c.theme;
  c.frame(1280, 110);
  c.prompt(40, 68, 'ls ./projects');
  for (let i = 0; i < 5; i++) c.rect(1240 - 5 * 26 + i * 26 + 2, 44, 20, 20, { rx: 3, fill: t.lv[i], stroke: i ? null : t.border, a: ['pop', 0.3 + i * 0.15] });
  return { alt: `Projects: ${cfg.projects.map(p => p.name).join(', ')}.` };
}

function projectModel(p, lang) {
  const size = 21, maxCh = Math.floor(550 / (size * ADV)), lines = wrap(p.description, maxCh);
  const nameSize = Math.min(28, 550 / (p.name.length * ADV));
  let y = 128 + (lines.length - 1) * 32, langY = null;
  if (lang) { y += 50; langY = y; }
  const rows = []; let row = [], x = 0;
  for (const tag of p.tags || []) {
    const w = tag.length * 18 * ADV + 24;
    if (x + w > 550 && row.length) { rows.push(row); row = []; x = 0; }
    row.push({ tag, x, w }); x += w + 10;
  }
  if (row.length) rows.push(row);
  const tagTop = y + 28;
  return { lines, nameSize, langY, rows, tagTop, H: (rows.length ? tagTop + rows.length * 42 - 10 : y) + 34 };
}
const projLang = (p, data) => data.repos?.find(r => r.name.toLowerCase() === (p.repo || p.name).toLowerCase())?.language || p.language || '';

function project(c, { cfg, data, idx, H }) {
  const t = c.theme, p = cfg.projects[idx], m = projectModel(p, projLang(p, data));
  c.frame(630, H);
  for (let i = 0; i < 5; i++) c.rect(40 + i * 16, 28, 11, 11, { rx: 2, fill: t.lv[[1, 2, 3, 4, 2][i]], a: ['pop', 0.2 + i * 0.1] });
  c.text(40, 84, p.name, { size: m.nameSize, w: 700, fill: t.accent, a: ['fade', 0.5] });
  m.lines.forEach((ln, i) => c.text(40, 128 + i * 32, ln, { size: 21, a: ['fade', 0.8 + i * 0.15] }));
  const lang = projLang(p, data);
  if (lang) { c.rect(40, m.langY - 14, 14, 14, { fill: t.lv[3], a: ['pop', 1.6] }); c.text(64, m.langY, lang, { size: 20, fill: t.muted, a: ['fade', 1.6] }); }
  m.rows.forEach((row, r) => row.forEach((g, k) => {
    const y = m.tagTop + r * 42, s = 1.9 + k * 0.2;
    c.rect(40 + g.x, y, g.w, 32, { rx: 4, fill: t.lv[0], stroke: t.border, a: ['pop', s] });
    c.text(40 + g.x + 12, y + 22, g.tag, { size: 18, fill: t.muted, a: ['fade', s + 0.1] });
  }));
  return { alt: `${p.name}: ${p.description}${p.tags?.length ? ' Tags: ' + p.tags.join(', ') + '.' : ''}` };
}

function link(c, { l }) {
  const t = c.theme, W = 300, H = 96;
  c.frame(W, H);
  c.rect(20, 20, 56, 56, { rx: 6, fill: t.lv[0], stroke: t.border, a: ['pop', 0.2] });
  c.open(['pop', 0.45]); icon(c, l.icon, 32, 32, 32, t.accent); c.close();
  c.text(92, 57, l.name, { size: 26, w: 700, a: ['fade', 0.6] });
  for (let i = 0; i < 3; i++) c.rect(92 + i * 16, 68, 10, 10, { rx: 2, fill: t.lv[i + 1], a: ['pop', 0.9 + i * 0.12] });
  return { alt: `${l.name} link button` };
}

function footer(c) {
  const t = c.theme, W = 1280, H = 270;
  c.frame(W, H);
  c.prompt(40, 70, 'git push origin main', 30, ['fade', 0.2]);
  for (let i = 0; i < 40; i++) c.rect(40 + i * 29, 110, 22, 22, { rx: 3, fill: t.lv[1 + Math.min(3, Math.floor(i / 10))], a: ['pop', 0.9 + i * 0.06] });
  c.text(40, 180, '100% (40/40), done.', { size: 22, fill: t.muted, a: ['fade', 3.4] });
  c.text(40, 228, 'Everything up-to-date', { size: 30, w: 700, fill: t.accent, a: ['fade', 3.9] });
  return { alt: 'git push origin main: Everything up-to-date.' };
}

/* ───────────────────────── main ───────────────────────── */
const cfg = JSON.parse(await readFile(path.join(HERE, 'config.json'), 'utf8'));
const data = await loadData();
const face = await loadFace(cfg);
const projHref = p => p.url || `https://github.com/${cfg.username}?tab=repositories`;
const PH = Math.max(...cfg.projects.map(p => projectModel(p, projLang(p, data)).H), 150);

const CARDS = [
  { id: 'header', P: 14, w: '100%', fn: header },
  { id: 'about', P: 13, w: '100%', fn: about },
  { id: 'stack', P: 12, w: '100%', fn: stack },
  { id: 'stats', P: 11, w: '49%', fn: stats },
  { id: 'languages', P: 12, w: '49%', fn: languages },
  { id: 'streak', P: 14, w: '100%', fn: streak },
  { id: 'projects-title', P: 10, w: '100%', fn: projectsTitle },
  ...cfg.projects.map((p, idx) => ({ id: `project-${idx + 1}`, P: 11 + (idx % 2) * 0.5, w: '49%', fn: project, extra: { idx, H: PH }, href: projHref(p) })),
  ...cfg.links.map((l, i) => ({ id: `link-${l.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, P: 10 + i * 0.5, w: '23%', fn: link, extra: { l }, href: l.url })),
  { id: 'footer', P: 12, w: '100%', fn: footer },
];

await mkdir(OUT, { recursive: true });
const items = [];
for (const card of CARDS) {
  let alt = '';
  for (const theme of Object.values(THEMES)) {
    const c = makeCtx(theme, card.P);
    const r = card.fn(c, { cfg, data, face, ...(card.extra || {}) });
    alt = r.alt;
    const svg = await finish(c, alt);
    await writeFile(path.join(OUT, `${card.id}-${theme.name}.svg`), svg);
    console.log(`${card.id}-${theme.name}.svg  ${(svg.length / 1024).toFixed(0)} KB`);
  }
  items.push({ id: card.id, width: card.w, alt, href: card.href || null });
}

// layout rows: full cards alone, half cards in pairs, link buttons together
const rows = []; let pend = [];
const flush = () => { while (pend.length) rows.push(pend.splice(0, pend[0].width === '23%' ? 4 : 2)); };
for (const it of items) {
  if (it.width === '100%') { flush(); rows.push([it]); }
  else if (pend.length && pend[0].width !== it.width) { flush(); pend.push(it); }
  else pend.push(it);
}
flush();
await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify({ rows, sample: !!data.sample }, null, 2));

const pic = it => {
  const img = `<picture>\n  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/${it.id}-dark.svg">\n  <img src="profile/cards/${it.id}-light.svg" alt="${esc(it.alt)}" width="${it.width}">\n</picture>`;
  return it.href ? `<a href="${esc(it.href)}">${img}</a>` : img;
};
const readme = rows.map(r => `<div align="center">\n${r.map(pic).join('\n')}\n</div>`).join('\n\n') + '\n';
await writeFile(path.join(ROOT, 'README.md'), readme);
console.log(`render: ${items.length * 2} SVGs + README.md${data.sample ? ' (sample data)' : ''}`);
