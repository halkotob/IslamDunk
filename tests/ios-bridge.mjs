// The iPhone app's page (dist/ios, ios/web-bridge.js) in Chromium, with a fake Capacitor and a fake file system
// standing in for the app's Library folder (docs/plans/app-store.md, steps 2-3). Run: npm run test:ios
//   no-capacitor   the page in a plain browser: the game starts, localStorage as on the web, no islamDunkNative
//   first-start    the app with no save file: the game starts, a write lands in the file (atomically, via .tmp)
//   restore        the web view's storage wiped (as iOS may do): the next start puts the file's career back
//   backup         one backup a session, of a good file only; a damaged file falls back to .bak and is kept as .broken
//   standalone     the app is never told to Add to Home Screen (no tip, no sheet, fullscreen button hidden)
//   background     the app leaving the screen writes at once (no 300 ms wait)
// Every case also fails on any page error. node tests/ios-bridge.mjs [--browser webkit]
import { chromium, webkit } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = path.join(ROOT, 'dist/ios/index.html');
if (!fs.existsSync(PAGE)) { console.error('no dist/ios/index.html: run npx vite build --mode ios'); process.exit(1); }
const html = fs.readFileSync(PAGE, 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SAVE = 'saves/islamdunk-save.json';

// the fake: Capacitor.nativePromise('Filesystem', ...) over a { path: text } map kept by the test (window.__files),
// copied in before the page starts and read back out after
const FAKE_CAP = files => {
  window.__files = files || {};
  window.__fsLog = [];
  const F = window.__files, key = o => (o.directory || '') + ':' + o.path;
  const fail = m => Promise.reject(new Error(m));
  window.Capacitor = {
    isNativePlatform: () => true, getPlatform: () => 'ios',
    nativePromise(plugin, method, o) {
      window.__fsLog.push(method + ' ' + (o.path || o.from + '>' + o.to));
      if (plugin !== 'Filesystem') return fail('no plugin ' + plugin);
      if (method === 'readFile') return key(o) in F ? Promise.resolve({ data: F[key(o)] }) : fail('File does not exist');
      if (method === 'writeFile') { F[key(o)] = o.data; return Promise.resolve({ uri: o.path }); }
      if (method === 'rename' || method === 'copy') {
        const a = (o.directory || '') + ':' + o.from, b = (o.toDirectory || o.directory || '') + ':' + o.to;
        if (!(a in F)) return fail('File does not exist'); F[b] = F[a]; if (method === 'rename') delete F[a]; return Promise.resolve({});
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
async function open({ capacitor = true, files = null, storage = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148' });
  await ctx.route('**/*', r => {
    const u = r.request().url();
    if (u === 'capacitor://localhost/' || u.startsWith('http://ios.local/')) return r.fulfill({ status: 200, contentType: 'text/html', body: html });
    return r.abort();
  });
  if (storage) await ctx.addInitScript(s => { if (!sessionStorage.getItem('__seeded')) { sessionStorage.setItem('__seeded', '1'); localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); } }, storage);
  if (capacitor) await ctx.addInitScript(FAKE_CAP, files);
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
  must(n.platform === 'ios' && n.edition === 'full' && n.store === '', JSON.stringify(n));
  await p.evaluate(() => localStorage.setItem('islamdunk.test', 'hello'));
  await sleep(600);
  const f = await files(p), s = saveOf(f), log = await p.evaluate(() => window.__fsLog);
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

await browser.close();
const bad = results.filter(r => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} passed` + (bad.length ? ': failed ' + bad.map(r => r.name).join(', ') : ''));
process.exit(bad.length ? 1 : 0);
