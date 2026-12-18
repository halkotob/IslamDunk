// node tools/appstore-shots.mjs [--out release/appstore/shots] [--only action,title] [--seed 7]   (after npx vite build --mode ios)
// App Store screenshots (docs/plans/app-store.md, step 9), drawn by the iPhone app's own page (dist/ios) with a fake
// native side that owns the full game, so the shots are the app as a buyer sees it: no "FREE" badge, no Add to Home
// Screen tip. Apple's sizes (App Store Connect, "Screenshot specifications"), landscape:
//   iphone-6.9   2868x1320  (956x440 points at 3x: iPhone Pro Max)      required for iPhone
//   ipad-13      2752x2064  (1376x1032 points at 2x: iPad Pro 13")      required if the app runs on iPad
// Screens come from the phone text audit's setups (tests/phone-audit.mjs SCREENS), plus "action": a CPU game paused
// on a dunk with the touch controls showing. Also writes contact-sheet.png, and ../iap-review.png: the free game's
// unlock offer, the screenshot App Store Connect asks for with the in-app purchase (--only iap for just that). Drafts go outside git, like the Steam art;
// whoever uploads them picks the final set (up to 10 per size). Needs CHROMIUM_PATH if Playwright's own Chromium is
// missing.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCREENS } from '../tests/phone-audit.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(ROOT, arg('--out', 'release/appstore/shots')), SEED = +arg('--seed', 7);
const PAGE = path.join(ROOT, 'dist/ios/index.html');
if (!fs.existsSync(PAGE)) { console.error('appstore-shots: build the iOS page first (npx vite build --mode ios)'); process.exit(2); }
const html = fs.readFileSync(PAGE, 'utf8');

export const SIZES = [
  ['iphone-6.9', { viewport: { width: 956, height: 440 }, deviceScaleFactor: 3 }, [2868, 1320]],
  ['ipad-13', { viewport: { width: 1376, height: 1032 }, deviceScaleFactor: 2 }, [2752, 2064]]
];
// a CPU game, stopped as a player rises for a dunk (seeded, so the same dunk every time), the player's touch controls on
const ACTION = `{ let s = 11; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  Input.touchMode = true; Input.lastDev = 'touch'; Game.trivia = null;
  let found = false;
  for (let k = 0; k < 10 && !found; k++) {
    newMatch(TEAMS[k % 8], TEAMS[(k + 2) % 8], { humans: [{ team: 0, slot: 0, pad: 0 }], fmt: { format: 'quarters', len: 60 } });
    Game.screen = 'play'; Game.paused = false; M.introT = 0;
    for (let n = 0; n < 60 * 60 * 4 && M.phase !== 'over'; n++) {
      updateMatch(STEP); if (Game.screen === 'halftime') Game.screen = 'play';
      const d = M.time > 4 && M.players.find(q => q.state === 'dunk' && q.act && q.act.s > 0.5);
      if (d) { found = true; break; }
    }
  }
  if (!found) throw Error('no dunk in 10 games');
  FX.pops.length = 0; FX.calls.length = 0;
  window.__um = updateMatch; updateMatch = function () {};             // held on the dunk while the frame loop draws it`;
// [file name, setup]: the order they'd go on the store page
export const SHOTS = [
  ['01-action', ACTION],
  ['02-story-walk', 'story: walk bubble'],
  ['03-title', 'title'],
  ['04-select', 'select'],
  ['05-story', 'story'],
  ['06-bracket', 'tournament bracket'],
  ['07-dunk-lab', 'dunk lab'],
  ['08-league', 'league standings']
];

// the native side: the full game owned, Game Center off (no sign-in sheet), files in memory
const FAKE = (owned) => {
  const F = {};
  window.Capacitor = {
    isNativePlatform: () => true, getPlatform: () => 'ios',
    nativePromise(plugin, method, o) {
      o = o || {};
      if (plugin === 'IslamDunk') return Promise.resolve(method === 'storeStatus' ? { owned, price: '$4.99' } : method === 'gcAuth' ? { on: false } : {});
      const k = (o.directory || '') + ':' + o.path;
      if (method === 'readFile') return k in F ? Promise.resolve({ data: F[k] }) : Promise.reject(new Error('File does not exist'));
      if (method === 'writeFile') { F[k] = o.data; return Promise.resolve({}); }
      if (method === 'rename' || method === 'copy') { const a = (o.directory || '') + ':' + o.from; if (a in F) F[(o.toDirectory || o.directory || '') + ':' + o.to] = F[a]; if (method === 'rename') delete F[a]; return Promise.resolve({}); }
      return Promise.resolve({});
    }
  };
};

