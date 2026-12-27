/* ------------------------------------------------------------------ *
 *  THE LISTENER
 *  Sound goes in as raw samples, notes come out.
 *
 *  The same code charts a live browser tab and a file on disk. It never
 *  needs the whole song: it decides each stretch of the chart using a few
 *  seconds of sound on either side, which is exactly what the tape delay
 *  buys us in live play.
 *
 *  Steps, in order:
 *    1. A spectrum every 10 ms, squeezed into log spaced bands.
 *    2. Flux: how much new energy showed up in each band. Peaks are attacks.
 *    3. Beat tracking over the flux, so easier charts can favour the beat.
 *    4. A pitch guess for each attack, so lanes follow the tune.
 *    5. Selection: keep the attacks that fit the chosen difficulty.
 * ------------------------------------------------------------------ */

const FFT_SIZE = 2048;
const HOPS_PER_SEC = 100;
const LEAD = .6;               // how much to favour the tune over the drums, 0 to 1

const LEVELS = {
  easy:   { name: 'Easy',   lanes: 3, floor: 0.44,  cut: 0.40, chords: 0,    travel: 2.3 },
  medium: { name: 'Medium', lanes: 4, floor: 0.225, cut: 0.32, chords: 0.10, travel: 2.0 },
  hard:   { name: 'Hard',   lanes: 5, floor: 0.145, cut: 0.24, chords: 0.18, travel: 1.65 },
  expert: { name: 'Expert', lanes: 5, floor: 0.085, cut: 0.15, chords: 0.22, travel: 1.4 },
};

/* Real input FFT. Writes n/2 magnitudes. */
function makeFFT(n) {
  const h = n >> 1, cos = new Float32Array(h), sin = new Float32Array(h);
  const rev = new Uint16Array(h), re = new Float32Array(h), im = new Float32Array(h);
  const bits = Math.log2(h);
  for (let i = 0; i < h; i++) {
    cos[i] = Math.cos(2 * Math.PI * i / n);
    sin[i] = Math.sin(2 * Math.PI * i / n);
    let r = 0;
    for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
    rev[i] = r;
  }
  return function magnitudes(x, mag) {
    for (let i = 0; i < h; i++) { const r = rev[i]; re[r] = x[2 * i]; im[r] = x[2 * i + 1]; }
    for (let size = 2; size <= h; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < h; i += size) {
        for (let j = i, k = 0; j < i + half; j++, k += step) {
          const l = j + half;
          const tr = re[l] * cos[k] + im[l] * sin[k], ti = im[l] * cos[k] - re[l] * sin[k];
          re[l] = re[j] - tr; im[l] = im[j] - ti; re[j] += tr; im[j] += ti;
        }
      }
    }
    mag[0] = Math.abs(re[0] + im[0]);
    for (let k = 1; k < h; k++) {
      const m = h - k;
      const er = (re[k] + re[m]) * .5, ei = (im[k] - im[m]) * .5;
      const or = (im[k] + im[m]) * .5, oi = (re[m] - re[k]) * .5;
      const r = er + cos[k] * or + sin[k] * oi, i = ei + cos[k] * oi - sin[k] * or;
      mag[k] = Math.sqrt(r * r + i * i);
    }
  };
}

const hann = n => Float32Array.from({ length: n }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / n));

/* A typed array that grows. */
class Track {
  constructor(width = 1, Type = Float32Array) { this.w = width; this.T = Type; this.a = new Type(4096 * width); this.n = 0; }
  row() {
    if ((this.n + 1) * this.w > this.a.length) { const b = new this.T(this.a.length * 2); b.set(this.a); this.a = b; }
    return (this.n++) * this.w;
  }
  push(v) { this.a[this.row()] = v; }
}

