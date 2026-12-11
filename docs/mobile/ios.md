# Islam Dunk for iPhone (step 1 of 3: the app, no purchase, no store)

The app is the web game in Capacitor 9. The reasons are in docs/adr/0003. This page covers building it, running it in
the Simulator and on your iPhone, versions, and the checks only a Mac and a phone can do.

## What you need

- A Mac with **Xcode 26** or later. Apple requires uploads built with the iOS 26 SDK.
- **Node 24.** Capacitor 9's command-line tool refuses older versions; the game's own build and tests run on 22 or
  24.
- For your iPhone, a free Apple ID is enough in step 1. A free account signs the app for your own phone, for 7 days
  at a time.
- iPhone only, landscape, **iOS 16.0 or later** (the lowest Capacitor 9 supports).

## Build and run

```sh
npm ci
npm run ios:sync     # the web side (vite build --mode ios -> dist/ios), the version, then cap sync ios
npm run ios:open     # opens ios/App/App.xcodeproj in Xcode
```

**In Xcode:**
1. Pick a Simulator, or your iPhone on a cable, and press Run.
2. The first time on a phone, set the signing team: target **App**, then **Signing & Capabilities**, then **Team**
   (your Apple ID).
3. On the phone, trust the developer: **Settings, General, VPN & Device Management**.
4. Xcode fetches the Swift packages on the first build (Capacitor, the plugins, `ion-ios-filesystem`), so it needs
   the internet once.

**Each time the game changes:** run `npm run ios:sync` again, then Run in Xcode.

**Simulator smoke run:** `npm run ios:sim` builds for an iPhone 17 Simulator; `IOS_SIM="iPhone 16e" npm run ios:sim`
picks another. It installs the app, which then plays a Quick Play match to the end on its own. The script checks the
result, a screenshot and the app's log, and writes them to `ios/build/smoke/`. It exits 1 if the match didn't finish
or anything logged an error. It isn't part of CI, because it needs a Mac.

## Versions

- **The App Store version** is `"version"` in package.json (9.37.0), copied into Xcode's `MARKETING_VERSION`.
- **The build number** is the count of commits on the branch (`CURRENT_PROJECT_VERSION`), so every later commit's
  build is higher. Nothing to remember.
- `npm run ios:sync` runs `scripts/ios-version.mjs`, which writes both. `node scripts/ios-version.mjs --check` says
  whether they match.
- **The bundle id and app name** are in `capacitor.config.json` (`com.masaajidgames.islamdunk`, "Islam Dunk").
  Both are placeholders until the studio name is settled; change them there and in Xcode's Signing tab.

## What's where

| Path | What |
|---|---|
| `capacitor.config.json` | the id, the name, `webDir: dist/ios`, the app's origin (`server.hostname: islamdunk`, so the origin is `capacitor://islamdunk`; see Online) and the background colour #060c14 |
| `mobile/ios-bridge.js` | runs before the game: copies every `islamdunk.*` key to `Library/islamdunk/save.json` (atomic, one backup) and restores it if web storage comes back empty |
| `mobile/ios-layer.js` | runs after the game: pause and sound in the background, headphones, keep-awake, haptics, the share sheet for Export save, links into the in-app browser, the Settings rows, the performance report and the smoke run |
| `mobile/web/` | the display font and the Firebase SDK, copied into the app so nothing is fetched to start or play |
| `tools/vite-plugin-islamdunk.js` | `--mode ios`: puts the two scripts around the game and points the font and Firebase addresses at `mobile/web/` (`IOS_SWAPS`). The web and Electron builds don't change. |

**Changes to Capacitor's generated project under `ios/`** (re-check them after a Capacitor upgrade):

| File | Change |
|---|---|
| `App/App/Info.plist` | landscape left and right only, full screen, status bar hidden, arm64 |
| `App/App.xcodeproj/project.pbxproj` | iPhone only (`TARGETED_DEVICE_FAMILY = 1`), two files added, the version numbers |
| `App/App/App.swift` | `.statusBarHidden`, `.persistentSystemOverlays(.hidden)` (the home indicator fades), `.defersSystemGestures`, the dark background |
| `App/App/CapacitorView.swift` | uses `GameViewController` |
| `App/App/GameViewController.swift` (new) | landscape and the `IDNative` plugin: headphones unplugged, temperature |
| `App/App/PrivacyInfo.xcprivacy` (new) | see docs/mobile/privacy-inventory.md |
| `App/App/Base.lproj/LaunchScreen.storyboard` | a plain #060c14 screen, no image (no white flash, no studio text) |
| `App/App/Assets.xcassets/AppIcon.appiconset` | the 1024 px icon from `scripts/make-icons.mjs` (no transparency) |
| `App/App.xcodeproj/xcshareddata/xcschemes/App.xcscheme` (new) | a shared scheme, so `xcodebuild -scheme App` works |

Not committed (`ios/.gitignore`): the copied web folder (`App/App/public`), the generated config, the SPM symlinks
and `ios/build`.

## How it behaves on an iPhone

- **Offline:** the font and the Firebase code are in the app, and there's no service worker. Nothing is fetched
  until you go online.
- **Saves:** web storage as on the web, plus the file above. The file is written within a second of a change and at
  once when the app goes to the background.
  - If web storage is ever empty while the file has a career, the app puts it back, reloads once and says "Restored
    your saves from this iPhone."
  - Export save opens the share sheet (Files, AirDrop, Mail and so on); Import uses the file picker.
- **Background, a call or the app switcher:** an offline match goes to the pause menu, the sound stops and the save
  file is written. Coming back, the sound returns and you're on the pause menu, not mid-play. Online play can't stop
  for one player, so it runs on, as in a browser tab.
