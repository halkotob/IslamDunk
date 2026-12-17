# Islam Dunk

An Islamic-inspired 2v2 arcade basketball game: masjid-league teams, career mode, online play with a friend,
and mini games. Plays in the browser (GitHub Pages, phones included) and as a desktop app (Electron, headed
for Steam).

**Play:** https://halkotob.github.io/IslamDunk/

## Quick start

```bash
npm install                 # Node 20+ (tested on 22)
npm run dev                 # http://localhost:5173 — live reload on every save
```

| Command | What it does |
|---|---|
| `npm run dev` | Dev server for the web build. Edits under `src/` or `web/` reload the page; stack traces point at `src/` files (source map). |
| `npm run build:web` | `dist/web/`: the single-file web build (`index.html` with the script inlined, plus icons and manifest). |
| `npm run publish:web` | Builds the web version and copies it to the repo root, which is what GitHub Pages serves. Commit the result. |
| `npm run check:pages` | Fails if the root `index.html` is out of date with `src/`. |
| `npm run electron` | Builds the desktop renderer and opens the game in Electron. |
| `npm run electron:dev` | Electron pointed at a live-reloading dev server. |
| `npm run build:electron` | Unpacked desktop app for this OS in `release/` (e.g. `release/linux-unpacked/islam-dunk`). |
| `npm run dist:electron` | Desktop installers (Windows NSIS, macOS DMG, Linux AppImage), built on the matching OS. |
| `npm test` | Builds the web version and runs the fast tier of the regression suite: about 2.5 minutes, the check before pushing to `main`. |
| `npm run test:full` | Every test (the heavy ones too: league calibration, lag profiles, the Studio, the phone text audit, the rollback matches). CI runs it on every push (`.github/workflows/test.yml`). |
| `npm run defense:report` | Builds, then plays seeded CPU-vs-CPU games and prints field goal attempts, blocks (and % of attempts), steals, turnovers and fouls. `node scripts/defense-report.mjs --games 16 --page <file>` compares any build. |
| `npm run test:electron` | Desktop playthrough test (needs a display; on headless Linux use `xvfb-run -a npm run test:electron`). |

The tests use Playwright's Chromium. If it isn't installed on your machine: `npx playwright install chromium`.

## How the code is organised

```
src/                 the game, split along its original section markers
  core/              config, utils + audio, input, touch controls, mobile/browser fit
  sim/               hoop/net + ball physics, players, animation, AI, match rules, fouls, gameplay layers
  render/            renderer, venues, camera + depth, backdrops + crowds, game feel, logo, visuals
  screens/           screen flow, menus + main loop, navigation, challenges, scenarios, in-game UI
  career/            career mode, gym + drills, salah, career screens, masjid projects, office, seasons, Barakah Run
  online/            Net + transports (claude.ai room, Firebase, loopback), lobby, lag work, P2P, game settings
  data/              teams, trivia bank (append-only!), achievements, venue specs
  boot.js            starts the game (must stay last)
  manifest.json      the order the files are joined in
web/index.html       page shell: head, CSS, overlays; %%GAME_SCRIPT%% marks where the script goes
assets/              icons + web app manifest (copied into every build)
electron/            desktop app: main process, preload, save bridge, electron-builder config
tools/               the Vite plugin that assembles the game
scripts/             Pages publishing, Electron dev launcher
tests/               regression suite (web + desktop) and online transport fakes
```

**One shared scope, on purpose.** The files are *not* ES modules with imports and exports. The build joins
them, in `src/manifest.json` order, into the same single classic `<script>` the game always shipped as. The
game is built in layers: each release patches earlier functions (`const _x = fn; fn = function () { ...; _x(); }`,
141 such sites over 106 functions), and code relies on whole-script function hoisting. With real ES modules,
an imported binding is read-only, so every patch site would have to be rewritten into a registry or setter
pattern. That is a logic refactor, not a move. Keeping one scope means:
- the restructure could be proven safe: the first build was **byte-identical** to the old `index.html`;
- adding a file = create it and list it in `src/manifest.json` at the right spot (order matters: a file can
  only patch functions from files listed before it);
- the files can still become real ES modules later, one at a time, without blocking anything now.

Conventions that still apply:
- New features go in a new layer file (or the matching existing one), wrapping earlier functions rather than
  editing them in place.
- Gameplay reads world coordinates only, never camera or projection state.
- Arrays that travel in online snapshots or saves are append-only (`NS`, `NB`, `NP`, `ND`, the trivia bank).
- Save format changes need a migration (`sv` is 3; see `src/screens/scenarios.js`).

See [MIGRATION.md](MIGRATION.md) for the old-line → new-file map.

## Review Studio

An internal tool for reviewing every line, sprite, animation and screen without playing: Keep / Fix / Delete per
item, comments, and CSV export. It runs the real game in a sandboxed frame and never changes it.
It is not part of the web, Pages or Electron builds.

| Command | What it does |
|---|---|
| `npm run review:studio` | Dev server: http://localhost:5174/review.html |
| `npm run build:review` | Static build in `dist/review/`. Serve it over http (for example `npm run review:preview` or `npx serve dist/review`). It does not open from disk. |
| `npm run review:report -- export.csv` | Prints a worklist from an export, grouped by file. Changes nothing. |
| `npm run review:ids` | Updates the item ID registry, `docs/review/studio-ids.json`. |

How to host it privately for remote reviewers: [docs/review/README.md](docs/review/README.md#review-studio-recommended).
It is not published anywhere.

## GitHub Pages

Pages serves the repository root of `main`: `index.html`, `manifest.webmanifest` and `icons/` there are
**generated**. Don't edit them by hand (and don't upload a replacement `index.html` through the GitHub web UI).
Edit `src/`, run `npm run publish:web`, and commit both.

