# Steam

What Steam needs from this repo (docs/plans/steam.md). No logins, passwords or Steam Guard files are ever kept here.

| Path | What |
|---|---|
| `scripts/build-steam.mjs` (`npm run build:steam`) | The unpacked app folders Steam installs: `release/steam/full/` and `release/steam/demo/`, each with `win-unpacked/` and `linux-unpacked/` (`--only win\|linux`, `--edition full\|demo`) |
| `steam/scripts/app_build_full.vdf`, `app_build_demo.vdf` | The SteamPipe app scripts: the full game and the demo, two depots each (Windows, Linux) |
| `steam/scripts/depot_build_*.vdf` | One depot script per app and OS |
| `src/core/demo.js` | The demo edition: what it locks (menus marked "· full game"), 4 teams, Lightning, career Chapter 0 |
| `electron/steam.cjs`, `src/core/steam-link.js` | Steam in the desktop app (`steamworks.js`): achievements and the overlay, on only when started with an App ID and Steam running |
| `electron/steam-config.json` | The App IDs (`appId`, `demoAppId`; `null` until approved). Only the Steam builds use them |
| `npm run steam:achievements` | `release/steam/achievements/`: `achievements.csv` (every achievement's API name, name, description, hidden) and the two 256×256 icons each |
| `npm run steam:art` | Draft store and library art in Valve's sizes, into `release/steam/art/` |
| `npm run check:steam` | Checks both apps' scripts and what each depot would upload (`.claude/skills/steam-publish/scripts/check_steam_build.py --strict`, read-only). CI runs it in the `steam build` job |

## The order of things (Valve's waits)

Times are Valve's at the time of writing (`.claude/skills/steam-publish`); check Steamworks for today's.
1. **App fee paid:** a first title can't be released until 21 days after it. Tax checks can take up to 30 days.
2. **Store page:** the content survey first (general content, mature content, AI: `docs/steam/content-survey.md`),
   then Mark as ready for review. Review takes about 3–5 business days: submit at least 7 business days ahead.
3. **Approved is not public:** click **Post as Coming Soon**. The page must then be public for at least 2 weeks before
   release, and only that time counts.
4. **Build review:** can only be submitted after the store page. The build live on `default` must be near final,
   start on every OS the page lists and have every feature the page claims. About 3–5 business days.
5. **Release** by hand: Release App > Publish Now > Release Now. Nothing releases itself.
6. The account that sets builds live needs the Steam Mobile Authenticator (or SMS) and, to post Coming Soon and
   release, Manage pricing and discounts. Don't change that account's security settings in the 3 days before setting
   a build live after release (Valve then makes it wait 3 days).

## When Valve approves the app

1. In the three `*_full*.vdf` files, replace the placeholder IDs: `1000` with the App ID, `1001` with the Windows
   depot's ID, `1002` with the Linux depot's ID (Steamworks > App Admin > SteamPipe > Depots). Rename nothing else.
2. Per depot: the Windows depot's OS is Windows, the Linux depot's is Linux + SteamOS. Add **both depots to every
   package**: the store package (the one players buy) and the Developer Comp package (Associated Packages & DLC). A
   depot missing from the store package installs nothing for buyers on that OS.
3. Launch options (Installation > General):
   - Windows: executable `Islam Dunk.exe`
   - Linux + SteamOS: executable `islam-dunk`, no arguments. Chromium's setuid sandbox helper (`chrome-sandbox`) is
     left out of the Linux depot (Steam can't install it owned by root), so Chromium uses its user-namespace sandbox.
     If the system has none, the app switches the sandbox off itself at start (`electron/main.cjs`). **Check on a
     Deck** that the game starts from the beta branch; if it doesn't, add `--no-sandbox` as the argument (that turns
     Chromium's sandbox off for everyone on Linux, so only as a last resort).
   - Linux runtime (Installation > Linux Runtime, if offered): Steam Linux Runtime 3.0 (sniper). Check on the Deck.
4. Publish the configuration (App Admin > Publish).
5. Remove the `"Preview" "1"` line from `app_build_full.vdf` once a preview run looks right.
6. Put the App ID in `electron/steam-config.json` (`"appId": 1234560`). A Steam build started outside Steam then
   relaunches through Steam. (Desktop builds for other stores never use it: only `npm run build:steam` marks a build
   as Steam's.)
7. **Achievements** (Stats & Achievements > Achievements): `npm run steam:achievements`, then add one per row of
   `release/steam/achievements/achievements.csv`: API name exactly as listed, display name, description, Hidden for
   the rows with `hidden` 1, the icon `<API>.png` and the locked icon `<API>_locked.png`. Publish. (The game sends
   each achievement by its API name; the `steam-ach` test keeps every one named.)
8. **Steam Cloud** (Steam Cloud page): byte quota 10 MB, files 10. One Auto-Cloud **root path**, for all OSes:
   root `WinAppDataRoaming`, subdirectory `Islam Dunk/saves`, pattern `islamdunk-save.json`, not recursive. Then one
   **root override**: original root `WinAppDataRoaming`, OS Linux + SteamOS, new root `LinuxXdgConfigHome` (same
   subdirectory). So a Windows PC and a Deck sync the same save. That's the full game's save file (`electron/main.cjs`;
   on Windows `%APPDATA%\Islam Dunk\saves`, on Linux `~/.config/Islam Dunk/saves`); its `.bak`, `.tmp` and the demo's
   file stay local. Save, then Cloud is on for developers only: test it on two computers, then enable it for all users.
9. **Owners-only online** (docs/plans/steam.md S5): make the pass keys, add a publisher Web API key and the App ID to
   the relay Worker, put the public key in the game. The steps are in `worker/ice/README.md` (Online passes, Turning
   it on). Until then the Steam build plays online with everyone, as the web and phone builds do.

### The demo (its own App ID)

In Steamworks, create the demo from the full game's app (the app's page > Create a Demo); Valve gives it its own App
ID, its own store presence and its own review and Release button. Then, as for the full game:
1. In `app_build_demo.vdf` and the two `depot_build_demo_*.vdf`, replace `2000` (the demo's App ID), `2001` (its
   Windows depot), `2002` (its Linux depot). Remove the `"Preview" "1"` line from `app_build_demo.vdf` too.
2. Depots' OS, both depots in every one of the demo's packages, Publish, as above. Launch options: Windows
   `Islam Dunk Demo.exe`; Linux + SteamOS `islam-dunk-demo`, no arguments (as above).
3. Put its App ID in `electron/steam-config.json` as `"demoAppId"`. (The full game's `"appId"` is also what the demo's
   Get the full game opens in the Steam overlay.)
4. **No Steam Cloud and no achievements for the demo.** It keeps its own save file
   (`islamdunk-demo-save.json`, next to the full game's); the first time the full game starts on that computer
   with no save of its own, it begins with the demo's progress. The two can't run at the same time (one folder): the
   one already open says so.

## Uploading (on the computer with the Steamworks SDK)

```
npm run build:steam && npm run check:steam
<sdk>/tools/ContentBuilder/builder_linux/steamcmd.sh +login <build account> +run_app_build -desc "9.37.0" "$PWD/steam/scripts/app_build_full.vdf" +quit
```
(The demo: the same with `app_build_demo.vdf`.) `check:steam` should list `1 excluded` for each Linux depot
(`chrome-sandbox`).
Use the separate build account (only Edit App Metadata and Publish App Changes), never the admin login. The build
then appears under Steamworks > Builds. Make a beta branch and **set its password first**, then set the build live
on it and test. The default branch is only ever set live by hand.

## Steam Deck (before the compatibility review)

On a Deck (or a friend's), from the beta branch: the game opens fullscreen; play a match and a menu or two with the
built-in controls only; check it stays smooth (Quick Access > Performance: aim for 30 fps or more at the defaults).
In Steamworks > Steam Input, set the default configuration to "Gamepad". The text and controller checks the review
asks for are covered by the `steam-deck` and `nav-census` tests.

## Testing with Steam (on your computer, before the App ID exists)

Valve's public test app (Spacewar, App ID 480) has its own achievements, so it shows the Steam connection works:
1. Steam running and signed in. `npm run build:steam`, then start the app from a terminal with
   `ISLAMDUNK_STEAM_APPID=480` (Windows PowerShell: `$env:ISLAMDUNK_STEAM_APPID=480; & ".\release\steam\full\win-unpacked\Islam Dunk.exe"`;
   Linux: `ISLAMDUNK_STEAM_APPID=480 release/steam/full/linux-unpacked/islam-dunk`).
2. Steam shows you "playing Spacewar", and Shift+Tab opens the Steam overlay over the game.
3. The app's menu (press Alt) > Game shows **Steam: connected (app 480)**. Spacewar's achievements have other names,
   so the game's own unlocks are tested once the real App ID and achievements are set up: earn "From Downtown" (make
   a three) and it appears on Steam.
