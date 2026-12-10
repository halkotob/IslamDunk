// node tools/steam-art.mjs [--out release/steam/art] [--seed 7]      (after npm run build:web)
// (drafts go to release/steam/art, outside git; the approved kit is committed to docs/steam/store/)
// Steam store and library art drawn by the game's own code (docs/plans/steam.md, step 6): a real dunk from a seeded
// CPU game, framed by the replay camera (playDraw), with the game's logo (drawLogoMark). Valve's sizes (Steamworks
// "Store graphical assets" and "Library assets"):
//   header 920x430, small 462x174, main 1232x706, vertical 748x896, library capsule 600x900 (the library header
//   920x430 falls back to the store header when it isn't set),
//   library hero 3840x1240 (no text: Steam lays the logo over it), library logo 1280 wide or 720 tall (transparent)
// No text on any capsule but the game's logo (no tagline: Valve's asset rules). Two looks for the capsules: A "action" (the dunk, the logo over a dark edge) and B "brand" (the green tile, the
// emblem, two players). Also writes contact-sheet.png with everything side by side. Needs Google Fonts (Lilita One).
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(ROOT, arg('--out', 'release/steam/art')), SEED = +arg('--seed', 7);
const PAGE = path.join(ROOT, 'dist/web/index.html');
if (!fs.existsSync(PAGE)) { console.error('steam-art: build the web version first (npm run build:web)'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });

const srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; const f = u === '/' ? PAGE : path.join(ROOT, 'assets', u);
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); r.end(d); }); }).listen(0);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(`(() => { let s = ${SEED}; Math.random = () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  try { localStorage.setItem('islamdunk.persistNote', '1'); localStorage.setItem('islamdunk.welcomed', '1'); } catch (e) {} })();`);
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto(`http://127.0.0.1:${srv.address().port}/?nowelcome=1`);
await p.waitForFunction(() => typeof Game !== 'undefined' && Game.screen !== undefined && typeof playDraw === 'function');
await p.evaluate(() => Promise.all([document.fonts.load('70px "Lilita One"'), new Promise(r => setTimeout(r, 400))]));

