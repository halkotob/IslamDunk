// node tools/steam-trailer.mjs [--out release/steam/trailer] [--seed 7] [--fps 30]   (after npm run build:web; npm run steam:trailer)
//
// A store trailer for Steam (docs/plans/steam.md, step 6), made from the game itself: 1920x1080 H.264 MP4, no sound
// (Steam plays store trailers muted until the viewer turns sound on; a soundtrack is a later cut). Frame by frame, so
// it's smooth whatever the machine:
//   * the logo splash, as the game opens
//   * highlight plays (dunks, blocks, alley-oops) from seeded CPU games in different venues, drawn by the replay system
//     (playDraw) at full 1080p with its broadcast camera, with a short slow motion at the slam
//   * live moments: a Hikmah challenge in a game, the story's musalla
//   * short title cards in the game's own fonts and colors, and an end card with the logo
// Writes release/steam/trailer/islam-dunk-trailer.mp4 (outside git until approved) and a poster frame. Needs ffmpeg.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { SCREENS } from '../tests/phone-audit.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(ROOT, arg('--out', 'release/steam/trailer')), SEED = +arg('--seed', 7), FPS = +arg('--fps', 30);
const PAGE = path.join(ROOT, 'dist/web/index.html');
if (!fs.existsSync(PAGE)) { console.error('steam-trailer: build the web version first (npm run build:web)'); process.exit(2); }
try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch (e) { console.error('steam-trailer: needs ffmpeg on the PATH'); process.exit(2); }
const FR = path.join(OUT, 'frames');
fs.rmSync(FR, { recursive: true, force: true }); fs.mkdirSync(FR, { recursive: true });

// the cut: [kind, ...] in order; seconds at FPS
const CUT = [
  ['splash', 1.9],
  ['card', 'Two on two. Big dunks.', 'Arcade basketball in the masjid league', 2.2],
  ['clip', 0], ['clip', 1],
  ['card', 'Win power-ups with what you know', 'Hikmah challenges in every game', 2.0],
  ['live', 'match: hikmah challenge', 2.6], ['live', 'match: hikmah correct', 1.6],
  ['clip', 2],
  ['card', 'Your story at Masjid Al-Amanah', 'From the masjid league to the Ummah Cup', 2.2],
  ['live', 'story: musalla', 2.4], ['live', 'masjid', 1.8],
  ['clip', 3],
  ['card', 'Play a friend', 'On the couch or online', 1.8],
  ['clip', 4],
  ['end', 3.2],
];

const srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; const f = u === '/' ? PAGE : path.join(ROOT, 'assets', u);
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); r.end(d); }); }).listen(0);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });   // the game's canvas at 1920x1080
// --font: Lilita One from a local file where Google Fonts can't be reached (as tools/steam-art-arcade.mjs)
const FONT_FILE = arg('--font', '');
if (FONT_FILE) {
  const font = fs.readFileSync(path.resolve(FONT_FILE));
  await ctx.route(/fonts\.googleapis\.com/, r => r.fulfill({ status: 200, contentType: 'text/css', headers: { 'access-control-allow-origin': '*' }, body: "@font-face { font-family: 'Lilita One'; src: url(https://fonts.gstatic.com/local/lilita-one.woff2) format('woff2'); }" }));
  await ctx.route(/fonts\.gstatic\.com/, r => r.fulfill({ status: 200, contentType: 'font/woff2', headers: { 'access-control-allow-origin': '*' }, body: font }));
}
// seeded randomness; the game's frames run when this script says (one per video frame), not on the display's clock
await ctx.addInitScript(`(() => { let s = ${SEED}; Math.random = () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  try { localStorage.setItem('islamdunk.persistNote', '1'); localStorage.setItem('islamdunk.welcomed', '1'); } catch (e) {}
  window.__raf = []; window.__t = 1000; window.requestAnimationFrame = f => { window.__raf.push(f); return window.__raf.length; };
  window.__step = dt => { window.__t += dt; const q = window.__raf; window.__raf = []; for (const f of q) { try { f(window.__t); } catch (e) { console.error(e); } } };
})();`);
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto(`http://127.0.0.1:${srv.address().port}/?nowelcome=1`);
await p.waitForFunction(() => typeof Game !== 'undefined' && Game.screen !== undefined && typeof playDraw === 'function');
await p.evaluate(() => Promise.all([document.fonts.load('70px "Lilita One"'), new Promise(r => setTimeout(r, 1200))]).catch(() => {}));

