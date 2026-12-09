# Steam

What Steam needs from this repo (docs/plans/steam.md). No logins, passwords or Steam Guard files are ever kept here.

| Path | What |
|---|---|
| `scripts/build-steam.mjs` (`npm run build:steam`) | The unpacked app folders Steam installs: `release/steam/full/win-unpacked/` and `release/steam/full/linux-unpacked/` |
| `steam/scripts/app_build_full.vdf` | The SteamPipe app script: the full game, two depots (Windows, Linux) |
| `steam/scripts/depot_build_full_*.vdf` | One depot script per OS |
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

## Uploading (on the computer with the Steamworks SDK)

```
npm run build:steam && npm run check:steam
<sdk>/tools/ContentBuilder/builder_linux/steamcmd.sh +login <build account> +run_app_build "$PWD/steam/scripts/app_build_full.vdf" +quit
```
Use the separate build account (only Edit App Metadata and Publish App Changes), never the admin login. The build
then appears under Steamworks > Builds; set it live on a password-protected beta branch first. The default branch is
only ever set live by hand.
