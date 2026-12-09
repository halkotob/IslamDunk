// Steam (docs/plans/steam.md; tests/run.mjs registers them):
//   steam-ach   every achievement has a Steam API name (A-Z, 0-9, _), no two share one (src/core/steam-link.js sends
//               them by name; Steamworks needs each set up: tools/steam-achievements.mjs), and the web build has Steam off
export function steamTests({ newContext, open }) {
  const T = {};
  T['steam-ach'] = async ({ browser, base }) => {
    const errs = [], ctx = await newContext(browser), p = await open(ctx, base + '/', errs, 'steam-ach');
    const r = await p.evaluate(() => { const seen = new Set(), bad = [], dup = [];
      for (const a of ACHIEVEMENTS) { if (!/^[A-Z0-9_]{1,64}$/.test(a.api || '')) bad.push(a.id); else if (seen.has(a.api)) dup.push(a.api); else seen.add(a.api); }
      return { n: ACHIEVEMENTS.length, bad, dup, steamOn: STEAM.on }; });
    await ctx.close();
    return { ok: r.n >= 40 && !r.bad.length && !r.dup.length && r.steamOn === false && !errs.length, detail: [JSON.stringify(r), ...errs] };
  };
  return T;
}
