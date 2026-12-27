/* ------------------------------------------------------------------ *
 *  THE DECK
 *  Everything that makes or moves sound, and the clock the game runs on.
 *
 *  Live play:   tab sound  ->  tap (raw samples to the listener)
 *                          ->  delay line, DELAY seconds  ->  effects  ->  you
 *  File play:   decoded buffer  ->  effects  ->  you
 * ------------------------------------------------------------------ */

const DELAY = 8;              // seconds of tape between hearing the tab and playing it to you
const FORESIGHT = 5;          // seconds of sound the listener wants past the point it is charting

/* Runs on the audio thread. Passes mono sound out in blocks, silence included, so time never slips. */
const TAP_CODE = `
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(1024); this.n = 0; this.at = 0; }
  process(inputs) {
    const i = inputs[0], a = i[0], c = i[1];
    if (this.n === 0) this.at = currentFrame;
    for (let k = 0; k < 128; k++) this.b[this.n + k] = a ? (c ? (a[k] + c[k]) * .5 : a[k]) : 0;
    this.n += 128;
    if (this.n === 1024) { this.port.postMessage([this.at, this.b.slice()]); this.n = 0; }
    return true;
  }
}
registerProcessor('tap', Tap);`;

class Deck {
  constructor() { this.ctx = null; this.src = null; this.live = null; this.c = 0; this.p = 0; this.lag = 0; this.lastDrop = 0; }

