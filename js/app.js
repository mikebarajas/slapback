/* ------------------------------------------------------------------ *
 *  THE APP
 *  Menus, keys, touch and the main loop.
 * ------------------------------------------------------------------ */

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wait = ms => new Promise(r => setTimeout(r, ms));
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TOUCH = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPod|Mobile/.test(navigator.userAgent);   // asking about hover as well would miss some phones that claim to have a mouse
const PHONE = document.documentElement.classList.contains('phone');      // set at the top of the page: which of the two layouts is this?
const ANDROID = /android/i.test(navigator.userAgent);
const HUES = ['--cherry', '--gold', '--bone', '--sea', '--pink'];

/* ---- things we remember between visits -------------------------------- */

const KEYS = { 3: ['KeyD', 'KeyF', 'KeyJ'], 4: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'], 5: ['KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK'] };
const STRUM = ['Enter', 'ArrowDown', 'ArrowUp', 'ShiftRight'];
const prefs = { level: 'medium', speed: 1, hit: 0, sync: 0, vol: .9, strum: false, muffle: true, video: true, full: true, bot: false, tilt: true, lean: 20, buzz: true, keys: {}, pads: {}, best: {}, takes: {}, last: '' };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('slapback') || '{}')); } catch { /* private window */ }
const keep = () => { try { localStorage.setItem('slapback', JSON.stringify(prefs)); } catch { /* fine without */ } };
if (!LEVELS[prefs.level]) prefs.level = 'medium';

/* ---- state -------------------------------------------------------------- */

const deck = new Deck();
let stage = null;
let mode = 'title';           // title (with or without the shelf over it), busy, play, paused, results, cal
let view = 0;                 // camera: 0 on the title screen, 1 in play
let song = null;              // what is on the tape now
let loading = null;           // set while a song is on its way, so it can be called off
let picture = null;           // the video behind the tape, if the file had one
let lastFrame = performance.now();
let binding = null;           // set while the player is choosing keys

const lit = new Float32Array(5), flash = new Float32Array(5);
let beams = [], sparks = [], hotGlow = 0, thump = 0, bend = 0;

const level = () => LEVELS[prefs.level];
const songTime = perf => deck.hearing(perf) - song.zero - (song.sync ?? prefs.sync) / 1000;

/* What is the player holding? Whatever was played last: touch, keys, guitar, or pad for a plain gamepad. */
let hands = TOUCH ? 'touch' : 'keys';
let strumKeys = prefs.strum;  // are the keys being played like a guitar?
const strumming = () => hands === 'guitar' || (hands === 'keys' && strumKeys) || (hands === 'pad' && prefs.strum);
function inHand(now, anyway) {
  if (hands === now && !anyway) return;
  hands = now;
  if (song) song.take.strum = strumming();
  labelKeys(); keyText();
}

/* A song is a listener, a charter and a take, with a place on the audio clock. */
function makeSong(o) {
  const s = { title: '', artist: '', key: '', start: -.12, ...o, zero: 0, printed: 0, charted: 0, level: prefs.level };
  s.charter = new Charter(s.listener, s.level);
  s.take = new Take({ lanes: level().lanes, strum: strumming(), strict: s.level === 'hard' || s.level === 'expert', bot: prefs.bot, on: events });
  return s;
}

/* Write the chart up to a moment in the song, or until `ms` milliseconds have gone. */
function writeChart(s, until, ms = 1e9) {
  const from = performance.now();
  while (s.charted < Math.min(until, s.duration) && performance.now() - from < ms) {
    s.charted += .5;
    s.take.add(s.charter.advance(Math.min(s.charted, s.duration), s.charted + FORESIGHT));
  }
}

/* What the take tells us. */
const events = {
  hit(n, grade, off) {
    const c = stage.colors[n.lane];
    flash[n.lane] = 1; if (hands === 'touch') buzz(9);
    beams.push({ lane: n.lane, age: 0, big: grade === 'perfect' });
    if (!CALM) for (let i = 0; i < (grade === 'perfect' ? 16 : 7); i++) {
      const a = Math.random() * 6.283, r = stage.size * (.3 + Math.random() * .5), v = Math.random();
      sparks.push({ x: stage.laneX(n.lane) + Math.cos(a) * r, u: Math.sin(a) * r * stage.flat, l: .05, vx: Math.cos(a) * (.3 + v), vu: Math.sin(a) * .5, vl: 1.1 + Math.random() * 2.6, age: 0, life: .3 + Math.random() * .3, w: .011 + Math.random() * .017, c });
    }
    events.better(n, grade, off);
  },
  better(n, grade, off) { call(grade === 'perfect' ? 'Perfect' : off < 0 ? 'Early' : 'Late', grade === 'perfect' ? HUES[1] : HUES[3]); },
  miss() { if (prefs.muffle) deck.dropout(); call('Miss', HUES[0]); },
  stray() { if (prefs.muffle) deck.dropout(); },
  hot(on) { deck.saturate(on); if (on) { call('Star power', HUES[0]); buzz([25, 40, 60]); } },
};

/* ---- moving between screens --------------------------------------------- */

