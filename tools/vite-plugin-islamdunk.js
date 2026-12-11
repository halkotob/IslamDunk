// Vite plugin: assembles the game from src/ fragments.
//
// The game script is split into files under src/ along its original section markers, but it still
// runs as ONE classic script with one shared scope (the code relies on whole-script function hoisting
// and on later layers reassigning earlier functions: `const _x = fn; fn = function () { ... }`).
// So instead of ES-module imports, the build concatenates the files in the order listed in
// src/manifest.json and inlines the result into web/index.html at %%GAME_SCRIPT%%, exactly as the
// single-file game always shipped.
//
//   build (web):       dist/web/index.html, one file, script inlined, plus assets/ (icons, manifest)
//   build (electron):  same page + the Electron save bridge inlined before the game script
//   build (ios):       same page + the iOS save bridge before and the iOS layer after the game script, the font and
//                      Firebase SDK from mobile/web/ (v9.37.0, see iosPage)
//   serve (dev):       the page loads /@islamdunk/game.js, the same concatenation with a source map
//                      back to each src/ file; any change under src/ or web/ reloads the page.
import fs from 'node:fs';
import path from 'node:path';
import MagicString, { Bundle } from 'magic-string';

const PLACEHOLDER = '%%GAME_SCRIPT%%';
const DEV_URL = '/@islamdunk/game.js';
const EMPTY_ENTRY = '\0islamdunk-empty-entry';

export function readManifest(root) {
  const m = JSON.parse(fs.readFileSync(path.join(root, 'src/manifest.json'), 'utf8'));
  return m.files;
}

// The exact game script: fragments joined in manifest order (each fragment ends with '\n').
export function gameScript(root) {
  return readManifest(root).map(f => fs.readFileSync(path.join(root, 'src', f), 'utf8')).join('');
}

export function pageHtml(root, { electron = false, ios = false } = {}) {
  const shell = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8');
  if (!shell.includes(PLACEHOLDER)) throw new Error('web/index.html is missing ' + PLACEHOLDER);
  let html = shell.replace(PLACEHOLDER, () => ios ? iosGameScript(root) : gameScript(root));
  if (electron) {
    const bridge = fs.readFileSync(path.join(root, 'electron/renderer-bridge.js'), 'utf8');
    html = html.replace('<script>\n', () => '<script>\n' + bridge + '</script>\n<script>\n');   // bridge runs first
  }
  if (ios) html = iosPage(root, html);
  return html;
}

// ---- v9.37.0 the iPhone app (Capacitor; docs/mobile/ios.md). The web and Electron pages don't change:
// everything for the app is added here, at build time, in `vite build --mode ios` only.
//   * the save bridge (mobile/ios-bridge.js) runs before the game: it mirrors the save keys to a file on the phone and
//     restores them if web storage comes back empty
//   * the iOS layer (mobile/ios-layer.js) runs after it: lifecycle, keep-awake, haptics, share sheet, the Settings rows
//   * nothing is fetched to start or play: the display font and the Firebase SDK come from the app (mobile/web/), so the
//     two addresses in the game script are pointed there (the same files, the same version)
export const IOS_SWAPS = [
  ["const FIREBASE_SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';", "const FIREBASE_SDK = './vendor/firebasejs/10.12.2/';"],
  ["const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Lilita+One&display=swap';", "const FONT_CSS = './fonts/none.css';   // (the app: the face is loaded by mobile/ios-layer.js)"],
];
export function iosGameScript(root) {
  let js = gameScript(root);
  for (const [a, b] of IOS_SWAPS) {
    if (!js.includes(a)) throw new Error('ios build: the game script no longer has ' + a.slice(0, 60) + '... (update IOS_SWAPS)');
    js = js.replace(a, () => b);
  }
  return js;
}
function iosPage(root, html) {
  const read = f => fs.readFileSync(path.join(root, 'mobile', f), 'utf8');
  const capRuntime = fs.readFileSync(path.join(root, 'node_modules/@capacitor/core/dist/capacitor.js'), 'utf8');   // Capacitor's runtime (window.Capacitor)
  html = html.replace('<script>\n', () => '<script>\n' + capRuntime + '\n</script>\n<script>\n' + read('ios-bridge.js') + '</script>\n<script>\n');   // then the save bridge
  const end = html.lastIndexOf('</script>');
  html = html.slice(0, end + 9) + '\n<script>\n' + read('ios-layer.js') + '</script>' + html.slice(end + 9);
  // no web fonts or install prompts in the app (the preconnects are only for Google Fonts)
  html = html.replace(/<link rel="preconnect" href="https:\/\/fonts\.(googleapis|gstatic)\.com"[^>]*>\n/g, '').replace('<link rel="manifest" href="manifest.webmanifest">\n', '');
  return html.replace('<html', '<html class="ios-app"');
}

function listFiles(dir, pre = '') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = pre + e.name; if (e.isDirectory()) out.push(...listFiles(path.join(dir, e.name), f + '/')); else if (!/\.md$/.test(e.name)) out.push(f); }
  return out;
}
function devScript(root) {
  const bundle = new Bundle();
  for (const f of readManifest(root)) {
    const file = path.join(root, 'src', f);
    bundle.addSource({ filename: '/src/' + f, content: new MagicString(fs.readFileSync(file, 'utf8')) });
  }
  const map = bundle.generateMap({ hires: true, includeContent: true, file: 'game.js' });
  return bundle.toString() + '\n//# sourceMappingURL=' + map.toUrl() + '\n';
}

export default function islamDunk({ target = 'web' } = {}) {
  let root = process.cwd();
  return {
    name: 'islamdunk',
    configResolved(cfg) { root = cfg.root; },
    // build: an empty JS entry keeps Rollup happy; the real output is the page emitted below
    resolveId(id) { return id === EMPTY_ENTRY ? id : null; },
    load(id) { return id === EMPTY_ENTRY ? 'export {};' : null; },
    generateBundle(_, bundle) {
      for (const k of Object.keys(bundle)) if (bundle[k].type === 'chunk') delete bundle[k];
      this.emitFile({ type: 'asset', fileName: 'index.html', source: pageHtml(root, { electron: target === 'electron', ios: target === 'ios' }) });
      if (target === 'ios') for (const f of listFiles(path.join(root, 'mobile/web'))) this.emitFile({ type: 'asset', fileName: f, source: fs.readFileSync(path.join(root, 'mobile/web', f)) });
    },
    configureServer(server) {
      const watchDirs = [path.join(root, 'src'), path.join(root, 'web'), path.join(root, 'electron/renderer-bridge.js')];
      server.watcher.add(watchDirs);
      server.watcher.on('change', file => { if (watchDirs.some(d => file.startsWith(d))) server.ws.send({ type: 'full-reload' }); });
      server.middlewares.use(async (req, res, next) => {
        const url = (req.url || '').split('?')[0];
        try {
          if (url === DEV_URL) {
            res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); res.setHeader('Cache-Control', 'no-store');
            res.end(devScript(root)); return;
          }
          if (url === '/' || url === '/index.html') {
            const shell = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8');
            let html = shell.replace('<script>\n' + PLACEHOLDER + '</script>', `<script src="${DEV_URL}"></script>`);
            if (target === 'electron') html = html.replace(`<script src="${DEV_URL}">`, `<script src="/electron/renderer-bridge.js"></script>\n<script src="${DEV_URL}">`);
            html = await server.transformIndexHtml(req.url, html);   // adds Vite's client (live reload)
            res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(html); return;
          }
        } catch (e) { next(e); return; }
        next();
      });
    },
  };
}

export { EMPTY_ENTRY };
