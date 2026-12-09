# Steam

What Steam needs from this repo (docs/plans/steam.md). No logins, passwords or Steam Guard files are ever kept here.

| Path | What |
|---|---|
| `scripts/build-steam.mjs` (`npm run build:steam`) | The unpacked app folders Steam installs: `release/steam/full/win-unpacked/` and `release/steam/full/linux-unpacked/` |
| `steam/scripts/app_build_full.vdf` | The SteamPipe app script: the full game, two depots (Windows, Linux) |
| `steam/scripts/depot_build_full_*.vdf` | One depot script per OS |
| `electron/steam.cjs`, `src/core/steam-link.js` | Steam in the desktop app (`steamworks.js`): achievements and the overlay, on only when started with an App ID and Steam running |
| `electron/steam-config.json` | The full game's App ID (`null` until approved) |
| `npm run steam:achievements` | `release/steam/achievements/`: `achievements.csv` (every achievement's API name, name, description, hidden) and the two 256×256 icons each |
| `npm run check:steam` | Checks the scripts and what each depot would upload (`.claude/skills/steam-publish/scripts/check_steam_build.py --strict`, read-only). CI runs it in the `steam build` job |

## When Valve approves the app

1. In the three `.vdf` files, replace the placeholder IDs: `1000` with the App ID, `1001` with the Windows depot's ID,
   `1002` with the Linux depot's ID (Steamworks > App Admin > SteamPipe > Depots). Rename nothing else.
2. In Steamworks, per depot: the Windows depot's OS is Windows, the Linux depot's is Linux + SteamOS. Add both depots
   to the Developer Comp package (Associated Packages & DLC), or you won't own what you upload.
3. Launch options (Installation > General):
   - Windows: executable `Islam Dunk.exe`
   - Linux + SteamOS: executable `islam-dunk`, arguments `--no-sandbox`. Chromium's setuid sandbox helper
     (`chrome-sandbox`) is left out of the Linux depot: Steam can't install it owned by root, and inside Steam's
     Linux runtime the app runs with `--no-sandbox`. The game page itself is still isolated (context isolation, no
     Node in the page).
4. Publish the configuration (App Admin > Publish).
5. Remove the `"Preview" "1"` line from `app_build_full.vdf` once a preview run looks right.
6. Put the App ID in `electron/steam-config.json` (`"appId": 1234560`), so the app finds Steam when started outside
   it (it then relaunches through Steam).
7. **Achievements** (Stats & Achievements > Achievements): `npm run steam:achievements`, then add one per row of
   `release/steam/achievements/achievements.csv`: API name exactly as listed, display name, description, Hidden for
   the rows with `hidden` 1, the icon `<API>.png` and the locked icon `<API>_locked.png`. Publish. (The game sends
   each achievement by its API name; the `steam-ach` test keeps every one named.)
8. **Steam Cloud** (Steam Cloud page): byte quota 10 MB, files 10. Auto-Cloud root overrides, one per OS:
   | OS | Root | Subdirectory | Pattern |
   |---|---|---|---|
   | Windows | `WinAppDataRoaming` | `Islam Dunk/saves` | `islamdunk-save.json` |
   | Linux + SteamOS | `LinuxXdgConfigHome` | `Islam Dunk/saves` | `islamdunk-save.json` |
   That's the save file the desktop app keeps (`electron/main.cjs`); its `.bak` and `.tmp` stay local. Publish.

## Testing with Steam (on your computer, before the App ID exists)

Valve's public test app (Spacewar, App ID 480) has its own achievements, so it shows the Steam connection works:
1. Steam running and signed in. `npm run build:steam`, then start the app from a terminal with
   `ISLAMDUNK_STEAM_APPID=480` (Windows PowerShell: `$env:ISLAMDUNK_STEAM_APPID=480; & ".\release\steam\full\win-unpacked\Islam Dunk.exe"`;
   Linux: `ISLAMDUNK_STEAM_APPID=480 release/steam/full/linux-unpacked/islam-dunk --no-sandbox`).
2. Steam shows you "playing Spacewar", and Shift+Tab opens the Steam overlay over the game.
3. The app's menu (press Alt) > Game shows **Steam: connected (app 480)**. Spacewar's achievements have other names,
   so the game's own unlocks are tested once the real App ID and achievements are set up: earn "From Downtown" (make
   a three) and it appears on Steam.


## Uploading (on the computer with the Steamworks SDK)

```
npm run build:steam && npm run check:steam
<sdk>/tools/ContentBuilder/builder_linux/steamcmd.sh +login <build account> +run_app_build "$PWD/steam/scripts/app_build_full.vdf" +quit
```
Use the separate build account (only Edit App Metadata and Publish App Changes), never the admin login. The build
then appears under Steamworks > Builds; set it live on a password-protected beta branch first. The default branch is
only ever set live by hand.
