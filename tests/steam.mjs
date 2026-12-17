// Steam (docs/plans/steam.md; tests/run.mjs registers them):
//   steam-ach   every achievement has a Steam API name (A-Z, 0-9, _), no two share one (src/core/steam-link.js sends
//               them by name; Steamworks needs each set up: tools/steam-achievements.mjs), and the web build has Steam off
//   steam-demo  the demo (?demo=1, as the demo edition of the desktop app): the menus mark what's in the full game and
//               each opens the In the full game card (Get the full game opens the store); 1 player plays with the first
//               4 teams; Lightning is the one mini game; the tutorial starts; a career by the story bot plays Chapter 0
//               and reaching Chapter 1 ends on the demo's card at the title; the full game (no ?demo) is unchanged
//   steam-deck  (full tier) every screen of the phone audit at the Steam Deck's 1280x800, played by controller (no touch,
//               the pad's prompts), the full game and the demo: no text under 11 CSS px (Valve asks 9 at least, 12
//               recommended; the game's smallest is 11 logical px, 14.7 on the Deck), nothing past an edge, no errors
//               (Deck Verified, docs/plans/steam.md step 5)
//   deck-text   Import a code with Steam's keyboard (ISLAMDUNK_STEAM_TEXT stands in for it): two buttons, right moves to
//               Steam keyboard, OK imports what it gives; cancelling changes nothing; without Steam, one Paste button as
//               before. (Paste through the desktop app's clipboard: tests/steam-desktop.mjs.)
import { STORY_HELPERS } from './story-setup.js';
import { auditPhone, MIN_CSS_PX } from './phone-audit.mjs';
export function steamTests({ newContext, open }) {
  const T = {};
  T['steam-ach'] = async ({ browser, base }) => {
    const errs = [], ctx = await newContext(browser), p = await open(ctx, base + '/', errs, 'steam-ach');
    const r = await p.evaluate(() => { const seen = new Set(), bad = [], dup = [];
      for (const a of ACHIEVEMENTS) { if (!/^[A-Z0-9_]{1,64}$/.test(a.api || '')) bad.push(a.id); else if (seen.has(a.api)) dup.push(a.api); else seen.add(a.api); }
      return { n: ACHIEVEMENTS.length, bad, dup, steamOn: STEAM.on }; });
    await ctx.close();
    return { ok: r.n >= 40 && !r.bad.length && !r.dup.length && r.steamOn === false && !errs.length, detail: [JSON.stringify(r), ...errs] };
  };
  T['steam-demo'] = async ({ browser, base }) => {
    const errs = [], r = {};
    const full = await newContext(browser), f = await open(full, base + '/?nowelcome=1', errs, 'full');
    const tree = p => p.evaluate(() => { const t = L => L.map(e => [e.label, !!e.locked, e.sub ? t(e.sub) : null]); return JSON.stringify(t(TITLE_MENU())); });
    r.fullMenu = await tree(f); r.fullDemo = await f.evaluate(() => [DEMO, MINI_GAMES.length, teamCount()]);
    await full.close();
    const ctx = await newContext(browser), p = await open(ctx, base + '/?nowelcome=1&demo=1', errs, 'demo');
    r.demo = await p.evaluate(() => DEMO);
    // (v9.40.0: the demo's "full game" mark is a badge on the row; the check reads it as before)
    r.locked = await p.evaluate(() => { const out = []; const walk = L => { for (const e of L) { if (e.locked) out.push(e.label + ' · ' + e.badge); if (e.sub) walk(e.sub); } }; walk(TITLE_MENU()); return out; });
    // a locked item: the card, and Get the full game opens the store
    r.card = await p.evaluate(() => { window.__opened = []; window.open = u => { window.__opened.push(u); return null; };
      const find = (L, re) => { for (const e of L) { if (re.test(e.label)) return e; if (e.sub) { const x = find(e.sub, re); if (x) return x; } } return null; };
      find(TITLE_MENU(), /^Online/).act(); const c = Game.confirm && { title: Game.confirm.title, yes: Game.confirm.yes[0], no: Game.confirm.no[0] };
      confirmPick(1); return Object.assign({}, c, { opened: window.__opened.slice(), closed: !Game.confirm }); });
    // 1 player: 4 teams, and a game
    r.quick = await p.evaluate(() => { goTitle(); startSelect('1p'); const n = teamCount(), sel = [Game.sel.a, Game.sel.b]; const seen = new Set();
      for (let i = 0; i < 9; i++) { Game.sel.a = (Game.sel.a + 1) % teamCount(); seen.add(Game.sel.a); }   // (as select's right arrow steps)
      selectOK(); selectOK(); const v = Game.screen; startMatchFromSelect(null); const inGame = Game.screen === 'play';
      for (let k = 0; k < 600; k++) updateMatch(STEP);
      return { n, sel, teams: [...seen].sort().join(','), venue: v, inGame, live: M.time > 5, names: M.teamDefs.map(t => t.name) }; });
    r.minis = await p.evaluate(() => MINI_GAMES.map(x => x[0]));
    r.tutorial = await p.evaluate(() => { goTitle(); startTutorial(); return Game.screen; });
    // the career: Chapter 0 by bot, then the demo's card at Chapter 1
    await p.evaluate(h => { (0, eval)(h); }, STORY_HELPERS);
    r.career = await p.evaluate(() => { goTitle(); window.__sNew('Demo'); const path = window.__sRun('C1.1'); return { path, at: C.story.at, screen: Game.screen, card: Game.confirm && Game.confirm.title }; });
    r.careerAgain = await p.evaluate(() => { Game.confirm = null; careerHub(); return { screen: Game.screen, card: Game.confirm && Game.confirm.title }; });
    await ctx.close();
    const want = ['2 players', '3 on 3 (beta)', 'Tournament', 'League', 'Barakah Run', 'Daily challenges', 'Online', 'Teams & Players'];
    const ok = r.demo && !r.fullDemo[0] && r.fullDemo[1] === 3 && r.fullDemo[2] >= 8 && !r.fullMenu.includes('full game')
      && want.every(w => r.locked.includes(w + ' · full game')) && r.locked.length === want.length
      && r.card.title === 'In the full game' && r.card.yes === 'Get the full game' && r.card.no === 'Back' && r.card.opened.length === 1 && /store\.steampowered\.com/.test(r.card.opened[0]) && r.card.closed
      && r.quick.n === 4 && r.quick.teams === '0,1,2,3' && r.quick.inGame && r.quick.live && r.minis.join() === 'lightning' && r.tutorial === 'play'
      && r.career.path[0] === 'C0.1' && r.career.path.includes('C0.4') && r.career.path.includes('C0.5') && r.career.at === 'C1.1' && r.career.screen === 'title' && r.career.card === 'That’s the demo’s story'
      && r.careerAgain.screen === 'title' && r.careerAgain.card === 'That’s the demo’s story' && !errs.length;
    return { ok, detail: [JSON.stringify(r), ...errs] };
  };
  T['steam-deck'] = async ({ browser, base }) => {
    const deck = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }, runs = {};
    for (const [k, q] of [['full', '?net=loop&lat=0&room=audit'], ['demo', '?net=loop&lat=0&room=audit&demo=1']]) runs[k] = await auditPhone(browser, base, deck, { query: q, input: 'pad' });
    const bad = [], errs = [];
    const unreachable = [];   // (the demo can't reach a career past Chapter 0: those setups fail there, listed, not failures)
    for (const [k, r] of Object.entries(runs)) { for (const e of r.errs) (k === 'demo' && /setup failed/.test(e) ? unreachable : errs).push(k + ': ' + e); for (const s of r.out) for (const f of s.found) bad.push(`${k} ${s.name}: ${f.kind}${f.text ? ' "' + String(f.text).slice(0, 50) + '"' : ''}`); }
    return { ok: runs.full.out.length >= 80 && runs.demo.out.length >= 80 && !bad.length && !errs.length,
      detail: [`${runs.full.out.length} screens (full game) and ${runs.demo.out.length} (demo) at 1280x800 by controller, text at least ${MIN_CSS_PX} CSS px`, ...bad.slice(0, 30), ...errs.slice(0, 10), ...(unreachable.length ? ['not reachable in the demo: ' + unreachable.join('; ')] : [])] };
  };
  T['deck-text'] = async ({ browser, base }) => {
    const errs = [], r = {};
    const ctx = await newContext(browser), p = await open(ctx, base + '/?nowelcome=1', errs, 'deck-text');
    const code = await p.evaluate(() => csShareCode('team', { name: 'Masjid Al-Deck', short: 'DECK', c1: TEAMS[0].c1, c2: TEAMS[0].c2, crest: TEAMS[0].crest, roster: [{ k: 'team', t: 0, i: 0 }, { k: 'team', t: 0, i: 1 }] }));
    r.plain = await p.evaluate(() => { goTitle(); openCS(0); openCSImport(); return { kb: !!DeckText.steamKb() }; });
    await p.evaluate(c => { window.__asked = []; window.ISLAMDUNK_STEAM_TEXT = (d, m) => { window.__asked.push([d, m]); return Promise.resolve(window.__give); }; window.__give = null; }, code);
    await p.evaluate(() => { goTitle(); openCS(0); openCSImport(); Input.lastDev = 'pad'; });
    await p.waitForTimeout(200);
    r.drawn = await p.evaluate(() => { const L = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t) { L.push(String(t)); return f.apply(this, arguments); };
      render(document.getElementById('game').getContext('2d')); CanvasRenderingContext2D.prototype.fillText = f; return ['Paste', 'Steam keyboard'].every(t => L.includes(t)) && L.some(t => /Copy the code first/.test(t)); });
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(150);
    r.idx = await p.evaluate(() => CSUI.impIdx);
    await p.keyboard.press('Enter'); await p.waitForTimeout(300);   // cancelled: null
    r.cancel = await p.evaluate(() => ({ asked: window.__asked.length, msg: CSUI.imp.msg, teams: csLoad().teams.length }));
    await p.evaluate(c => { window.__give = c; }, code);
    await p.keyboard.press('Enter'); await p.waitForTimeout(400);
    r.typed = await p.evaluate(() => ({ asked: window.__asked.length, max: window.__asked[0] && window.__asked[0][1], err: CSUI.imp.err, msg: CSUI.imp.msg, teams: csLoad().teams.map(t => t.name) }));
    await ctx.close();
    const ok = r.plain.kb === false && r.drawn && r.idx === 1 && r.cancel.asked === 1 && !r.cancel.msg && r.cancel.teams === 0
      && r.typed.asked === 2 && r.typed.max >= 1000 && r.typed.err === false && r.typed.teams.includes('Masjid Al-Deck') && !errs.length;
    return { ok, detail: [JSON.stringify(r), ...errs] };
  };
  return T;
}
