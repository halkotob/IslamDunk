// node worker/ice/test/pass.test.mjs: /pass and pass-aware /ice with a fake Steam Web API (no network, no secrets)
import assert from 'node:assert/strict';
import W from '../src/index.js';
import { checkPass, publicKey, makePass, IDENTITY } from '../src/pass.js';

const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const PRIV = Buffer.from(await crypto.subtle.exportKey('pkcs8', kp.privateKey)).toString('base64');
const PUB = Buffer.from(await crypto.subtle.exportKey('raw', kp.publicKey)).toString('base64url');
const env = { ALLOWED_ORIGINS: 'https://halkotob.github.io', TURN_KEY_ID: 'kid', TURN_KEY_API_TOKEN: 'tok', PASS_PRIVATE_KEY: PRIV, STEAM_WEB_API_KEY: 'pubkey', STEAM_APP_ID: '1000', PASS_TTL: '14400', ICE_NEEDS_PASS: '0' };
let ip = 0;
const post = (body, e = env) => W.fetch(new Request('https://w.example/pass', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.' + (ip++ % 250) }, body: typeof body === 'string' ? body : JSON.stringify(body) }), e);

// the fake Steam: ticket "aa..." is a player who owns the game, "bb..." one who doesn't, "cc..." a bad ticket
const OWNER = '76561190000000001', OTHER = '76561190000000002';
const calls = [];
globalThis.fetch = async (u, init) => {
  const url = new URL(typeof u === 'string' ? u : u.url), q = url.searchParams;
  calls.push(url.pathname + ' ' + q.toString());
  const j = b => new Response(JSON.stringify(b), { status: 200 });
  if (url.host === 'rtc.live.cloudflare.com') return new Response(JSON.stringify({ iceServers: [{ urls: ['turn:turn.cloudflare.com:3478?transport=udp'], username: 'u', credential: 'c' }] }), { status: 201 });
  assert.equal(url.host, 'partner.steam-api.com');
  assert.equal(q.get('key'), 'pubkey'); assert.equal(q.get('appid'), '1000');
  if (url.pathname === '/ISteamUserAuth/AuthenticateUserTicket/v1/') {
    assert.equal(q.get('identity'), IDENTITY);
    const t = q.get('ticket');
    if (t.startsWith('aa')) return j({ response: { params: { result: 'OK', steamid: OWNER, ownersteamid: OWNER, vacbanned: false, publisherbanned: false } } });
    if (t.startsWith('bb')) return j({ response: { params: { result: 'OK', steamid: OTHER, ownersteamid: OTHER, vacbanned: false, publisherbanned: false } } });
    if (t.startsWith('dd')) return j({ response: { params: { result: 'OK', steamid: OWNER, ownersteamid: OWNER, vacbanned: false, publisherbanned: true } } });
    if (t.startsWith('ee')) return new Response('down', { status: 500 });
    return j({ response: { error: { errorcode: 101, errordesc: 'Invalid ticket' } } });
  }
  if (url.pathname === '/ISteamUser/CheckAppOwnership/v4/') return j({ appownership: { ownsapp: q.get('steamid') === OWNER, permanent: false, result: 'OK' } });
  return new Response('?', { status: 404 });
};

// an owner gets a pass that checks out with the public key, and doesn't carry the Steam id
let r = await post({ store: 'steam', ticket: 'aa'.repeat(60) });
assert.equal(r.status, 200);
const b = await r.json();
assert.equal(await publicKey(env), PUB, 'the public key comes from the private one');
const p = await checkPass(b.pass, PUB);
assert.ok(p && p.v === 1 && p.s === 'steam' && /^[0-9a-f]{16}$/.test(p.a), 'a valid pass');
assert.ok(Math.abs(p.exp - (Date.now() / 1000 + 14400)) < 5 && b.exp === p.exp, 'expires in 4 hours');
assert.ok(!b.pass.includes(OWNER) && !Buffer.from(b.pass.split('.')[0], 'base64url').toString().includes(OWNER), 'no Steam id in the pass');
const again = await (await post({ store: 'steam', ticket: 'aa'.repeat(61) })).json();
assert.equal((await checkPass(again.pass, PUB)).a, p.a, 'the same account gets the same tag');
// refusals
assert.equal((await post({ store: 'steam', ticket: 'bb'.repeat(60) })).status, 403, 'does not own the game');
assert.equal((await post({ store: 'steam', ticket: 'cc'.repeat(60) })).status, 401, 'a bad ticket');
assert.equal((await post({ store: 'steam', ticket: 'dd'.repeat(60) })).status, 403, 'banned by the publisher');
assert.equal((await post({ store: 'steam', ticket: 'ee'.repeat(60) })).status, 502, 'Steam is down');
assert.equal((await post({ store: 'steam', ticket: 'not hex' })).status, 400);
assert.equal((await post({ store: 'itch', ticket: 'aa'.repeat(60) })).status, 400, 'a store with no check yet');
assert.equal((await post({ store: 'constructor', ticket: 'aa' })).status, 400, 'no prototype lookups');
assert.equal((await post('{nope')).status, 400);
assert.equal((await W.fetch(new Request('https://w.example/pass'), env)).status, 405);
assert.equal((await post({ store: 'steam', ticket: 'aa'.repeat(60) }, Object.assign({}, env, { STEAM_WEB_API_KEY: '' }))).status, 503, 'no publisher key');
assert.equal((await post({ store: 'steam', ticket: 'aa'.repeat(60) }, Object.assign({}, env, { PASS_PRIVATE_KEY: '' }))).status, 503, 'no signing key');
// forged, tampered and expired passes fail
const other = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
assert.equal(await checkPass(b.pass, Buffer.from(await crypto.subtle.exportKey('raw', other.publicKey)).toString('base64url')), null, 'another key');
const [body, sig] = b.pass.split('.');
const fake = Buffer.from(JSON.stringify(Object.assign({}, p, { exp: p.exp + 99999 }))).toString('base64url');
assert.equal(await checkPass(fake + '.' + sig, PUB), null, 'a changed payload');
assert.equal(await checkPass(body + '.' + sig + '.x', PUB), null);
assert.equal(await checkPass('', PUB), null);
const old = await makePass(env, 'steam', OWNER, Date.now() - 20000 * 1000);
assert.equal(await checkPass(old.pass, PUB), null, 'an expired pass');

// /ice: a pass lets any origin in (the desktop app's file:// page sends Origin "null"); without one, the origin list
const ice = (origin, pass, e = env, method = 'GET', extra = {}) => W.fetch(new Request('https://w.example/ice', { method, headers: Object.assign({ 'CF-Connecting-IP': '198.51.100.' + (ip++ % 250) }, origin ? { Origin: origin } : {}, pass ? { 'X-Islamdunk-Pass': pass } : {}, extra) }), e);
r = await ice('null', b.pass); assert.equal(r.status, 200); assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'null');
assert.equal((await ice('null', null)).status, 403, 'no pass, not an allowed origin');
assert.equal((await ice('null', fake + '.' + sig)).status, 403, 'a forged pass');
assert.equal((await ice('https://halkotob.github.io', null)).status, 200, 'the web page still gets TURN while ICE_NEEDS_PASS is 0');
const strict = Object.assign({}, env, { ICE_NEEDS_PASS: '1' });
assert.equal((await ice('https://halkotob.github.io', null, strict)).status, 403, 'TURN only with a pass');
assert.equal((await ice('https://halkotob.github.io', b.pass, strict)).status, 200);
r = await ice('null', null, env, 'OPTIONS', { 'Access-Control-Request-Headers': 'x-islamdunk-pass' });
assert.equal(r.status, 204); assert.match(r.headers.get('Access-Control-Allow-Headers'), /X-Islamdunk-Pass/i);
assert.equal((await ice('https://evil.example', null, env, 'OPTIONS')).status, 403, 'a plain preflight from elsewhere');
// review fixes: a streamed body with no Content-Length is capped; a malformed key is "not configured", never a crash;
// the reply carries the Worker's clock; a pass is good for 5 minutes past its expiry (clocks disagree)
{
  const big = new ReadableStream({ start(c) { for (let i = 0; i < 100; i++) c.enqueue(new Uint8Array(1024).fill(32)); c.close(); } });
  const r1 = await W.fetch(new Request('https://w.example/pass', { method: 'POST', body: big, duplex: 'half', headers: { 'CF-Connecting-IP': '192.0.2.250' } }), env);
  assert.equal(r1.status, 413, 'a streamed 100 KB body');
  const badKey = Object.assign({}, env, { PASS_PRIVATE_KEY: 'bm90IGEga2V5' });
  assert.equal((await post({ store: 'steam', ticket: 'aa'.repeat(60) }, badKey)).status, 503, 'a malformed key');
  assert.equal((await ice('https://halkotob.github.io', b.pass, badKey)).status, 200, 'TURN still works with a malformed key');
  assert.ok(Math.abs(b.now - Date.now() / 1000) < 5, 'the reply has the clock');
  const justOld = await makePass(env, 'steam', OWNER, Date.now() - 14400e3 - 60e3);
  assert.ok(await checkPass(justOld.pass, PUB), 'a minute past expiry still checks');
}
console.log('pass ok (' + calls.filter(c => c.includes('Steam')).length + ' Steam calls)');
