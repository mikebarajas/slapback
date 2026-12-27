/* ------------------------------------------------------------------ *
 *  CALIBRATION
 *  Sound reaches you late, the picture reaches you late, and so do your
 *  taps reach the game. How late depends on the phone, the headphones,
 *  the screen and the controller, so measure it with all of them in use.
 *
 *    by ear   tap along to clicks, nothing moves        gives `ear`
 *    by eye   tap as notes fill the ring, no sound      gives `eye`
 *
 *  A tap by eye is judged against the picture, so `eye` is how late a
 *  perfect hit looks to the game: that becomes prefs.hit. And the notes
 *  have to wait for the sound, which takes `ear` less `eye` longer: that
 *  becomes prefs.sync. Then both run together, as a check.
 * ------------------------------------------------------------------ */

const BEAT = .7, WARM = 3, NEED = 12, NEAR = .08;       // seconds between beats, taps to ignore, taps to use, how far a usable tap may stray
let cal = null;                // { step, back, taps, ear, eye, ready, turn } while calibrating

const middle = list => [...list].sort((a, b) => a - b)[list.length >> 1] || 0;
const lateness = ms => Math.abs(ms) < 1 ? 'on time' : `${Math.abs(ms)} ms ${ms > 0 ? 'late' : 'early'}`;

/* Clicks at a steady beat, or the same length of nothing. */
function beatTape(silent) {
  const { ctx } = deck, sr = ctx.sampleRate, tape = ctx.createBuffer(1, Math.ceil(sr * BEAT * 90), sr), d = tape.getChannelData(0);
  if (!silent) for (let k = 0; k < 90; k++) for (let i = 0, at = Math.round(k * BEAT * sr); i < sr * .05; i++) {
    const t = i / sr;
    d[at + i] = .75 * Math.exp(-t * 110) * Math.sin(6.2832 * 1650 * t) + .5 * Math.exp(-t * 420) * (Math.random() * 2 - 1) + .35 * Math.exp(-t * 60) * Math.sin(6.2832 * 410 * t);
  }
  return tape;
}

function openCal() {
  deck.power(); fillScreen();
  if (mode === 'play') pause();
  cal = { step: 'start', from: !$('settings').hidden, back: mode === 'paused' ? song : null, taps: [], ear: 0, eye: 0, ready: 0, turn: 0 };
  song = null; $('settings').hidden = true;
  go('cal'); stage.setLanes(3); stage.wipe();
  calSays('Calibrate', 'Two short tests line the notes up with what you hear and see. Use the headphones or speakers you play with.',
    `First you tap along with clicks, then with notes. Tap ${hands === 'guitar' ? 'by strumming' : PHONE ? 'anywhere on the screen' : 'any key, or strum'}.`,
    [['Start', () => runCal('ear'), 'main'], ['Not now', closeCal, 'back']]);
  if (!PHONE) $('calrow').firstChild.focus({ preventScroll: true });
}
function calSays(head, text, note = '', buttons = []) {
  $('calhead').textContent = head; $('caltext').textContent = text; $('calnote').textContent = note;
  $('calrow').replaceChildren(...buttons.map(([label, fn, kind]) => { const b = document.createElement('button'); b.textContent = label; b.className = kind; b.onclick = fn; return b; }));
  $('caldots').hidden = !['ear', 'eye'].includes(cal.step);
  $('calfine').hidden = cal.step !== 'check';
  calDots(0);
}
function calDots(n) { $('caldots').innerHTML = Array.from({ length: NEED }, (_, i) => `<li class="${i < n ? 'on' : ''}"></li>`).join(''); }

async function runCal(step) {
  const turn = ++cal.turn;
  await Promise.race([deck.power(), wait(400)]);
  if (!cal || cal.turn !== turn) return;
  if (deck.ctx.state !== 'running') { $('calnote').textContent = `${TOUCH ? 'Tap' : 'Click'} the page once, then press Start. Browsers stay silent until you do.`; return; }
  cal.step = step; cal.taps = []; cal.ready = performance.now() + 300;
  document.activeElement?.blur?.();
  if (step === 'ear') calSays('By ear', 'Tap along with the clicks.', 'Nothing moves, on purpose. The first few taps are warming up.', [['Stop', closeCal, 'back']]);
  if (step === 'eye') calSays('By eye', 'Now it is silent. Tap as each note fills the ring.', '', [['Stop', closeCal, 'back']]);
  if (step === 'check') { calSays('Both together', 'Each click and note should land together.', '', [['Keep it', closeCal, 'main'], ['Do it again', () => runCal('ear'), 'back']]); calNumbers(); }

  // A song made of nothing but beats, played by the real game.
  const beats = Array.from({ length: 90 }, (_, i) => i * BEAT);
  song = {
    title: '', key: '', level: 'medium', start: -1e4, end: 1e6, duration: 90 * BEAT, solo: 1, sync: step === 'check' ? undefined : 0, listener: { beats, trust: step === 'ear' ? 0 : 1, dt: .01 },
    take: new Take({ lanes: 3, on: { hit(n, grade) { flash[1] = 1; beams.push({ lane: 1, age: 0, big: grade === 'perfect' }); } } }),
  };
  if (step !== 'ear') song.take.add(beats.map(t => ({ t, lane: 1, hold: 0 })));
  song.zero = deck.play(beatTape(step === 'eye'), 0, 1.5);
}

