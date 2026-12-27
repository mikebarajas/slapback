/* ------------------------------------------------------------------ *
 *  THE GUITAR
 *  Plastic guitars and gamepads, in a song and in the menus.
 *
 *  A layout says which code does what: b3 is button 3, a9:-1.0 is axis 9
 *  when it sits near -1, kDigit1 is a key on a keyboard. Guitars disagree
 *  about which button is which fret, and one guitar can disagree with
 *  itself from one mode to the next. So the first time the game meets a
 *  guitar it asks the player to press each fret once, and remembers.
 *
 *  What is known about CRKD guitars, with the slider on PC or AN:
 *    dial 1    a gamepad. Strumming is the d pad, the whammy is the left
 *              trigger, lifting the neck is left on the d pad. Green and red,
 *              and yellow and blue, may come out swapped.
 *    dial 8    an Xbox 360 guitar. The whammy is the right stick sideways,
 *              lifting the neck is the right stick up.
 *    dial 9    a keyboard.
 * ------------------------------------------------------------------ */

const FRETS = ['green', 'red', 'yellow', 'blue', 'orange'];
const USUAL = { lanes: ['b0', 'b1', 'b3', 'b2', 'b4'], strum: ['b12', 'b13'], push: ['b8'], pause: ['b9'] };     // strum up, then down
const GUITARS = /guitar|crkd|gibson|les ?paul|strat|jaguar|riffmaster|santroller|vendor: (3651|0351)/i;

const pads = new Map();       // by index: { id, layout, down, ... }
const typist = { id: 'keys', index: -1, layout: { guitar: true }, bar: 0, down: new Set(), again: 0 };           // a guitar that poses as a keyboard
let axe = null;               // the guitar that is plugged in, if there is one
let lead = null, spoke = 0;   // the controller that did something last, and when
let wondering = false;        // is the question "Is that a guitar?" on the screen?
let calm = 0;                 // page time until which the menus ignore the guitar, so the last strum of a song picks nothing

/* Buttons and axes come in the usual order when the browser says so, and on Android even when it does not. */
const usual = pad => pad.mapping === 'standard' || ANDROID;
/* Two modes of one guitar can share a name, so tell them apart by where the whammy rests. */
const padKey = s => s.id + (s.stick ? ' (whammy on the stick)' : '');
const codeOn = (pad, code) => code[0] === 'b' ? !!pad.buttons[+code.slice(1)]?.pressed
  : code[0] === 'a' && Math.abs((pad.axes[+code.slice(1).split(':')[0]] ?? 9) - +code.split(':')[1]) < .3;

/* A controller we have not seen since the page opened. */
function meet(pad, perf) {
  const s = { index: pad.index, id: pad.id, stick: usual(pad) && pad.axes[2] < -.9, since: perf, bar: 0, down: new Set(), again: 0 };
  recognise(s);
  s.down = rolesOn(pad, s, perf);            // whatever woke it up is not an answer to anything
  pads.set(pad.index, s);
  if (s.layout.guitar) { axe = s; inHand('guitar'); }
  guitarNews();
  return s;
}
function recognise(s) {
  const known = prefs.pads[padKey(s)];
  s.layout = { ...USUAL, guitar: GUITARS.test(s.id) || s.stick, ...known };
  s.ask = !known;
}
function askAbout(s) {
  s.ask = false;
  if (mode === 'play') pause();
  if (s.layout.guitar) return tuneUp(s);
  const answered = () => { hideCard(); if (mode === 'paused') pauseCard(); };
  card('Is that a guitar?', 'Something with buttons was just plugged in. Strum to choose, then press a fret.', [
    ['Yes, a guitar', () => { answered(); s.layout.guitar = true; axe = s; tuneUp(s); }, 'main'],
    ['No, a gamepad', () => { answered(); prefs.pads[padKey(s)] = { guitar: false }; keep(); }, 'back']]);
  wondering = true;
}

