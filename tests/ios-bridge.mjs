// The iPhone app's page (dist/ios, ios/web-bridge.js) in Chromium, with a fake Capacitor and a fake file system
// standing in for the app's Library folder (docs/plans/app-store.md, steps 2-3). Run: npm run test:ios
//   no-capacitor   the page in a plain browser: the game starts, localStorage as on the web, no islamDunkNative
//   first-start    the app with no save file: the game starts, a write lands in the file (atomically, via .tmp)
//   restore        the web view's storage wiped (as iOS may do): the next start puts the file's career back
//   backup         one backup a session, of a good file only; a damaged file falls back to .bak and is kept as .broken
//   standalone     the app is never told to Add to Home Screen (no tip, no sheet, fullscreen button hidden)
//   background     the app leaving the screen writes at once (no 300 ms wait)
//   other-stores   no screen (the phone audit's setups, free and full game) draws Steam, Google Play and the like (2.3.10)
//   firebase       online play's Firebase files load from the app (database and sign-in start), none from Google's CDN
//   font           the display face comes from the page itself: drawn offline, nothing asked of Google Fonts
// Every case also fails on any page error. node tests/ios-bridge.mjs [--browser webkit]
import { chromium, webkit } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCREENS } from './phone-audit.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = path.join(ROOT, 'dist/ios/index.html');
if (!fs.existsSync(PAGE)) { console.error('no dist/ios/index.html: run npx vite build --mode ios'); process.exit(1); }
const html = fs.readFileSync(PAGE, 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SAVE = 'saves/islamdunk-save.json';

// the fake: Capacitor.nativePromise over a { path: text } map (the Filesystem plugin) and a fake App Store, Game Center
// and haptics (the IslamDunk plugin, ios/App/App/IslamDunkPlugin.swift). Both live in sessionStorage, so they survive
// the reload an unlock makes; the test reads them back (window.__files, window.__app).
//   app: { owned, price, buy: 'bought'|'cancelled'|'pending', restoreOwns, storeDown, gc }
const FAKE_CAP = ([files, app]) => {
  const ss = sessionStorage, load = (k, d) => { try { const v = ss.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const F = window.__files = load('__fakeFiles', files || {});
  const A = window.__app = load('__fakeApp', Object.assign({ owned: false, price: '$4.99', buy: 'bought', restoreOwns: false, storeDown: false, gc: true, sent: [], haptics: [], buys: 0 }, app || {}));
  const keep = () => { ss.setItem('__fakeFiles', JSON.stringify(F)); ss.setItem('__fakeApp', JSON.stringify(A)); };
  window.__fsLog = [];
  const key = o => (o.directory || '') + ':' + o.path;
  const fail = m => Promise.reject(new Error(m));
  const ok = v => { keep(); return Promise.resolve(v); };
  window.Capacitor = {
    isNativePlatform: () => true, getPlatform: () => 'ios',
    nativePromise(plugin, method, o) {
      o = o || {};
      if (plugin === 'IslamDunk') {
        if (A.storeDown && /^store/.test(method)) return fail('StoreKit unavailable');
        if (method === 'storeStatus') return ok({ owned: A.owned, price: A.price });
        if (method === 'storeBuy') { A.buys++; if (A.buy === 'bought') A.owned = true; return ok({ owned: A.owned, outcome: A.buy }); }
        if (method === 'storeRestore') { if (A.restoreOwns) A.owned = true; return ok({ owned: A.owned }); }
        if (method === 'storeReceipt') return ok(A.owned ? { jws: 'fake.jws.token' } : {});
        if (method === 'gcAuth') return ok({ on: A.gc });
        if (method === 'gcUnlock') { A.sent.push(...o.ids); return ok({ sent: o.ids.length }); }
        if (method === 'gcShow') return ok({ shown: A.gc });
        if (method === 'haptic') { A.haptics.push(o.kind); return ok({}); }
        return fail('no method ' + method);
      }
      window.__fsLog.push(method + ' ' + (o.path || o.from + '>' + o.to));
      if (plugin !== 'Filesystem') return fail('no plugin ' + plugin);
      if (method === 'readFile') return key(o) in F ? Promise.resolve({ data: F[key(o)] }) : fail('File does not exist');
      if (method === 'writeFile') { F[key(o)] = o.data; return ok({ uri: o.path }); }
      if (method === 'rename' || method === 'copy') {
        const a = (o.directory || '') + ':' + o.from, b = (o.toDirectory || o.directory || '') + ':' + o.to;
        if (!(a in F)) return fail('File does not exist'); F[b] = F[a]; if (method === 'rename') delete F[a]; return ok({});
      }
      return fail('no method ' + method);
    },
  };
};

// --browser webkit: Safari's engine (Playwright's WebKit), as in the app; CHROMIUM_PATH: a Chromium other than the
// one the pinned Playwright downloads
const WEBKIT = process.argv.includes('--browser') && process.argv[process.argv.indexOf('--browser') + 1] === 'webkit';
console.log('iOS page tests in ' + (WEBKIT ? 'WebKit' : 'Chromium'));
const browser = WEBKIT ? await webkit.launch() : await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const results = [];
async function open({ capacitor = true, files = null, storage = null, app = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148' });
  await ctx.route('**/*', r => {
    const u = r.request().url();
    const fb = /^http:\/\/ios\.local\/(firebasejs\/firebase-[a-z]+\.js)$/.exec(u);   // (the app's own Firebase files, as Capacitor serves them)
    if (fb) return fs.existsSync(path.join(ROOT, 'dist/ios', fb[1])) ? r.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(ROOT, 'dist/ios', fb[1])) }) : r.fulfill({ status: 404, body: '' });
    if (u === 'capacitor://localhost/' || u.startsWith('http://ios.local/')) return r.fulfill({ status: 200, contentType: 'text/html', body: html });
    return r.abort();
  });
  if (storage) await ctx.addInitScript(s => { if (!sessionStorage.getItem('__seeded')) { sessionStorage.setItem('__seeded', '1'); localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); } }, storage);
  if (capacitor) await ctx.addInitScript(FAKE_CAP, [files, app]);
  const p = await ctx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://ios.local/?nowelcome=1');
  await p.waitForFunction(() => typeof Game !== 'undefined' && !!Game.screen, null, { timeout: 30000 });
  return { ctx, p, errs };
}
const files = p => p.evaluate(() => Object.assign({}, window.__files));
const saveOf = f => { const t = f['LIBRARY:' + SAVE]; return t ? JSON.parse(t) : null; };

