// Islam Dunk desktop: save bridge, inlined before the game script in the Electron build only.
// The game reads and writes localStorage synchronously. On desktop the save FILE is the source of
// truth: before the game runs, its contents are copied into localStorage, and every later
// localStorage write is mirrored to the file. On first run with an empty file, whatever localStorage
// already holds is written to the file (keeps progress from older desktop builds). The web build
// does not include this script and keeps using localStorage only.
(function () {
  'use strict';
  var N = window.islamDunkNative;
  if (!N || !N.storage) return;
  var ls;
  try { ls = window.localStorage; } catch (e) { return; }
  var P = Storage.prototype, set = P.setItem, rem = P.removeItem, clr = P.clear;
  // Each mirrored write also stamps STAMP (in both places; one key per edition, as the demo and the full game share
  // this localStorage). The page's copy wins over the file only when the file still holds this install's last write
  // (state.written, kept by the main process after each successful save) and the page has later writes: the writes
  // that failed to reach the file (ST8). Any other change to the file (Steam Cloud from another computer, a restored
  // backup, the other edition's session) means the file wins, whatever the clocks say.
  var state = {};
  try { state = (N.storage.state && N.storage.state()) || {}; } catch (e) {}
  var STAMP = state.stampKey || 'islamdunk.saveStamp.full';
  var num = function (x) { var n = +x; return isFinite(n) ? n : 0; };
  try {
    var items = N.storage.load();
    var local = {};
    for (var i = 0; i < ls.length; i++) { var key = ls.key(i); local[key] = ls.getItem(key); }
    var behind = items && state.written && items[STAMP] === state.written && num(local[STAMP]) > num(items[STAMP]);
    if (state.locked) {
      // a save from a newer version: the file stays as it is; the page plays on its own copy (nothing reaches the file)
    } else if (items && !behind) {
      clr.call(ls);
      for (var k in items) if (Object.prototype.hasOwnProperty.call(items, k)) set.call(ls, k, items[k]);
    } else {
      N.storage.replace(local);   // first run (keeps progress from older desktop builds), or the file missed our writes
    }
  } catch (e) { console.warn('[islamdunk] save file unavailable, using localStorage only', e); return; }
  // (not while locked: the page's copy must never look newer than the newer version's file it couldn't read)
  var stamp = function () { if (state.locked) return; var t = String(Date.now()); set.call(ls, STAMP, t); N.storage.set(STAMP, t); };
  P.setItem = function (k, v) { set.call(this, k, v); if (this === ls) { N.storage.set(k, String(v)); if (k !== STAMP) stamp(); } };
  P.removeItem = function (k) { rem.call(this, k); if (this === ls) { N.storage.remove(k); stamp(); } };
  P.clear = function () { clr.call(this); if (this === ls) { N.storage.replace({}); stamp(); } };
})();