/* Any kind of tap, whatever it was made with. */
function calTap(perf) {
  if (!song || perf < cal.ready) return;
  const { taps, step } = cal, check = step === 'check';
  const t = songTime(perf) - (check ? prefs.hit / 1000 : 0), first = step === 'ear' ? .16 : BEAT / 2;      // sound is hardly ever early, but wireless can be very late
  song.take.press(1, t); flash[1] = Math.max(flash[1], .35);
  clearTimeout(cal.lift); cal.lift = setTimeout(() => song?.take.release(1, 0), 90);
  if (t < -first) return;
  taps.push(t - Math.floor((t + first) / BEAT) * BEAT);
  if (check) {
    const off = Math.round(1000 * middle(taps.slice(-9)));
    $('calnote').textContent = taps.length < 4 ? 'Tap along to see how close you are.' : `Your taps are ${lateness(off)}.${Math.abs(off) < 13 ? ' That is as good as it gets.' : ''}`;
    return;
  }
  const used = taps.slice(WARM), mid = middle(used), near = used.filter(v => Math.abs(v - mid) < NEAR);
  calDots(near.length);
  if (near.length < NEED && taps.length < 40) return;
  cal[step] = Math.round(1000 * near.reduce((a, b) => a + b, 0) / near.length);
  const wild = near.length < NEED;
  cal.ready = 1e12; deck.halt(); song = null;
  if (step === 'ear') {
    calSays('Got it', 'Next, the picture.', wild ? 'Those taps wandered a lot, so this may be rough.' : '');
    const { turn } = cal; setTimeout(() => { if (cal?.turn === turn) runCal('eye'); }, 1300);
  } else {
    prefs.hit = clamp(cal.eye, -150, 250); prefs.sync = clamp(cal.ear - cal.eye, -300, 600); keep();
    runCal('check');
  }
}
function calNumbers() {
  $('calsync').textContent = prefs.sync ? `${Math.abs(prefs.sync)} ms ${prefs.sync > 0 ? 'later' : 'sooner'}` : 'No shift';
  $('calnote').textContent = 'Tap along to see how close you are.';
}
function calNudge(by) { prefs.sync = clamp(prefs.sync + by, -300, 600); keep(); cal.taps = []; calNumbers(); }

function closeCal() {
  const { back, from } = cal;
  cal = null; song = null; deck.halt();
  $('cal').hidden = true;
  syncSettings();
  if (!back) { go('title'); if (from) openSettings(); return; }
  song = back; stage.setLanes(song.take.lanes); stage.wipe();
  song.printed = Math.max(0, Math.floor((song.held.t + 4) / song.listener.dt) - 1000);
  go('paused'); pauseCard();
}

/* From a guitar or gamepad. Strumming is a tap, or on a gamepad any of the lane buttons. */
function calRole(r, perf, s) {
  const tap = s.layout.guitar ? r === 'up' || r === 'down' : r.startsWith('lane');
  if (cal.step !== 'start' && tap) return calTap(perf);
  if (r === 'up' || r === 'down') return moveTo(r === 'up' ? -1 : 1);
  if (r === 'lane0' || r === 'pause') { if (['start', 'check'].includes(cal.step)) choose(true); }
  else if (r === 'lane1') stepBack();
}
function buildCal() {
  $('calless').onclick = () => calNudge(-5); $('calmore').onclick = () => calNudge(5);
  $('cal').addEventListener('pointerdown', e => {
    if (e.target.closest('button') || !['ear', 'eye', 'check'].includes(cal?.step)) return;
    e.preventDefault(); calTap(e.timeStamp || performance.now());
  });
}
