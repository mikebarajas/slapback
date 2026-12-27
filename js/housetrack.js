/* ------------------------------------------------------------------ *
 *  THE HOUSE TRACK: "Slack Tide"
 *  An original surf instrumental, played by code. No samples.
 *  Guitars and bass are plucked string models, drums are noise and sines,
 *  and the lead runs through a 118 ms slapback echo.
 *
 *  It is charted by the listener like any other song. No notes are placed
 *  by hand.
 * ------------------------------------------------------------------ */

const HOUSE = {
  bpm: 148,
  title: 'Slack Tide',

  // One string per section: which bars to play, in order.
  form: ['intro', 'A', 'A2', 'B', 'break', 'A', 'A2', 'outro'],

  // Lead lines. Each bar is a list of [step, midi note, length], 16 steps to the bar.
  lead: {
    intro: [
      [[0,52,6],[6,59,2],[8,57,2],[10,55,2],[12,52,4]],
      [[0,50,2],[2,52,2],[4,55,2],[6,52,2],[10,52,2],[12,55,2],[14,57,2]],
      [[0,52,6],[6,59,2],[8,57,2],[10,55,2],[12,52,4]],
      [[0,50,2],[2,52,2],[4,55,2],[6,52,2]],
    ],
    A: [
      [[0,52,6],[6,59,2],[8,57,2],[10,55,2],[12,52,4]],
      [[0,50,2],[2,52,2],[4,55,2],[6,52,2],[10,52,2],[12,55,2],[14,57,2]],
      [[0,59,6],[6,62,2],[8,59,2],[10,57,2],[12,55,4]],
      [[0,57,2],[2,61,2],[4,64,2],[6,61,2],[8,57,4],[12,55,2],[14,54,2]],
      [[0,52,6],[6,59,2],[8,57,2],[10,55,2],[12,52,4]],
      [[0,50,2],[2,52,2],[4,55,2],[6,52,2],[10,52,2],[12,55,2],[14,57,2]],
      [[0,60,4],[4,59,2],[6,57,2],[8,59,4],[12,63,2],[14,66,2]],
      [[0,64,8],[10,59,2],[12,62,2],[14,59,2]],
    ],
    A2: [
      [[0,64,2],[2,64,2],[4,67,2],[6,71,2],[8,69,2],[10,67,2],[12,64,4]],
      [[0,62,2],[2,64,2],[4,67,2],[6,64,2],[10,64,1],[11,64,1],[12,67,2],[14,69,2]],
      [[0,71,4],[4,74,2],[6,71,2],[8,69,2],[10,67,2],[12,67,4]],
      [[0,69,2],[2,73,2],[4,76,2],[6,73,2],[8,69,4],[12,67,2],[14,66,2]],
      [[0,64,2],[2,64,2],[4,67,2],[6,71,2],[8,69,2],[10,67,2],[12,64,4]],
      [[0,62,2],[2,64,2],[4,67,2],[6,69,2],[8,71,2],[10,69,2],[12,67,2],[14,66,2]],
      [[0,72,4],[4,71,2],[6,69,2],[8,71,2],[10,69,2],[12,66,2],[14,63,2]],
      [[0,64,12]],
    ],
    B: [
      [[0,64,10],[12,60,2],[14,62,2]],
      [[0,66,8],[8,64,4],[12,62,4]],
      [[0,62,10],[12,59,2],[14,60,2]],
      [[0,64,8],[8,67,8]],
      [[0,69,10],[12,67,2],[14,64,2]],
      [[0,66,8],[8,69,8]],
      [[0,71,8],[8,69,4],[12,66,4]],
      [[0,63,12],[12,59,2],[14,54,2]],
    ],
    break: [[[52,8],[54,4],[55,4]], [[57,8],[59,4],[60,4]], [[60,4],[62,4],[64,8]], [[63,4],[66,4],[69,4],[71,4]]]
      .map(runs => { let s = 0; const bar = []; for (const [m, n] of runs) for (let i = 0; i < n; i++) bar.push([s++, m, 1]); return bar; }),
    outro: [
      [[0,52,6],[6,59,2],[8,57,2],[10,55,2],[12,52,4]],
      [[0,50,2],[2,52,2],[4,55,2],[6,52,2],[10,52,2],[12,55,2],[14,57,2]],
      [[0,64,4],[6,67,4],[12,71,4]],
      [[0,64,16]],
    ],
  },

  // Chords per bar. A pair splits the bar in half.
  chords: {
    intro: ['Em', 'Em', 'Em', 'Em'],
    A: ['Em', 'Em', 'G', 'A', 'Em', 'Em', ['C', 'B7'], 'Em'],
    A2: ['Em', 'Em', 'G', 'A', 'Em', 'Em', ['C', 'B7'], 'Em'],
    B: ['Am', 'D', 'G', 'C', 'Am', 'F#', 'B7', 'B7'],
    break: ['Em', 'Am', 'C', 'B7'],
    outro: ['Em', 'Em', 'Em', 'Em'],
  },
  shapes: {
    Em: [52, 55, 59, 64], G: [55, 59, 62, 67], A: [57, 61, 64, 69], C: [55, 60, 64, 67],
    B7: [54, 57, 59, 63], Am: [57, 60, 64, 69], D: [57, 62, 66, 69], 'F#': [54, 57, 60, 64],
  },
  roots: { Em: 28, G: 31, A: 33, C: 36, B7: 35, Am: 33, D: 38, 'F#': 30 },
};