- **Headphones or a Bluetooth speaker gone:** the sound stops until your next tap. iOS would otherwise carry on
  through the speaker.
- **The screen** stays on in a match and the gym, and sleeps normally in menus.
- **Haptics** on a dunk, a made three at the buzzer and the buzzer. They're off with **Settings, Vibration**, the
  same setting that controls a controller's rumble (On by default).
- **Removed in the app:**
  - the Fullscreen row, its button and the F key (the app is always full screen);
  - "Add to Home Screen" (the sheet, the tip and the save note).
  - There was no Quit-the-game item to remove: Quit goes to the title, and Quit to Title stays in online and
    career.
- **Links:** links that leave the app open in the in-app browser. Invite and play-share links point at the web game
  (`https://halkotob.github.io/IslamDunk/...`), because an address inside the app opens nowhere else.

## Online from the app

The app's origin is `capacitor://islamdunk`, not the `capacitor://localhost` every Capacitor app shares.

- **The relay Worker** (`worker/ice/wrangler.toml`) allows exactly that origin, next to GitHub Pages and localhost.
  `node worker/ice/test/worker.test.mjs` checks that the shared default and look-alikes are refused.
  **Deploy the Worker once:** `cd worker/ice && npx wrangler@latest deploy`. Until then the app gets no relay and
  online falls back to STUN, as when the Worker is down.
- **Firebase:** the rules (`database.rules.json`) don't depend on the origin and are unchanged. The game signs in
  anonymously with `initializeAuth`, not `getAuth()`, which avoids the known WebView hang. **Check once in Google
  Cloud** (APIs & Services, Credentials, the Browser key): if the key is restricted to the halkotob.github.io site,
  the app will be refused. The fix is an iOS app restriction for the bundle id, not opening the key.
- G8, S2 and S3 (docs/IMPROVEMENTS.md) stay open: the Worker took one exact origin, and the database is unchanged.

## Sound and the silent switch (a recommendation, not changed)

The game's sound is Web Audio. In an app's WebView that plays in iOS's "ambient" audio category:
- the silent switch mutes it;
- music the player already has on keeps playing underneath;
- haptics still work with the switch on silent.

That's what most games do, and what Apple's guidelines expect unless sound is essential. **Recommendation: keep it.**
The other choice is the "playback" category: sound even on silent, but it stops the player's music. **Check on the
phone:** flip the switch during a match, and say if it behaves differently.

## The checks for a Mac and an iPhone

These complete step 1. Fill in the results and paste them into the PR.

### 1. Run

- [ ] `npm run ios:sim`: the smoke run passes; keep its `smoke-result.json`.
- [ ] Runs from Xcode on your iPhone: model ____, iOS ____.

### 2. Airplane mode (Control Center, before opening the app)

| Check | Result |
|---|---|
| Cold start (swipe it away, then open) | |
| A full Quick Play match | |
| Career: play a week, a match, save | |
| Local versus (pad + touch, or two pads) | |
| Settings: change three, quit, reopen: kept | |
| Quit from the app switcher, reopen: same career | |

### 3. Saves

| Check | Result |
|---|---|
| Kill from the app switcher in the middle of a career week, relaunch: same week, same record | |
| Export save: the share sheet opens with a .json; save it to Files | |
| Import that file back (Career, Save and load, Import): it reads | |

### 4. Online (after the Worker deploy), half court and 1 on 1 each, a taunt from each side

| Pairing | Round trip (Show network info) | Desyncs | Notes |
|---|---|---|---|
| App host, Safari guest | | | |
| App host, Chrome desktop guest | | | |
| Browser host, app guest | | | |
| App host, app guest (two phones) | | | |

### 5. Performance

On your iPhone, and again on the oldest one you can borrow, in a 3-minute match (Settings, Period length 1:30,
halves):
1. Connect the phone to the Mac and open Safari, then Develop, then the phone, then Islam Dunk.
2. In the console, after the match: `IDiOS.perfReport().then(r => console.log(JSON.stringify(r)))`. It gives the
   frame time p50 and p95 (in matches only, not paused), the start time and the temperature state.
3. Memory: Xcode's Debug navigator while running. Note that the page itself runs in a separate "WebContent"
   process; Instruments, Activity Monitor template, shows both.
4. Cold start: Instruments, App Launch template, or a stopwatch from tap to the title.
5. App size: the Xcode archive (Product, Archive, Distribute, Custom, Development; the App Thinning report) or
   **Settings, General, iPhone Storage**.

| Phone, iOS | p50 / p95 frame (ms) | Temperature at the end | Cold start | App size | Memory (app + WebContent) |
|---|---|---|---|---|---|
| | | | | | |
| | | | | | |

### 6. Look

- [ ] An SE-size phone (iPhone SE or the 16e) and a Pro Max-size phone, both ways round: nothing under the notch
  or the Dynamic Island, and the controls clear of the rounded corners.
- [ ] Start: the dark launch screen, then the game, with no white flash.
- [ ] The status bar never shows, and the home indicator fades after a moment.

## What step 2 needs (its own brief)

- An Apple Developer Program membership ($99 a year): a person or a company. The seller name shown on the store comes
  from it.
- The final bundle id and app name, then App Store Connect: the app record and a TestFlight group.
- Distribution signing (Xcode's automatic signing with the paid team) and `ITSAppUsesNonExemptEncryption` in
  Info.plist (the game uses only standard HTTPS and WebRTC encryption).
- The $3.99 unlock: StoreKit through a purchase plugin, restore purchases, and what the free part includes.
- Step 3 then needs the privacy policy, built from docs/mobile/privacy-inventory.md.
