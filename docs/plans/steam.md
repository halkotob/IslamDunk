# Plan: Islam Dunk on Steam (Early Access, a free demo, owners-only online)

The desktop app (Electron, `electron/`) already runs the whole game: saves to a file, gamepad, online play, and the
packaged Linux app passes `tests/electron.mjs --packaged`. Achievements carry Steam API names
(`src/data/achievements.js`). The November readiness review (`docs/IMPROVEMENTS.md`, ST1-ST7) listed what's missing.
This plan takes the game to an **Early Access** release on Steam with a **free demo**, while the game keeps changing:
every step leaves the web, phone and desktop builds working.

## Decisions (owner, 8-9 Dec 2026)

| # | Question | Decision |
|---|---|---|
| S1 | Platforms | **Windows and Linux** at launch (Linux runs natively on Steam Deck). macOS later (needs Apple's Developer Program to sign and notarize). |
| S2 | Release type | **Early Access**: the game keeps growing after launch. |
| S3 | Price | A **free demo** and a **paid full version**. The price is the owner's, set in Steamworks. |
| S4 | Steam features at launch | **Achievements and Steam Cloud saves** (`steamworks.js`, inert when not started by Steam). Friend invites later. |
| S5 | Who plays online | **Only people who own the game**, and **cross-platform** if it can be done: Steam players with players who bought it on other official stores. The demo has no online play. |
| S6 | Steam Deck | Aim for **Deck Verified**: fill 16:10, text readable at 1280×800, everything by controller, a steady frame rate at the defaults. |
| S7 | AI disclosure | Honest: the team's ideas and design; the code, the drawn art, the text (story, dialogue, trivia) made with AI ("pre-generated"); sounds made by code; nothing generated while the game runs. The owner checks the wording. |
| S8 | Partner account | Created by the owner, waiting on Valve's approval (8 Dec). Until the App IDs exist, Steam code is tested against Valve's public test app (Spacewar, 480) and the build scripts carry placeholder IDs. |
| S9 | The web version | **Locked**: no free public web game. Demos only on the official stores. GitHub Pages gets a page that links to the stores, and the repo goes private. Done when the owner says (suggested: the day the Coming Soon page goes public). |
| S10 | The demo's content | Tutorial, Quick Play against the CPU (a few teams), career Chapter 0, one mini game. No online, no local multiplayer. May change. |
| S11 | Demo progress | Carries into the full game on the same computer. (Review, 10 Dec: the demo keeps its own save file, outside Steam Cloud; the full game's first start with no save of its own begins with the demo's.) |
| S12 | Store art | Samples first, drawn from the game's own code; the owner approves before the full kit. |
| S13 | Timing | As soon as possible: the Coming Soon page as soon as the page and art are approved (it must be public 2 weeks before release); the release date once the build passes review. |

### How owners-only cross-platform online works (S5)

Today's online play (lobby code, direct link, the relay Worker, Firebase) already works between desktop, phone and
browser builds, so it stays the one network. Ownership is checked on top of it:
1. The Steam app asks Steam for a Web API ticket (`steamworks.js` `auth.getAuthTicketForWebApi`).
2. The relay Worker (`worker/ice`) checks it with Steam's Web API (publisher key as a Worker secret) and that the
   account owns the full app, then returns a **pass**: signed by the Worker (Ed25519), naming the store, an account
   id and an expiry of a few hours.
3. Hosting and joining need a pass: the host checks the guest's pass signature with the Worker's public key (in the
   game) before handing over a player, and the guest checks the host's. The Worker also gives TURN credentials only
   with a pass.
4. Each other store plugs in its own check at step 2 (Google Play: Play Integrity / licensing; itch.io: its download
   keys API) and gets the same kind of pass.
A modified client can always lie to its own peer; the pass stops the ordinary case (a demo, a copied build, the old
web page) and is enough for a two-player game with no ranked play.

## Steps

### 1. The Steam builds

`npm run build:steam` makes the unpacked app folders Steam installs (not installers), for Windows and Linux, plus the
SteamPipe scripts (app and depot `.vdf`, placeholder App IDs, no logins) checked by the steam-publish skill's
`check_steam_build.py --strict`, which also runs in CI (ST5, ST7). (The demo's two folders join in step 3.)

**Done when** the folders build from a clean checkout, the Steam Linux folder passes `tests/electron.mjs --packaged`
as Steam starts it, the Windows folder has `Islam Dunk.exe`, and the checker passes on the scripts.

Done (9 Dec): `release/steam/full/win-unpacked` (74 files, 326 MB) and `linux-unpacked` (74 files, 287 MB), both
built on Linux; the checker: 0 errors, 0 warnings (a Preview build until the IDs are real); the Linux folder without
`chrome-sandbox`, started with `--no-sandbox` as the Steam launch option will, passes every desktop check (a match, a
career, the save file across a relaunch, gamepad, fullscreen, online between two windows). CI: the `steam build`
job. The steps once the App IDs arrive: `steam/README.md`.

### 2. Steamworks in the desktop app

`steamworks.js` in the main process, behind the preload bridge: started only when the app is launched by Steam (a
`steam_appid.txt` only in development); achievements mirrored from `Ach.unlock` by their `api` names; the save file
in Steam Cloud (Auto-Cloud on the save folder, configured in Steamworks); the overlay enabled. Without Steam nothing
changes.

**Done when** the native module loads in the packaged app on Windows and Linux, the game runs normally with no Steam
client (tested here), and with Steam running and App ID 480 an achievement unlocks (tested on the owner's computer,
steps written down for it).

Built (9 Dec): `electron/steam.cjs` (steamworks.js 0.4.0, pinned; unpacked from the app archive, each OS keeps only
its own binaries: `electron/after-pack.cjs`, +3 MB) and `src/core/steam-link.js` (unlocks by API name, and once at
start everything already earned). The Game menu shows "Steam: connected (app N)". Five Barakah Run achievements and
the weekly one had no API name: now `ACH_BARAKAH_1`... and `ACH_WEEKLY_GOAL` (the `steam-ach` test keeps all 50
named). `npm run steam:achievements` writes the CSV and the 100 icons Steamworks needs. Steam Cloud: Auto-Cloud on the
save file (settings in `steam/README.md`).
Tested here: the packaged Linux app and `electron .` with no App ID (off) and with 480 and no Steam client (the native
module loads; Steam's own init fails; the game runs, no errors): `tests/steam-desktop.mjs`, in CI. **Left for the
owner's computer:** the Windows native module loading, and "Steam: connected (app 480)" with Steam running
(`steam/README.md`, "Testing with Steam").

### 3. The demo

A demo build (`--mode` flag, one code base): the S10 content, everything else shown as "In the full game" with a store
link, no online. Its save file is read by the full game on the same computer (S11).

**Done when** a test plays the demo's content, finds the rest locked, and the full build starts with the demo's
progress.

Done (10 Dec): `src/core/demo.js`, on in the demo edition (its `package.json` says so, set by `npm run build:steam`;
`?demo=1` in a browser). The menus mark the full game's modes "· full game" and each opens In the full game with Get
the full game (the store page: the Steam overlay with Steam on, else the browser); 1 player offers the first 4 teams
(Al-Noor, At-Taqwa, Ar-Rahmah, As-Salam); Lightning is the mini game; reaching Chapter 1 ends on "That's the demo's
story" at the title. FREE DEMO under the logo. The demo's Steam build: `release/steam/demo/` (`Islam Dunk Demo.exe`,
`islam-dunk-demo`), its scripts `app_build_demo.vdf` (placeholder IDs 2000-2002, checked). Both editions keep the app
name "Islam Dunk", so they share one save folder (S11); each has its own file (review, below). Tests: `steam-demo` (the bot plays Chapter 0 in the demo to
the card; the locks; 4 teams; Lightning; the tutorial) and `tests/steam-desktop.mjs` (the demo app's title, edition
and locks, then the full app with the demo's achievement and career). The demo carries the full game's code behind
a menu lock (the game is one script); a player who edits the files could reach the rest.

### 4. Owners-only online (S5)

The Worker's `/pass` endpoint (Steam ticket check, signed passes), the game's pass on host and join, TURN only with a
pass. Tests with a fake Steam Web API.

**Done when** two Steam builds with passes play online, a build without a pass (the demo, the old web page) is turned
away with a clear message, and the online tests still pass.

Done (11 Dec), waiting on the owner to go live (the App ID, a publisher Web API key, the key pair, a Worker deploy:
`worker/ice/README.md`, Turning it on):
- **Worker** (`worker/ice/src/pass.js`): `POST /pass` checks a Steam Web API ticket (`AuthenticateUserTicket` with the
  identity `islamdunk`, then `CheckAppOwnership` of the full game; publisher-banned accounts are refused) and signs a
  pass: `{ v, s: 'steam', a, exp, iat }`, Ed25519, 4 hours. `a` is an HMAC of the Steam id, not the id (the other
  player can read the pass). `/ice` takes a pass from any origin (the desktop app's page is `file://`, which had no
  TURN before), and `ICE_NEEDS_PASS = "1"` makes TURN pass-only (for S9; "0" now so the web and phones keep the relay).
- **Desktop app** (`electron/steam.cjs` `steamPass`): a ticket from Steam, traded at the Worker, kept until an hour
  before it expires. The full game only; the demo never asks.
- **Game** (`src/online/pass.js`): store builds (`islamDunkNative.storeBuild`) ask for a pass once `ONLINE_PASS_KEY`
  is set. Hosting and joining wait for it ("Checking with Steam that this copy of Islam Dunk is yours..."), and a
  refusal stays on that screen saying why (not owned, Steam not running, no connection; Enter tries again). The pass
  goes in the lobby presence; the host lets in only a guest whose pass checks out (a forged or expired one doesn't),
  in the lobby and mid-game, and lists the ones it turned away so their screen says "only for players who own Islam
  Dunk". A store build leaves a host without a pass ("it has no online pass"). The pass rides along to the TURN Worker.
- Choices made here (change if wanted): **Family Sharing** borrowers pass (Steam reports `ownsapp` for them); the web
  and phone builds keep playing each other until S9 (they ask for no pass); a pass is not tied to one lobby, so a
  modified client could reuse a friend's for 4 hours (accepted in S5).
- Tests: `worker/ice/test/pass.test.mjs` (fake Steam: owner, not owner, bad ticket, banned, Steam down, forged,
  changed and expired passes, `/ice` with and without), `tests/steam-pass-main.cjs` (the app's trade, with a fake Steam
  client), `online-pass` in `tests/run.mjs` (two tabs: both with passes play a game; without, forged, expired turned
  away; a store build leaves a passless host; no pass from the store; no key yet means as before), and the packaged
  app's bridge in `tests/steam-desktop.mjs`. The other stores' checks (S5 point 4) come when those builds exist.

### 5. Steam Deck

16:10 fills the screen (UX2), text at least 9 px at 1280×800, every screen by controller (the census already checks
the pad), the default frame rate checked at 1280×800.

**Done when** a 1280×800 census passes with no small text and no black bars, and the frame rate holds at the defaults.

Done here (10 Dec), and what's left for a Deck:
- **The picture:** 1280×800 shows the 16:9 game with bars above and below. Valve's Deck review accepts a 16:9 game
  letterboxed at 1280×720, so the bars stay (filling 16:10, UX2, would move every screen's layout: later, if ever).
  The "no black bars" in Done when is dropped for that reason.
- **Text:** `steam-deck` (full tier) audits all 87 screens at 1280×800: no text under 11 CSS px (Valve: 9 at least,
  12 recommended; the smallest game text is 11 logical px, 14.7 on the Deck's screen), nothing past an edge, no
  overlapping tap targets.
- **Controller:** the screen census already leaves every screen by pad alone, and the Deck's A/B/X/Y match the
  letters the game shows. The join code and name screens have the game's own picker.
- **Fullscreen:** the desktop app starts fullscreen on a Deck (Steam sets `SteamDeck=1`).
- **Left for a Deck:** the frame rate at the defaults, and Steam Input's default layout (Steamworks > Steam Input:
  "Gamepad"), both checked on the hardware before the compatibility review (`steam/README.md`).

### 6. The store kit

Samples first (S12): the capsules in Valve's sizes, drawn from the game's code, for the owner's choice. Then the full
kit: every capsule, the library art, screenshots, a trailer from the highlight recorder, the description, the tags,
the Early Access questions, the content survey draft (S7).

**Done when** the owner approves the kit and it's in `docs/steam/store/`.

Samples (9 Dec): `npm run steam:art` (`tools/steam-art.mjs`) draws every capsule and library image in Valve's sizes
from a seeded CPU game's dunk and the game's logo, in two looks (A: the dunk full-bleed with the logo over a dark
edge; B: the green brand tile with the dunk framed), plus a contact sheet, into `release/steam/art/` (outside git
until approved). The content survey's AI answers: draft in `docs/steam/content-survey.md`.

Text and screenshots (11 Dec, 9.41.0): `docs/steam/store/store-page.md` (short description, About This Game, the
Early Access answers, tags, the features to tick and why, languages, system requirements), and `npm run steam:shots`
(`tools/steam-shots.mjs`): 1920×1080 shots of the real game, a CPU game held at the top of a dunk and screens set up
as the phone audit sets them, into `release/steam/shots/`. Waiting on the owner: the art look, the shots to use, the
text's edits, the Early Access length and pricing answers.

Trailer (17 Dec, 9.42.0): `npm run steam:trailer` (`tools/steam-trailer.mjs`): the game's frames stepped one per video
frame (seeded, so the same cut every time), highlight plays drawn by `playDraw` at 1080p with a slow motion at the
slam, live screens set up as the phone audit sets them, title cards in the game's fonts, the logo end card; H.264 with
ffmpeg into `release/steam/trailer/`. No sound yet: a soundtrack (the game's own sounds, or music) is the next cut.
The card lines are claims like the store page's: keep them true.

Round 2 (17 Dec): three louder arcade looks (C Slam Burst, D Neon Night, E Face-Off), drums-and-voices music sketches
and the trailer with sound: `docs/steam/pitch-arcade.md`. Waiting on the owner's pick.

### 7. Lock the web version (S9)

When the owner says: GitHub Pages serves a page with the store links instead of the game; the owner makes the repo
private; the Worker's allowed origins drop the old page.

**Done when** the Pages address shows the store page, and the game can't be played from it.

### 8. Upload, review, release (needs the App IDs)

App IDs into the scripts, depots and launch options, a password-protected beta branch, then the store review and the
build review, then Release (by hand). Mostly the owner's clicks in Steamworks: a checklist in `docs/steam/release.md`.

**Done when** the game is out in Early Access.

The checklist (11 Dec): `docs/steam/release.md`.

## Review (11 Dec), with the skills (9.41.0)

Three agents: security-review on the online passes, save-systems + security-review on the desktop saves, the CSP and
Electron 45, steam-publish + game-ui-ux on the store text, the release checklist and the screenshots. Fixed:
- Passes: renewed 45 minutes before they run out (the app's cache keeps one until an hour before); a guest or host
  already let in isn't dropped when a pass runs out mid-game; the relay's clock (`now` in its reply) corrects a
  player's clock, with 5 minutes' slack on both sides. The relay: a streamed body is capped at 8 KB, a malformed
  `PASS_PRIVATE_KEY` is "not configured" (TURN keeps working), the rate limit runs before the pass check.
- Saves: the page's copy wins over the file only when the file still holds this install's last write
  (`islamdunk-save.json.written`, outside the Cloud pattern) and the page has later writes. One stamp key per edition
  (the demo and the full game share localStorage). A failing write is retried every 2 s and reported after 3 in a
  row, once a session. `.bak` is checked for a newer version only when the main file can't be read. The build fails
  if `web/index.html` has CRLF line endings (no bridge, no CSP otherwise).
- Store text: Barakah Run described as it is (a vow, 9 stops, upgrades, the Champions; trivia is the Hikmah
  challenge in every game), the career to the Ummah Cup (Chapter 5), no Deck claim before the Deck review, no other
  stores named, the creator and Hikmah challenges added, tags, a requirements tab per OS. Release checklist: the
  price, Manage pricing and discounts, the demo can launch before the full game, capsule and screenshot rules, a Linux
  check, and `ICE_NEEDS_PASS` only once every online store build has passes.
- Screenshots: gameplay first (a dunk, a power-up, the Hikmah challenge, the story, the masjid, the dunk lab, the
  daily scenario, the online gym, the league), no toasts, never the splash.
Left as decisions or notes: free-weekend players get a pass (Steam reports `ownsapp`; require `permanent` if not
wanted); a harvested pass can fetch TURN from a web page (the accepted reuse limit); online over Firebase's
long-polling under the CSP is reasoned, not run here (no network to Firebase in this container): check it on a real
connection; Electron 42+ downloads its binary on first run.

## Review (10 Dec), with the skills

Each piece was checked by an agent working from the skill that fits it: steam-publish (the builds, scripts, README
and plan), save-systems (saves, the demo, Steam Cloud), game-ui-ux and input-systems (the demo's UI, the menus, the
Deck), security-review (the Steam bridge in the desktop app), and code-review over the branch. Fixed:
- **The demo and Steam Cloud:** both editions wrote the one save file Steam Cloud syncs for the full game, so a demo
  left open could overwrite newer cloud progress. The demo now keeps `islamdunk-demo-save.json` (never synced); the
  full game's first start with no save of its own begins with the demo's.
- **Start-up:** the copy that lost the single-instance lock, or that Steam was relaunching, carried on starting (a
  window that flashed, or no game at all). It now stops before anything else. Starting one edition while the other is
  open says so.
- **Steam only in Steam builds:** the config's App ID (and the relaunch through Steam) is used only by builds made by
  `npm run build:steam`; another store's desktop build never relaunches through Steam.
- **The Linux sandbox:** `FileExclusion "chrome-sandbox"` never matched (the path is relative to the content root):
  now `linux-unpacked/chrome-sandbox`. And `--no-sandbox` is no longer a launch argument: Chromium falls back to its
  user-namespace sandbox, and the app switches the sandbox off itself only where there's none (to check on a Deck).
- **The demo can't be unlocked** by `ISLAMDUNK_EDITION` in a packaged app.
- **The save backup** copies only a good file (a damaged one is kept as `.broken`); the last writes on quit are
  flushed at once.
- **The README** gained the store package (not only Developer Comp), the demo's own Preview line, review and release,
  Steam Cloud as one root path plus a Linux override and enabling it for all users, the Linux runtime, the beta
  password first, and Valve's waits in order.
- **Store art:** no tagline on the capsules (the logo only). The content survey's other sections are drafted.
- **The demo's UI** (game-ui-ux, input-systems): locked rows are dimmed and their help line says "In the full game"
  (it fell back to the CPU demo's caption); the card names each mode in its own words and says the progress carries
  over "on this computer"; the help lines no longer promise HORSE, King of the Court or two players.
- **The Deck:** the pad's prompts from the start (its trackpads act as a mouse, which switched them to the
  keyboard's; only a real key does now); fullscreen only in Game Mode (in Desktop Mode only a keyboard could leave
  it). `steam-deck` now audits by controller (no touch), the full game and the demo, and found the Train screen's
  help line running past both edges (wrapped now). Text painted into a scene (door signs, a room's picture in the
  shop) isn't UI text and isn't size-checked.
- **plays-share** (red on main too, 2 of the last 3 runs): the link check counted every pixel a sub-pixel shift
  moved (0.6-2.1%); a pixel now counts only if nothing within 1 px matches (0.1-0.3%), and a frame 1.5 s off must
  differ far more (17-54%), so a wrong play is still caught.
Left as follow-ups (docs/IMPROVEMENTS.md, ST8-ST13).

