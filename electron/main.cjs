// Islam Dunk desktop (Electron main process).
// - One game window: 16:9, resizable, remembers its size/position/fullscreen; F11 toggles fullscreen.
// - Menu: Game (fullscreen, quit), View (window size presets; reload + devtools in dev builds).
// - Saves: the game's save data is written to a JSON file in the user data folder
//   (<userData>/saves/islamdunk-save.json, atomic writes + one backup), via the preload bridge.
//   localStorage stays as the in-page store and the web build's only store.
// - Security: context isolation, sandboxed renderer, no Node in the page, external links open in the
//   system browser, no in-app navigation away from the game.
// - Steam (electron/steam.cjs): achievements and the overlay when started with a Steam App ID and Steam running;
//   off otherwise. Cloud saves: Steam Auto-Cloud on the save folder (steam/README.md).
const { app, BrowserWindow, Menu, ipcMain, shell, screen, dialog, clipboard } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { steamStart, steamIpc, steamInfo, steamStore } = require('./steam.cjs');
// the edition: the full game, or the free demo (docs/plans/steam.md, step 3). The demo's build sets it in its
// package.json (scripts/build-steam.mjs); ISLAMDUNK_EDITION overrides it for tests. Both editions keep the same app
// name, so they share one folder; each keeps its own save file (the demo's is never in Steam Cloud), and the full game
// takes the demo's progress the first time it starts (Store.init). ISLAMDUNK_EDITION is ignored in a packaged app
// (it would unlock the demo).
const PKG = (() => { try { return require('../package.json'); } catch (e) { return {}; } })();
const EDITION = (() => { const e = (!app.isPackaged && process.env.ISLAMDUNK_EDITION) || PKG.islamdunkEdition; return e === 'demo' ? 'demo' : 'full'; })();
const STEAM_BUILD = PKG.islamdunkStore === 'steam';                // the builds made for Steam (npm run build:steam)
const TITLE = EDITION === 'demo' ? 'Islam Dunk Demo' : 'Islam Dunk';

const DEV_URL = process.env.ISLAMDUNK_DEV_URL || '';              // set by `npm run electron:dev`
const RENDERER = path.join(__dirname, '..', 'dist', 'electron', 'index.html');
const ICON = path.join(__dirname, '..', 'assets', 'icons', 'icon-512.png');
const SIZES = [[1280, 720], [1600, 900], [1920, 1080], [2560, 1440]];

app.setName('Islam Dunk');
if (process.env.ISLAMDUNK_USER_DATA) app.setPath('userData', process.env.ISLAMDUNK_USER_DATA);   // tests: isolated save folder
const QUERY = process.env.ISLAMDUNK_QUERY || '';                                                 // tests: e.g. net=loop
// one copy at a time (the demo and the full game included: they share the folder). The copy that doesn't get the lock,
// or that Steam is about to start again (restartAppIfNecessary), stops here and starts nothing.
const LOCK = app.requestSingleInstanceLock({ edition: EDITION });
let STOP = !LOCK;
if (!STOP && steamStart(app, EDITION, STEAM_BUILD).relaunch) STOP = true;   // (before ready: the overlay sets command-line switches)
if (STOP) { if (LOCK) app.releaseSingleInstanceLock(); app.exit(0); }
// Linux: Chromium's setuid helper isn't in the Steam depot; without it Chromium uses its user-namespace sandbox. Where
// that's unavailable too, it would refuse to start, so only then the sandbox is switched off (docs: steam/README.md).
if (!STOP && process.platform === 'linux' && app.isPackaged && !fs.existsSync(path.join(path.dirname(process.execPath), 'chrome-sandbox')) && !userNamespaces()) app.commandLine.appendSwitch('no-sandbox');
function userNamespaces() {
  const rd = f => { try { return fs.readFileSync(f, 'utf8').trim(); } catch (e) { return null; } };
  if (rd('/proc/sys/kernel/unprivileged_userns_clone') === '0') return false;           // (Debian/Ubuntu switch)
  if (rd('/proc/sys/user/max_user_namespaces') === '0') return false;
  if (rd('/proc/sys/kernel/apparmor_restrict_unprivileged_userns') === '1') return false;   // (Ubuntu 24.04+)
  return true;
}
steamIpc(ipcMain);
ipcMain.on('app:edition', e => { e.returnValue = EDITION; });
ipcMain.on('app:storeBuild', e => { e.returnValue = STEAM_BUILD ? 'steam' : ''; });   // the game asks for online passes in store builds (src/online/pass.js)
ipcMain.on('app:store', () => steamStore(shell));
// the clipboard's text for the import screens' Paste (the page's own clipboard API wants a key press or permission;
// a controller press is neither). Read only when the player presses Paste.
ipcMain.handle('clip:read', async () => { try { return String((await clipboard.readText()) || '').slice(0, 2000000); } catch (e) { return ''; } });   // (Electron 45: readText may give a promise)

