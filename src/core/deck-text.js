// ================================================================ TEXT ENTRY WITH A CONTROLLER (follow-up ST12)
// The two screens that take a long code, Import a code (Teams & Players) and Import a career, asked for the keyboard
// (Ctrl+V) or the page's clipboard API, which a controller can't reach on a Steam Deck in Game Mode. Now:
//   * Paste reads the clipboard through the desktop app (islamDunkNative.clipboardText), so pressing A on Paste works
//     with a code copied anywhere (Steam chat, a browser). The web and phone builds keep the page's clipboard API.
//   * With Steam running, Import a code also offers Steam's own keyboard (Steam's gamepad text input),
//     the way Valve asks Deck games to take text. The codes are 200 to 400 letters, so paste is the usual way.
//   * Tests: window.ISLAMDUNK_STEAM_TEXT (a function giving the text) stands in for Steam's keyboard.
// (Names and join codes already have the game's own on-screen letters, picked with the pad: PAD_PICKER_SCREENS.)
const DeckText = {
  native() { return typeof window !== 'undefined' && window.islamDunkNative || null; },
  steamKb() {
    if (typeof window !== 'undefined' && typeof window.ISLAMDUNK_STEAM_TEXT === 'function') return window.ISLAMDUNK_STEAM_TEXT;
    const n = this.native();
    return STEAM.on && n && n.steam && n.steam.text ? (d, m) => n.steam.text(d, m) : null;
  },
  // the clipboard's text: from the desktop app when there is one, else the page's API (which may ask for permission)
  clip() {
    const n = this.native();
    if (n && n.clipboardText) return Promise.resolve().then(() => n.clipboardText()).then(t => String(t || ''));
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.readText) return navigator.clipboard.readText().then(t => String(t || ''));
    return Promise.reject(new Error('no clipboard'));
  },
  hint() { return Input.lastDev === 'pad' ? 'Copy the code first (from Steam chat, a message or a browser), then press Paste.' : 'or press Ctrl+V (⌘V on a Mac)'; },
  EMPTY: 'The clipboard is empty: copy a code first, then press Paste.',
  NO_KB: 'Steam’s keyboard isn’t available here: copy the code, then press Paste.',
};
{
  // ---- Import a code: Paste through the app; a second button for Steam's keyboard when Steam runs
  const csMsg = (msg, err) => { CSUI.imp = { msg, err }; if (err) SFX.bad && SFX.bad(); };
  const csPaste = () => DeckText.clip().then(t => t.trim() ? csTryImport(t) : csMsg(DeckText.EMPTY, true), () => csMsg('Press Ctrl+V (or ⌘V) to paste the code here.', true));
  const csSteam = () => { const kb = DeckText.steamKb(); if (!kb) return csMsg(DeckText.NO_KB, true);
    Promise.resolve().then(() => kb('Paste or type a team or player code', 4096)).then(t => { if (t && String(t).trim()) csTryImport(String(t)); }, () => csMsg(DeckText.NO_KB, true)); };
  csPasteButton = function () { return (CSUI.impIdx | 0) === 1 && DeckText.steamKb() ? csSteam() : csPaste(); };   // (A / Enter on the focused button)
  const _dci = drawCSImport;
  drawCSImport = function (g) {
    if (!DeckText.steamKb()) {                              // one button, as before, with the controller's hint
      _dci(g);
      return;
    }
    dim(g, 0.86);
    const o = Math.round((W - 960) / 2), rw = W; g.save(); g.translate(o, 0); W = 960; Game.ox = o;
    panel(g, 160, 110, 640, 300, true);
    g.textAlign = 'center'; g.fillStyle = GOLD; g.font = `24px ${FONT}`; g.fillText('Import a code', W / 2, 152);
    g.fillStyle = IVORY; g.font = `14px ${BODY}`; g.fillText('Copy a team or player code from a friend, then paste it here.', W / 2, 182);
    const i = CSUI.impIdx | 0;
    uiButton(g, W / 2 - 230, 210, 220, 44, 'Paste', () => { CSUI.impIdx = 0; csPaste(); }, i === 0);
    uiButton(g, W / 2 + 10, 210, 220, 44, 'Steam keyboard', () => { CSUI.impIdx = 1; csSteam(); }, i === 1);
    g.fillStyle = '#9fb3c8'; g.font = `13px ${BODY}`; wrapText(g, DeckText.hint(), W / 2, 280, 600, 16);
    if (CSUI.imp && CSUI.imp.msg) { g.fillStyle = CSUI.imp.err ? '#ff9a8a' : '#9dffb0'; g.font = `15px ${BODY}`; g.fillText(fitText(g, CSUI.imp.msg, 600), W / 2, 330); }
    W = rw; Game.ox = 0; g.restore();
  };
  const _oci = openCSImport;
  openCSImport = function () { CSUI.impIdx = 0; return _oci.apply(this, arguments); };
  // ---- Import a career: Paste code through the app too
  const ssMsg = (msg) => { SaveIO.msg = msg; SaveIO.err = true; SFX.bad && SFX.bad(); };
  ssPaste = function () { DeckText.clip().then(t => t.trim() ? ssTryImport(t) : ssMsg(DeckText.EMPTY), () => ssMsg('Press Ctrl+V (or ⌘V) to paste the code here.')); };
  // left / right between the two buttons of Import a code (the career screen already moves between its own)
  const _gu = gameUpdate;
  gameUpdate = function (rdt) {
    const on = Game.screen === 'csimport' && DeckText.steamKb();
    if (on && (menuHit('left') || menuHit('right'))) { CSUI.impIdx = (CSUI.impIdx | 0) ? 0 : 1; SFX.blip && SFX.blip(); }
    return _gu.apply(this, arguments);
  };
}
