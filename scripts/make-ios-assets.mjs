// The iPhone app's icon and launch screen, drawn by the game's own logo code (src/render/logo.js), as
// scripts/make-icons.mjs does for the web icons. Writes into the Xcode project (docs/plans/app-store.md, step 2):
//   ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png   1024 x 1024, no transparency (Apple refuses it)
//   ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732*.png    the logo on the game's background colour
//   npm run build:web && node scripts/make-ios-assets.mjs      (CHROMIUM_PATH: another Chromium, if Playwright's isn't installed)
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const html = fs.readFileSync(path.join(ROOT, 'dist/web/index.html'), 'utf8');
const BG = '#060c14';                                       // the page's background (assets/manifest.webmanifest)
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const p = await b.newPage();
await p.route('**/*', r => r.request().url().startsWith('http://icons.local/') ? r.fulfill({ status: 200, contentType: 'text/html', body: html }) : r.abort());
await p.goto('http://icons.local/'); await p.waitForFunction(() => typeof drawLogoIcon === 'function' && DUNKER_IMG && DUNKER_IMG.complete && DUNKER_IMG.naturalWidth > 0);
const out = await p.evaluate(BG => {
  const mk = (size, fn) => { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); g.fillStyle = BG; g.fillRect(0, 0, size, size); fn(g, size); return c.toDataURL('image/png'); };
  return {
    icon: mk(1024, (g, s) => drawLogoIconFull(g, s)),
    // the launch screen fills the screen (aspect fill), so the logo sits well inside the middle of the square
    splash: mk(2732, (g, s) => drawLogoIcon(g, s / 2, s / 2, 560)),
  };
}, BG);
await b.close();
const A = path.join(ROOT, 'ios/App/App/Assets.xcassets');
const write = (file, url) => {
  fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
  // no alpha channel: App Store Connect rejects an app icon with one (the canvas always writes RGBA)
  execFileSync('python3', ['-I', '-c', 'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGB").save(sys.argv[1], optimize=True)', file]);
  console.log('wrote ' + path.relative(ROOT, file));
};
write(path.join(A, 'AppIcon.appiconset/AppIcon-512@2x.png'), out.icon);
for (const n of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) write(path.join(A, 'Splash.imageset', n), out.splash);