function go(next) {
  mode = next;
  const playing = next === 'play' || next === 'paused';
  $('title').hidden = $('pocket').hidden = next !== 'title';      // the page shows only the one that fits the device
  if (next !== 'title') { $('shelf').hidden = true; $('title').inert = false; }
  $('hud').hidden = !playing;
  $('results').hidden = next !== 'results';
  $('cal').hidden = next !== 'cal';
  if (next !== 'busy' && next !== 'paused') hideCard();
  document.body.classList.toggle('play', playing);
  $('labels').hidden = !playing;
  if (next === 'title') { stage?.setLanes(5, true); song = null; beams = []; sparks = []; flash.fill(0); lit.fill(0); showPocket(); }
  if (next === 'play') settle();
  steady(next === 'play');
  if (playing) { deck.volume(prefs.vol); document.activeElement?.blur?.(); labelKeys(); }
  stayAwake(next === 'play' || next === 'busy');
  spare();
}
let awake = null;
async function stayAwake(on) {
  try { if (on && !awake) awake = await navigator.wakeLock?.request('screen'); else if (!on && awake) { const a = awake; awake = null; await a.release(); } } catch { awake = null; }
}
/* Tilting the phone must not turn the picture. */
function steady(on) {
  if (PHONE) try { if (on) screen.orientation.lock(screen.orientation.type).catch(() => {}); else screen.orientation.unlock(); } catch { /* not every browser can */ }
}
/* On a phone the game takes the whole screen. iPhones do not allow that, so there it simply does not happen. */
function fillScreen() {
  if (TOUCH && prefs.full && !document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch(() => {});
}
function card(head, text, buttons = [], bar, art) {
  $('card').classList.toggle('dim', mode !== 'busy');
  $('cardart').innerHTML = art ? cassette(art) : ''; $('cardart').hidden = !art;
  $('cardhead').textContent = head; $('cardtext').textContent = text;
  $('bar').hidden = bar === undefined; if (bar !== undefined) progress(bar);
  $('cardrow').replaceChildren(...buttons.map(([label, fn, kind = '']) => { const b = document.createElement('button'); b.textContent = label; b.className = kind; b.onclick = fn; return b; }));
  $('card').hidden = false;
}
const hideCard = () => { $('card').hidden = true; wondering = false; };
const progress = (v, text) => { $('bar').firstChild.style.width = v * 100 + '%'; if (text) $('cardtext').textContent = text; };

/* One step back, however it is asked for: the phone's Back button, Escape, or red on a guitar. */
function stepBack() {
  if (binding) endBinding(false);
  else if (!$('tuner').hidden) endTuning();
  else if (mode === 'cal') closeCal();
  else if (wondering) $('cardrow').querySelector('.back').click();
  else if (!$('settings').hidden) closeSettings();
  else if (shelfUp()) closeShelf();
  else if (mode === 'play') pause();
  else if (mode === 'results') newSong();
  else if (mode !== 'title') $('cardrow').querySelector('.back')?.click();
}
/* The browser's Back button only comes to us if there is a spare entry in its history, so keep one while there is somewhere to go back to. */
let spared = !!history.state?.spare;
const deep = () => mode !== 'title' || shelfUp() || !$('settings').hidden || !$('tuner').hidden;
function spare() {
  if (spared || !deep()) return;
  try { history.pushState({ spare: true }, ''); spared = true; } catch { /* some frames do not allow it */ }
}
addEventListener('popstate', () => {
  spared = !!history.state?.spare;
  if (spared) return;
  if (deep()) { stepBack(); spare(); } else history.back();
});

/* Clear the stage for a new song. The signal says when the player has changed their mind. */
function clearStage(head, text, back = quit, art) {
  loading?.abort(); loading = new AbortController();
  deck.power(); deck.halt(); stopPicture(); fillScreen();
  go('busy');
  card(head, text, [['Never mind', back, 'back']], 0, art);
  return loading.signal;
}
/* Leave whatever is going on. */
function quit() {
  loading?.abort(); loading = null;
  if (deck.ctx) { deck.halt(); deck.saturate(false); deck.wobble(0); }
  stopPicture(); go('title');
}
const newSong = () => song?.record ? browse() : quit();
const failed = (head, text) => card(head, text, [['Back', quit, 'main back']]);
function stopPicture() { picture?.stop(); picture = null; $('screen').hidden = $('shade').hidden = true; }

/* ---- a file, or the house track ------------------------------------------ */

let houseBuffer = null;
async function playHouse() {
  const signal = clearStage('Slack Tide', 'The house track, played fresh by code. One moment.', quit, HOUSETAPE);
  await wait(0); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
  try {
    if (!houseBuffer) {
      const t = renderHouseTrack(deck.ctx.sampleRate);
      houseBuffer = deck.ctx.createBuffer(2, t.left.length, deck.ctx.sampleRate);
      houseBuffer.copyToChannel(t.left, 0); houseBuffer.copyToChannel(t.right, 1);
    }
    await chartBuffer(houseBuffer, { title: 'Slack Tide', key: 'house' }, signal, .4);
  } catch (e) { console.error(e); failed('The house track would not start', 'This browser refused to make sound. Reload the page and try once more.'); }
}
async function playFile(file) {
  if (!file) return;
  const signal = clearStage('Loading the reel', file.name);
  let buffer;
  try { buffer = await deck.ctx.decodeAudioData(await file.arrayBuffer()); }
  catch { return signal.aborted || failed('That file will not play', 'This browser could not read any sound in ' + file.name + '. MP3, M4A, WAV and most MP4 files work.'); }
  if (signal.aborted) return;
  if (buffer.duration < 5) return failed('That is a bit short', 'Give it at least 5 seconds of music.');
  if (file.type.startsWith('video/')) picture = new Reel(file);
  await chartBuffer(buffer, { title: file.name.replace(/\.[^.]+$/, ''), key: 'file:' + file.name + ':' + file.size }, signal, .2);
}

/* Listen to the whole song, then write its chart. `from` is how far along the bar already is. */
async function chartBuffer(buffer, about, signal, from = 0) {
  const sr = buffer.sampleRate, a = buffer.getChannelData(0), b = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : a;
  const mono = new Float32Array(a.length);
  for (let i = 0; i < mono.length; i++) mono[i] = (a[i] + b[i]) / 2;
  const L = new Listener(sr);
  L.whole = mono;
  let t = performance.now();
  for (let i = 0; i < mono.length; i += 8192) {
    L.push(mono.subarray(i, i + 8192));
    if (performance.now() - t > 40) { progress(from + (1 - from) * i / mono.length); await wait(0); if (signal.aborted) return; t = performance.now(); }
  }
  L.push(new Float32Array(sr * 2));
  L.readTempo();
  await startBuffer({ ...about, buffer, listener: L, duration: buffer.duration });
}
async function startBuffer(o) {
  const mine = loading;
  await Promise.race([deck.power(), wait(400)]);
  if (loading !== mine) return;
  if (deck.ctx.state !== 'running') return askForTap(o);
  o.listener.rewind();
  song = makeSong({ ...o, end: o.duration });
  writeChart(song, 12);                // the rest gets written while this plays
  stage.setLanes(level().lanes); stage.wipe();
  prefs.takes[song.key] = (prefs.takes[song.key] || 0) + 1; keep();
  deck.saturate(false); deck.wobble(0);
  song.zero = deck.play(song.buffer, 0, 3.2);
  carryFrets(song.take);
  go('play');
}
/* Browsers keep a page silent until it has been clicked, tapped or typed at, and a guitar does not count. */
function askForTap(o) {
  let used = false;
  const start = () => {
    removeEventListener('click', start, true); removeEventListener('keydown', start, true);
    if (used) return;
    used = true;
    if (mode === 'busy') startBuffer(o);
  };
  go('busy');
  card('Ready', `One ${TOUCH ? 'tap' : 'click'} on the page and it rolls. Browsers stay silent until then${axe ? ', and a guitar does not count' : ''}.`, [['Start the tape', start, 'main']]);
  addEventListener('click', start, true); addEventListener('keydown', start, true);
}

/* ---- pausing --------------------------------------------------------------- */

function pause() {
  if (mode !== 'play') return;
  const now = performance.now();
  song.held = { perf: now, t: songTime(now) };
  deck.brake(); deck.wobble(0);
  go('paused'); pauseCard();
}
const pauseCard = () => card('Tape stopped', 'It rewinds a little when you carry on.', [['Carry on', resume, 'main'], ['Start over', () => { fillScreen(); startBuffer(song); }], ['Calibrate', openCal], ['New song', newSong, 'back']]);
async function resume() {
  fillScreen();
  await Promise.race([deck.power(), wait(400)]);
  if (mode !== 'paused') return;
  const t = song.held.t;
  for (const n of song.take.notes) if (n.s === HOLDING) n.s = HIT;
  if (!prefs.bot) { song.take.down.fill(false); carryFrets(song.take); }
  song.zero = t > .5 ? deck.play(song.buffer, Math.max(0, t - 1.8), .1) : deck.play(song.buffer, 0, 2);
  song.held = null;
  go('play');
}
const toggle = () => mode === 'paused' ? resume() : pause();
document.addEventListener('visibilitychange', () => { if (document.hidden) { awake = null; pause(); } });
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) pause(); });      // the phone's Back button leaves full screen first

