// App Store purchases (docs/plans/app-store.md, step 5): checks a StoreKit 2 signed transaction (a JWS) offline.
//
// The iPhone app sends Transaction.currentEntitlement(for: the full game).jwsRepresentation. Apple signs it with
// ES256; the header's x5c holds the chain leaf -> Apple WWDR intermediate -> Apple Root CA G3. This file checks, the way
// Apple's App Store Server Library does without its online checks:
//   * the root is Apple Root CA G3 (pinned by the SHA-256 of its certificate),
//   * each certificate is signed by the next, is valid on the transaction's signedDate, and carries Apple's marker
//     extension (leaf 1.2.840.113635.100.6.11.1, intermediate 1.2.840.113635.100.6.2.1),
//   * the JWS is signed by the leaf,
//   * the transaction is this app's full game (bundleId, productId), not revoked, and from Production (or Sandbox,
//     which TestFlight uses, unless APPSTORE_SANDBOX is "0").
// No secrets and no network: Apple's API keys aren't needed for this. A refund shows up as revocationDate in the
// next transaction the phone sends; passes are short, so a refunded player loses online play within hours.
//
// Vars (wrangler.toml, defaults below): APPSTORE_BUNDLE_ID, APPSTORE_PRODUCT_ID, APPSTORE_SANDBOX ("1" allows Sandbox)

export const APPLE_ROOTS = [
  // Apple Root CA G3, https://www.apple.com/certificateauthority/AppleRootCA-G3.cer
  '63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179'
];
const BUNDLE = 'com.masaajidgames.islamdunk', PRODUCT = 'com.masaajidgames.islamdunk.fullgame';
const OID = {
  leaf: '1.2.840.113635.100.6.11.1', inter: '1.2.840.113635.100.6.2.1',
  ecdsa256: '1.2.840.10045.4.3.2', ecdsa384: '1.2.840.10045.4.3.3',
  p256: '1.2.840.10045.3.1.7', p384: '1.3.132.0.34'
};

const fromB64 = s => Uint8Array.from(atob(String(s)), c => c.charCodeAt(0));
const fromB64u = s => { const t = String(s).replace(/-/g, '+').replace(/_/g, '/'); return fromB64(t + '='.repeat((4 - t.length % 4) % 4)); };
const hex = b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');

// ---- just enough DER for X.509
function tlv(b, i) {
  const tag = b[i];
  let len = b[i + 1], h = 2;
  if (len & 0x80) { const n = len & 0x7f; if (n < 1 || n > 3) throw new Error('der'); len = 0; for (let k = 0; k < n; k++) len = len * 256 + b[i + 2 + k]; h += n; }
  if (i + h + len > b.length) throw new Error('der');
  return { tag, start: i, body: i + h, end: i + h + len };
}
function kids(b, t) { const out = []; for (let i = t.body; i < t.end;) { const c = tlv(b, i); out.push(c); i = c.end; } return out; }
function oid(b, t) {
  const v = b.subarray(t.body, t.end), parts = [Math.floor(v[0] / 40), v[0] % 40];
  for (let i = 1, n = 0; i < v.length; i++) { n = n * 128 + (v[i] & 0x7f); if (!(v[i] & 0x80)) { parts.push(n); n = 0; } }
  return parts.join('.');
}
function time(b, t) {
  const s = new TextDecoder().decode(b.subarray(t.body, t.end));
  const m = t.tag === 0x17 ? /^(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)Z$/.exec(s) : /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)Z$/.exec(s);
  if (!m) throw new Error('time');
  const y = t.tag === 0x17 ? (+m[1] < 50 ? 2000 : 1900) + +m[1] : +m[1];
  return Date.UTC(y, +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
}
export function parseCert(der) {
  const cert = tlv(der, 0), [tbs, alg, sig] = kids(der, cert);
  let f = kids(der, tbs);
  if (f[0].tag === 0xa0) f = f.slice(1);                   // version
  const [, , , validity, , spki] = f, [nb, na] = kids(der, validity);
  const [spkiAlg] = kids(der, spki), curve = oid(der, kids(der, spkiAlg)[1]);
  const exts = [], extBox = f.find(x => x.tag === 0xa3);
  if (extBox) for (const e of kids(der, kids(der, extBox)[0])) exts.push(oid(der, kids(der, e)[0]));
  const bits = der.subarray(sig.body + 1, sig.end);        // BIT STRING: skip the unused-bits byte
  return {
    tbs: der.subarray(tbs.start, tbs.end), alg: oid(der, kids(der, alg)[0]), sig: bits,
    notBefore: time(der, nb), notAfter: time(der, na), spki: der.subarray(spki.start, spki.end), curve, exts
  };
}
// an ECDSA signature in DER (SEQUENCE of two INTEGERs) -> r || s, as WebCrypto wants it
function rawSig(der, size) {
  const [r, s] = kids(der, tlv(der, 0)), out = new Uint8Array(size * 2);
  for (const [k, t] of [[0, r], [1, s]]) {
    let v = der.subarray(t.body, t.end);
    while (v.length > size && v[0] === 0) v = v.subarray(1);
    if (v.length > size) throw new Error('sig');
    out.set(v, k * size + size - v.length);
  }
  return out;
}
const CURVES = { [OID.p256]: ['P-256', 32], [OID.p384]: ['P-384', 48] };
const key = c => { const cv = CURVES[c.curve]; if (!cv) throw new Error('curve'); return crypto.subtle.importKey('spki', c.spki, { name: 'ECDSA', namedCurve: cv[0] }, false, ['verify']); };
async function signedBy(child, parent) {
  const hash = child.alg === OID.ecdsa256 ? 'SHA-256' : child.alg === OID.ecdsa384 ? 'SHA-384' : null;
  if (!hash) return false;
  return crypto.subtle.verify({ name: 'ECDSA', hash }, await key(parent), rawSig(child.sig, CURVES[parent.curve][1]), child.tbs);
}

