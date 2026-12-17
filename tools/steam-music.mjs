// node tools/steam-music.mjs [--out release/steam/music] [--lufs -18]
//
// Music sketches for the pitch (docs/steam/pitch-arcade.md; follow-up AU1): made by code like the game's sounds,
// rendered offline in the browser (OfflineAudioContext), then levelled with ffmpeg (integrated --lufs, a -2.5 dB limiter so
// the MP3's peaks stay under -1 dBTP) into MP3s. Percussion and voices first: many Muslim players avoid musical instruments (AU1), so the
// default mixes are frame drum (daf), darbuka, claps, snaps, stomps, shakers and crowd chants only. One instrumental
// layer (an arcade synth bass and lead) is rendered on its own, as an option to compare, never mixed in by default.
//   tip-off      the menus: 100 BPM, laid back, the daf and snaps, a chant every four bars
//   fast-break   a game: 128 BPM, the darbuka's maqsum; three stems that stack with the game's intensity:
//                  base (daf, shaker) -> drive (darbuka, claps, stomps) -> hype (chants, rolls)
//   on-fire      the last minute or a hot streak: 150 BPM, big drums, rolls, call and answer
// Writes <cue>.mp3 (the mix), fast-break-<stem>.mp3, fast-break-with-synth.mp3 (the instrumental option).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(ROOT, arg('--out', 'release/steam/music')), LUFS = +arg('--lufs', -18);
fs.mkdirSync(OUT, { recursive: true });
const SR = 44100;