/* ---- the end ----------------------------------------------------------------- */

const VERDICTS = [[.97, "That's the one"], [.9, "That's a keeper"], [.78, 'Good take'], [.6, 'Rough take'], [0, 'Roll it back']];
function songOver() {
  const s = song, k = s.take, acc = k.accuracy;
  calm = performance.now() + 1200;
  deck.halt(); deck.saturate(false); deck.wobble(0);
  const id = s.key + '|' + s.level, was = prefs.best[id] || 0, score = Math.round(k.score), record = !prefs.bot && score > was && k.seen > 0;
  if (record) prefs.best[id] = score;
  keep();
  echo($('verdict'), prefs.bot ? 'Robot take' : !k.seen ? 'Nothing played' : VERDICTS.find(v => acc >= v[0])[1]);
  $('what').textContent = `${s.artist ? `${s.title} by ${s.artist}` : s.title}, ${LEVELS[s.level].name}, take ${prefs.takes[s.key] || 1}.`
    + (record && was ? ` Beats your old best of ${was.toLocaleString()}.` : was >= score && was ? ` Your best is ${was.toLocaleString()}.` : '');
  $('fscore').textContent = score.toLocaleString();
  $('facc').textContent = Math.floor(acc * 100) + '%';
  $('faccl').textContent = `${k.hits} of ${k.seen} notes`;
  $('fbest').textContent = k.best;

  // How early or late, in 10 ms steps.
  const bins = new Array(25).fill(0);
  for (const o of k.offs) bins[clamp(Math.round(o * 100) + 12, 0, 24)]++;
  const top = Math.max(1, ...bins);
  $('hist').innerHTML = bins.map((v, i) => `<i style="height:${100 * v / top}%;--c:var(${Math.abs(i - 12) <= 4 ? '--gold' : Math.abs(i - 12) <= 8 ? '--sea' : '--cherry'})"></i>`).join('');
  $('timing').hidden = k.offs.length < 8 || prefs.bot;
  const sorted = [...k.offs].sort((a, b) => a - b), mid = Math.round(1000 * (sorted[sorted.length >> 1] || 0));
  $('bias').textContent = Math.abs(mid) < 6 ? 'Your timing is centered. Nothing to adjust.' : `You usually hit ${Math.abs(mid)} ms ${mid > 0 ? 'late' : 'early'}.`;
  $('fix').hidden = $('timing').hidden || Math.abs(mid) < 6;
  $('fix').textContent = `Adjust timing by ${Math.abs(mid)} ms`;
  $('fix').onclick = () => { prefs.hit = clamp(prefs.hit + mid, -150, 250); keep(); $('fix').hidden = true; $('bias').textContent = 'Adjusted. Hits like that now count as dead on.'; };

  $('again').onclick = () => { fillScreen(); startBuffer(s); };
  $('home').onclick = newSong;
  $('credit').hidden = !s.record; if (s.record) $('credit').innerHTML = credit(s.record);
  go('results');
}

/* ---- the frame ----------------------------------------------------------------- */

const ease = v => v * v * (3 - 2 * v);
const mix = (a, b, k) => a + (b - a) * k;

function camera(w, h) {
  const tall = h > w * 1.05, low = !tall && h < 480, wide = w >= 860 || (low && w >= 560);
  const video = picture && prefs.video;
  const a = wide ? { cx: w * .745, half: Math.min(w * .225, h * .46), horizon: h * .15, head: h * .87 } : { cx: w * .5, half: w * .44, horizon: h * .005, head: h * .36 };
  const b = tall ? { cx: w * .5, half: w * .465, horizon: h * (video ? .24 : .19), head: h * .80 }
    : PHONE && thumbsUp() ? { cx: w * .5, half: clamp(w * .5 - thumbRoom() - 16, w * .14, Math.min(w * .25, h * .56)), horizon: h * .14, head: h * .80 }
    : { cx: w * .5, half: Math.min(w * (low ? .27 : .235), h * (low ? .56 : .50)), horizon: h * (video ? .28 : .17), head: h * (low ? .80 : .83) };
  const k = ease(view), o = {};
  for (const p in a) o[p] = mix(a[p], b[p], k);
  return o;
}

/* On the title screen the leader rolls by with a few dark splices on it. */
const PARADE = [[0, 1], [1, 2], [1.5, 3], [2, 4], [3, 2], [4, 0], [4, 2], [5, 1], [6, 3], [6.5, 2], [7, 1]];
const DARK = [.17, .098, .065];

