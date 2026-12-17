# Releasing on Steam: the checklist (docs/plans/steam.md, step 8)

Mostly the owner's clicks in Steamworks, in order. The how-to for each technical step is in `steam/README.md`
(the depots, launch options, achievements, Cloud, uploading) and `worker/ice/README.md` (owners-only online).
Valve's waits decide the dates, so start the long ones first.

## Dates to plan around

- **Store page review:** about 3 to 5 business days. Submit at least 7 business days before you want the Coming Soon
  page up.
- **Coming Soon:** the page must be public (Post as Coming Soon, a button you press after approval) for at least
  **2 weeks** before release. The clock only runs while it's public.
- **Build review:** about 3 to 5 business days, after the store page has been submitted. Plan for 7.
- **First-title wait:** 21 days between paying the app fee and releasing (Valve's rule for your first few titles).
- **Release** is a button: approved games never release themselves.
- The **demo** has its own App ID and goes through the same reviews. It can be released while the full game is still
  Coming Soon (that's how Steam Next Fest works), with it, or after it.

## 1. Accounts (once)

- [ ] Partner account approved, bank and tax info verified, the Steam Direct fee paid for the full game.
- [ ] A separate **build account** in the partner group with only Edit App Metadata and Publish App Changes To
      Steam (posting Coming Soon and releasing also need Manage pricing and discounts: keep that on the owner's
      account), with the Steam Mobile Authenticator on (setting a released game's build live asks for it). Don't change
      its email or phone in the 3 days before a release: Valve then blocks setting builds live.
- [ ] Never put the build account's password or its `config.vdf` in the repo.

## 2. The app in Steamworks (`steam/README.md`, When Valve approves the app)

- [ ] App IDs and depot IDs into `steam/scripts/*.vdf` (placeholders 1000/1001/1002, demo 2000/2001/2002).
- [ ] Depots in every package (store package and Developer Comp), launch options, Linux runtime, **Publish**.
- [ ] `electron/steam-config.json`: `appId` and `demoAppId`.
- [ ] Achievements (`npm run steam:achievements`), Steam Cloud (root, Linux override), Publish.
- [ ] Owners-only online: the pass keys, the publisher Web API key, `STEAM_APP_ID`, the Worker deployed, the public
      key in `src/online/pass.js` (`worker/ice/README.md`, Turning it on).

## 3. The store page (`docs/steam/store/`)

- [ ] Art: the capsules and library images (look A or B, `npm run steam:art`): only the art and the logo, no quotes,
      awards or taglines. 5 or more screenshots at 1920×1080 (`npm run steam:shots`, then pick), mostly gameplay, no
      concept art. A trailer (`npm run steam:trailer`; optional for review, strongly recommended).
- [ ] Text: name, short description, About This Game, the Early Access answers, tags, languages, system
      requirements (`docs/steam/store/store-page.md`).
- [ ] Features ticked only for what works in the build (Valve checks them): the list in `store-page.md`.
- [ ] **Content survey**, including the AI disclosure (`docs/steam/content-survey.md`). Some answers can't be changed
      after approval without Steam Support.
- [ ] **Price** (Pricing page): the base price, submitted for approval before release; the demo is free.
- [ ] Release date: "Coming soon" until you know it.
- [ ] Mark as ready for review. When approved: **Post as Coming Soon** (starts the 2 weeks).

## 4. The build

- [ ] On a computer with the Steamworks SDK: `npm run build:steam`, `npm run check:steam` (0 errors, each Linux depot
      "1 excluded"), then remove the `"Preview" "1"` line and upload (`steam/README.md`, Uploading).
- [ ] A **beta branch with a password** (set the password first), set the build live there, and install it through
      Steam on Windows and on a Steam Deck.
- [ ] Also on a Linux desktop if Linux is listed on the page.
- [ ] On each: it starts from Steam with no launch arguments; the Game menu says "Steam: connected (app <id>)";
      an achievement pops; Cloud syncs between the two; the overlay opens (Shift+Tab); online works between two
      owned copies; the demo's Get the full game opens the store page.
- [ ] Steam Deck: the checks in `steam/README.md` (Steam Deck). The Deck review is separate and doesn't block
      release; it publishes about a week after the build review.
- [ ] Set the build live on **default** (by hand: Steam never does it automatically), run the Game Build checklist,
      Mark as ready for review.

## 5. Release

- [ ] Both reviews approved, 2 weeks of Coming Soon, the 21-day wait over.
- [ ] Release App → Publish Now → Release Now (and the demo's own Release, when wanted).
- [ ] The same day, if decided (S9): lock the web page (`docs/plans/steam.md`, step 7). Set `ICE_NEEDS_PASS = "1"`
      in `worker/ice/wrangler.toml` only once every store build that plays online gets passes: until then it would
      take the TURN relay away from the phone (and any other store's) builds.

## Updates after release

No new review. Upload, set live on the password beta, check, then set live on default. Every release: keep Electron
on a supported line (the newest three majors get security fixes), and run `npm run test:full` and the `steam build`
CI job first.
