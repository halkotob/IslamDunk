// ================================================= v9.37.0: STEAM ACHIEVEMENTS (docs/plans/steam.md, step 2)
// In the desktop app started by Steam (electron/steam.cjs), every achievement also unlocks on Steam, by its `api`
// name (data/achievements.js). At start, everything already earned is sent once (earned before the Steam version,
// or while Steam was off). Everywhere else (the web, phones, the desktop app without Steam) STEAM.on is false and
// nothing changes.
const STEAM = (() => {
  try { const n = window.islamDunkNative; if (n && n.steam) { const i = n.steam.info() || {}; return Object.assign({ on: false }, i, { link: n.steam }); } } catch (e) {}
  return { on: false };
})();
function steamSend(ids) {
  if (!STEAM.on) return;
  const apis = [].concat(ids).map(id => ACH_BY_ID[id] && ACH_BY_ID[id].api).filter(Boolean);
  if (apis.length) try { STEAM.link.unlock(apis); } catch (e) {}
}
// On a Steam Deck the prompts are the pad's from the start (its trackpads act as a mouse, which would switch them to the
// keyboard's): only a real key press shows the keyboard's.
if (STEAM.deck) {
  let dev = 'pad', keyAt = -1;
  addEventListener('keydown', () => { keyAt = performance.now(); dev = 'kb'; }, true);   // (whichever key handler runs first)
  Object.defineProperty(Input, 'lastDev', { configurable: true, get: () => dev, set: v => { if (v !== 'kb' || performance.now() - keyAt < 200) dev = v; } });
}
if (STEAM.on) {
  steamSend(Object.keys(Ach.load().un));
  const _u = Ach.unlock;
  Ach.unlock = function (id) { const r = _u.apply(this, arguments); if (r) steamSend(id); return r; };
}