function frame(perf) {
  requestAnimationFrame(frame);
  const real = (perf - lastFrame) / 1000, dt = Math.min(real, .05); lastFrame = perf;
  if (shelfUp() || (PHONE && mode === 'title')) return;      // nothing of the stage shows, so save the battery
  deck.tick(perf);

  const want = mode === 'title' ? 0 : 1;
  view = CALM || PHONE ? want : view + clamp(want - view, -dt * 1.7, dt * 1.7);
  stage.resize();
  const cam = camera(stage.w, stage.h); stage.look(cam);
  if (view !== want) placeLabels();
  const fold = stage.project(0, stage.path.A + stage.path.R * .8)[1];
  $('room').style.setProperty('--fold', fold.toFixed(1) + 'px');

  const video = picture && prefs.video && mode !== 'title' && mode !== 'busy';
  const L = LEVELS[song ? song.level : prefs.level];
  const reach = video ? stage.path.A * .98 : stage.reach;
  const speed = mode === 'title' ? 1.7 : reach / L.travel * prefs.speed;

  // What time is it on the tape?
  let now = perf / 1000;
  if (song) {
    if (mode === 'paused') { const e = Math.min((perf - song.held.perf) / 1000, Deck.STOP); now = song.held.t + e - e * e * .49 / Deck.STOP; }
    else now = songTime(perf);
  } else if (CALM) now = 3;

  if (song && mode === 'play') {
    writeChart(song, now + 40, 3);
    bend = hands === 'guitar' && axe && song.take.holding ? axe.bar : 0;
    deck.wobble(bend); song.take.shake(bend, dt);
    song.take.step(now - prefs.hit / 1000, dt, real > 1);
    if (now > song.end + .2) songOver();
  }
  if (song && mode === 'cal') { song.take.step(now, dt); thump = 0; if (now > song.duration - 2) runCal(cal.step); }
  else if (song) printRows(now, dt); else thump = 0;

  draw(now, speed, reach, dt, video);
  if (video && picture) showPicture(perf); else if (!$('screen').hidden) $('screen').hidden = $('shade').hidden = true;
  if (song && mode !== 'cal') (PHONE ? pocketHud : hud)(now, dt, perf);
}

/* Lay the spectrum on the tape a few seconds before it is needed. */
function printRows(now, dt) {
  const L = song.listener;
  const to = Math.min(L.rows.n, Math.floor((now + 4) / L.dt));
  if (now + 4 < song.printed * L.dt - 6) song.printed = Math.max(0, to - 700);
  for (; song.printed < to; song.printed++) stage.print(song.printed, L.rows.a, song.printed * L.B, L.B);
  const f = Math.floor(now / L.dt), b = f > 0 && f < L.bass.n ? L.bass.a[f] : 0;
  thump = Math.max(Math.min(1, b / 7), thump * Math.exp(-dt * 6));
}

function draw(now, speed, reach, dt, video) {
  const S = stage, take = song?.take, hot = take?.hot > 0 ? 1 : 0;
  hotGlow += (hot - hotGlow) * Math.min(1, dt * 7);
  for (let i = 0; i < 5; i++) { flash[i] = Math.max(0, flash[i] - dt * 5.5); lit[i] += ((take?.down[i] ? 1 : 0) - lit[i]) * Math.min(1, dt * 30); }

  S.begin();
  if (!video) {
    // The kick drum throws a little light on the back wall.
    if (thump > .02 && !CALM) S.glow(-4.2, 4.2, S.path.A, S.path.A + S.path.R * QUARTER + 5.5, -.3, -.3, [.22, .62, .66], .20 * thump, false);
    S.shadow(.34);
  }
  S.tape({ now, speed, dt: song ? song.listener.dt : .01, reel: song ? [song.start, song.end] : [1e6, 2e6], down: lit, flash, hot: hotGlow * (.8 + .2 * Math.sin(now * 11)), fade: video ? [reach * .72, reach * 1.02] : [90, 91] });

  const far = now + reach / speed + .1, u = t => (t - now) * speed;
  const haze = v => video ? clamp((reach - v) / (reach * .26), 0, 1) : 1;

  if (song) {
    const beats = song.listener.beats;
    if (song.listener.trust > .3) for (let i = beats.length - 1; i >= 0 && beats[i] > now - .1; i--) if (beats[i] < Math.min(far, song.end)) S.bar(u(beats[i]), .013, [1, .9, .68], .2 * haze(u(beats[i])));
  }
  S.pickup();
  const list = [];
  if (song) {
    for (let i = take.first; i < take.notes.length && take.notes[i].t < far; i++) list.push(take.notes[i]);
    for (const n of list) {
      if (!n.hold) continue;
      const end = n.t + n.hold;
      if (end < now - .3) continue;
      const c = S.colors[n.lane];
      if (n.s === HOLDING) S.strip(n.lane, 0, u(end), c, { live: 1, alpha: 1, sway: CALM ? 0 : .055 * bend, phase: now * 34 });
      else if (n.s === WAIT) S.strip(n.lane, u(n.t), Math.min(u(end), reach + 1), c, { alpha: haze(u(n.t)) });
      else S.strip(n.lane, Math.max(u(n.t), n.s === HIT ? 0 : -.3), u(end), c.map(v => v * .35 + .08), { alpha: .5 });
    }
  }
  for (let i = 0; i < S.lanes; i++) if (song?.solo === undefined || song.solo === i) S.target(i, lit[i], flash[i]);
  S.turn('well', 'piston', 'rim');

  // Notes, far to near.
  for (let i = list.length - 1; i >= 0; i--) {
    const n = list[i], v = u(n.t);
    if (n.chord && i > 0 && list[i - 1].t === n.t && n.s === WAIT) {
      const a = S.laneX(list[i - 1].lane), b = S.laneX(n.lane), h = S.size * S.flat * .16;
      S.quad([[a, v - h, .02], [b, v - h, .02], [b, v + h, .02], [a, v + h, .02]], [1, .95, .82], .7 * haze(v));
    }
    if (n.s === WAIT) S.note(n.lane, v, S.colors[n.lane], { alpha: haze(v), hammer: take.strum && n.hop ? 1 : 0, hot: hotGlow });
    else if (n.s === MISSED || n.s === SKIPPED) { const a = 1 - (now - n.t - .1) * 4; if (a > 0) S.note(n.lane, v, S.colors[n.lane].map(c => c * .3 + .06), { alpha: Math.min(.8, a) }); }
  }
  if (mode === 'title') {
    const b = now * 1.9, loop = Math.floor(b / 8) * 8;
    for (let k = 2; k >= -1; k--) for (let i = PARADE.length - 1; i >= 0; i--) {
      const v = (loop + k * 8 + PARADE[i][0] - b) / 1.9 * speed;
      if (v > -.3 && v < reach + .5) S.note(PARADE[i][1], v, DARK, { alpha: v < 0 ? clamp(1 + v * 5, 0, 1) : 1 });
    }
  }
  S.turn('note');
  S.roller();

  // Light thrown up by hits.
  for (const b of beams) {
    b.age += dt;
    const k = 1 - b.age / (b.big ? .26 : .18), X = S.laneX(b.lane), w = S.size * 1.35, g = S.socket * (1.75 - .7 * k);
    if (k > 0) {
      S.glow(X - w, X + w, 0, 0, 0, (b.big ? 1.25 : .7) * (1.25 - k * .25), S.colors[b.lane], .75 * k, true);
      S.blot(X, 0, g * 1.15, g * S.flat * 1.15, [1, .95, .85], .55 * k, 1);
      S.blot(X, 0, g, g * S.flat, S.colors[b.lane].map(v => v * .6 + .4), .9 * k, 2);
    }
  }
  beams = beams.filter(b => b.age < .26);
  if (song) for (const n of take.notes.slice(take.first)) if (n.s === HOLDING) {
    const X = S.laneX(n.lane), w = S.size * 1.15, k = .5 + .2 * Math.sin(now * 40);
    S.glow(X - w, X + w, 0, 0, 0, .55 + .15 * Math.sin(now * 23), S.colors[n.lane], k, true);
  } else if (n.t > now + .2) break;
  for (const p of sparks) {
    p.age += dt; p.x += p.vx * dt; p.u += p.vu * dt; p.l += p.vl * dt; p.vl -= 7.5 * dt;
    const k = 1 - p.age / p.life, r = p.w * (.6 + .4 * k);
    if (k > 0 && p.l > 0) S.glow(p.x - r, p.x + r, p.u, p.u, p.l - r, p.l + r, p.c.map(v => v + (1 - v) * .55 * k), Math.min(1, k * 2), false);
  }
  sparks = sparks.filter(p => p.age < p.life && p.l > 0);
  S.flush();
}

