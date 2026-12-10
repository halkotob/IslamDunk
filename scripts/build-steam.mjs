// npm run build:steam  (docs/plans/steam.md, step 1)
// The unpacked app folders Steam installs (Steam takes files from depots, not installers), for Windows and Linux, for
// the full game and the free demo (step 3: the same code, the demo edition locks what isn't in it, src/core/demo.js):
//   release/steam/full/win-unpacked/     Islam Dunk.exe           release/steam/demo/win-unpacked/     Islam Dunk Demo.exe
//   release/steam/full/linux-unpacked/   islam-dunk               release/steam/demo/linux-unpacked/   islam-dunk-demo
// (Linux runs natively on Steam Deck.)
// The SteamPipe scripts that upload them are in steam/scripts/ (placeholder App IDs until Valve approves the app;
// see steam/README.md). Check them with:
//   python3 .claude/skills/steam-publish/scripts/check_steam_build.py steam/scripts/app_build_full.vdf --strict
// Builds the Electron renderer first. --only win|linux builds one OS; --edition full|demo builds one edition.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const only = arg('--only', null), oses = only ? [only] : ['win', 'linux'], ed = arg('--edition', null), editions = ed ? [ed] : ['full', 'demo'];
if (!oses.every(o => ['win', 'linux'].includes(o)) || !editions.every(e => ['full', 'demo'].includes(e))) { console.error('build:steam: --only win|linux, --edition full|demo'); process.exit(2); }
const bin = n => path.join(ROOT, 'node_modules', '.bin', n);
const run = (cmd, args) => execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit' });

run(bin('vite'), ['build', '--mode', 'electron']);
for (const edition of editions) {
  const out = path.join(ROOT, 'release', 'steam', edition), demo = edition === 'demo';
  fs.rmSync(out, { recursive: true, force: true });
  // the demo: its own product name and executables; the same app name inside (electron/main.cjs), so the same save folder
  const extra = ['-c.extraMetadata.islamdunkStore=steam', ...(demo ? ['-c.productName=Islam Dunk Demo', '-c.appId=com.islamdunk.game.demo', '-c.linux.executableName=islam-dunk-demo', '-c.extraMetadata.islamdunkEdition=demo'] : [])];   // (islamdunkStore: Steam may start from the config's App ID, electron/steam.cjs)
  run(bin('electron-builder'), ['--dir', ...oses.map(o => '--' + o), '--config', 'electron/electron-builder.yml', `-c.directories.output=${path.relative(ROOT, out)}`, ...extra]);
  // what each depot will get
  for (const [os, dir, exe] of [['win', 'win-unpacked', demo ? 'Islam Dunk Demo.exe' : 'Islam Dunk.exe'], ['linux', 'linux-unpacked', demo ? 'islam-dunk-demo' : 'islam-dunk']]) {
    if (!oses.includes(os)) continue;
    const d = path.join(out, dir);
    if (!fs.existsSync(path.join(d, exe))) { console.error(`build:steam: ${edition}/${dir}/${exe} is missing`); process.exit(1); }
    let n = 0, bytes = 0; const walk = p => { for (const e of fs.readdirSync(p, { withFileTypes: true })) { const f = path.join(p, e.name); if (e.isDirectory()) walk(f); else { n++; bytes += fs.statSync(f).size; } } }; walk(d);
    console.log(`build:steam: ${path.relative(ROOT, d)}: ${n} files, ${(bytes / 1048576).toFixed(0)} MB, launches ${exe}`);
  }
}