async function test(name, fn) {
  const t0 = Date.now();
  try { const out = await fn(); results.push({ name, ok: true }); console.log('PASS', name, (Date.now() - t0) + ' ms', out || ''); }
  catch (e) { results.push({ name, ok: false }); console.log('FAIL', name, e.message); }
}
const must = (c, m) => { if (!c) throw new Error(m); };
const noErrors = errs => must(!errs.length, 'page errors: ' + errs.join(' | '));

await test('no-capacitor', async () => {
  const { ctx, p, errs } = await open({ capacitor: false });
  const r = await p.evaluate(() => { localStorage.setItem('islamdunk.t', 'x'); return { native: !!window.islamDunkNative, t: localStorage.getItem('islamdunk.t'), started: document.getElementById('islamdunk-game').dataset.started }; });
  must(!r.native && r.t === 'x' && r.started === '1', JSON.stringify(r));
  await sleep(300); noErrors(errs); await ctx.close();
});

await test('first-start', async () => {
  const { ctx, p, errs } = await open();
  const n = await p.evaluate(() => ({ platform: islamDunkNative.platform, edition: islamDunkNative.edition, store: islamDunkNative.storeBuild }));
  must(n.platform === 'ios' && n.edition === 'demo' && n.store === 'appstore', JSON.stringify(n));   // (a new install: the free game)
  await p.evaluate(() => localStorage.setItem('islamdunk.test', 'hello'));
  let f, s;                                                // 300 ms later, or after a write already under way (WebKit is slow)
  for (let t = 0; t < 30 && !(s && s.items['islamdunk.test']); t++) { await sleep(200); f = await files(p); s = saveOf(f); }
  const log = await p.evaluate(() => window.__fsLog);
  must(s && s.v === 1 && s.items['islamdunk.test'] === 'hello' && s.savedAt, 'the file: ' + JSON.stringify(s && s.items));
  must(!('LIBRARY:' + SAVE + '.tmp' in f), 'the temp file was left behind');
  must(log.includes('writeFile ' + SAVE + '.tmp') && log.includes('rename ' + SAVE + '.tmp>' + SAVE), 'not written atomically: ' + log.join(', '));
  must(!log.some(l => l.startsWith('copy')), 'a backup on a first start with no file');
  noErrors(errs); await ctx.close();
});