function showPicture(perf) {
  const c = $('screen'), w = Math.min(960, stage.w), h = Math.round(w * stage.h / stage.w);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const ok = picture.paint(c.getContext('2d', { alpha: false }), songTime(perf), mode === 'play');
  c.hidden = $('shade').hidden = !ok;
}

/* ---- instruments ------------------------------------------------------------------ */

const shown = { times: 0, streak: -1, clock: '', needle: -1, ready: null, count: null };
function buildInstruments() {
  buildWheels($('wheels'));
  // The VU meter. Its needle is your charge, and the red is where tape starts to saturate.
  const at = (deg, r) => [120 + r * Math.sin(deg * Math.PI / 180), 146 - r * Math.cos(deg * Math.PI / 180)].map(v => v.toFixed(1)).join(' ');
  const marks = [[-46, '20'], [-31, '10'], [-21, '7'], [-13, '5'], [-6, '3'], [2, '0'], [17, '1'], [31, '2'], [46, '3']];
  $('meter').innerHTML = `<rect width="240" height="136" rx="7" fill="#0b0a09"/><rect x="7" y="7" width="226" height="122" rx="3" fill="#fbeecb" id="face"/>
    <path d="M${at(-48, 92)} A92 92 0 0 1 ${at(2, 92)}" fill="none" stroke="#14110d" stroke-width="3"/><path d="M${at(2, 92)} A92 92 0 0 1 ${at(48, 92)}" fill="none" stroke="#ec4a2f" stroke-width="8"/>
    ${marks.map(([d, t], i) => `<path d="M${at(d, 92)} L${at(d, 101)}" stroke="${i > 4 ? '#c7331b' : '#14110d'}" stroke-width="2.5"/><text x="${at(d, 109).split(' ')[0]}" y="${at(d, 109).split(' ')[1]}" text-anchor="middle" font-family="Archivo, Arial" font-weight="700" font-size="13" fill="${i > 4 ? '#c7331b' : '#14110d'}">${t}</text>`).join('')}
    <text x="120" y="90" text-anchor="middle" font-family="Shrikhand, Georgia" font-size="22" fill="#14110d">VU</text>
    <g id="needle" style="transform-origin:120px 146px"><path d="M120 146 L120 44" stroke="#14110d" stroke-width="2.6"/></g><path d="M78 129 A42 30 0 0 1 162 129 Z" fill="#0b0a09"/>`;
  const reel = '<circle class="pack" r="20" fill="#5a3823"/><circle r="26" fill="none" stroke="#fbeecb" stroke-width="2"/><g class="hub"><circle r="8" fill="#fbeecb"/>' + [0, 120, 240].map(a => `<path d="M0 -7 L0 -25" stroke="#fbeecb" stroke-width="4" transform="rotate(${a})"/>`).join('') + '<circle r="2.6" fill="#0e3a40"/></g>';
  $('reelL').innerHTML = $('reelR').innerHTML = reel;
}

