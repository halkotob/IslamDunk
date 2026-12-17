// node tools/steam-art-arcade.mjs [--out release/steam/art-arcade] [--seed 7] [--font path/to/lilita-one.woff2]
//
// Store art, round 2 (docs/plans/steam.md step 6; the pitch in docs/steam/pitch-arcade.md): three louder, more arcade
// looks than A and B (tools/steam-art.mjs), drawn from the same seeded CPU dunk with the game's own code, plus
// a contact sheet. Ours, not anyone else's: the comparisons in the pitch are about energy, never about copying a
// game's logo, characters or layout.
//   C "Slam Burst"   a sunburst and halftone behind the dunk in a tilted, thick-outlined panel; the ball on fire
//   D "Neon Night"   an arcade marquee at night: a dark court, neon edges, scanlines, the logo glowing
//   E "Face-Off"     a split between the two teams' colours, the dunk in the middle, a lightning seam
// Capsules carry only the logo (Valve's rule: no taglines, quotes or awards). --font serves Lilita One from a local
// file where Google Fonts can't be reached (the game loads it from there on the web).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(ROOT, arg('--out', 'release/steam/art-arcade')), SEED = +arg('--seed', 7), FONT_FILE = arg('--font', '');
const PAGE = path.join(ROOT, 'dist/web/index.html');
if (!fs.existsSync(PAGE)) { console.error('steam-art-arcade: build the web version first (npm run build:web)'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });

const srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; const f = u === '/' ? PAGE : path.join(ROOT, 'assets', u);
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); r.end(d); }); }).listen(0);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
if (FONT_FILE) {
  const font = fs.readFileSync(path.resolve(FONT_FILE));
  await ctx.route(/fonts\.googleapis\.com/, r => r.fulfill({ status: 200, contentType: 'text/css', headers: { 'access-control-allow-origin': '*' }, body: "@font-face { font-family: 'Lilita One'; src: url(https://fonts.gstatic.com/local/lilita-one.woff2) format('woff2'); }" }));
  await ctx.route(/fonts\.gstatic\.com/, r => r.fulfill({ status: 200, contentType: 'font/woff2', headers: { 'access-control-allow-origin': '*' }, body: font }));
}
await ctx.addInitScript(`(() => { let s = ${SEED}; Math.random = () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  try { localStorage.setItem('islamdunk.persistNote', '1'); localStorage.setItem('islamdunk.welcomed', '1'); } catch (e) {} })();`);
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto(`http://127.0.0.1:${srv.address().port}/?nowelcome=1`);
await p.waitForFunction(() => typeof Game !== 'undefined' && Game.screen !== undefined && typeof playDraw === 'function');
await p.evaluate(() => Promise.all([document.fonts.load('70px "Lilita One"'), new Promise(r => setTimeout(r, 1200))]));
const fontOk = await p.evaluate(() => document.fonts.check('70px "Lilita One"'));

