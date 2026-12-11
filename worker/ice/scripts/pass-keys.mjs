// node worker/ice/scripts/pass-keys.mjs: makes the Ed25519 key pair for online passes (src/pass.js).
// Prints the private key (for `wrangler secret put PASS_PRIVATE_KEY`, then forget it: never commit or share it)
// and the public key (for ONLINE_PASS_KEY in src/online/pass.js, which is public by design).
const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const b64 = b => Buffer.from(b).toString('base64');
const pub = Buffer.from(await crypto.subtle.exportKey('raw', publicKey)).toString('base64url');
console.log('PASS_PRIVATE_KEY (secret, paste into `npx wrangler@latest secret put PASS_PRIVATE_KEY`):\n' + b64(await crypto.subtle.exportKey('pkcs8', privateKey)));
console.log('\nONLINE_PASS_KEY (public, paste into src/online/pass.js):\n' + pub);
