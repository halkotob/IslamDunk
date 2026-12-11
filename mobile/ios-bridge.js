// Islam Dunk for iPhone (v9.37.0): the save bridge. Inlined before the game script in `vite build --mode ios` only
// (tools/vite-plugin-islamdunk.js, iosPage), after Capacitor's own runtime (node_modules/@capacitor/core/dist/capacitor.js).
// The game keeps reading and writing localStorage. Here every islamdunk.* key is mirrored to a file in the app's
// Library folder (backed up with the phone, never shown in Files):
//   Library/islamdunk/save.json      { app: 'islamdunk', kind: 'mirror', v: 1, at, game, keys: { key: text } }
//   written atomically: the new copy goes to save.tmp.json, the current one becomes save.bak.json (one backup), then
//   the new one becomes save.json. Reading tries save.json, then save.tmp.json, then save.bak.json.
// Writes wait 0.8 s for more (a career autosave writes several keys) and are flushed at once when the app goes to the
// background (mobile/ios-layer.js calls IDSave.flush).
// On start: if web storage holds no save (no career, profile, custom teams or career card) but the file does, the file
// is put back into web storage and the page reloads once; the game then says "Restored your saves from this iPhone."
// Until that check is done nothing is written to the file, so an empty start can't overwrite the backup.
// Outside the app (no Capacitor native platform) this does nothing.
(function () {
  'use strict';
  var Cap = window.Capacitor;
  if (!Cap || !Cap.isNativePlatform || !Cap.isNativePlatform()) return;
  var FS = Cap.registerPlugin('Filesystem'), DIR = 'LIBRARY', D = 'islamdunk/', F = D + 'save.json', TMP = D + 'save.tmp.json', BAK = D + 'save.bak.json';
  var SAVE_KEYS = ['islamdunk.career.auto', 'islamdunk.career.slot1', 'islamdunk.profile', 'islamdunk.custom', 'islamdunk.careercard'];
  var ls; try { ls = window.localStorage; } catch (e) { return; }
  var P = Storage.prototype, set = P.setItem, rem = P.removeItem, clr = P.clear;
  var S = window.IDSave = { ready: false, dirty: false, timer: 0, writing: null, writes: 0, lastAt: 0, restored: 0, error: null, flush: flush };
  function mine(k) { return typeof k === 'string' && k.indexOf('islamdunk.') === 0; }
  function snapshot() {
    var keys = {};
    for (var i = 0; i < ls.length; i++) { var k = ls.key(i); if (mine(k)) keys[k] = ls.getItem(k); }
    return { app: 'islamdunk', kind: 'mirror', v: 1, at: Date.now(), game: (typeof VERSION !== 'undefined' ? VERSION : ''), keys: keys };
  }
  function valid(o) { return !!(o && o.app === 'islamdunk' && o.kind === 'mirror' && o.v === 1 && o.keys && typeof o.keys === 'object'); }
  function quiet(p) { return p.then(function () { return true; }, function () { return false; }); }
  // one write at a time; a change during a write writes again after it
  function flush() {
    if (!S.ready) return Promise.resolve(false);
    clearTimeout(S.timer); S.timer = 0;
    if (S.writing) { S.dirty = true; return S.writing; }
    if (!S.dirty) return Promise.resolve(true);
    S.dirty = false;
    var text = JSON.stringify(snapshot());
    S.writing = FS.writeFile({ path: TMP, data: text, directory: DIR, encoding: 'utf8', recursive: true })
      .then(function () { return quiet(FS.deleteFile({ path: BAK, directory: DIR })); })
      .then(function () { return quiet(FS.rename({ from: F, to: BAK, directory: DIR })); })
      .then(function () { return FS.rename({ from: TMP, to: F, directory: DIR }); })
      .then(function () { S.writes++; S.lastAt = Date.now(); S.error = null; return true; },
            function (e) { S.error = String(e && e.message || e); console.warn('[islamdunk] save mirror failed', e); return false; })
      .then(function (ok) { S.writing = null; if (S.dirty) return flush(); return ok; });
    return S.writing;
  }
  function changed() { S.dirty = true; if (!S.ready) return; clearTimeout(S.timer); S.timer = setTimeout(flush, 800); }
  P.setItem = function (k, v) { set.call(this, k, v); if (this === ls && mine(k)) changed(); };
  P.removeItem = function (k) { rem.call(this, k); if (this === ls && mine(k)) changed(); };
  P.clear = function () { clr.call(this); if (this === ls) changed(); };
  function read(path) {
    return FS.readFile({ path: path, directory: DIR, encoding: 'utf8' }).then(function (r) {
      try { var o = JSON.parse(r.data); return valid(o) ? o : null; } catch (e) { return null; }
    }, function () { return null; });
  }
  function hasSave(get) { for (var i = 0; i < SAVE_KEYS.length; i++) if (get(SAVE_KEYS[i]) != null) return true; return false; }
  read(F).then(function (o) { return o || read(TMP); }).then(function (o) { return o || read(BAK); }).then(function (o) {
    var webHas = hasSave(function (k) { return ls.getItem(k); });
    if (o && !webHas && hasSave(function (k) { return Object.prototype.hasOwnProperty.call(o.keys, k) ? o.keys[k] : null; })) {
      var n = 0;
      for (var k in o.keys) if (Object.prototype.hasOwnProperty.call(o.keys, k) && mine(k)) { try { set.call(ls, k, o.keys[k]); n++; } catch (e) {} }
      try { sessionStorage.setItem('islamdunk.restored', String(n)); } catch (e) {}
      location.reload();                     // the game starts again with its saves in place
      return;
    }
    S.ready = true;
    if (S.dirty || !o) { S.dirty = true; flush(); }   // the first run in the app (or anything written meanwhile)
  });
})();
