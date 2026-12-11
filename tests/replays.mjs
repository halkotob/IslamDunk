// v9.33.0 save any play, My plays, share (docs/plans/replays.md; tests/run.mjs registers them):
//   plays-save   a Quick Play match: Save play from the pause menu, the V key, the touch pill after a basket (a real tap on
//                a phone-sized page) and the final screen's highlight each store a play in IndexedDB with its frames
//                (8 s before + 1 s after a live press), its label and player; the codec gives the frames back; a second
//                press within 3 s replaces the first; the sizes (raw, stored, a link at 60/30/20 fps) and the buffer's memory
//   plays-library  25 saves keep the newest 20 and the starred; a watched play looks as it did live; old My clips videos
//                play; keyboard, pad and touch
//   plays-share  Share on a phone (Chromium with Web Share on, a Pixel 7 held sideways): the video is made while the play is watched,
//                navigator.canShare is true for its file, and one tap on Share opens the sheet with it; on a desktop
//                without Web Share, Share downloads the video; Copy link gives a link of 8 KB or less that opens, in a
//                fresh page, straight into the same play (the frames within the link's rounding, the same picture, a
//                pixel counting as changed only if nothing within 1 px matches: the rounding moves edges under a pixel);
//                a link from another version says which version made it
//   rb-plays     an online (rollback) match on ?net=loop: the guest saves plays by key, the pause menu and the touch pill
//                while both phones press their own random buttons: every save is stored on the guest only, the match
//                never pauses, and every exchanged checksum matches (no desync)
import fs from 'node:fs';
import { chromium, devices } from 'playwright';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
// fill the replay buffer: a CPU match stepped by hand (no drawing), then handed to the real loop
const PREP = `(() => { window.__seed && window.__seed(7); newMatch(TEAMS[0], TEAMS[1], { humans: [{ team: 0, slot: 0, pad: 0 }], fmt: { format: 'quarters', len: 120 } });
  M.players[0].human = -1; Game.screen = 'play'; Game.paused = false; for (let n = 0; n < 60 * 12; n++) updateMatch(STEP); M.players[0].human = 0; })()`;
const latest = p => p.evaluate(() => playsAll().then(a => a.map(r => ({ id: r.id, src: r.src, label: r.label, idx: r.idx, n: r.n, np: r.np, peak: r.peak, z: r.z, bytes: r.data.length,
  v: r.v, teams: (r.meta.teams || []).map(t => t && t.name), score: r.meta.score, star: r.star }))));
