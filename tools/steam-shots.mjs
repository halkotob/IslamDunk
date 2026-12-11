// node tools/steam-shots.mjs [--out release/steam/shots] [--seed 7]      (after npm run build:web; npm run steam:shots)
//
// Store screenshots for Steam (docs/plans/steam.md, step 6): the real game at 1920x1080 (Valve asks for at least 5,
// 1920x1080 or larger, 16:9, showing the game being played). A live CPU game frozen at the top of a dunk, then
// screens set up the way the phone audit sets them up (tests/phone-audit.mjs SCREENS), with the keyboard's prompts
// (no touch controls). Writes release/steam/shots/NN-name.png (outside git until the owner picks the set).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { SCREENS } from '../tests/phone-audit.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(ROOT, arg('--out', 'release/steam/shots')), SEED = +arg('--seed', 7);
const PAGE = path.join(ROOT, 'dist/web/index.html');
if (!fs.existsSync(PAGE)) { console.error('steam-shots: build the web version first (npm run build:web)'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });

// [file name, phone-audit screen] in store order; 'dunk' is the live game
const SHOTS = [['dunk'], ['trivia', 'match: hikmah challenge'], ['career-story', 'story: walk'], ['online-lobby', 'lobby: shoot-around'],
  ['barakah-run', 'barakah run'], ['tournament', 'tournament bracket'], ['career-hub', 'hub']];

const srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; const f = u === '/' ? PAGE : path.join(ROOT, 'assets', u);
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); r.end(d); }); }).listen(0);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });   // 1920x1080
await ctx.addInitScript(`(() => { let s = ${SEED}; Math.random = () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  try { localStorage.setItem('islamdunk.persistNote', '1'); localStorage.setItem('islamdunk.welcomed', '1'); } catch (e) {} })();`);
const errs = [], made = [];
const fresh = async () => {
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/?nowelcome=1`);
  await p.waitForFunction(() => typeof Game !== 'undefined' && Game.screen !== undefined);
  await p.evaluate(() => Promise.all([document.fonts.load('70px "Lilita One"'), new Promise(r => setTimeout(r, 400))]));
  await p.waitForFunction(() => Game.screen === 'title', null, { timeout: 5000 }).catch(() => {});   // (past the logo splash)
  await p.evaluate(() => goTitle());
  return p;
};
const shoot = async (p, name) => {
  const f = path.join(OUT, String(made.length + 1).padStart(2, '0') + '-' + name + '.png');
  await (await p.$('#game')).screenshot({ path: f });
  made.push(path.relative(ROOT, f));
};

for (const [name, screen] of SHOTS) {
  const p = await fresh();
  if (name === 'dunk') {
    // CPU games on a gym court with a crowd until a player is halfway through a dunk; then the game holds still
    const ok = await p.evaluate(() => {
      const _u = updateMatch; updateMatch = function () { if (!window.__hold) return _u.apply(this, arguments); };
      for (let k = 0; k < 12; k++) {
        newMatch(TEAMS[k % 8], TEAMS[(k + 3) % 8], { humans: [], fmt: { format: 'quarters', len: 60 }, venue: makeVenue(VENUE_LIST[1], { host: 0, crowd: 26, level: 0.5 }) });
        Game.screen = 'play'; Game.paused = false; M.introT = 0;
        for (let n = 0; n < 60 * 60 * 5 && M.phase !== 'over'; n++) {
          _u(STEP); if (Game.screen === 'halftime') Game.screen = 'play';
          const d = M.players.find(q => q.state === 'dunk' && q.y > 60);
          if (d) { window.__hold = true; return true; }
        }
      }
      return false;
    });
    if (!ok) { errs.push('dunk: no dunk in 12 games'); await p.close(); continue; }
  } else {
    const s = SCREENS.find(x => x[0] === screen);
    if (!s) { errs.push(name + ': no screen "' + screen + '" in tests/phone-audit.mjs'); await p.close(); continue; }
    await p.evaluate(s[1]);
    await p.evaluate(() => { Input.touchMode = false; Input.lastDev = 'kb'; });
  }
  await p.waitForTimeout(name === 'dunk' ? 700 : 4500);   // (menus: past the achievement and level-up toasts)
  await shoot(p, name);
  await p.close();
}
await browser.close(); srv.close();
console.log(made.join('\n'));
if (errs.length) { console.error('steam-shots: ' + errs.join('\n')); process.exit(1); }