/* Everything on it that is down right now, by what it means. */
function rolesOn(pad, s, perf) {
  const on = c => codeOn(pad, c), { lanes, strum, push, pause, guitar } = s.layout, r = new Set();
  lanes.forEach((c, i) => { if (on(c)) r.add('lane' + i); });
  if (on(strum[0])) r.add('up');
  if (on(strum[1])) r.add('down');
  if (push.some(on) || (guitar && usual(pad) && (on('b14') || lifted(pad, s)))) r.add('push');
  if (pause.some(on)) r.add('pause');
  const y = usual(pad) && pad.axes[1] || 0;
  if (y < -.6) r.add('stickup'); else if (y > .6) r.add('stickdown');
  s.bar = guitar ? whammy(pad, s, perf) : 0;
  return r;
}
/* Tilt counts once it has been seen level, in case it simply rests at one end. */
function lifted(pad, s) {
  const y = Math.abs(pad.axes[3] || 0);
  if (y < .5) s.level = true;
  return !!s.level && y > .75;
}
/* How far down is the whammy bar? 0 to 1. If the right stick rests hard left, that is the bar. If not, it is the left trigger. */
function whammy(pad, s, perf) {
  const x = pad.axes[2] || 0, want = x < -.9 ? true : Math.abs(x) < .01 ? false : s.stick;
  if (want === s.stick || !usual(pad)) s.since = perf;
  else if (perf - s.since > 3000) { s.stick = want; s.since = perf; recognise(s); s.layout.guitar = true; }       // the dial was turned
  return s.stick ? (x + 1) / 2 : usual(pad) && pad.buttons[6]?.value || 0;
}
/* Frets that were already down when the tape started count as held. */
function carryFrets(take) { if (axe && hands === 'guitar') for (let i = 0; i < take.lanes; i++) take.down[i] = axe.down.has('lane' + i); }

/* Read the controllers far more often than the screen is drawn, so a quick strum between two frames still counts, and on time. */
function pollPads(perf) {
  for (const pad of navigator.getGamepads()) {
    if (!pad) continue;
    const s = pads.get(pad.index)?.id === pad.id ? pads.get(pad.index) : meet(pad, perf);
    if (tuning || binding) {
      const code = fresh(pad, s, perf);
      s.down = rolesOn(pad, s, perf);
      if (code) tuning ? heard(code, s) : bound(code, s);
      continue;
    }
    if (s.ask && axe && axe !== s && prefs.pads[padKey(axe)]?.lanes) s.ask = false;         // one guitar in tune is enough
    if (s.ask && !wondering && $('tuner').hidden && mode !== 'busy') { askAbout(s); continue; }
    const was = s.down, now = s.down = rolesOn(pad, s, perf);
    for (const r of now) if (!was.has(r)) role(r, true, perf, s);
    for (const r of was) if (!now.has(r)) role(r, false, perf, s);
    if (s.again && perf > s.again) {          // still holding the strum bar in a menu
      const way = now.has('up') || now.has('stickup') ? -1 : now.has('down') || now.has('stickdown') ? 1 : 0;
      if (way && mode !== 'play') { moveTo(way, true); s.again = perf + 95; } else s.again = 0;
    }
  }
}
/* Something on a controller went down or came up. */
function role(r, on, perf, s) {
  // Some software shows the browser one guitar twice. Follow the one that spoke last and ignore its echo.
  if (s !== lead && perf - spoke < 250) return;
  lead = s; spoke = perf;
  if (s.layout.guitar && s !== axe) { axe = s; guitarNews(); }
  if (mode === 'cal') { if (on && perf > calm) calRole(r, perf, s); return; }
  if (mode === 'play') {
    const from = s.layout.guitar ? 'guitar' : 'pad';
    if (r.startsWith('lane') || r === 'push') act(r, on, perf, from);
    else if (r === 'up' || r === 'down') act('strum', on, perf, from);
    else if (r === 'pause' && on) pause();
    return;
  }
  if (!on || perf < calm) return;
  if (r === 'up' || r === 'stickup') { moveTo(-1); s.again = perf + 380; }
  else if (r === 'down' || r === 'stickdown') { moveTo(1); s.again = perf + 380; }
  else if (r === 'lane0' || (wondering && r.startsWith('lane'))) choose();
  else if (r === 'lane1') { if (mode === 'paused' && $('tuner').hidden) resume(); else if (mode !== 'busy' || answers()) stepBack(); }
  else if (r === 'lane2') { if (mode === 'title' && $('card').hidden && $('tuner').hidden && $('settings').hidden) nextLevel(); }
  else if (r === 'pause') choose(true);
}
function watchPads() {
  if (!navigator.getGamepads) return;
  let timer = 0;
  const look = () => { timer ||= setInterval(() => pollPads(performance.now()), 4); };
  addEventListener('gamepadconnected', look);
  addEventListener('gamepaddisconnected', e => {
    pads.delete(e.gamepad.index);
    if (axe?.index === e.gamepad.index) { axe = null; if (hands === 'guitar') inHand(TOUCH ? 'touch' : 'keys'); guitarNews(); if (mode === 'play') pause(); }
    if (!pads.size) { clearInterval(timer); timer = 0; }
  });
  if ([...navigator.getGamepads()].some(Boolean)) look();
}