async function shoot(browser, [size, device, px], only, iap = false) {
  const ctx = await browser.newContext(Object.assign({ hasTouch: true, isMobile: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148' }, device));
  await ctx.route('**/*', r => r.request().url().startsWith('http://ios.local/') ? r.fulfill({ status: 200, contentType: 'text/html', body: html }) : r.abort());
  await ctx.addInitScript(FAKE, !iap);
  await ctx.addInitScript(`(() => { let s = ${SEED}; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    try { localStorage.setItem('islamdunk.persistNote', '1'); localStorage.setItem('islamdunk.welcomed', '1'); } catch (e) {} })();`);
  const p = await ctx.newPage(), errs = [], made = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://ios.local/?nowelcome=1');
  await p.waitForFunction(ed => typeof Game !== 'undefined' && !!Game.screen && window.islamDunkNative && islamDunkNative.edition === ed, iap ? 'demo' : 'full', { timeout: 30000 });
  await p.evaluate(() => document.fonts.load('40px "Lilita One"'));
  fs.mkdirSync(path.join(OUT, size), { recursive: true });
  if (iap) {                                                           // the purchase's review screenshot: the free game's offer
    await p.evaluate(() => { goTitle(); demoWall('Tournament'); });
    await p.waitForTimeout(900);
    const out = path.join(OUT, '..', 'iap-review.png');
    await p.screenshot({ path: out }); await ctx.close();
    return { made: [out], errs };
  }
  for (const [file, setup] of SHOTS) {
    if (only.length && !only.includes(file.replace(/^\d+-/, ''))) continue;
    const js = setup === ACTION ? setup : (SCREENS.find(s => s[0] === setup) || [])[1];
    if (!js) { errs.push(`${file}: no screen "${setup}" in tests/phone-audit.mjs`); continue; }
    const bad = await p.evaluate(js => { try { (0, eval)(js); return null; } catch (e) { return String(e && e.message || e); } }, js);
    if (bad) { errs.push(`${file}: ${bad}`); continue; }
    await p.evaluate(() => { if (typeof _achQ !== 'undefined') _achQ.length = 0; });
    await p.waitForTimeout(setup === ACTION ? 120 : 900);             // a screen's transition; the dunk as it was stopped
    await p.evaluate(() => { if (typeof _achQ !== 'undefined') _achQ.length = 0; });   // (achievements the setups earned: no toasts)
    await p.waitForTimeout(100);
    const out = path.join(OUT, size, file + '.png');
    await p.screenshot({ path: out });
    await p.evaluate(() => { if (window.__um) { updateMatch = window.__um; window.__um = null; } });
    made.push(out);
  }
  await ctx.close();
  // check the size Apple asks for
  for (const f of made) { const b = fs.readFileSync(f), w = b.readUInt32BE(16), h = b.readUInt32BE(20); if (w !== px[0] || h !== px[1]) errs.push(`${path.basename(f)}: ${w}x${h}, not ${px.join('x')}`); }
  return { made, errs };
}

if (process.argv[1] && process.argv[1].endsWith('appstore-shots.mjs')) {
  const only = String(arg('--only', '')).split(',').map(s => s.trim()).filter(Boolean);
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const all = [], errs = [];
  for (const s of SIZES) { const r = await shoot(browser, s, only); all.push([s[0], r.made]); errs.push(...r.errs.map(e => s[0] + ': ' + e)); }
  if (!only.length || only.includes('iap')) { const r = await shoot(browser, SIZES[0], [], true); errs.push(...r.errs.map(e => 'iap: ' + e)); }
  // a contact sheet: each size's shots in a row, small
  const sheet = await browser.newPage({ viewport: { width: 1600, height: 400 } });
  const img = f => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');
  await sheet.setContent(`<body style="margin:0;background:#111;color:#ccc;font:14px sans-serif">${all.map(([n, fs_]) => `<div style="padding:8px">${n}</div><div style="display:flex;flex-wrap:wrap;gap:6px;padding:0 8px 8px">${fs_.map(f => `<img src="${img(f)}" style="height:${n.startsWith('ipad') ? 220 : 160}px">`).join('')}</div>`).join('')}</body>`);
  await sheet.screenshot({ path: path.join(OUT, 'contact-sheet.png'), fullPage: true });
  await browser.close();
  console.log(all.map(([n, f]) => `${n}: ${f.length} shots`).join(', ') + ' in ' + path.relative(ROOT, OUT));
  if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
}