class Listener {
  /* onRow(frame, bytes, offset) is called with each new spectrum row, for drawing on the tape. */
  constructor(sampleRate, onRow) {
    this.sr = sampleRate;
    this.hop = Math.round(sampleRate / HOPS_PER_SEC);
    this.dt = this.hop / sampleRate;
    this.onRow = onRow || null;

    this.fft = makeFFT(FFT_SIZE);
    this.win = hann(FFT_SIZE);
    this.buf = new Float32Array(FFT_SIZE);
    this.mag = new Float32Array(FFT_SIZE / 2);

    // Log spaced bands, 12 to the octave, each at least one bin wide.
    const hz = sampleRate / FFT_SIZE, edges = [2];
    for (let f = 45; f < 15000; f *= 2 ** (1 / 12)) {
      const e = Math.round(f / hz);
      if (e > edges[edges.length - 1]) edges.push(e);
    }
    this.edges = edges;
    this.B = edges.length - 1;
    this.freq = Float32Array.from({ length: this.B }, (_, b) => hz * (edges[b] + edges[b + 1] - 1) / 2);
    this.zone = Array.from(this.freq, f => f < 170 ? 0 : f < 700 ? 1 : f < 3600 ? 2 : 3);
    // Lead instruments and voices matter most, hats least.
    this.zoneGain = [0.85, 1.0, 1.15, 0.5];

    // The last seconds of raw sound, kept for pitch guesses only.
    this.ring = new Float32Array(1 << 19);          // about 11 s
    this.written = 0;                               // samples received
    this.nextFrame = 0;

    this.past = [new Float32Array(this.B), new Float32Array(this.B)];
    this.now = new Float32Array(this.B);
    this.jump = new Float32Array(this.B);
    this.peak = 1e-3;

    this.flux = new Track(); this.tune = new Track(); this.bass = new Track(); this.air = new Track(); this.level = new Track();
    this.rows = new Track(this.B, Uint8Array);

    this.hits = [];            // every attack found
    this.picked = 0;           // frames already searched for attacks
    this.beats = [];           // committed beat times
    this.period = 0;           // seconds per beat, 0 while unknown
    this.trust = 0;            // 0 to 1, how much to believe the beat

    const P = 8192;
    this.pfft = makeFFT(P); this.votes = new Float32Array(180);
    this.pbuf = new Float32Array(P); this.pa = new Float32Array(P / 2); this.pb = new Float32Array(P / 2);
  }

  /* Forget the attacks and beats but keep the sound, so the same song can be charted again. */
  rewind() { this.hits = []; this.picked = 0; this.beats = []; this.period = 0; this.trust = 0; this.ac = null; }

  get time() { return this.written / this.sr; }                       // sound received, seconds
  timeOf(frame) { return frame * this.dt; }

  /* ---- 1 and 2: spectrum and flux --------------------------------- */

  push(samples) {
    const mask = this.ring.length - 1;
    let i = 0;
    while (i < samples.length) {
      // Copy up to the next frame boundary, then analyse that frame.
      const due = this.nextFrame * this.hop + FFT_SIZE / 2;
      const take = Math.min(samples.length - i, due - this.written);
      for (let k = 0; k < take; k++) this.ring[(this.written + k) & mask] = samples[i + k];
      this.written += take; i += take;
      if (this.written === due) this.frame();
    }
  }

  /* Read n samples starting at an absolute sample index. Zero outside what we hold. */
  read(start, n, out) {
    if (this.whole) { for (let i = 0; i < n; i++) out[i] = this.whole[start + i] || 0; return; }
    const mask = this.ring.length - 1, oldest = this.written - this.ring.length;
    for (let i = 0; i < n; i++) {
      const s = start + i;
      out[i] = s < 0 || s < oldest || s >= this.written ? 0 : this.ring[s & mask];
    }
  }