/* Render the song. Returns { left, right, duration, stems? }. `wantStems` is for testing. */
function renderHouseTrack(sr, wantStems) {
  const step = 60 / HOUSE.bpm / 4, bar = step * 16;
  const bars = HOUSE.form.reduce((n, s) => n + HOUSE.lead[s].length, 0);
  const T0 = .15, N = Math.ceil((T0 + bars * bar + 2.6) * sr);
  let r = 20261225;
  const rnd = () => { r = (r * 1664525 + 1013904223) >>> 0; return r / 2147483648 - 1; };
  const hz = m => 440 * 2 ** ((m - 69) / 12);
  const bus = () => new Float32Array(N);
  const lead = bus(), chop = bus(), bass = bus(), kit = bus(), tops = bus();

  /* A plucked string: a burst of noise going round a loop that loses a little treble each lap. */
  const pluck = (out, t, midi, dur, gain, { bright = .6, sus = .9975, damp = .985, pos = .18 } = {}) => {
    const f = hz(midi), P = sr / f - .5, L = Math.floor(P - .1), fr = P - L, ap = (1 - fr) / (1 + fr);
    const loop = new Float32Array(L), at = Math.round(t * sr), off = Math.round(dur * sr);
    let lp = 0;
    for (let i = 0; i < L; i++) { lp += (rnd() - lp) * bright; loop[i] = lp; }
    // Where along the string it is plucked: a comb that gives the twang.
    const c = Math.max(1, Math.round(L * pos)), ex = loop.slice();
    for (let i = 0; i < L; i++) loop[i] = ex[i] - ex[(i + L - c) % L] * .85;
    let mean = 0; for (const v of loop) mean += v / L; for (let i = 0; i < L; i++) loop[i] -= mean;
    let p = 0, prev = 0, ax = 0, ay = 0, loss = sus;
    const tail = Math.round(.09 * sr), len = Math.min(N - at, off + tail);
    for (let i = 0; i < len; i++) {
      if (i === off) loss = damp * .97;
      const v = loop[p], avg = (v + prev) * .5; prev = v;
      const y = ap * avg + ax - ap * ay; ax = avg; ay = y;      // allpass for the fraction of a sample
      loop[p] = y * loss;
      if (++p === L) p = 0;
      out[at + i] += v * gain * Math.min(1, i / 24) * (i > off ? 1 - (i - off) / tail : 1);    // lift the finger, no click
    }
  };

  const drum = {
    kick(t, g) {
      const at = Math.round(t * sr); let ph = 0;
      for (let i = 0; i < sr * .42 && at + i < N; i++) {
        const u = i / sr; ph += 2 * Math.PI * (48 + 115 * Math.exp(-u * 38)) / sr;
        kit[at + i] += g * (Math.sin(ph) * Math.exp(-u * 13) + rnd() * .25 * Math.exp(-u * 260));
      }
    },
    snare(t, g) {
      const at = Math.round(t * sr); let a = 0, b = 0;
      for (let i = 0; i < sr * .24 && at + i < N; i++) {
        const u = i / sr, n = rnd(); a += (n - a) * .55; b += (a - b) * .12;
        kit[at + i] += g * ((a - b) * .85 * Math.exp(-u * 19) + .42 * Math.sin(2 * Math.PI * (188 + 60 * Math.exp(-u * 60)) * u) * Math.exp(-u * 24));
      }
    },
    tom(t, g, f) {
      const at = Math.round(t * sr); let ph = 0;
      for (let i = 0; i < sr * .55 && at + i < N; i++) {
        const u = i / sr; ph += 2 * Math.PI * f * (1 + .55 * Math.exp(-u * 26)) / sr;
        kit[at + i] += g * (Math.sin(ph) * Math.exp(-u * 10) + rnd() * .1 * Math.exp(-u * 90));
      }
    },
    hat(t, g, len = .045) {
      const at = Math.round(t * sr); let a = 0, b = 0;
      for (let i = 0; i < sr * len * 5 && at + i < N; i++) {
        const n = rnd(); a += (n - a) * .8; b += (a - b) * .62;
        tops[at + i] += g * (a - b) * Math.exp(-i / sr / len);
      }
    },
    crash(t, g) { drum.hat(t, g, .42); },
  };

  // Walk through the song, bar by bar.
  let b0 = 0;
  HOUSE.form.forEach((name, si) => {
    const L = HOUSE.lead[name], last = L.length - 1, big = name === 'A2' || name === 'B';
    L.forEach((line, bi) => {
      const t = s => T0 + (b0 + bi) * bar + s * step;
      const human = () => rnd() * .0025;
      const solo = name === 'intro' && bi < 2, stops = name === 'outro' && bi === 2, end = name === 'outro' && bi === 3;

      for (const [s, m, n] of line) {
        const quick = n === 1, accent = s % 4 === 0 ? 1 : .82;
        pluck(lead, t(s) + human(), m, n * step * (quick ? .9 : .97), .5 * accent, { bright: quick ? .5 : .72, sus: m > 66 ? .9985 : .9978 });
        if (big && n >= 2 && name === 'A2') pluck(lead, t(s) + .004 + human(), m - 12, n * step * .9, .24 * accent, { bright: .5 });
      }

      const chord = s => { const c = HOUSE.chords[name][bi]; return Array.isArray(c) ? c[s < 8 ? 0 : 1] : c; };
      const strum = (s, n, g, o) => HOUSE.shapes[chord(s)].forEach((m, i) => pluck(chop, t(s) + i * .006, m, n * step, g, o));
      if (stops) for (const s of [0, 6, 12]) { strum(s, 2.4, .3, { bright: .7 }); drum.kick(t(s), .9); drum.snare(t(s), .55); drum.crash(t(s), .16); pluck(bass, t(s), 28, 3 * step, .8, { bright: .3 }); }
      else if (end) { [40, 47, 52, 55, 59, 64].forEach((m, i) => pluck(chop, t(0) + i * .013, m, 2.3, .3, { bright: .75, sus: .9988 })); drum.kick(t(0), .95); drum.crash(t(0), .26); pluck(bass, t(0), 28, 2.2, .9, { bright: .3, sus: .9985 }); }
      else if (!solo) {
        for (const s of name === 'B' ? [2, 6, 10, 14] : big ? [4, 6, 12, 14] : [4, 12]) strum(s, name === 'B' ? 1.5 : .8, .15, { bright: .8, damp: .93 });
        const root = s => HOUSE.roots[chord(s)], five = s => root(s) + (root(s) > 33 ? -5 : 7);
        for (const s of [0, 2, 4, 6, 8, 10, 12, 14]) pluck(bass, t(s) + human(), s % 8 === 4 ? five(s) : root(s), step * 1.8, s % 4 ? .62 : .78, { bright: .26, sus: .997, pos: .3 });

        const fill = bi === last && name !== 'outro' && name !== 'intro' || name === 'intro' && bi === 3;
        for (const s of name === 'break' ? [0, 4, 8, 12] : [0, 8, 10]) drum.kick(t(s), .92);
        for (const s of [4, 12]) if (!(fill && s > 7)) drum.snare(t(s) + human(), .6);
        if (!fill && name !== 'break') drum.snare(t(6) + human(), .17);
        for (let s = 0; s < 16; s += 2) if (!(fill && s > 7)) drum.hat(t(s) + human(), s % 4 ? .17 : .25, big ? .11 : .04);
        if (fill) [[8, 's'], [9, 's'], [10, 178], [11, 178], [12, 132], [13, 132], [14, 98], [15, 98]].forEach(([s, k], i) => k === 's' ? drum.snare(t(s), .36 + i * .05) : drum.tom(t(s), .5 + i * .03, k));
        if (name === 'break') for (let s = 0; s < 16; s++) drum.snare(t(s), .06 + .2 * (bi * 16 + s) / 64);
        if (bi === 0 && si > 0) drum.crash(t(0), .24);
      } else for (const s of [0, 4, 8, 12]) drum.hat(t(s), .22, .03);
    });
    b0 += L.length;
  });

  // Mix. The lead gets a touch of drive, a spring reverb and the slapback.
  const left = bus(), right = bus(), echo = Math.round(.118 * sr);
  const tank = [.0297, .0371, .0411, .0437].map(s => ({ b: new Float32Array(Math.round(s * sr)), p: 0, z: 0 }));
  let hp = 0, tone = 0, wob = 0;
  for (let i = 0; i < N; i++) {
    let g = Math.tanh(lead[i] * 2.1) * .5;
    hp += (g - hp) * .012; g -= hp;                              // thin out the bottom
    lead[i] = g;
    const e = i >= echo ? lead[i - echo] : 0;
    tone += (e - tone) * .3;                                     // tape echo is darker than the source
    const feed = (g + chop[i] * .7) * .5;
    let wet = 0;
    for (const c of tank) { const v = c.b[c.p]; c.z += (v - c.z) * .45; c.b[c.p] = feed + c.z * .77; if (++c.p === c.b.length) c.p = 0; wet += v; }
    wob += 2 * Math.PI * .8 / sr;
    const mid = bass[i] * .62 + kit[i] * .62, top = tops[i] * .8;
    left[i] = mid + g * 1.25 + tone * .34 + chop[i] * .34 + wet * .1 + top * .8;
    right[i] = mid + g * .98 + tone * .66 + chop[i] * .62 - wet * .1 + top;
  }
  let peak = 0;
  for (let i = 0; i < N; i++) {
    left[i] = Math.tanh(left[i] * 1.05); right[i] = Math.tanh(right[i] * 1.05);
    peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  }
  const g = .92 / peak, fade = Math.round(1.6 * sr);
  for (let i = 0; i < N; i++) { const k = g * Math.min(1, (N - i) / fade); left[i] *= k; right[i] *= k; }
  return { left, right, duration: N / sr, stems: wantStems ? { lead, chop, bass, kit, tops } : null };
}
