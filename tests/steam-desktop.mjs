// Steam in the desktop app (docs/plans/steam.md, step 2), without a Steam client (CI, this container):
//   node tests/steam-desktop.mjs [--packaged [folder]]     (xvfb-run -a on a headless Linux box)
// 1. No App ID: Steam is off ("no App ID"), the game runs, achievements unlock as before.
// 2. App ID 480 (Valve's test app) with no Steam client running: steamworks.js and its native module LOAD from the
//    package (the error is Steam's own "init" failure, not a missing module), Steam is off, the game runs, unlocking
//    an achievement doesn't throw, and the page has no errors.
// 3. (packaged, when release/steam/demo/linux-unpacked exists) the demo edition: its window is "Islam Dunk Demo", the
//    page knows it's the demo (DEMO, the menu's locks), and what it earns (an achievement, a career) is there when the
//    full game then starts on the same computer: the demo writes only islamdunk-demo-save.json (never the file Steam
//    Cloud syncs), and the full game's first start takes it (docs/plans/steam.md, S11).
// With Steam running on a real computer, step 2 unlocks on Steam: steam/README.md, "Testing with Steam".
import { _electron as electron } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const i = process.argv.indexOf('--packaged'), PACKAGED = i > 0;
const DIR = PACKAGED ? path.resolve(ROOT, process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : 'release/steam/full/linux-unpacked') : null;
const STEAM_BUILD_DIR = PACKAGED && /release[\\/]steam[\\/]/.test(DIR);   // npm run build:steam's folders (islamdunkStore=steam)
const results = []; let failed = 0;
const check = (name, ok, detail = '') => { results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (!ok) failed++; };

