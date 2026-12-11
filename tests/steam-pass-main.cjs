// node tests/steam-pass-main.cjs: the desktop app's online pass (electron/steam.cjs steamPass) with a fake Steam client
// and a fake Worker. No Electron, no Steam, no network.
const assert = require('node:assert/strict');
const path = require('node:path');
const m = require(path.join(__dirname, '..', 'electron', 'steam.cjs')), S = m.Steam;
(async () => {
  process.env.ISLAMDUNK_PASS_URL = 'https://w.example/pass';
  assert.equal((await m.steamPass()).error, 'steam-off', 'Steam off: no pass');
  let cancelled = 0;
  const posts = [];
  S.on = true;
  S.client = { auth: { getAuthTicketForWebApi: async id => { assert.equal(id, 'islamdunk'); return { getBytes: () => Buffer.from([0xab, 0xcd]), cancel: () => cancelled++ }; } } };
  const ok = async (u, init) => { assert.equal(u, 'https://w.example/pass'); posts.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ pass: 'x.y', exp: Date.now() / 1000 + 14400 }) }; };
  const [a, b] = await Promise.all([m.steamPass(ok), m.steamPass(ok)]);
  assert.equal(a.pass, 'x.y'); assert.equal(b.pass, 'x.y');
  assert.equal(posts.length, 1, 'two asks at once share one ticket');
  assert.deepEqual(posts[0], { store: 'steam', ticket: 'abcd' });
  assert.equal(cancelled, 1, 'the ticket is cancelled after use');
  assert.equal((await m.steamPass(ok)).pass, 'x.y'); assert.equal(posts.length, 1, 'kept until near its expiry');
  assert.equal((await m.steamPass(ok, Date.now() + 4 * 3600e3 - 60e3)).pass, 'x.y'); assert.equal(posts.length, 2, 'renewed 15 minutes before it expires');
  S.pass = null;
  assert.equal((await m.steamPass(async () => ({ ok: false, status: 403, json: async () => ({ error: 'not owned' }) }))).error, 'not-owned');
  assert.equal((await m.steamPass(async () => ({ ok: false, status: 401, json: async () => ({}) }))).error, 'ticket');
  assert.equal((await m.steamPass(async () => { throw new Error('offline'); })).error, 'network');
  assert.equal((await m.steamPass(async () => ({ ok: true, status: 200, json: async () => ({ pass: 5 }) }))).error, 'server 200', 'a bad reply');
  S.edition = 'demo'; assert.equal((await m.steamPass(ok)).error, 'demo', 'the demo never asks'); S.edition = 'full';
  process.env.ISLAMDUNK_PASS_URL = 'http://w.example/pass'; assert.equal((await m.steamPass(ok)).error, 'no-url', 'https only');
  console.log('steam pass (main process) ok');
})().catch(e => { console.error(e); process.exit(1); });
