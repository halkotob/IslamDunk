// v9.37.0 ios-app (fast): the iPhone app's web side (dist/ios, `vite build --mode ios`) with its native plugins faked
// through Capacitor's own CapacitorCustomPlatform hook (the real ones need a Mac and an iPhone: docs/mobile/ios.md).
// The fake Filesystem keeps its files in this test, outside the page, like the phone's disk.
//   - nothing is fetched outside the app's folder (no Google Fonts, no gstatic); the display font loads from the app
//   - saves: a career written in web storage reaches Library/islamdunk/save.json; a second write keeps the first as
//     save.bak.json; "kill and relaunch" (a new page, the same web storage) keeps the career and restores nothing;
//     "web storage wiped" (a new context, the file kept) puts the career back, reloads once and says so
//   - the app goes to the background (App appStateChange): the match pauses, the sound stops, the save file is written;
//     back: the sound comes back, the match stays on the pause menu
//   - headphones unplugged (IDNative): sound stops until the next tap; the performance report has frame times
// ios-smoke (full tier): the Simulator smoke run's web side: with Library/islamdunk/smoke.json a match is played to the
// end and the report (frame times, start, errors) written to smoke-result.json
//   - haptics on a dunk, the buzzer and a three at the buzzer (and none with Vibration Off); KeepAwake on in a match and
//     off in a menu; Settings has Vibration and no Fullscreen; Export save goes to the share sheet with a file;
//     an invite link points at the web game
import path from 'node:path';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { serveDir } from '../tools/studio-run.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export const IOS_APP_TESTS = {};
// the fake native side: every plugin call is recorded; Filesystem works on `files` (kept by the test)
const FAKE = `(() => {
  // the native bridge as Capacitor's runtime sees it on an iPhone: the plugin headers, nativePromise, nativeCallback
  const listeners = window.__listeners = {};
  const M = { Filesystem: ['writeFile', 'readFile', 'deleteFile', 'rename'], App: [], Haptics: ['impact', 'notification'], Share: ['share'],
    Browser: ['open'], KeepAwake: ['keepAwake', 'allowSleep'], IDNative: ['thermal'] };
  window.CapacitorCustomPlatform = { name: 'ios', plugins: {} };
  window.Capacitor = {
    PluginHeaders: Object.entries(M).map(([name, ms]) => ({ name, methods: ms.map(n => ({ name: n, rtype: 'promise' })).concat([{ name: 'addListener', rtype: 'callback' }, { name: 'removeListener', rtype: 'promise' }]) })),
    nativePromise: (plug, method, o) => window.__native(plug, method, JSON.stringify(o || {})).then(r => { const v = JSON.parse(r); if (v && v.__err) throw new Error(v.__err); return v; }),
    nativeCallback: (plug, method, o, cb) => { if (method === 'addListener') (listeners[plug + ':' + o.eventName] = listeners[plug + ':' + o.eventName] || []).push(cb); return String(Math.random()); },
  };
  window.__emit = (k, d) => (listeners[k] || []).forEach(f => f(d));
})();`;