let spin = 0;
function hud(now, dt, perf) {
  const { take } = song;
  setWheels($('wheels'), take.score);
  const { times, streak } = take;
  if (times !== shown.times) { $('times').textContent = times + 'x'; $('times').style.color = `var(${take.hot > 0 ? '--cherry' : ['--bone', '--bone', '--gold', '--sea', '--pink'][Math.min(4, times)]})`; shown.times = times; }
  if (streak !== shown.streak) { $('streak').textContent = streak > 1 ? streak + ' in a row' : ''; shown.streak = streak; }

  const aim = -46 + 92 * take.charge + (take.hot > 0 ? Math.sin(perf / 37) * 2.5 : 0);
  shown.needle = shown.needle < -90 ? aim : shown.needle + (aim - shown.needle) * Math.min(1, dt * 9);
  $('needle').style.transform = `rotate(${shown.needle.toFixed(2)}deg)`;
  const ready = take.hot > 0 ? 'hot' : take.charge >= .5 ? 'ready' : 'low';
  if (ready !== shown.ready || hands !== shown.hands) {
    shown.ready = ready; shown.hands = hands;
    $('vu').classList.toggle('ready', ready === 'ready' || ready === 'hot');
    $('face').setAttribute('fill', ready === 'hot' ? '#ffb86b' : '#fbeecb');
    $('vuline').textContent = ready === 'hot' ? 'Star power, double points' : ready === 'ready' ? { touch: 'Tap for star power', keys: 'Space for star power', guitar: 'Lift for star power', pad: 'Select for star power' }[hands] : 'Play clean for star power';
  }

  const total = song.duration, done = clamp(now / total, 0, 1);
  if (mode !== 'paused' && !CALM) spin += dt * 150;
  const r = k => Math.sqrt(64 + k * (23.5 * 23.5 - 64));
  for (const [id, k] of [['reelL', 1 - done], ['reelR', done]]) { const g = $(id); g.firstChild.setAttribute('r', r(k).toFixed(1)); g.lastChild.setAttribute('transform', `rotate(${(spin * 14 / r(k)).toFixed(0)})`); }
  const clock = (song.artist && stage.w >= 860 ? song.artist + ', ' : '') + mmss(clamp(now, 0, total)) + ' of ' + mmss(total);
  if (clock !== shown.clock) { $('clock').textContent = clock; shown.clock = clock; }
  if ($('name').textContent !== song.title) $('name').textContent = song.title;

  // A word before the first note.
  const first = take.notes[0], left = first ? first.t - now : -now;
  const count = mode === 'play' && now < 1 && left > 1 ? `Ready in ${Math.ceil(left)}` : '';
  if (count !== shown.count) { $('count').textContent = count; $('count').style.top = stage.cam.head * (stage.h > stage.w ? .52 : .46) + 'px'; shown.count = count; }
}

let callAnim = null;
function call(text, hue) {
  const el = $('call');
  if (el.textContent !== text) el.textContent = text;
  el.style.setProperty('--hue', `var(${hue})`);
  // Beside the tape, not on it, where it would hide the notes that are coming.
  const { cx, half, horizon, head } = stage.cam, y = head - 130;
  if (!PHONE) { el.style.top = y - 24 + 'px'; el.style.right = stage.w - cx + half * (y - horizon) / (head - horizon) + 30 + 'px'; }
  callAnim?.cancel();
  callAnim = el.animate([{ opacity: 1, transform: 'scale(1.08)' }, { opacity: 1, transform: 'translateY(-3px)', offset: .3 }, { opacity: 0, transform: 'translateY(-12px)' }], { duration: 560, easing: 'ease-out' });
}

/* A word with its five echoes behind it. */
function echo(el, text = el.textContent) {
  el.replaceChildren(text, ...HUES.map((h, i) => { const s = document.createElement('i'); s.textContent = text; s.style.cssText = `--n:${i + 1};color:var(${h === '--bone' ? '--gold' : h})`; if (h === '--bone') s.style.color = '#fff7e0'; s.setAttribute('aria-hidden', 'true'); return s; }));
}

/* ---- keys and touch ------------------------------------------------------------------- */

const lanesNow = () => level().lanes;
const keysFor = k => prefs.keys[k] || KEYS[k];
let layout = null;
navigator.keyboard?.getLayoutMap?.().then(m => { layout = m; labelKeys(); keyText(); }).catch(() => {});
function keyName(code) {
  if (!code) return '';
  const l = layout?.get(code);
  if (l) return l.toUpperCase();
  return code.replace(/^Key|^Digit/, '').replace(/^Arrow(.*)/, '$1 arrow').replace('Semicolon', ';').replace('Quote', "'").replace('Comma', ',').replace('Period', '.').replace('Slash', '/').replace(/([a-z])([A-Z])/g, '$1 $2');
}
const keyNames = K => strumKeys ? ['1', '2', '3', '4', '5'].slice(0, K) : keysFor(K).map(keyName);
function labelKeys() {
  if (!stage?.cam) return;
  $('labels').replaceChildren(...(hands === 'keys' ? keyNames(stage.lanes) : []).map(n => { const s = document.createElement('span'); s.textContent = n; return s; }));
  placeLabels();
}
function placeLabels() {
  const box = $('labels');
  if (!stage?.cam || box.hidden) return;
  const low = -stage.lip - .055, y = Math.min(stage.h - 16, stage.project(0, low)[1]);
  [...box.children].forEach((s, i) => { const [x] = stage.project(stage.laneX(i), low); s.style.left = x + 'px'; s.style.top = y + 'px'; });
}
function keyText() {
  const K = lanesNow(), cap = t => { const k = document.createElement('kbd'); k.textContent = t; return k; }, caps = () => keyNames(K).flatMap(n => [cap(n), ' ']);
  $('keyline').replaceChildren(...{
    touch: () => [`${K} lanes. Tap them as the notes land, and hold the long ones.`],
    guitar: () => [`${K} frets, ${FRETS[0]} to ${FRETS[K - 1]}. Hold the fret and strum as the note lands.`],
    pad: () => [`${K} lanes. Choose which button plays which in the settings.`],
    keys: () => [`${K} lanes: `, ...caps(), strumKeys ? 'and strum with Enter' : ''],
  }[hands]());
  $('p-hint').textContent = hands === 'guitar' ? `${K} frets, ${FRETS[0]} to ${FRETS[K - 1]}. Hold and strum as the note lands.` : `${K} circles. Tap them as the notes land, and hold the long ones.`;
  $('keynow').replaceChildren(`${level().name} has ${K} lanes: `, ...caps(), strumKeys ? ' Strum with Enter or the arrows.' : ' Space spends your charge.');
}