/* What a key means if it comes from a guitar that poses as a keyboard, or null. */
function typedRole(code) {
  const g = prefs.pads.keys, i = g ? g.lanes.indexOf('k' + code) : -1, j = g ? g.strum.indexOf('k' + code) : -1;
  return i >= 0 ? 'lane' + i : j >= 0 ? ['up', 'down'][j] : null;
}

/* ---- finding your way around without a mouse ------------------------------ */

/* Is there a question on the screen while a song is coming in? If not, nothing should be pressed by accident. */
const answers = () => !!$('cardrow').querySelector('.main');
/* What can be picked on the screen in front, from top to bottom. */
function choices() {
  const seen = (id, what = 'button') => [...$(id).querySelectorAll(what)].filter(e => e.offsetParent && !e.disabled);
  if (!$('tuner').hidden) return seen('tuner');
  if (!$('card').hidden) return mode === 'busy' && !answers() ? [] : seen('cardrow');
  if (mode === 'cal') return seen('cal');
  if (!$('settings').hidden) return seen('settings', 'button, input[type=checkbox]');
  if (shelfUp()) return [$('lucky'), ...tapes.map(t => t.button)];
  return mode === 'results' ? seen('results') : mode === 'title' ? seen('title') : [];
}
const bigOne = list => list.find(e => e.classList.contains('main')) || list[0];
function moveTo(step, quick) {
  if (atHome()) return windTo(aim + step, quick);
  const list = choices(), at = list.indexOf(document.activeElement);
  if (!list.length) return;
  const el = at < 0 ? bigOne(list) : list[clamp(at + step, 0, list.length - 1)];
  document.body.classList.add('padded');
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: shelfUp() ? 'center' : 'nearest', behavior: quick || CALM ? 'auto' : 'smooth' });
}
/* Press what is lit up, or the big button if nothing is. */
function choose(big) {
  if (atHome()) return playLoaded();
  const list = choices(), here = document.activeElement;
  if (!list.length) return;
  const el = list.includes(here) && !(big && list.some(e => e.classList.contains('main'))) ? here : bigOne(list);
  document.body.classList.add('padded');
  el.click();
}
for (const ev of ['pointerdown', 'mousemove']) addEventListener(ev, () => document.body.classList.remove('padded'));

/* ---- tuning up: the player shows us where the frets are --------------------- */

