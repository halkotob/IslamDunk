// node tools/gamecenter-achievements.mjs [--out release/appstore/gamecenter]      (after npm run build:web)
// Everything App Store Connect needs for Game Center's achievements (docs/plans/app-store.md, step 6), from the game:
//   achievements.csv   the fields App Store Connect asks for, in its order: Achievement ID, Reference Name, Points,
//                      Hidden, Achievable More Than Once (always no), Title, Pre-earned Description, Earned Description,
//                      Image (file name)
//   achievements.md    the same as a checklist to tick off while typing them in
//   <ID>.png           1024x1024 opaque icon per achievement (Game Center's size), drawn by the game's drawAchIcon
// The Achievement ID is the achievement's `api` name, the one src/core/ios-link.js reports (as on Steam). Points: Game
// Center allows at most 100 each and 1000 in all; POINTS below weighs them by how hard they are. Fails if any rule is
// broken, or an achievement has no points (a new one added to src/data/achievements.js).
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(ROOT, arg('--out', 'release/appstore/gamecenter')), PAGE = path.join(ROOT, 'dist/web/index.html');
if (!fs.existsSync(PAGE)) { console.error('gamecenter-achievements: build the web version first (npm run build:web)'); process.exit(2); }

// by game id: 5 a first taste, 10-20 a habit or a good game, 25-50 a long road, 100 the career's end
export const POINTS = {
  first_win: 10, win_10: 20, blowout: 15, comeback: 20, first_green: 5, green_25: 20, green_game5: 20, first_three: 5,
  first_dunk: 5, dunk_25: 15, poster: 15, buzzer: 15, streak_5: 15, on_fire: 10, block_3: 15, first_steal: 5,
  ankles: 10, charge: 10, ft_20: 10, noor_1: 10, noor_10: 20, salah_1: 10, salah_10: 30, stage_state: 30,
  stage_nat: 45, stage_world: 60, world_cup: 100, horse_win: 10, horse_clean: 20, lightning_win: 10, daily_goal: 10,
  online_win: 15, venues_8: 20, books_10: 25, good_company: 10, uncle_mode: 5, secret_code: 5, net_catch: 15,
  pinned: 15, and_one: 10, combo_3: 10, scen_win: 15, season_2: 40, chem_max: 30, barakah_1: 10, barakah_3: 20,
  barakah_6: 40, barakah_combo: 15, barakah_focus: 15, weekly_goal: 15
};
// both descriptions are the game's own line (App Store Connect asks for a pre-earned and an earned one; the same text
// reads right in both places)
const earned = d => d;

fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((q, r) => { if (q.url.split('?')[0] !== '/') { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': 'text/html' }); r.end(fs.readFileSync(PAGE)); }).listen(0);
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const p = await (await browser.newContext()).newPage();
await p.route(/fonts\.(googleapis|gstatic)\.com|firebasejs|workers\.dev/, r => r.abort());
await p.goto(`http://127.0.0.1:${srv.address().port}/?nowelcome=1`);
await p.waitForFunction(() => typeof ACHIEVEMENTS !== 'undefined' && typeof drawAchIcon === 'function');
const list = await p.evaluate(() => ACHIEVEMENTS.map(a => {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d');
  g.fillStyle = '#0b3a2e'; g.fillRect(0, 0, 1024, 1024); g.scale(1024 / 36, 1024 / 36); drawAchIcon(g, a.icon, 18, 18, 15, true);
  return { id: a.id, api: a.api || '', name: a.name, desc: a.desc, hidden: !!a.hidden, png: c.toDataURL('image/png') };
}));
await browser.close(); srv.close();

const errs = [], seen = new Set();
for (const a of list) {
  if (!/^[A-Z0-9_]+$/.test(a.api)) errs.push(a.id + ': no api name');
  if (seen.has(a.api)) errs.push(a.api + ': twice'); seen.add(a.api);
  const pt = POINTS[a.id];
  if (!(pt > 0 && pt <= 100)) errs.push(a.id + ': points ' + pt + ' (1 to 100: add it to POINTS)');
  if (a.name.length > 30) errs.push(a.id + ': title over 30 characters');   // (App Store Connect's limits are generous; keep them short)
  if (a.desc.length > 200 || earned(a.desc).length > 200) errs.push(a.id + ': description over 200 characters');
}
const total = list.reduce((s, a) => s + (POINTS[a.id] || 0), 0);
if (total > 1000) errs.push('points add up to ' + total + ' (Game Center allows 1000)');
for (const k of Object.keys(POINTS)) if (!list.some(a => a.id === k)) errs.push('POINTS has ' + k + ', which isn\u2019t an achievement');

const q = s => '"' + String(s).replace(/"/g, '""') + '"';
fs.writeFileSync(path.join(OUT, 'achievements.csv'),
  'achievement_id,reference_name,points,hidden,achievable_more_than_once,title,pre_earned_description,earned_description,image\n' +
  list.map(a => [a.api, q(a.name), POINTS[a.id], a.hidden ? 'yes' : 'no', 'no', q(a.name), q(a.desc), q(earned(a.desc)), a.api + '.png'].join(',')).join('\n') + '\n');
fs.writeFileSync(path.join(OUT, 'achievements.md'), `# Game Center achievements (${list.length}, ${total} of 1000 points)\n\n` +
  'App Store Connect → the app → Services → Game Center → Achievements → +. Language: English (U.S.). ' +
  'Achievable more than once: no. Image: the PNG named below (1024×1024).\n\n' +
  list.map(a => `- [ ] **${a.api}** · ${POINTS[a.id]} pts${a.hidden ? ' · hidden' : ''}\n  - Title: ${a.name}\n  - Pre-earned: ${a.desc}\n  - Earned: ${earned(a.desc)}`).join('\n') + '\n');
for (const a of list) if (a.api) fs.writeFileSync(path.join(OUT, a.api + '.png'), Buffer.from(a.png.split(',')[1], 'base64'));
console.log(`gamecenter-achievements: ${list.length} achievements, ${total} points, ${list.filter(a => a.hidden).length} hidden, in ${path.relative(ROOT, OUT)}`);
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