  /* Must first be called from a click or key press. */
  power() {
    if (navigator.audioSession) try { navigator.audioSession.type = 'playback'; } catch { /* older iPhone */ }   // play even with the silent switch on
    if (!this.ctx) {
      const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      const node = (n, o) => Object.assign(n, o);
      this.bus = ctx.createGain();
      this.dull = node(ctx.createBiquadFilter(), { type: 'lowpass' });
      this.dull.frequency.value = this.open = Math.min(20000, ctx.sampleRate / 2 - 100);
      this.dry = ctx.createGain(); this.wet = ctx.createGain(); this.wet.gain.value = 0;
      const curve = new Float32Array(1025);
      for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 2.6 + .12) - Math.tanh(.12); }
      this.hot = node(ctx.createWaveShaper(), { curve });
      this.vol = ctx.createGain();
      this.bus.connect(this.dull);
      this.dull.connect(this.dry).connect(this.vol);
      this.dull.connect(this.hot).connect(this.wet).connect(this.vol);
      this.vol.connect(ctx.destination);
    }
    return this.ctx.resume();
  }

  /* ---- clock --------------------------------------------------------- */

  /* Call once a frame. The audio clock moves in steps, so glide between them on the page clock. */
  tick(perf) {
    if (!this.ctx) return;
    const raw = this.ctx.currentTime, going = this.ctx.state === 'running', dt = (perf - this.p) / 1000;
    const guess = this.c + (going ? dt : 0), err = raw - guess;
    this.c = Math.abs(err) > .05 ? raw : guess + err * Math.min(1, dt * 4);
    this.p = perf;
    const lag = this.ctx.outputLatency || this.ctx.baseLatency || .01;
    this.lag = this.lag ? this.lag + (lag - this.lag) * .05 : lag;
  }
  /* What moment of audio time are you hearing at this page time? */
  hearing(perf) { return this.c + (perf - this.p) / 1000 - this.lag; }

  /* ---- playing a buffer ----------------------------------------------- */

  /* Play from `offset` seconds, starting `wait` seconds from now. Returns the audio time of second zero. */
  play(buffer, offset, wait) {
    this.halt();
    this.c = this.ctx.currentTime; this.p = performance.now();
    const s = this.src = this.ctx.createBufferSource(), g = this.srcGain = this.ctx.createGain();
    s.buffer = buffer; s.connect(g).connect(this.bus);
    const when = this.ctx.currentTime + wait;
    if (offset > .05) { g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(1, when + .25); }
    s.start(when, Math.max(0, offset));
    return when - Math.max(0, offset);
  }
  /* Stop like a tape machine: the pitch sags as the reels slow. Takes STOP seconds. */
  brake() {
    if (!this.src) return;
    const t = this.ctx.currentTime, { src, srcGain } = this;
    src.playbackRate.setValueAtTime(1, t); src.playbackRate.linearRampToValueAtTime(.02, t + Deck.STOP);
    srcGain.gain.cancelScheduledValues(t); srcGain.gain.setValueAtTime(1, t);
    srcGain.gain.setValueAtTime(1, t + Deck.STOP * .7); srcGain.gain.linearRampToValueAtTime(0, t + Deck.STOP);
    src.stop(t + Deck.STOP + .02); this.src = null;
  }
  halt() { if (this.src) { try { this.src.stop(); } catch { /* already stopped */ } this.src = null; } }

  /* ---- listening to a tab --------------------------------------------- */

  /* onBlock(audioTime, samples) gets every bit of sound the tab makes, as it makes it. */
  async listen(stream, onBlock) {
    const { ctx } = this;
    this.unplug();
    const from = ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
    const line = ctx.createDelay(DELAY + 1); line.delayTime.value = DELAY;
    const gain = ctx.createGain();
    from.connect(line).connect(gain).connect(this.bus);
    let tap;
    try {
      if (!this.tapReady) this.tapReady = ctx.audioWorklet.addModule('data:text/javascript,' + encodeURIComponent(TAP_CODE));
      await this.tapReady;
      tap = new AudioWorkletNode(ctx, 'tap', { numberOfInputs: 1, numberOfOutputs: 1 });
      tap.port.onmessage = e => onBlock(e.data[0] / ctx.sampleRate, e.data[1]);
    } catch {
      // Older route, for browsers or pages that refuse the worklet.
      this.tapReady = null;
      tap = ctx.createScriptProcessor(1024, 2, 1);
      tap.onaudioprocess = e => {
        const a = e.inputBuffer.getChannelData(0), b = e.inputBuffer.getChannelData(1), m = new Float32Array(a.length);
        for (let i = 0; i < m.length; i++) m[i] = (a[i] + b[i]) / 2;
        onBlock(e.playbackTime - e.inputBuffer.duration, m);
      };
    }
    // The tap has to lead somewhere or the browser may skip it. It puts out silence.
    const mute = ctx.createGain(); mute.gain.value = 0;
    from.connect(tap).connect(mute).connect(ctx.destination);
    this.live = { stream, from, line, tap, gain, mute };
  }
  unplug() {
    if (!this.live) return;
    const { stream, from, line, tap, gain, mute } = this.live, t = this.ctx.currentTime;
    this.live = null;
    if (tap.port) tap.port.onmessage = null; else tap.onaudioprocess = null;
    stream.getTracks().forEach(k => { k.onended = null; k.stop(); });
    gain.gain.setTargetAtTime(0, t, .08);
    setTimeout(() => [from, line, tap, gain, mute].forEach(n => n.disconnect()), 600);
  }

  /* ---- effects the game plays on the music ------------------------------ */

  volume(v) { if (this.ctx) this.vol.gain.setTargetAtTime(v, this.ctx.currentTime, .02); }

  /* A miss: the tape loses contact with the head for a moment. */
  dropout() {
    const t = this.ctx.currentTime;
    if (t - this.lastDrop < .22) return;
    this.lastDrop = t;
    const f = this.dull.frequency, g = this.bus.gain;
    f.cancelScheduledValues(t); f.setTargetAtTime(420, t, .006); f.setTargetAtTime(this.open, t + .13, .045);
    g.cancelScheduledValues(t); g.setTargetAtTime(.5, t, .006); g.setTargetAtTime(1, t + .13, .04);
  }
  /* Saturation: push the tape and it gets loud, warm and thick. */
  saturate(on) {
    const t = this.ctx.currentTime;
    this.dry.gain.cancelScheduledValues(t); this.wet.gain.cancelScheduledValues(t);
    this.dry.gain.setTargetAtTime(on ? .15 : 1, t, .06); this.wet.gain.setTargetAtTime(on ? .74 : 0, t, .06);
  }
}
Deck.STOP = .5;

/* ------------------------------------------------------------------ *
 *  THE PICTURE
 *  Holds the last few seconds of the tab's picture so it can be shown in
 *  step with the delayed sound. Also works out which part of the page is
 *  the video, since that is the only part that keeps moving.
 * ------------------------------------------------------------------ */