// ------------------------------------------------------------------ save file store
const Store = {
  dir: null, file: null, data: null, timer: null, backedUp: false, written: '', fails: 0, told: false,
  STAMP: 'islamdunk.saveStamp.' + EDITION,              // the page's write stamp (renderer-bridge.js), one per edition
  init() {
    this.dir = path.join(app.getPath('userData'), 'saves');
    this.file = path.join(this.dir, EDITION === 'demo' ? 'islamdunk-demo-save.json' : 'islamdunk-save.json');
    fs.mkdirSync(this.dir, { recursive: true });
    // a save written by a newer version of the game (Steam Cloud from another computer that updated first, or going
    // back to an older build): never overwritten. This copy plays on without saving and says so (ST8).
    // (.bak only when the main file can't be read: a newer .bak beside a good file of ours is just an old backup)
    for (const f of [this.file, this.file + '.bak']) { const v = this.newerThanMe(f); if (v) { this.newer = v; this.locked = true; return; } if (this.read(f)) break; }
    // what this install last wrote (its write stamp), kept beside the save but outside Steam Cloud's pattern: the page's
    // own copy may win over the file only if the file still holds that write (renderer-bridge.js)
    try { this.written = JSON.parse(fs.readFileSync(this.file + '.written', 'utf8')).stamp || ''; } catch (e) { this.written = ''; }
    this.data = this.read(this.file) || this.read(this.file + '.bak');   // fall back to the backup if the main file is damaged
    // the full game's first start on a computer that has the demo: it begins with the demo's progress (S11)
    if (!this.data && EDITION === 'full' && !fs.existsSync(this.file)) { const d = this.read(path.join(this.dir, 'islamdunk-demo-save.json')); if (d) { this.data = d; this.imported = true; this.later(); } }
  },
  SAVE_V: 1,                                            // the save file's format (data.v); bump with a migration in read()
  newerThanMe(f) { try { const o = JSON.parse(fs.readFileSync(f, 'utf8')); return o && typeof o === 'object' && typeof o.v === 'number' && o.v > this.SAVE_V ? o.v : 0; } catch (e) { return 0; } },
  read(f) { try { const o = JSON.parse(fs.readFileSync(f, 'utf8')); return o && typeof o === 'object' && o.v === 1 && o.items ? o : null; } catch (e) { return null; } },
  items() { return this.data ? this.data.items : null; },
  set(k, v) { if (this.locked) return; if (!this.data) this.data = { v: 1, items: {} }; this.data.items[k] = v; this.later(); },
  remove(k) { if (this.locked) return; if (this.data) { delete this.data.items[k]; this.later(); } },
  replace(items) { if (this.locked) return; this.data = { v: 1, items: Object.assign({}, items) }; this.later(); },
  later() { clearTimeout(this.timer); if (this.quitting) { this.flush(); return; } this.timer = setTimeout(() => this.flush(), 300); },   // (quitting: at once, the app is about to go)
  flush() {
    clearTimeout(this.timer); this.timer = null;
    if (!this.data || this.locked) return;
    try {
      // one backup per session, and only of a good file (a damaged one is kept as .broken, never copied over the backup)
      if (!this.backedUp && fs.existsSync(this.file)) { if (this.read(this.file)) fs.copyFileSync(this.file, this.file + '.bak'); else fs.copyFileSync(this.file, this.file + '.broken'); this.backedUp = true; }
      this.data.savedAt = new Date().toISOString();
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data));
      fs.renameSync(tmp, this.file);                    // atomic replace
      const st = this.data.items[this.STAMP] || '';
      if (st !== this.written) { try { fs.writeFileSync(this.file + '.written', JSON.stringify({ stamp: st })); this.written = st; } catch (e) {} }
      this.failed = ''; this.fails = 0;
    } catch (e) {
      // (the game keeps its progress in localStorage, so the next start keeps it: renderer-bridge.js. A file held for a
      // moment, by antivirus or the Steam client on Windows, is tried again in 2 s; only 3 failures in a row are
      // reported, and once a session, so the player can free space or fix the folder.)
      console.error('save failed', e);
      this.failed = (e && (e.code || e.message)) || String(e);
      if (++this.fails >= 3 && !this.told && !this.quitting && this.onFail) { this.told = true; this.onFail(this.failed); }
      if (!this.quitting) { clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 2000); }
    }
  },
};
ipcMain.on('store:load', e => { e.returnValue = Store.items(); });
ipcMain.on('store:set', (e, k, v) => { if (typeof k === 'string' && typeof v === 'string') Store.set(k, v); });
ipcMain.on('store:remove', (e, k) => { if (typeof k === 'string') Store.remove(k); });
ipcMain.on('store:replace', (e, items) => { if (items && typeof items === 'object') Store.replace(items); });
ipcMain.on('store:path', e => { e.returnValue = Store.file; });
ipcMain.on('store:state', e => { e.returnValue = { locked: !!Store.locked, newer: Store.newer || 0, failed: Store.failed || '', written: Store.written || '', stampKey: Store.STAMP }; });

