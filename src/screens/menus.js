// ================================================================ MENUS UI
// Animated menu lists: selection tweens (scale + color), mouse hover, touch
// press, and in-place submenus that slide over their parent list.
function lerpColor(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = s => Math.round(lerp((pa >> s) & 255, (pb >> s) & 255, t));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}
function tween(key, target, speed = 14) {
  const A = Game.anim || (Game.anim = {});
  const v = A[key] == null ? target : A[key];
  return (A[key] = v + (target - v) * Math.min(1, (Game.rdt || STEP) * speed));
}
function ptIn(pt, x, y, w, h) { if (!pt) return false; const X = x + (Game.ox || 0); return pt.x >= X && pt.x <= X + w && pt.y >= y && pt.y <= y + h; }
function hovering(x, y, w, h) { return Input.mouse.on && ptIn(Input.mouse, x, y, w, h); }
function pressing(x, y, w, h) { return ptIn(Input.touch, x, y, w, h); }
// items: [{ label, badge?, sub?, value? }]
// v9.40.0: every list fits the screen it's on, and every row is big enough to see and hit (the brief's numbers):
//   - a row is at least MENU_ROW_CSS CSS px tall and its words at least MENU_TEXT_CSS (16; 18 and 20 at Large and Larger
//     on a phone). Converted with the canvas's scale, so a desktop window (a game px is a CSS px or more) keeps
//     today's 36 px rows and 18 px words, and a phone (0.55 CSS px a game px at 667x300) gets rows ~72 game px tall.
//   - the height: rows close up to fit between the list's top and the bottom margin (never under the minimum); if they
//     still don't fit, the list scrolls: the selected row stays in view, ▲/▼ at the side say there's more (and page
//     when tapped), and a touch drag scrolls (src/screens/v940-menu-fit.js).
//   - the width: the pill is at most the screen less a margin; a label too wide shrinks to MENU_FLOOR_CSS CSS px, then
//     ends with "…". The demo's "full game" is a badge.
//   - the rows' tap areas follow the transform the list is drawn under (the profile draws its list moved 240 px right;
//     its taps were 240 px to the left of what you saw).
// Colours, bevel and fonts as before.
const MENU_ROW_CSS = 40, MENU_TEXT_CSS = [16, 18, 20], MENU_FLOOR_CSS = 14, MENU_MARGIN = 24;
const MenuFit = { lists: {}, first: {}, seen: {}, areas: [], drag: null, edge: {} };   // (edge: key -> the right edge a list's ▲ ▼ must stay inside: its panel)
function menuCssK(g) {                                      // CSS px per game px, from the transform (W is 960 inside a narrow column)
  try { const T = (g || ctx).getTransform(), w = canvas.getBoundingClientRect().width; return w > 0 && canvas.width ? Math.hypot(T.a, T.b) * w / canvas.width : 1; } catch (e) { return 1; }
}
function menuEllipsis(g, t, maxW) {
  t = String(t); if (g.measureText(t).width <= maxW) return t;
  let lo = 0, hi = t.length;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (g.measureText(t.slice(0, m).trimEnd() + '…').width <= maxW) lo = m; else hi = m - 1; }
  return t.slice(0, lo).trimEnd() + '…';
}
function drawMenuList(g, key, items, idx, y, gap, onSel, onHover, active = true, width = 320, bottom = H - 34) {
  const n = items.length; if (!n) return;
  const k = menuCssK(g), touch = !!Input.touchMode, lvl = touch ? clamp(SETTINGS.textSize | 0, 0, 2) : 0;
  // the transform's move (in game px, less the narrow column's Game.ox, which addRect adds itself): the rows' taps go where they're drawn
  const T = g.getTransform(), uni = T.a > 0 && Math.abs(T.a - T.d) < 0.01 * T.a && !T.b && !T.c;
  const dx = uni ? T.e / T.a - (Game.ox || 0) : 0, dy = uni ? T.f / T.d : 0;
  // the size: today's (h0 tall, gap apart), raised to the minimum
  const h0 = Math.min(36, gap - 4), sp = clamp(gap - h0, 4, 10), minH = MENU_ROW_CSS / k, top0 = y - h0 / 2 - 7;
  let h = Math.max(h0, minH), pitch = Math.max(gap, h + sp);
  const room = Math.max(minH, bottom - top0);
  let vis = n, scroll = false;
  if (top0 + (n - 1) * pitch + h > bottom) {                 // too tall: close up, down to the minimum
    const p2 = (room + sp) / n;
    if (p2 - sp >= minH) { pitch = p2; h = Math.min(h, p2 - sp); }
    else { h = minH; pitch = h + sp; vis = Math.max(1, Math.floor((room + sp) / pitch)); scroll = vis < n; if (!scroll) vis = n; }
  }
  // which rows: the selected one stays in view when it moves (keys, pad, hover); a drag moves the window itself
  let first = 0;
  if (scroll) {
    first = clamp(MenuFit.first[key] || 0, 0, n - vis);
    if (MenuFit.seen[key] !== idx && idx >= 0 && idx < n) { if (idx < first) first = idx; else if (idx >= first + vis) first = idx - vis + 1; }
    MenuFit.first[key] = first;
  } else MenuFit.first[key] = 0;
  MenuFit.seen[key] = idx;
  const w = Math.min(width, W - 2 * MENU_MARGIN), x = W / 2 - w / 2;
  const ax = x + dx + (Game.ox || 0);                                  // (on the whole screen, as taps are)
  MenuFit.lists[key] = { n, first, vis, scroll, pitch, h, x: ax, y: top0 + dy, y0: top0, w, bottom: top0 + dy + (vis - 1) * pitch + h };
  if (scroll && active) MenuFit.areas.push({ key, x: ax, y: top0 + dy, w, h: (vis - 1) * pitch + h, pitch, n, vis });
  // the words: 18 game px as before, raised to the minimum; never taller than the row allows
  const fWant = Math.min(Math.max(18, MENU_TEXT_CSS[lvl] / k), h * 0.62), fMin = Math.min(fWant, Math.max(MENU_FLOOR_CSS, touch && typeof PHONE_MINS !== 'undefined' ? PHONE_MINS[lvl] : 0) / k);
  const fs = fWant / 18, bf = Math.max(12, MENU_FLOOR_CSS / k);
  for (let i = first; i < first + vis; i++) {
    const it = items[i], top = top0 + (i - first) * pitch;
    const hov = active && hovering(x + dx, top + dy, w, h), pr = active && pressing(x + dx, top + dy, w, h);
    if (hov && onHover && idx !== i) onHover(i);
    const a = tween(key + ':' + i, i === idx ? 1 : 0), s = 1 + 0.045 * a - (pr ? 0.035 : 0);
    g.save(); g.translate(W / 2, top + h / 2); g.scale(s, s);
    if (a > 0.02) { g.globalAlpha *= a; goldPill(g, -w / 2, -h / 2, w, h, h / 2, pr); g.globalAlpha /= a; }   // v7.6: bevelled gold
    else if (hov) { glassPill(g, -w / 2, -h / 2, w, h, h / 2, 0.6); }
    const col = lerpColor(IVORY, '#2a1a04', a), face = a > 0.5 ? FONT : BODY;
    if (it.locked && a < 0.5) g.globalAlpha *= 0.55;                     // (v9.37.0: the demo's locked rows, dimmed)
    g.fillStyle = col; g.textBaseline = 'middle';
    // the label at the biggest size from fWant down to fMin that fits; then "…"
    const sub = it.sub ? 26 * fs : 0;
    let bw = 0; if (it.badge) { g.font = `${bf}px ${FONT}`; bw = g.measureText(it.badge).width + Math.max(16, bf * 0.8); }
    const fit = (lab, room) => { let f = fWant; for (; f > fMin; f = Math.max(fMin, f - 1)) { g.font = `${f}px ${face}`; if (g.measureText(lab).width <= room) return [lab, f]; } g.font = `${fMin}px ${face}`; return [menuEllipsis(g, lab, room), fMin]; };
    if (it.value != null) {
      const vtxt = it.value ? '◂ ' + it.value + ' ▸' : '';
      let f = fWant; for (; f > fMin; f = Math.max(fMin, f - 1)) { g.font = `${f}px ${face}`; if (g.measureText(it.label).width + g.measureText(vtxt).width + 24 <= w - 38) break; }
      g.font = `${f}px ${face}`;
      const vw = g.measureText(vtxt).width, lab = menuEllipsis(g, it.label, Math.max(20, w - 38 - 24 - vw));
      g.textAlign = 'left'; g.fillText(lab, -w / 2 + 20, 1);
      g.textAlign = 'right'; g.fillText(vtxt, w / 2 - 18, 1);
    } else {
      const side = Math.max(16, Math.min(h / 2 - 2, h * 0.3));            // (into the round ends only as far as they're tall enough)
      const [lab, f] = fit(it.label, w - 2 * side - sub - (it.badge ? bw + 10 : 0));
      g.font = `${f}px ${face}`;
      let lx = it.badge ? -(bw + 10) / 2 : 0;                            // v9.6.2: the label never runs under the badge
      if (it.badge) { const lw = g.measureText(lab).width, hi = w / 2 - bw - side - 12, lo = -w / 2 + side; if (lx + lw / 2 > hi) lx = Math.max(lo + lw / 2, hi - lw / 2); }
      g.textAlign = 'center'; g.fillText(lab, lx, 1);
      if (it.badge) {
        const bh = Math.max(20, bf + 8), bx = w / 2 - bw - side - 2;
        g.font = `${bf}px ${FONT}`;
        g.fillStyle = a > 0.5 ? 'rgba(11,19,48,0.18)' : 'rgba(232,195,90,0.18)'; roundRect(g, bx, -bh / 2, bw, bh, bh / 2); g.fill();
        g.fillStyle = a > 0.5 ? NIGHT : '#f2cf6b'; g.textAlign = 'center'; g.fillText(it.badge, bx + bw / 2, 1);
      }
      if (it.sub) { g.fillStyle = col; g.font = `${18 * fs}px ${FONT}`; g.textAlign = 'right'; g.fillText('›', w / 2 - side + 2, 0); }
    }
    g.textBaseline = 'alphabetic';
    g.restore();
    if (active) { addRect(x + dx, top + dy, w, h, () => onSel(i)); const r = Game.rects[Game.rects.length - 1]; r.mi = i; r.mkey = key; }
  }
  // more above / below: ▲ ▼ at the list's right edge (a tap pages)
  if (scroll) {
    const cs = Math.max(16, MENU_FLOOR_CSS / k), tap = Math.max(36, 44 / k), edge = MenuFit.edge[key];
    const cx = Math.min(x + w + Math.min(34, (W - x - w) / 2), edge != null ? edge - cs * 0.75 : Infinity);   // (9.42.0: inside its panel)
    const cue = (up, cy, on) => {
      g.save(); g.globalAlpha *= on ? 0.95 : 0.25; g.fillStyle = '#f2cf6b'; g.font = `${cs}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(up ? '▲' : '▼', cx, cy); g.textBaseline = 'alphabetic'; g.restore();
      if (on && active) { addRect(cx - tap / 2 + dx, cy - tap / 2 + dy, tap, tap, () => { MenuFit.first[key] = clamp(first + (up ? -1 : 1) * Math.max(1, vis - 1), 0, n - vis); SFX.blip && SFX.blip(); }); Game.rects[Game.rects.length - 1].cue = true; }
    };
    cue(true, top0 + h / 2, first > 0); cue(false, top0 + (vis - 1) * pitch + h / 2, first + vis < n);
  }
}
function drawMenu(g, items, idx, y, onSel, values, gap = 40, bottom) {
  const list = items.map((label, i) => ({ label, value: values ? values[i] : null }));
  drawMenuList(g, Game.screen + ':' + y, list, idx, y, gap,
    i => { if (Game.idx === i || !values) onSel(i); Game.idx = i; }, i => { Game.idx = i; }, true, values ? 460 : 320, bottom);
}
// v9.40.0: where a list's row is now (its centre, in the list's own space), or null when it's scrolled out of view; and
// where the list ends. For screens that draw over or under a row themselves (the pause menu's greyed-out timeout).
function menuRowY(key, i) { const L = MenuFit.lists[key]; if (!L) return null; if (i < L.first || i >= L.first + L.vis) return null; return L.y0 + (i - L.first) * L.pitch + L.h / 2; }
function menuListEnd(key, fallback) { const L = MenuFit.lists[key]; return L ? L.y0 + (L.vis - 1) * L.pitch + L.h : fallback; }
// ---- menus with in-place submenus (title screen, career hub)
// v8.5: submenus can nest (a group inside a group). m.path holds the open groups; m.sub mirrors
// its first entry so older code that reads or resets m.sub keeps working.
function menuState(id) { const M_ = Game.menus || (Game.menus = {}); return M_[id] || (M_[id] = { idx: 0, sub: -1, sidx: 0, t: 0, last: 0, path: [], sidxs: [] }); }
function menuSync(m) {
  if (!m.path) { m.path = []; m.sidxs = []; }
  if (m.sub < 0) { m.path.length = 0; m.sidxs.length = 0; }
  else if (m.path[0] !== m.sub) { m.path = [m.sub]; m.sidxs = []; }
}
function menuListAt(items, path) { let l = items; for (const i of path) { l = l && l[i] && l[i].sub; if (!l) return null; } return l; }
function menuActivate(id, items, i) {
  const m = menuState(id); SFX.blip(); menuSync(m);
  const list = menuListAt(items, m.path); if (!list || !list[i]) return;
  if (m.path.length) m.sidx = i; else m.idx = i;
  const it = list[i];
  if (it.sub) { if (m.path.length) m.sidxs.push(i); m.path.push(i); m.sub = m.path[0]; m.last = m.sub; m.sidx = 0; m.dt = 0; }
  else it.act();
}
function closeSub(id) {
  const m = menuState(id); menuSync(m);
  if (!m.path.length) return false;
  m.path.pop(); SFX.blip();
  if (m.path.length) { m.sidx = m.sidxs.pop() || 0; m.dt = 0; } else m.sub = -1;
  return true;
}
function menuStackUpdate(id, items, onRootBack) {
  const m = menuState(id); menuSync(m);
  const list = menuListAt(items, m.path) || (m.path.length = 0, m.sub = -1, items), inSub = m.path.length > 0, n = list.length;
  const key = inSub ? 'sidx' : 'idx'; m[key] = Math.min(m[key], n - 1);
  if (menuHit('up')) { m[key] = (m[key] + n - 1) % n; SFX.blip(); }
  if (menuHit('down')) { m[key] = (m[key] + 1) % n; SFX.blip(); }
  if (inSub && menuHit('left')) { closeSub(id); return; }
  if (menuHit('ok') || (list[m[key]] && list[m[key]].sub && menuHit('right'))) menuActivate(id, items, m[key]);
  else if (menuHit('back')) { if (!closeSub(id) && onRootBack) onRootBack(); }
}
// v9.8: one line under the title menu saying what the highlighted entry is for (play-testers found the menus hard to find
// their way around)
const MENU_HELP = {
  'Career': 'Your story at Masjid Al-Amanah: the league, the masjid, the brothers.', 'Quick Play': 'Jump into a game, a tournament, a league or a mini game.',
  'Online': 'Play with a friend on another device.', 'Teams & Players': 'Make your own players and teams, and share them with codes.', 'Options': 'Your profile, settings, extras and how to play.',
  'Play a game': 'One game (alone, with a friend on this device, or 3 on 3), a tournament or a league.', 'Barakah Run': 'A run of games against tougher and tougher teams, with power-ups.',
  'Mini games': 'Lightning, HORSE and King of the Court.', 'Daily challenges': 'A new scenario and a new spot pattern every day.', 'Tutorial: learn to play': 'The controls, one step at a time.',
  '1 player': 'You and a CPU teammate against two.', '2 players': 'Two players on this device: on the same team, against each other, or one on one.', 'Co-op': 'Two players on this device, on the same team.', 'Versus': 'Two players on this device against each other, each with a CPU teammate.', 'Head to head (1 on 1)': 'Two players on this device, one on one.', '3 on 3 (beta)': 'Three a side, with a third player you pick.',
  'Tournament': 'A knockout bracket of 4 or 8 teams.', 'League': 'Play everyone, then the top two meet in the final.', 'Settings': 'Game, controls, accessibility, sound and display.',
  'Extras': 'Fun modes, achievements, personal bests and your saved clips.', 'How to play': 'Every button and what it does.', 'About': 'Who made Islam Dunk.',
  'Teams': 'Your teams: colors, crest, players and home court.', 'Players': 'Your players: looks and skills.', 'Import a code': 'Paste a team or player code from a friend.'
};
function titleMenuHelp(items) {
  const m = menuState('title'); if (!m) return ''; const list = m.path.length ? menuListAt(items, m.path) : items, i = m.path.length ? m.sidx : m.idx, it = list && list[i];
  if (!it) return '';
  const L = String(it.label).replace(/ · full game$/, ''), h = MENU_HELP[L.replace(/\s*\(.*\)$/, '').trim()] || MENU_HELP[L] || '';   // (v9.37.0: the demo's locked rows)
  return it.locked ? 'In the full game. ' + h : h;
}
function drawMenuStack(g, id, items, y, gap = 40, width = 320, bottom) {   // v9.6.2: width (the career hub fits its column) (v9.40.0: bottom)
  const m = menuState(id); menuSync(m);
  if (m.path.length && !menuListAt(items, m.path)) { m.path.length = 0; m.sub = -1; }
  if (m.path.length >= 2) {                           // a group inside a group: show just that list
    const par = menuListAt(items, m.path.slice(0, -1))[m.path[m.path.length - 1]];
    m.dt = Math.min(1, (m.dt || 0) + (Game.rdt || STEP) * 8);
    g.save(); g.globalAlpha = m.dt; g.translate((1 - m.dt) * 60, 0);
    g.textAlign = 'center'; g.fillStyle = '#f2cf6b'; g.font = `13px ${FONT}`; g.fillText('‹  ' + par.label.toUpperCase(), W / 2, y - 18);
    addRect(W / 2 - 110, y - 36, 220, 26, () => closeSub(id));
    drawMenuList(g, id + ':d' + m.path.join('.'), par.sub, m.sidx, y + 14, gap, i => menuActivate(id, items, i), i => { m.sidx = i; }, true, width, bottom);
    g.restore(); return;
  }
  if (m.sub >= 0) m.last = m.sub;
  m.t += ((m.sub >= 0 ? 1 : 0) - m.t) * Math.min(1, (Game.rdt || STEP) * 12);
  if (m.t < 0.98) {
    g.save(); g.globalAlpha = 1 - m.t; g.translate(-m.t * 90, 0);
    drawMenuList(g, id + ':p', items, m.idx, y, gap, i => menuActivate(id, items, i), i => { m.idx = i; }, m.sub < 0, width, bottom);
    g.restore();
  }
  const par = items[m.sub >= 0 ? m.sub : m.last];
  if (m.t > 0.02 && par && par.sub) {
    g.save(); g.globalAlpha = m.t; g.translate((1 - m.t) * 90, 0);
    g.textAlign = 'center'; g.fillStyle = '#f2cf6b'; g.font = `13px ${FONT}`; g.fillText('‹  ' + par.label.toUpperCase(), W / 2, y - 18);
    if (m.sub >= 0) addRect(W / 2 - 110, y - 36, 220, 26, () => closeSub(id));
    drawMenuList(g, id + ':s' + m.last, par.sub, m.sidx, y + 14, gap, i => menuActivate(id, items, i), i => { m.sidx = i; }, m.sub >= 0, width, bottom);
    g.restore();
  }
}
// v9.6.2: a centred pill sized to its text (measured, so the raised phone font fits too), between minW and maxW;
// text that still doesn't fit is shortened with an ellipsis. Returns the pill's width.
function textPill(g, cx, y, h, text, font, bg, fg, minW = 0, maxW = 900, pad = 28) {
  g.font = font; const w = clamp(Math.ceil(g.measureText(text).width) + pad, minW, maxW);
  g.fillStyle = bg; roundRect(g, cx - w / 2, y, w, h, h / 2); g.fill();
  g.fillStyle = fg; g.textAlign = 'center'; g.font = font; const px = typeof phoneEffPx === 'function' ? phoneEffPx(g) : h / 2;
  g.fillText(fitText(g, text, w - pad + 4), cx, y + h / 2 + px * 0.36); return w;
}
// ---- shared buttons with hover (mouse) and pressed (touch) states
function uiButton(g, x, y, w, h, label, fn, primary) {
  const hov = hovering(x, y, w, h), pr = pressing(x, y, w, h), a = tween('btn:' + Game.screen + x + ':' + y, hov ? 1 : 0, 16);
  g.save(); g.translate(x + w / 2, y + h / 2); const s = pr ? 0.96 : 1 + a * 0.03; g.scale(s, s);
  g.fillStyle = primary ? (pr ? '#c9a24a' : GOLD) : `rgba(255,255,255,${0.12 + a * 0.08})`; roundRect(g, -w / 2, -h / 2, w, h, h / 2); g.fill();
  g.fillStyle = primary ? NIGHT : '#fff'; g.font = `16px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, 0, 1); g.textBaseline = 'alphabetic';
  g.restore(); addRect(x, y, w, h, fn);
}
function roundButton(g, cx, cy, r, glyph, fn) {
  const hov = hovering(cx - r, cy - r, r * 2, r * 2), pr = pressing(cx - r, cy - r, r * 2, r * 2);
  g.fillStyle = pr ? '#c9a24a' : hov ? GOLD : 'rgba(8,14,22,0.85)'; g.beginPath(); g.arc(cx, cy, r * (pr ? 0.94 : 1), 0, Math.PI * 2); g.fill();
  g.strokeStyle = GOLD; g.lineWidth = 2; g.stroke();
  g.fillStyle = hov || pr ? NIGHT : GOLD; g.font = `26px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(glyph, cx, cy + 1); g.textBaseline = 'alphabetic';
  addRect(cx - r - 6, cy - r - 6, r * 2 + 12, r * 2 + 12, fn);
}
// ---- low-contrast animated geometric pattern behind menus
function drawPatternBg(g, a) {
  const tile = sprite('pattern', 96, 96, c => {
    c.strokeStyle = '#e8c35a'; c.lineWidth = 1.3;
    star8(c, 48, 48, 24); c.stroke(); star8(c, 48, 48, 12, 1, 1, Math.PI / 8); c.stroke();
    for (const [x, y] of [[0, 0], [96, 0], [0, 96], [96, 96]]) { star8(c, x, y, 24); c.stroke(); }
    c.beginPath(); c.moveTo(48, 0); c.lineTo(48, 24); c.moveTo(48, 72); c.lineTo(48, 96); c.moveTo(0, 48); c.lineTo(24, 48); c.moveTo(72, 48); c.lineTo(96, 48); c.stroke();
  });
  if (!Sprites.patternFill) Sprites.patternFill = g.createPattern ? g.createPattern(tile, 'repeat') : null;
  if (!Sprites.patternFill) return;
  const off = (Game.t * 7) % 96;
  g.save(); g.globalAlpha = a; g.translate(off - 96, off * 0.5 - 96); g.fillStyle = Sprites.patternFill; g.fillRect(-500, 0, W + 1100, H + 200); g.restore();
}
const portraits = new Map();
function drawPortrait(g, x, y, def, T, s = 1.5, outfit = null, anim = null) {
  const key = def.name + '|' + def.skin + '|' + (def.look ? JSON.stringify(def.look) : '');
  let d = portraits.get(key);
  if (!d) { d = new Player(def, 9, 0, T); d.x = -9999; for (let i = 0; i < 40; i++) animate(d, 1 / 60); portraits.set(key, d); }
  d.T = T; d.face = 1; d.outfit = outfit; d.def = def;
  d.x = x + cam.x - FX.sx; d.z = (y - FLOOR_TOP - FX.sy) / ZS; d.y = 0;
  if (anim) { d.fakeHold = anim === 'dribble'; d.fakeIdle = true; d.vx = d.vz = 0; animate(d, Math.min(Game.rdt || STEP, 0.05)); }
  g.save(); g.translate(x, y); g.scale(s, s); g.translate(-x, -y); drawPlayer(g, d);
  if (anim === 'dribble') {         // a ball bouncing from the dribble hand, in time with the arm
    const hd = d.hands[d.dh], by = BALL_R + (hd.y - 4 - BALL_R) * Math.abs(Math.cos(Math.PI * d.dp));
    drawBallAt(g, hd.x + d.face * 5, by, hd.z + 3, Game.t * 3, false);
  }
  g.restore();
}
function statBar(g, x, y, label, v) {
  const T = Input.touchMode && g === ctx, lx = T ? 52 : 34, sp = T ? 8 : 9;   // v8.6.2: room for the larger label on phones
  g.fillStyle = '#9fb3c8'; g.font = `11px ${FONT}`; g.textAlign = 'left'; g.fillText(label, x, y + 8);
  for (let i = 0; i < 10; i++) { g.fillStyle = i < v ? GOLD : 'rgba(255,255,255,0.12)'; roundRect(g, x + lx + i * sp, y, sp - 2, 8, 2); g.fill(); }
}
// Team card: color header with crest, two player tiles with live previews
// (captain idles, guard dribbles), stat bars and hafiz badges.
function drawTeamPanel(g, x, y, T, active, ctrl) {
  const lift = tween('card:' + x, active ? 1 : 0, 10);
  y -= lift * 4;
  g.save(); g.globalAlpha = 0.55 + 0.45 * lift;
  g.fillStyle = 'rgba(8,14,22,0.9)'; roundRect(g, x, y, 420, 330, 16); g.fill();
  g.save(); roundRect(g, x, y, 420, 330, 16); g.clip();
  g.fillStyle = T.c1; g.fillRect(x, y, 420, 66); g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x, y + 50, 420, 16);
  g.fillStyle = T.c2; g.fillRect(x, y + 66, 420, 3);
  g.restore();
  g.strokeStyle = active ? GOLD : 'rgba(255,255,255,0.12)'; g.lineWidth = active ? 2.5 : 1; roundRect(g, x, y, 420, 330, 16); g.stroke();
  drawCrest(g, x + 38, y + 33, 22, T);
  if (active) { addRect(x + 14, y + 9, 48, 48, () => codeKey('J')); addRect(x + 366, y + 21, 44, 24, () => codeKey('L')); }   // touch code entry
  g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = `21px ${FONT}`; g.fillText(T.name, x + 70, y + 40);
  for (const [i, c] of [[0, T.c1], [1, T.c2]]) { g.fillStyle = c; g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 1.5; g.beginPath(); g.arc(x + 378 + i * 20, y + 33, 7, 0, Math.PI * 2); g.fill(); g.stroke(); }
  T.players.forEach((d, i) => {
    const px = x + 14 + i * 200, py = y + 80, you = ctrl === i;
    g.fillStyle = you ? 'rgba(232,195,90,0.14)' : 'rgba(255,255,255,0.04)'; roundRect(g, px, py, 192, 238, 12); g.fill();
    if (you) { g.strokeStyle = GOLD; g.lineWidth = 2; g.stroke(); }
    drawPortrait(g, px + 46, py + 132, d, T, 1.25, null, active ? (i === 1 ? 'dribble' : 'idle') : null);
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = `15px ${FONT}`; g.fillText(d.name, px + 86, py + 24);
    g.fillStyle = '#9fb3c8'; g.font = `13px ${BODY}`; g.fillText('#' + d.num + (d.sheikh ? '  Captain' : '  Guard'), px + 86, py + 42);
    const badges = d.sheikh ? [d.huffath && ['HAFIZ', '#57d68d'], d.mufti && ['MUFTI', '#e8c35a']].filter(Boolean) : [];   // titles only for shyookh
    const TT = Input.touchMode && g === ctx, bw = TT ? 64 : 48;              // v8.6.2: wider pills and fewer, taller stat rows on phones
    badges.forEach(([t, col], k) => { const bx = px + 86 + k * (bw + 4); g.fillStyle = col; roundRect(g, bx, py + 50, bw, TT ? 22 : 18, 9); g.fill(); g.fillStyle = NIGHT; g.font = `11px ${FONT}`; g.textAlign = 'center'; g.fillText(t, bx + bw / 2, py + (TT ? 67 : 65)); });
    const S = d.stats;
    const SB = [['SPD', S.spd], ['SHT', S.sht], ['DNK', S.dnk], ['DEF', S.def], ['STL', S.stl], ['HUS', S.hus || hustleOf(S)], ['CLU', S.clu || clutchOf(S, d)]];
    (TT ? SB.slice(0, 4) : SB).forEach(([l, v], k) => statBar(g, TT ? px + 10 : px + 50, py + 146 + k * (TT ? 22 : 12.6), l, v));
    if (d.arch && ARCHETYPES[d.arch]) { g.font = `9px ${FONT}`; const at = ARCHETYPES[d.arch].label, aw = g.measureText(at).width + 12; g.fillStyle = 'rgba(30,90,74,0.9)'; roundRect(g, px + 96 - aw / 2, py + 128, aw, 13, 6); g.fill(); g.fillStyle = '#f2cf6b'; g.textAlign = 'center'; g.fillText(at, px + 96, py + 138); }
  });
  g.restore();
}
function drawSelect(g) {
  const s = Game.sel; dim(g, 0.55);
  const head = s.step === 0 ? 'Choose your masjid' : s.step === 1 ? (s.mode === 'ovs' ? 'Choose your friend\u2019s masjid' : 'Choose your opponent') : 'Choose your player';
  g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = `28px ${FONT}`; g.fillText(head, W / 2, 50);
  g.font = `14px ${BODY}`; g.fillStyle = IVORY;
  const subs = { '2p': 'Co-op: P1 plays the captain, P2 the guard', '2v': 'Versus: P1 picks first and P2 second; each plays his captain', '2h': 'Head to head: P1 against P2, one on one, no CPU teammates', '1p': '1 player vs CPU',
    oco: 'Online, same team: you play the captain, your friend the guard', ovs: 'Online, head to head: you both play captains, CPU teammates' };
  g.fillText(subs[s.mode] || '', W / 2, 74);
  const showB = s.step >= 1;
  const ax = showB ? 40 : W / 2 - 210;
  drawTeamPanel(g, ax, 96, teamAt(s.a), s.step === 0 || s.step === 2, s.step === 2 && s.mode !== '2p' ? s.ctrl : s.mode === '2p' && s.step > 0 ? -1 : -1);
  if (showB) drawTeamPanel(g, 500, 96, teamAt(s.b), s.step === 1, -1);
  // arrows + confirm (tap targets)
  const ay = 262, lx = s.step === 1 ? 486 : ax - 14, rx = s.step === 1 ? 934 : ax + 434;
  roundButton(g, lx, ay - 12, 20, '\u2039', () => Game.selChange && Game.selChange(-1));
  roundButton(g, rx, ay - 12, 20, '\u203A', () => Game.selChange && Game.selChange(1));
  uiButton(g, W / 2 - 95, 446, 190, 40, s.step === 1 && (s.mode === 'oco' || s.mode === 'ovs') ? 'Get join code' : s.step === 2 || (s.step === 1 && (s.mode === '2p' || s.mode === '2v' || s.mode === '2h')) ? 'Tip off' : 'Confirm', selectOK, true);
  g.fillStyle = '#9fb3c8'; g.font = `13px ${BODY}`; g.fillText('\u2190 \u2192 to change, Enter to confirm, Esc to go back', W / 2, 510);
}
const BOX_COLS = ['PTS', 'REB', 'AST', 'STL', 'BLK', 'DNK', 'FG', 'FT', 'TOV', 'PF'], BOX_COLS_TOUCH = ['PTS', 'REB', 'AST', 'STL', 'BLK', 'FG', 'TOV'];
function drawBoxScore(g, y0) {
  M.teams.forEach((T, ti) => {
    const y = y0 + ti * 112;
    g.fillStyle = 'rgba(8,16,24,0.85)'; roundRect(g, 150, y, 660, 100, 10); g.fill();
    drawCrest(g, 178, y + 24, 14, T.def);
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = `15px ${FONT}`; g.fillText(T.def.name + '   ' + T.score, 200, y + 29);
    const TT = Input.touchMode && g === ctx, cols = TT ? BOX_COLS_TOUCH : BOX_COLS, cx0 = TT ? 446 : 440, cdx = TT ? 54 : 39;   // v8.6.2: phones get 7 wider columns
    g.font = `11px ${FONT}`; g.fillStyle = '#9fb3c8';
    cols.forEach((c, i) => { g.textAlign = 'center'; g.fillText(c, cx0 + i * cdx, y + 28); });
    if (!M.fmt.first21 && !TT) {
      const n = Math.max(M.fmt.periods, M.quarter);
      g.textAlign = 'left'; g.font = `12px ${FONT}`;
      for (let i = 0; i < n; i++) {
        const played = i < M.quarter, v = T.qs[i] || 0;
        g.fillStyle = '#9fb3c8'; g.fillText(periodShort(i), 200 + i * 52, y + 47);
        g.fillStyle = played ? '#fff' : '#56657a'; g.fillText(played ? String(v) : '\u2013', 200 + i * 52 + 22, y + 47);
      }
    }
    T.players.forEach((p, k) => {
      const yy = y + (TT ? 60 : 66) + k * (TT ? 26 : 22); const s = p.stats;
      g.textAlign = 'left'; g.fillStyle = IVORY; g.font = `14px ${BODY}`; g.fillText(fitText(g, p.def.name + (p.human >= 0 ? '  (P' + (p.human + 1) + ')' : ''), cx0 - 200), 178, yy);
      g.textAlign = 'center'; g.fillStyle = '#fff';
      (TT ? [s.pts, s.reb, s.ast, s.stl, s.blk, s.fgm + '/' + s.fga, s.tov || 0] : [s.pts, s.reb, s.ast, s.stl, s.blk, s.dnk, s.fgm + '/' + s.fga, (s.ftm || 0) + '/' + (s.fta || 0), s.tov || 0, s.pf || 0]).forEach((v, i) => g.fillText(String(v), cx0 + i * cdx, yy));
    });
  });
}
function drawHalftime(g) {
  dim(g, 0.7);
  g.textAlign = 'center'; g.fillStyle = GOLD; g.font = `40px ${FONT}`; g.fillText('HALFTIME', W / 2, 80);
  g.fillStyle = IVORY; g.font = `15px ${BODY}`; g.fillText('Stretch, hydrate, and catch your breath', W / 2, 108);
  drawBoxScore(g, 150);
  g.fillStyle = '#fff'; g.font = `16px ${FONT}`;
  if (Net.role === 'guest') g.fillText('Waiting for your friend to start the second half', W / 2, 420);
  else { g.fillText('Press Enter or tap for the second half', W / 2, 420); addRect(0, 0, W, H, resumeFromHalf); }
}
function drawFinal(g) {
  dim(g, 0.7);
  const w = M.winner, T = M.teams[w].def;
  g.textAlign = 'center'; g.fillStyle = GOLD; g.font = `36px ${FONT}`; g.fillText(T.name.toUpperCase() + ' WIN', W / 2, 130);
  let sub = 'Final ' + M.teams[0].score + ' \u2013 ' + M.teams[1].score;
  g.fillStyle = IVORY; g.font = `16px ${BODY}`; g.fillText(sub, W / 2, 150);
  drawBoxScore(g, 175);
  g.fillStyle = '#fff'; g.font = `16px ${FONT}`;
  if (Net.role === 'guest') g.fillText('Waiting for your friend to start a rematch', W / 2, 440);
  else { g.fillText(Net.role === 'host' ? 'Press Enter or tap to go to the rematch screen' : 'Press Enter or tap to continue', W / 2, 440); addRect(0, 0, W, H, finalContinue); }
}
function drawSettings(g) {
  dim(g, 0.72);
  g.textAlign = 'center'; g.fillStyle = GOLD; g.font = `32px ${FONT}`; g.fillText('Settings', W / 2, 110);
  g.fillStyle = IVORY; g.font = `14px ${BODY}`; g.fillText('Difficulty changes CPU reaction, decisions and timing. Player stats never change.', W / 2, 138);
  drawMenu(g, SET_ITEMS.map(s => s.label), Game.idx, 200, i => { if (i === SET_ITEMS.length - 1) goTitle(); else SET_ITEMS[i].step(1); }, SET_ITEMS.map(s => s.get()));
}
function drawHowTo(g) {
  dim(g, 0.8);
  g.textAlign = 'center'; g.fillStyle = GOLD; g.font = `30px ${FONT}`; g.fillText('How to play', W / 2, 60);
  const rows = [
    ['Move', 'W A S D', 'Arrow keys'], ['Pass  \u2022  STEAL on defense', 'J', 'Numpad 1  (or ,)'], ['Shoot  \u2022  BLOCK on defense', 'K (hold, release at the top)', 'Numpad 2  (or .)'], ['Turbo', 'L', 'Numpad 3  (or /)'], ['Crossover', 'H', 'Numpad 0  (or M)']
  ];
  g.font = `13px ${FONT}`; g.fillStyle = '#9fb3c8'; g.fillText('PLAYER 1', 520, 104); g.fillText('PLAYER 2', 770, 104);
  rows.forEach((r, i) => {
    const y = 134 + i * 30; g.textAlign = 'left'; g.fillStyle = IVORY; g.font = `15px ${BODY}`; g.fillText(r[0], 150, y);
    g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = `14px ${FONT}`; g.fillText(r[1], 520, y); g.fillText(r[2], 770, y);
  });
  const tips = [
    'Turbo + shoot near the rim to dunk. Longer dunks get bigger, slower and louder.',
    'Without the ball: pass calls for it, shoot near the rim asks your teammate for an alley-oop.',
    'Three baskets in a row and you catch fire. Some players fill a Hikmah meter. Answer its question correctly for a power-up.',
    'Change direction while dribbling for a crossover. Hold turbo for a behind-the-back.',
    'Esc or P pauses. On a phone, use the on-screen stick and buttons.'
  ];
  g.textAlign = 'left'; g.font = `14px ${BODY}`; g.fillStyle = IVORY;
  tips.forEach((t, i) => g.fillText(t, 150, 290 + i * 28));
  g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = `15px ${FONT}`; g.fillText('Press Enter or tap to go back', W / 2, 480);
  addRect(0, 0, W, H, goTitle);
}
function wrapText(g, text, x, y, maxW, lh) {
  const words = text.split(' '); let line = '', yy = y;
  for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { g.fillText(line, x, yy); line = w; yy += lh; } else line = t; }
  g.fillText(line, x, yy); return yy;
}
function drawTrivia(g) {
  const tv = Game.trivia, [q, opts] = TRIVIA[tv.qi];
  if (tv.remote && !tv.done) { dim(g, 0.5); banner(g, 'Hikmah challenge', 'Your friend is answering a question for a power-up...'); return; }
  dim(g, 0.72);
  g.fillStyle = 'rgba(12,40,44,0.97)'; roundRect(g, 150, 70, 660, 400, 16); g.fill(); g.strokeStyle = GOLD; g.lineWidth = 2; g.stroke();
  g.textAlign = 'center'; g.fillStyle = GOLD; g.font = `22px ${FONT}`; g.fillText('HIKMAH CHALLENGE', W / 2, 108);
  g.fillStyle = '#9fb3c8'; g.font = `13px ${BODY}`; g.fillText(tv.p.def.name + ' can earn a power-up', W / 2, 130);
  g.fillStyle = '#fff'; g.font = `19px ${BODY}`; wrapText(g, q, W / 2, 170, 580, 26);
  if (C && C.learned && C.learned.includes(tv.qi)) { drawBook(g, 176, 88); g.textAlign = 'left'; g.fillStyle = '#9dffb0'; g.font = `12px ${BODY}`; g.fillText('Studied', 206, 104); g.textAlign = 'center'; }
  for (let i = 0; i < 4; i++) {
    const y = 230 + i * 50, correct = tv.order[i] === 0;
    let bg = i === tv.sel && !tv.done ? (tv.sent ? 'rgba(143,227,255,0.9)' : 'rgba(232,195,90,0.9)') : 'rgba(255,255,255,0.08)';
    if (tv.done && correct) bg = 'rgba(87,214,141,0.9)'; else if (tv.done && i === tv.choice) bg = 'rgba(214,80,80,0.9)';
    g.fillStyle = bg; roundRect(g, 200, y, 560, 40, 10); g.fill();
    g.fillStyle = i === tv.sel && !tv.done ? NIGHT : '#fff'; g.textAlign = 'left'; g.font = `17px ${FONT}`; g.fillText(String(i + 1), 218, y + 27);
    g.font = `17px ${BODY}`; g.fillText(opts[tv.order[i]], 250, y + 27);
    addRect(200, y, 560, 40, () => { if (tv.remoteView) Net.guestAnswer(i); else { tv.sel = i; answerTrivia(i); } });
  }
  if (!tv.done) { g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(200, 440, 560, 6); g.fillStyle = GOLD; g.fillRect(200, 440, 560 * clamp(tv.t / 15, 0, 1), 6); }
  else { g.textAlign = 'center'; g.fillStyle = tv.correct ? '#9dffb0' : '#ffb0b0'; g.font = `17px ${FONT}`; g.fillText(fitText(g, tv.correct ? (tv.gift && NOOR_BY_ID[tv.gift] ? 'Correct! ' + NOOR_BY_ID[tv.gift].name + '. ' + NOOR_BY_ID[tv.gift].short : 'Correct!') : 'The answer: ' + opts[0], 600), W / 2, 450); }
  if (!tv.done) { g.textAlign = 'center'; g.fillStyle = '#9fb3c8'; g.font = `13px ${BODY}`; g.fillText('Press 1 to 4, or move and press Enter/K', W / 2, 462 + 0); }   // (v9.19.0: not under the answer line)
}
function drawPause(g) {
  dim(g, 0.65);
  g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = `40px ${FONT}`; g.fillText('Paused', W / 2, 190);
  drawMenu(g, [Net.role === 'guest' ? 'Keep playing' : 'Resume', Net.role ? 'Leave' : 'Quit'], Game.idx, 260, i => i === 0 ? (Game.paused = false) : M.career ? careerHub() : goTitle());
  g.fillStyle = '#9fb3c8'; g.font = `13px ${BODY}`; g.textAlign = 'center'; g.fillText('Press F for fullscreen', W / 2, 360);
}
function render(g) {
  TouchUI.update();
  Game.rects = [];
  const zoom = tween('clutchzoom', Game.clutch && !Replay.active && !broadcastOn() ? 1.07 : 1, 2.5);   // the broadcast camera already frames clutch time
  // broadcast camera: zoom about the focus point; identity for gym/menus
  // render zoom moves in fine steps: big cached layers are resampled only when the scale really changes
  const bc = broadcastOn(), rp = Replay.active && bc, Z = Math.round((rp ? Math.min(cam.zoom, 1.12) : bc ? cam.zoom : 1) * zoom * 64) / 64, fy = rp ? clamp(cam.fy, H / (2 * Z), CAM_BOTTOM - H / (2 * Z)) : bc ? cam.fy : H / 2; cam.clutchZ = zoom;
  if (bc && Z < 1.02) { g.fillStyle = VL && VL.spec.kind === 'outdoor' ? SKY[VL.spec.time].top : VL && VL.spec.kind === 'gym' ? '#474d56' : '#0a0f1a'; g.fillRect(0, 0, W, H); }   // wide shots: fill beyond the venue art
  g.save(); g.translate(W / 2, H / 2); g.scale(Z, Z); g.translate(-W / 2, -fy);
  if (Replay.active && (Game.screen === 'play' || Game.screen === 'netplay')) {
    const R = Replay.active, f = R.frames[Math.min(R.frames.length - 1, Math.floor(R.t * 60 * 0.55))];
    const restore = Replay.apply(f); drawScene(g, Game.t); restore();
  } else { const ip = interpBegin(); drawScene(g, Game.t); interpEnd(ip); }
  g.restore();
  if (bc && (Game.screen === 'play' || Game.screen === 'netplay' || Game.screen === 'title')) screenVignette(g, VL && VL.spec.kind === 'arena' ? 0.35 : 0.22);
  const s = Game.screen;
  if (s === 'play' || s === 'halftime' || s === 'final' || s === 'netplay') drawHUD(g);
  // menu screens are laid out for 960 wide: center them on wider screens
  const bleed = s === 'play' || s === 'netplay' || s === 'gym' || s === 'masjid' || s === 'musalla' || s === 'office';
  const realW = W, ox = bleed ? 0 : Math.round((W - 960) / 2);
  const narrow = on => { if (on) { g.save(); g.translate(ox, 0); W = 960; Game.ox = ox; } else { W = realW; g.restore(); Game.ox = 0; } };
  if (!bleed) narrow(true);
  if (s === 'title') {
    // push the demo back: dim it, darken the top so the logo has clear space, and set the menu on a panel
    g.fillStyle = 'rgba(6,12,20,0.5)'; g.fillRect(-400, 0, W + 800, H);
    const top = g.createLinearGradient(0, 0, 0, 250); top.addColorStop(0, 'rgba(4,8,16,0.85)'); top.addColorStop(1, 'rgba(4,8,16,0)'); g.fillStyle = top; g.fillRect(-400, 0, W + 800, 250);
    const pw = 400, px = W / 2 - pw / 2, py = 232, ph = 280;
    const pg = g.createLinearGradient(0, py, 0, py + ph); pg.addColorStop(0, 'rgba(8,16,28,0.88)'); pg.addColorStop(1, 'rgba(8,16,28,0.78)');
    g.save(); g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 30; g.fillStyle = pg; roundRect(g, px, py, pw, ph, 18); g.fill(); g.restore();
    g.strokeStyle = 'rgba(232,195,90,0.25)'; g.lineWidth = 1; roundRect(g, px, py, pw, ph, 18); g.stroke();
    drawLogo(g, 150);
    const TM = TITLE_MENU(); drawMenuStack(g, 'title', TM, 284, 42);
    g.textAlign = 'center'; g.fillStyle = 'rgba(246,236,210,0.7)'; g.font = `13px ${BODY}`;
    g.fillText(fitText(g, titleMenuHelp(TM) || 'CPU demo in progress: ' + M.teamDefs[0].name + ' vs ' + M.teamDefs[1].name, W - 60), W / 2, 522);
    g.textAlign = 'right'; g.fillStyle = 'rgba(246,236,210,0.55)'; g.font = `12px ${FONT}`; g.fillText('v' + VERSION, W - 14, 530);
  } else if (s === 'select') drawSelect(g);
  else if (s === 'venue') drawVenueSelect(g);
  else if (s === 'bests') drawBests(g);
  else if (s === 'achievements') drawAchievements(g);
  else if (s === 'about') drawAbout(g);
  else if (s === 'splash') { drawSplash(g); addRect(-400, 0, W + 800, H, () => { Game.screen = 'title'; }); }
  else if (s === 'settings') drawSettings(g);
  else if (s === 'howto') drawHowTo(g);
  else if (s === 'halftime') drawHalftime(g);
  else if (s === 'final') drawFinalScreen(g);
  else if (s === 'funmodes') drawFunModes(g);
  else if (CAREER_SCREENS.has(s)) careerRender(g);
  else if (s === 'online') drawOnline(g);
  else if (s === 'joincode') drawJoinCode(g);
  else if (s === 'hostlobby') drawHostLobby(g);
  else if (s === 'netwait') drawNetWait(g);
  else if (s === 'netplay') { if (!Game.paused) drawPauseButton(g); drawNetPlay(g); }
  else if (s === 'play') {
    if (!Game.paused && !Game.trivia && M.phase !== 'over') drawPauseButton(g);
    if (Game.paused) drawPause(g);
    if (M.mini) drawMiniResult(g);
    if (Game.trivia) { const o = Math.round((W - 960) / 2); g.save(); g.translate(o, 0); W = 960; Game.ox = o; drawTrivia(g); W = realW; Game.ox = 0; g.restore(); }
  }
  if (!bleed) narrow(false);
  if (Replay.active && (s === 'play' || s === 'netplay')) drawReplayOverlay(g);
  if (s === 'title' || s === 'settings' || (s === 'play' && Game.paused)) drawFsButton(g, s === 'play' ? W - 48 : W - 48, s === 'play' ? 50 : 8);
  drawBackButton(g);
  drawToast(g);
}

// ============================================================= MAIN LOOP
let canvas, ctx, dpr = 1, lastT = 0;
function resize() {
  W = clamp(Math.round(H * innerWidth / Math.max(1, innerHeight)), 960, 1200); layoutTouch();
  const s = Math.min(innerWidth / W, innerHeight / H);
  canvas.style.width = Math.floor(W * s) + 'px'; canvas.style.height = Math.floor(H * s) + 'px';
  const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  dpr = clamp((window.devicePixelRatio || 1) * s, 1, coarse ? 2 : 2.5);   // phones: cap resolution for smooth frame rates
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
}
// Screen transitions: when the screen changes, the last frame is kept and
// slides away while fading out over 250ms on top of the new screen.
let transCv = null;
const TRANS_T = 0.25;
function frame(now) {
  const rdt = clamp(lastT ? (now - lastT) / 1000 : STEP, 0, 0.05); lastT = now; Game.rdt = rdt;   // (v9.29.3: never negative, if a frame's timestamp is earlier than the last)
  const before = Game.screen;
  gameUpdate(rdt);
  if (Game.screen !== before && canvas.width) {
    if (!transCv || transCv.width !== canvas.width || transCv.height !== canvas.height) transCv = makeCanvas(canvas.width, canvas.height);
    const tg = transCv.getContext('2d'); tg.setTransform(1, 0, 0, 1, 0, 0); tg.clearRect(0, 0, transCv.width, transCv.height); tg.drawImage(canvas, 0, 0);
    Game.trans = TRANS_T;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  render(ctx);
  if (Game.trans > 0) {
    const k = Game.trans / TRANS_T, e = k * k * (3 - 2 * k);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = e; ctx.drawImage(transCv, -(1 - e) * 36 * dpr, 0); ctx.globalAlpha = 1;
    Game.trans -= rdt;
  }
  canvas.style.cursor = Input.mouse.on && Game.rects.some(r => Input.mouse.x >= r.x && Input.mouse.x <= r.x + r.w && Input.mouse.y >= r.y && Input.mouse.y <= r.y + r.h) ? 'pointer' : 'default';
  Input.endFrame(Game.keepInput);
  requestAnimationFrame(frame);
}
function boot() {
  canvas = document.getElementById('game'); ctx = canvas.getContext('2d');
  Input.init(canvas); addEventListener('resize', resize); resize();
  Net.init();
  goTitle(); Game.screen = 'splash'; Game.splashT = 0;             // brief logo + studio credit, then the title
  requestAnimationFrame(frame);
}

