// Islam Dunk for iPhone and iPad: the app's bridge, inlined before the game in the iOS build only (vite --mode ios).
// (docs/plans/app-store.md, steps 2-3.) It plays the part electron/preload.cjs + renderer-bridge.js play on desktop:
//   * window.islamDunkNative: platform 'ios', the edition, no store build yet (online passes for the App Store are
//     step 5: until then the app asks for no pass, like the web build), and storage.
//   * The save FILE is the source of truth, not the web view's localStorage (iOS may clear a web view's storage when
//     the device is short of space). The file is the desktop app's format ({ v: 1, items: { key: value }, savedAt }),
//     in the app's Library folder (backed up by iCloud Backup, never shown in Files): Library/saves/islamdunk-save.json.
//   * Reading a file in the app is asynchronous, and the game reads localStorage synchronously from its first line.
//     So the game is shipped as text (<script type="text/plain" id="islamdunk-game">) and started here, once the
//     file has been copied into localStorage. Started that way it runs exactly as an inline script: same global scope.
//   * Writes are mirrored to the file 300 ms after the last change (as on desktop), one write at a time: a temp file
//     renamed over the save. Once per session, before the first write, a good save is copied to .bak (a damaged one
//     to .broken). The app going to the background writes at once.
// Outside the app (a browser, a test with no Capacitor) the bridge only starts the game: localStorage as on the web.
(function () {
  'use strict';
  var cap = window.Capacitor;
  var native = !!(cap && cap.isNativePlatform && cap.isNativePlatform() && cap.nativePromise);
  var DIR = 'LIBRARY', FILE = 'saves/islamdunk-save.json';

  function startGame() {
    var el = document.getElementById('islamdunk-game');
    if (!el || el.dataset.started) return;
    el.dataset.started = '1';
    var s = document.createElement('script');
    s.text = el.textContent;
    el.textContent = '';                                   // (the 2 MB of text isn't kept twice)
    document.body.appendChild(s);
  }

  if (!native) { startGame(); return; }

  // the home-screen web app's checks (mobile-fit.js, v9173-save-safe.js) read navigator.standalone: the app is
  // always fullscreen and its storage is the file, so no Add to Home Screen tip, sheet or note
  try { Object.defineProperty(navigator, 'standalone', { get: function () { return true; }, configurable: true }); } catch (e) {}

  var fsCall = function (method, opts) { return cap.nativePromise('Filesystem', method, opts); };
  function parse(text) {
    try { var o = JSON.parse(text); return o && typeof o === 'object' && o.v === 1 && o.items && typeof o.items === 'object' ? o : null; } catch (e) { return null; }
  }
  function readFile(path) {
    return fsCall('readFile', { path: path, directory: DIR, encoding: 'utf8' }).then(function (r) { return { text: r.data, data: parse(r.data) }; }, function () { return null; });
  }

  var Store = {
    data: null, timer: null, writing: null, again: false, backedUp: false, fileExisted: false,
    items: function () { return this.data ? this.data.items : null; },
    set: function (k, v) { if (!this.data) this.data = { v: 1, items: {} }; this.data.items[k] = v; this.later(); },
    remove: function (k) { if (this.data) { delete this.data.items[k]; this.later(); } },
    replace: function (items) { this.data = { v: 1, items: Object.assign({}, items) }; this.later(); },
    later: function () { var S = this; clearTimeout(S.timer); S.timer = setTimeout(function () { S.flush(); }, 300); },
    flush: function () {
      var S = this;
      clearTimeout(S.timer); S.timer = null;
      if (!S.data) return Promise.resolve();
      if (S.writing) { S.again = true; return S.writing; }                         // one write at a time; the next follows
      S.writing = S.backup().then(function () {
        S.data.savedAt = new Date().toISOString();
        var text = JSON.stringify(S.data);
        return fsCall('writeFile', { path: FILE + '.tmp', directory: DIR, encoding: 'utf8', recursive: true, data: text })
          .then(function () { return fsCall('rename', { from: FILE + '.tmp', to: FILE, directory: DIR, toDirectory: DIR }); })
          .then(function () { S.fileExisted = true; });
      }).catch(function (e) { console.error('[islamdunk] save failed', e); }).then(function () {
        S.writing = null;
        if (S.again) { S.again = false; return S.flush(); }
      });
      return S.writing;
    },
    // once a session, before the first write: a good file becomes the backup, a damaged one is kept as .broken
    backup: function () {
      var S = this;
      if (S.backedUp || !S.fileExisted) { S.backedUp = true; return Promise.resolve(); }
      S.backedUp = true;
      return readFile(FILE).then(function (r) {
        if (!r) return;
        return fsCall('copy', { from: FILE, to: FILE + (r.data ? '.bak' : '.broken'), directory: DIR, toDirectory: DIR });
      }).catch(function () {});
    },
  };

  window.islamDunkNative = {
    platform: 'ios',
    edition: 'full',                                       // (the free tier and its unlock: step 4)
    storeBuild: '',                                        // (App Store passes for online play: step 5)
    store: function () {},
    storage: {
      load: function () { return Store.items(); },
      set: function (k, v) { Store.set(String(k), String(v)); },
      remove: function (k) { Store.remove(String(k)); },
      replace: function (items) { Store.replace(items); },
      path: function () { return 'Library/' + FILE; },
      flush: function () { return Store.flush(); },
    },
  };

  // the app is leaving the screen (home, app switcher, a call): write now, it may not come back
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') Store.flush(); });
  window.addEventListener('pagehide', function () { Store.flush(); });

  function mirror() {
    var ls;
    try { ls = window.localStorage; } catch (e) { return; }
    var P = Storage.prototype, set = P.setItem, rem = P.removeItem, clr = P.clear;
    var items = Store.items();
    if (items) {
      clr.call(ls);
      for (var k in items) if (Object.prototype.hasOwnProperty.call(items, k)) set.call(ls, k, items[k]);
    } else {
      // first start with no file: keep whatever the web view already holds (nothing, on a new install)
      var all = {};
      for (var i = 0; i < ls.length; i++) { var key = ls.key(i); all[key] = ls.getItem(key); }
      Store.replace(all);
    }
    P.setItem = function (k, v) { set.call(this, k, v); if (this === ls) Store.set(String(k), String(v)); };
    P.removeItem = function (k) { rem.call(this, k); if (this === ls) Store.remove(String(k)); };
    P.clear = function () { clr.call(this); if (this === ls) Store.replace({}); };
  }

  readFile(FILE).then(function (main) {
    Store.fileExisted = !!main;
    if (main && main.data) return main.data;
    return readFile(FILE + '.bak').then(function (bak) {                         // a damaged or missing file: the backup
      if (main && !main.data) console.warn('[islamdunk] the save file could not be read; ' + (bak && bak.data ? 'using the backup' : 'no backup'));
      return bak && bak.data;
    });
  }).then(function (data) {
    Store.data = data || null;
    try { mirror(); } catch (e) { console.warn('[islamdunk] save file unavailable, using localStorage only', e); }
  }, function (e) {
    console.warn('[islamdunk] save file unavailable, using localStorage only', e);
  }).then(startGame, startGame);
})();