  frame() {
    const f = this.nextFrame++, { buf, win, mag, now, B, edges } = this;
    this.read(f * this.hop - FFT_SIZE / 2, FFT_SIZE, buf);
    let e = 0;
    for (let i = 0; i < FFT_SIZE; i++) { e += buf[i] * buf[i]; buf[i] *= win[i]; }
    this.fft(buf, mag);

    let top = 0;
    for (let b = 0; b < B; b++) {
      let s = 0;
      for (let k = edges[b]; k < edges[b + 1]; k++) s += mag[k];
      now[b] = s / (edges[b + 1] - edges[b]);
      if (now[b] > top) top = now[b];
    }
    // Slow automatic gain, so a quiet YouTube volume slider charts like a loud one.
    this.peak = Math.max(top, this.peak * 0.9993, 0.05);
    const g = 900 / this.peak;

    // Flux against the frame 20 ms ago, forgiving one band of vibrato either way.
    const old = this.past[0];
    let sum = 0, bass = 0, air = 0;
    const r = this.rows.row(), bytes = this.rows.a;
    let left = Math.log10(1 + g * old[0]), mid = left;
    for (let b = 0; b < B; b++) {
      const right = b + 1 < B ? Math.log10(1 + g * old[b + 1]) : mid;
      const v = Math.log10(1 + g * now[b]);
      const d = v - Math.max(left, mid, right);
      this.jump[b] = d > 0 ? d : 0;
      if (d > 0) {
        const z = this.zone[b];
        sum += d * this.zoneGain[z];
        if (z === 0) bass += d; else if (z === 3) air += d;
      }
      bytes[r + b] = Math.min(255, v * 86);
      left = mid; mid = right;
    }
    // Tune: jumps that stand out from their neighbours in pitch. A drum lifts everything at
    // once and mostly cancels here, a voice or a guitar lifts a few narrow bands.
    let tune = 0, run = 0;
    const J = this.jump, W = 4;
    for (let b = 0; b < W; b++) run += J[b];
    for (let b = 0; b < B; b++) {
      if (b + W < B) run += J[b + W];
      if (b - W - 1 >= 0) run -= J[b - W - 1];
      if (this.freq[b] > 260 && this.zone[b] < 3) tune += Math.max(0, J[b] - 1.25 * run / (2 * W + 1));
    }
    this.flux.push(sum); this.tune.push(tune); this.bass.push(bass); this.air.push(air);
    this.level.push(Math.sqrt(e / FFT_SIZE));
    if (this.onRow) this.onRow(f, bytes, r);

    this.past[0] = this.past[1]; this.past[1] = now; this.now = old;
  }

  /* ---- attacks ----------------------------------------------------- */

  /* `heard` is the frame we may look up to. In live play that is simply the newest one. */
  findHits(heard = this.flux.n) {
    const F = this.flux.a, n = heard, REACH = 3, AVG = 12;
    for (let i = Math.max(this.picked, AVG); i < n - AVG; i++) {
      this.picked = i + 1;
      const v = F[i];
      if (v < 0.35) continue;
      let ok = true;
      for (let k = 1; k <= REACH && ok; k++) if (F[i - k] >= v || F[i + k] > v) ok = false;
      if (!ok) continue;
      let mean = 0;
      for (let k = -AVG; k <= AVG; k++) mean += F[i + k];
      mean /= 2 * AVG + 1;
      const s = v - mean;
      if (s < 0.25) continue;
      const a = F[i - 1], c = F[i + 1], bend = a - 2 * v + c;
      const shift = bend < 0 ? .5 * (a - c) / bend : 0;
      const T = this.tune.a;
      let tm = 0, tune = 0;
      for (let k = -AVG; k <= AVG; k++) tm += T[i + k];
      for (let k = -1; k <= 3; k++) tune += Math.max(0, T[i + k] - tm / (2 * AVG + 1));
      this.hits.push({ t: this.timeOf(i + shift) + Listener.LAG, f: i, s, lead: (tune + .3) / s ** .3, bass: this.bass.a[i], air: this.air.a[i] });
    }
  }

  /* ---- 3: the beat -------------------------------------------------- */

  /* Autocorrelation of a stretch of pulse: how alike is the music to itself, `lag` frames later? */
  selfSimilar(o) {
    const lo = Math.round(.08 / this.dt), N = Math.round(5.1 / this.dt), ac = new Float32Array(N), n = o.length;
    for (let lag = lo; lag < N && lag < n / 2; lag++) {
      let s = 0;
      for (let i = lag; i < n; i++) s += o[i] * o[i - lag];
      ac[lag] = s / (n - lag);
    }
    return ac;
  }

