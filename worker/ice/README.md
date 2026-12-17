# Islam Dunk ICE worker

A tiny Cloudflare Worker that gives the game short-lived TURN relay credentials (about 1 hour) from Cloudflare's
TURN service. The game asks for them when a player hosts or joins a lobby (`ONLINE_ICE_URL` in
`src/online/net-diag.js`). If the Worker can't be reached in 2 seconds, the game carries on with STUN only, as
before.

The TURN key id and API token live only as Worker secrets. They are never in this repo or sent to players; players
get only the generated, expiring username and credential.

## Deploy (once)

1. Cloudflare dashboard → **Realtime → TURN Server → Create**. Name it `islamdunk`. Copy the **Turn Token ID** and
   the **API Token** (the token is shown once).
2. From this folder:

   ```sh
   cd worker/ice
   npx wrangler@latest login
   npx wrangler@latest secret put TURN_KEY_ID         # paste the Turn Token ID
   npx wrangler@latest secret put TURN_KEY_API_TOKEN  # paste the API Token
   npx wrangler@latest deploy
   ```

   `deploy` prints the Worker URL, e.g. `https://islamdunk-ice.<your-subdomain>.workers.dev`.
3. Put `https://islamdunk-ice.<your-subdomain>.workers.dev/ice` in `ONLINE_ICE_URL` in `src/online/net-diag.js`,
   then build and publish the game (`npm run publish:web`).
4. Check: `curl -H 'Origin: https://halkotob.github.io' https://islamdunk-ice.<your-subdomain>.workers.dev/ice`
   returns `{"iceServers":[...],"ttl":3600}`. Without an allowed Origin it returns 403.

If the game is served from another origin, add it to `ALLOWED_ORIGINS` in `wrangler.toml` and deploy again.

## Limits

* CORS: only the origins in `ALLOWED_ORIGINS`.
* 20 requests a minute per IP (the `ICE_LIMIT` rate-limit binding; needs wrangler 4.36 or later).
* TURN usage is billed by Cloudflare per GB relayed (the first 1,000 GB a month are free at the time of writing).
  A 2v2 match on the relay is roughly 15–30 KB/s each way.

## Online passes (owners-only online, docs/plans/steam.md S5)

`POST /pass` trades a store's proof of purchase for a **pass**: a short signed note (Ed25519, about 4 hours) that the
other player's game checks before it plays. The Steam build asks Steam for a Web API ticket (identity `islamdunk`);
the Worker checks it with Steam's partner Web API (`AuthenticateUserTicket`, then `CheckAppOwnership` for the full
game's App ID) and signs a pass. The pass names the store and a tag made from the account (an HMAC, not the Steam
id). `src/pass.js` has the details; `test/pass.test.mjs` runs it against a fake Steam.

`GET /ice` also accepts a pass in the `X-Islamdunk-Pass` header, from any origin (the desktop app's page is
`file://`). With `ICE_NEEDS_PASS = "1"` it gives TURN credentials only with a pass: set that once only owners play
online (S9, when the web page is locked).

### Turning it on (once Valve gives the App ID)

1. Make the key pair: `node worker/ice/scripts/pass-keys.mjs`. It prints two lines:
   * the private key: `npx wrangler@latest secret put PASS_PRIVATE_KEY` and paste it. Don't save it anywhere else.
   * the public key: put it in `ONLINE_PASS_KEY` in `src/online/pass.js` (it's public by design).
2. A Steamworks **publisher Web API key** (Steamworks → Users & Permissions → Manage Groups → your group → Create
   WebAPI Key): `npx wrangler@latest secret put STEAM_WEB_API_KEY`.
3. In `wrangler.toml`, set `STEAM_APP_ID` to the full game's App ID, then `npx wrangler@latest deploy`.
4. Build and upload the Steam build (`npm run build:steam`). From then on the Steam build asks for a pass when it hosts
   or joins, and only plays with other pass holders. Until `ONLINE_PASS_KEY` is set, the Steam build plays online with
   everyone, as the other builds do.

Check: `curl -X POST https://islamdunk-ice.<your-subdomain>.workers.dev/pass -d '{"store":"steam","ticket":"00"}'`
returns `{"error":"ticket"}` (400); a `503 not configured` means a secret or `STEAM_APP_ID` is missing.

### App Store passes (the iPhone app)

The iPhone app sends `{ "store": "appstore", "jws": "..." }`: StoreKit 2's signed transaction for the full-game
purchase (`com.masaajidgames.islamdunk.fullgame`). `src/appstore.js` checks it offline, with no Apple API key: the
certificate chain ends at Apple Root CA G3 (pinned), each certificate signs the next and carries Apple's marker, the
leaf signs the transaction, and the transaction is this app's full game, not refunded, from Production (or Sandbox,
which TestFlight uses, while `APPSTORE_SANDBOX = "1"`). The pass's tag comes from the original transaction id, so a
reinstall gets the same one. Nothing to set up beyond the pass key above: the bundle and product ids are in
`wrangler.toml`, and `capacitor://localhost` (the app's page) is in `ALLOWED_ORIGINS`. Once the game is out, set
`APPSTORE_SANDBOX = "0"` and deploy.

Tests: `node worker/ice/test/worker.test.mjs && node worker/ice/test/pass.test.mjs && node worker/ice/test/appstore.test.mjs`
(CI runs them in the steam job; `appstore.test.mjs` uses a fake chain in `test/appstore-chain/`).