export function replayTests({ newContext, open }) {
  const T = {};
  T['plays-save'] = async ({ browser, base }) => {
    const errs = [], ctx = await newContext(browser, { seed: true }), p = await open(ctx, base + '/', errs, 'plays');
    const r = {};
    await p.evaluate(PREP);
    r.bufMax = await p.evaluate(() => [Replay.max, Replay.buf.length]);
    // 1. the pause menu (paused offline: saved at once, 8 s back from the pause)
    r.pause = await p.evaluate(() => { Game.paused = true; Game.idx = 0; const it = pauseItems(), i = it.findIndex(x => /^Save play/.test(x[0])); const at = i; if (i >= 0) it[i][1]();
      return { at, label: (pauseItems()[i] || [])[0] }; });
    await p.waitForFunction(() => Plays.writes >= 1, null, { timeout: 5000 }).catch(() => {});
    await p.evaluate(() => { Game.paused = false; Plays.last = null; });
    // 2. the V key while playing: 1 s after the press, then stored
    await sleep(400);
    await p.keyboard.press('KeyV');
    r.keyPending = await p.evaluate(() => !!Plays.pending);
    await p.waitForFunction(() => Plays.writes >= 2, null, { timeout: 8000 }).catch(() => {});
    // 3. a second V within 3 s replaces it
    await p.keyboard.press('KeyV');
    await p.waitForFunction(() => Plays.writes >= 3, null, { timeout: 8000 }).catch(() => {});
    r.afterKeys = (await latest(p)).length;
    await ctx.close();
    // 4. touch: a phone-sized page, the pill after a basket, tapped for real
    const e2 = [], c2 = await newContext(browser, { seed: true, device: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true } });
    const q = await open(c2, base + '/', e2, 'plays-touch');
    await q.evaluate(PREP);
    await q.touchscreen.tap(5, 5); await q.evaluate(() => { Input.touchMode = true; });
    await q.evaluate(() => { FX.highlight(1, 2.5, 'THREE'); });   // (as onScore calls it after a made three)
    await sleep(300);
    r.pill = await q.evaluate(() => { const r = Game.rects.find(x => Math.abs(x.x + x.w / 2 - W / 2) < 2 && x.y < 20); if (!r) return null;
      const b = canvas.getBoundingClientRect(); return { x: b.left + (r.x + r.w / 2) / W * b.width, y: b.top + (r.y + r.h / 2) / H * b.height }; });
    if (r.pill) await q.touchscreen.tap(r.pill.x, r.pill.y);
    r.pillAfter = await q.evaluate(() => Plays.btnSaved);   // (at once: the match plays on, and its next basket shows a new pill)
    await q.waitForFunction(() => Plays.writes >= 1, null, { timeout: 8000 }).catch(() => {});
    r.touch = (await latest(q))[0] || null;
    // 5. the final screen: the best play's Save play, and V
    await q.evaluate(() => { for (let n = 0; n < 60 * 60 * 20 && M.phase !== 'over'; n++) { updateMatch(STEP); if (Game.screen === 'halftime') Game.screen = 'play'; } Game.screen = 'final'; Game.finalTab = 0; });
    await sleep(300);
    r.finalClips = await q.evaluate(() => (M.highlights || []).length);
    r.finalBtn = await q.evaluate(() => !!playFinalClip());
    await q.evaluate(() => { Input.pressed.KeyV = true; });
    await q.waitForFunction(() => Plays.writes >= 2, null, { timeout: 8000 }).catch(() => {});
    const all = await latest(q);
    r.final = all.find(x => x.src === 'final') || null;
    r.savedLabel = await q.evaluate(() => { const c = playFinalClip(); return c && c.savedId ? 'Saved' : 'not'; });
    // the codec gives the frames back (within the stored step), and a link's sizes
    r.codec = await q.evaluate(async () => {
      const rec = (await playsAll()).find(x => x.src === 'touch'), fr = playUnpack(await playInflate(rec.data, rec.z));
      const src = (M.highlights[0] || {}).frames || Replay.buf.slice(-540), out = { n: fr.length, np: fr[0].ps.length };
      const base = Replay.buf.slice(-540); let e = 0; const back = playUnpack(playPack(base));
      back.forEach((f, i) => { const a = playFlat(f), b = playFlat(base[i]); a.forEach((v, c) => { e = Math.max(e, Math.abs(v - b[c])); }); });
      out.storeErr = Math.round(e * 1000) / 1000;
      out.json = JSON.stringify(base).length; const st = playPack(base); out.raw = st.length; out.stored = (await playDeflate(st)).data.length;
      out.meta = (await playDeflate(new TextEncoder().encode(JSON.stringify(playMeta(M))))).data.length;
      for (const s of [1, 2, 3]) out['link' + s] = (await playDeflate(playPack(base, PLAY_Q_LINK, s))).data.length;
      return out; });
    // the buffer's memory: 10 x 540 fresh frames of this match, measured on the heap after garbage collection, per 540
    const cdp = await c2.newCDPSession(q), heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage'); return (await cdp.send('Runtime.getHeapUsage')).usedSize; };
    const h0 = await heap(); await q.evaluate(() => { window.__X = []; for (let k = 0; k < 10; k++) { const a = []; for (let i = 0; i < 540; i++) a.push(Replay.frame()); window.__X.push(a); } }); const h1 = await heap();
    await q.evaluate(() => { window.__X = null; });
    r.memKB540 = Math.round((h1 - h0) / 10 / 1024);
    await c2.close(); errs.push(...e2);
        const ok = r.bufMax[0] === 600 && r.bufMax[1] === 600 && r.pause.at === 1 && /saved/i.test(r.pause.label || '')
      && r.keyPending && r.afterKeys === 2 && r.touch && r.touch.src === 'touch' && r.touch.label === 'THREE' && r.touch.idx === 1 && r.touch.n === 540 && r.pillAfter && !!r.pill
      && r.finalClips > 0 && r.finalBtn && r.final && r.final.n >= 40 && r.savedLabel === 'Saved'
      && r.codec.n === 540 && r.codec.storeErr <= 0.07 && r.codec.link2 + r.codec.meta <= 8192 && !errs.length;
    return { ok, detail: [JSON.stringify(r), 'stored: ' + JSON.stringify(all), ...errs] };
  };
  // step 2: My plays. 25 saves keep the newest 20 and every starred one; a watched play looks as it did live (the same
  // frame drawn from the live match and from the stored play, compared pixel by pixel; both written to tests/output);
  // a video kept in My clips before 9.33 is listed and plays; keyboard, pad and touch reach a play and leave
  T['plays-library'] = async ({ browser, base }) => {
    const errs = [], ctx = await newContext(browser, { seed: true }), p = await open(ctx, base + '/', errs, 'plays-lib');
    const r = {};
    // a video kept by an older version: the v1 database, before the game opens it
    r.legacyPut = await p.evaluate(async () => {
      const cv = document.createElement('canvas'); cv.width = 320; cv.height = 180; const g = cv.getContext('2d');
      const rec = new MediaRecorder(cv.captureStream(30), { mimeType: 'video/webm' }), parts = []; rec.ondataavailable = e => e.data.size && parts.push(e.data);
      rec.start(100); for (let i = 0; i < 30; i++) { g.fillStyle = `hsl(${i * 12},70%,50%)`; g.fillRect(0, 0, 320, 180); await new Promise(r => setTimeout(r, 33)); } rec.stop();
      await new Promise(r => { rec.onstop = r; }); const blob = new Blob(parts, { type: 'video/webm' });
      return new Promise((res, rej) => { const q = indexedDB.open('islamdunk-clips', 1); q.onupgradeneeded = () => q.result.createObjectStore('clips', { keyPath: 'id' });
        q.onsuccess = () => { const db = q.result, t = db.transaction('clips', 'readwrite'); t.objectStore('clips').put({ id: 'old1', at: 1000, name: 'islam-dunk-noor-dunk.webm', type: 'video/webm', blob, poster: '', label: 'Big dunk', teams: ['Masjid Al-Noor', 'Masjid At-Taqwa'], score: [12, 10] });
          t.oncomplete = () => { db.close(); res(blob.size); }; }; q.onerror = () => rej(q.error); }); });
    // 25 saves (the second to fourth starred): the newest 20 unstarred and the 3 starred are kept
    r.limit = await p.evaluate(async () => {
      newMatch(TEAMS[0], TEAMS[1], { humans: [], fmt: { format: 'quarters', len: 120 }, venue: makeVenue(VENUE_LIST[1], { host: 0, crowd: 20, level: 0.3 }) }); Game.screen = 'play';
      for (let n = 0; n < 600; n++) updateMatch(STEP);
      const fr = Replay.buf.slice(-540), ids = [];
      for (let k = 0; k < 25; k++) {
        const rec = await playWrite(fr, { src: 'test', label: 'PLAY ' + k, idx: 0, peak: 300, at: 1e12 + k, meta: playMeta(M) }); ids.push(rec.id);
        if (k === 4) { const all = await playsAll(); for (const i of [1, 2, 3]) { const x = all.find(q => q.id === ids[i]); x.star = true; await playTx('readwrite', st => st.put(x)); } }
      }
      const all = await playsAll(), kept = all.map(x => ids.indexOf(x.id));
      return { count: all.length, starred: all.filter(x => x.star).map(x => ids.indexOf(x.id)).sort((a, b) => a - b), gone: ids.map((_, i) => i).filter(i => !kept.includes(i)) };
    });
    // unstarring the oldest starred play makes it one of the recent ones: the oldest of 21, so it goes
    r.unstar = await p.evaluate(async () => { Game.screen = 'title'; openMyPlays(); await playsRefresh(); const x = PlayLib.list.find(q => q.label === 'PLAY 1'); await playStar(x); const all = await playsAll(); return { count: all.length, has1: all.some(q => q.label === 'PLAY 1') }; });
    // the same frame, live and watched
    r.same = await p.evaluate(async () => {
      newMatch(TEAMS[2], TEAMS[5], { humans: [], fmt: { format: 'quarters', len: 120 }, venue: makeVenue(VENUE_LIST[1], { host: 0, crowd: 20, level: 0.3 }) }); Game.screen = 'play';
      for (let n = 0; n < 600; n++) updateMatch(STEP);
      const fr = Replay.buf.slice(-540), si = 400, clip = { frames: fr, idx: 1, label: 'PLAY' };
      const live = { scene: Object.assign({}, M, PLAY_SCENE), venue: VL,   // (as a saved play is drawn: no hot spot, free throw or inbound state)
        court: courtCv, crowdCanvas: crowdCv, crowdMembers: crowd, shadow: SHADOW, teams: M.teamDefs, score: M.teams.map(t => t.score), time: 0, ballState: 'held' };
      const A = makeCanvas(960, 540); playDraw(A.getContext('2d'), clip, live, si, {}, 0, 960, 540, true);
      const rec = await playWrite(fr, { src: 'test', label: 'PLAY', idx: 1, peak: si, meta: playMeta(M) });
      Game.screen = 'title'; goTitle();                                          // (the demo match takes over M: the play is drawn from storage alone)
      const back = (await playsAll()).find(q => q.id === rec.id), fr2 = playUnpack(await playInflate(back.data, back.z)), meta = playScene(back);
      const B = makeCanvas(960, 540); playDraw(B.getContext('2d'), { frames: fr2, idx: 1, label: 'PLAY' }, meta, si, {}, 0, 960, 540, true);
      // (9.39.0: as plays-share since 9.37.0. A saved play keeps positions to a fraction of a unit, so edges move by under
      // a pixel, and which ones depends on the unseeded game: 0.3 to 1.3 % of pixels by a plain diff. A pixel now counts as
      // different only if nothing within 1 px of it in the other picture matches; and the check must still catch a wrong
      // frame: the same play 90 frames earlier has to differ by at least 3 times as much.)
      const px = C => C.getContext('2d').getImageData(0, 0, 960, 540).data, a = px(A), b = px(B);
      const W2 = makeCanvas(960, 540); playDraw(W2.getContext('2d'), { frames: fr2, idx: 1, label: 'PLAY' }, meta, si - 90, {}, 0, 960, 540, true); const w = px(W2);
      const apart = (P, Q) => { let raw = 0, n = 0; for (let i = 0; i < P.length; i += 4) { if (Math.abs(P[i] - Q[i]) + Math.abs(P[i + 1] - Q[i + 1]) + Math.abs(P[i + 2] - Q[i + 2]) <= 60) continue; raw++;
        const p = i / 4, x = p % 960, y = (p / 960) | 0; let ok = false;
        for (let dy = -1; dy <= 1 && !ok; dy++) for (let dx = -1; dx <= 1 && !ok; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= 960 || Y >= 540) continue; const j = (Y * 960 + X) * 4; ok = Math.abs(P[i] - Q[j]) + Math.abs(P[i + 1] - Q[j + 1]) + Math.abs(P[i + 2] - Q[j + 2]) <= 60; }
        if (!ok) n++; } return [Math.round(raw / (960 * 540) * 10000) / 100, Math.round(n / (960 * 540) * 10000) / 100]; };
      const [rawPct, pct] = apart(a, b), [, wrongPct] = apart(w, b);
      return { pct, rawPct, wrongPct, a: A.toDataURL('image/png'), b: B.toDataURL('image/png'), demo: M.attract };
    });
    try { const out = path.join(ROOT, 'tests/output'); fs.mkdirSync(out, { recursive: true });
      fs.writeFileSync(path.join(out, 'plays-live.png'), Buffer.from(r.same.a.split(',')[1], 'base64')); fs.writeFileSync(path.join(out, 'plays-watched.png'), Buffer.from(r.same.b.split(',')[1], 'base64')); } catch (e) {}
    delete r.same.a; delete r.same.b;
    // the old video is in the list and plays
    r.legacy = await p.evaluate(async () => { openMyPlays(); await playsRefresh(); const v = PlayLib.list.find(x => x.kind === 'video'); if (!v) return null;
      PlayLib.idx = PlayLib.list.indexOf(v); playWatch(v); await new Promise(r => setTimeout(r, 1200)); const el = document.querySelector('video');
      const out = { listed: true, overlay: !!MYC.overlay, t: el ? el.currentTime : -1 }; if (MYC.overlay) MYC.overlay.close(); return out; });
    // keyboard: → chooses the next play, Enter watches it, → moves to Delete, Esc back to the grid, Esc to the title
    await p.evaluate(() => { PlayLib.idx = 0; PlayLib.watch = null; Input.touchMode = false; });
    const kb = [];
    await p.keyboard.press('ArrowRight'); await sleep(120); kb.push(await p.evaluate(() => PlayLib.idx));
    await p.keyboard.press('Enter'); await sleep(300); kb.push(await p.evaluate(() => !!PlayLib.watch));
    await p.keyboard.press('ArrowRight'); await sleep(120); kb.push(await p.evaluate(() => PlayLib.watch && PlayLib.watch.focus));
    await sleep(500); await p.screenshot({ path: path.join(ROOT, 'tests/output/plays-watch.png') }).catch(() => {});
    await p.keyboard.press('Escape'); await sleep(200); kb.push(await p.evaluate(() => Game.screen + ':' + !!PlayLib.watch));
    await p.keyboard.press('Escape'); await sleep(200); kb.push(await p.evaluate(() => Game.screen));
    r.keyboard = kb;
    // from the main menu and the pause menu
    r.menus = await p.evaluate(() => { const m = TITLE_MENU(), labels = m.map(e => e.label), ex = JSON.stringify(m).includes('My clips');
      newMatch(TEAMS[0], TEAMS[1], { humans: [{ team: 0, slot: 0, pad: 0 }] }); Game.screen = 'play'; for (let n = 0; n < 700; n++) updateMatch(STEP); Game.paused = true;
      const it = pauseItems().map(x => x[0]), i = it.indexOf('My plays'); pauseItems()[i][1](); const opened = Game.screen; BACK.myplays();
      return { labels, myClipsGone: !ex, pause: it, opened, back: Game.screen + ':' + Game.paused }; });
    await ctx.close();
    // the pad: A watches, B back to the grid, B leaves
    const e3 = [], c3 = await newContext(browser, { pad: true }), q = await open(c3, base + '/?nowelcome=1', e3, 'plays-pad');
    await q.evaluate(() => window.__padPlug(0, true));
    await q.evaluate(async () => { newMatch(TEAMS[0], TEAMS[1], { humans: [], fmt: { format: 'quarters', len: 120 } }); for (let n = 0; n < 600; n++) updateMatch(STEP);
      await playWrite(Replay.buf.slice(-540), { src: 'test', label: 'DUNK', idx: 0, peak: 300, meta: playMeta(M) }); goTitle(); openMyPlays(); await playsRefresh(); });
    const press = async k => { await q.evaluate(k => window.__padSet(0, { [k]: true }), k); await sleep(120); await q.evaluate(() => window.__padSet(0, {})); await sleep(250); };
    const pad = [];
    await press('A'); pad.push(await q.evaluate(() => !!PlayLib.watch));
    await press('B'); pad.push(await q.evaluate(() => Game.screen + ':' + !!PlayLib.watch));
    await press('B'); pad.push(await q.evaluate(() => Game.screen));
    r.pad = pad; await c3.close(); errs.push(...e3);
    // touch: a phone; a tap on a play watches it, the Back pill goes to the grid, then to the title
    const e4 = [], c4 = await newContext(browser, { device: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true } }), t = await open(c4, base + '/?nowelcome=1', e4, 'plays-touch');
    await t.touchscreen.tap(5, 5);
    await t.evaluate(async () => { Input.touchMode = true; newMatch(TEAMS[0], TEAMS[1], { humans: [], fmt: { format: 'quarters', len: 120 } }); for (let n = 0; n < 600; n++) updateMatch(STEP);
      await playWrite(Replay.buf.slice(-540), { src: 'test', label: 'DUNK', idx: 0, peak: 300, meta: playMeta(M) }); goTitle(); openMyPlays(); await playsRefresh(); });
    await sleep(400);
    const at = (x, y) => t.evaluate(([x, y]) => { const b = canvas.getBoundingClientRect(); return [b.left + (x + (W - 960) / 2) / W * b.width, b.top + y / H * b.height]; }, [x, y]);
    const tap = async (x, y) => { const [cx, cy] = await at(x, y); await t.touchscreen.tap(cx, cy); await sleep(300); };
    const touch = [];
    await tap(PG_TEST.x, PG_TEST.y); touch.push(await t.evaluate(() => !!PlayLib.watch));
    await t.screenshot({ path: path.join(ROOT, 'tests/output/plays-watch-phone.png') }).catch(() => {});
    const pill = async () => { const [cx, cy] = await t.evaluate(() => { const b = canvas.getBoundingClientRect(); return [b.left + 40 / W * b.width, b.top + 24 / H * b.height]; }); await t.touchscreen.tap(cx, cy); await sleep(300); };
    await pill(); touch.push(await t.evaluate(() => Game.screen + ':' + !!PlayLib.watch));
    await pill(); touch.push(await t.evaluate(() => Game.screen));
    r.touch = touch; await c4.close(); errs.push(...e4);
    const ok = r.limit.count === 23 && r.limit.starred.join() === '1,2,3' && r.limit.gone.join() === '0,4' && r.unstar.count === 22 && !r.unstar.has1
      && r.same.pct <= 0.75 && r.same.wrongPct >= 3 * Math.max(r.same.pct, 0.5) && r.same.demo && r.legacy && r.legacy.overlay && r.legacy.t > 0.2
      && r.keyboard.join() === '1,true,1,myplays:false,title' && r.menus.labels.indexOf('My plays') >= 0 && r.menus.labels.indexOf('My plays') === r.menus.labels.indexOf('Settings') - 1 && r.menus.myClipsGone
      && r.menus.pause.indexOf('My plays') === r.menus.pause.indexOf('Save play (V)') + 1 && r.menus.opened === 'myplays' && r.menus.back === 'play:true'
      && r.pad.join() === 'true,myplays:false,title' && r.touch.join() === 'true,myplays:false,title' && !errs.length;
    return { ok, detail: [JSON.stringify(r), ...errs] };
  };
  T['plays-share'] = async ({ browser, base }) => {
    const errs = [], r = {};
    const PREP_PLAY = async () => { newMatch(TEAMS[1], TEAMS[4], { humans: [], fmt: { format: 'quarters', len: 120 }, venue: makeVenue(VENUE_LIST[1], { host: 0, crowd: 20, level: 0.3 }) }); Game.screen = 'play';
      for (let n = 0; n < 900; n++) updateMatch(STEP); const rec = await playWrite(Replay.buf.slice(-540), { src: 'test', label: 'BIG DUNK', idx: 0, peak: 420, meta: playMeta(M) });
      goTitle(); openMyPlays(); await playsRefresh(); return rec.id; };
    // where the Share / Copy link buttons are (the watch view's row)
    const btnAt = (p, label) => p.evaluate(label => { const rec = playWatchRec(), acts = playWatchActs(rec), i = acts.findIndex(a => a[0] === label), bw = acts.length > 3 ? 176 : 190;
      const x0 = 480 - (acts.length * bw + (acts.length - 1) * 12) / 2, x = x0 + i * (bw + 12) + bw / 2 + (W - 960) / 2, y = 494, b = canvas.getBoundingClientRect();
      return i < 0 ? null : [b.left + x / W * b.width, b.top + y / H * b.height]; }, label);
    // 1. a phone with Web Share: canShare, and one tap on Share opens the sheet with the video
    const b2 = await chromium.launch({ args: ['--enable-features=WebShare'] });
    try {
      const c1 = await newContext(b2, { device: devices['Pixel 7 landscape'] }), p = await open(c1, base + '/?nowelcome=1', errs, 'share-phone');
      await p.touchscreen.tap(5, 5);
      await p.evaluate(PREP_PLAY);
      await p.evaluate(() => { Input.touchMode = true; window.__shared = []; Object.defineProperty(navigator, 'share', { configurable: true, value: d => { const f = d.files && d.files[0];
        window.__shared.push({ files: (d.files || []).length, name: f && f.name, type: f && f.type, size: f && f.size, can: navigator.canShare(d), active: navigator.userActivation.isActive }); return Promise.resolve(); } }); });
      const [cx, cy] = await p.evaluate(() => { const b = canvas.getBoundingClientRect(); return [b.left + (24 + 111 + (W - 960) / 2) / W * b.width, b.top + 152 / H * b.height]; });
      await p.touchscreen.tap(cx, cy); await sleep(300);
      r.watching = await p.evaluate(() => !!PlayLib.watch);
      await p.waitForFunction(() => PlayShare.state === 'done', null, { timeout: 30000 }).catch(() => {});
      r.phone = await p.evaluate(() => ({ state: PlayShare.state, type: PlayShare.blob && PlayShare.blob.type, size: PlayShare.blob ? PlayShare.blob.size : 0, name: PlayShare.name,
        canShare: !!(PlayShare.blob && navigator.canShare && navigator.canShare({ files: [playFile()] })), label: playShareLabel(playWatchRec()) }));
      const sb = await btnAt(p, 'Share'); if (sb) { await p.touchscreen.tap(sb[0], sb[1]); await sleep(400); }
      r.sheet = await p.evaluate(() => window.__shared);
      await c1.close();
    } finally { await b2.close(); }
    // 2. a desktop without Web Share: Share downloads the video; Copy link
    const c2 = await newContext(browser, {}); await c2.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
    const d = await open(c2, base + '/?nowelcome=1', errs, 'share-desktop');
    const id = await d.evaluate(PREP_PLAY);
    await d.evaluate(id => { Input.touchMode = false; PlayLib.idx = PlayLib.list.findIndex(x => x.id === id); playWatch(PlayLib.list[PlayLib.idx]); }, id);
    await d.waitForFunction(() => PlayShare.link && PlayShare.link !== 'making', null, { timeout: 10000 }).catch(() => {});
    r.desktop = await d.evaluate(() => ({ share: typeof navigator.share, label: playShareLabel(playWatchRec()), acts: playWatchActs(playWatchRec()).map(a => a[0]), link: PlayShare.link && { bytes: PlayShare.link.bytes, step: PlayShare.link.step, len: PlayShare.link.url.length } }));
    const dl = d.waitForEvent('download', { timeout: 30000 }).catch(() => null);
    const sb = await btnAt(d, 'Share'); if (sb) await d.mouse.click(sb[0], sb[1]);
    const got = await dl;
    if (got) { const f = path.join(ROOT, 'tests/output/' + got.suggestedFilename()); await got.saveAs(f).catch(() => {}); r.download = { name: got.suggestedFilename(), size: fs.existsSync(f) ? fs.statSync(f).size : 0 }; }
    const lb = await btnAt(d, 'Copy link'); if (lb) await d.mouse.click(lb[0], lb[1]);
    await sleep(500);
    const url = await d.evaluate(() => navigator.clipboard.readText().catch(() => ''));
    r.copied = /#play=\d+\.\d+\.\d+\.[A-Za-z0-9_-]+$/.test(url) && url.includes('#play=' + (await d.evaluate(() => VERSION)) + '.');
    // the stored play's frames, to compare with what the link carries
    const si = 270;
    const orig = await d.evaluate(async ([id, si]) => { const rec = (await playsAll()).find(x => x.id === id), fr = playUnpack(await playInflate(rec.data, rec.z));
      return { n: fr.length, flat: playFlat(fr[si]), label: rec.label, teams: rec.meta.teams.map(t => t.name), score: rec.meta.score }; }, [id, si]);
    await c2.close();
    // 3. the link in a fresh page: straight into the same play
    const c3 = await newContext(browser, {}), q = await open(c3, url || base + '/', errs, 'link');
    await q.waitForFunction(() => Game.screen === 'myplays' && PlayLib.watch && playWatchRec() && playWatchRec().frames, null, { timeout: 15000 }).catch(() => {});
    await sleep(1500); await q.screenshot({ path: path.join(ROOT, 'tests/output/plays-link.png') }).catch(() => {});
    r.link = await q.evaluate(([o, si]) => { const rec = playWatchRec(); if (!rec || !rec.frames) return null;
      const a = playFlat(rec.frames[si]), K = playColKinds(rec.np); let ep = 0, ea = 0; a.forEach((v, c) => { const e = Math.abs(v - o.flat[c]); if (K[c] === 'p') ep = Math.max(ep, e); if (K[c] === 'a') ea = Math.max(ea, e); });
      const meta = playScene(rec), clip = f => ({ frames: [f], idx: rec.idx, label: rec.label }), draw = f => { const C = makeCanvas(960, 540); playDraw(C.getContext('2d'), clip(f), meta, 0, {}, 0, 960, 540, true); return C.getContext('2d').getImageData(0, 0, 960, 540).data; };
      const A = draw(rec.frames[si]), B = draw(playUnflat(o.flat, rec.np)); let diff = 0;
      // (a link rounds positions to whole units, so edges move by under a pixel: a pixel counts as different only if
      // nothing within 1 px of it in the other picture matches. A wrong play differs by whole bodies, far more.)
      let raw = 0; const near = (i, x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= 960 || Y >= 540) continue; const j = (Y * 960 + X) * 4; if (Math.abs(A[i] - B[j]) + Math.abs(A[i + 1] - B[j + 1]) + Math.abs(A[i + 2] - B[j + 2]) <= 60) return true; } return false; };
      for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 60) { raw++; const p = i / 4; if (!near(i, p % 960, (p / 960) | 0)) diff++; }
      let wrong = 0; const C2 = draw(rec.frames[si - 90]);   // (the check catches a wrong play: the same scene 1.5 s earlier)
      for (let i = 0; i < A.length; i += 4) { const p = i / 4, x = p % 960, y = (p / 960) | 0; let ok = false;
        for (let dy = -1; dy <= 1 && !ok; dy++) for (let dx = -1; dx <= 1 && !ok; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= 960 || Y >= 540) continue; const j = (Y * 960 + X) * 4; if (Math.abs(C2[i] - A[j]) + Math.abs(C2[i + 1] - A[j + 1]) + Math.abs(C2[i + 2] - A[j + 2]) <= 60) ok = true; }
        if (!ok) wrong++; }
      return { rawPct: Math.round(raw / (960 * 540) * 10000) / 100, wrongPct: Math.round(wrong / (960 * 540) * 10000) / 100, n: rec.frames.length, label: rec.label, teams: rec.meta.teams.map(t => t.name), score: rec.meta.score, posErr: Math.round(ep * 100) / 100, angErr: Math.round(ea * 1000) / 1000,
        pct: Math.round(diff / (960 * 540) * 10000) / 100, acts: playWatchActs(rec).map(a => a[0]), hash: location.hash }; }, [orig, si]);
    // keep it: stored as a saved play here
    await q.evaluate(() => { playKeep(playWatchRec()); });
    await q.waitForFunction(() => Plays.writes >= 1, null, { timeout: 8000 }).catch(() => {});
    r.kept = await q.evaluate(() => playsAll().then(a => a.length === 1 && a[0].src === 'link'));
    await c3.close();
    // 4. a link from another version
    const c4 = await newContext(browser, {}), o = await open(c4, (url || base + '/#play=9.32.4.x').replace(/#play=\d+\.\d+\.\d+\./, '#play=9.32.4.'), errs, 'old-link');
    await o.evaluate(() => { window.__said = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t) { window.__said.push(String(t)); return f.apply(this, arguments); }; });
    await o.waitForFunction(() => Game.screen === 'myplays' && PlayLib.watch, null, { timeout: 15000 }).catch(() => {});
    await sleep(400);
    r.old = await o.evaluate(() => ({ bad: (playWatchRec() || {}).bad, said: window.__said.join(' ').includes('made on Islam Dunk 9.32.4') }));
    await c4.close();
    const L = r.link || {};
    const ok = r.watching && r.phone.state === 'done' && /^video\//.test(r.phone.type || '') && r.phone.size > 10000 && r.phone.canShare && r.phone.label === 'Share'
      && r.sheet.length === 1 && r.sheet[0].files === 1 && r.sheet[0].can && r.sheet[0].active && /^video\//.test(r.sheet[0].type || '')
      && r.desktop.share === 'undefined' && r.desktop.label === 'Save video' && r.download && /\.(webm|mp4)$/.test(r.download.name) && r.download.size > 10000
      && r.desktop.link && r.desktop.link.bytes <= 8192 && r.desktop.acts.includes('Copy link') && r.copied
      && L.n === orig.n && L.label === orig.label && JSON.stringify(L.teams) === JSON.stringify(orig.teams) && JSON.stringify(L.score) === JSON.stringify(orig.score)
      && L.posErr <= 0.6 && L.angErr <= 0.011 && L.pct <= 0.75 && L.wrongPct >= 3 * Math.max(L.pct, 0.5) && L.hash === '' && L.acts[0] === 'Keep in My plays' && r.kept
      && r.old.bad === 'version' && r.old.said && !errs.length;
    return { ok, detail: [JSON.stringify(r), 'stored play: ' + JSON.stringify(Object.assign({}, orig, { flat: undefined })), ...errs] };
  };
  return T;
}
const PG_TEST = { x: 24 + 111, y: 92 + 60 };   // the first card of My plays (960-wide layout)
// the online test sits with the rollback tests (it needs their pair and button masher): see rb-plays in tests/rollback.mjs
