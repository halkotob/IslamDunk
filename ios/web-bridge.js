// Islam Dunk for iPhone and iPad: the app's bridge, inlined before the game in the iOS build only (vite --mode ios).
// (docs/plans/app-store.md, steps 2-3.) It plays the part electron/preload.cjs + renderer-bridge.js play on desktop:
//   * window.islamDunkNative: platform 'ios', the edition, the store build, storage, and the app's own calls
//     (ios/App/App/IslamDunkPlugin.swift): the unlock (StoreKit 2), the online pass, Game Center and haptics.
//   * The edition (step 4, A1): free to download, the full game one purchase. Before the game starts, StoreKit says
//     whether this Apple account owns the full game ('full') or not ('demo': src/core/demo.js locks the rest, and its
//     Get the full game buys it here). StoreKit answers offline from the device's own record; if it can't answer at
//     all, the last answer kept in the save is used. A purchase or a restore that unlocks it reloads the page (the
//     save is written first), so the game starts again as the full game, on the title screen.
//     IOS_MODEL 'paid' (a paid app, no purchase in the app) makes every copy the full game.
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
  var IOS_MODEL = 'unlock';                                // 'unlock': free + one purchase (A1); 'paid': a paid app
  var PASS_URL = 'https://islamdunk-ice.islamdunk.workers.dev/pass';   // the Worker (worker/ice/src/pass.js), as electron/steam-config.json
  var OWNED_KEY = 'islamdunk.ios.owned';                   // the last answer StoreKit gave ('1' / '0'), for when it can't answer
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

  var me = function (method, opts) { return cap.nativePromise('IslamDunk', method, opts || {}); };
  var say = function (m) { try { if (typeof toast === 'function') toast(m); } catch (e) {} };
  var buying = false;
  // owned: the purchase (or a restore) unlocked the game. The save is written, then the game starts again as the full game.
  function unlocked() {
    try { localStorage.setItem(OWNED_KEY, '1'); } catch (e) {}
    try { sessionStorage.setItem('islamdunk.ios.justUnlocked', '1'); } catch (e) {}
    return Store.flush().then(function () { location.reload(); });
  }
  var N = window.islamDunkNative = {
    platform: 'ios',
    edition: 'full',                                       // (set before the game starts, from StoreKit: below)
    storeBuild: 'appstore',                                // online passes come from the App Store (step 5; src/online/pass.js)
    price: '',                                             // the unlock's price in this App Store's currency, when known
    // Get the full game: Apple's purchase sheet
    store: function () {
      if (buying) return; buying = true;
      me('storeBuy').then(function (r) {
        buying = false;
        if (r && r.owned) return unlocked();
        if (r && r.outcome === 'pending') say('Waiting for approval. The full game unlocks as soon as the purchase is approved.');
        else if (r && r.outcome === 'none') say('The App Store isn’t answering right now. Try again in a moment.');
      }, function (e) { buying = false; say('The purchase didn’t go through: ' + ((e && e.message) || 'the App Store is unavailable') + '.'); });
    },
    // Restore Purchases (Settings): resolves true when the full game is owned
    restore: function () {
      return me('storeRestore').then(function (r) {
        if (r && r.owned) { if (N.edition !== 'full') unlocked(); else say('Your full game is restored.'); return true; }
        try { localStorage.setItem(OWNED_KEY, '0'); } catch (e) {}
        say('No purchase of the full game was found for this Apple account.'); return false;
      }, function (e) { say('Couldn’t reach the App Store: ' + ((e && e.message) || 'try again later') + '.'); return false; });
    },
    // the online pass (src/online/pass.js): the App Store's signed transaction, traded at the Worker
    pass: function () {
      if (N.edition !== 'full') return Promise.resolve({ error: 'demo' });
      return me('storeReceipt').then(function (r) {
        if (!r || !r.jws) return { error: 'not-owned' };
        return fetch(PASS_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ store: 'appstore', jws: r.jws }) })
          .then(function (res) { return res.json().catch(function () { return {}; }).then(function (j) { return res.ok && j && j.pass ? { pass: j.pass, exp: j.exp } : { error: (j && j.error) || ('http-' + res.status) }; }); },
            function () { return { error: 'offline' }; });
      }, function () { return { error: 'store-off' }; });
    },
    // Game Center (src/core/ios-link.js): ids are the achievements' API names
    gc: {
      auth: function () { return me('gcAuth').then(function (r) { return !!(r && r.on); }, function () { return false; }); },
      unlock: function (ids) { return me('gcUnlock', { ids: [].concat(ids).map(String) }).catch(function () {}); },
      show: function () { return me('gcShow').then(function (r) { return !!(r && r.shown); }, function () { return false; }); },
    },
    haptic: function (kind) { me('haptic', { kind: kind || 'medium' }).catch(function () {}); },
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
  }).then(edition).then(startGame, startGame);

  // the edition, before the game starts (it reads islamDunkNative.edition once: src/core/demo.js). StoreKit has 4 s.
  function edition() {
    if (IOS_MODEL === 'paid') { N.edition = 'full'; return; }
    var cached = null; try { cached = localStorage.getItem(OWNED_KEY); } catch (e) {}
    var answer = me('storeStatus').then(function (r) { return r || null; }, function () { return null; });
    var late = new Promise(function (res) { setTimeout(function () { res(null); }, 4000); });
    return Promise.race([answer, late]).then(function (r) {
      var owned = r ? !!r.owned : cached === '1';
      if (r) try { localStorage.setItem(OWNED_KEY, owned ? '1' : '0'); } catch (e) {}
      N.edition = owned ? 'full' : 'demo';
      N.price = (r && r.price) || '';
    });
  }
})();
