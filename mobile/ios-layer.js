// Islam Dunk for iPhone (v9.37.0): the iOS layer. Inlined after the game script in `vite build --mode ios` only, so
// the web and Electron games don't change. It uses the game's own globals (one shared scope: functions declared in the
// game can be wrapped here, as the game's own layers do) and Capacitor's plugins:
//   App (background and foreground), Haptics, Share, Filesystem, Browser, KeepAwake (@capacitor-community/keep-awake)
//   and IDNative (the app's own small plugin, ios/App/App/GameViewController.swift: headphones unplugged, temperature)
// What it does:
//   * the display font from the app (no Google Fonts)
//   * Settings: no Fullscreen row (the app is always full screen) and no fullscreen button or F key; "Controller
//     vibration" is called Vibration and also drives the phone's haptics; no "Add to Home Screen" notes
//   * background, a call, the app switcher: the match pauses (offline), sound stops, saves are written to the file;
//     coming back shows the pause menu with sound back on. Headphones unplugged: the sound stops until the next tap
//   * the screen stays awake in a match and the gym, and sleeps in menus
//   * haptics for a dunk, a three at the buzzer and the buzzer, if Vibration is On (the default)
//   * Export save: the share sheet (a download does nothing in an app). Links out open in the in-app browser
//   * after the save bridge restored saves from the file (mobile/ios-bridge.js): one note
//   * the performance report (IDiOS.perfReport() in Safari's Web Inspector: frame times in matches, start time,
//     temperature) and the Simulator smoke run (scripts/ios-sim-smoke.sh: Library/islamdunk/smoke.json)
(function () {
  'use strict';
  var Cap = window.Capacitor, native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  var plug = function (n) { return native ? Cap.registerPlugin(n) : null; };
  var App = plug('App'), Haptics = plug('Haptics'), Share = plug('Share'), FS = plug('Filesystem'), Browser = plug('Browser'), KeepAwake = plug('KeepAwake'), Native = plug('IDNative');
  var IDiOS = window.IDiOS = { native: native, haptics: [], awake: null, bg: 0, routeStops: 0, errors: [] };
  addEventListener('error', function (e) { if (IDiOS.errors.length < 20) IDiOS.errors.push(String(e.message || e)); });
  function safe(f) { try { return f(); } catch (e) { console.warn('[islamdunk ios]', e); } }

  // ---- the display font, from the app
  safe(function () {
    if (typeof FontFace === 'undefined') return;
    new FontFace('Lilita One', 'url(fonts/lilita-one-latin.woff2)').load().then(function (f) { document.fonts.add(f); if (typeof _txt !== 'undefined' && _txt.clear) _txt.clear(); }, function () {});
  });

  // ---- Settings and the fullscreen button
  safe(function () {
    var i = SET_ITEMS.findIndex(function (s) { return s.label === 'Fullscreen (F)'; });
    if (i >= 0) SET_ITEMS.splice(i, 1);
    var v = SET_ITEMS.find(function (s) { return s.label === 'Controller vibration'; });
    if (v) v.label = 'Vibration';
    toggleFullscreen = function () {};
    drawFsButton = function () {};
    ssPersist = function () { SafeSave.persistAsked = true; };   // the app's storage is the app's (and mirrored to a file)
  });

  // ---- after a restore from the file
  safe(function () {
    var n = sessionStorage.getItem('islamdunk.restored');
    if (n) { sessionStorage.removeItem('islamdunk.restored'); ssNote('Restored your saves from this iPhone.'); IDiOS.restored = +n; }
  });

  // ---- haptics: big moments only
  var lastBuzz = 0;
  function buzz(kind) {
    if (!SETTINGS.vibration || !Haptics || !M.players || M.attract || !M.players.some(function (p) { return p.human >= 0; })) return;
    var now = performance.now(); if (now - lastBuzz < 150) return; lastBuzz = now;
    IDiOS.haptics.push(kind);
    var p = kind === 'three' ? Haptics.notification({ type: 'SUCCESS' }) : Haptics.impact({ style: kind === 'buzzer' ? 'HEAVY' : 'MEDIUM' });
    if (p && p.catch) p.catch(function () {});
  }
  safe(function () {
    var _sl = SFX.slam; SFX.slam = function () { buzz('dunk'); return _sl.apply(this, arguments); };
    var _bz = SFX.buzzer; SFX.buzzer = function () { buzz('buzzer'); return _bz.apply(this, arguments); };
    var _mf = makeFeel; makeFeel = function (h, sh, shooter, pts, hot, buzzer) { var k = _mf.apply(this, arguments); if (buzzer && (pts - (hot || 0)) / (M.double ? 2 : 1) >= 3) { lastBuzz = 0; buzz('three'); } return k; };
  });

  // ---- background and foreground
  function stopSound() { safe(function () { if (SFX.ctx && SFX.ctx.state === 'running') SFX.ctx.suspend(); }); }
  function startSound() { safe(function () { if (SFX.ctx && SETTINGS.sound && SFX.ctx.state !== 'running') SFX.ctx.resume(); }); }
  function away() {
    IDiOS.bg++;
    safe(function () { if (typeof blurPause === 'function') blurPause(); });   // an offline match goes to the pause menu
    stopSound();
    if (window.IDSave) IDSave.flush();
  }
  if (App) {
    App.addListener('appStateChange', function (s) { if (s.isActive) startSound(); else away(); });
    App.addListener('pause', away);
  }
  // headphones unplugged: sound stops until the next tap or press
  if (Native) Native.addListener('unplugged', function () {
    IDiOS.routeStops++; stopSound();
    var back = function () { removeEventListener('pointerdown', back, true); removeEventListener('keydown', back, true); startSound(); };
    addEventListener('pointerdown', back, true); addEventListener('keydown', back, true);
  });

  // ---- the screen stays on in a match and the gym
  var AWAKE = { play: 1, gym: 1 };
  setInterval(function () {
    var want = !!(typeof Game !== 'undefined' && AWAKE[Game.screen] && !document.hidden);   // (Game is the game's const, not on window)
    if (want === IDiOS.awake) return;
    IDiOS.awake = want;
    if (KeepAwake) { var p = want ? KeepAwake.keepAwake() : KeepAwake.allowSleep(); if (p && p.catch) p.catch(function () {}); }
  }, 1000);

  // ---- Export save: the share sheet
  safe(function () {
    var _dl = ssDownload;
    ssDownload = function () {
      if (!Share || !FS) return _dl.apply(this, arguments);
      var name = 'islamdunk-save-' + ssStamp() + '.json';
      SaveIO.msg = 'Opening the share sheet…'; SaveIO.err = false;
      FS.writeFile({ path: name, data: SaveIO.text, directory: 'CACHE', encoding: 'utf8' })
        .then(function (r) { return Share.share({ title: name, files: [r.uri] }); })
        .then(function () { SaveIO.msg = 'Shared ' + name + '.'; SaveIO.err = false; },
              function (e) { var c = /cancel/i.test(String(e && e.message || e)); SaveIO.msg = c ? 'Not shared.' : 'Couldn’t share the file: use Copy code.'; SaveIO.err = !c; });
    };
  });

  // ---- links to share: the app's own address (capacitor://islamdunk/...) opens nowhere else, so an invite and a shared
  // play point at the web game, which reads the same ?join= and #play= (a phone without the app plays it there)
  var WEB = 'https://halkotob.github.io/IslamDunk/';
  safe(function () {
    Lobby.link = function () { return Net.code ? WEB + '?join=' + encodeURIComponent(Net.code) : ''; };
    var _pl = playLinkMake;
    playLinkMake = function () {
      return _pl.apply(this, arguments).then(function (r) { if (r && r.url) r.url = WEB + r.url.slice(r.url.indexOf('#')); return r; });
    };
  });

  // ---- links out: the in-app browser
  if (Browser) {
    var _open = window.open;
    window.open = function (url) {
      if (typeof url === 'string' && /^https?:/i.test(url)) { Browser.open({ url: url }); return null; }
      return _open.apply(window, arguments);
    };
    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest && e.target.closest('a[href]');
      if (a && /^https?:/i.test(a.href) && !a.download) { e.preventDefault(); Browser.open({ url: a.href }); }
    }, true);
  }

  // ---- the performance report: frame times while a match is being played (not paused), the start time
  var PF = IDiOS.pf = { dts: [], last: 0, titleAt: 0, played: 0 };
  (function tick(t) {
    var live = typeof Game !== 'undefined' && Game.screen === 'play' && !Game.paused && !document.hidden;
    if (live && PF.last) { var dt = t - PF.last; if (dt < 500) { PF.dts.push(dt); PF.played += dt; if (PF.dts.length > 30000) PF.dts.splice(0, 10000); } }
    PF.last = live ? t : 0;
    if (!PF.titleAt && typeof Game !== 'undefined' && Game.screen === 'title') PF.titleAt = Math.round(performance.now());
    requestAnimationFrame(tick);
  })(0);
  IDiOS.perfReport = function () {
    var d = PF.dts.slice().sort(function (a, b) { return a - b; }), q = function (k) { return d.length ? +d[Math.min(d.length - 1, Math.floor(d.length * k))].toFixed(1) : null; };
    var r = { version: typeof VERSION !== 'undefined' ? VERSION : '', frames: d.length, matchSeconds: Math.round(PF.played / 1000), p50ms: q(0.5), p95ms: q(0.95), p99ms: q(0.99),
      over20ms: d.filter(function (x) { return x > 20; }).length, startToTitleMs: PF.titleAt, screen: typeof Game !== 'undefined' ? Game.screen : '', errors: IDiOS.errors.slice() };
    return (Native ? Native.thermal().then(function (t) { r.thermal = t.state; return r; }, function () { return r; }) : Promise.resolve(r));
  };

  // ---- the Simulator smoke run (scripts/ios-sim-smoke.sh writes Library/islamdunk/smoke.json before the launch): a
  // Quick Play match with you on the court and nobody pressing anything (your CPU teammate and the other team play),
  // played to the end, then the report goes to Library/islamdunk/smoke-result.json. Without that file nothing happens.
  if (FS) FS.readFile({ path: 'islamdunk/smoke.json', directory: 'LIBRARY', encoding: 'utf8' }).then(function (f) {
    var cfg = {}; try { cfg = JSON.parse(f.data) || {}; } catch (e) {}
    FS.deleteFile({ path: 'islamdunk/smoke.json', directory: 'LIBRARY' }).catch(function () {});
    var go = setInterval(function () {
      if (typeof Game === 'undefined' || Game.screen !== 'title') return;
      clearInterval(go);
      newMatch(TEAMS[0], TEAMS[1], { humans: [{ team: 0, slot: 0, pad: 0 }], fmt: { format: 'quarters', len: +cfg.periodSeconds || 30 } });
      Game.screen = 'play'; Game.paused = false;
      var t0 = Date.now(), done = setInterval(function () {
        if (Game.screen === 'halftime') Game.screen = 'play';
        if (Game.trivia) Game.trivia = null;
        if (Game.paused && !Game.blurPaused) Game.paused = false;
        var over = M.phase === 'over' || Game.screen === 'final' || Game.screen === 'results';
        if (!over && Date.now() - t0 < (+cfg.maxSeconds || 600) * 1000) return;
        clearInterval(done);
        IDiOS.perfReport().then(function (r) {
          r.finished = over; r.score = M.teams.map(function (t) { return t.score; }); r.saveWrites = window.IDSave ? IDSave.writes : 0;
          return FS.writeFile({ path: 'islamdunk/smoke-result.json', directory: 'LIBRARY', encoding: 'utf8', recursive: true, data: JSON.stringify(r) });
        });
      }, 500);
    }, 300);
  }, function () {});
})();