async function run(appId, o = {}) {
  const userData = o.userData || fs.mkdtempSync(path.join(os.tmpdir(), 'islamdunk-steam-')), dir = o.dir || DIR, exe = o.exe || 'islam-dunk';
  const env = { ...process.env, ISLAMDUNK_USER_DATA: userData }; delete env.ISLAMDUNK_DEV_URL; delete env.SteamAppId; delete env.ISLAMDUNK_STEAM_APPID;
  if (appId) env.ISLAMDUNK_STEAM_APPID = String(appId);
  Object.assign(env, o.env || {});
  const root = typeof process.getuid === 'function' && process.getuid() === 0, noSb = !PACKAGED ? root : (root || !fs.existsSync(path.join(dir, 'chrome-sandbox')));
  const args = noSb ? ['--no-sandbox'] : [];
  const app = await electron.launch(PACKAGED ? { executablePath: path.join(dir, exe), args, env } : { args: [ROOT, ...args], env, cwd: ROOT });
  const errs = []; const p = await app.firstWindow();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await p.waitForFunction(() => typeof Game !== 'undefined' && Game.screen !== undefined, null, { timeout: 30000 });
  const title = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle());
  if (o.page) { const v = o.drive ? await o.drive(p) : await p.evaluate(o.page); await new Promise(res => setTimeout(res, 800)); await app.close(); if (!o.userData) fs.rmSync(userData, { recursive: true, force: true }); return { title, v, errs }; }
  const r = await p.evaluate(() => {
    const info = window.islamDunkNative && window.islamDunkNative.steam ? window.islamDunkNative.steam.info() : null;
    newMatch(TEAMS[0], TEAMS[1], { humans: [], fmt: { format: 'quarters', len: 30 } }); for (let n = 0; n < 600; n++) updateMatch(STEP);
    let threw = null; try { Ach.unlock('first_dunk'); } catch (e) { threw = String(e); }
    return { info, page: { on: STEAM.on }, steps: M.time > 5, unlocked: Ach.has('first_dunk'), threw };
  });
  await new Promise(res => setTimeout(res, 500));
  await app.close(); fs.rmSync(userData, { recursive: true, force: true });
  return Object.assign(r, { errs });
}
const a = await run(null);
check('no App ID: Steam off, the game runs', a.info && !a.info.on && a.info.error === 'no App ID' && !a.page.on && a.steps && a.unlocked && !a.threw && !a.errs.length, JSON.stringify(a));
// the online pass bridge: a Steam build says so (storeBuild), and with Steam off asks for no ticket and gets no pass
{
  const r = await run(null, { page: async () => { const n = window.islamDunkNative; return { store: n.storeBuild, pass: await n.steam.pass(), need: Pass.need() }; } });
  check('online pass: a Steam build, Steam off: no pass ("steam-off"), online as before until the key is set', r.v.store === (STEAM_BUILD_DIR ? 'steam' : '') && r.v.pass && r.v.pass.error === 'steam-off' && r.v.need === false && !r.errs.length, JSON.stringify(r.v));
}
const b = await run(480);
// a Steam Deck (Steam sets SteamDeck=1): the pad's prompts from the start, a trackpad (mouse) click keeps them, a key press
// shows the keyboard's
const k = await run(null, { env: { SteamDeck: '1' }, page: true, drive: async p => {
  const at0 = await p.evaluate(() => [Input.lastDev, window.islamDunkNative.steam.info().deck]);
  const b = await p.evaluate(() => { const r = document.getElementById('game').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  await p.mouse.click(b[0], b[1]); await new Promise(r => setTimeout(r, 150)); const afterMouse = await p.evaluate(() => Input.lastDev);
  await p.keyboard.press('ArrowDown'); await new Promise(r => setTimeout(r, 150)); const afterKey = await p.evaluate(() => Input.lastDev);
  return { start: at0[0], deck: at0[1], afterMouse, afterKey }; } });
check('Steam Deck: the pad\'s prompts from the start and after a trackpad click; a key shows the keyboard\'s',
  k.v.deck && k.v.start === 'pad' && k.v.afterMouse === 'pad' && k.v.afterKey === 'kb' && !k.errs.length, JSON.stringify(k));
const DEMO_DIR = path.join(ROOT, 'release/steam/demo/linux-unpacked');
if (PACKAGED && fs.existsSync(path.join(DEMO_DIR, 'islam-dunk-demo'))) {
  const shared = fs.mkdtempSync(path.join(os.tmpdir(), 'islamdunk-demo-'));
  const d = await run(null, { dir: DEMO_DIR, exe: 'islam-dunk-demo', userData: shared, page: () => {
    const locked = []; const walk = L => { for (const e of L) { if (e.locked) locked.push(e.label); if (e.sub) walk(e.sub); } }; walk(TITLE_MENU());
    Ach.unlock('first_three'); C = freshCareer(); C.name = 'Demo player'; C.gamesPlayed = 1; saveCareer();
    return { edition: window.islamDunkNative.edition, demo: DEMO, locked: locked.length, ach: Ach.has('first_three') }; } });
  const files = fs.readdirSync(path.join(shared, 'saves')).sort();   // the demo writes only its own file (never the one Steam Cloud syncs)
  const f = await run(null, { userData: shared, page: () => ({ edition: window.islamDunkNative.edition, demo: DEMO, ach: Ach.has('first_three'), career: loadCareer(SAVE_AUTO) ? C.name + '/' + C.gamesPlayed : null }) });
  fs.rmSync(shared, { recursive: true, force: true });
  check('the demo: its own window title and locks; the full game starts with what the demo earned',
    files.includes('islamdunk-demo-save.json') && !files.includes('islamdunk-save.json') && d.title === 'Islam Dunk Demo' && d.v.edition === 'demo' && d.v.demo && d.v.locked >= 8 && d.v.ach && f.title === 'Islam Dunk' && f.v.edition === 'full' && !f.v.demo && f.v.ach && f.v.career === 'Demo player/1' && !d.errs.length && !f.errs.length,
    JSON.stringify({ demoFiles: files, demo: d, full: f }));
}
check('App ID 480 without a Steam client: steamworks.js loads, init fails quietly, the game runs',
  b.info && !b.info.on && b.info.appId === 480 && /^init:/.test(b.info.error) && !b.page.on && b.steps && b.unlocked && !b.threw && !b.errs.length, JSON.stringify(b));
console.log(`Steam in the desktop app ${PACKAGED ? '(packaged: ' + path.relative(ROOT, DIR) + ')' : '(electron .)'}\n` + results.join('\n') + `\n\n${failed ? 'FAILED' : 'ALL PASSED'}`);
process.exit(failed ? 1 : 0);