let tuning = null;             // { lanes, strum, from, rest, ready, asked } while that goes on
function tuneUp(s) {
  tuning = { lanes: [], strum: [], from: s || null, rest: new Map(), ready: performance.now() + 200 };
  if (!$('lamps').children.length) $('lamps').innerHTML = FRET_COLORS.map(c => `<li style="--c:${c}"></li>`).join('');
  $('tuner').hidden = false;
  $('tuneskip').textContent = 'Not now'; $('tuneskip').className = 'back'; $('tuneagain').hidden = true;
  document.activeElement?.blur?.();
  askNext();
  spare();
}
function askNext(note) {
  const { lanes, strum } = tuning, n = lanes.length;
  tuning.asked = performance.now();
  $('tunehead').textContent = 'Tune up';
  $('tunetext').textContent = n < 5 ? `Press the ${FRETS[n]} fret.` : strum.length ? 'Now strum up.' : 'Strum down once.';
  $('tunenote').textContent = note || (n ? '' : 'Guitars disagree about which button is which fret, so show me once.');
  [...$('lamps').children].forEach((l, i) => { l.className = i < n ? 'on' : i === n ? 'next' : ''; });
}
/* A button or switch that has just gone down on a controller, as a code. */
function fresh(pad, s, perf) {
  const ask = tuning || binding, picking = !!binding || tuning.lanes.length < 5;
  // The frets are normally among the first six buttons and strumming is the d pad, so a tilt or a bumped whammy does not answer.
  // If nothing has fitted for a while, take whatever comes.
  const picky = tuning && usual(pad) && perf - tuning.asked < 7000;
  let rest = ask.rest.get(s.index), hit = null;
  if (!rest) ask.rest.set(s.index, rest = { b: pad.buttons.map(b => b.pressed), a: [...pad.axes], held: -1 });
  pad.buttons.forEach((b, i) => {
    if (b.pressed && !rest.b[i] && (!picky || (picking ? i < 6 : i === 12 || i === 13))) hit ??= 'b' + i;
    rest.b[i] = b.pressed;
  });
  if (!picky && !(tuning && picking)) pad.axes.forEach((v, i) => {
    if (Math.abs(v - rest.a[i]) < .6) { if (rest.held === i) rest.held = -1; }
    else if (!hit && rest.held !== i) { hit = `a${i}:${v.toFixed(1)}`; rest.held = i; }                    // let go before it counts again
  });
  return perf > ask.ready ? hit : null;
}
function heard(code, s) {
  const t = tuning;
  t.from ||= s;
  if (t.from !== s && t.lanes.length) return;           // one guitar at a time
  t.from = s;
  if ([...t.lanes, ...t.strum].includes(code)) return askNext('That one is taken already.');
  if (t.lanes.length < 5) t.lanes.push(code);
  else if (code === 'b12' || code === 'b13') t.strum = ['b12', 'b13'];
  else t.strum.unshift(code);                          // down was asked for first, but up comes first in a layout
  if (t.strum.length < 2) return askNext();
  const layout = { guitar: true, lanes: t.lanes, strum: t.strum };
  prefs.pads[padKey(s)] = layout; keep();
  for (const o of [s, ...pads.values()]) if (padKey(o) === padKey(s)) { Object.assign(o.layout, layout); o.ask = false; }
  axe = lead = s; tuning = null; calm = performance.now() + 500;
  inHand('guitar'); guitarNews();
  $('tunehead').textContent = 'In tune';
  $('tunetext').textContent = 'Strum to move around, green to pick, red to go back.';
  $('tunenote').textContent = (navigator.userActivation?.hasBeenActive === false ? `${TOUCH ? 'Tap' : 'Click'} the page once before you play, because browsers stay silent until you do. ` : '')
    + 'In a song, lift the neck for star power and shake the whammy on long notes.';
  [...$('lamps').children].forEach(l => { l.className = 'on'; });
  $('tuneskip').textContent = mode === 'paused' ? 'Carry on' : 'Pick a song'; $('tuneskip').className = 'main'; $('tuneagain').hidden = false;
}
function endTuning(pick) {
  if (tuning?.from) tuning.from.ask = false;
  tuning = null;
  $('tuner').hidden = true;
  guitarNews();
  if (pick) { $('settings').hidden = true; if (mode === 'paused') resume(); else browse(); }
}

/* Say on the title screen and in the settings how the guitar is doing. */
function guitarNews() {
  const named = axe && /crkd/i.test(axe.id) ? 'Your CRKD guitar' : 'Your guitar', tuned = axe && prefs.pads[padKey(axe)]?.lanes;
  $('axeline').textContent = tuned ? `${named} is in tune.` : axe ? `${named} is plugged in.` : `Got a guitar controller? ${TOUCH ? 'Pair it' : 'Plug it in'} and press a fret.`;
  $('axenow').textContent = tuned ? `${named} is plugged in and in tune.` : axe ? `${named} is plugged in but not in tune yet.` : 'None yet. Browsers only notice one after you press something on it.';
  $('tunein').textContent = tuned ? 'Tune it again' : 'Tune up';
  $('tunein').hidden = $('p-axe').hidden = !axe;
  $('p-axe').textContent = tuned ? 'Guitar in tune' : 'Tune the guitar';
  document.body.classList.toggle('axe', !!axe);
}
