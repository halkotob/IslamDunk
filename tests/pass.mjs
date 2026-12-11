// Owners-only online (docs/plans/steam.md step 4; src/online/pass.js; tests/run.mjs registers it):
//   online-pass  two tabs in a loopback lobby, each set up as a store build (asks for passes) or as the web page.
//                Passes are signed in Node with a test key by the Worker's own code (worker/ice/src/pass.js).
//                Two builds with passes play a game; a guest without a pass, or with a forged or expired one, is
//                turned away with the "only for players who own" message; a store build won't join a host without a
//                pass; no pass from the store (not owned, Steam off) stops hosting on a screen that says why; the pass
//                goes to the TURN Worker; and with no public key set, store builds play with everyone, as before.
import { makePass } from '../worker/ice/src/pass.js';
const sleep = ms => new Promise(r => setTimeout(r, ms));

export function passTests({ newContext }) {
  const T = {};
  T['online-pass'] = async ({ browser, base }) => {
    const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
    const env = { PASS_PRIVATE_KEY: Buffer.from(await crypto.subtle.exportKey('pkcs8', kp.privateKey)).toString('base64') };
    const KEY = Buffer.from(await crypto.subtle.exportKey('raw', kp.publicKey)).toString('base64url');
    const other = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
    const forged = await makePass({ PASS_PRIVATE_KEY: Buffer.from(await crypto.subtle.exportKey('pkcs8', other.privateKey)).toString('base64') }, 'steam', '76561190000000009');
    const good = n => makePass(env, 'steam', '7656119000000000' + n);
    const expired = await makePass(env, 'steam', '76561190000000008', Date.now() - 5 * 3600e3);
    const errs = [], detail = [];
    let ok = true, room = 0;
    // kind: { key, need, src } -> one tab
    const tab = async (ctx, r, kind, tag) => {
      const p = await ctx.newPage();
      p.on('pageerror', e => errs.push(`${tag}: ${e.message}`));
      const init = `window.ISLAMDUNK_PASS_KEY = ${JSON.stringify(kind.key == null ? KEY : kind.key)};` + (kind.need ? 'window.ISLAMDUNK_PASS_NEED = 1;' : '') +
        (kind.src ? `window.__srcCalls = 0; window.ISLAMDUNK_PASS_SOURCE = () => new Promise(res => { window.__srcCalls++; setTimeout(() => res(${JSON.stringify(kind.src)}), 150); });` : '') + (kind.init || '');
      await p.addInitScript(init);
      await p.goto(`${base}/?net=loop&lat=10&room=pass${r}&nowelcome=1&ice=https://ice.test/ok`);
      await p.waitForFunction(() => typeof Net !== 'undefined' && Net.avail === 'yes', null, { timeout: 15000 });
      return p;
    };
    const pair = async (hk, gk) => {
      const ctx = await newContext(browser), r = room++, seen = [];
      await ctx.route(/^https:\/\/ice\.test\//, rt => { seen.push(rt.request().headers()['x-islamdunk-pass'] || ''); return rt.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify({ iceServers: [], ttl: 3600 }) }); });
      const H = await tab(ctx, r, hk, 'host'), G = await tab(ctx, r, gk, 'guest');
      await H.evaluate(() => Lobby.open());
      await H.waitForFunction(() => Net.role === 'host' && Net.code, null, { timeout: 5000 }).catch(() => {});
      const code = await H.evaluate(() => Net.code);
      await G.evaluate(c => Lobby.join(c), code);
      return { ctx, H, G, code, seen };
    };
    const state = async ({ H, G }) => ({
      host: await H.evaluate(() => ({ screen: Game.screen, role: Net.role, guest: !!Net.guestPeer, need: Pass.need(), pass: Pass.state })),
      guest: await G.evaluate(() => ({ screen: Game.screen, role: Net.role, status: Net.status, in: Lobby.isIn ? Lobby.isIn() : null, need: Pass.need(), pass: Pass.state, why: Pass.why, msg: Pass.message(Net.status) }))
    });
    const check = (name, cond, s) => { if (!cond) ok = false; detail.push(`${cond ? 'ok  ' : 'FAIL'} ${name}: ${JSON.stringify(s)}`); };
    const STEAM = async n => ({ need: 1, src: await good(n) });
    const WEB = {};

    // 1. two store builds with passes: in the lobby, then a game
    let P = await pair(await STEAM(1), await STEAM(2));
    await P.G.waitForFunction(() => Lobby.isIn(), null, { timeout: 15000 }).catch(() => {});
    let s = await state(P);
    check('two passes meet in the lobby', s.host.guest && s.guest.in && s.guest.screen === 'gym' && s.host.pass === 'ok' && s.guest.pass === 'ok', s);
    await P.H.evaluate(() => { const o = Lobby.opts(); o.game = 'vs'; Net.mode = 'vs'; Lobby.changed(); });
    await P.G.evaluate(() => Lobby.setReady(1)); await sleep(900);
    await P.H.evaluate(() => Lobby.start());
    await P.G.waitForFunction(() => Game.screen === 'netplay' && M.players && M.players.length > 2, null, { timeout: 15000 }).catch(() => {});
    s = await state(P);
    const pres = await P.H.evaluate(() => { const me = Net.peers().find(p => p.sameTab); return { ps: !!(me && me.presence.ps), rq: me && me.presence.rq }; });
    check('and play a game', s.guest.screen === 'netplay' && s.host.screen === 'play' && pres.ps && pres.rq === 1, Object.assign({}, s, pres));
    // a pass running out mid-game (both clocks jump 5 hours): nobody is dropped; a renewal then gives a new pass
    await Promise.all([P.H, P.G].map(t => t.evaluate(() => { Pass.skew += 5 * 3600e3; })));
    await sleep(2500);
    s = await state(P);
    check('passes running out mid-game drop nobody', s.guest.screen === 'netplay' && s.host.guest, s);
    const ren = await P.G.evaluate(async () => { Pass.skew = 0; const old = Pass.mine.pass; Pass.mine.exp = Date.now() / 1000 + 20 * 60; Pass.tried = 0; const n0 = window.__srcCalls;
      await new Promise(r => setTimeout(r, 1500)); const me = Net.peers().find(p => p.sameTab); return { asked: window.__srcCalls - n0, have: Pass.have(), published: me.presence.ps === Pass.mine.pass }; });
    check('a pass near its end is renewed and published', ren.asked === 1 && ren.have && ren.published, ren);
    check('the pass goes to the TURN Worker', P.seen.length >= 1 && P.seen.every(h => h.split('.').length === 2), P.seen.map(h => h.slice(0, 12)));
    await P.ctx.close();

    // 1b. a guest whose clock is 5 hours fast: the Worker's clock (now in the reply) puts it right
    {
      const src = Object.assign({}, await good(7), { now: Math.floor(Date.now() / 1000) });
      P = await pair(await STEAM(8), { need: 1, src, init: 'Date.now = (n => () => n() + 5 * 3600e3)(Date.now.bind(Date));' });
      await P.G.waitForFunction(() => Lobby.isIn(), null, { timeout: 15000 }).catch(() => {});
      s = await state(P);
      check('a guest with a clock 5 hours fast still plays', s.guest.in && s.host.guest && s.guest.pass === 'ok', s);
      await P.ctx.close();
    }

    // 2. a store build hosts; the web page (no pass) is turned away, saying why
    P = await pair(await STEAM(3), WEB);
    await P.G.waitForFunction(() => Net.status === 'needpass', null, { timeout: 8000 }).catch(() => {});
    s = await state(P);
    check('a guest without a pass is turned away', !s.host.guest && s.guest.status === 'needpass' && s.guest.screen === 'netwait' && !s.guest.role && /only for players who own/.test(s.guest.msg), s);
    await P.G.keyboard.press('Enter'); await sleep(300);
    check('and its OK goes to the title', await P.G.evaluate(() => Game.screen === 'title'), await P.G.evaluate(() => Game.screen));
    await P.ctx.close();

    // 3. forged and expired passes: turned away the same way
    for (const [name, bad] of [['forged', forged], ['expired', expired]]) {
      P = await pair(await STEAM(4), { need: 1, src: bad });
      await sleep(1500);
      s = await state(P);
      check(`a ${name} pass doesn't get in`, !s.host.guest && !s.guest.in && (s.guest.status === 'needpass' || (s.guest.status === 'mypass' && s.guest.why === 'bad-pass')), s);
      // a guest that skips its own check (a modified client) still meets the host's
      await P.G.evaluate(p => { Pass.mine = { pass: p.pass, exp: Date.now() / 1000 + 3600 }; Pass.state = 'ok'; Game.screen = 'title'; Net.status = ''; }, bad);
      await P.G.evaluate(c => Lobby.join(c), P.code);
      await P.G.waitForFunction(() => Net.status === 'needpass', null, { timeout: 8000 }).catch(() => {});
      s = await state(P);
      check(`  and the host turns it away (${name})`, !s.host.guest && s.guest.status === 'needpass', s);
      await P.ctx.close();
    }

    // 4. a store build won't join a host without a pass (the web page)
    P = await pair(WEB, await STEAM(5));
    await P.G.waitForFunction(() => Net.status === 'hostpass', null, { timeout: 8000 }).catch(() => {});
    s = await state(P);
    check('a store build leaves a host without a pass', s.guest.status === 'hostpass' && !s.guest.role && /no online pass/.test(s.guest.msg), s);
    await sleep(600);
    check('  and the host sees nobody', !(await P.H.evaluate(() => Lobby.isIn ? Net.peers().some(p => !p.sameTab && p.presence && p.presence.role === 'guest') : false)), '');
    await P.ctx.close();

    // 5. no pass from the store: hosting stops on a screen that says why, and Enter tries again
    {
      const ctx = await newContext(browser), r = room++;
      await ctx.route(/^https:\/\/ice\.test\//, rt => rt.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: '{"iceServers":[],"ttl":3600}' }));
      for (const [why, re] of [['not-owned', /doesn't own/], ['steam-off', /Start Islam Dunk from Steam/]]) {
        const H = await tab(ctx, r + why, { need: 1, src: { error: why } }, 'nopass');
        await H.evaluate(() => Lobby.open()); await sleep(500);
        const t = await H.evaluate(() => ({ screen: Game.screen, status: Net.status, role: Net.role, why: Pass.why, msg: Pass.message('mypass') }));
        check(`no pass (${why}) stops hosting`, t.screen === 'netwait' && t.status === 'mypass' && !t.role && t.why === why && re.test(t.msg), t);
        await H.evaluate(async p => { window.ISLAMDUNK_PASS_SOURCE = async () => p; }, await good(6));
        await H.keyboard.press('Enter');
        await H.waitForFunction(() => Net.role === 'host', null, { timeout: 5000 }).catch(() => {});
        const u = await H.evaluate(() => ({ screen: Game.screen, role: Net.role, pass: Pass.state }));
        check(`  and Enter tries again, then hosts (${why})`, u.role === 'host' && u.screen === 'gym' && u.pass === 'ok', u);
        await H.close();
      }
      await ctx.close();
    }

    // 6. before the public key is set, store builds play with everyone (as today)
    P = await pair({ need: 1, key: '' }, WEB);
    await P.G.waitForFunction(() => Lobby.isIn(), null, { timeout: 15000 }).catch(() => {});
    s = await state(P);
    check('no key yet: no passes asked, everyone plays', s.host.guest && s.guest.in && s.host.need === false, s);
    await P.ctx.close();

    return { ok: ok && !errs.length, detail: [...detail, ...errs] };
  };
  return T;
}