let n = 0;
const save = async dataUrl => { fs.writeFileSync(path.join(FR, String(n++).padStart(5, '0') + '.jpg'), Buffer.from(dataUrl.split(',')[1], 'base64')); };
const DT = 1000 / FPS;
const liveFrame = () => p.evaluate(dt => { window.__step(dt); if (typeof _achQ !== 'undefined') _achQ.length = 0; Game.toastT = 0; return document.getElementById('game').toDataURL('image/jpeg', 0.93); }, DT);

// ---- the highlights: CPU games in different venues until five good plays (dunks first, then blocks)
const clips = await p.evaluate(() => {
  // one play a game, a kind not shown yet where possible: the named dunks, alley-oops, blocks (each game keeps its
  // last five plays, 3 s each)
  const skip = /BUZZER|FADEAWAY|NET|GLASS|RIM|POSSESSION|FIRE|RELEASE/i, got = [], venues = [1, 4, 2, 7, 3, 9, 5, 11];
  for (let k = 0; k < 24 && got.length < 5; k++) {
    const v = VENUE_LIST[venues[k % venues.length] % VENUE_LIST.length];
    newMatch(TEAMS[k % 8], TEAMS[(k + 3) % 8], { humans: [], fmt: { format: 'quarters', len: 60 }, venue: makeVenue(v, { host: 0, crowd: 26, level: 0.6 }) }); Game.screen = 'play';
    for (let i = 0; i < 60 * 60 * 3 && M.phase !== 'over'; i++) { updateMatch(STEP); if (Game.screen === 'halftime') Game.screen = 'play'; }
    const ok = (M.highlights || []).filter(h => !skip.test(h.label || '') && h.frames.length >= 120);
    const c = ok.find(h => !got.some(g => g.label === h.label)) || (k >= 12 ? ok[0] : null);
    if (c) {
      const meta = Object.assign({}, c.share, { scene: Object.assign({}, c.share.scene, PLAY_SCENE), shadow: SHADOW });
      for (const q of meta.scene.players) q.react = null;
      got.push({ clip: c, meta, label: c.label });
    }
  }
  window.__clips = got; window.__cv = makeCanvas(1920, 1080);
  return got.map(g => ({ label: g.label, n: g.clip.frames.length, peak: g.clip.peak }));
});
if (clips.length < 5) { console.error('steam-trailer: only ' + clips.length + ' highlight plays in 24 games'); process.exit(1); }
await p.evaluate(() => goTitle());

// one frame of highlight c at replay frame si (fractional: between two recorded frames, the nearer one)
const clipFrame = (c, si, fade) => p.evaluate(([c, si, fade]) => {
  const H = window.__clips[c], g = window.__cv.getContext('2d'), cam = H.cam || (H.cam = {});
  const i = Math.max(0, Math.min(H.clip.frames.length - 1, Math.round(si)));
  g.setTransform(1, 0, 0, 1, 0, 0); playDraw(g, H.clip, H.meta, i, cam, 0, 1920, 1080, false);
  if (fade < 1) { g.fillStyle = `rgba(4,9,15,${1 - fade})`; g.fillRect(0, 0, 1920, 1080); }
  return window.__cv.toDataURL('image/jpeg', 0.93);
}, [c, si, fade]);

// a title card: dark, the game's gold and ivory, fading in and out
const cardFrame = (t, title, sub, k) => p.evaluate(([title, sub, k, t]) => {
  const g = window.__cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0);
  const bg = g.createRadialGradient(960, 540, 60, 960, 540, 1100); bg.addColorStop(0, '#10283a'); bg.addColorStop(1, '#03070c');
  g.fillStyle = bg; g.fillRect(0, 0, 1920, 1080);
  g.globalAlpha = k; g.textAlign = 'center';
  g.fillStyle = GOLD; g.font = `96px ${FONT}`; g.fillText(title, 960, 520 - (1 - k) * 18);
  g.fillStyle = IVORY; g.font = `40px ${BODY}`; g.fillText(sub, 960, 600);
  g.strokeStyle = '#1f8a6a'; g.lineWidth = 5; g.beginPath(); g.moveTo(960 - 260 * k, 640); g.lineTo(960 + 260 * k, 640); g.stroke();
  g.globalAlpha = 1;
  return window.__cv.toDataURL('image/jpeg', 0.93);
}, [title, sub, k, t]);

const endFrame = k => p.evaluate(k => {
  const g = window.__cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0);
  const bg = g.createRadialGradient(960, 500, 60, 960, 540, 1150); bg.addColorStop(0, '#123047'); bg.addColorStop(1, '#03070c');
  g.fillStyle = bg; g.fillRect(0, 0, 1920, 1080);
  g.globalAlpha = k; drawLogoMark(g, 960, 300, 2.4, {});
  g.textAlign = 'center'; g.fillStyle = IVORY; g.font = `44px ${BODY}`; g.fillText('Early Access on Steam', 960, 860);
  g.globalAlpha = 1;
  return window.__cv.toDataURL('image/jpeg', 0.93);
}, k);