  /* The pulse: flux with extra weight on the kick drum, slow drift removed, scaled to unit size. */
  pulse(base, n) {
    const span = n - base, o = new Float32Array(span), F = this.flux.a, K = this.bass.a, A = this.air.a;
    const raw = j => F[j] + 1.1 * K[j] - .25 * A[j];
    let drift = raw(base), sd = 0;
    for (let i = 0; i < span; i++) {
      const j = base + i;
      const v = (raw(Math.max(0, j - 1)) + 2 * raw(j) + raw(Math.min(n - 1, j + 1))) / 4;
      drift += (v - drift) * 0.02;
      o[i] = Math.max(0, v - drift);
      sd += o[i] * o[i];
    }
    sd = Math.sqrt(sd / span) || 1;
    for (let i = 0; i < span; i++) o[i] /= sd;
    return o;
  }

  /* With a whole file in hand, read its tempo once from start to finish. */
  readTempo() {
    const n = this.flux.n, win = Math.round(12 / this.dt);
    if (n < win) return;
    let sum = null, k = 0;
    for (let b = 0; b + win <= n; b += win >> 1, k++) {
      const ac = this.selfSimilar(this.pulse(b, b + win));
      if (!sum) sum = ac; else for (let i = 0; i < ac.length; i++) sum[i] += ac[i];
    }
    for (let i = 0; i < sum.length; i++) sum[i] /= k;
    this.song = sum;
  }

  trackBeat(until, heard = this.flux.n) {
    const n = heard, span = Math.min(n, Math.round(13 / this.dt));
    if (span * this.dt < 4) return;
    const base = n - span, o = this.pulse(base, n);

    // Tempo: averaged over the song so far. A real beat also repeats at two, three and four
    // times its length and splits evenly, so ask for all of that.
    const ac = this.selfSimilar(o), N = ac.length;
    if (!this.ac) this.ac = ac.slice();
    for (let i = 0; i < N; i++) {
      ac[i] = this.ac[i] += (ac[i] - this.ac[i]) * .06;
      if (this.song) ac[i] = .35 * ac[i] + .65 * this.song[i];
    }
    const at = l => { const i = Math.round(l), r = l > 60 ? 2 : 1; let m = 0; for (let j = i - r; j <= i + r; j++) if (ac[j] > m) m = ac[j]; return m; };
    const lo = Math.round(0.27 / this.dt), hi = Math.round(1.25 / this.dt);
    let best = 0, bestLag = 0;
    for (let lag = lo; lag <= hi; lag++) {
      const p = lag * this.dt;
      let v = ac[lag] + .5 * at(2 * lag) + .4 * at(3 * lag) + .25 * at(4 * lag) + .35 * at(lag / 2) + .1 * at(lag / 3);
      v *= Math.exp(-.5 * (Math.log2(p / 0.5) / .8) ** 2);          // people like 85 to 170 bpm
      if (this.period) v *= 1 + .12 * Math.exp(-.5 * (Math.log2(p / this.period) / .03) ** 2);
      if (v > best) { best = v; bestLag = lag; }
    }
    if (!bestLag) return;
    const y0 = ac[bestLag - 1], y1 = ac[bestLag], y2 = ac[bestLag + 1], bend = y0 - 2 * y1 + y2;
    const lag = bestLag + (bend < 0 ? Math.max(-.5, Math.min(.5, .5 * (y0 - y2) / bend)) : 0);
    this.period = lag * this.dt;

    // Beats: the chain of moments that best lands on attacks while keeping an even step.
    // It grows out of the last beat we committed to, so the grid never jumps between updates.
    const mine = this.beats, TIGHT = 90;
    const last = mine.length ? mine[mine.length - 1] : -1;
    let start = 0;
    if (last >= 0) start = Math.round((last - Listener.LAG) / this.dt) - base;
    if (start < 0 || start > span - lag) start = Math.max(0, Math.min(start, span - 1));
    const score = new Float32Array(span).fill(last >= 0 ? -1e6 : 0), from = new Int32Array(span).fill(-1);
    if (last >= 0) score[start] = 0;
    for (let i = start + (last >= 0 ? 1 : 0); i < span; i++) {
      let bs = last >= 0 ? -1e6 : 0, bj = -1;
      const a = Math.max(start, Math.round(i - 1.6 * lag)), b = Math.round(i - .62 * lag);
      for (let j = a; j <= b; j++) {
        const l = Math.log((i - j) / lag), v = score[j] - TIGHT * l * l;
        if (v > bs) { bs = v; bj = j; }
      }
      score[i] = o[i] + bs; from[i] = bj;
    }
    let end = span - 1, top = -Infinity;
    for (let i = Math.max(start, span - Math.round(lag * 1.1)); i < span; i++) if (score[i] > top) { top = score[i]; end = i; }
    const chain = [];
    for (let i = end; i >= 0; i = from[i]) chain.push(i);
    chain.reverse();

    // Trust: how much more flux sits on the beats than between them, over the whole window.
    let on = 0, off = 0, k = 0;
    const near = i => { i = Math.round(i); return i > 0 && i < span - 1 ? Math.max(o[i - 1], o[i], o[i + 1]) : 0; };
    const grid = mine.slice(-16).map(t => (t - Listener.LAG) / this.dt - base).filter(i => i > 1).concat(chain.slice(last >= 0 ? 1 : 0));
    for (let g = 1; g < grid.length; g++) { on += near(grid[g]); off += near((grid[g] + grid[g - 1]) / 2 - lag * .12); k++; }
    const t = k > 2 ? Math.max(0, Math.min(1, (on - off) / k / 2.2)) : 0;
    this.trust += (t - this.trust) * .4;

    for (const i of chain) {
      const time = this.timeOf(base + i) + Listener.LAG;
      if (time > until) break;
      if (time > last + this.period * .5) mine.push(time);
    }
  }

