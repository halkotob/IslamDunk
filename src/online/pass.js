// ================================================================ ONLINE PASSES (docs/plans/steam.md, S5, step 4)
// Only people who own the game play online. A store build (Steam) gets a pass from the Worker (worker/ice/src/pass.js:
// a Steam ticket checked with Steam, then signed by the Worker) and puts it in its lobby presence (ps). The host lets in
// only a guest whose pass checks out with the public key below; the guest plays only a host whose pass checks out.
// A guest turned away is listed in the host's presence (pn) so it can say why. TURN credentials go with the pass.
//   * Who asks for passes: store builds (islamDunkNative.storeBuild), once ONLINE_PASS_KEY is set. Until then (and in
//     the web and phone builds today) online works as before. Other stores plug in at the Worker (STORES) and get
//     the same kind of pass; then their builds ask too.
//   * Tests: window.ISLAMDUNK_PASS_KEY (a test key), ISLAMDUNK_PASS_NEED (1: ask), ISLAMDUNK_PASS_SOURCE (a function
//     resolving { pass, exp } or { error }, in place of Steam).
// A modified client can always lie to its own peer; this stops the ordinary case (the demo, a copied build, the old
// web page) and is enough for a two-player game with no ranked play.
const ONLINE_PASS_KEY = '';    // the Worker's public key (raw Ed25519, base64url): node worker/ice/scripts/pass-keys.mjs
const Pass = {
  state: 'idle', why: '', mine: null, p: null, seen: new Map(), wanted: null, sent: '', skew: 0, tried: 0,
  now() { return Date.now() + this.skew; },               // the Worker's clock (a player's clock can be hours off)
  key() { return (typeof window !== 'undefined' && window.ISLAMDUNK_PASS_KEY) || ONLINE_PASS_KEY; },
  native() { return typeof window !== 'undefined' && window.islamDunkNative || null; },
  need() {
    if (!this.key()) return false;
    if (typeof window !== 'undefined' && window.ISLAMDUNK_PASS_NEED != null) return !!window.ISLAMDUNK_PASS_NEED;
    const n = this.native();
    return !!(n && n.storeBuild);
  },
  have() { return !!(this.mine && this.mine.exp * 1000 > this.now() + 60000); },
  // ask the store (through the desktop app) for our pass; resolves when it's known
  get(renew) {
    if (this.have() && !renew) { this.state = 'ok'; return Promise.resolve(true); }
    if (this.p) return this.p;
    if (!renew) { this.state = 'pending'; this.why = ''; }
    this.tried = Date.now();
    const n = this.native();
    const src = (typeof window !== 'undefined' && window.ISLAMDUNK_PASS_SOURCE) || (n && n.steam && n.steam.pass && (() => n.steam.pass())) || null;
    this.p = Promise.resolve().then(() => src ? src() : { error: 'no-store' })
      .then(r => { if (r && +r.now > 0) this.skew = +r.now * 1000 - Date.now(); return r; })
      .then(r => r && typeof r.pass === 'string' && r.exp > 0 ? this.check(r.pass, true).then(ok => ok ? r : { error: 'bad-pass' }) : r || { error: 'none' })
      .catch(() => ({ error: 'error' }))
      .then(r => {
        this.p = null;
        if (r && r.pass) { this.mine = { pass: r.pass, exp: +r.exp }; this.state = 'ok'; return true; }
        if (renew && this.have()) return true;                // (a failed renewal keeps the pass we have)
        this.state = 'fail'; this.why = String((r && r.error) || 'error').slice(0, 40); return false;
      });
    return this.p;
  },
  // a pass's check: true / false, or null while it's being checked (it's asynchronous; the result is kept)
  check(pass, wait) {
    if (typeof pass !== 'string' || !pass || pass.length > 400) return wait ? Promise.resolve(false) : false;
    const e = this.seen.get(pass);
    if (e && e.done) return wait ? Promise.resolve(this.live(e)) : this.live(e);
    if (!e) {
      const rec = { done: false, ok: false, exp: 0 };
      rec.p = passVerify(pass, this.key()).then(p => { rec.ok = !!p; rec.exp = p ? p.exp : 0; rec.done = true; });
      if (this.seen.size > 64) this.seen.clear();
      this.seen.set(pass, rec);
      return wait ? rec.p.then(() => this.live(rec)) : null;
    }
    return wait ? e.p.then(() => this.live(e)) : null;
  },
  live(e) { return e.ok && e.exp * 1000 > this.now() - 5 * 60000; },   // (5 minutes' slack, as the Worker allows)
  okPres(p) { return !!p && this.check(p.ps) === true; },
  pendingPres(p) { return !!p && typeof p.ps === 'string' && this.check(p.ps) === null; },
  // the message for a status ('mypass' while we fetch ours, 'needpass' when the host turned us away, 'hostpass' when
  // the host has no pass)
  message(st) {
    const store = 'Steam';
    if (st === 'mypass') {
      if (this.state === 'pending' || this.state === 'idle') return `Checking with ${store} that this copy of Islam Dunk is yours...`;
      const w = this.why;
      if (w === 'steam-off') return `Online play needs ${store}. Start Islam Dunk from ${store}, then try again.`;
      if (w === 'not-owned') return `${store} says this account doesn't own Islam Dunk, so online play is off.`;
      if (w === 'demo') return 'Online play is in the full game.';
      return `Couldn't confirm your copy with ${store} (${w}). Check your connection, then press Enter to try again.`;
    }
    if (st === 'needpass') return 'This game is only for players who own Islam Dunk. Get the full game on Steam to play online together.';
    if (st === 'hostpass') return 'That game can’t be joined from your copy: it isn’t the full game from an official store, so it has no online pass. Your friend needs the full game.';
    return '';
  }
};
// Ed25519 with WebCrypto (Chromium 137+, Safari 17+). Returns the payload or null.
async function passVerify(pass, publicKey) {
  try {
    if (!publicKey || !(typeof crypto !== 'undefined' && crypto.subtle)) return null;
    const un = s => { const t = String(s).replace(/-/g, '+').replace(/_/g, '/'), b = atob(t + '='.repeat((4 - t.length % 4) % 4)); return Uint8Array.from(b, c => c.charCodeAt(0)); };
    const [body, sig, extra] = pass.split('.');
    if (!body || !sig || extra !== undefined) return null;
    const key = await crypto.subtle.importKey('raw', un(publicKey), { name: 'Ed25519' }, false, ['verify']);
    if (!await crypto.subtle.verify({ name: 'Ed25519' }, key, un(sig), new TextEncoder().encode(body))) return null;
    const p = JSON.parse(new TextDecoder().decode(un(body)));
    return p && p.v === 1 && typeof p.s === 'string' && +p.exp > 0 ? p : null;
  } catch (e) { return null; }
}