const browser = await chromium.launch();
const p = await browser.newPage();
await p.setContent('<html><body></body></html>');
const renders = await p.evaluate(async SR => {
  // ---------------------------------------------------------------- the kit (every voice is a function of time)
  let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const noiseBuf = ac => { const b = ac.createBuffer(1, SR * 2, SR), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1; return b; };
  function kit(ac, out) {
    const NB = noiseBuf(ac);
    const env = (gain, t, a, d, peak) => { gain.gain.setValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(peak, t + a); gain.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
    const noise = (t, dur, type, f, q, peak, a = 0.002, pan = 0) => {
      const s = ac.createBufferSource(); s.buffer = NB; s.loopStart = rnd(); const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const g = ac.createGain(); env(g, t, a, dur, peak); const pn = ac.createStereoPanner(); pn.pan.value = pan;
      s.connect(fl).connect(g).connect(pn).connect(out); s.start(t, rnd() * 1.5); s.stop(t + a + dur + 0.05);
    };
    const tone = (t, f0, f1, dur, peak, type = 'sine', pan = 0, a = 0.002) => {
      const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + Math.min(dur, 0.12));
      const g = ac.createGain(); env(g, t, a, dur, peak); const pn = ac.createStereoPanner(); pn.pan.value = pan;
      o.connect(g).connect(pn).connect(out); o.start(t); o.stop(t + a + dur + 0.05);
    };
    const K = {
      dum: (t, v = 1) => { tone(t, 150, 78, 0.38, 0.6 * v); noise(t, 0.03, 'lowpass', 900, 0.7, 0.25 * v); },                     // the daf's deep centre
      daf: (t, v = 1) => { tone(t, 420, 330, 0.09, 0.25 * v, 'triangle', -0.15); noise(t, 0.05, 'bandpass', 2400, 1.2, 0.35 * v, 0.002, -0.15); K.ring(t, 0.6 * v); },   // the daf's edge
      ring: (t, v = 1) => { for (let i = 0; i < 4; i++) noise(t + i * 0.011, 0.08, 'highpass', 7000, 0.8, 0.07 * v, 0.001, 0.3); },   // its jingles
      doum: (t, v = 1) => { tone(t, 120, 64, 0.32, 0.62 * v); noise(t, 0.02, 'lowpass', 600, 0.7, 0.2 * v); },                     // the darbuka
      tek: (t, v = 1, pan = 0.2) => { tone(t, 1180, 900, 0.05, 0.22 * v, 'sine', pan); noise(t, 0.035, 'highpass', 3200, 0.9, 0.58 * v, 0.001, pan); },
      ka: (t, v = 1) => K.tek(t, 0.45 * v, -0.25),
      clap: (t, v = 1) => { for (const [dt, k] of [[0, 0.6], [0.009, 0.7], [0.019, 1]]) noise(t + dt, dt < 0.015 ? 0.012 : 0.16, 'bandpass', 1500, 1.1, 0.8 * v * k, 0.001, (rnd() - 0.5) * 0.4); },
      snap: (t, v = 1) => noise(t, 0.04, 'bandpass', 2600, 2.5, 0.5 * v, 0.001, 0.35),
      stomp: (t, v = 1) => { tone(t, 95, 45, 0.22, 0.85 * v); noise(t, 0.08, 'lowpass', 300, 0.8, 0.5 * v); },
      taiko: (t, v = 1) => { tone(t, 110, 52, 0.75, 0.8 * v); noise(t, 0.12, 'lowpass', 500, 0.7, 0.35 * v); },
      shaker: (t, v = 1) => noise(t, 0.045, 'highpass', 5500, 0.7, 0.26 * v, 0.008, 0.45),
      roll: (t, dur, v = 1) => { const n = Math.round(dur / 0.045); for (let i = 0; i < n; i++) K.tek(t + i * dur / n, v * (0.3 + 0.7 * i / n), (i % 2 ? 0.3 : -0.3)); },
      riser: (t, dur, v = 1) => { const s = ac.createBufferSource(); s.buffer = NB; const fl = ac.createBiquadFilter(); fl.type = 'bandpass'; fl.Q.value = 2; fl.frequency.setValueAtTime(400, t); fl.frequency.exponentialRampToValueAtTime(6000, t + dur);
        const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35 * v, t + dur); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05); s.connect(fl).connect(g).connect(out); s.start(t); s.stop(t + dur + 0.1); },
      // a crowd shout ("HEY!" / "HO!"): several voices, each a buzz through the vowel's formants, a breath on the front
      shout: (t, vowel = 'eh', v = 1, n = 7, dur = 0.24) => {
        const F = vowel === 'oh' ? [[500, 8, 1], [850, 9, 0.55], [2600, 12, 0.18]] : vowel === 'ay' ? [[650, 8, 1], [1750, 10, 0.6], [2600, 12, 0.3]] : [[580, 8, 1], [1800, 10, 0.55], [2500, 12, 0.3]];
        for (let i = 0; i < n; i++) {
          const tt = t + rnd() * 0.035, f = 150 + rnd() * 120, o = ac.createOscillator(); o.type = 'sawtooth';
          o.frequency.setValueAtTime(f * 1.12, tt); o.frequency.exponentialRampToValueAtTime(f * 0.9, tt + dur);
          const g = ac.createGain(); env(g, tt, 0.025, dur, 0.15 * v); const pn = ac.createStereoPanner(); pn.pan.value = (rnd() - 0.5) * 1.2;
          for (const [ff, q, k] of F) { const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = ff * (0.95 + rnd() * 0.1); bp.Q.value = q; const kg = ac.createGain(); kg.gain.value = k * 3; o.connect(bp).connect(kg).connect(g); }
          g.connect(pn).connect(out); o.start(tt); o.stop(tt + dur + 0.1);
          noise(tt, 0.05, 'bandpass', 2200, 1, 0.06 * v, 0.004, (rnd() - 0.5));
        }
      },
      cheer: (t, dur, v = 1) => { noise(t, dur, 'bandpass', 1400, 0.6, 0.18 * v, dur * 0.3, -0.3); noise(t + 0.05, dur, 'bandpass', 1900, 0.6, 0.16 * v, dur * 0.35, 0.3); for (let i = 0; i < 5; i++) K.shout(t + i * dur / 6, i % 2 ? 'oh' : 'ay', 0.45 * v, 5, 0.35); },
      // the optional instrumental layer: an arcade bass and lead (square and saw)
      bass: (t, f, dur, v = 1) => { const o = ac.createOscillator(); o.type = 'square'; o.frequency.value = f; const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(1800, t); lp.frequency.exponentialRampToValueAtTime(300, t + dur);
        const g = ac.createGain(); env(g, t, 0.004, dur, 0.22 * v); o.connect(lp).connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05); },
      lead: (t, f, dur, v = 1) => { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const o2 = ac.createOscillator(); o2.type = 'square'; o2.frequency.value = f * 1.005;
        const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; const g = ac.createGain(); env(g, t, 0.006, dur, 0.09 * v); const pn = ac.createStereoPanner(); pn.pan.value = 0.15;
        o.connect(lp); o2.connect(lp); lp.connect(g).connect(pn).connect(out); o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05); },
    };
    return K;
  }
  async function render(secs, compose) {
    const ac = new OfflineAudioContext(2, Math.ceil(secs * SR), SR);
    const bus = ac.createGain(); bus.gain.value = 0.8;
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.18;   // glue, not a limiter (ffmpeg levels)
    bus.connect(comp).connect(ac.destination);
    seed = 11; compose(kit(ac, bus));
    const b = await ac.startRendering(); return [Array.from(b.getChannelData(0)), Array.from(b.getChannelData(1))];
  }
  const grid = (bpm, bars, fn) => { const s16 = 60 / bpm / 4; for (let bar = 0; bar < bars; bar++) for (let st = 0; st < 16; st++) fn(bar, st, 0.25 + (bar * 16 + st) * s16, s16); };
  const R = {};

  // ---- tip-off: the menus
  R['tip-off'] = await render(30, K => grid(100, 12, (bar, st, t, s) => {
    if (st === 0 || st === 7 || st === 10) K.dum(t, st ? 0.75 : 1);
    if (st === 4 || st === 12) { K.daf(t); K.snap(t + 0.004, 0.8); }
    if (st % 2 === 1) K.ring(t, 0.35);
    if (bar >= 2 && st === 14 && bar % 2) K.clap(t, 0.7);
    if (bar % 4 === 3 && st === 12) K.shout(t, 'eh', 0.9);
    if (bar === 11 && st === 0) { K.taiko(t); K.cheer(t + 0.1, 1.6, 0.7); }
  }));

  // ---- fast-break: a game, as three stems (each rendered alone) and the mix
  const fb = { bpm: 128, bars: 16 };
  const base = K => grid(fb.bpm, fb.bars, (bar, st, t) => {
    if (st === 0 || st === 8) K.dum(t, st ? 0.8 : 1); if (st === 4 || st === 12) K.daf(t, 0.8);
    K.shaker(t, st % 4 === 2 ? 1 : 0.5);
  });
  const drive = (K, full) => grid(fb.bpm, fb.bars, (bar, st, t) => {
    if (!full && bar < 4) return;
    // maqsum: DOUM tek . tek DOUM . tek . (in eighths), with ka ghosts between
    if (st === 0 || st === 8) K.doum(t); if (st === 2 || st === 6 || st === 12) K.tek(t); if (st % 2 === 1) K.ka(t, 0.6);
    if (st === 4 || st === 12) K.clap(t); if (st === 0 || (st === 14 && bar % 2)) K.stomp(t, 0.8);
  });
  const hype = (K, full) => grid(fb.bpm, fb.bars, (bar, st, t, s) => {
    if (!full && bar < 8) return;
    if (bar % 2 === 1 && st === 12) K.shout(t, 'eh', 1);                       // HEY!
    if (bar % 4 === 2 && (st === 0 || st === 6)) K.shout(t, 'oh', 0.8);         // HO! HO!
    if (bar % 4 === 3 && st === 8) K.roll(t, s * 8, 0.9);
    if (!full && bar === 15 && st === 0) K.riser(t, s * 15, 0.8);
  });
  const synth = K => grid(fb.bpm, fb.bars, (bar, st, t, s) => {                // the optional instrumental layer
    const root = [55, 55, 65.41, 49][Math.floor(bar / 2) % 4];
    if ([0, 3, 6, 10, 12].includes(st)) K.bass(t, root, s * 1.6);
    if (bar >= 4 && st % 2 === 0) { const arp = [1, 1.5, 2, 2.5, 3, 2.5, 2, 1.5][(st / 2) % 8]; K.lead(t, root * 4 * arp, s * 1.4, bar >= 8 ? 1 : 0.6); }
  });
  const fbSecs = 0.25 + fb.bars * 16 * 60 / fb.bpm / 4 + 1.5;
  R['fast-break-base'] = await render(fbSecs, base);
  // (the stems play the whole loop: the game fades them in and out; the mix below builds in time)
  R['fast-break-drive'] = await render(fbSecs, K => drive(K, true));
  R['fast-break-hype'] = await render(fbSecs, K => hype(K, true));
  R['fast-break-synth'] = await render(fbSecs, synth);
  R['fast-break'] = await render(fbSecs, K => { base(K); drive(K); hype(K); const end = 0.25 + fb.bars * 16 * 60 / fb.bpm / 4; K.taiko(end); K.cheer(end + 0.05, 1.2, 0.8); });
  R['fast-break-with-synth'] = await render(fbSecs, K => { base(K); drive(K); hype(K); synth(K); const end = 0.25 + fb.bars * 16 * 60 / fb.bpm / 4; K.taiko(end); K.cheer(end + 0.05, 1.2, 0.8); });

  // ---- on-fire: the last minute
  R['on-fire'] = await render(28, K => grid(150, 16, (bar, st, t, s) => {
    if (st % 4 === 0) K.taiko(t, st === 0 ? 1 : 0.7); if (st % 4 === 2) K.doum(t, 0.6);
    if (st === 4 || st === 12) { K.clap(t); K.daf(t, 0.7); } K.shaker(t, st % 2 ? 0.5 : 0.9);
    if (st % 2 === 1) K.ka(t, 0.7);
    if (bar % 2 === 0 && (st === 0 || st === 4)) K.shout(t, 'oh', 0.8);        // HO! HO!
    if (bar % 2 === 0 && st === 8) K.shout(t, 'eh', 1.1);                       // HEY!
    if (bar % 4 === 3 && st === 8) K.roll(t, s * 8, 1);
    if (bar === 12 && st === 0) K.riser(t, s * 64, 0.9);
    if (bar === 15 && st === 15) { K.taiko(t + s, 1.2); K.cheer(t + s, 1.8, 1); }
  }));
  return R;
}, SR);
await browser.close();