const files = await p.evaluate(async () => {
  // the same dunk as tools/steam-art.mjs
  let clip = null;
  for (let k = 0; k < 12 && !clip; k++) {
    newMatch(TEAMS[k % 8], TEAMS[(k + 3) % 8], { humans: [], fmt: { format: 'quarters', len: 60 }, venue: makeVenue(VENUE_LIST[1], { host: 0, crowd: 26, level: 0.5 }) }); Game.screen = 'play';
    for (let n = 0; n < 60 * 60 * 5 && M.phase !== 'over'; n++) { updateMatch(STEP); if (Game.screen === 'halftime') Game.screen = 'play'; }
    clip = (M.highlights || []).find(c => /DUNK/i.test(c.label || '') && c.frames.length > 100) || null;
  }
  if (!clip) throw Error('no dunk highlight in 12 games');
  const meta = Object.assign({}, clip.share, { scene: Object.assign({}, clip.share.scene, PLAY_SCENE), shadow: SHADOW });
  for (const q of meta.scene.players) q.react = null;
  const T = meta.teams, pk = clamp(clip.peak | 0, 0, clip.frames.length - 1);
  const c0 = T[0].c1 || '#1e7a4c', c1 = T[1].c1 || '#8e2b3a';
  const BIG = (() => { const c = makeCanvas(3840, 2160), camS = {}; for (let i = Math.max(0, pk - 50); i < pk; i += 5) playDraw(c.getContext('2d'), clip, meta, i, camS, 0, 3840, 2160, false); playDraw(c.getContext('2d'), clip, meta, pk, camS, 0, 3840, 2160, false); return c; })();
  const DX = 0.55, DY = 0.4;                                            // where the replay camera puts the rim at the slam
  // the scene filling w x h with the rim at (ax, ay); returns where the rim landed
  const cover = (g, w, h, ax = 0.5, ay = 0.5, zoom = 1) => {
    const k = Math.max(w / BIG.width, h / BIG.height) * zoom, sw = w / k, sh = h / k;
    const sx = clamp(BIG.width * DX - sw * ax, 0, BIG.width - sw), sy = clamp(BIG.height * DY - sh * ay, 0, BIG.height - sh);
    g.drawImage(BIG, sx, sy, sw, sh, 0, 0, w, h);
    return [(BIG.width * DX - sx) * k, (BIG.height * DY - sy) * k];
  };
  const logo = (g, cx, top, s, tilt = 0, glow = null) => {
    g.save(); g.translate(cx, top); g.rotate(tilt); g.translate(-cx, -top);
    if (glow === 'ink') { g.shadowColor = 'rgba(60,14,0,0.85)'; g.shadowBlur = 6 * s; g.shadowOffsetX = 5 * s; g.shadowOffsetY = 8 * s; }
    else if (glow) { g.shadowColor = glow; g.shadowBlur = 40 * s; }
    drawLogoMark(g, cx, top, s, { tagline: false });
    g.restore();
  };
  // ---- shared pieces
  const sunburst = (g, cx, cy, R, n, a, b, spin = 0) => {
    g.save(); g.translate(cx, cy); g.rotate(spin);
    for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? a : b; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, (i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2); g.closePath(); g.fill(); }
    g.restore();
  };
  const halftone = (g, w, h, col, from, step) => {                     // dots that grow from one edge
    g.save(); g.fillStyle = col;
    for (let y = step / 2; y < h; y += step) for (let x = step / 2; x < w; x += step) {
      const t = from === 'left' ? 1 - x / w : from === 'right' ? x / w : from === 'bottom' ? y / h : 1 - y / h;
      const r = step * 0.48 * Math.max(0, t * 1.15 - 0.15); if (r > 0.4) { g.beginPath(); g.arc(x + ((y / step) % 2 ? step / 2 : 0), y, r, 0, Math.PI * 2); g.fill(); }
    }
    g.restore();
  };
  const speedLines = (g, cx, cy, R0, R1, n, col, wid) => {
    g.save(); g.strokeStyle = col; g.lineCap = 'round';
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + (i % 3) * 0.05, r0 = R0 * (0.85 + (i * 37 % 10) / 30); g.lineWidth = wid * (0.5 + (i * 13 % 7) / 7);
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * R1, cy + Math.sin(a) * R1); g.stroke(); }
    g.restore();
  };
  const fire = (g, x, y, s) => {                                       // the ball on fire: a glow and flame tongues trailing up-left
    g.save(); g.globalCompositeOperation = 'lighter';
    const gl = g.createRadialGradient(x, y, 0, x, y, 70 * s); gl.addColorStop(0, 'rgba(255,220,120,0.9)'); gl.addColorStop(0.4, 'rgba(255,140,30,0.55)'); gl.addColorStop(1, 'rgba(255,60,0,0)');
    g.fillStyle = gl; g.beginPath(); g.arc(x, y, 70 * s, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < 7; i++) { const a = -2.4 + i * 0.16, L = (90 + (i * 29 % 50)) * s, wd = (16 - Math.abs(i - 3) * 3) * s;
      const ex = x + Math.cos(a) * L, ey = y + Math.sin(a) * L, fg = g.createLinearGradient(x, y, ex, ey);
      fg.addColorStop(0, 'rgba(255,230,140,0.85)'); fg.addColorStop(0.5, 'rgba(255,120,20,0.6)'); fg.addColorStop(1, 'rgba(255,40,0,0)');
      g.fillStyle = fg; g.beginPath(); g.moveTo(x + Math.cos(a + 1.57) * wd, y + Math.sin(a + 1.57) * wd); g.quadraticCurveTo(ex + Math.cos(a + 1.57) * wd * 0.6, ey, ex, ey); g.quadraticCurveTo(ex - Math.cos(a + 1.57) * wd * 0.6, ey, x - Math.cos(a + 1.57) * wd, y - Math.sin(a + 1.57) * wd); g.fill(); }
    g.restore();
  };
  // a tilted panel with the dunk in it, a thick ink outline and a white inner line (a sticker); returns the rim point
  const panel = (g, x, y, w, h, tilt, ax, ay, zoom, ink = '#0b0f1a', line = '#ffffff') => {
    g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(tilt); g.translate(-w / 2, -h / 2);
    g.save(); g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = w / 18; g.shadowOffsetY = w / 60; g.fillStyle = ink; g.fillRect(-w * 0.03, -w * 0.03, w * 1.06, h + w * 0.06); g.restore();
    g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip(); const rim = cover(g, w, h, ax, ay, zoom); g.restore();
    g.strokeStyle = line; g.lineWidth = Math.max(3, w / 110); g.strokeRect(w * 0.012, w * 0.012, w - w * 0.024, h - w * 0.024);
    const m = g.getTransform(); g.restore();
    const pt = m.transformPoint(new DOMPoint(rim[0], rim[1])); return [pt.x, pt.y];
  };
  const out = {}, put = (name, w, h, fn) => { const c = makeCanvas(w, h), g = c.getContext('2d'); fn(g, w, h); out[name] = c.toDataURL('image/png'); };

  // ---- C: Slam Burst
  const burstBg = (g, w, h, cx, cy) => {
    g.fillStyle = '#f2a516'; g.fillRect(0, 0, w, h);
    sunburst(g, cx, cy, Math.hypot(w, h), 28, '#ffcf3a', '#f08a12', -0.04);
    halftone(g, w, h, 'rgba(200,40,20,0.35)', 'right', Math.max(10, w / 60));
    speedLines(g, cx, cy, Math.min(w, h) * 0.42, Math.hypot(w, h), 46, 'rgba(255,255,255,0.55)', Math.max(2, w / 260));
  };
  put('main_C_1232x706', 1232, 706, (g, w, h) => { burstBg(g, w, h, w * 0.66, h * 0.48); const r = panel(g, 560, 70, 600, 520, 0.055, 0.5, 0.44, 1.75); fire(g, r[0], r[1] + 10, 1.1); logo(g, 300, 120, 1.18, -0.07, 'ink'); });
  put('header_C_920x430', 920, 430, (g, w, h) => { burstBg(g, w, h, w * 0.7, h * 0.5); const r = panel(g, 470, 40, 400, 340, 0.05, 0.5, 0.44, 1.75); fire(g, r[0], r[1] + 8, 0.8); logo(g, 235, 85, 0.86, -0.07, 'ink'); });
  put('vertical_C_748x896', 748, 896, (g, w, h) => { burstBg(g, w, h, w * 0.5, h * 0.62); const r = panel(g, 84, 360, 580, 470, -0.045, 0.5, 0.44, 1.75); fire(g, r[0], r[1] + 10, 1.0); logo(g, w / 2, 60, 1.28, -0.05, 'ink'); });
  put('small_C_462x174', 462, 174, (g, w, h) => { burstBg(g, w, h, w * 0.5, h * 0.55); logo(g, w / 2, -2, 0.92, -0.04, 'ink'); });

  // ---- D: Neon Night
  const neonBg = (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#120a2e'); bg.addColorStop(0.6, '#1a0f3f'); bg.addColorStop(1, '#05030f'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.save(); g.strokeStyle = 'rgba(255,60,200,0.35)'; g.lineWidth = Math.max(1, w / 600);               // a perspective floor grid
    for (let i = -12; i <= 12; i++) { g.beginPath(); g.moveTo(w / 2 + i * w * 0.02, h * 0.62); g.lineTo(w / 2 + i * w * 0.16, h); g.stroke(); }
    for (let j = 0; j < 8; j++) { const y = h * 0.62 + (h * 0.38) * Math.pow(j / 8, 1.8); g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.restore();
    g.save(); for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(255,255,255,${0.2 + (i * 7 % 10) / 20})`; const x = (i * 97.3) % w, y = (i * 53.7) % (h * 0.55), r = 0.6 + (i % 3) * 0.6; g.fillRect(x, y, r * w / 900, r * w / 900); } g.restore();
  };
  const neonPanel = (g, x, y, w, h, ax, ay, zoom) => {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); const rim = cover(g, w, h, ax, ay, zoom); g.restore();
    g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = 'rgba(120,90,255,0.35)'; g.fillRect(x, y, w, h); g.restore();      // night tint
    g.save(); g.fillStyle = 'rgba(0,0,0,0.18)'; for (let yy = y; yy < y + h; yy += Math.max(3, h / 160)) g.fillRect(x, yy, w, Math.max(1, h / 480)); g.restore();   // scanlines
    for (const [col, lw, blur] of [['#ff3ec8', w / 70, w / 14], ['#3ef4ff', w / 160, w / 30]]) { g.save(); g.shadowColor = col; g.shadowBlur = blur; g.strokeStyle = col; g.lineWidth = lw; g.strokeRect(x, y, w, h); g.restore(); }
    return [x + rim[0], y + rim[1]];
  };
  put('main_D_1232x706', 1232, 706, (g, w, h) => { neonBg(g, w, h); const r = neonPanel(g, 610, 90, 560, 500, 0.5, 0.44, 1.75); fire(g, r[0], r[1] + 8, 1.0); logo(g, 310, 150, 1.15, 0, '#ff3ec8'); });
  put('header_D_920x430', 920, 430, (g, w, h) => { neonBg(g, w, h); const r = neonPanel(g, 490, 45, 380, 340, 0.5, 0.44, 1.75); fire(g, r[0], r[1] + 6, 0.75); logo(g, 240, 100, 0.85, 0, '#ff3ec8'); });
  put('vertical_D_748x896', 748, 896, (g, w, h) => { neonBg(g, w, h); const r = neonPanel(g, 74, 380, 600, 440, 0.5, 0.44, 1.75); fire(g, r[0], r[1] + 8, 1.0); logo(g, w / 2, 70, 1.28, 0, '#ff3ec8'); });
  put('small_D_462x174', 462, 174, (g, w, h) => { neonBg(g, w, h); logo(g, w / 2, -2, 0.92, 0, '#ff3ec8'); });

  // ---- E: Face-Off (the two teams' colours, split by a lightning seam)
  const faceBg = (g, w, h, sx) => {
    g.fillStyle = c0; g.fillRect(0, 0, w, h);
    g.fillStyle = c1; g.beginPath(); g.moveTo(sx + h * 0.18, 0); g.lineTo(w, 0); g.lineTo(w, h); g.lineTo(sx - h * 0.18, h); g.closePath(); g.fill();
    halftone(g, w, h, 'rgba(0,0,0,0.22)', 'left', Math.max(10, w / 55)); halftone(g, w, h, 'rgba(255,255,255,0.12)', 'right', Math.max(10, w / 55));
    g.save(); g.shadowColor = '#fff6c0'; g.shadowBlur = w / 40; g.strokeStyle = '#ffe36b'; g.lineWidth = Math.max(4, w / 120); g.lineJoin = 'miter';   // the lightning seam
    g.beginPath(); const pts = 7; for (let i = 0; i <= pts; i++) { const t = i / pts, x = sx + h * 0.18 - t * h * 0.36 + (i % 2 ? 1 : -1) * w * 0.018, y = t * h; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); g.restore();
  };
  put('main_E_1232x706', 1232, 706, (g, w, h) => { faceBg(g, w, h, w * 0.5); const r = panel(g, 336, 175, 560, 470, -0.03, 0.5, 0.44, 1.75, '#0b0f1a', '#ffe36b'); fire(g, r[0], r[1] + 8, 1.0); logo(g, w / 2, 12, 0.96, 0, 'rgba(0,0,0,0.6)'); });
  put('header_E_920x430', 920, 430, (g, w, h) => { faceBg(g, w, h, w * 0.5); const r = panel(g, 270, 128, 380, 285, -0.03, 0.5, 0.44, 1.75, '#0b0f1a', '#ffe36b'); fire(g, r[0], r[1] + 6, 0.7); logo(g, w / 2, 0, 0.72, 0, 'rgba(0,0,0,0.6)'); });
  put('vertical_E_748x896', 748, 896, (g, w, h) => { faceBg(g, w, h, w * 0.5); const r = panel(g, 84, 360, 580, 470, 0.035, 0.5, 0.44, 1.75, '#0b0f1a', '#ffe36b'); fire(g, r[0], r[1] + 10, 1.0); logo(g, w / 2, 60, 1.28, 0, 'rgba(0,0,0,0.6)'); });
  put('small_E_462x174', 462, 174, (g, w, h) => { faceBg(g, w, h, w * 0.5); logo(g, w / 2, -2, 0.92, 0, 'rgba(0,0,0,0.6)'); });

  // a contact sheet: one row per look (small, header, main, vertical)
  const looks = ['C', 'D', 'E'], kinds = [['small', 462, 174], ['header', 920, 430], ['main', 1232, 706], ['vertical', 748, 896]];
  const SH = 380, rowW = kinds.reduce((s, [, w, h]) => s + w * SH / h * (h > 600 ? 1 : 1), 0);
  const ims = {}; for (const n of Object.keys(out)) ims[n] = await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = out[n]; });
  const sheet = makeCanvas(Math.round(rowW + 40 * 5), looks.length * (SH + 70) + 30), sg = sheet.getContext('2d'); sg.fillStyle = '#1b222b'; sg.fillRect(0, 0, sheet.width, sheet.height);
  looks.forEach((L, r) => { let x = 40; const y = 60 + r * (SH + 70); sg.fillStyle = '#cfd8e3'; sg.font = '28px sans-serif'; sg.fillText({ C: 'C  Slam Burst', D: 'D  Neon Night', E: 'E  Face-Off' }[L], 40, y - 16);
    for (const [k, w, h] of kinds) { const n = `${k}_${L}_${w}x${h}`, dw = w * SH / h; sg.drawImage(ims[n], x, y, dw, SH); x += dw + 40; } });
  out['contact-sheet'] = sheet.toDataURL('image/png');
  out._info = { label: clip.label, teams: T.map(t => t.name) };
  return out;
});
const info = files._info; delete files._info;
for (const [n, d] of Object.entries(files)) fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(d.split(',')[1], 'base64'));
console.log(`steam-art-arcade: ${Object.keys(files).length} images in ${path.relative(ROOT, OUT)} (the play: ${info.label}, ${info.teams.join(' v ')}; Lilita One ${fontOk ? 'loaded' : 'NOT loaded: the fallback face'})`);
if (errs.length) { console.error(errs.join('\n')); process.exitCode = 1; }
await browser.close(); srv.close();
