// Online passes (docs/plans/steam.md, S5): proof that a player owns the full game, signed by this Worker.
//
//   POST /pass  { store: 'steam', ticket: '<hex>' }  ->  200 { pass, exp }
//
// A pass is  base64url(JSON payload) "." base64url(Ed25519 signature of the payload part), the payload being
//   { v: 1, s: 'steam', a: '<account tag>', exp: <unix s>, iat: <unix s> }
// `a` is an HMAC of the store's account id (not the id itself: passes travel through the lobby, where the other
// player can read them). The game checks the signature with the public key in src/online/pass.js; it never sees
// the private key.
//
// Steam: the desktop app asks Steam for a Web API ticket (identity "islamdunk"); this Worker checks it with Steam's
// partner Web API (ISteamUserAuth/AuthenticateUserTicket) and that the account has the full game
// (ISteamUser/CheckAppOwnership). Other stores add their own check in STORES.
//
// Secrets (wrangler secret put, never in the repo):
//   PASS_PRIVATE_KEY     the Ed25519 private key, PKCS#8 base64 (node worker/ice/scripts/pass-keys.mjs makes a pair)
//   STEAM_WEB_API_KEY    a Steamworks publisher Web API key (Steamworks > Users & Permissions > Manage Groups)
// Vars (wrangler.toml): STEAM_APP_ID (the full game's App ID), PASS_TTL (seconds, default 14400 = 4 h)

export const IDENTITY = 'islamdunk';
export const SLACK = 5 * 60000;                          // clocks disagree: a pass is good for 5 minutes past its expiry
const STEAM = 'https://partner.steam-api.com';

export const b64u = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function unb64u(s) {
  const t = String(s).replace(/-/g, '+').replace(/_/g, '/'), b = atob(t + '='.repeat((4 - t.length % 4) % 4));
  return Uint8Array.from(b, c => c.charCodeAt(0));
}
const unb64 = s => Uint8Array.from(atob(String(s).trim()), c => c.charCodeAt(0));
const enc = s => new TextEncoder().encode(s);

const keys = new Map();                                    // secret text -> { sign, hmac }
async function keyset(env) {
  const raw = env.PASS_PRIVATE_KEY;
  if (!raw) return null;
  if (!keys.has(raw)) try {
    const der = unb64(raw), sign = await crypto.subtle.importKey('pkcs8', der, { name: 'Ed25519' }, true, ['sign']);
    keys.set(raw, {
      sign, pub: (await crypto.subtle.exportKey('jwk', sign)).x,                // the public key (raw, base64url), as the game has it
      hmac: await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', der), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    });
  } catch (e) { return null; }                             // a malformed secret: as if not configured (never a crash)
  return keys.get(raw);
}

export async function publicKey(env) { const k = await keyset(env); return k ? k.pub : null; }

export async function makePass(env, store, account, now = Date.now()) {
  const k = await keyset(env);
  if (!k) return null;
  const ttl = Math.max(600, Math.min(86400, +env.PASS_TTL || 14400)), iat = Math.floor(now / 1000);
  const tag = Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', k.hmac, enc(store + ':' + account))).slice(0, 8), b => b.toString(16).padStart(2, '0')).join('');
  const body = b64u(enc(JSON.stringify({ v: 1, s: store, a: tag, exp: iat + ttl, iat })));
  const sig = b64u(await crypto.subtle.sign({ name: 'Ed25519' }, k.sign, enc(body)));
  return { pass: body + '.' + sig, exp: iat + ttl };
}

// the same check the game makes (src/online/pass.js); publicKey is raw, base64url. Returns the payload or null.
export async function checkPass(pass, publicKey, now = Date.now()) {
  try {
    const [body, sig, extra] = String(pass || '').split('.');
    if (!body || !sig || extra !== undefined || pass.length > 400) return null;
    const key = await crypto.subtle.importKey('raw', unb64u(publicKey), { name: 'Ed25519' }, false, ['verify']);
    if (!await crypto.subtle.verify({ name: 'Ed25519' }, key, unb64u(sig), enc(body))) return null;
    const p = JSON.parse(new TextDecoder().decode(unb64u(body)));
    return p && p.v === 1 && typeof p.s === 'string' && p.exp * 1000 > now - SLACK ? p : null;
  } catch (e) { return null; }
}

// ---- the stores' checks: resolve { account } or { status, error }
async function steamGet(path, q) {
  const r = await fetch(`${STEAM}${path}?${new URLSearchParams(q)}`, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw Object.assign(new Error('steam ' + r.status), { status: r.status === 403 ? 503 : 502 });
  return r.json();
}
export const STORES = {
  async steam(env, body) {
    const ticket = String(body.ticket || '');
    if (!/^[0-9a-fA-F]{16,4096}$/.test(ticket)) return { status: 400, error: 'ticket' };
    if (!env.STEAM_WEB_API_KEY || !+env.STEAM_APP_ID) return { status: 503, error: 'not configured' };
    const key = env.STEAM_WEB_API_KEY, appid = String(+env.STEAM_APP_ID);
    const a = await steamGet('/ISteamUserAuth/AuthenticateUserTicket/v1/', { key, appid, ticket, identity: IDENTITY });
    const p = a && a.response && a.response.params;
    if (!p || p.result !== 'OK' || !/^\d{17}$/.test(String(p.steamid))) return { status: 401, error: 'ticket rejected' };
    if (p.publisherbanned) return { status: 403, error: 'banned' };
    const o = await steamGet('/ISteamUser/CheckAppOwnership/v4/', { key, appid, steamid: String(p.steamid) });
    const own = o && o.appownership;
    if (!own || own.ownsapp !== true) return { status: 403, error: 'not owned' };
    return { account: String(p.steamid) };
  }
};

// the body, at most `max` bytes, whatever Content-Length says (a streamed body has none)
async function readCapped(request, max) {
  if (+(request.headers.get('Content-Length') || 0) > max) throw new Error('big');
  if (!request.body) return '';
  const rd = request.body.getReader(), parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) { try { await rd.cancel(); } catch (e) {} throw new Error('big'); }
    parts.push(value);
  }
  const all = new Uint8Array(n); let o = 0; for (const p of parts) { all.set(p, o); o += p.byteLength; }
  return new TextDecoder().decode(all);
}

export async function handlePass(request, env, json) {
  if (request.method !== 'POST') return json(405, { error: 'method' });
  let text;
  try { text = await readCapped(request, 8192); } catch (e) { return json(413, { error: 'too big' }); }
  let body;
  try { body = JSON.parse(text); } catch (e) { return json(400, { error: 'json' }); }
  const check = body && Object.prototype.hasOwnProperty.call(STORES, body.store) ? STORES[body.store] : null;
  if (!check) return json(400, { error: 'store' });
  if (!env.PASS_PRIVATE_KEY) return json(503, { error: 'not configured' });
  let r;
  try { r = await check(env, body); } catch (e) { return json(e.status || 502, { error: 'upstream' }); }
  if (!r.account) return json(r.status || 403, { error: r.error || 'refused' });
  const out = await makePass(env, body.store, r.account);
  return out ? json(200, Object.assign(out, { now: Math.floor(Date.now() / 1000) })) : json(503, { error: 'not configured' });   // (now: the game corrects its clock by it)
}
