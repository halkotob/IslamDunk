// Steam in the desktop app (docs/plans/steam.md, step 2), without a Steam client (CI, this container):
//   node tests/steam-desktop.mjs [--packaged [folder]]     (xvfb-run -a on a headless Linux box)
// 1. No App ID: Steam is off ("no App ID"), the game runs, achievements unlock as before.
// 2. App ID 480 (Valve's test app) with no Steam client running: steamworks.js and its native module LOAD from the
//    package (the error is Steam's own "init" failure, not a missing module), Steam is off, the game runs, unlocking
//    an achievement doesn't throw, and the page has no errors.
// With Steam running on a real computer, step 2 unlocks on Steam: steam/README.md, "Testing with Steam".
import { _electron as electron } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const i = process.argv.indexOf('--packaged'), PACKAGED = i > 0;
const DIR = PACKAGED ? path.resolve(ROOT, process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : 'release/steam/full/linux-unpacked') : null;
const results = []; let failed = 0;
const check = (name, ok, detail = '') => { results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (!ok) failed++; };

async function run(appId) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'islamdunk-steam-'));
  const env = { ...process.env, ISLAMDUNK_USER_DATA: userData }; delete env.ISLAMDUNK_DEV_URL; delete env.SteamAppId; delete env.ISLAMDUNK_STEAM_APPID;
  if (appId) env.ISLAMDUNK_STEAM_APPID = String(appId);
  const root = typeof process.getuid === 'function' && process.getuid() === 0, noSb = !PACKAGED ? root : (root || !fs.existsSync(path.join(DIR, 'chrome-sandbox')));
  const args = noSb ? ['--no-sandbox'] : [];
  const app = await electron.launch(PACKAGED ? { executablePath: path.join(DIR, 'islam-dunk'), args, env } : { args: [ROOT, ...args], env, cwd: ROOT });
  const errs = []; const p = await app.firstWindow();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await p.waitForFunction(() => typeof Game !== 'undefined' && Game.screen !== undefined, null, { timeout: 30000 });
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
const b = await run(480);
check('App ID 480 without a Steam client: steamworks.js loads, init fails quietly, the game runs',
  b.info && !b.info.on && b.info.appId === 480 && /^init:/.test(b.info.error) && !b.page.on && b.steps && b.unlocked && !b.threw && !b.errs.length, JSON.stringify(b));
console.log(`Steam in the desktop app ${PACKAGED ? '(packaged: ' + path.relative(ROOT, DIR) + ')' : '(electron .)'}\n` + results.join('\n') + `\n\n${failed ? 'FAILED' : 'ALL PASSED'}`);
process.exit(failed ? 1 : 0);