{
  // our pass (and that we ask for one) goes with our role into the lobby presence
  const _sp = Net.setP;
  Net.setP = function (patch) {
    if (patch && patch.role && Pass.need()) { patch = Object.assign({}, patch, { ps: Pass.have() ? Pass.mine.pass : null, rq: 1 }); Pass.sent = patch.ps || ''; }
    return _sp.call(this, patch);
  };
  // hosting and joining wait for our pass (the screen says so); a failure stays on that screen with the reason
  const want = (what, args) => {
    Pass.wanted = { what, args: Array.from(args) }; Net.status = 'mypass'; Net.code = what === 'join' ? String(args[0] || '') : ''; Net.waitT = 0;
    Game.screen = 'netwait';
    Pass.get().then(ok => { const w = Pass.wanted; if (!ok || !w || Game.screen !== 'netwait' || Net.status !== 'mypass') return; Pass.wanted = null; Lobby[w.what].apply(Lobby, w.args); });
  };
  for (const k of ['open', 'join']) {
    const _f = Lobby[k];
    Lobby[k] = function () { if (Pass.need() && !Pass.have()) return want(k, arguments); return _f.apply(this, arguments); };
  }
  // TURN credentials: the Worker hands them to a pass holder from any page (the desktop app's page is file://)
  const _ih = IceFetch.headers;
  IceFetch.headers = function () { return Pass.have() ? Object.assign({}, _ih.call(this), { 'X-Islamdunk-Pass': Pass.mine.pass }) : _ih.call(this); };
  // host: a guest without a good pass is never handed a player (lobby or mid-game); it's told so (pn)
  const _ht = Net.hostTick;
  Net.hostTick = function (rdt) {
    if (!Pass.need()) return _ht.apply(this, arguments);
    const peers = this.peers, code = this.code, turned = [], admitted = this.guestPeer;
    this.peers = function () {
      return peers.call(this).filter(p => {
        if (p.sameTab || !(p.presence && p.presence.role === 'guest' && p.presence.join === code)) return true;
        if (p.peer === admitted) return true;                  // (checked when it came in; a pass running out mid-game doesn't drop it)
        if (Pass.okPres(p.presence)) return true;
        if (!Pass.pendingPres(p.presence)) turned.push(p.peer);
        return false;
      });
    };
    try { _ht.apply(this, arguments); } finally { this.peers = peers; }
    const pn = turned.slice(0, 4).sort().join(',');
    if (pn !== (this._pn || '')) { this._pn = pn; this.setP({ pn: pn ? pn.split(',') : null }); }
  };
  // guest: leave a host that turned us away, or one without a good pass, saying why
  const turnAway = st => { const code = Net.code; Lobby.restore && Lobby.restore(); Net.leave(); Net.code = code; Net.status = st; Net.waitT = 99; Game.screen = 'netwait'; Game.paused = false; };
  const _nu = Net.update;
  Net.update = function (rdt) {
    _nu.apply(this, arguments);
    if (Pass.need() && Pass.mine && !Pass.p && Pass.mine.exp * 1000 - Pass.now() < 45 * 60000 && Date.now() - Pass.tried > 60000) Pass.get(true);   // renew well before it runs out
    if (this.role && Pass.have() && Pass.sent !== Pass.mine.pass && Pass.need()) { Pass.sent = Pass.mine.pass; this.setP({ ps: Pass.sent }); }   // a renewed pass
    if (this.role !== 'guest') return;
    const h = this.hostPeer(), hp = h && h.presence, me = this.myPeer();
    if (!hp) return;
    if (Array.isArray(hp.pn) && me && hp.pn.includes(me)) return turnAway('needpass');
    if (this._hostOk === h.peer) return;                     // (checked once; its pass running out later doesn't matter)
    if (Pass.need() && Pass.okPres(hp)) { this._hostOk = h.peer; return; }
    if (Pass.need() && !Pass.pendingPres(hp)) return turnAway('hostpass');
  };
  const _dw = drawNetWait;
  drawNetWait = function (g) {
    const st = Net.status;
    if (st !== 'mypass' && st !== 'needpass' && st !== 'hostpass') return _dw(g);
    dim(g, 0.72);
    g.textAlign = 'center'; g.fillStyle = GOLD; g.font = `26px ${FONT}`;
    g.fillText(st === 'mypass' ? 'Online' : 'Joining ' + Net.code, W / 2, 150);
    g.fillStyle = IVORY; g.font = `17px ${BODY}`;
    wrapText(g, Pass.message(st), W / 2, 210, 640, 26);
  };
  const _ou = onlineUpdate;
  onlineUpdate = function (rdt) {
    const st = Net.status;
    if (Game.screen === 'netwait' && (st === 'mypass' || st === 'needpass' || st === 'hostpass')) {
      if (menuHit('back')) { Pass.wanted = null; goTitle(); return; }
      if (menuHit('ok')) {
        if (st === 'mypass' && Pass.state === 'fail' && Pass.wanted) { const w = Pass.wanted; want(w.what, w.args); }
        else if (st !== 'mypass') goTitle();
      }
      attractTick(rdt);
      return;
    }
    return _ou.apply(this, arguments);
  };
}
