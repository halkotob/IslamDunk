// v9.39.1: the tutorial's camera. Every step is played with scripted input (frame by frame, updateMatch(STEP), which
// also moves the broadcast camera), and each frame records the camera centre, whether the lesson's basket is in view,
// whether every player is in frame, and where a shot goes. The lesson's basket: the one you attack for Shoot, Dunk,
// Layup, Pass and Dribble moves; the one you defend for Defend, Steal and Block; none for Move and Sprint (no basket
// in the lesson: only the players are checked).
//   node tests/tutorial-cam.mjs [dist/web/index.html]   prints the table at 667x300 and 960x540
export const TUT_CAM_JS = `((idle) => {
  const DEF = ['Defend', 'Steal', 'Block'], OFF = ['Shoot', 'Dunk', 'Layup', 'Pass', 'Dribble moves'];
  const orig = tutCmd; let script = null;
  tutCmd = function (q) { if (TUT.on && q.human === 0 && script) { zeroCmd(q.cmd); script(q, q.cmd, TUT.t); return true; } return orig(q); };
  const to = (c, me, x, z, k = 1) => { const d = Math.hypot(x - me.x, z - me.z); if (d > 8) { c.mx = (x - me.x) / d * k; c.mz = (z - me.z) / d * k; } };
  const press = (c, f, t, at, hold) => { if (t >= at && t < at + STEP) c[f] = true; if (hold && t >= at && t < at + hold) c[f + 'Held'] = true; };
  const SCRIPTS = {
    'Move': (me, c) => { c.mx = 1; },
    'Sprint': (me, c) => { c.mx = 1; c.turbo = true; },
    'Shoot': (me, c, t) => press(c, 'b', t, 0.3, 0.42),
    'Dunk': (me, c, t) => { const h = attackHoop(0); to(c, me, h.x, h.z); c.turbo = true; if (Math.hypot(h.x - me.x, h.z - me.z) < 190) c.b = true; },
    'Layup': (me, c, t) => { const h = attackHoop(0); to(c, me, h.x, h.z, 0.8); if (Math.hypot(h.x - me.x, h.z - me.z) < 225 && layupOK(me, c)) me.wantLay = layupKind(me); },   // (as the pad and key reader does for H / Y)
    'Pass': (me, c, t) => press(c, 'a', t, 0.3),
    'Dribble moves': (me, c, t) => { if (t >= 0.3 && t < 0.5) c.mz = 1; press(c, 'x', t, 0.35); },
    'Defend': (me, c) => { c.xHeld = true; },
    'Steal': (me, c, t) => { const o = me.opps[0]; to(c, me, o.x, o.z); if (Math.hypot(o.x - me.x, o.z - me.z) < 70 && t > 0.4) press(c, 'a', (t * 60 | 0) % 20 === 0 ? 0 : 1, 0); },
    'Block': (me, c, t) => { const o = me.opps[0]; if (ball.state === 'shot') { if (!TUT.s.jumped) { c.b = true; c.bHeld = true; TUT.s.jumped = true; } } else to(c, me, o.x + (TUT.s.homeDir || 0), o.z, 0.5); }
  };
  const view = () => { const hw = W / (2 * cam.zoom), hh = H / (2 * cam.zoom); return { l: cam.fx - hw, r: cam.fx + hw, t: cam.fy - hh, b: cam.fy + hh }; };
  const inX = (v, x, m) => x - m >= v.l && x + m <= v.r;
  const out = [];
  startTutorial(); M.introT = 0;
  const n = TUT_STEPS.length - 1;
  for (let i = 0; i < n; i++) {
    tutGo(i); const st = TUT_STEPS[i]; script = idle ? (() => {}) : SCRIPTS[st.title] || null;
    const me = tutMe(), lesson = DEF.includes(st.title) ? attackHoop(1) : OFF.includes(st.title) ? attackHoop(0) : null;
    const row = { step: st.title, frames: 0, zMin: 9, hoopIn: 0, allIn: 0, out: {}, done: false, cx0: null, cx: [], shots: [], shotSwing: 0, start: { me: [me.x | 0], mate: [me.mate.x | 0], opp: [me.opps[0].x | 0], opp2: [me.opps[1] ? me.opps[1].x | 0 : null] } };
    let shotCx = null;
    for (let f = 0; f < (idle ? 300 : 480); f++) {
      updateMatch(STEP);
      if (TUT.i !== i) { row.done = true; break; }
      const v = view(); row.frames++;
      if (row.cx0 == null) row.cx0 = Math.round(cam.fx);
      row.zMin = Math.min(row.zMin, +cam.zoom.toFixed(2));
      if (f % 30 === 0) row.cx.push(Math.round(cam.fx));
      if (lesson && inX(v, lesson.x, 30)) row.hoopIn++;
      let all = true;
      for (const q of M.players) { const sy = FLOOR_TOP + q.z * ZS; if (!(inX(v, q.x, 18) && sy >= v.t && sy - 120 * depthK(q.z) <= v.b)) { all = false; const k = q === me ? 'me' : q === me.mate ? 'mate' : q === me.opps[0] ? 'opp' : 'opp2'; row.out[k] = (row.out[k] || 0) + 1; } }
      if (all) row.allIn++;
      if (ball.state === 'shot' && ball.shot && shotCx == null) { shotCx = cam.fx; row.shots.push({ by: ball.shot.shooter === me ? 'me' : 'opp', hoopX: ball.shot.hoop.x, nearMe: ball.shot.hoop === (Math.abs(hoops[0].x - me.x) < Math.abs(hoops[1].x - me.x) ? hoops[0] : hoops[1]) }); }
      if (shotCx != null) row.shotSwing = Math.max(row.shotSwing, Math.round(Math.abs(cam.fx - shotCx)));   // (from the shot to the end of the step)
    }
    row.hoopShare = lesson ? +(row.hoopIn / Math.max(1, row.frames)).toFixed(3) : null;
    row.allShare = +(row.allIn / Math.max(1, row.frames)).toFixed(3);
    row.lessonHoop = lesson ? lesson.x : null;
    out.push(row);
  }
  script = null; tutCmd = orig; tutEnd();
  return out;
})`;

