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

const Steam = { on: false, appId: null, client: null, error: '', deck: false, unlocked: new Set() };

function configAppId() {
  try { const c = JSON.parse(fs.readFileSync(path.join(__dirname, 'steam-config.json'), 'utf8')); return c && Number.isInteger(c.appId) && c.appId > 0 ? c.appId : null; } catch (e) { return null; }
}
// call before app 'ready' (the overlay needs command-line switches set before the GPU process starts)
function steamStart(app) {
  const id = +(process.env.ISLAMDUNK_STEAM_APPID || process.env.SteamAppId || 0) || configAppId();
  if (!id) { Steam.error = 'no App ID'; return Steam; }
  Steam.appId = id;
  let sw;
  try { sw = require('steamworks.js'); } catch (e) { Steam.error = 'steamworks.js: ' + e.message; return Steam; }
  // a packaged build started outside Steam relaunches through Steam (Valve's recommendation), except in tests
  try { if (app.isPackaged && !process.env.SteamAppId && !process.env.ISLAMDUNK_STEAM_APPID && sw.restartAppIfNecessary(id)) { app.quit(); return Steam; } } catch (e) {}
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
function steamInfo() { return { on: Steam.on, appId: Steam.appId, deck: Steam.deck, error: Steam.on ? '' : Steam.error }; }
function steamIpc(ipcMain) {
  ipcMain.on('steam:info', e => { e.returnValue = steamInfo(); });
  ipcMain.on('steam:unlock', (e, list) => { for (const a of [].concat(list || []).slice(0, 200)) steamUnlock(a); });
}
module.exports = { Steam, steamStart, steamUnlock, steamInfo, steamIpc };
