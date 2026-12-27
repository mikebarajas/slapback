/* ------------------------------------------------------------------ *
 *  THE DECK
 *  Everything that makes or moves sound, and the clock the game runs on.
 *
 *  song  ->  whammy  ->  muffle  ->  saturation  ->  volume  ->  you
 * ------------------------------------------------------------------ */

const FORESIGHT = 5;          // seconds of sound the listener wants past the point it is charting

class Deck {
  constructor() { this.ctx = null; this.src = null; this.c = 0; this.p = 0; this.lag = 0; this.lastDrop = 0; this.bend = 0; }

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
      // The whammy is a second tape head that will not sit still. Pushing the bar fades over to it.
      this.straight = ctx.createGain(); this.shaky = ctx.createGain(); this.shaky.gain.value = 0;
      this.head = ctx.createDelay(.05); this.head.delayTime.value = .012;
      this.sway = ctx.createGain(); this.sway.gain.value = 0;
      const wheel = ctx.createOscillator(); wheel.frequency.value = 6.2; wheel.connect(this.sway).connect(this.head.delayTime); wheel.start();
      this.bus.connect(this.straight).connect(this.dull);
      this.bus.connect(this.head).connect(this.shaky).connect(this.dull);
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
  /* How far down is the whammy bar? 0 to 1. */
  wobble(x) {
    if (!this.ctx || Math.abs(x - this.bend) < .03 && (x > 0 || !this.bend)) return;
    this.bend = x;
    const t = this.ctx.currentTime, to = (p, v) => p.setTargetAtTime(v, t, .03);
    to(this.straight.gain, 1 - .85 * x); to(this.shaky.gain, .95 * x); to(this.sway.gain, .0026 * x);
  }
  /* Saturation: push the tape and it gets loud, warm and thick. */
  saturate(on) {
    const t = this.ctx.currentTime;
    this.dry.gain.cancelScheduledValues(t); this.wet.gain.cancelScheduledValues(t);
    this.dry.gain.setTargetAtTime(on ? .15 : 1, t, .06); this.wet.gain.setTargetAtTime(on ? .74 : 0, t, .06);
  }
}
Deck.STOP = .5;

/* The picture from a video file, kept in step with the song. */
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
