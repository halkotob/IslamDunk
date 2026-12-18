# Plan: Islam Dunk on the iPhone App Store

Evaluation and plan, 17 Dec 2026, on 9.40.0. Written to sit beside [steam.md](steam.md) and reuse what it built.

## Where the game stands for iPhone

Most of the work a phone release needs is already done, because the game has played in phone browsers since the start:

| Need | State today | Gap |
|---|---|---|
| Touch controls | Done: `src/core/skill-touch.js`, the touch layout, 44 px tap areas (X1, 9.17.7), 11 px text floor | None for iPhone. iPad sizes untested |
| Fits any screen | Done: `src/core/mobile-fit.js` sets a 960-1200 wide logical canvas from the screen's shape, letterboxes the rest, pads for the notch and home bar | iPad windows can be resized from iPadOS 26 (below): the game must keep fitting as the window changes |
| One build, many editions | Done: the single-file web build plus a native bridge, `window.islamDunkNative` (`electron/preload.cjs`: `edition`, `storeBuild`, `store()`, `storage`, `steam`) | An iOS bridge that fills the same object |
| A locked edition with a "get the full game" card | Done: `src/core/demo.js` (a menu lock over the whole game) | The card has to start an in-app purchase, not open Steam |
| Saves outside the browser's storage | Done for desktop: `storage` in the bridge, atomic file, `.bak` | The same on iOS (WKWebView storage can be cleared) |
| Achievements with platform IDs | Done: Steam API names in `src/data/achievements.js`, mirrored by `src/core/steam-link.js` | Game Center IDs and a mirror |
| Owners-only online | Done for Steam: the Worker's `/pass`, `src/online/pass.js` (S5 point 4 already plans "each other store plugs in its own check") | An App Store check in the Worker |
| Gamepads | Done: the Gamepad API, which Safari/WKWebView supports (MFi, Xbox, PlayStation pads) | Check on a device |
| Performance | 60 fps on a mid-range phone is not yet met: [perf-pass.md](perf-pass.md) (screen recording pushed a recent iPhone under 45 fps) | Needed before release: reviewers and buyers play on phones |
| WebKit testing | Not done: every test runs in Chromium (Q2 in `docs/IMPROVEMENTS.md`) | Needed: the iPhone app *is* WebKit |
| Haptics | Not possible in Safari (GF2) | Possible in the app: a plus |

**Verdict:** a realistic App Store release is about **3-5 weeks of engineering**, plus Apple's waits, most of which can run in
parallel. The game itself needs no rewrite: it is wrapped in a native shell (Capacitor) that loads the bundled
single-file build, the way Electron does on desktop. The biggest risks are not code: they are App Review's rules on
**web-wrapped apps (4.2)**, **demos (2.2) and payments (3.1)**, and **iPad**. Each has a plan below.

## What Apple requires (checked 17 Dec 2026)

- **Apple Developer Program**, $99 a year. Individual: a day or two. Organization (to sell as "Masaajid Games"): a
  D-U-N-S number first, which can take one to two weeks. Start this first; nothing ships without it.