const ease = x => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);
let ci = 0;
for (const part of CUT) {
  const kind = part[0];
  if (kind === 'splash') {
    await p.evaluate(() => { goTitle(); Game.screen = 'splash'; Game.splashT = 0; });
    for (let f = 0; f < part[1] * FPS; f++) await save(await liveFrame());
  } else if (kind === 'card') {
    const [, title, sub, secs] = part, N = Math.round(secs * FPS);
    for (let f = 0; f < N; f++) await save(await cardFrame(f / FPS, title, sub, ease(Math.min(f / 12, (N - f) / 10))));
  } else if (kind === 'clip') {
    // from 2 s before the peak to 0.8 s after (the play's 3 s); half speed for the half second around the slam
    const c = clips[part[1]], pk = Math.min(c.n - 1, c.peak | 0), from = Math.max(0, pk - 120), to = Math.min(c.n - 1, pk + 50);
    await p.evaluate(c => { window.__clips[c].cam = {}; }, part[1]);
    for (let i = Math.max(0, from - 40); i < from; i += 4) await clipFrame(part[1], i, 1);   // (the camera settles first)
    let si = from, f = 0; const step = 60 / FPS;
    while (si <= to) {
      await save(await clipFrame(part[1], si, ease(Math.min(f / 6, (to - si) / step / 6 + 0.2))));
      si += Math.abs(si - pk) < 18 ? step / 2 : step; f++;
    }
  } else if (kind === 'live') {
    const s = SCREENS.find(x => x[0] === part[1]);
    if (!s) { errs.push('no screen ' + part[1]); continue; }
    await p.evaluate(s[1]);
    await p.evaluate(() => { Input.touchMode = false; Input.lastDev = 'pad'; if (typeof _achQ !== 'undefined') _achQ.length = 0; FX && FX.pops && (FX.pops.length = 0); });
    for (let f = 0; f < 8; f++) await liveFrame();                                            // (past the screen's own fade-in)
    for (let f = 0; f < part[2] * FPS; f++) await save(await liveFrame());
  } else if (kind === 'end') {
    const N = Math.round(part[1] * FPS);
    for (let f = 0; f < N; f++) await save(await endFrame(ease(Math.min(f / 15, 1))));
  }
}
await browser.close(); srv.close();

const mp4 = path.join(OUT, 'islam-dunk-trailer.mp4');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(FR, '%05d.jpg'), '-c:v', 'libx264', '-preset', 'slow', '-crf', '16',
  '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart', mp4]);
// --music a.mp3[,b.mp3]: a soundtrack under it (tools/steam-music.mjs), the second track crossfading in after the
// first, faded out over the end card: written beside it as islam-dunk-trailer-music.mp4
const MUSIC = arg('--music', '');
if (MUSIC) {
  const tracks = MUSIC.split(',').map(f => path.resolve(ROOT, f)), secs = n / FPS, withMusic = path.join(OUT, 'islam-dunk-trailer-music.mp4');
  const ins = tracks.flatMap(f => ['-i', f]);
  const mix = tracks.length > 1 ? `[1:a][2:a]acrossfade=d=1.2:c1=tri:c2=tri[m];[m]` : '[1:a]';
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', mp4, ...ins, '-filter_complex', `${mix}atrim=0:${secs.toFixed(2)},afade=t=in:d=0.3,afade=t=out:st=${(secs - 2.5).toFixed(2)}:d=2.5[a]`,
    '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', withMusic]);
  console.log(`${path.relative(ROOT, withMusic)}: with ${tracks.map(t => path.basename(t)).join(' then ')}`);
}
fs.copyFileSync(path.join(FR, String(Math.round(n * 0.25)).padStart(5, '0') + '.jpg'), path.join(OUT, 'poster.jpg'));
if (!process.argv.includes('--keep-frames')) fs.rmSync(FR, { recursive: true, force: true });
console.log(`${path.relative(ROOT, mp4)}: ${n} frames, ${(n / FPS).toFixed(1)} s at ${FPS} fps, ${(fs.statSync(mp4).size / 1e6).toFixed(1)} MB; plays: ${clips.map(c => c.label).join(', ')}`);
if (errs.length) { console.error('steam-trailer: ' + [...new Set(errs)].join('\n')); process.exit(1); }