// ------------------------------------------------------------------ window state
const statePath = () => path.join(app.getPath('userData'), 'window.json');
function loadState() { try { return JSON.parse(fs.readFileSync(statePath(), 'utf8')); } catch (e) { return {}; } }
function saveState(win) {
  try {
    const b = win.getNormalBounds();
    fs.writeFileSync(statePath(), JSON.stringify({ x: b.x, y: b.y, width: b.width, height: b.height, fullscreen: win.isFullScreen(), maximized: win.isMaximized() }));
  } catch (e) {}
}
function visible(st) {
  if (st.x == null) return false;
  return screen.getAllDisplays().some(d => { const a = d.workArea; return st.x < a.x + a.width - 50 && st.y < a.y + a.height - 50 && st.x + st.width > a.x + 50 && st.y > a.y - 20; });
}

// ------------------------------------------------------------------ menu
function buildMenu(win) {
  const dev = !!DEV_URL || !app.isPackaged;
  const sizeItems = SIZES.map(([w, h]) => ({
    label: `${w} × ${h}`, click: () => { if (win.isFullScreen()) win.setFullScreen(false); win.setContentSize(w, h); win.center(); },
  }));
  const template = [
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'Game', submenu: [
      { label: 'Toggle Fullscreen', accelerator: process.platform === 'darwin' ? 'Ctrl+Cmd+F' : 'F11', click: () => win.setFullScreen(!win.isFullScreen()) },
      { type: 'separator' },
      { label: 'Open Save Folder', click: () => shell.openPath(Store.dir) },
      { label: steamInfo().on ? `Steam: connected (app ${steamInfo().appId})` : 'Steam: not connected', enabled: false },   // (shows the Steam link is working)
      { type: 'separator' },
      { role: 'quit' },
    ] },
    { label: 'View', submenu: [
      { label: 'Window Size', submenu: sizeItems },
      ...(dev ? [{ type: 'separator' }, { role: 'reload' }, { role: 'forceReload' }, { role: 'toggleDevTools' }] : []),
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ------------------------------------------------------------------ window
function createWindow() {
  const st = loadState();
  const work = screen.getPrimaryDisplay().workAreaSize;
  const width = st.width || Math.min(1600, Math.round(work.width * 0.8)), height = st.height || Math.round(width * 9 / 16);
  const win = new BrowserWindow({
    width, height, minWidth: 960, minHeight: 540, ...(visible(st) ? { x: st.x, y: st.y } : {}),
    useContentSize: true, backgroundColor: '#060c14', title: TITLE, icon: ICON, show: false,
    autoHideMenuBar: true,            // the game is the UI; Alt shows the menu
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, backgroundThrottling: false },
  });
  buildMenu(win);
  win.on('page-title-updated', e => e.preventDefault());   // (the window keeps its own title: Islam Dunk or Islam Dunk Demo)
  if (st.maximized) win.maximize();
  // (a Steam Deck in Game Mode: fullscreen. Not in its Desktop Mode, where only a keyboard could leave it. docs/plans/steam.md, step 5)
  if (st.fullscreen || (process.env.SteamDeck === '1' && /gamescope/i.test(process.env.XDG_CURRENT_DESKTOP || ''))) win.setFullScreen(true);
  win.once('ready-to-show', () => win.show());
  for (const ev of ['resize', 'move', 'enter-full-screen', 'leave-full-screen']) win.on(ev, () => { clearTimeout(win._st); win._st = setTimeout(() => saveState(win), 400); });
  win.on('close', () => { saveState(win); Store.flush(); });

  // links (share link, about page) open in the system browser; the window never navigates away
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (url !== win.webContents.getURL() && !(DEV_URL && url.startsWith(DEV_URL))) e.preventDefault(); });

  if (DEV_URL) win.loadURL(DEV_URL + (QUERY ? '?' + QUERY : '')); else win.loadFile(RENDERER, QUERY ? { search: QUERY } : undefined);
  return win;
}

