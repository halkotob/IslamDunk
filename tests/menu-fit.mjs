// v9.40.0: menus fit every screen, and every row is easy to hit. Every list drawMenuList draws (the title and its
// submenus, the demo's, settings and each settings group, online with "Reopen lobby", pause, the career hub, minis,
// profile, tournament setup, Barakah Run, fun modes), at phone, Steam Deck and desktop sizes, at Normal and Large text.
// For each row it checks:
//   - clipped: the row's rect runs past the screen's edge
//   - hidden: a row isn't drawn and the list doesn't say it scrolls (MenuFit.lists[key].scroll)
//   - label: a word drawn in the row sticks out of its pill
//   - tap: a tap at the row's centre doesn't land on that row (tapWho, the 9.17.7 hit logic)
// and it reports the smallest visible row (CSS px) and the smallest text in a row (CSS px).
// Before the page loads, CanvasRenderingContext2D.prototype.fillText is wrapped (as tests/phone-audit.mjs does), so
// the text is measured as it's really drawn, after the phone's raise. Frames are rendered by hand (render(ctx)).
//   node tests/menu-fit.mjs [dist/web/index.html] [--sizes 667x300,...] [--shots dir]
import { SCREENS } from './phone-audit.mjs';

export const MF_SIZES = [
  ['568x320', { viewport: { width: 568, height: 320 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ['667x300', { viewport: { width: 667, height: 300 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ['750x342', { viewport: { width: 750, height: 342 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }],
  ['844x390', { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }],
  ['1280x800 (Steam Deck)', { viewport: { width: 1280, height: 800 } }],
  ['1280x720 desktop', { viewport: { width: 1280, height: 720 } }]
];
export const MF_TEXT = [['Normal', 0], ['Large', 1]];
export const MF_MIN_ROW = 40, MF_MIN_TEXT = 14;

export const MF_INIT = `(() => {
  window.__mf = { on: false, cur: null, lists: [], free: [] };
  const P = CanvasRenderingContext2D.prototype, f = P.fillText;
  P.fillText = function (text, x, y, mw) {
    const A = window.__mf;
    try {
      if (A.on && this.canvas && this.canvas.id === 'game' && this.globalAlpha > 0.05 && String(text).trim()) {
        const t = String(text), w = this.measureText(t).width, al = this.textAlign, L = al === 'center' ? x - w / 2 : (al === 'right' || al === 'end') ? x - w : x;
        const m = this.getTransform(), a = m.transformPoint(new DOMPoint(L, y)), b = m.transformPoint(new DOMPoint(L + w, y));
        const px = parseFloat((/([\\d.]+)px/.exec(this.font) || [])[1] || '0');
        const mt = this.measureText(t), up = (mt.actualBoundingBoxAscent || 0) * Math.hypot(m.c, m.d), dn = (mt.actualBoundingBoxDescent || 0) * Math.hypot(m.c, m.d), bl = this.textBaseline;
        const yt = bl === 'middle' ? a.y - (up + dn) / 2 : bl === 'top' || bl === 'hanging' ? a.y : a.y - up;
        const rec = { t: t.slice(0, 48), l: Math.min(a.x, b.x), r: Math.max(a.x, b.x), y: a.y, top: yt, bot: yt + up + dn, css: px * Math.hypot(m.a, m.b) * (this.canvas.getBoundingClientRect().width / this.canvas.width), mw: mw !== undefined };
        (A.cur ? A.cur.texts : A.free).push(rec);
      }
    } catch (e) {}
    return mw === undefined ? f.call(this, text, x, y) : f.call(this, text, x, y, mw);
  };
})();`;

// in the page, after load: wrap drawMenuList to collect each list's rects and texts
const MF_HOOK = `(() => {
  if (window.__mfHooked) return; window.__mfHooked = true;
  const _d = drawMenuList;
  drawMenuList = function (g, key, items) {
    const A = window.__mf, r0 = (Game.rects || []).length, prev = A.cur, T = g.getTransform(), L = { key, n: items.length, labels: items.map(i => String(i.label)), texts: [], off: [T.e / T.a - (Game.ox || 0), T.f / T.d] };   // (Game.ox: addRect adds it itself)
    A.cur = L;
    try { return _d.apply(this, arguments); }
    finally { A.cur = prev; L.rects = (Game.rects || []).slice(r0); if (A.on) A.lists.push(L); }
  };
})()`;

// in the page: render the screen until it settles, then one recorded frame, and check it
const MF_CHECK = `((name) => {
  const A = window.__mf;
  Game.toastT = 0;                                                       // (a toast floats over any screen by design)
  for (let f = 0; f < 30; f++) { Game.rdt = 1 / 20; render(ctx); }
  A.lists = []; A.free = []; A.on = true; Game.rdt = 1 / 60; render(ctx); A.on = false;
  const s = canvas.width / W, k = canvas.getBoundingClientRect().width / W, out = { lists: [], clipped: [], hidden: [], label: [], tap: [], covered: [], minRow: Infinity, minText: Infinity, rows: 0 };
  for (const L of A.lists) {
    const tagged = L.rects.filter(r => r.mi != null), R = tagged.length ? tagged : L.rects.slice(0, L.n);
    if (!R.length) continue;                                             // (a list drawn without taps: fading out, or behind a submenu)
    const info = typeof MenuFit !== 'undefined' && MenuFit.lists && MenuFit.lists[L.key] || null;
    out.lists.push({ key: L.key, n: L.n, drawn: R.length, scroll: !!(info && info.scroll), first: info ? info.first : 0 });
    if (R.length < L.n && !(info && info.scroll)) out.hidden.push(name + ' ' + L.key + ': ' + (L.n - R.length) + ' rows not drawn');
    R.forEach((r0, j) => {
      // where the row is drawn: its rect, moved by the transform the list was drawn under (before 9.40.0 the rect
      // didn't follow it); a tap there has to land on this row
      const r = r0.mi != null ? r0 : { x: r0.x + L.off[0], y: r0.y + L.off[1], w: r0.w, h: r0.h };
      const i = r0.mi != null ? r0.mi : j, lab = L.labels[i] || '#' + i;
      out.rows++;
      if (r.y < -1 || r.y + r.h > H + 1 || r.x < -1 || r.x + r.w > W + 1) out.clipped.push(name + ': "' + lab + '" ' + [r.x, r.y, r.w, r.h].map(v => Math.round(v)).join(','));
      out.minRow = Math.min(out.minRow, r.h * k);
      const hit = tapWho(r.x + r.w / 2, r.y + r.h / 2);
      if (hit !== r0) out.tap.push(name + ': "' + lab + '"' + (r !== r0 ? ' (the row is drawn ' + Math.round(L.off[0]) + ',' + Math.round(L.off[1]) + ' px from its tap area)' : ''));
      for (const t of A.free) if (String(L.labels[i] || '').trim() && (   // (a row with no label: the screen writes on it itself, as the pause menu's greyed-out timeout)
        Math.min(t.r / s, r.x + r.w) - Math.max(t.l / s, r.x) > 2 && Math.min(t.bot / s, r.y + r.h) - Math.max(t.top / s, r.y) > 2)) out.covered.push(name + ': "' + t.t + '" over "' + lab + '"');
      for (const t of L.texts) {
        const cy = t.y / s; if (cy < r.y || cy > r.y + r.h) continue;
        if (/^[\u25B2\u25BC]$/.test(t.t)) continue;                       // (the list's own ▲ ▼)
        out.minText = Math.min(out.minText, t.css);
        if (t.l / s < r.x - 1 || t.r / s > r.x + r.w + 1 || t.mw) out.label.push(name + ': "' + t.t + '" ' + Math.round(t.l / s) + '-' + Math.round(t.r / s) + ' in ' + Math.round(r.x) + '-' + Math.round(r.x + r.w));
      }
    });
  }
  return out;
})`;

const ONLINE = `goTitle(); try { localStorage.setItem('islamdunk.lobby', JSON.stringify({ code: 'QXZT', role: 'host', t: Date.now() })); } catch (e) {}
  Net.avail = 'yes'; Net.reason = ''; refreshOnlineItems(); Game.screen = 'online'; Game.idx = 0;`;
// the title's submenus, each open (and the groups inside them)
const titleOpen = path => `goTitle(); { const m = menuState('title'); m.path = []; m.sub = -1; let L = TITLE_MENU(); const P = ${JSON.stringify(path)};
  for (const i of P) { menuActivate('title', TITLE_MENU(), i); } }`;
const FROM_AUDIT = ['match: pause', 'minis', 'profile', 'tournament setup', 'barakah run', 'funmodes', 'career menu', 'hub', 'story: hub'];
export function menuScreens(titleMenu, groups, demo) {
  const S = [['title', `goTitle();`]];
  titleMenu.forEach((e, i) => {
    if (!e.sub) return;
    S.push([(demo ? 'demo ' : '') + 'title: ' + e.label, titleOpen([i])]);
    e.sub.forEach((f, j) => { if (f.sub) S.push([(demo ? 'demo ' : '') + 'title: ' + e.label + ' > ' + f.label, titleOpen([i, j])]); });
  });
  if (demo) return S.map(([n, js]) => [n === 'title' ? 'demo title' : n, js]);
  S.push(['settings', `goTitle(); Game.screen = 'settings'; Game.setGroup = null; Game.idx = 0;`]);
  groups.forEach((gname, i) => S.push(['settings: ' + gname, `goTitle(); Game.screen = 'settings'; Game.setGroup = ${i}; Game.idx = 0;`]));
  S.push(['online (Reopen lobby)', ONLINE]);
  for (const [n, js] of SCREENS) if (FROM_AUDIT.includes(n)) S.push([n, js]);
  return S;
}

// a page per size (both text sizes on it); the demo on its own page
export async function menuFit(browser, base, sizes, texts, { demo = false, shots = null } = {}) {
  const out = [];
  for (const [sizeName, dev] of sizes) out.push(...await menuFitOne(browser, base, [[sizeName, dev]], texts, { demo, shots }));
  return out;
}
async function menuFitOne(browser, base, sizes, texts, { demo = false, shots = null } = {}) {
  const dev = sizes[0][1], touch = !!dev.hasTouch;
  const ctx = await browser.newContext(Object.assign({}, dev));
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|gstatic\.com\/firebasejs|islamdunk-ice\.[^/]*workers\.dev/, r => r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('islamdunk.welcomed', '1'); } catch (e) {} });
  await ctx.addInitScript(MF_INIT);
  const p = await ctx.newPage(), errs = [], out = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + '/' + (demo ? '?demo=1' : ''));
  await p.waitForFunction(() => typeof Game !== 'undefined' && Game.screen !== undefined && typeof drawMenuList === 'function', null, { timeout: 20000 });
  await p.evaluate(MF_HOOK);
  const meta = await p.evaluate(() => ({ title: TITLE_MENU().map(e => ({ label: e.label, sub: e.sub ? e.sub.map(f => ({ label: f.label, sub: !!f.sub })) : null })),
    groups: typeof SET_GROUPS !== 'undefined' ? SET_GROUPS.map(g => g.name) : [] }));
  const screens = menuScreens(meta.title, meta.groups, demo);
  for (const [sizeName, d] of sizes) {
    for (const textSize of texts) {
      const res = { size: sizeName, text: textSize, demo, screens: {}, clipped: [], hidden: [], label: [], tap: [], covered: [], minRow: Infinity, minText: Infinity, rows: 0, errs: [] };
      for (const [name, js] of screens) {
        errs.length = 0;
        const set = await p.evaluate(([js, t, ts]) => { Input.touchMode = t; if (t) Input.lastDev = 'touch'; SETTINGS.textSize = ts; try { (0, eval)(js); } catch (e) { return String(e && e.message || e); } Input.touchMode = t; SETTINGS.textSize = ts; return null; }, [js, touch, textSize]);
        if (set) { res.errs.push(`${name}: setup failed: ${set}`); continue; }
        let r; try { r = await p.evaluate(MF_CHECK + '(' + JSON.stringify(name) + ')'); } catch (e) { res.errs.push(`${name}: ${e.message.split('\n')[0]}`); continue; }
        res.errs.push(...errs.map(e => name + ': ' + e));
        res.screens[name] = r.lists;
        for (const kk of ['clipped', 'hidden', 'label', 'tap', 'covered']) res[kk].push(...r[kk]);
        res.minRow = Math.min(res.minRow, r.minRow); res.minText = Math.min(res.minText, r.minText); res.rows += r.rows;
        if (shots && sizeName === shots.size && !textSize && shots.names.includes(name)) await p.screenshot({ path: `${shots.dir}/${shots.tag}-${name.replace(/[^a-z0-9]+/gi, '-')}.png` });
      }
      out.push(res);
    }
  }
  await ctx.close();
  return out;
}

export const mfSummary = r => `${r.size}, ${r.text ? 'Large' : 'Normal'} text: ${r.rows} rows; clipped ${r.clipped.length}, not reachable ${r.hidden.length}, labels out of their pill ${r.label.length}, taps missing ${r.tap.length}, rows under other text ${r.covered.length}; smallest row ${Math.round(r.minRow * 10) / 10} CSS px, smallest text ${Math.round(r.minText * 10) / 10} CSS px; scrolling lists ${Object.values(r.screens).flat().filter(l => l.scroll).length}`;
export const mfProblems = r => [...r.clipped.map(x => 'clipped: ' + x), ...r.hidden.map(x => 'not reachable: ' + x), ...r.label.map(x => 'label: ' + x), ...r.tap.map(x => 'tap: ' + x), ...r.covered.map(x => 'covered: ' + x),
  ...(r.minRow < MF_MIN_ROW - 0.5 ? ['a row ' + Math.round(r.minRow * 10) / 10 + ' CSS px tall'] : []), ...(r.minText < MF_MIN_TEXT - 0.2 ? ['text ' + Math.round(r.minText * 10) / 10 + ' CSS px in a row'] : []), ...r.errs];

export function menuFitTests() {
  const run = filter => async ({ browser, base }) => {
    const bad = [], detail = [], S = MF_SIZES.filter(([n]) => filter.test(n));
    for (const group of [S.filter(([, d]) => d.hasTouch), S.filter(([, d]) => !d.hasTouch)]) {
      if (!group.length) continue;
      for (const demo of [false, true]) for (const r of await menuFit(browser, base, group, demo ? [0] : MF_TEXT.map(t => t[1]), { demo })) {
        detail.push((demo ? 'demo ' : '') + mfSummary(r));
        bad.push(...mfProblems(r).map(x => `${r.size} ${r.text ? 'Large' : 'Normal'}${demo ? ' demo' : ''}: ${x}`));
      }
    }
    return { ok: !bad.length, detail: [...bad.slice(0, 40), ...detail] };
  };
  // a real touch on a list that scrolls (the title at 667x300 shows 3 of its 6 rows): a drag scrolls it and selects
  // nothing; a tap still picks the row under the finger; ▼ pages
  const scroll = async ({ browser, base }) => {
    const ctx = await browser.newContext(MF_SIZES.find(([n]) => n === '667x300')[1]), errs = [];
    await ctx.route(/fonts\.(googleapis|gstatic)\.com|gstatic\.com\/firebasejs|islamdunk-ice\.[^/]*workers\.dev/, r => r.abort());
    await ctx.addInitScript(() => { try { localStorage.setItem('islamdunk.welcomed', '1'); } catch (e) {} });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/'); await p.waitForFunction(() => typeof Game !== 'undefined' && Game.screen !== undefined && typeof MenuFit !== 'undefined', null, { timeout: 20000 });
    await p.evaluate(() => { Input.touchMode = true; goTitle(); }); await p.waitForTimeout(700);
    const cdp = await ctx.newCDPSession(p), wait = ms => p.waitForTimeout(ms);
    const css = (x, y) => p.evaluate(([x, y]) => { const r = document.getElementById('game').getBoundingClientRect(); return [r.left + x * r.width / W, r.top + y * r.height / H]; }, [x, y]);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const st = () => p.evaluate(() => ({ L: MenuFit.lists['title:p'], screen: Game.screen, sub: menuState('title').sub, rows: Game.rects.filter(r => r.mi != null).map(r => [r.mi, r.y]) }));
    const out = {}; let s = await st();
    out.start = [s.L.first, s.L.vis, s.L.n];
    const [x0, y0] = await css(s.L.x + s.L.w / 2, s.rows[2][1] + 30), [, y1] = await css(s.L.x + s.L.w / 2, s.rows[2][1] + 30 - 2 * s.L.pitch);
    await touch('touchStart', x0, y0); for (let k = 1; k <= 8; k++) { await touch('touchMove', x0, y0 + (y1 - y0) * k / 8); await wait(30); } await touch('touchEnd'); await wait(300);
    s = await st(); out.dragged = { first: s.L.first, screen: s.screen, sub: s.sub };
    const top = s.rows[0], [tx, ty] = await css(s.L.x + s.L.w / 2, top[1] + 30); await touch('touchStart', tx, ty); await wait(60); await touch('touchEnd'); await wait(400);
    s = await st(); out.tapped = { picked: top[0], sub: s.sub };
    await p.evaluate(() => { closeSub('title'); goTitle(); MenuFit.first['title:p'] = 0; }); await wait(700);
    const cue = await p.evaluate(() => Game.rects.filter(r => r.cue).map(q => [q.x + q.w / 2, q.y + q.h / 2]));
    if (cue.length) { const [cx, cy] = await css(...cue[cue.length - 1]); await touch('touchStart', cx, cy); await touch('touchEnd'); await wait(300); }
    s = await st(); out.paged = s.L.first;
    await ctx.close();
    const ok = out.start[1] < out.start[2] && out.dragged.first === 2 && out.dragged.screen === 'title' && out.dragged.sub === -1 && out.tapped.sub === out.tapped.picked && out.paged > 0 && !errs.length;
    return { ok, detail: [JSON.stringify(out), ...errs] };
  };
  return { 'menu-fit': run(/^667x300/), 'menu-fit-all': run(/./), 'menu-scroll': scroll };   // (fast: the brief's phone size; the full tier: all six)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { chromium } = await import('playwright');
  const { createServer } = await import('node:http'); const fs = await import('node:fs');
  const args = process.argv.slice(2), file = args.find(a => a.endsWith('.html')) || 'dist/web/index.html';
  const sz = (args.includes('--sizes') ? args[args.indexOf('--sizes') + 1] : '').split(',').filter(Boolean), shotDir = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
  const html = fs.readFileSync(file);
  const srv = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(8934);
  const b = await chromium.launch(), S = MF_SIZES.filter(([n]) => !sz.length || sz.some(x => n.startsWith(x)));
  const names = ['title', 'demo title', 'demo title: Quick Play > Play a game', 'title: Quick Play', 'settings', 'settings: Game', 'settings: Controls & camera', 'online (Reopen lobby)', 'match: pause', 'hub', 'story: hub', 'profile'];
  for (const group of [S.filter(([, d]) => d.hasTouch), S.filter(([, d]) => !d.hasTouch)]) {
    if (!group.length) continue;
    for (const demo of [false, true]) for (const r of await menuFit(b, 'http://localhost:8934', group, demo ? [0] : MF_TEXT.map(t => t[1]), { demo, shots: shotDir ? { dir: shotDir, size: '667x300', tag: demo ? 'demo' : 'menu', names } : null })) {
      console.log((demo ? 'demo ' : '') + mfSummary(r));
      for (const x of mfProblems(r).slice(0, +(process.env.N || 12))) console.log('   ', x);
    }
  }
  await b.close(); srv.close();
}
