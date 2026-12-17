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
  if (o.page) { const v = o.drive ? await o.drive(p, app) : await p.evaluate(o.page); await new Promise(res => setTimeout(res, 800)); await app.close(); if (!o.userData) fs.rmSync(userData, { recursive: true, force: true }); return { title, v, errs }; }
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
// the Content-Security-Policy (ST9): an injected inline script doesn't run, other hosts can't be reached, frames are
// refused; the game's own scripts run (it started)
{
  const r = await run(null, { page: async () => {
    const meta = !!document.querySelector('meta[http-equiv="Content-Security-Policy"]');
    const s = document.createElement('script'); s.textContent = 'window.__injected = 1'; document.head.appendChild(s);
    let fetched = 'ok'; try { await fetch('https://example.com/x'); } catch (e) { fetched = 'blocked'; }
    return { meta, injected: window.__injected === 1, fetched, game: typeof Game !== 'undefined' };   // (eval can't be checked from here: the test's own evaluate runs outside the page's policy)
  } });
  check('security policy: the game runs; injected scripts and other hosts are refused', r.v.meta && !r.v.injected && r.v.fetched === 'blocked' && r.v.game, JSON.stringify(r.v));
}
// text entry with a controller (ST12): Paste reads the clipboard through the app, so a code copied anywhere imports
// with the pad's A, no Ctrl+V; and the career's Paste code the same way
{
  const r = await run(null, { page: true, drive: async (p, app) => {
    const code = await p.evaluate(() => csShareCode('team', { name: 'Masjid Al-Clip', short: 'CLIP', c1: TEAMS[0].c1, c2: TEAMS[0].c2, crest: TEAMS[0].crest, roster: [{ k: 'team', t: 0, i: 0 }, { k: 'team', t: 0, i: 1 }] }));
    await app.evaluate(({ clipboard }, c) => clipboard.writeText(c), code);
    await p.evaluate(() => { goTitle(); openCS(0); openCSImport(); csPasteButton(); });
    await p.waitForFunction(() => CSUI.imp && CSUI.imp.msg, null, { timeout: 5000 }).catch(() => {});
    const team = await p.evaluate(() => ({ msg: CSUI.imp.msg, teams: csLoad().teams.map(t => t.name) }));
    await app.evaluate(({ clipboard }) => clipboard.writeText(''));
    await p.evaluate(() => { CSUI.imp = { msg: '' }; csPasteButton(); });
    await p.waitForFunction(() => CSUI.imp && CSUI.imp.msg, null, { timeout: 5000 }).catch(() => {});
    const empty = await p.evaluate(() => CSUI.imp.msg);
    const exp = await p.evaluate(() => ssExportText());
    await app.evaluate(({ clipboard }, c) => clipboard.writeText(c), exp);
    await p.evaluate(() => { openSaveImport(() => goTitle()); ssPaste(); });
    await p.waitForFunction(() => SaveIO.pending || SaveIO.msg, null, { timeout: 5000 }).catch(() => {});
    const career = await p.evaluate(() => ({ pending: !!SaveIO.pending, msg: SaveIO.msg }));
    return { team, empty, career };
  } });
  check('controller text entry: Paste reads the clipboard through the app (a team code, an empty clipboard, a career code)', r.v.team.teams.includes('Masjid Al-Clip') && /empty/.test(r.v.empty) && r.v.career.pending && !r.errs.length, JSON.stringify(r.v));
}
// the save file (ST8): a save from a newer version is never overwritten, and a session whose writes failed keeps its
// progress at the next start (the page's copy is newer than the file's)
{
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'islamdunk-st8-')), dirS = path.join(ud, 'saves'), file = path.join(dirS, 'islamdunk-save.json');
  fs.mkdirSync(dirS, { recursive: true });
  const future = JSON.stringify({ v: 2, items: { 'islamdunk.future': 'kept' }, savedAt: 'later' });
  fs.writeFileSync(file, future);
  const n = await run(null, { userData: ud, env: { ISLAMDUNK_NO_DIALOGS: '1' }, page: () => { localStorage.setItem('islamdunk.st8', 'a'); Ach.unlock('first_dunk'); return { state: window.islamDunkNative.storage.state(), runs: Game.screen !== undefined }; } });
  const untouched = fs.readFileSync(file, 'utf8') === future && !fs.existsSync(file + '.bak');
  const noStamp = await run(null, { userData: ud, env: { ISLAMDUNK_NO_DIALOGS: '1' }, page: () => localStorage.getItem('islamdunk.saveStamp.full') });
  n.v.stamp = noStamp.v;
  check('save file: one from a newer version is left as it is (the game runs, saves nothing)', n.v.state.locked && n.v.state.newer === 2 && n.v.runs && untouched && !n.v.stamp && !n.errs.length, JSON.stringify(Object.assign({ untouched }, n.v)));
  // a good save, then a session whose writes fail (the .tmp path is a folder), then a start with writing fixed
  fs.writeFileSync(file, JSON.stringify({ v: 1, items: { 'islamdunk.st8': 'old' } }));
  fs.rmSync(file + '.bak', { force: true });
  await run(null, { userData: ud, env: { ISLAMDUNK_NO_DIALOGS: '1' }, page: () => localStorage.getItem('islamdunk.st8') });
  fs.mkdirSync(file + '.tmp');
  const f1 = await run(null, { userData: ud, env: { ISLAMDUNK_NO_DIALOGS: '1' }, page: async () => { localStorage.setItem('islamdunk.st8', 'new'); await new Promise(r => setTimeout(r, 700)); return window.islamDunkNative.storage.state(); } });
  const stale = JSON.parse(fs.readFileSync(file, 'utf8')).items['islamdunk.st8'];
  fs.rmSync(file + '.tmp', { recursive: true, force: true });
  const f2 = await run(null, { userData: ud, env: { ISLAMDUNK_NO_DIALOGS: '1' }, page: async () => { const v = localStorage.getItem('islamdunk.st8'); await new Promise(r => setTimeout(r, 700)); return v; } });
  const healed = JSON.parse(fs.readFileSync(file, 'utf8')).items['islamdunk.st8'];
  check('save file: writes that failed (reported) don\'t lose the session: the next start keeps it and writes it back', !!f1.v.failed && stale !== 'new' && f2.v === 'new' && healed === 'new' && !f2.errs.length, JSON.stringify({ failed: f1.v.failed, fileAfterFail: stale, nextStart: f2.v, fileAfter: healed }));
  // the file changed elsewhere (Steam Cloud from another computer, whose clock may be hours behind): the file wins,
  // even though this page has later writes
  fs.writeFileSync(file, JSON.stringify({ v: 1, items: { 'islamdunk.st8': 'cloud', 'islamdunk.saveStamp.full': '1000' } }));
  const c1 = await run(null, { userData: ud, env: { ISLAMDUNK_NO_DIALOGS: '1' }, page: () => localStorage.getItem('islamdunk.st8') });
  check('save file: a file changed on another computer wins over this page, whatever the clocks say', c1.v === 'cloud', JSON.stringify({ page: c1.v }));
  // the demo and the full game share the page's storage: a demo session doesn't overwrite the full game's save
  await run(null, { userData: ud, env: { ISLAMDUNK_NO_DIALOGS: '1' }, page: async () => { localStorage.setItem('islamdunk.st8', 'full'); await new Promise(r => setTimeout(r, 700)); } });
  // (packaged: the demo app itself, as ISLAMDUNK_EDITION only works unpackaged)
  const demoApp = PACKAGED ? { dir: path.join(ROOT, 'release/steam/demo/linux-unpacked'), exe: 'islam-dunk-demo' } : {};
  await run(null, { ...demoApp, userData: ud, env: { ISLAMDUNK_NO_DIALOGS: '1', ISLAMDUNK_EDITION: 'demo' }, page: async () => { localStorage.setItem('islamdunk.st8', 'demo'); await new Promise(r => setTimeout(r, 700)); } });
  const c2 = await run(null, { userData: ud, env: { ISLAMDUNK_NO_DIALOGS: '1' }, page: () => localStorage.getItem('islamdunk.st8') });
  const fileNow = JSON.parse(fs.readFileSync(file, 'utf8')).items['islamdunk.st8'];
  check('save file: a demo session in between leaves the full game\'s save as it was', c2.v === 'full' && fileNow === 'full', JSON.stringify({ page: c2.v, file: fileNow }));
  fs.rmSync(ud, { recursive: true, force: true });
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