// a StoreKit 2 JWS -> its payload, or null if it isn't genuinely Apple's
export async function verifyJws(jws, roots = APPLE_ROOTS, now = Date.now()) {
  try {
    const parts = String(jws || '').split('.');
    if (parts.length !== 3 || jws.length > 16384) return null;
    const head = JSON.parse(new TextDecoder().decode(fromB64u(parts[0])));
    if (!head || head.alg !== 'ES256' || !Array.isArray(head.x5c) || head.x5c.length !== 3) return null;
    const ders = head.x5c.map(fromB64);
    if (!roots.includes(hex(await crypto.subtle.digest('SHA-256', ders[2])))) return null;
    const [leaf, inter, root] = ders.map(parseCert);
    const p = JSON.parse(new TextDecoder().decode(fromB64u(parts[1])));
    const when = Math.min(now, +p.signedDate || now);        // the chain as it was when Apple signed
    for (const c of [leaf, inter, root]) if (when < c.notBefore || when > c.notAfter) return null;
    if (!leaf.exts.includes(OID.leaf) || !inter.exts.includes(OID.inter)) return null;
    if (!await signedBy(leaf, inter) || !await signedBy(inter, root)) return null;
    if (leaf.curve !== OID.p256) return null;
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await key(leaf), fromB64u(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
    return ok ? p : null;
  } catch (e) { return null; }
}

// STORES.appstore in pass.js: { account } or { status, error }
export async function appstoreCheck(env, body, roots = APPLE_ROOTS) {
  const jws = String(body.jws || '');
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(jws) || jws.length > 16384) return { status: 400, error: 'jws' };
  const p = await verifyJws(jws, roots);
  if (!p) return { status: 401, error: 'jws rejected' };
  const sandbox = env.APPSTORE_SANDBOX !== '0';
  if (p.bundleId !== (env.APPSTORE_BUNDLE_ID || BUNDLE)) return { status: 403, error: 'not this app' };
  if (p.productId !== (env.APPSTORE_PRODUCT_ID || PRODUCT)) return { status: 403, error: 'not owned' };
  if (p.environment !== 'Production' && !(sandbox && p.environment === 'Sandbox')) return { status: 403, error: 'environment' };
  if (p.revocationDate) return { status: 403, error: 'not owned' };
  const account = String(p.originalTransactionId || p.transactionId || '');
  if (!/^\d{1,30}$/.test(account)) return { status: 401, error: 'jws rejected' };
  return { account };
}
