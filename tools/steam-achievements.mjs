// node tools/steam-achievements.mjs [--out release/steam/achievements]      (after npm run build:web)
// Everything Steamworks needs to set up the achievements (docs/plans/steam.md, step 2), from the game itself:
//   achievements.csv            API name, display name, description, hidden (enter these in Steamworks > Stats &
//                               Achievements > Achievements, then Publish)
//   <API>.png, <API>_locked.png  the two 256x256 icons per achievement, drawn by the game's drawAchIcon
// Fails if an achievement has no `api` name or two share one (src/core/steam-link.js sends them by that name).
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(ROOT, arg('--out', 'release/steam/achievements')), PAGE = path.join(ROOT, 'dist/web/index.html');
if (!fs.existsSync(PAGE)) { console.error('steam-achievements: build the web version first (npm run build:web)'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((q, r) => { if (q.url.split('?')[0] !== '/') { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': 'text/html' }); r.end(fs.readFileSync(PAGE)); }).listen(0);
const browser = await chromium.launch(), p = await (await browser.newContext()).newPage();
await p.goto(`http://127.0.0.1:${srv.address().port}/?nowelcome=1`);
await p.waitForFunction(() => typeof ACHIEVEMENTS !== 'undefined' && typeof drawAchIcon === 'function');
const list = await p.evaluate(() => ACHIEVEMENTS.map(a => {
  const icon = on => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    g.fillStyle = on ? '#0b3a2e' : '#1a2129'; g.fillRect(0, 0, 256, 256); g.scale(256 / 36, 256 / 36); drawAchIcon(g, a.icon, 18, 18, 15, on);   // (drawn at game size, scaled up: its lines keep their weight)
    return c.toDataURL('image/png'); };
  return { id: a.id, api: a.api || '', name: a.name, desc: a.desc, hidden: !!a.hidden, goal: a.goal || 0, on: icon(true), off: icon(false) };
}));
await browser.close(); srv.close();
const bad = list.filter(a => !/^[A-Z0-9_]+$/.test(a.api)).map(a => a.id), seen = new Set(), dup = list.filter(a => a.api && (seen.has(a.api) || !seen.add(a.api))).map(a => a.api);
const q = s => '"' + String(s).replace(/"/g, '""') + '"';
fs.writeFileSync(path.join(OUT, 'achievements.csv'), 'api_name,display_name,description,hidden,goal,game_id\n' + list.map(a => [a.api, q(a.name), q(a.desc), a.hidden ? 1 : 0, a.goal, a.id].join(',')).join('\n') + '\n');
for (const a of list) if (a.api) { fs.writeFileSync(path.join(OUT, a.api + '.png'), Buffer.from(a.on.split(',')[1], 'base64')); fs.writeFileSync(path.join(OUT, a.api + '_locked.png'), Buffer.from(a.off.split(',')[1], 'base64')); }
console.log(`steam-achievements: ${list.length} achievements, ${list.filter(a => a.hidden).length} hidden, icons and achievements.csv in ${path.relative(ROOT, OUT)}`);
if (bad.length || dup.length) { console.error(`no Steam API name: ${bad.join(', ') || '-'}; the same API name twice: ${dup.join(', ') || '-'}`); process.exit(1); }