export const TUT_CAM_SIZES = [['667x300', { width: 667, height: 300 }], ['960x540', { width: 960, height: 540 }]];

// the bar: the lesson's basket in view 90% of frames, everyone in frame 90%, his shot at the basket nearest you, the
// camera moving at most ~150 units when he shoots in Block
export function tutCamProblems(rows) {
  const bad = [];
  for (const r of rows) {
    if (r.hoopShare != null && r.hoopShare < 0.9) bad.push(`${r.step}: the lesson's basket in view ${Math.round(r.hoopShare * 100)}% of frames`);
    if (r.allShare < 0.9) bad.push(`${r.step}: everyone in frame ${Math.round(r.allShare * 100)}% (out: ${JSON.stringify(r.out)})`);
    for (const s of r.shots) if (s.by === 'opp' && !s.nearMe) bad.push(`${r.step}: his shot went to the far basket (x ${s.hoopX})`);
    if (r.step === 'Block' && r.shotSwing > 150) bad.push(`Block: the camera moved ${r.shotSwing} when he shot`);
    if (r.step === 'Block' && !r.shots.some(s => s.by === 'opp')) bad.push('Block: he never shot');
  }
  return bad;
}

export function tutorialCamTests({ newContext, open }) {
  return {
    'tutorial-cam': async ({ browser, base }) => {
      const detail = [], bad = [];
      for (const [name, vp] of TUT_CAM_SIZES) {
        const errs = [], ctx = await newContext(browser, { seed: true, device: { viewport: vp } }), p = await open(ctx, base + '/', errs, 'tutcam ' + name);
        const rows = await p.evaluate(TUT_CAM_JS + '(false)'), idle = await p.evaluate(TUT_CAM_JS + '(true)');
        await ctx.close();
        for (const b of tutCamProblems(idle)) bad.push(name + ' standing still: ' + b);
        for (const r of rows) detail.push(`${name} ${r.step}: basket in view ${r.hoopShare == null ? '-' : Math.round(r.hoopShare * 100) + '%'}, everyone ${Math.round(r.allShare * 100)}%, camera x ${r.cx0}→${r.cx[r.cx.length - 1]}, zoom ≥${r.zMin}${r.shots.length ? ', shots ' + r.shots.map(s => s.by + '@' + s.hoopX).join(' ') + ', swing ' + r.shotSwing : ''}${r.done ? ', done' : ''}`);
        for (const b of tutCamProblems(rows)) bad.push(name + ' ' + b);
        bad.push(...errs);
      }
      return { ok: !bad.length, detail: [...bad, ...detail] };
    }
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { chromium } = await import('playwright');
  const { createServer } = await import('node:http'); const fs = await import('node:fs');
  const html = fs.readFileSync(process.argv[2] || 'dist/web/index.html');
  const srv = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(8932);
  const b = await chromium.launch();
  for (const [name, vp] of TUT_CAM_SIZES) {
    const ctx = await b.newContext({ viewport: vp }); await ctx.addInitScript(() => { try { localStorage.setItem('islamdunk.welcomed', '1'); } catch (e) {} });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com|gstatic\.com\/firebasejs/, r => r.abort());
    const p = await ctx.newPage(); p.on('pageerror', e => console.log('ERR', e.message));
    await p.goto('http://localhost:8932/'); await p.waitForFunction(() => typeof Game !== 'undefined' && Game.screen);
    await p.evaluate(() => __seed && __seed(7)).catch(() => {});
    for (const idle of [false, true]) {
    const rows = await p.evaluate(TUT_CAM_JS + '(' + idle + ')');
    console.log('\n' + name + (idle ? ', standing still 5 s' : ', scripted'));
    for (const r of rows) console.log(r.step.padEnd(14), 'basket', r.hoopShare == null ? '  - ' : String(Math.round(r.hoopShare * 100)).padStart(3) + '%', ' everyone', String(Math.round(r.allShare * 100)).padStart(3) + '%',
      ' cam', String(r.cx0).padStart(5), '→', String(r.cx[r.cx.length - 1]).padStart(5), ' zoom≥', r.zMin, ' frames', String(r.frames).padStart(3), r.done ? 'done' : '    ',
      r.shots.length ? ' shots ' + r.shots.map(s => s.by + '@' + s.hoopX + (s.nearMe ? '' : '(far)')).join(' ') + ' swing ' + r.shotSwing : '', Object.keys(r.out).length ? ' out ' + JSON.stringify(r.out) : '');
    console.log('problems:', tutCamProblems(rows));
    }
    await ctx.close();
  }
  await b.close(); srv.close();
}