const files = await p.evaluate(async () => {
  // a dunk: CPU games on a gym court until one is a highlight; its frames and the moment of the slam
  let clip = null;
  for (let k = 0; k < 12 && !clip; k++) {
    newMatch(TEAMS[k % 8], TEAMS[(k + 3) % 8], { humans: [], fmt: { format: 'quarters', len: 60 }, venue: makeVenue(VENUE_LIST[1], { host: 0, crowd: 26, level: 0.5 }) }); Game.screen = 'play';
    for (let n = 0; n < 60 * 60 * 5 && M.phase !== 'over'; n++) { updateMatch(STEP); if (Game.screen === 'halftime') Game.screen = 'play'; }
    clip = (M.highlights || []).find(c => /DUNK/i.test(c.label || '') && c.frames.length > 100) || null;
  }
  if (!clip) throw Error('no dunk highlight in 12 games');
  const meta = Object.assign({}, clip.share, { scene: Object.assign({}, clip.share.scene, PLAY_SCENE), shadow: SHADOW });
  for (const q of meta.scene.players) q.react = null;                  // (a nod left over from the game would draw "YES, YES")
  const T = meta.teams, pk = clamp(clip.peak | 0, 0, clip.frames.length - 1);
  // the scene at 16:9, eased to the slam
  const scene = (w, h) => { const c = makeCanvas(w, h), camS = {}; for (let i = Math.max(0, pk - 50); i < pk; i += 5) playDraw(c.getContext('2d'), clip, meta, i, camS, 0, w, h, false); playDraw(c.getContext('2d'), clip, meta, pk, camS, 0, w, h, false); return c; };
  const BIG = scene(3840, 2160);
  // the scene filling w x h, the dunk (DX, DY of the render: where the replay camera puts the rim) placed at (ax, ay) of the box
  const DX = 0.55, DY = 0.4;
  const cover = (g, w, h, ax = 0.5, ay = 0.5, zoom = 1) => {
    const k = Math.max(w / BIG.width, h / BIG.height) * zoom, sw = w / k, sh = h / k;
    const sx = clamp(BIG.width * DX - sw * ax, 0, BIG.width - sw), sy = clamp(BIG.height * DY - sh * ay, 0, BIG.height - sh);
    g.drawImage(BIG, sx, sy, sw, sh, 0, 0, w, h);
  };
  const framed = (g, x, y, w, h, zoom) => {                              // the dunk in a gold frame (the B look)
    g.save(); g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = w / 25; g.fillStyle = '#000'; g.fillRect(x, y, w, h); g.restore();
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); cover(g, w, h, 0.5, 0.45, zoom); g.restore();
    g.strokeStyle = '#f2cf6b'; g.lineWidth = Math.max(2, w / 160); g.strokeRect(x, y, w, h);
  };
  const shade = (g, w, h, side) => {                                     // a dark edge for the logo to sit on
    const gr = side === 'left' ? g.createLinearGradient(0, 0, w * 0.62, 0) : side === 'bottom' ? g.createLinearGradient(0, h, 0, h * 0.35) : g.createLinearGradient(0, 0, 0, h * 0.6);
    gr.addColorStop(0, 'rgba(4,10,16,0.92)'); gr.addColorStop(0.55, 'rgba(4,10,16,0.55)'); gr.addColorStop(1, 'rgba(4,10,16,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  };
  const logo = (g, cx, top, s, tag) => drawLogoMark(g, cx, top, s, { tagline: !!tag });   // ~430s wide, ~180s tall (210s with the tagline)
  const brandBg = (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#1e7a5e'); bg.addColorStop(1, '#06241c'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.save(); g.globalAlpha = 0.09; g.strokeStyle = '#f2cf6b'; g.lineWidth = Math.max(1, w / 400);                  // an arch pattern, as the masjid courts
    const a = Math.max(60, w / 8); for (let x = -a; x < w + a; x += a) { g.beginPath(); g.moveTo(x, h); g.lineTo(x, h * 0.35); g.quadraticCurveTo(x + a / 2, h * 0.08, x + a, h * 0.35); g.lineTo(x + a, h); g.stroke(); }
    g.restore();
  };
  const out = {}, put = (name, w, h, fn) => { const c = makeCanvas(w, h), g = c.getContext('2d'); fn(g, w, h); out[name] = c.toDataURL('image/png'); };
  // A: the action
  put('header_A_920x430', 920, 430, (g, w, h) => { cover(g, w, h, 0.68, 0.45, 1.35); shade(g, w, h, 'left'); logo(g, 235, 70, 0.95); });
  put('main_A_1232x706', 1232, 706, (g, w, h) => { cover(g, w, h, 0.7, 0.45, 1.35); shade(g, w, h, 'left'); logo(g, 320, 120, 1.3); });
  put('small_A_462x174', 462, 174, (g, w, h) => { cover(g, w, h, 0.5, 0.4, 1.3); g.fillStyle = 'rgba(4,10,16,0.55)'; g.fillRect(0, 0, w, h); logo(g, w / 2, -4, 0.98); });
  put('vertical_A_748x896', 748, 896, (g, w, h) => { cover(g, w, h, 0.5, 0.33, 1.5); shade(g, w, h, 'bottom'); logo(g, w / 2, h - 300, 1.4); });
  put('library_capsule_A_600x900', 600, 900, (g, w, h) => { cover(g, w, h, 0.5, 0.33, 1.6); shade(g, w, h, 'bottom'); logo(g, w / 2, h - 270, 1.2); });
  // B: the brand
  put('header_B_920x430', 920, 430, (g, w, h) => { brandBg(g, w, h); framed(g, 500, 60, 380, 310, 2.2); logo(g, 250, 70, 0.9); });
  put('main_B_1232x706', 1232, 706, (g, w, h) => { brandBg(g, w, h); framed(g, 660, 110, 520, 486, 2.0); logo(g, 330, 140, 1.25); });
  put('small_B_462x174', 462, 174, (g, w, h) => { brandBg(g, w, h); logo(g, w / 2, -4, 0.98); });
  put('vertical_B_748x896', 748, 896, (g, w, h) => { brandBg(g, w, h); logo(g, w / 2, 50, 1.4); framed(g, 74, 410, 600, 420, 2.0); });
  // the library: the hero has no text (Steam lays the logo over it); the logo alone on transparency
  put('library_hero_3840x1240', 3840, 1240, (g, w, h) => cover(g, w, h, 0.62, 0.45, 1.15));
  put('library_logo_1280x720', 1280, 720, (g, w, h) => logo(g, w / 2, 120, 2.4, false));
  // a contact sheet to review them together
  const order = Object.keys(out), ims = await Promise.all(order.map(n => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = out[n]; })));
  const SHOW = { small: 462, header: 920, main: 1232, vertical: 374, library_capsule: 300, library_hero: 1600, library_logo: 640 }, slots = {};
  let x = 40, y = 60, rowH = 0; const SW = 2600;
  order.forEach((n, i) => { const w = SHOW[Object.keys(SHOW).find(k => n.startsWith(k + '_'))] || 400, h = w * ims[i].height / ims[i].width;
    if (x + w > SW - 40) { x = 40; y += rowH + 60; rowH = 0; } slots[n] = [x, y, w, h]; x += w + 40; rowH = Math.max(rowH, h); });
  const sheet = makeCanvas(SW, y + rowH + 40), sg = sheet.getContext('2d'); sg.fillStyle = '#1b222b'; sg.fillRect(0, 0, sheet.width, sheet.height);
  sg.font = '22px sans-serif';
  order.forEach((n, i) => { const [x, y, w, h] = slots[n];
    if (n.startsWith('library_logo')) { sg.fillStyle = '#3a4552'; sg.fillRect(x, y, w, h); }
    sg.drawImage(ims[i], x, y, w, h); sg.fillStyle = '#cfd8e3'; sg.fillText(n.replace(/_/g, ' '), x, y - 12); });
  out['contact-sheet'] = sheet.toDataURL('image/png');
  out._info = { label: clip.label, teams: T.map(t => t.name), score: meta.score };
  return out;
});
const info = files._info; delete files._info;
for (const [n, d] of Object.entries(files)) fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(d.split(',')[1], 'base64'));
console.log(`steam-art: ${Object.keys(files).length} images in ${path.relative(ROOT, OUT)} (the play: ${info.label}, ${info.teams.join(' v ')})`);
if (errs.length) { console.error(errs.join('\n')); process.exitCode = 1; }
await browser.close(); srv.close();