  /* How strong a place in the bar is this? 1 on the beat, less between. */
  metre(t) {
    const b = this.beats;
    if (b.length < 2 || !this.period) return 1;
    let i = b.length - 1;
    while (i > 0 && b[i] > t) i--;
    const step = i + 1 < b.length ? b[i + 1] - b[i] : this.period;
    const ph = (t - b[i]) / step, at = ph - Math.floor(ph);
    let w = .3;
    for (const [p, v] of [[0, 1], [1, 1], [.5, .82], [.25, .56], [.75, .56], [1 / 3, .5], [2 / 3, .5]]) {
      const d = (at - p) * step / .028;
      w = Math.max(w, v * Math.exp(-.5 * d * d));
    }
    return 1 - this.trust * (1 - w);
  }

  /* ---- 4: how high does this attack sound? -------------------------- */

  /* Spectrum of n samples from `at`, zero padded so peaks can be read finely. */
  peek(at, n, out) {
    const b = this.pbuf;
    this.read(at, n, b);
    for (let i = 0; i < n; i++) b[i] *= (.5 - .5 * Math.cos(2 * Math.PI * i / n)) * 2 / n;
    b.fill(0, n);
    this.pfft(b, out);
  }

  /* Up to three guesses at the note, best first, as hit.guess = [[semitone, score], ...].
     Every spectral peak votes for the notes it could be a harmonic of. */
  pitch(hit, next) {
    const P = this.pbuf.length, { pa, pb, sr } = this, hz = sr / P;
    const n = Math.round(Math.max(.07, Math.min(.17, next - hit.t - .004)) * sr), at = Math.round(hit.t * sr);
    this.peek(at + Math.round(.008 * sr), n, pa);
    this.peek(at - Math.round(.01 * sr) - n, n, pb);
    const end = Math.min(P / 2 - 2, Math.round(5500 / hz)), lo = 8;
    let top = 0, sum = 0, cen = 0, all = 0;
    for (let k = lo; k < P / 2; k++) {
      const f = k * hz, raw = Math.max(0, pa[k] - .4 * pb[k]);        // what is new since just before
      sum += raw; cen += raw * Math.log2(f);
      const d = raw / (1 + (160 / f) ** 4) / (1 + (f / 4500) ** 4);  // look past the bass and the hiss
      pa[k] = d; all += d * d;
      if (d > top) top = d;
    }
    const votes = this.votes.fill(0), Q = votes.length;              // 48 slots to the octave, up from A2
    for (let k = lo; k < end; k++) {
      const v = pa[k];
      if (v < top * .03 || v < pa[k - 1] || v <= pa[k + 1]) continue;
      const a = pa[k - 1], c = pa[k + 1], bend = a - 2 * v + c;
      const f = (k + (bend < 0 ? .5 * (a - c) / bend : 0)) * hz;
      let g = v;
      for (let h = 1; h <= 16; h++, g *= .86) {
        const q = 48 * Math.log2(f / h / 110);
        if (q < -2) break;
        for (let j = Math.max(0, Math.ceil(q - 2)); j <= Math.min(Q - 1, q + 2); j++) votes[j] += g * Math.cos((j - q) * Math.PI / 4) ** 2;
      }
    }
    const peaks = [];
    for (let j = 1; j < Q - 1; j++) if (votes[j] > 0 && votes[j] >= votes[j - 1] && votes[j] > votes[j + 1]) peaks.push([45 + j / 4, votes[j]]);
    peaks.sort((a, b) => b[1] - a[1]);
    hit.guess = peaks.slice(0, 3).map(g => [g[0], g[1] / peaks[0][1]]);

    // Is it a note at all? See how much of the new energy sits on the harmonics of the best guess.
    hit.tonal = 0;
    if (peaks.length && all) {
      const f0 = 440 * 2 ** ((peaks[0][0] - 69) / 12) / hz, r = Math.ceil(1.6 * sr / n / hz);
      let on = 0;
      for (let h = 1; h * f0 < end; h++) for (let k = Math.max(lo, Math.round(h * f0) - r); k <= h * f0 + r; k++) on += pa[k] * pa[k];
      const cover = Math.min(.9, (2 * r + 1) / f0);
      hit.tonal = Math.max(0, Math.min(1, (on / all - cover) / (1 - cover)));
    }
    // Drums have no note, so place them by brightness: kicks low, snares and hats high.
    const centre = sum ? cen / sum : 9;
    hit.shade = 48 + (centre - 6.6) * 7;
  }