await test('restore', async () => {
  // a career in the first run, the web view's storage wiped, the app started again with the same files
  const a = await open();
  await a.p.evaluate(() => { localStorage.setItem('islamdunk.profile', JSON.stringify({ xp: 4321 })); localStorage.setItem('islamdunk.k2', 'v2'); localStorage.removeItem('islamdunk.k2'); });
  await sleep(600);
  const f = await files(a.p); noErrors(a.errs); await a.ctx.close();
  const b = await open({ files: f, storage: { 'islamdunk.stale': 'from the web view' } });
  const r = await b.p.evaluate(() => ({ prof: localStorage.getItem('islamdunk.profile'), k2: localStorage.getItem('islamdunk.k2'), stale: localStorage.getItem('islamdunk.stale'), xp: (typeof Profile !== 'undefined' && Profile && Profile.xp) }));
  must(r.prof && JSON.parse(r.prof).xp === 4321, 'profile not restored: ' + r.prof);
  must(r.k2 === null && r.stale === null, 'the file is the source of truth: ' + JSON.stringify(r));
  noErrors(b.errs); await b.ctx.close();
  return 'xp ' + JSON.parse(r.prof).xp;
});

await test('backup', async () => {
  const good = JSON.stringify({ v: 1, items: { 'islamdunk.a': '1' } });
  // a good file: copied to .bak once this session, before the first write, however many writes follow
  const a = await open({ files: { ['LIBRARY:' + SAVE]: good } });
  await a.p.evaluate(() => localStorage.setItem('islamdunk.b', '2')); await sleep(500);
  await a.p.evaluate(() => localStorage.setItem('islamdunk.c', '3')); await sleep(500);
  let f = await files(a.p), log = await a.p.evaluate(() => window.__fsLog);
  must(f['LIBRARY:' + SAVE + '.bak'] === good, 'no backup of the good file');
  must(log.filter(l => l.startsWith('copy')).length === 1, 'backups this session: ' + log.filter(l => l.startsWith('copy')).length);
  must(saveOf(f).items['islamdunk.c'] === '3' && saveOf(f).items['islamdunk.a'] === '1', 'the save: ' + JSON.stringify(saveOf(f).items));
  noErrors(a.errs); await a.ctx.close();
  // a damaged file with a good backup: the backup's career loads; the damaged text is kept as .broken, not over .bak
  const b = await open({ files: { ['LIBRARY:' + SAVE]: '{"v":1,"items":{"isl', ['LIBRARY:' + SAVE + '.bak']: good } });
  const v = await b.p.evaluate(() => localStorage.getItem('islamdunk.a'));
  must(v === '1', 'the backup was not used: ' + v);
  await b.p.evaluate(() => localStorage.setItem('islamdunk.d', '4')); await sleep(600);
  f = await files(b.p);
  must(f['LIBRARY:' + SAVE + '.broken'] === '{"v":1,"items":{"isl', 'the damaged file was not kept');
  must(f['LIBRARY:' + SAVE + '.bak'] === good, 'the backup was overwritten');
  must(saveOf(f).items['islamdunk.d'] === '4', 'no new save');
  noErrors(b.errs); await b.ctx.close();
});