// write 16-bit WAVs, then level each with ffmpeg's loudnorm into an MP3
const wav = (L, Rr) => { const n = L.length, b = Buffer.alloc(44 + n * 4); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 4); b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(Rr[i] * 32767))), 46 + i * 4); } return b; };
const summary = [];
const measure = f => { let o = ''; try { execFileSync('ffmpeg', ['-hide_banner', '-nostats', '-i', f, '-af', 'ebur128', '-f', 'null', '-'], { stdio: ['ignore', 'ignore', 'pipe'] }); } catch (e) { o = String(e.stderr || ''); }
  if (!o) o = String(execFileSync('sh', ['-c', `ffmpeg -hide_banner -nostats -i "${f}" -af ebur128 -f null - 2>&1`]));
  const m = o.match(/I:\s+(-?[\d.]+) LUFS\s*$/m) || [...o.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].pop(); return m ? +m[1] : null; };
// a stem keeps its level against the others (they're summed in the game), so a family shares one gain: the mix's
const family = n => n.startsWith('fast-break') ? 'fast-break' : n;
const wavs = {};
for (const [name, [L, Rr]] of Object.entries(renders)) { const w = path.join(OUT, name + '.wav'); fs.writeFileSync(w, wav(L, Rr)); wavs[name] = [w, L.length]; }
const gain = {};
for (const name of Object.keys(wavs)) { const fam = family(name); if (gain[fam] == null) { const I = measure(wavs[fam][0]); gain[fam] = I == null ? 0 : LUFS - I; } }
for (const [name, [w, n]] of Object.entries(wavs)) {
  const m = path.join(OUT, name + '.mp3'), g = gain[family(name)];
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', w, '-af', `volume=${g.toFixed(2)}dB,alimiter=limit=0.75:level=disabled`, '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '192k', m]);
  summary.push(`${name} ${(n / SR).toFixed(1)} s`);
}
for (const [w] of Object.values(wavs)) fs.rmSync(w);
console.log(`steam-music: ${summary.join(', ')} -> ${path.relative(ROOT, OUT)} (each mix levelled to ${LUFS} LUFS with a -2.5 dB limiter (MP3 encoding adds a little); the fast-break stems share the mix's gain)`);