- **Xcode 26 and the iOS 26 SDK** for every upload since 28 April 2026
  ([Apple](https://developer.apple.com/news/upcoming-requirements/?id=04282026a)). Building needs macOS, but not a Mac
  on someone's desk: GitHub's macOS runners can build, sign and upload (step 7).
- **4.2 Minimum functionality:** an app that is "a repackaged website" is rejected. A full game bundled in the app
  (no remote page), with native saves, Game Center, haptics and in-app purchase, is an app; Capacitor games pass
  review regularly. Never load the GitHub Pages URL in the app.
- **2.2 Demos:** "demos and trial versions" don't belong on the App Store as separate apps. So the Steam shape (a
  demo app plus a paid app) can't be copied. The allowed shapes: a **paid app**, or a **free app with a one-time
  unlock** (non-consumable in-app purchase) where the free part is a real game, not a timer. `demo.js`'s lock is
  exactly the second shape.
- **3.1.1 In-app purchase:** anything that unlocks the game inside the app goes through Apple's purchase, with a
  **Restore Purchases** button. No links to Steam or other stores to buy.
- **2.3.10:** no mention of other platforms (Steam, Android) in the app's text or store page.
- **iPad:** an iPhone-only app still runs on iPads, and reviewers do test on iPad. From iPadOS 26 the "requires full
  screen" opt-out is deprecated and apps should handle resizable windows
  ([TN3192](https://developer.apple.com/tutorials/data/documentation/technotes/tn3192-migrating-your-app-from-the-deprecated-uirequiresfullscreen-key.md)).
  A canvas game that refits on every resize (the game already does on `resize`) handles this well.
- **Privacy:** a privacy policy URL, the App Privacy answers ("nutrition label"), and a privacy manifest
  (`PrivacyInfo.xcprivacy`) in the app. Online play uses Firebase anonymous sign-in and the relay: anonymous
  identifiers, used for app function, not tracking. No ad SDKs, so no tracking prompt.
- **Age rating** questionnaire (Apple's newer age bands). User-generated content: player and team names are seen by
  the other player online, so they need the existing name filter (`src/screens/replays.js` already filters shared
  names) and a way to leave or block. Recommend **not** the Kids category (its rules forbid external links and most
  network services).
- **Export compliance:** HTTPS and WebRTC only, which is exempt: `ITSAppUsesNonExemptEncryption = NO`.
- **Store page:** 1024 px icon, iPhone 6.9" screenshots (2868×1320 landscape) and, if iPad is listed, 13" iPad ones;
  optional 30 s app previews. `tools/steam-art.mjs` already draws store art from the game's own code.

## Decisions for the owner

| # | Question | Recommendation |
|---|---|---|
| A1 | Price model | **Free download with one "Unlock the full game" purchase**, the demo's content free (mirrors Steam's free demo + paid game in the one shape Apple allows). Alternative: paid up front (simpler, but far fewer downloads on iPhone). The price is the owner's |
| A2 | Developer account | **Organization** ("Masaajid Games" as the seller name), D-U-N-S applied for this week. Individual is faster but shows a person's name as the seller |
| A3 | Devices | **iPhone and iPad** from the first release (reviewers test iPad anyway). iPhone-only first is possible but still must not break on iPad |
| A4 | Online with Steam players | **Yes, cross-platform**, as S5 planned: the Worker gives App Store owners a pass too. The free tier has no online, as the Steam demo |
| A5 | iCloud saves | **Yes** (the Steam Cloud equivalent): the save file in iCloud. Can follow in 1.1 if time is short |
| A6 | Game Center | **Yes at launch**: achievements (the 50 already named), helps the 4.2 case. Leaderboards later |
| A7 | Mac for building and testing | Not required: GitHub Actions macOS runners build and upload; testing on real iPhones through TestFlight. A Mac (any Apple-silicon one) makes debugging the WebView much faster (Safari's Web Inspector), so worth having if available |
| A8 | Steam purchases unlocking iPhone | **No** at launch. Apple allows content bought elsewhere only if also sold in the app (3.1.3(b)); it adds an account system. Later, if wanted |

## Steps

Each step leaves the web, desktop and Steam builds working, as in the Steam plan.

### 1. The owner's accounts (start today: these are the long waits)

Apple Developer Program enrollment (A2), then in App Store Connect: the app record (bundle ID, e.g.
`com.masaajidgames.islamdunk`), the paid-apps agreement, tax and bank details (needed before any in-app purchase can
be sold or even tested in TestFlight), the non-consumable product (`com.masaajidgames.islamdunk.fullgame`), Game Center enabled, and an App Store
Connect API key for CI. A privacy policy page (can live on the locked Pages site, S9).

**Done when** the app record exists, the agreement is active, and the API key and certificates are stored as GitHub
secrets.

### 2. The iOS app shell

Capacitor (`ios/`), loading the bundled `dist/ios/index.html` (a new `--mode ios` in `vite.config.js`, like
`electron`), landscape only, status bar hidden, home indicator auto-hidden, the launch screen in the game's colours,
the icon from `icons/`. A small `islamDunkNative` shim (`src/native/ios-bridge.js` or the Capacitor side) fills the
same fields Electron's preload does: `platform: 'ios'`, `edition`, `storeBuild: 'appstore'`, `store()`, `storage`.
Audio: `AudioContext` resumed after the first touch and after calls/Siri (interruptions), and the silent switch
respected (the ambient category, what players expect from a game).

**Done when** the app builds in CI, installs from TestFlight, plays a match, survives backgrounding mid-match, a phone
call and a rotation, and the web build is byte-identical to before.

Built (17 Dec), waiting on a TestFlight build for the device checks:
- **The Xcode project** (`ios/`, Capacitor 9.2, Swift packages, no CocoaPods): bundle ID `com.masaajidgames.islamdunk`,
  iOS 16 and later, iPhone and iPad, landscape only, no status bar, the home bar hidden and edge swipes deferred
  (`App.swift`), Game Mode on (`GCSupportsGameMode`), `ITSAppUsesNonExemptEncryption` NO, a privacy manifest
  (`PrivacyInfo.xcprivacy`: no tracking; an anonymous id and gameplay for online play, app function only; file
  timestamps C617.1, UserDefaults CA92.1: the owner checks it against the App Privacy answers), a shared `App`
  scheme for CI.
- **Icon and launch screen** drawn by the game's logo code: `npm run ios:assets` (`scripts/make-ios-assets.mjs`;
  1024 px, no alpha).
- **The page:** `vite build --mode ios` → `dist/ios/` (`npm run build:ios` also runs `cap sync ios`, which needs Node
  24). The web build is byte-identical (checked by `npm run check:pages` in the ios workflow).
- **The bridge** (`ios/web-bridge.js`): `islamDunkNative` with `platform: 'ios'`, `edition: 'full'`,
  `storeBuild: ''` (step 5 sets it), `storage`. The game ships as text and starts once the save file is read (see
  step 3). `navigator.standalone` is true in the app, so no Add to Home Screen tip, sheet or note.
- **Tests:** `npm run test:ios` (`tests/ios-bridge.mjs`, a fake Capacitor file system; Chromium and `--browser webkit`).
- **Not done yet:** audio interruptions (calls, Siri) and the silent switch, checked on a device first.

### 3. Saves that can't be lost (and iCloud)

`storage` on iOS writes the same JSON file the desktop app does (Capacitor Filesystem in the app's Library folder,
temp file then rename, `.bak`), mirrored into `localStorage` at start like `electron/renderer-bridge.js`. Then iCloud
(A5): the file in the app's iCloud container, newest wins with the `.bak` kept, as the Steam Cloud review settled.
The browser-only parts of `v9173-save-safe.js` (the `persist()` request, the Add to Home Screen nudge) stay off in
the app.

**Done when** a career survives an app update, a reinstall with iCloud on, and a device move (TestFlight on two
devices), and Export/Import save still works.

The file part is built (17 Dec, with step 2): the desktop app's format and rules in `ios/web-bridge.js`
(`Library/saves/islamdunk-save.json`, 300 ms after the last change, temp file then rename, one `.bak` a session of a
good file only, a damaged one kept as `.broken` and the backup loaded, written at once when the app leaves the
screen). Tested with a fake file system: first start, a wiped web view restored from the file, the backup rules, the
background write. iCloud (A5) is still to do.

### 4. The free tier and the unlock (A1)

The demo edition becomes the iOS free tier: `demo.js` reads `edition` from the bridge, which says `'demo'` until the
unlock is owned. "Get the full game" starts the StoreKit purchase (a Capacitor in-app purchase plugin, or a small
Swift plugin on StoreKit 2); success switches the edition at once without a restart. A **Restore Purchases** row in
Settings. Text says "this device" / "your Apple account", never "this computer" or "Steam". The iOS edition drops
`window.open` store links and anything naming other platforms (2.3.10). Family Sharing on for the unlock (matches
the Steam choice for borrowers).

**Done when** a sandbox tester buys, restores on a second device, and a refunded purchase locks again on the next
start; a test checks the iOS edition contains no "Steam", "steampowered" or "Google Play" text.

**Built (17 Dec), needs a device and the owner's accounts to finish.** `ios/App/App/IslamDunkPlugin.swift` (StoreKit 2:
status, buy, restore with `AppStore.sync`, the signed transaction; `Transaction.updates` for Ask to Buy, refunds and
other devices) registered by `GameViewController.swift`. The bridge (`ios/web-bridge.js`) asks StoreKit for the
edition at start (4 s at most, then the last answer it cached), and a purchase reloads into the full game (simpler and
safer than switching in place; the save is flushed first). `src/core/demo.js` words it for iOS ("Unlock for $4.99",
"FREE", no store links); Settings → Account has Restore purchases. Product id `com.masaajidgames.islamdunk.fullgame`,
$4.99 placeholder, Family Sharing on, in `ios/App/IslamDunk.storekit` (the scheme uses it, so the Simulator and Xcode
can buy without App Store Connect). `IOS_MODEL` in the bridge is the A1/paid switch. `tests/ios-bridge.mjs` covers the
free game, buying, cancelling, owning (and StoreKit being down), Restore, and that none of the phone audit's
screens, free or full, draws Steam, Google Play, Android, Windows and the like.

### 5. Online play in the app (A4)

- Origins: add the app's origin (`capacitor://localhost`) to the Worker's `ALLOWED_ORIGINS` and to Firebase Auth's
  authorized domains.
- The pass: `POST /pass` gains `s: 'appstore'`: the app sends its StoreKit 2 signed transaction for the full game; the
  Worker checks Apple's signature chain (or asks the App Store Server API), and signs the same Ed25519 pass. The pass
  check in `src/online/pass.js` and the host/guest checks need no change; the messages name the right store
  ("Checking with the App Store...").
- WebRTC in WKWebView: works since iOS 14.3; check it doesn't trigger the Local Network permission prompt, and that a
  match handles the app going to the background (the other player sees "waiting", as a dropped tab does today).
- Names seen online: the name filter on the lobby names too, and Leave/Block in the lobby (1.2).

**Done when** an iPhone plays a Steam build (with a pass) and a second iPhone online, a free-tier copy is turned
away, and `worker/ice/test/pass.test.mjs` covers App Store passes (good, revoked, wrong product, forged).

**Built (17 Dec).** `worker/ice/src/appstore.js` checks the signed transaction offline (no Apple API key): chain to Apple
Root CA G3 pinned by fingerprint, Apple's marker extensions, each certificate signing the next, the leaf signing the
JWS; then bundle id, product id, not revoked, Production (or Sandbox for TestFlight while `APPSTORE_SANDBOX = "1"`).
The pass tag comes from the original transaction id. `/pass` now answers allowed origins with CORS, and
`capacitor://localhost` is in `ALLOWED_ORIGINS` (the app posts text/plain: no preflight). Tests:
`worker/ice/test/appstore.test.mjs` with a fake chain (good, Sandbox, revoked, wrong product and app, forged chain,
alg none, wrong key). The pinned fingerprint should be checked once against Apple's certificate download (this
environment can't reach apple.com). Owner: deploy the Worker, add `capacitor://localhost` to Firebase Auth's
authorized domains. Not yet tried: WebRTC on a device.

### 6. Native touches: Game Center, haptics, controllers

Game Center sign-in (quietly, never blocking), achievements mirrored by ID like `steam-link.js` (IDs from the API
names, a CSV for App Store Connect from `npm run steam:achievements`'s list). Haptics on dunks, blocks and buzzer
beaters behind the existing Vibration setting (GF2, finally possible on iPhone). Controllers: the pad prompts and
menus already work; check an Xbox and a PlayStation pad on a device, and the Home button not pausing the app.

**Done when** an achievement unlocks in Game Center from TestFlight, haptics fire and respect the setting, a pad plays
a full match.

**Built (17 Dec).** `src/core/ios-link.js`: quiet Game Center sign-in, every achievement mirrored by its `api` name
(the same ids as Steam; the App Store Connect list can come from `npm run steam:achievements`), earned ones re-sent at
start, Settings → Account → Game Center opens the achievements screen. Haptics (heavy on dunks, medium on blocks and
the buzzer, light on threes, success on an achievement) behind the Vibration setting, human players only. The
Game Center entitlement is in `ios/App/App/App.entitlements`. The page also carries the Lilita One font now (no
request to Google Fonts: offline it was the system font, and it's a third party for the privacy label).

### 7. Build and upload from CI

A GitHub Actions job on a macOS runner: `npm ci`, `vite build --mode ios`, `npx cap sync ios`, `xcodebuild archive`
with Xcode 26, signed with the stored certificate and profile, uploaded to TestFlight with the App Store Connect API
key (fastlane or `xcrun altool`/`notarytool` equivalents). Build number from the run number, version from
`package.json`. Runs on tags and by hand, not every push (macOS minutes cost 10× Linux).

**Done when** a tag produces a TestFlight build with no one touching a Mac.

The unsigned half is built (17 Dec): `.github/workflows/ios.yml` `xcode` job, on `macos-26` with Xcode 26: the page,
`cap sync`, a Release build for devices (unsigned, version from `package.json`, build number from the run), a Debug
build for the Simulator, then the app started on an iPhone and an iPad Simulator, still running after 25 s, with
screenshots kept as an artifact. It runs when the app's files change, by hand, and weekly. Signing and the upload
join once step 1's secrets exist.

The signed half is written (18 Dec), not yet run: `.github/workflows/testflight.yml`, by hand or on a tag
`ios-v<version>`. Xcode's cloud-managed automatic signing with an App Store Connect API key (Admin role, so it can make
the distribution certificate), `xcodebuild archive` then `-exportArchive` with `destination: upload`: no stored
certificate or profile, no fastlane. Secrets: `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`, `APPLE_TEAM_ID`; without
them it stops at once and names what's missing. "Run workflow" appears once the file is on `main`.

### 8. WebKit tests and the phone performance pass

- Q2: run `mobile`, `rb-touch` and a rollback match between Chromium and WebKit pages in Playwright's WebKit at
  iPhone size, in CI. Fix what it finds (B6, Safari's maths at frame 0, is the known suspect).
- [perf-pass.md](perf-pass.md) steps 1-2 on real iPhones through `?bench=1` inside the app: an iPhone 12/13-class
  phone must hold 60 fps in a match and the title screen; Low Power Mode (which can cap the frame rate at 30) must
  still play correctly. ProMotion phones: the game's fixed step must not run faster at 120 Hz.
- iPad: the census (`tools/screen-census.mjs`) at 4:3 iPad sizes and at a resized half-screen window: nothing off an
  edge, text readable.

**Done when** the WebKit tests pass in CI, perf-results.md has iPhone rows meeting 60 fps, and the iPad census is
clean.

Started (17 Dec): `node tests/run.mjs --browser webkit` runs the suite in Playwright's WebKit; the ios workflow's
`webkit (report)` job runs 19 of them at iPhone size (phone layout, touch, saves, the story's first chapter, seeded CPU
games, online passes) without failing the run yet, so the first runs show what Safari's engine breaks. Tests that
drive Chromium's DevTools protocol (CPU throttling, heap) can't run in WebKit. `rb-determinism` also replays a
3,600-frame match in Safari's JavaScript engine (JavaScriptCore, through bun) and compares it frame by frame with
Chromium: identical here (17 Dec). The main CI has no bun, so it skipped that half; the ios workflow's page job now
installs bun and runs it.

First WebKit report (run 50134757385, 17 Dec): **18 of 19 pass** in Safari's engine: phone layout and touch, tap
targets, text size, saves (backup, broken, full, export, old saves), the story's first chapter and a reload, the first
match, seeded CPU games, controls, mini games, and two players with online passes. **`landscape` fails:** the WebKit
page closed (crashed) while the test turned the phone upright in the middle of a match. The iPhone app is locked to
landscape, but an iPad window can be resized taller than wide, so this needs finding before release: reproduce in
WebKit, then on an iPad Simulator.
The re-run of the same commit passed 19 of 19, `landscape` included: the crash is intermittent, so it stays on
the list (it will show again in the weekly runs) rather than being written off.

First Xcode build (the same run, 17 Dec; the first attempt was cancelled by GitHub for lack of macOS arm64 runners,
the re-run took 13 minutes): **Xcode 26.6, the iOS 26.5 SDK, both builds succeeded** (Release for devices, unsigned,
version 9.40.0; Debug for the Simulator), the privacy manifest and the page are in the app, and the app was still
running 25 s after starting on an iPhone Air and an iPad mini (A17 Pro) Simulator. One warning, now fixed: "All
interface orientations must be supported unless the app requires full screen". App Store Connect refuses such an iPad
upload, and `UIRequiresFullScreen` is deprecated from iPadOS 26 (TN3192), so the iPad takes all four orientations; held
upright it shows the game's own "turn sideways" card, as in a browser. The iPhone stays landscape only.

### 9. The store kit

Screenshots at 2868×1320 (and 13" iPad) drawn from the game like the Steam art (extend `tools/steam-art.mjs` or a
sibling), a 1024 px icon (the logo, ADR 0001), the name, subtitle, keywords, description (no other platforms), the
privacy answers, the age rating, the AI disclosure in the same honest words as S7, review notes for App Review
(how to reach online play, a sandbox account, that the free tier is a full game and the unlock is the rest). Optional:
a 30 s app preview from the highlight recorder.

**Done when** the owner approves the kit and it's in `docs/app-store/`.

**Screenshots drafted (17 Dec).** `npm run ios:shots` (`tools/appstore-shots.mjs`) draws 8 screens at iPhone 6.9"
(2868×1320) and iPad 13" (2752×2064) from the iOS page as an owner sees it: a dunk with the touch controls, the
career gym, the title, team select, the story, tournament, Dunk Lab, league. Drafts go to `release/appstore/shots/`
(outside git) with a contact sheet; the owner picks. On iPad the 16:9 game sits in bars top and bottom.

### 10. TestFlight, review, release

Internal testers (no review, up to 100) from step 2 onward; an external beta (one short review) for players outside
the team. Then submit: review usually takes one to three days; plan for one rejection round and answer in the
Resolution Center. Release by hand or phased.

**Done when** the game is on the App Store.

## Order and timing

Accounts first (they gate everything), the code in parallel:

| Week | Owner | Engineering |
|---|---|---|
| 1 | Enroll (A2), D-U-N-S, decide A1-A8, privacy policy | Step 2 (shell), step 8's WebKit tests start |
| 2 | App record, agreements, tax/bank, IAP product, API key | Steps 3 and 7 (saves, CI to TestFlight); first TestFlight build |
| 3 | Plays TestFlight builds on their phones | Steps 4 and 6 (unlock, Game Center, haptics), perf fixes |
| 4 | Approves the store kit | Step 5 (online with App Store passes), step 9 |
| 5 | Submits; answers review | Fixes from review |

If the organization enrollment drags, the code reaches TestFlight on an individual account only once one exists:
it's the one wait nothing else can replace. A smaller first release is possible: steps 2-4, 7-10 with online and
iCloud in 1.1, about a week sooner.

## Risks

- **4.2 / 2.2 rejection** (web wrapper, "demo"): mitigated by bundling, native features, and calling the free part a
  free game with an unlock, not a demo. Review notes explain it.
- **Performance on older iPhones**: the open perf pass. Set the minimum iOS version (iOS 17 suggested) to cut the
  oldest devices.
- **WebKit differences in rollback**: Q2 and B6 first, before online is promised on iPhone.
- **iPad resizing**: tested by the census at odd window sizes.
- **Save loss**: the file bridge, not browser storage, from the first TestFlight build.

## Kickoff prompt

> Read `docs/plans/app-store.md` and `docs/plans/steam.md`. Start step 2: add Capacitor and an `ios` Vite mode that
> builds the single-file game for the app, and an `islamDunkNative` shim for iOS with the same fields as
> `electron/preload.cjs`. Keep the web build byte-identical. Then step 7's CI job (it can run before the Apple
> secrets exist, stopping before signing).
