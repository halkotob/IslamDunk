// npm run build:steam  (docs/plans/steam.md, step 1)
// The unpacked app folders Steam installs (Steam takes files from depots, not installers), for Windows and Linux:
//   release/steam/full/win-unpacked/     Islam Dunk.exe and the rest
//   release/steam/full/linux-unpacked/   islam-dunk and the rest (runs natively on Steam Deck)
// The SteamPipe scripts that upload them are in steam/scripts/ (placeholder App IDs until Valve approves the app;
// see steam/README.md). Check them with:
//   python3 .claude/skills/steam-publish/scripts/check_steam_build.py steam/scripts/app_build_full.vdf --strict
// Builds the Electron renderer first. --only win|linux builds one OS.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const only = arg('--only', null), oses = only ? [only] : ['win', 'linux'];
const bin = n => path.join(ROOT, 'node_modules', '.bin', n);
const run = (cmd, args) => execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit' });

const out = path.join(ROOT, 'release', 'steam', 'full');
fs.rmSync(out, { recursive: true, force: true });
run(bin('vite'), ['build', '--mode', 'electron']);
run(bin('electron-builder'), ['--dir', ...oses.map(o => '--' + o), '--config', 'electron/electron-builder.yml', `-c.directories.output=${path.relative(ROOT, out)}`]);
// what each depot will get
for (const [os, dir, exe] of [['win', 'win-unpacked', 'Islam Dunk.exe'], ['linux', 'linux-unpacked', 'islam-dunk']]) {
  if (!oses.includes(os)) continue;
  const d = path.join(out, dir);
  if (!fs.existsSync(path.join(d, exe))) { console.error(`build:steam: ${dir}/${exe} is missing`); process.exit(1); }
  let n = 0, bytes = 0; const walk = p => { for (const e of fs.readdirSync(p, { withFileTypes: true })) { const f = path.join(p, e.name); if (e.isDirectory()) walk(f); else { n++; bytes += fs.statSync(f).size; } } }; walk(d);
  console.log(`build:steam: ${path.relative(ROOT, d)}: ${n} files, ${(bytes / 1048576).toFixed(0)} MB, launches ${exe}`);
}