  /* How long does the sound of this attack hang on? Seconds. */
  ringOut(hit, max) {
    const { B } = this, R = this.rows.a, f = hit.f, last = Math.min(this.rows.n - 1, f + Math.round(max / this.dt));
    if (f + 10 > last) return 0;
    // Follow the bands that jumped the most at the attack.
    const gain = [];
    for (let b = 0; b < B; b++) {
      if (this.zone[b] === 3) continue;
      gain.push([R[(f + 5) * B + b] - R[Math.max(0, f - 4) * B + b], b]);
    }
    gain.sort((a, b) => b[0] - a[0]);
    const pick = gain.slice(0, 7).filter(g => g[0] > 12).map(g => g[1]);
    if (pick.length < 2) return 0;
    const at = i => { let s = 0; for (const b of pick) s += R[i * B + b]; return s / pick.length; };
    const start = Math.max(at(f + 4), at(f + 6), at(f + 8));
    let low = 0;
    for (let i = f + 9; i <= last; i++) {
      if (at(i) < start - 38) { if (++low >= 4) return (i - 3 - f) * this.dt; } else low = 0;   // 38 steps is about 9 dB
    }
    return (last - f) * this.dt;
  }
}

/* Attack times come out a little early because of the log squeeze and the 20 ms look back.
   Measured against synthetic notes with known start times. */
Listener.LAG = 0.002;

/* ------------------------------------------------------------------ *
 *  5: THE CHARTER
 *  Turns attacks into notes for one difficulty.
 * ------------------------------------------------------------------ */

class Charter {
  constructor(listener, level) {
    this.l = listener;
    this.d = LEVELS[level];
    this.notes = [];
    this.done = 0;                 // charted up to here, seconds
    this.slow = {};                // long memory of how strong a strong attack is
  }

