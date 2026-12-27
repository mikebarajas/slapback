/* ------------------------------------------------------------------ *
 *  THE TAKE
 *  One attempt at one song: which notes are in play, what counts as a
 *  hit, and what it is worth. Knows nothing about sound or drawing. It
 *  tells the outside world what happened through `on`.
 * ------------------------------------------------------------------ */

const TIMING = { perfect: .042, good: .082, edge: .125 };           // seconds either side of the note
const WORTH = { perfect: 100, good: 70, edge: 40 };
const gradeOf = off => { const d = Math.abs(off); return d <= TIMING.perfect ? 'perfect' : d <= TIMING.good ? 'good' : 'edge'; };
const LATE = .06;                                                  // a strum waits this long for the frets to catch up
const STEPS = [10, 25, 50];                                        // streaks that raise the multiplier
const WAIT = 0, HIT = 1, HOLDING = 2, MISSED = 3, SKIPPED = 4;

class Take {
  constructor({ lanes, strum = false, strict = false, bot = false, on = {} }) {
    Object.assign(this, { lanes, strum, strict, bot, on });
    this.notes = []; this.first = 0;
    this.down = new Array(lanes).fill(false);
    this.reset();
  }
  /* Zero the numbers but keep the tape rolling. */
  reset() {
    this.score = 0; this.streak = 0; this.best = 0; this.charge = 0; this.hot = 0;
    this.tally = { perfect: 0, good: 0, edge: 0, missed: 0 }; this.offs = []; this.lastHop = -9; this.eager = null;
  }
  get hits() { const t = this.tally; return t.perfect + t.good + t.edge; }
  get seen() { return this.hits + this.tally.missed; }
  get accuracy() { return this.seen ? this.hits / this.seen : 0; }
  get times() { const s = this.streak; return (s >= STEPS[2] ? 4 : s >= STEPS[1] ? 3 : s >= STEPS[0] ? 2 : 1) * (this.hot > 0 ? 2 : 1); }

  /* New notes from the charter, in time order. Two at the same moment make a chord. */
  add(list) {
    for (const n of list) {
      const m = { t: n.t, lane: n.lane, hold: n.hold, s: WAIT, chord: false, hop: false, got: 0 };
      const p = this.notes[this.notes.length - 1];
      if (p && p.t === m.t) { p.chord = m.chord = true; p.hop = false; }
      else if (p && m.t - p.t < .19 && p.lane !== m.lane && !p.chord) m.hop = true;    // close enough to hammer on
      this.notes.push(m);
    }
  }

  /* ---- playing ------------------------------------------------------- */

  press(lane, t) {
    if (lane >= this.lanes || this.bot) return;
    this.down[lane] = true;
    if (this.strum) return this.refret(t);
    const n = this.nearest(t, m => m.lane === lane);
    if (n) this.hit(n, t - n.t);
    else this.stray(t);
  }
  release(lane, t) {
    if (lane >= this.lanes || this.bot) return;
    this.down[lane] = false;
    if (this.strum) this.refret(t);
  }
  strike(t) {
    if (!this.strum || this.bot) return;
    if (this.eager !== null) this.waste();                         // the strum before never found its frets
    const n = this.nearest(t, () => true);
    if (n && this.pluck(n, t)) return;
    if (t - this.lastHop < .12) return this.regrade(t);            // strumming what was just hammered is fine
    if (n) this.eager = t; else this.stray(t, true);
  }
  pluck(n, t) {
    if (!this.fretted(n)) return false;
    for (const m of this.mates(n)) this.hit(m, t - m.t);
    return true;
  }
  /* Fingers land before the pick does, so if the strum was closer to the note than the hammer on, it is the one that counts. */
  regrade(t) {
    const n = this.hopped, off = t - n.t, was = gradeOf(n.off), now = gradeOf(off);
    if (Math.abs(off) >= Math.abs(n.off)) return;
    this.offs[this.offs.lastIndexOf(n.off)] = n.off = off;
    if (now === was) return;
    this.tally[was]--; this.tally[now]++; this.score += (WORTH[now] - WORTH[was]) * this.times;
    this.on.better?.(n, now, off);
  }
  waste() { const t = this.eager; this.eager = null; this.stray(t, true); }
  /* The frets changed. Fingers are often a moment behind the strum, so see if one is waiting for them. */
  refret(t) {
    if (this.eager === null) return this.hammer(t);
    const n = this.nearest(this.eager, () => true);
    if (n && t - this.eager < LATE && this.pluck(n, this.eager)) this.eager = null;
  }
  /* Hammer ons and pull offs: a close note needs no strum while the streak is alive. */
  hammer(t) {
    if (!this.streak) return;
    const n = this.nearest(t, () => true);
    if (n && n.hop && this.fretted(n)) { this.lastHop = t; this.hopped = n; this.hit(n, t - n.t); }
  }
  /* Are the right frets down? One note forgives lower frets, a chord does not. */
  fretted(n) {
    const want = this.mates(n).map(m => m.lane), held = this.down.flatMap((d, i) => d ? [i] : []);
    return want.length === 1 ? held[held.length - 1] === want[0] : held.length === want.length && want.every(l => this.down[l]);
  }
  mates(n) { return n.chord ? this.notes.filter(m => m.t === n.t && m.s === WAIT) : [n]; }

