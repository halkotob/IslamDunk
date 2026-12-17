// Islam Dunk desktop: Steamworks (docs/plans/steam.md, step 2), through steamworks.js.
// Off unless there's an App ID and the Steam client is running:
//   - the App ID: ISLAMDUNK_STEAM_APPID (tests, development: 480 is Valve's public test app "Spacewar"), else the
//     one Steam sets when it starts the game (SteamAppId), else electron/steam-config.json ("appId", null until Valve
//     approves the app)
//   - init fails without a running Steam client (or a broken native module): then Steam is simply off and the game
//     runs as before. Nothing here may stop the game from starting.
// When on: achievements unlock on Steam by their `api` names (src/data/achievements.js), the overlay is enabled, and
// the page can ask whether it runs on a Steam Deck. Cloud saves need no code: Steam Auto-Cloud syncs the save folder
// (configured in Steamworks, steam/README.md).
const path = require('node:path');
const fs = require('node:fs');

const Steam = { on: false, appId: null, client: null, error: '', deck: false, relaunch: false, edition: 'full', unlocked: new Set(), pass: null, passing: null };

// the edition's App ID from electron/steam-config.json (appId for the full game, demoAppId for the demo), null until set
function config() { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'steam-config.json'), 'utf8')) || {}; } catch (e) { return {}; } }
const okId = v => (Number.isInteger(v) && v > 0 ? v : null);
function configAppId(edition) { const c = config(); return okId(edition === 'demo' ? c.demoAppId : c.appId); }
// the full game's store page: in the Steam overlay when Steam is on and the App ID is known, else in the browser
function steamStore(shell) {
  const id = okId(config().appId);
  if (Steam.on && id) { try { Steam.client.overlay.activateToStore(id, 0); return 'overlay'; } catch (e) {} }
  shell.openExternal(id ? `https://store.steampowered.com/app/${id}/` : 'https://store.steampowered.com/search/?term=Islam%20Dunk');
  return 'browser';
}
// call before app 'ready' (the overlay needs command-line switches set before the GPU process starts)
// steamBuild: a build made for Steam (npm run build:steam). Other desktop builds (another store's) only start Steam when
// Steam itself started them (SteamAppId), never from the config, so they never relaunch through Steam.
// Returns Steam; Steam.relaunch is true when Steam is starting the game again itself (this copy must stop at once).
function steamStart(app, edition, steamBuild) {
  Steam.edition = edition === 'demo' ? 'demo' : 'full';
  const id = +(process.env.ISLAMDUNK_STEAM_APPID || process.env.SteamAppId || 0) || (steamBuild ? configAppId(edition) : null);
  if (!id) { Steam.error = 'no App ID'; return Steam; }
  Steam.appId = id;
  let sw;
  try { sw = require('steamworks.js'); } catch (e) { Steam.error = 'steamworks.js: ' + e.message; return Steam; }
  // a packaged build started outside Steam relaunches through Steam (Valve's recommendation), except in tests
  try { if (steamBuild && app.isPackaged && !process.env.SteamAppId && !process.env.ISLAMDUNK_STEAM_APPID && sw.restartAppIfNecessary(id)) { Steam.relaunch = true; Steam.error = 'relaunching through Steam'; return Steam; } } catch (e) {}
  try { Steam.client = sw.init(id); } catch (e) { Steam.error = 'init: ' + (e && e.message || e); return Steam; }
  Steam.on = true;
  try { sw.electronEnableSteamOverlay(); } catch (e) {}
  try { Steam.deck = !!Steam.client.utils.isSteamRunningOnSteamDeck(); } catch (e) {}
  return Steam;
}
// an achievement by its Steam API name (once per session: Steam ignores repeats, but there's no need to call it)
function steamUnlock(api) {
  if (!Steam.on || typeof api !== 'string' || !/^[A-Z0-9_]{1,64}$/.test(api) || Steam.unlocked.has(api)) return false;
  try { const ok = Steam.client.achievement.activate(api); if (ok) Steam.unlocked.add(api); return ok; } catch (e) { return false; }
}
function steamInfo() { return { on: Steam.on, appId: Steam.appId, deck: Steam.deck || process.env.SteamDeck === '1', error: Steam.on ? '' : Steam.error }; }   // (deck: Steam sets SteamDeck=1 there)
// An online pass (docs/plans/steam.md, S5; worker/ice/src/pass.js): a Steam Web API ticket, traded at the Worker for a
// pass the other player's game can check. Kept until an hour before it expires. The full game only (the demo has
// no online play, and the Worker checks ownership of the full game anyway). Resolves { pass, exp } or { error }.
// The URL: ISLAMDUNK_PASS_URL (tests), else passUrl in electron/steam-config.json.
const PASS_IDENTITY = 'islamdunk';                         // must match IDENTITY in worker/ice/src/pass.js
function passUrl() { const u = process.env.ISLAMDUNK_PASS_URL || config().passUrl; return typeof u === 'string' && /^https:\/\/[^\s]+\/pass$/.test(u) ? u : null; }
async function steamPass(fetchImpl = fetch, now = Date.now()) {
  if (Steam.pass && Steam.pass.exp * 1000 - now > 60 * 60000) return Object.assign({}, Steam.pass, { now: Math.floor(now / 1000) + Steam.passSkew });   // (the game renews 45 minutes before; this must hand it a new one by then)
  if (Steam.edition === 'demo') return { error: 'demo' };
  if (!Steam.on) return { error: 'steam-off' };
  const url = passUrl();
  if (!url) return { error: 'no-url' };
  if (Steam.passing) return Steam.passing;
  Steam.passing = (async () => {
    let ticket;
    try { ticket = await Steam.client.auth.getAuthTicketForWebApi(PASS_IDENTITY, 10); } catch (e) { return { error: 'ticket' }; }
    try {
      const hex = Buffer.from(ticket.getBytes()).toString('hex');
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10000);
      let r;
      try { r = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ store: 'steam', ticket: hex }), signal: ctl.signal }); }
      finally { clearTimeout(t); }
      const b = await r.json().catch(() => null);
      if (!r.ok || !b || typeof b.pass !== 'string' || !(b.exp > 0)) return { error: r.status === 403 ? 'not-owned' : r.status === 401 ? 'ticket' : 'server ' + r.status };
      Steam.pass = { pass: b.pass.slice(0, 400), exp: +b.exp };
      Steam.passSkew = +b.now > 0 ? Math.round(+b.now - Date.now() / 1000) : 0;   // the Worker's clock, for the game
      return Object.assign({}, Steam.pass, { now: Math.floor(Date.now() / 1000) + Steam.passSkew });
    } catch (e) { return { error: e && e.name === 'AbortError' ? 'timeout' : 'network' }; }
    finally { try { ticket.cancel(); } catch (e) {} }
  })();
  try { return await Steam.passing; } finally { Steam.passing = null; }
}
// Steam's own text entry (follow-up ST12): on a Steam Deck in Game Mode, or Big Picture, a controller can't reach a
// keyboard or the clipboard, so Import a code can also ask Steam for its gamepad keyboard.
// Resolves the text, or null when cancelled or when Steam can't show it (Steam off, desktop mode without Big Picture).
let typing = null;
async function steamTextInput(description, max) {
  if (!Steam.on || typing) return null;
  const d = String(description || '').slice(0, 120), n = Math.max(1, Math.min(8192, max | 0 || 1024));
  try { typing = Steam.client.utils.showGamepadTextInput(0, 0, d, n, ''); const t = await typing; return typeof t === 'string' ? t.slice(0, n) : null; }
  catch (e) { return null; } finally { typing = null; }
}
function steamIpc(ipcMain) {
  ipcMain.handle('steam:text', (e, description, max) => steamTextInput(description, max));
  ipcMain.on('steam:info', e => { e.returnValue = steamInfo(); });
  ipcMain.handle('steam:pass', () => steamPass());
  ipcMain.on('steam:unlock', (e, list) => { for (const a of [].concat(list || []).slice(0, 200)) steamUnlock(a); });
}
module.exports = { Steam, steamStart, steamUnlock, steamInfo, steamIpc, steamStore, steamPass, steamTextInput };