  /* The smallest musical step this difficulty allows, as seconds. */
  gap() {
    const p = this.l.period, floor = this.d.floor;
    if (!p || this.l.trust < .25) return floor;
    for (const s of [1 / 8, 1 / 6, 1 / 4, 1 / 3, 1 / 2, 1, 2]) if (p * s >= floor) return Math.min(p * s * .86, floor * 1.9);
    return floor;
  }

  /* Chart everything up to `until`, using sound up to `ear`. About 5 s of foresight works well. */
  advance(until, ear = this.l.time) {
    const L = this.l, d = this.d;
    if (until <= this.done) return [];
    const frames = Math.min(L.flux.n, Math.floor(ear / L.dt));
    L.findHits(frames);
    L.trackBeat(until, frames);
    const heard = Math.min(ear, L.flux.n * L.dt) - .15;

    // What counts as strong around here? Once for sheer attack, once for tunefulness.
    const strong = key => {
      const near = [];
      for (let i = L.hits.length - 1; i >= 0 && L.hits[i].t > until - 9; i--) near.push(L.hits[i][key]);
      near.sort((a, b) => a - b);
      const now = near.length ? near[Math.floor((near.length - 1) * .88)] : 0, was = this.slow[key] || 0;
      this.slow[key] = Math.max(now, was + (now - was) * .04);
      return (.6 * now + .4 * this.slow[key]) || 1;
    };
    const loud = strong('s'), lead = strong('lead');

    // Everything we could still place.
    const pool = [];
    for (let i = L.hits.length - 1; i >= 0 && L.hits[i].t > this.done; i--) {
      const h = L.hits[i];
      if (h.t > heard) continue;
      h.n = (1 - LEAD) * h.s / loud + LEAD * h.lead / lead;
      h.m = L.metre(h.t);
      h.v = h.n * h.m;
      if (h.v >= d.cut) pool.push(h);
    }
    const gap = this.gap(), last = this.notes[this.notes.length - 1];
    const taken = [];
    pool.sort((a, b) => b.v - a.v);
    for (const h of pool) {
      if (last && h.t - last.t < gap) continue;
      if (taken.some(o => Math.abs(o.t - h.t) < gap)) continue;
      taken.push(h);
    }
    taken.sort((a, b) => a.t - b.t);
    if (!taken.length) { this.done = until; return []; }

    for (const h of taken) if (!h.guess) {
      const at = L.hits.indexOf(h);
      let k = at + 1;
      while (k < L.hits.length && L.hits[k].s < h.s * .35) k++;
      L.pitch(h, k < L.hits.length ? L.hits[k].t : h.t + 1);
    }
    this.melody(taken);
    const lanes = this.finger(taken);

    const out = [];
    for (let i = 0; i < taken.length && taken[i].t <= until; i++) {
      const h = taken[i], prev = i ? taken[i - 1].t : last ? last.t : -9, next = i + 1 < taken.length ? taken[i + 1].t : heard + 1;
      const note = { t: h.t, lane: lanes[i], hold: 0, x: h.x, h };
      const space = next - h.t, beat = L.trust > .25 ? L.period : .5;
      if (space > .55) {
        const ring = L.ringOut(h, Math.min(space, 3));
        let hold = Math.min(ring, space - Math.max(.16, Math.min(.3, beat * .4)));
        if (hold >= .4) note.hold = hold;
      }
      out.push(note);
      // Two at once on the biggest hits that have room around them.
      if (d.chords && h.n > 1 && h.m > .8 && h.t - prev > .27 && space > .27 && this.wantChord(h)) {
        const other = note.lane + 2 < d.lanes ? note.lane + 2 : note.lane - 2;
        out.push({ t: h.t, lane: Math.max(0, other), hold: note.hold, x: h.x, h });
      }
    }
    this.done = until;
    for (const n of out) this.notes.push(n);
    return out;
  }

  /* Keep chords to a fixed share of the chart. */
  wantChord() {
    let singles = 0;
    for (let i = this.notes.length - 1, seen = 0; i > 0 && seen < 40; i--, seen++) if (this.notes[i].t !== this.notes[i - 1].t) singles++; else break;
    return singles >= 1 / this.d.chords - 2;
  }