  nearest(t, test) {
    let best = null, gap = TIMING.edge;
    for (let i = this.first; i < this.notes.length && this.notes[i].t < t + TIMING.edge; i++) {
      const n = this.notes[i], d = Math.abs(t - n.t);
      if (n.s === WAIT && d <= gap && test(n)) { gap = d; best = n; }
    }
    return best;
  }

  hit(n, off) {
    const grade = gradeOf(off);
    this.tally[grade]++; this.offs.push(off);
    this.streak++; this.best = Math.max(this.best, this.streak);
    this.score += WORTH[grade] * this.times;
    this.charge = Math.min(1, this.charge + { perfect: .020, good: .011, edge: .004 }[grade] * (this.hot > 0 ? .4 : 1));
    n.s = n.hold ? HOLDING : HIT;
    n.off = off;
    this.on.hit?.(n, grade, off);
  }
  stray(t, always) {
    if (!(this.strict || always)) return;
    // Only a mistake if there is music to be wrong about.
    const busy = this.notes.some((n, i) => i >= this.first - 4 && Math.abs(n.t - t) < 1.2);
    if (!busy) return;
    this.streak = 0;
    this.on.stray?.();
  }
  get holding() { return this.notes.some((n, i) => i >= this.first && n.s === HOLDING); }
  /* Shaking a held note with the whammy bar charges the needle faster. */
  shake(x, dt) { if (x > .15 && !this.hot && this.holding) this.charge = Math.min(1, this.charge + .07 * dt); }
  /* Spend the charge. Needs the needle in the red. */
  push() {
    if (this.hot > 0 || this.charge < .5) return false;
    this.hot = this.charge * 10; this.hotFull = 10;
    this.on.hot?.(true);
    return true;
  }

  /* Move time to t. `away` means the page was hidden, so do not blame the player. */
  step(t, dt, away) {
    const { notes } = this;
    if (this.eager !== null && t - this.eager > LATE) this.waste();
    for (let i = this.first; i < notes.length && notes[i].t < t + .01; i++) {
      const n = notes[i];
      if (this.bot && n.s === WAIT && n.t <= t) { this.hit(n, 0); if (n.hold) this.down[n.lane] = true; }
      if (n.s === WAIT && n.t < t - TIMING.edge) {
        if (away) { n.s = SKIPPED; continue; }
        n.s = MISSED; this.tally.missed++;
        this.streak = 0; this.charge = Math.max(0, this.charge - .02);
        this.on.miss?.(n);
      }
      if (n.s === HOLDING) {
        const end = n.t + n.hold;
        if (t >= end || !this.down[n.lane]) {
          n.got = Math.min(1, (t - n.t) / n.hold);
          if (t > end - .15) n.got = 1;
          n.s = HIT; n.until = t;
          if (this.bot) this.down[n.lane] = false;
          this.on.held?.(n, n.got === 1);
        } else this.score += 140 * dt * this.times;
      }
    }
    while (this.first < notes.length && notes[this.first].t < t - 6 && notes[this.first].s !== HOLDING) this.first++;
    if (this.hot > 0) {
      this.hot -= dt; this.charge = Math.max(0, this.hot / this.hotFull);
      if (this.hot <= 0) { this.hot = 0; this.charge = 0; this.on.hot?.(false); }
    }
  }
}