/* One place where every kind of playing ends up. `from` is what it was played on. */
function act(what, on, perf, from) {
  if (mode !== 'play' || !song) return;
  if (on && from) inHand(from);
  const t = songTime(perf) - prefs.hit / 1000, { take } = song;
  if (what.startsWith('lane')) { const i = +what[4]; on ? take.press(i, t) : take.release(i, t); }
  else if (!on) return;
  else if (what === 'strum') take.strike(t);
  else if (what === 'push') take.push();
}
const held = new Set();        // number keys that are down
function keyAction(code) {
  const K = song.take.lanes;
  let i = keysFor(K).indexOf(code);
  if (i < 0 && /^Digit[1-5]$/.test(code)) i = +code[5] - 1;
  if (i >= 0 && i < K) return 'lane' + i;
  if (strumKeys && STRUM.includes(code)) return 'strum';
  return code === 'Space' || code === 'PageDown' ? 'push' : null;
}
addEventListener('keydown', e => {
  const perf = e.timeStamp || performance.now(), { code } = e;
  if (tuning || binding) {
    if (code === 'Tab' || ((code === 'Enter' || code === 'Space') && document.activeElement !== document.body)) return;
    e.preventDefault();
    if (e.repeat) return;
    if (code === 'Escape') stepBack();
    else if (perf > (tuning || binding).ready) tuning ? heard('k' + code, typist) : bound('k' + code);
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  // First, a guitar that poses as a keyboard.
  const typed = typedRole(code);
  if (typed && (mode === 'play' || axe === typist || typed.startsWith('lane'))) {
    e.preventDefault();
    if (axe !== typist) { axe = typist; guitarNews(); }
    typist.down.add(typed);
    if (!e.repeat || (mode !== 'play' && !typed.startsWith('lane'))) role(typed, true, perf, typist);
    return;
  }
  if (mode === 'cal' && code !== 'Escape') {
    if (code === 'Tab' || cal.step === 'start' || document.activeElement !== document.body) return;      // the buttons work as usual
    e.preventDefault();
    if (!e.repeat) calTap(perf);
    return;
  }
  if (code === 'Escape' || (code === 'KeyP' && (mode === 'play' || mode === 'paused'))) {
    e.preventDefault();
    if (!e.repeat) mode === 'paused' && !wondering && $('tuner').hidden ? resume() : stepBack();
    return;
  }
  if (shelfUp() && $('card').hidden && /^Arrow(Up|Down)$/.test(code) && e.target.type !== 'radio') { e.preventDefault(); return moveTo(code === 'ArrowUp' ? -1 : 1, e.repeat); }
  if (mode !== 'play') return;
  if (/^Digit[1-5]$/.test(code)) held.add(code);
  if (!strumKeys && held.size && STRUM.includes(code)) { strumKeys = true; inHand('keys', true); }      // a number held and a strum: that is somebody playing guitar
  const a = keyAction(code);
  if (!a) return;
  e.preventDefault();
  if (!e.repeat) act(a, true, perf, 'keys');
});
addEventListener('keyup', e => {
  const perf = e.timeStamp || performance.now(), typed = typedRole(e.code);
  held.delete(e.code); typist.down.delete(typed);
  if (mode !== 'play') return;
  if (typed) return role(typed, false, perf, typist);
  const a = keyAction(e.code);
  if (a) act(a, false, perf);
});
addEventListener('blur', () => { held.clear(); typist.down.clear(); if (song && !prefs.bot) for (let i = 0; i < song.take.lanes; i++) act('lane' + i, false, performance.now()); });

const fingers = new Map();     // pointer id: the lanes it holds down
/* Which lane is a finger on? `other` is the neighbour, if the finger is close to the line between them, or -1. */
function underFinger(x, y) {
  const K = stage.lanes, { cx, half, horizon, head } = stage.cam, w = clamp((head - horizon) / Math.max(1, y - horizon), .78, 2.6), p = (x - cx) * w / half;
  if (thumbs.length && Math.abs(p) > 1.02) return thumbAt(x, y);
  if (Math.abs(p) > 1.3 || y < horizon + (head - horizon) * .35) return null;
  const v = clamp((p * .5 + .5) * K, 0, K - .001), lane = Math.floor(v), f = v - lane, other = f < .27 ? lane - 1 : f > .73 ? lane + 1 : -1;
  return { lane, other: other < K ? other : -1 };
}
/* Glass has no edges to feel. So close to that line, the lane with a note due gets the finger, and a chord gets it on both. */
function lanesFor({ lane, other }, perf) {
  if (other < 0) return [lane];
  const t = songTime(perf) - prefs.hit / 1000, due = l => song.take.nearest(t, n => n.lane === l), a = due(lane), b = due(other);
  return a && b && a.t === b.t ? [lane, other] : b && !a ? [other] : [lane];
}
function lift(id, perf) {
  const lanes = fingers.get(id) || [], still = [...fingers].filter(([k]) => k !== id).flatMap(([, l]) => l);
  fingers.delete(id);
  for (const l of lanes) if (!still.includes(l)) act('lane' + l, false, perf);
}
$('stage').addEventListener('pointerdown', e => {
  if (mode !== 'play') return;
  e.preventDefault();
  const perf = e.timeStamp || performance.now(), spot = underFinger(e.clientX, e.clientY);
  if (!spot) return;
  const lanes = lanesFor(spot, perf);
  fingers.set(e.pointerId, lanes);
  for (const l of lanes) act('lane' + l, true, perf, 'touch');
  try { $('stage').setPointerCapture(e.pointerId); } catch { /* the finger is already gone */ }
});
$('stage').addEventListener('pointermove', e => {
  const was = fingers.get(e.pointerId), spot = was && underFinger(e.clientX, e.clientY), perf = e.timeStamp || performance.now();
  if (!spot || was.includes(spot.lane) || was.includes(spot.other)) return;
  lift(e.pointerId, perf);
  fingers.set(e.pointerId, [spot.lane]); act('lane' + spot.lane, true, perf, 'touch');
});
for (const ev of ['pointerup', 'pointercancel']) $('stage').addEventListener(ev, e => lift(e.pointerId, e.timeStamp || performance.now()));
$('stage').addEventListener('contextmenu', e => { if (mode === 'play') e.preventDefault(); });

/* Setting your own keys or gamepad buttons: ask for each lane in turn. */
function startBinding() {
  const K = lanesNow();
  binding = { K, i: 0, keys: [...keysFor(K)], lanes: null, from: null, rest: new Map(), ready: performance.now() + 200 };
  askBinding();
}
function askBinding() {
  card(`Lane ${binding.i + 1} of ${binding.K}`, 'Press the key or the gamepad button you want for it.', [['Skip', () => bound(null)], ['Cancel', () => endBinding(false), 'back']]);
  document.activeElement?.blur?.();
}
function bound(code, s) {
  const b = binding;
  if (code?.[0] === 'k') b.keys[b.i] = code.slice(1);
  else if (code) { b.from = s; (b.lanes ??= [...s.layout.lanes])[b.i] = code; }
  b.ready = performance.now() + 250;
  if (++b.i >= b.K) endBinding(true); else askBinding();
}
function endBinding(save) {
  const b = binding;
  binding = null; hideCard();
  if (save) {
    prefs.keys[b.K] = b.keys;
    if (b.lanes) { const own = { ...prefs.pads[padKey(b.from)], guitar: b.from.layout.guitar, lanes: b.lanes }; prefs.pads[padKey(b.from)] = own; Object.assign(b.from.layout, own); }
    keep();
  }
  keyText();
}

/* ---- settings ------------------------------------------------------------------------- */

const SLIDERS = {
  speed: v => v === 1 ? 'Standard speed.' : v > 1 ? `${Math.round((v - 1) * 100)}% faster. Notes are spread further apart.` : `${Math.round((1 - v) * 100)}% slower.`,
  hit: v => v === 0 ? 'No correction. The results screen can suggest one too.' : `Hits that land ${Math.abs(v)} ms ${v > 0 ? 'late' : 'early'} count as dead on.`,
  sync: v => v === 0 ? 'If notes reach the head before you hear them, as with some wireless headphones, slide right.' : `Notes arrive ${Math.abs(v)} ms ${v > 0 ? 'later' : 'sooner'}.`,
  vol: () => '',
  lean: v => `${v} degrees. ${v < 18 ? 'A nudge is enough.' : v > 28 ? 'Give it a good swing.' : 'A quick tip of the wrists.'}`,
};
const TICKS = ['strum', 'muffle', 'video', 'full', 'bot', 'tilt', 'buzz'];
function syncSettings() {
  for (const k in SLIDERS) { $('s-' + k).value = prefs[k]; const t = $('t-' + k); if (t) t.textContent = SLIDERS[k](prefs[k]); }
  for (const k of TICKS) $('s-' + k).checked = prefs[k];
  $('calnow').textContent = prefs.hit || prefs.sync ? `Notes come ${prefs.sync ? Math.abs(prefs.sync) + ' ms ' + (prefs.sync > 0 ? 'later' : 'sooner') : 'as they are'}, and hits ${lateness(prefs.hit)} count as dead on.` : 'Nothing set yet. If notes, sound and hands disagree, start here.';
  keyText();
}
for (const k in SLIDERS) $('s-' + k).addEventListener('input', e => { prefs[k] = +e.target.value; keep(); syncSettings(); if (k === 'vol') deck.volume(prefs.vol); });
for (const k of TICKS) $('s-' + k).addEventListener('change', e => { prefs[k] = e.target.checked; keep(); if (k === 'strum') { strumKeys = prefs.strum; inHand(hands, true); } if (k === 'tilt') askTilt(); if (k === 'buzz') buzz(30); syncSettings(); });
const openSettings = () => { askTilt(); settle(); syncSettings(); $('settings').hidden = false; showTilt(); $('settings').scrollTop = 0; $('closeset').focus({ preventScroll: true }); spare(); };
const closeSettings = () => { $('settings').hidden = true; $(PHONE ? 'k-set' : 'openset').focus({ preventScroll: true }); };

/* ---- the title screen ------------------------------------------------------------------- */

/* The four levels side by side, on the title screen and on the shelf. */
function levelPicker(box, id) {
  const tint = { easy: '--sea', medium: '--bone', hard: '--gold', expert: '--cherry' };
  box.insertAdjacentHTML('beforeend', Object.entries(LEVELS).map(([k, l]) => `<div style="--c:var(${tint[k]})"><input type="radio" name="${id}" id="${id}-${k}" value="${k}" ${k === prefs.level ? 'checked' : ''}><label for="${id}-${k}">${l.name}</label></div>`).join(''));
  box.addEventListener('change', e => setLevel(e.target.value));
}
function setLevel(k) {
  prefs.level = k; keep();
  for (const id of ['l-', 'sl-', 'pl-']) { const b = $(id + k); if (b) b.checked = true; }
  keyText(); showBests(); if (PHONE) showTape();
}
const nextLevel = () => { const all = Object.keys(LEVELS); setLevel(all[(all.indexOf(prefs.level) + 1) % all.length]); };

function buildTitle() {
  echo($('title').querySelector('h1'));
  levelPicker($('levels'), 'l');
  $('shelfsize').textContent = `${SONGS.length} rock and metal songs, free to play`;
  $('shelfopen').onclick = openShelf;
  $('house').onclick = playHouse;
  $('file').onclick = () => deck.power();
  $('file').onchange = e => { playFile(e.target.files[0]); e.target.value = ''; };
  $('openset').onclick = openSettings; $('closeset').onclick = closeSettings;
  $('tunein').onclick = $('tuneup').onclick = $('tuneagain').onclick = () => tuneUp(axe);
  $('tuneskip').onclick = () => endTuning($('tuneskip').className === 'main');
  $('bind').onclick = startBinding;
  $('unbind').onclick = () => {
    delete prefs.keys[lanesNow()];
    for (const k in prefs.pads) if (!prefs.pads[k].guitar) prefs.pads[k] = { guitar: false };
    for (const s of pads.values()) recognise(s);
    keep(); keyText();
  };
  $('calstart').onclick = $('calopen').onclick = openCal;
  $('calzero').onclick = () => { prefs.hit = prefs.sync = 0; keep(); syncSettings(); };
  $('w-full').hidden = !document.fullscreenEnabled;
  $('pause').onclick = toggle;
  $('vu').onclick = () => act('push', true, performance.now());
  $('vu').addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { e.preventDefault(); act('push', true, performance.now()); } });
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => { e.preventDefault(); if (mode === 'title') playFile(e.dataTransfer.files[0]); });
}

/* ---- go ------------------------------------------------------------------------------------ */

buildTitle();
buildShelf();
buildInstruments();
buildPocket();
buildCal();
syncSettings();
guitarNews();
try {
  stage = new Stage($('stage'));
  stage.setLanes(5, true);
  stage.resize(); stage.look(camera(stage.w, stage.h));
  addEventListener('resize', () => requestAnimationFrame(placeLabels));
  setInterval(placeLabels, 400);
  requestAnimationFrame(frame);
  watchPads();
  showPocket();
} catch (e) {
  console.error(e);
  const why = 'Slapback needs WebGL 2 to draw the tape, and this browser has it switched off. Turn on hardware acceleration or try another browser.';
  for (const id of ['songs', 'other', 'axebox', 'window', 'p-info', 'p-level', 'keys']) $(id).hidden = true;
  $('title').querySelector('.lead').textContent = $('p-sorry').textContent = why;
  $('p-sorry').hidden = false;
}