  /* Choose one guess per attack so the whole reads as a tune: tunes mostly move in small steps. */
  melody(hits) {
    const last = this.notes[this.notes.length - 1];
    let prev = last ? [[last.x, 0]] : null;
    const back = [];
    for (const h of hits) {
      // A drum hit offers its brightness instead of a note.
      const g = h.guess.length && h.tonal > .3 ? h.guess : [[h.shade, 1]];
      const drum = g !== h.guess, row = [], from = [];
      for (const [m, v] of g) {
        let best = 0, at = -1;
        if (prev) {
          best = Infinity;
          prev.forEach(([pm, pc], j) => {
            const leap = Math.abs(m - pm), c = pc + (drum ? 0 : Math.max(0, leap - 4) * .045);
            if (c < best) { best = c; at = j; }
          });
        }
        row.push([m, best + (1 - v)]); from.push(at);
      }
      h.pick = row; back.push(from); prev = row;
    }
    let j = 0;
    prev.forEach((p, i) => { if (p[1] < prev[j][1]) j = i; });
    for (let i = hits.length - 1; i >= 0; i--) { hits[i].x = Math.round(hits[i].pick[j][0] * 2) / 2; j = back[i][j]; }
  }

  /* Lanes follow the tune: up in pitch moves right, down moves left, same stays put.
     The cheapest path through the lanes wins. */
  finger(hits) {
    const K = this.d.lanes, L = this.l, N = hits.length;
    // Where does each pitch sit among its neighbours?
    const near = this.notes.slice(-28).map(n => n.x).concat(hits.map(h => h.x)).sort((a, b) => a - b);
    const kinds = near.filter((v, i) => !i || v - near[i - 1] > .3);
    const rank = x => {
      let lo = 0, hi = 0, below = 0;
      for (const v of near) { if (v < x - .25) lo++; if (v <= x + .25) hi++; }
      for (const v of kinds) if (v < x - .25) below++;
      // Half by how common the pitch is, half by its place in the scale, so one busy note cannot hog the middle.
      const common = near.length > 1 ? (lo + hi - 1) / 2 / (near.length - 1) : .5;
      const place = kinds.length > 1 ? below / (kinds.length - 1) : .5;
      return (common + place) / 2;
    };
    const last = this.notes[this.notes.length - 1];
    let cost = new Float32Array(K), back = [];
    for (let i = 0; i < N; i++) {
      const h = hits[i], want = Math.max(0, Math.min(1, rank(h.x))) * (K - 1);
      const px = i ? hits[i - 1].x : last ? last.x : null, pt = i ? hits[i - 1].t : last ? last.t : -9;
      const next = new Float32Array(K), from = new Int8Array(K);
      for (let k = 0; k < K; k++) {
        const node = (k - want) ** 2 * .55;
        if (px === null) { next[k] = node; continue; }
        const step = h.x - px;
        let best = Infinity;
        for (let j = 0; j < K; j++) {
          if (i === 0 && j !== last.lane) continue;
          const move = k - j;
          let c = cost[j];
          if (Math.abs(step) < .75) {
            // The same note again stays put, unless it comes too fast for one finger. Then trill.
            if (h.t - pt > .165) c += move ? 1.1 : 0;
            else c += move === 0 ? 1.6 : Math.abs(move) === 1 ? .1 : .9;
          }
          else if (move === 0) c += .9;
          else if (move * step < 0) c += 1.7;
          if (h.t - pt < .19) c += Math.max(0, Math.abs(move) - 1) * .45;
          if (c < best) { best = c; from[k] = j; }
        }
        next[k] = best + node;
      }
      back.push(from); cost = next;
    }
    let k = 0;
    for (let j = 1; j < K; j++) if (cost[j] < cost[k]) k = j;
    const lanes = new Array(N);
    for (let i = N - 1; i >= 0; i--) { lanes[i] = k; k = back[i][k]; }
    return lanes;
  }
}
