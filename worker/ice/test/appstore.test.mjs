// node worker/ice/test/appstore.test.mjs: App Store passes (src/appstore.js) with a fake Apple chain (no network).
// test/appstore-chain/ was made with openssl: a P-384 root, a P-256 intermediate and leaf with Apple's marker
// extensions, and a leaf without one. leaf.p8 is that fake leaf's key, used only here to sign test transactions.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash, createPrivateKey, sign } from 'node:crypto';
import W from '../src/index.js';
import { checkPass } from '../src/pass.js';
import { APPLE_ROOTS, verifyJws, parseCert } from '../src/appstore.js';

const dir = new URL('./appstore-chain/', import.meta.url);
const der = f => Buffer.from(readFileSync(new URL(f, dir), 'utf8').replace(/-----[^-]+-----|\s/g, ''), 'base64');
const [leaf, leafNoOid, inter, root] = ['leaf.pem', 'leaf-nooid.pem', 'inter.pem', 'root.pem'].map(der);
const leafKey = createPrivateKey(readFileSync(new URL('leaf.p8', dir)));
const b64u = b => Buffer.from(b).toString('base64url');

const NOW = Date.now();
const tx = over => Object.assign({
  transactionId: '2000000123456789', originalTransactionId: '2000000123456789', bundleId: 'com.masaajidgames.islamdunk',
  productId: 'com.masaajidgames.islamdunk.fullgame', purchaseDate: NOW - 86400000, signedDate: NOW - 60000,
  type: 'Non-Consumable', inAppOwnershipType: 'PURCHASED', environment: 'Production', storefront: 'GBR'
}, over);
function jws(payload, chain = [leaf, inter, root], key = leafKey, alg = 'ES256') {
  const head = b64u(JSON.stringify({ alg, x5c: chain.map(c => c.toString('base64')) })), body = b64u(JSON.stringify(payload));
  return head + '.' + body + '.' + b64u(sign('sha256', Buffer.from(head + '.' + body), { key, dsaEncoding: 'ieee-p1363' }));
}

// the real pin is Apple Root CA G3; the test root isn't it, so nothing passes until the test trusts it
assert.equal(APPLE_ROOTS.length, 1);
assert.equal(await verifyJws(jws(tx())), null, 'an unknown root is refused');
const TEST_ROOT = createHash('sha256').update(root).digest('hex');
APPLE_ROOTS.push(TEST_ROOT);

const c = parseCert(new Uint8Array(leaf));
assert.ok(c.exts.includes('1.2.840.113635.100.6.11.1') && c.notAfter > NOW && c.notBefore <= NOW, 'parses the leaf');
assert.equal((await verifyJws(jws(tx()))).productId, 'com.masaajidgames.islamdunk.fullgame', 'a genuine transaction');

// forgeries
const good = jws(tx()), [h, p, s] = good.split('.');
assert.equal(await verifyJws(h + '.' + b64u(JSON.stringify(tx({ productId: 'x' }))) + '.' + s), null, 'a changed payload');
assert.equal(await verifyJws(jws(tx(), [leafNoOid, inter, root])), null, 'a leaf without Apple\'s marker');
assert.equal(await verifyJws(jws(tx(), [inter, leaf, root])), null, 'the chain out of order');
assert.equal(await verifyJws(jws(tx(), [leaf, inter])), null, 'a short chain');
assert.equal(await verifyJws(jws(tx(), [leaf, inter, root], leafKey, 'none')), null, 'alg none');
const { privateKey: stranger } = await import('node:crypto').then(m => m.generateKeyPairSync('ec', { namedCurve: 'P-256' }));
assert.equal(await verifyJws(jws(tx(), [leaf, inter, root], stranger)), null, 'signed by another key');
assert.equal(await verifyJws(jws(tx({ signedDate: Date.UTC(2001, 0, 1) }))), null, 'signed before the certificates were valid');
assert.equal(await verifyJws(h + '.' + p), null);
assert.equal(await verifyJws(''), null);

// /pass
const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const PUB = Buffer.from(await crypto.subtle.exportKey('raw', kp.publicKey)).toString('base64url');
const env = {
  ALLOWED_ORIGINS: 'https://halkotob.github.io,capacitor://localhost', PASS_PRIVATE_KEY: Buffer.from(await crypto.subtle.exportKey('pkcs8', kp.privateKey)).toString('base64'),
  PASS_TTL: '14400', ICE_NEEDS_PASS: '0', APPSTORE_BUNDLE_ID: 'com.masaajidgames.islamdunk', APPSTORE_PRODUCT_ID: 'com.masaajidgames.islamdunk.fullgame', APPSTORE_SANDBOX: '1'
};
let ip = 0;
const post = (body, e = env, origin = 'capacitor://localhost') => W.fetch(new Request('https://w.example/pass', {
  method: 'POST', headers: Object.assign({ 'Content-Type': 'text/plain', 'CF-Connecting-IP': '203.0.113.' + (ip++ % 250) }, origin ? { Origin: origin } : {}), body: JSON.stringify(body)
}), e);
globalThis.fetch = async () => { throw new Error('no network'); };

let r = await post({ store: 'appstore', jws: good });
assert.equal(r.status, 200);
assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'capacitor://localhost', 'the iPhone app\'s page can read it');
const pass = await checkPass((await r.json()).pass, PUB);
assert.ok(pass && pass.s === 'appstore' && /^[0-9a-f]{16}$/.test(pass.a), 'an App Store pass');
const again = await checkPass((await (await post({ store: 'appstore', jws: jws(tx({ transactionId: '2000000999999999', signedDate: NOW - 1000 })) })).json()).pass, PUB);
assert.equal(again.a, pass.a, 'the same purchase (original transaction) gets the same tag on a reinstall');

const code = async (body, e) => (await post(body, e)).status;
assert.equal(await code({ store: 'appstore', jws: jws(tx({ revocationDate: NOW - 1000, revocationReason: 0 })) }), 403, 'refunded');
assert.equal(await code({ store: 'appstore', jws: jws(tx({ productId: 'com.masaajidgames.islamdunk.other' })) }), 403, 'another product');
assert.equal(await code({ store: 'appstore', jws: jws(tx({ bundleId: 'com.example.other' })) }), 403, 'another app');
assert.equal(await code({ store: 'appstore', jws: jws(tx({ environment: 'Sandbox' })) }), 200, 'TestFlight (Sandbox) while APPSTORE_SANDBOX is 1');
assert.equal(await code({ store: 'appstore', jws: jws(tx({ environment: 'Sandbox' })) }, Object.assign({}, env, { APPSTORE_SANDBOX: '0' })), 403, 'no Sandbox once it is 0');
assert.equal(await code({ store: 'appstore', jws: jws(tx({ environment: 'Xcode' })) }), 403, 'Xcode\'s local StoreKit testing');
assert.equal(await code({ store: 'appstore', jws: jws(tx(), [leafNoOid, inter, root]) }), 401, 'a forged chain');
assert.equal(await code({ store: 'appstore', jws: 'not a jws' }), 400);
assert.equal(await code({ store: 'appstore' }), 400);
r = await post({ store: 'appstore', jws: 'x.y.z' }, env, 'https://evil.example');
assert.equal(r.headers.get('Access-Control-Allow-Origin'), null, 'other pages can\'t read the answer');
console.log('appstore ok');