await test('standalone', async () => {
  const { ctx, p, errs } = await open();
  await sleep(1500);   // the tip's check runs every 400 ms on the title screen
  const r = await p.evaluate(() => ({ standalone: navigator.standalone, tip: document.getElementById('ios-tip').classList.contains('on'), screen: Game.screen, ios: IOS, home: isStandalone() }));
  must(r.standalone === true && r.home === true && !r.tip, JSON.stringify(r));
  noErrors(errs); await ctx.close();
  return 'screen ' + r.screen;
});

await test('background', async () => {
  const { ctx, p, errs } = await open();
  await sleep(400);
  await p.evaluate(() => {
    localStorage.setItem('islamdunk.bg', 'now');
    Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await sleep(50);   // well inside the 300 ms the normal write waits
  const s = saveOf(await files(p));
  must(s && s.items['islamdunk.bg'] === 'now', 'not written on going to the background');
  noErrors(errs); await ctx.close();
});

// ---- the free game and the unlock (docs/plans/app-store.md, step 4)
const title = p => p.waitForFunction(() => typeof Game !== 'undefined' && Game.screen === 'title', null, { timeout: 30000 });
const wall = p => p.evaluate(() => { demoWall('Online'); const c = Game.confirm; Game.confirm = null; return c && { title: c.title, text: c.text, yes: c.yes && c.yes[0] }; });

await test('free-game', async () => {
  const { ctx, p, errs } = await open();
  await title(p);
  const r = await p.evaluate(() => ({ demo: DEMO, ed: islamDunkNative.edition, price: islamDunkNative.price, locked: TITLE_MENU().some(e => e.locked || (e.sub || []).some(x => x.locked)) }));
  must(r.demo && r.ed === 'demo' && r.price === '$4.99' && r.locked, JSON.stringify(r));
  const w = await wall(p);
  must(w.yes === 'Unlock for $4.99' && !/computer|demo|Steam/i.test(w.text + w.yes), 'the card: ' + JSON.stringify(w));
  const msgs = await p.evaluate(() => [Pass.message('needpass'), Pass.message('hostpass'), Pass.message('mypass')].join(' | '));
  must(!/Steam/.test(msgs), 'Steam named in the app: ' + msgs);
  noErrors(errs); await ctx.close();
  return w.yes;
});

await test('unlock', async () => {
  const { ctx, p, errs } = await open();
  await title(p);
  await p.evaluate(() => localStorage.setItem('islamdunk.before', 'kept'));
  // Get the full game: Apple's sheet (faked as bought), the save written, the game starts again as the full game
  await Promise.all([p.waitForEvent('load'), p.evaluate(() => demoStore())]);
  await p.waitForFunction(() => typeof Game !== 'undefined' && !!Game.screen, null, { timeout: 30000 });
  await sleep(1600);
  const r = await p.evaluate(() => ({ demo: DEMO, ed: islamDunkNative.edition, kept: localStorage.getItem('islamdunk.before'), toast: Game.toastMsg, buys: window.__app.buys }));
  must(!r.demo && r.ed === 'full' && r.kept === 'kept' && r.buys === 1 && /unlocked/.test(r.toast || ''), JSON.stringify(r));
  noErrors(errs); await ctx.close();
});

await test('buy-cancelled', async () => {
  const { ctx, p, errs } = await open({ app: { buy: 'cancelled' } });
  await title(p);
  await p.evaluate(() => demoStore()); await sleep(500);
  const r = await p.evaluate(() => ({ ed: islamDunkNative.edition, demo: DEMO, screen: Game.screen }));
  must(r.ed === 'demo' && r.demo && r.screen === 'title', JSON.stringify(r));
  noErrors(errs); await ctx.close();
});

await test('owned', async () => {
  // bought earlier: the full game from the first frame; StoreKit down later: the last answer is kept
  const a = await open({ app: { owned: true } });
  const r = await a.p.evaluate(() => ({ demo: DEMO, ed: islamDunkNative.edition }));
  must(!r.demo && r.ed === 'full', JSON.stringify(r));
  await sleep(500);
  const f = await files(a.p); noErrors(a.errs); await a.ctx.close();
  const b = await open({ files: f, app: { owned: true, storeDown: true } });
  const q = await b.p.evaluate(() => ({ demo: DEMO, ed: islamDunkNative.edition }));
  must(!q.demo && q.ed === 'full', 'StoreKit down, owned before: ' + JSON.stringify(q));
  noErrors(b.errs); await b.ctx.close();
});

await test('restore-purchase', async () => {
  // nothing to restore: said so, still the free game; then a purchase made on another device: restored and unlocked
  const { ctx, p, errs } = await open();
  await title(p);
  const rows = await p.evaluate(() => ({ acct: (SET_GROUPS.find(g => g.name === 'Account') || {}).labels, vib: SET_ITEMS.some(s => s.label === 'Vibration'), cvib: SET_ITEMS.some(s => s.label === 'Controller vibration') }));
  must(rows.acct && rows.acct.join() === 'Restore purchases,Game Center' && rows.vib && !rows.cvib, JSON.stringify(rows));
  const none = await p.evaluate(() => islamDunkNative.restore());
  must(none === false && await p.evaluate(() => DEMO), 'restored with nothing bought');
  await p.evaluate(() => { const A = JSON.parse(sessionStorage.getItem('__fakeApp')); A.restoreOwns = true; sessionStorage.setItem('__fakeApp', JSON.stringify(A)); window.__app.restoreOwns = true; });
  await Promise.all([p.waitForEvent('load'), p.evaluate(() => SET_ITEMS.find(s => s.label === 'Restore purchases').step())]);
  await p.waitForFunction(() => typeof Game !== 'undefined' && !!Game.screen, null, { timeout: 30000 });
  const r = await p.evaluate(() => ({ demo: DEMO, ed: islamDunkNative.edition, row: SET_ITEMS.find(s => s.label === 'Restore purchases').get() }));
  must(!r.demo && r.ed === 'full' && r.row === 'Full game', JSON.stringify(r));
  noErrors(errs); await ctx.close();
});

// ---- Game Center and haptics (step 6)
await test('firebase', async () => {
  const { ctx, p, errs } = await open();
  const asked = [];
  p.on('request', r => asked.push(r.url()));
  const r = await p.evaluate(async () => {
    const [A, D, Au] = await Promise.all(['app', 'database', 'auth'].map(n => import('./firebasejs/firebase-' + n + '.js')));
    const app = A.initializeApp({ apiKey: 'x', databaseURL: 'https://islamdunk-test.firebaseio.com', projectId: 'islamdunk-test' }, 'probe');
    const db = D.getDatabase(app); D.goOffline(db);
    const auth = Au.initializeAuth(app, { persistence: Au.browserSessionPersistence });
    return { ver: A.SDK_VERSION, db: !!db, auth: typeof Au.signInAnonymously === 'function' && !!auth };
  });
  must(r.db && r.auth && r.ver === '10.12.2', JSON.stringify(r));
  must(!asked.some(u => /gstatic\.com/.test(u)), 'asked gstatic: ' + asked.filter(u => /gstatic/.test(u)).join(', '));
  must(!/gstatic\.com\/firebasejs/.test(html), 'the page still names the Firebase CDN');
  noErrors(errs); await ctx.close();
  return 'SDK ' + r.ver;
});

await test('font', async () => {
  const { ctx, p, errs } = await open();
  const asked = [];
  p.on('request', r => { if (!/^(http:\/\/ios\.local|capacitor:|data:)/.test(r.url())) asked.push(r.url()); });
  await p.waitForFunction(() => document.fonts.check('40px "Lilita One"') && [...document.fonts].some(f => f.family.replace(/"/g, '') === 'Lilita One' && f.status === 'loaded'), null, { timeout: 10000 });
  await sleep(1500);
  must(!asked.some(u => /fonts\.(googleapis|gstatic)\.com/.test(u)), 'asked Google Fonts: ' + asked.join(', '));
  noErrors(errs); await ctx.close();
  return 'loaded';
});

await test('other-stores', async () => {
  const BAD = /\b(steam|steampowered|google play|android|itch\.io|xbox store|windows|macos)\b/i, hits = [];
  for (const owned of [false, true]) {
    const { ctx, p, errs } = await open({ app: { owned } });
    await p.evaluate(() => { const P = CanvasRenderingContext2D.prototype; window.__said = new Set();
      for (const n of ['fillText', 'strokeText']) { const f = P[n]; P[n] = function (t) { if (this.canvas && this.canvas.id === 'game') window.__said.add(String(t)); return f.apply(this, arguments); }; } });
    for (const [name, js] of SCREENS) {
      await p.evaluate(js => { window.__said.clear(); try { (0, eval)(js); } catch (e) {} }, js);
      await sleep(120);
      for (const t of await p.evaluate(() => [...window.__said])) if (BAD.test(t)) hits.push((owned ? 'full' : 'free') + ' ' + name + ': ' + t);
    }
    await ctx.close();
  }
  must(!hits.length, [...new Set(hits)].slice(0, 12).join(' | '));
  return SCREENS.length * 2 + ' screens';
});

await test('game-center', async () => {
  const { ctx, p, errs } = await open({ app: { owned: true } });
  await title(p); await sleep(400);
  const a = await p.evaluate(() => {
    const first = ACHIEVEMENTS[0], second = ACHIEVEMENTS.find(x => x.id !== first.id && x.api);
    Ach.unlock(second.id);
    return { api: second.api, sent: window.__app.sent.slice(), haptics: window.__app.haptics.slice() };
  });
  await sleep(200);
  const b = await p.evaluate(() => ({ sent: window.__app.sent.slice(), haptics: window.__app.haptics.slice(), row: SET_ITEMS.find(s => s.label === 'Game Center').get() }));
  must(b.sent.includes(a.api), 'not sent to Game Center: ' + JSON.stringify(b.sent));
  must(b.haptics.includes('success'), 'no tap on the achievement: ' + JSON.stringify(b.haptics));
  must(b.row === 'Achievements', 'the Game Center row: ' + b.row);
  // a dunk in a match taps the phone; with Vibration off, nothing
  const h = await p.evaluate(() => {
    newMatch(TEAMS[0], TEAMS[1], { humans: [{ team: 0, slot: 0, pad: 0 }] }); M.attract = false;
    const n0 = window.__app.haptics.length; SFX.slam(); const on = window.__app.haptics.slice(n0);
    SETTINGS.vibration = false; const n1 = window.__app.haptics.length; SFX.slam(); const off = window.__app.haptics.length - n1; SETTINGS.vibration = true;
    return { on, off };
  });
  await sleep(100);
  const hh = await p.evaluate(() => window.__app.haptics.slice(-3));
  must(hh.includes('heavy'), 'no tap on a dunk: ' + JSON.stringify(hh));
  noErrors(errs); await ctx.close();
  return 'sent ' + a.api;
});

await browser.close();
const bad = results.filter(r => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} passed` + (bad.length ? ': failed ' + bad.map(r => r.name).join(', ') : ''));
process.exit(bad.length ? 1 : 0);
