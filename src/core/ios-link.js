// ================================================= THE IPHONE APP (docs/plans/app-store.md, steps 4 and 6)
// In the iPhone and iPad app (ios/web-bridge.js: islamDunkNative.platform 'ios') and nowhere else:
//   * Settings → Account: Restore purchases (App Review requires it for the unlock) and Game Center (its achievements
//     screen). The free game's locks and the purchase are src/core/demo.js with the bridge's store().
//   * Game Center: every achievement also unlocks there, by its `api` name (data/achievements.js), as on Steam
//     (src/core/steam-link.js). At start, after a quiet sign-in, everything already earned is sent once.
//   * Haptics: the phone itself taps on dunks, blocks, big makes and the buzzer (the moments controllers rumble on,
//     src/core/gamepad.js), and on an achievement, behind the same Vibration setting.
//   * After an unlock the game starts again; a toast says the full game is unlocked.
//   * The display face is in the page (tools/vite-plugin-islamdunk.js): no fetch from Google Fonts.
const IOS_APP = (() => { try { const n = window.islamDunkNative; return n && n.platform === 'ios' ? n : null; } catch (e) { return null; } })();
if (IOS_APP) {
  // ---- the font is already in the page: just wait for it (render/visuals-v76.js would fetch it)
  if (typeof loadDisplayFont === 'function') loadDisplayFont = () => document.fonts.load('70px "Lilita One"').then(() => { _txt.clear(); }, () => {});
  // ---- Game Center
  const GC = { on: false };
  const gcSend = ids => {
    if (!GC.on || !IOS_APP.gc) return;
    const apis = [].concat(ids).map(id => ACH_BY_ID[id] && ACH_BY_ID[id].api).filter(Boolean);
    if (apis.length) IOS_APP.gc.unlock(apis);
  };
  if (IOS_APP.gc) IOS_APP.gc.auth().then(on => { GC.on = on; if (on) gcSend(Object.keys(Ach.load().un)); });
  {
    const _u = Ach.unlock;
    Ach.unlock = function (id) { const r = _u.apply(this, arguments); if (r) { gcSend(id); iosTap('success'); } return r; };
  }
  // ---- haptics (the phone's own; controllers still rumble through the Gamepad API)
  function iosTap(kind) {
    if (!SETTINGS.vibration || !IOS_APP.haptic) return;
    if (kind !== 'success' && (!M.players || M.attract || !M.players.some(p => p.human >= 0))) return;   // (not the title's CPU match)
    IOS_APP.haptic(kind);
  }
  { const _sl = SFX.slam; SFX.slam = function () { iosTap('heavy'); return _sl.apply(this, arguments); }; }
  { const _bz = SFX.buzzer; SFX.buzzer = function () { iosTap('medium'); return _bz.apply(this, arguments); }; }
  { const _bb = blockBall; blockBall = function () { iosTap('medium'); return _bb.apply(this, arguments); }; }
  { const _mf = makeFeel; makeFeel = function (h, sh, shooter, pts) { const k = _mf.apply(this, arguments); if (!(sh && sh.dunk) && (pts >= 3 || k === 'poster')) iosTap('light'); return k; }; }
  // the setting covers the phone too: its name and help say so
  {
    const it = SET_ITEMS.find(s => s.label === 'Controller vibration');
    if (it) {
      it.label = 'Vibration';
      const _st = it.step; it.step = function () { const r = _st.apply(this, arguments); if (SETTINGS.vibration && IOS_APP.haptic) IOS_APP.haptic('medium'); return r; };
    }
    for (const G of SET_GROUPS) if (G.labels) { const i = G.labels.indexOf('Controller vibration'); if (i >= 0) G.labels[i] = 'Vibration'; }
    SET_DESC['Vibration'] = 'Taps on dunks, blocks and big moments: on this device, and on controllers that support it.';
  }
  // ---- Settings → Game: Restore purchases, Game Center
  {
    let restoring = false;
    SET_ITEMS.push({ label: 'Restore purchases', get: () => restoring ? '...' : (IOS_APP.edition === 'full' ? 'Full game' : 'Restore'),
      step: () => { if (restoring || !IOS_APP.restore) return; restoring = true; IOS_APP.restore().then(() => { restoring = false; }); } });
    SET_ITEMS.push({ label: 'Game Center', get: () => GC.on ? 'Achievements' : 'Signed out',
      step: () => { if (GC.on) IOS_APP.gc.show(); else toast('Sign in to Game Center in the Settings app to collect achievements there.'); } });
    SET_GROUPS.push({ name: 'Account', labels: ['Restore purchases', 'Game Center'] });   // (its own group: Game is full)
    SET_DESC['Restore purchases'] = 'Already unlocked the full game with this Apple account? Restore it on this device.';
    SET_DESC['Game Center'] = 'Your achievements are also kept in Game Center when you’re signed in.';
  }
  // ---- just unlocked: the game started again as the full game
  try {
    if (sessionStorage.getItem('islamdunk.ios.justUnlocked')) {
      sessionStorage.removeItem('islamdunk.ios.justUnlocked');
      if (IOS_APP.edition === 'full') setTimeout(() => toast('The full game is unlocked. Thank you!'), 1200);
    }
  } catch (e) {}
}