class Picture {
  constructor(track, clock) {
    this.clock = clock; this.pool = []; this.q = []; this.last = -1; this.box = [0, 0, 1, 1]; this.goal = this.box; this.on = true;
    this.MAX = Math.ceil((DELAY + .6) * 20);
    this.tiny = document.createElement('canvas'); this.tiny.width = 64; this.tiny.height = 36;
    this.tctx = this.tiny.getContext('2d', { willReadFrequently: true });
    this.act = new Float32Array(64 * 36); this.prev = null; this.looks = 0; this.lookAt = 0;
    if ('MediaStreamTrackProcessor' in window) this.read(new MediaStreamTrackProcessor({ track, maxBufferSize: 2 }).readable.getReader());
    else {
      const v = this.video = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = new MediaStream([track]); v.play();
      const next = () => { if (!this.on) return; this.take(v, v.videoWidth, v.videoHeight); v.requestVideoFrameCallback ? v.requestVideoFrameCallback(next) : requestAnimationFrame(next); };
      next();
    }
  }
  async read(reader) {
    while (this.on) {
      const { value: f, done } = await reader.read();
      if (done) return;
      try { this.take(f, f.displayWidth, f.displayHeight); } finally { f.close(); }
    }
    reader.cancel();
  }
  take(img, w, h) {
    const t = this.clock();
    if (!w || t - this.last < .045) return;
    this.last = t;
    let c = this.q.length >= this.MAX ? this.q.shift().c : this.pool.pop();
    const k = Math.min(1, Math.sqrt(480 * 270 / (w * h))), W = Math.round(w * k), H = Math.round(h * k);
    if (!c) c = document.createElement('canvas');
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    c.getContext('2d', { alpha: false }).drawImage(img, 0, 0, W, H);
    this.q.push({ t, c });
    if (t > this.lookAt) { this.lookAt = t + .35; this.watch(c); }
  }
  /* Find the moving rectangle. */
  watch(c) {
    const W = 64, H = 36, { act } = this;
    this.tctx.drawImage(c, 0, 0, W, H);
    const d = this.tctx.getImageData(0, 0, W, H).data, y = new Float32Array(W * H);
    for (let i = 0; i < y.length; i++) y[i] = d[4 * i] * .3 + d[4 * i + 1] * .6 + d[4 * i + 2] * .1;
    if (this.prev) {
      let any = 0;
      for (let i = 0; i < y.length; i++) if (Math.abs(y[i] - this.prev[i]) > 5) any++;
      if (any > 20) { for (let i = 0; i < y.length; i++) act[i] = act[i] * .93 + (Math.abs(y[i] - this.prev[i]) > 5 ? 1 : 0); this.looks++; }
    }
    this.prev = y;
    if (this.looks < 5) return;
    const cut = Math.max(...act) * .22, col = new Array(W).fill(0), row = new Array(H).fill(0);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (act[j * W + i] > cut) { col[i]++; row[j]++; }
    const span = (a, need) => { let i = 0, j = a.length - 1; while (i < j && a[i] < need) i++; while (j > i && a[j] < need) j--; return [i, j + 1]; };
    const [x0, x1] = span(col, 4), [y0, y1] = span(row, 6);
    if ((x1 - x0) * (y1 - y0) > W * H * .06) this.goal = [x0 / W, y0 / H, x1 / W, y1 / H];
  }
  /* Paint what was on screen at audio time t, filling the canvas. */
  paint(ctx, t) {
    while (this.q.length > 1 && this.q[1].t <= t) this.pool.push(this.q.shift().c);
    const f = this.q[0];
    if (!f || f.t > t + .2) return false;
    this.box = this.box.map((v, i) => v + (this.goal[i] - v) * .06);
    const [a, b, c, d] = this.box, W = ctx.canvas.width, H = ctx.canvas.height;
    let sx = a * f.c.width, sy = b * f.c.height, sw = (c - a) * f.c.width, sh = (d - b) * f.c.height;
    const want = W / H, have = sw / sh;
    if (have > want) { sx += (sw - sh * want) / 2; sw = sh * want; } else { sy += (sh - sw / want) / 2; sh = sw / want; }
    ctx.drawImage(f.c, sx, sy, sw, sh, 0, 0, W, H);
    return true;
  }
  stop() { this.on = false; if (this.video) this.video.srcObject = null; this.q = []; this.pool = []; }
}

/* The picture from a video file on disk, kept in step with the song. Same shape as Picture. */
class Reel {
  constructor(file) {
    const v = this.v = document.createElement('video');
    this.url = URL.createObjectURL(file);
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = this.url;
  }
  paint(ctx, t, rolling) {
    const { v } = this, W = ctx.canvas.width, H = ctx.canvas.height;
    if (!v.videoWidth) return false;
    if (rolling && t >= 0 && t < v.duration) {
      const off = t - v.currentTime;
      if (Math.abs(off) > .25 && !v.seeking) v.currentTime = t;
      v.playbackRate = 1 + Math.max(-.08, Math.min(.08, off));
      if (v.paused) v.play().catch(() => {});
    } else if (!v.paused) v.pause();
    const k = Math.max(W / v.videoWidth, H / v.videoHeight), w = v.videoWidth * k, h = v.videoHeight * k;
    ctx.drawImage(v, (W - w) / 2, (H - h) / 2, w, h);
    return true;
  }
  stop() { this.v.pause(); this.v.removeAttribute('src'); this.v.load(); URL.revokeObjectURL(this.url); }
}
