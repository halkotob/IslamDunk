// ================================================= v9.40.0: a long list on a small screen scrolls (drawMenuList)
// A touch that starts on a list that scrolls is held back from the tap logic until it's clear what it is: it moves
// (10 CSS px or more, up or down), and it's a drag that scrolls the list a row at a time; it lifts first, and it's
// let through as the tap it was (the 9.17.7 tap logic then picks the row, as for any tap). Lists that fit are as
// before: a tap acts on touch down.
{
  const _r = render;
  render = function () { MenuFit.areas = []; return _r.apply(this, arguments); };
  const _gu = gameUpdate;
  gameUpdate = function () {
    const D = MenuFit.drag, k = menuCssK();   // (outside a frame: the base transform)
    if (D) {
      const L = MenuFit.lists[D.key];
      if (Input.touch && Input.touch.id === D.id) {
        const d = Input.touch.y - D.y;
        if (Math.abs(d) * k >= 10) D.moved = true;
        if (D.moved && L) MenuFit.first[D.key] = clamp(D.first0 - Math.round(d / L.pitch), 0, Math.max(0, L.n - L.vis));
      } else {
        MenuFit.drag = null;
        if (!D.moved) Input.taps.push({ x: D.x, y: D.y });               // a tap after all
      }
    }
    const t = Input.taps[0];
    if (t && !MenuFit.drag && Input.touch && Math.hypot(Input.touch.x - t.x, Input.touch.y - t.y) < 1) {
      const A = MenuFit.areas.find(a => t.x >= a.x && t.x <= a.x + a.w && t.y >= a.y && t.y <= a.y + a.h);
      if (A) { Input.taps.shift(); MenuFit.drag = { key: A.key, id: Input.touch.id, x: t.x, y: t.y, first0: MenuFit.first[A.key] || 0, moved: false }; }
    }
    return _gu.apply(this, arguments);
  };
}
