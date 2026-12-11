// Renders the app icons from the game's own logo code (src/render/logo.js) into assets/icons, and (v9.37.0) the
// iPhone app's 1024 px icon into ios/App/App/Assets.xcassets/AppIcon.appiconset (no transparency).
//   npm run build:web && node scripts/make-icons.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const html = fs.readFileSync(path.join(ROOT, 'dist/web/index.html'), 'utf8');
const b = await chromium.launch(); const p = await b.newPage();
await p.route('**/*', r => r.request().url().startsWith('http://icons.local/') ? r.fulfill({ status: 200, contentType: 'text/html', body: html }) : r.abort());
await p.goto('http://icons.local/'); await p.waitForFunction(() => typeof drawLogoIcon === 'function' && DUNKER_IMG && DUNKER_IMG.complete && DUNKER_IMG.naturalWidth > 0);
const icons = await p.evaluate(() => {
  const mk = (size, fn) => { const c = document.createElement('canvas'); c.width = c.height = size; fn(c.getContext('2d'), size); return c.toDataURL('image/png'); };
  return {
    'icon-512.png': mk(512, (g, s) => drawLogoIcon(g, s / 2, s / 2, s)),
    'icon-192.png': mk(192, (g, s) => drawLogoIcon(g, s / 2, s / 2, s)),
    'apple-touch-icon.png': mk(180, (g, s) => drawLogoIconFull(g, s)),
    'icon-maskable-512.png': mk(512, (g, s) => drawLogoIconFull(g, s, 0.8)),      // inside the 80% safe zone
    'ios-1024.png': mk(1024, (g, s) => { g.fillStyle = '#060c14'; g.fillRect(0, 0, s, s); drawLogoIconFull(g, s, 0.8); })   // v9.37.0 the iPhone app (iOS rounds the corners)
  };
});
for (const [name, url] of Object.entries(icons)) {
  const png = Buffer.from(url.split(',')[1], 'base64');
  if (name === 'ios-1024.png') {
    // the App Store icon: 1024 px, no transparency (Apple refuses an alpha channel): the PNG is re-encoded as RGB
    const out = path.join(ROOT, 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png');
    if (fs.existsSync(path.dirname(out))) { fs.writeFileSync(out, await rgbPng(png)); console.log('wrote ' + path.relative(ROOT, out)); }
    continue;
  }
  fs.writeFileSync(path.join(ROOT, 'assets/icons', name), png); console.log('wrote assets/icons/' + name);
}
await b.close();
// RGBA PNG -> RGB PNG (the browser can't write a PNG without alpha); uses the PNG decoder in node's zlib
async function rgbPng(buf) {
  const zlib = await import('node:zlib');
  let o = 8, w = 0, h = 0, idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o), type = buf.toString('ascii', o + 4, o + 8), d = buf.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); if (d[8] !== 8 || d[9] !== 6) throw new Error('expected 8-bit RGBA'); }
    if (type === 'IDAT') idat.push(d);
    o += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * 4, out = Buffer.alloc(h * (w * 3 + 1)), prev = Buffer.alloc(stride), cur = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {          // undo the PNG row filters, then drop alpha
    const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? cur[i - 4] : 0, b = prev[i], c = i >= 4 ? prev[i - 4] : 0, x = row[i];
      const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
      cur[i] = (x + (f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : (pa <= pb && pa <= pc ? a : pb <= pc ? b : c))) & 255;
    }
    out[y * (w * 3 + 1)] = 0;
    for (let i = 0, j = y * (w * 3 + 1) + 1; i < stride; i += 4) { out[j++] = cur[i]; out[j++] = cur[i + 1]; out[j++] = cur[i + 2]; }
    cur.copy(prev);
  }
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, 'ascii'), d]); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([buf.subarray(0, 8), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(out)), chunk('IEND', Buffer.alloc(0))]);
}
