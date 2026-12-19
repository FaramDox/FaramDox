// Local preview: shows every card in light and dark at GitHub's README width (830px).
//   node profile/preview.mjs                 → serves http://localhost:4173
//   node profile/preview.mjs --inline f.html → writes one self-contained file
import { readFile, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const manifest = JSON.parse(await readFile(path.join(HERE, 'cards/manifest.json'), 'utf8'));

async function page(inline) {
  const src = async (id, mode) => {
    const f = `${id}-${mode}.svg`;
    return inline ? 'data:image/svg+xml;base64,' + (await readFile(path.join(HERE, 'cards', f))).toString('base64') : `/profile/cards/${f}`;
  };
  const frame = async mode => {
    let html = '';
    for (const row of manifest.rows) {
      html += '<div class="row">';
      for (const it of row) {
        const img = `<img src="${await src(it.id, mode)}" alt="${it.alt.replace(/"/g, '&quot;')}" style="width:${it.width}">`;
        html += it.href ? `<a href="${it.href}" target="_blank" rel="noopener">${img}</a>` : img;
      }
      html += '</div>';
    }
    return `<section><h2>${mode} mode</h2><div class="frame ${mode}">${html}</div></section>`;
  };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Profile cards preview</title>
<style>
body{margin:0;padding:24px;background:#eaeef2;font:14px/1.4 system-ui,sans-serif;color:#1f2328}
h1{font-size:18px;margin:0 0 4px}p.n{margin:0 0 20px;color:#59636e}
.wrap{display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start}
h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:#59636e;margin:0 0 8px}
.frame{box-sizing:border-box;width:894px;max-width:100%;padding:32px;border:1px solid #d1d9e0;border-radius:6px}
.frame.light{background:#fff}.frame.dark{background:#0d1117;border-color:#30363d}
.row{text-align:center;line-height:0}.row img{display:inline-block;vertical-align:top;height:auto}
.row a{display:contents}
</style></head><body>
<h1>Profile cards preview</h1>
<p class="n">README width 830px. Cards loop every 10 to 14 seconds.${manifest.sample ? ' Showing sample data.' : ''}</p>
<div class="wrap">${await frame('light')}${await frame('dark')}</div></body></html>`;
}

const i = process.argv.indexOf('--inline');
if (i > 0) {
  await writeFile(process.argv[i + 1], await page(true));
  console.log('wrote', process.argv[i + 1]);
} else {
  const port = +process.env.PORT || 4173;
  http.createServer(async (req, res) => {
    try {
      const url = decodeURI(req.url.split('?')[0]);
      if (url === '/' || url === '/index.html') { res.setHeader('content-type', 'text/html; charset=utf-8'); return res.end(await page(false)); }
      const file = path.join(ROOT, url);
      if (!file.startsWith(path.join(ROOT, 'profile', 'cards'))) { res.statusCode = 404; return res.end('not found'); }
      res.setHeader('content-type', file.endsWith('.svg') ? 'image/svg+xml' : 'application/json');
      res.end(await readFile(file));
    } catch { res.statusCode = 404; res.end('not found'); }
  }).listen(port, () => console.log(`Preview: http://localhost:${port}`));
}