const run = smokeOnly => async ({ browser }) => {
  execSync('npx vite build --mode ios', { cwd: ROOT, stdio: 'ignore' });
  const { srv, base } = await serveDir(path.join(ROOT, 'dist/ios'));
  const files = {}, calls = [], errs = [], outside = [], detail = [];
  const native = async (src, plug, method, json) => {
    const o = JSON.parse(json); calls.push([plug, method, o]);
    if (plug !== 'Filesystem') return JSON.stringify({});
    const k = p => (o.directory || '') + '/' + p;
    if (method === 'writeFile') { files[k(o.path)] = o.data; return JSON.stringify({ uri: 'file:///' + k(o.path) }); }
    if (method === 'readFile') return JSON.stringify(k(o.path) in files ? { data: files[k(o.path)] } : { __err: 'File does not exist' });
    if (method === 'deleteFile') { if (!(k(o.path) in files)) return JSON.stringify({ __err: 'no file' }); delete files[k(o.path)]; return '{}'; }
    if (method === 'rename') { const a = k(o.from), b = k(o.to || o.from); if (!(a in files)) return JSON.stringify({ __err: 'no file' }); files[b] = files[a]; delete files[a]; return '{}'; }
    return '{}';
  };
  const ctxFor = async () => {
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
    await ctx.exposeBinding('__native', native);
    await ctx.addInitScript(FAKE);
    await ctx.addInitScript(() => { try { localStorage.setItem('islamdunk.welcomed', '1'); } catch (e) {} });
    return ctx;
  };
  const openApp = async ctx => {
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(e.message));
    p.on('request', r => { const u = r.url(); if (!u.startsWith(base) && !/^(data|blob):/.test(u)) outside.push(u); });
    await p.goto(base + '/index.html?nowelcome=1');
    await p.waitForFunction(() => typeof Game !== 'undefined' && Game.screen === 'title' && window.IDSave && IDSave.ready, null, { timeout: 30000 });
    return p;
  };
  const saved = () => { const f = files['LIBRARY/islamdunk/save.json']; return f ? JSON.parse(f).keys : null; };
  const CAREER = JSON.stringify({ v: 1, name: 'Test Player', season: 2, wins: 7, losses: 3 });
  if (smokeOnly) {
    files['LIBRARY/islamdunk/smoke.json'] = JSON.stringify({ periodSeconds: 2 });
    const ctx = await ctxFor(), p = await openApp(ctx);
    const t0 = Date.now(); while (!files['LIBRARY/islamdunk/smoke-result.json'] && Date.now() - t0 < 120000) await p.waitForTimeout(500);
    const smoke = files['LIBRARY/islamdunk/smoke-result.json'] ? JSON.parse(files['LIBRARY/islamdunk/smoke-result.json']) : {};
    await ctx.close(); srv.close();
    const ok = smoke.finished === true && smoke.frames > 300 && smoke.p50ms > 0 && smoke.p95ms >= smoke.p50ms && smoke.startToTitleMs > 0 && Array.isArray(smoke.errors) && !smoke.errors.length && !files['LIBRARY/islamdunk/smoke.json'] && !errs.length;
    return { ok, detail: [`smoke run: finished ${smoke.finished} (${(smoke.score || []).join('-')}), ${smoke.frames} frames over ${smoke.matchSeconds} s, p50 ${smoke.p50ms} ms, p95 ${smoke.p95ms} ms, title after ${smoke.startToTitleMs} ms, errors ${(smoke.errors || []).length}; the trigger file removed ${!files['LIBRARY/islamdunk/smoke.json']}`, ...errs] };
  }
  let ctx = await ctxFor(), p = await openApp(ctx);
  const font = await p.evaluate(() => document.fonts.check('20px "Lilita One"'));
  // 1. a career save reaches the file; a second one leaves the first as the backup
  await p.evaluate(c => { localStorage.setItem('islamdunk.career.auto', c); }, CAREER);
  await p.waitForTimeout(1300);
  const first = saved();
  await p.evaluate(c => { const o = JSON.parse(c); o.wins = 8; localStorage.setItem('islamdunk.career.auto', JSON.stringify(o)); }, CAREER);
  await p.waitForTimeout(1300);
  const second = saved(), bak = files['LIBRARY/islamdunk/save.bak.json'] && JSON.parse(files['LIBRARY/islamdunk/save.bak.json']).keys;
  // 2. Settings, background and foreground, haptics, keep-awake, the share sheet, the invite link
  const r = await p.evaluate(async () => {
    const out = { rows: SET_ITEMS.map(s => s.label) };
    newMatch(TEAMS[0], TEAMS[1], { humans: [{ team: 0, slot: 0, pad: 0 }] }); Game.screen = 'play'; Game.paused = false; M.phase = 'live';
    if (!SFX.ctx) SFX.init && SFX.init();
    await new Promise(r => setTimeout(r, 1300));
    out.awakeInMatch = IDiOS.awake;
    localStorage.setItem('islamdunk.profile', JSON.stringify({ xp: 5 }));
    window.__emit('App:appStateChange', { isActive: false });
    out.pausedAway = Game.paused; out.soundAway = SFX.ctx ? SFX.ctx.state : 'none';
    await new Promise(r => setTimeout(r, 200));
    window.__emit('App:appStateChange', { isActive: true });
    await new Promise(r => setTimeout(r, 200));
    out.pausedBack = Game.paused;
    // haptics
    IDiOS.haptics.length = 0;
    SFX.slam(); await new Promise(r => setTimeout(r, 200)); SFX.buzzer(); await new Promise(r => setTimeout(r, 200));
    makeFeel(M.hoops ? M.hoops[0] : attackHoop(0), { }, M.players[0], 3, 0, true, false);
    out.haptics = IDiOS.haptics.slice();
    SETTINGS.vibration = false; IDiOS.haptics.length = 0; await new Promise(r => setTimeout(r, 200)); SFX.slam(); out.hapticsOff = IDiOS.haptics.length; SETTINGS.vibration = true;
    // headphones
    window.__emit('IDNative:unplugged', {}); out.unplugged = IDiOS.routeStops;
    // a menu: the screen may sleep
    goTitle(); await new Promise(r => setTimeout(r, 1300)); out.awakeInMenu = IDiOS.awake;
    // Export save: the share sheet
    openSaveExport(() => goTitle()); ssDownload(); await new Promise(r => setTimeout(r, 300)); out.shareMsg = SaveIO.msg;
    Net.code = 'ABCD'; out.invite = Lobby.link(); Net.code = null;
    return out;
  });
  const share = calls.find(c => c[0] === 'Share' && c[1] === 'share'), shareFile = calls.find(c => c[0] === 'Filesystem' && c[1] === 'writeFile' && c[2].directory === 'CACHE');
  const awake = calls.filter(c => c[0] === 'KeepAwake').map(c => c[1]);
  const flushedAway = !!(saved() && saved()['islamdunk.profile']);
  await p.close();
  // 3. kill and relaunch: the same web storage, the career is there, nothing restored
  p = await openApp(ctx);
  const relaunch = await p.evaluate(() => ({ career: JSON.parse(localStorage.getItem('islamdunk.career.auto') || 'null'), notes: SafeSave.notes.slice(), restored: IDiOS.restored || 0 }));
  await ctx.close();
  // 4. web storage wiped (a new context: empty storage, the same file): restored, reloaded once, told
  ctx = await ctxFor(); p = await openApp(ctx);
  const wiped = await p.evaluate(() => ({ career: JSON.parse(localStorage.getItem('islamdunk.career.auto') || 'null'), profile: localStorage.getItem('islamdunk.profile'), notes: SafeSave.notes.concat(Game.toastMsg || []), restored: IDiOS.restored || 0 }));   // (the note may be on screen already)
  await ctx.close();
  srv.close();
  detail.push(`fetched outside the app: ${outside.length ? outside.join(', ') : 'nothing'}; the display font from the app ${font}`,
    `saves: first write in the file ${!!(first && first['islamdunk.career.auto'])}; after a second, the file has wins ${second && JSON.parse(second['islamdunk.career.auto']).wins} and the backup ${bak && JSON.parse(bak['islamdunk.career.auto']).wins}`,
    `background: paused ${r.pausedAway}, sound ${r.soundAway}, the profile written to the file at once ${flushedAway}; back: still on the pause menu ${r.pausedBack}`,
    `haptics ${JSON.stringify(r.haptics)} (Vibration Off: ${r.hapticsOff}); headphones out: sound stopped ${r.unplugged}`,
    `awake in a match ${r.awakeInMatch}, in a menu ${r.awakeInMenu} (calls ${awake.join(', ')})`,
    `Settings: Vibration ${r.rows.includes('Vibration')}, Fullscreen ${r.rows.some(x => /Fullscreen/.test(x))}; Export: ${r.shareMsg} (share sheet with a file ${!!(share && share[2].files && share[2].files[0] === (shareFile && 'file:///CACHE/' + shareFile[2].path))}); invite ${r.invite}`,
    `kill and relaunch: career wins ${relaunch.career && relaunch.career.wins}, restored ${relaunch.restored}`,
    `web storage wiped: career wins ${wiped.career && wiped.career.wins}, profile ${!!wiped.profile}, restored ${wiped.restored} keys, told ${wiped.notes.some(n => /Restored your saves/.test(n))}`, ...errs);
  const ok = !outside.length && font && first && second && JSON.parse(second['islamdunk.career.auto']).wins === 8 && bak && JSON.parse(bak['islamdunk.career.auto']).wins === 7
    && r.pausedAway && r.soundAway !== 'running' && flushedAway && r.pausedBack
    && r.haptics.join() === 'dunk,buzzer,three' && r.hapticsOff === 0 && r.unplugged === 1 && r.awakeInMatch === true && r.awakeInMenu === false && awake.includes('keepAwake') && awake.includes('allowSleep')
    && r.rows.includes('Vibration') && !r.rows.some(x => /Fullscreen|Controller vibration/.test(x)) && share && shareFile && /^Shared /.test(r.shareMsg)
    && r.invite === 'https://halkotob.github.io/IslamDunk/?join=ABCD'
    && relaunch.career && relaunch.career.wins === 8 && !relaunch.restored
    && wiped.career && wiped.career.wins === 8 && wiped.profile && wiped.restored > 0 && wiped.notes.some(n => /Restored your saves/.test(n)) && !errs.length;
  return { ok, detail };
};
IOS_APP_TESTS['ios-app'] = run(false);
IOS_APP_TESTS['ios-smoke'] = run(true);   // (full tier: a whole match, about a minute)
