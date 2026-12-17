// ================================================= v9.37.0: THE DEMO (docs/plans/steam.md, step 3)
// The free demo is the desktop app built as the demo edition (scripts/build-steam.mjs; electron/main.cjs tells the
// page: islamDunkNative.edition). ?demo=1 turns it on in a browser, for tests and the Studio.
// In the demo: the tutorial, Quick Play 1 player against the CPU with 4 teams, career Chapter 0, Lightning. The rest
// stays in the menus marked "full game": choosing it opens a card with Get the full game (the store page: the Steam
// overlay when Steam is on, else the browser). Reaching Chapter 1 of the career ends the demo's story with the same
// card. No online play, no local multiplayer. The demo and the full game share one save folder, so the full game
// starts with everything the demo earned. (The demo carries the whole game's code: a menu lock, not a cut-down build.)
const DEMO = (() => {
  try { const n = window.islamDunkNative; if (n && n.edition === 'demo') return true; } catch (e) {}
  try { return /[?&]demo=1(&|$)/.test(location.search); } catch (e) { return false; }
})();
// (docs/plans/app-store.md, step 4) In the iPhone app the same lock is the free game, and Get the full game is Apple's
// purchase (ios/web-bridge.js): the words say so ("Unlock", "this device"), and the title says FREE, not demo.
const DEMO_IOS = (() => { try { const n = window.islamDunkNative; return !!(n && n.platform === 'ios'); } catch (e) { return false; } })();
const DEMO_GET = () => { if (!DEMO_IOS) return 'Get the full game'; let p = ''; try { p = window.islamDunkNative.price || ''; } catch (e) {} return p ? 'Unlock for ' + p : 'Unlock the full game'; };   // (short: the card's button is narrow, and some prices are long)
const DEMO_TEAMS = 4;                                      // Al-Noor, At-Taqwa, Ar-Rahmah, As-Salam: one of each tier and two Solid
const DEMO_LOCK = /^(2 players$|3 on 3|Tournament|League|Barakah Run|Daily challenges|Online|Teams & Players)/;
function demoStore() {
  SFX.blip && SFX.blip();
  try { const n = window.islamDunkNative; if (n && n.store) { n.store(); return; } } catch (e) {}
  try { window.open('https://store.steampowered.com/search/?term=Islam%20Dunk', '_blank'); } catch (e) {}
}
const DEMO_WHAT = { '2 players': 'Playing with a friend on this device is', '3 on 3': '3 on 3 is', 'Tournament': 'Tournaments are', 'League': 'Leagues are',
  'Barakah Run': 'Barakah Run is', 'Daily challenges': 'The daily challenges are', 'Online': 'Online play is', 'Teams & Players': 'Making your own teams and players is' };
function demoWall(what) {
  askConfirm({ title: 'In the full game', text: (DEMO_WHAT[what] || what + ' is') + ' in the full game of Islam Dunk. ' + (DEMO_IOS
      ? 'Unlock it once and everything is yours. Your career and progress carry on.'
      : 'What you do in the demo carries over to the full game on this computer.'),
    yes: [DEMO_GET(), demoStore], no: ['Back'] });
}
function demoChapter() { const m = /^C(\d+)\./.exec((typeof C !== 'undefined' && C && C.story && C.story.at) || ''); return m ? +m[1] : 0; }
function demoStoryEnd() {
  goTitle();
  askConfirm({ title: DEMO_IOS ? 'Chapter 1 is in the full game' : 'That’s the demo’s story', text: 'Chapter 1 and the rest of the career, the league, the masjid and the national stage are in the full game. Your career carries over.',
    yes: [DEMO_GET(), demoStore], no: ['Back'] });
}
if (DEMO) {
  MINI_GAMES.length = 1;                                   // Lightning
  Object.assign(MENU_HELP, {                               // (the menus' help lines say what the demo has)
    'Quick Play': 'A game against the CPU, Lightning, or the tutorial.',
    'Play a game': 'One game against the CPU. Two players, 3 on 3, tournaments and leagues are in the full game.',
    'Mini games': 'Lightning. HORSE and King of the Court are in the full game.' });
  {
    const _tm = TITLE_MENU;
    const lock = list => list.map(e => {
      const label = e.label.replace(/\s+\(LV.*\)$/, '');
      if (DEMO_LOCK.test(label)) return { label: e.label, badge: 'full game', act: () => demoWall(label.replace(/\s*\(beta\)$/, '')), locked: true };   // (v9.40.0: a badge, not part of the label)
      return e.sub ? Object.assign({}, e, { sub: lock(e.sub) }) : e;
    });
    TITLE_MENU = function () { return lock(_tm.apply(this, arguments)); };
  }
  {
    const _tp = teamPool;                                  // team select: the first 4 masjid teams
    teamPool = function () { const P = _tp.apply(this, arguments); return P.slice(0, DEMO_TEAMS); };
    const _ss = startSelect;
    startSelect = function () { const r = _ss.apply(this, arguments); if (Game.sel) { Game.sel.a %= DEMO_TEAMS; Game.sel.b = (Game.sel.a + 1) % DEMO_TEAMS; } return r; };
  }
  {
    const _ch = careerHub;                                 // the career: Chapter 0, then the card
    careerHub = function () { if (demoChapter() >= 1) { demoStoryEnd(); return; } return _ch.apply(this, arguments); };
    const _sr = storyRun;
    storyRun = function () { if (demoChapter() >= 1) { demoStoryEnd(); return; } return _sr.apply(this, arguments); };
  }
  {
    const _r = render;                                     // FREE DEMO on the title screen, under the logo
    render = function (g) {
      _r.apply(this, arguments);
      if (Game.screen !== 'title' || Game.confirm) return;
      const o = Math.round((W - 960) / 2); g.save(); g.translate(o, 0);
      g.font = `14px ${FONT}`; const t = DEMO_IOS ? 'FREE' : 'FREE DEMO', w = g.measureText(t).width + 28, x = 480 - w / 2, y = 208;
      g.fillStyle = '#e8c35a'; roundRect(g, x, y, w, 22, 11); g.fill();
      g.fillStyle = '#0b1722'; g.textAlign = 'center'; g.fillText(t, 480, y + 16);
      g.restore();
    };
  }
}