app.whenReady().then(() => {
  if (STOP) return;
  Store.init();
  const w = createWindow();
  const tell = (message, detail) => { if (!process.env.ISLAMDUNK_NO_DIALOGS) dialog.showMessageBox(w, { type: 'warning', message, detail }).catch(() => {}); };
  if (Store.newer) w.webContents.once('did-finish-load', () => tell('This save is from a newer version of Islam Dunk', `Your save file was made by a newer version (save format ${Store.newer}). Update the game to keep playing with it. Until then you can play, but nothing will be saved, so your save stays as it is.\n\n${Store.file}`));
  Store.onFail = why => tell('Islam Dunk couldn\'t save', `Writing your save file failed (${why}). The game keeps trying; your progress is also kept inside the game until the next start. If your disk is full, free some space.\n\n${Store.file}`);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('second-instance', (e, argv, cwd, other) => {
  const w = BrowserWindow.getAllWindows()[0]; if (!w) return;
  if (w.isMinimized()) w.restore(); w.focus();
  // the other edition was started while this one runs: say why it didn't open
  if (other && other.edition && other.edition !== EDITION) dialog.showMessageBox(w, { type: 'info', message: `${TITLE} is still open`, detail: `Close ${TITLE} to start ${other.edition === 'demo' ? 'the demo' : 'Islam Dunk'}.` }).catch(() => {});
});
app.on('before-quit', () => { Store.quitting = true; Store.flush(); });
app.on('will-quit', () => Store.flush());
app.on('window-all-closed', () => { Store.flush(); if (process.platform !== 'darwin') app.quit(); });