## Desktop (Electron)

- Window: 16:9, resizable (minimum 960×540), remembers its size, position and fullscreen. **F11** toggles
  fullscreen (the game's own **F** key works too). Alt shows the menu: Game (fullscreen, open save folder,
  quit) and View (window size presets).
- Saves: progress is written to a JSON file in the user data folder, e.g.
  `%APPDATA%/Islam Dunk/saves/islamdunk-save.json` on Windows or `~/.config/Islam Dunk/saves/` on Linux.
  Writes are atomic, with a backup (`.bak`) kept each session. The game still reads and writes `localStorage`;
  on desktop the file is the source of truth, mirrored into `localStorage` at start-up
  (`electron/renderer-bridge.js`). The web build uses `localStorage` only.
- Security: context isolation, sandboxed renderer, no Node in the page; external links open in the browser.
- Not yet: Steamworks (achievements, cloud saves). The achievement table already carries Steam API names
  (`src/data/achievements.js`).

## iPhone and iPad (Capacitor)

On its way to the App Store: [docs/plans/app-store.md](docs/plans/app-store.md). The app (`ios/`, Capacitor 9) wraps
the same single-file game, bundled, never loaded from the web.

| Command | What it does |
|---|---|
| `npm run build:ios` | `dist/ios/` (the page, with the iOS save bridge `ios/web-bridge.js`), then `cap sync ios` into the Xcode project. The Capacitor CLI needs Node 24. |
| `npm run test:ios` | The app's page with a fake Capacitor file system: the save file, its backup, a wiped web view restored. `--browser webkit` for Safari's engine. |
| `npm run ios:assets` | The app icon and launch screen, drawn by the game's logo code. |
| `npm run ios:shots` | App Store screenshot drafts (iPhone 6.9" and iPad 13") in `release/appstore/shots/`. |
| `node tests/run.mjs --browser webkit --only ...` | Game tests in Safari's engine. |

Building needs Xcode 26 on a Mac, or the `ios` workflow (`.github/workflows/ios.yml`): it builds the app unsigned on a
macOS runner and starts it in the iPhone and iPad Simulators (screenshots in the run's artifacts). On a Mac: `npm run
build:ios`, then open `ios/App/App.xcodeproj` and run. Saves live in `Library/saves/islamdunk-save.json` in the app's
container, in the desktop app's format.

## Online play

Two players, host + guest. Transports: the claude.ai room (inside claude.ai), Firebase Realtime Database
(standalone web and desktop), and a loopback transport for tests (`?net=loop`). Once both are in a lobby, a
direct WebRTC link carries the game when the network allows, with Firebase as the fallback.
The host runs the match. The guest plays its own actions locally the moment a button goes down
(`src/online/v911-predict.js`): shots (type and timing grade), layups, dunks, crossovers and passes, plus the ball's
flight drawn from the host's exact launch. The guest's decisions travel with its input (`in.ia`, `in.rg`) and the
host uses them, so both screens agree. `node tests/run.mjs --only online-lag,lag-profiles` measures it (online-lag isn't in `test:full`; run it before a release).
Firebase runs on the free Spark plan (no billing account, so it can never charge):
- Players sign in anonymously when they first host or join, and connect to the database only while in a room.
- `database.rules.json` is the security: signed-in players read a room and write only `rooms/<code>/peers/<their
  user id>`; codes are four letters; values are strings up to 64,000 characters. Deploy it with
  `npx firebase-tools login` then `npx firebase-tools deploy --only database` (or paste it into the console under
  Realtime Database → Rules).
- One-time console setup: Authentication → Sign-in method → enable **Anonymous**.
- Free-plan limits: 100 connections at once, 1 GB stored, 10 GB downloaded a month. Games on the direct (P2P) link
  use almost none of it; games that fall back to the server use roughly 10–30 MB each.

Connection paths, fastest first: **Direct** (peer to peer), **Relay** (TURN, for carrier and strict NATs) and
**Server** (Firebase). The relay needs the small Cloudflare Worker in `worker/ice` (see its README): it hands out
1-hour TURN credentials, and its URL goes in `ONLINE_ICE_URL` in `src/online/net-diag.js`. Without it the game uses
STUN only, as before. Settings → Sound & display → **Show network info** shows the mode, ping, jitter, loss and
snapshot rate in a match; the lobby rates each player's connection and has **Network report** (also in the
pause menu) to preview and copy the details. Nothing is sent anywhere. `node tools/lag-report.mjs` measures input-to-screen latency, corrections and snapshot gaps under five
simulated networks (`tests/lag-harness.mjs`); `node tools/connect-report.mjs` times each step of connecting.

**Netcode.** On a direct or relay link, the match modes (Same team vs CPU, Head to head, 1 on 1) use rollback
(v9.14, v9.15, `src/online/rollback*.js`): both players run the whole match from each other's inputs, and the
host's state settles any difference (checksums every 0.25 s); a frame must come
out bit-identical on every machine, so anything in the match must draw random numbers from `Math.random` only inside
the match step (effects use `FX_RANDOM` / `fxChance`), never read the clock, the screen or this device's settings,
and never schedule with `setTimeout`; every setting the match reads must live in SETTINGS (they travel from the
host) unless it is listed in `RB_LOCAL` as screen-only. `rb-determinism` and `rb-rollback` catch a slip. On the server path, and for
HORSE, Lightning and Barakah Run duos, the host sends snapshots as before (`?rb=0` forces that for a match).
