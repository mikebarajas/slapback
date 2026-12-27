/* ------------------------------------------------------------------ *
 *  THE APP
 *  Menus, input, the main loop, and the three ways to get a song in:
 *  a live browser tab, a file, or the house track.
 * ------------------------------------------------------------------ */

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FRAMED = window.self !== window.top;
const TOUCH = matchMedia('(hover: none) and (pointer: coarse)').matches;
const HUES = ['--cherry', '--gold', '--bone', '--sea', '--pink'];

/* ---- things we remember between visits -------------------------------- */

const KEYS = { 3: ['KeyD', 'KeyF', 'KeyJ'], 4: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'], 5: ['KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK'] };
const STRUM = ['Enter', 'ArrowDown', 'ArrowUp'];
// What a 360 style guitar reports: green, red, yellow, blue, orange, then strum up and down.
const PAD = { lanes: ['b0', 'b1', 'b3', 'b2', 'b4'], strum: ['b12', 'b13'], push: ['b8'], pause: ['b9'] };
const prefs = { level: 'medium', speed: 1, hit: 0, sync: 0, vol: .9, strum: false, muffle: true, video: true, bot: false, keys: {}, pad: {}, best: {}, takes: {}, len: {} };
const recall = () => { try { Object.assign(prefs, JSON.parse(localStorage.getItem('slapback') || '{}')); } catch { /* private window */ } };
recall();
const keep = () => { try { localStorage.setItem('slapback', JSON.stringify(prefs)); } catch { /* fine without */ } };
if (!LEVELS[prefs.level]) prefs.level = 'medium';

/* ---- state -------------------------------------------------------------- */

const deck = new Deck();
let stage = null;
let mode = 'title';           // title, busy, armed, play, paused, results
let view = 0;                 // camera: 0 on the title screen, 1 in play
let song = null;              // what is on the tape now
let coming = null;            // live only: the song being recorded, up to DELAY ahead of `song`
let picture = null;           // the video behind the tape: a live tab's, or a video file's
let lastFrame = performance.now();
let binding = null;            // set while the player is choosing keys

const lit = new Float32Array(5), flash = new Float32Array(5);
let beams = [], sparks = [], hotGlow = 0, thump = 0, meter = 0;

const level = () => LEVELS[prefs.level];
const songTime = (perf, s = song) => deck.hearing(perf) - s.zero - prefs.sync / 1000;

/* A song is a listener, a charter and a take, with a place on the audio clock. */
function makeSong(o) {
  const s = Object.assign({ kind: 'file', title: '', artist: '', key: '', zero: 0, start: -.12, end: 1e9, printed: 0 }, o);
  s.level = prefs.level;
  s.listener ??= new Listener(deck.ctx.sampleRate);
  s.charter = new Charter(s.listener, s.level);
  s.take = new Take({ lanes: level().lanes, strum: prefs.strum, strict: s.level === 'hard' || s.level === 'expert', bot: prefs.bot, on: events });
  return s;
}

/* What the take tells us. */
const events = {
  hit(n, grade, off) {
    const c = stage.colors[n.lane];
    flash[n.lane] = 1;
    beams.push({ lane: n.lane, age: 0, big: grade === 'perfect' });
    if (!CALM) for (let i = 0; i < (grade === 'perfect' ? 16 : 7); i++) sparks.push({ x: stage.laneX(n.lane) + (Math.random() - .5) * .2, u: 0, l: .08, vx: (Math.random() - .5) * 1.5, vu: Math.random() * .8 - .1, vl: 1 + Math.random() * 2.6, age: 0, life: .3 + Math.random() * .3, w: .006 + Math.random() * .016, c });
    call(grade === 'perfect' ? 'Perfect' : off < 0 ? 'Early' : 'Late', grade === 'perfect' ? HUES[1] : HUES[3]);
  },
  miss() { if (prefs.muffle) deck.dropout(); call('Miss', HUES[0]); },
  stray() { if (prefs.muffle) deck.dropout(); },
  hot(on) { deck.saturate(on); if (on) call('Saturated', HUES[0]); },
};

/* ---- moving between screens --------------------------------------------- */

function go(next) {
  mode = next;
  const playing = ['armed', 'play', 'paused'].includes(next);
  $('title').hidden = next !== 'title';
  $('hud').hidden = !playing;
  $('results').hidden = next !== 'results';
  if (next !== 'busy' && next !== 'armed' && next !== 'paused') $('card').hidden = true;
  document.body.classList.toggle('play', playing);
  $('labels').hidden = !playing;
  $('pause').textContent = song?.kind === 'live' || next === 'armed' ? 'Unplug' : 'Pause';
  $('mark').hidden = !(next === 'play' && song?.kind === 'live');
  if (next === 'title') { stage.setLanes(5); song = null; beams = []; sparks = []; flash.fill(0); lit.fill(0); }
  if (playing) { deck.volume(prefs.vol); document.activeElement?.blur?.(); labelKeys(); }
  stayAwake(next === 'play');
}
let awake = null;
async function stayAwake(on) {
  if (FRAMED) return;
  try { if (on && !awake) awake = await navigator.wakeLock?.request('screen'); else if (!on && awake) { const a = awake; awake = null; await a.release(); } } catch { awake = null; }
}
function card(head, text, buttons = [], bar) {
  $('card').classList.toggle('dim', !!binding || mode === 'paused');
  $('cardhead').textContent = head; $('cardtext').textContent = text;
  $('bar').hidden = bar === undefined; if (bar !== undefined) $('bar').firstChild.style.width = bar * 100 + '%';
  $('cardrow').replaceChildren(...buttons.map(([label, fn, main]) => { const b = document.createElement('button'); b.textContent = label; if (main) b.className = 'main'; b.onclick = fn; return b; }));
  $('card').hidden = false;
}
const say = t => { $('say').textContent = t; };
const rest = () => new Promise(r => setTimeout(r));

/* ---- a file, or the house track ------------------------------------------ */

let houseBuffer = null;
async function playHouse() {
  deck.power(); stopPicture(); go('busy'); card('Winding the tape', 'Slack Tide is played fresh by code. One moment.');
  await rest(); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
  try {
    if (!houseBuffer) {
      const t = renderHouseTrack(deck.ctx.sampleRate);
      houseBuffer = deck.ctx.createBuffer(2, t.left.length, deck.ctx.sampleRate);
      houseBuffer.copyToChannel(t.left, 0); houseBuffer.copyToChannel(t.right, 1);
    }
    await chartBuffer(houseBuffer, { title: 'Slack Tide', key: 'house' });
  } catch (e) { console.error(e); failed('The house track would not start', 'This browser refused to make sound. Reload the page and try once more.'); }
}
async function playFile(file) {
  if (!file) return;
  deck.power(); go('busy'); card('Loading the reel', file.name);
  let buffer;
  try { buffer = await deck.ctx.decodeAudioData(await file.arrayBuffer()); }
  catch { return failed('That file will not play', 'This browser could not read any sound in ' + file.name + '. MP3, M4A, WAV and most MP4 files work.'); }
  if (buffer.duration < 5) return failed('That is a bit short', 'Give it at least 5 seconds of music.');
  stopPicture();
  if (file.type.startsWith('video/')) picture = new Reel(file);
  await chartBuffer(buffer, { title: file.name.replace(/\.[^.]+$/, ''), key: 'file:' + file.name + ':' + file.size });
}
function failed(head, text) { card(head, text, [['Back', () => go('title'), true]]); }

/* Listen to the whole buffer, then chart it exactly as if it were arriving live. */
async function chartBuffer(buffer, about) {
  const sr = buffer.sampleRate, a = buffer.getChannelData(0), b = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : a;
  const mono = new Float32Array(a.length);
  for (let i = 0; i < mono.length; i++) mono[i] = (a[i] + b[i]) / 2;
  const L = new Listener(sr);
  L.whole = mono;
  let t = performance.now();
  for (let i = 0; i < mono.length; i += 8192) {
    L.push(mono.subarray(i, i + 8192));
    if (performance.now() - t > 40) { card('Listening', about.title, [], i / mono.length); await rest(); if (mode !== 'busy') return; t = performance.now(); }
  }
  L.push(new Float32Array(sr * 2));
  L.readTempo();
  startBuffer({ ...about, buffer, listener: L, duration: buffer.duration });
}
async function startBuffer(o) {
  // Some phones only allow sound straight after a tap. If too much time has passed, ask for one.
  await Promise.race([deck.power(), new Promise(r => setTimeout(r, 400))]);
  if (deck.ctx.state !== 'running') return card('Ready', 'The chart is written.', [['Start the tape', () => startBuffer(o), true]]);
  o.listener.rewind();
  song = makeSong({ kind: 'file', ...o, end: o.duration });
  for (let t = .5; t < o.duration + .5; t += .5) song.take.add(song.charter.advance(Math.min(t, o.duration), t + FORESIGHT));
  stage.setLanes(level().lanes); stage.wipe();
  prefs.takes[song.key] = (prefs.takes[song.key] || 0) + 1; keep();
  deck.saturate(false);
  song.zero = deck.play(song.buffer, 0, 3.2);
  go('play');
}

/* ---- a live tab ------------------------------------------------------------ */

const CAN_TAB = !FRAMED && !!navigator.mediaDevices?.getDisplayMedia && !TOUCH && !/firefox|fxios/i.test(navigator.userAgent) && !(/safari/i.test(navigator.userAgent) && !/chrom|edg|opr/i.test(navigator.userAgent));

let source = null;            // the shelf, as last heard from: { tab, hum, state, song }
let plug = null;              // the shelf tab we are plugged into, once we have heard it hum
let picked = null;            // what that tab went off to play. Cleared when it ends, since YouTube may carry on with anything
let last = null;              // the song before, { who, head }, so a replay is known when we hear one
let waiting = 0;              // page time since when there should have been sound, or 0
let shelfTab = null;
const ME = String(Math.random());

const nameOf = who => who?.title || who?.q || '';
const about = who => ({ who, title: nameOf(who) || 'Live from the tab', artist: who?.id ? who.artist : '', key: who?.id ? 'tab:' + who.id : who?.q ? 'tab:' + who.q.toLowerCase() : 'tab' });
const report = more => tell({ from: 'game', me: ME, live: !!deck.live, plug, level: prefs.level, ...more });

function visitShelf() {
  shelfTab = window.open(location.href.split('#')[0] + '#shelf', 'slapback_shelf');
  if (!shelfTab) return say('The browser blocked the new tab. Allow it for this page, or open any YouTube video yourself and plug that tab in.');
  shelfTab.focus();
}

/* News from the shelf's tab. */
function fromShelf({ data: m }) {
  if (m.from !== 'shelf') return;
  if (LEVELS[m.level]) { prefs.level = m.level; keep(); $('l-' + m.level).checked = true; keyText(); return; }
  source = m;
  if (deck.live && m.state !== 'cued' && (!plug || plug === m.tab)) {
    if (coming) finish(coming, 'left'); else if (mode === 'play' && song.cut) song.left = true;        // the tab moved on, so that song is over
    picked = m.state === 'gone' ? m.song : null;
  }
  report();
  prompts();
}
/* Say what to do next, wherever the player is looking. */
function prompts() {
  $('plug').classList.toggle('main', !!source); $('shelfopen').classList.toggle('main', !source);
  if (mode === 'armed') return expect();
  if (mode !== 'title' || !source) return;
  const name = nameOf(source.song);
  say(source.state === 'cued' ? `${name || 'Your link'} is cued up. Plug in the tab called Slapback shelf and it starts by itself.`
    : source.state === 'gone' ? `${name || 'YouTube'} is open. Plug in that tab, then press 0 there to start from the top.`
      : 'The shelf is open in its own tab. Pick something there.');
}
function expect(already) {
  const name = nameOf(picked), secs = DELAY + ' seconds';
  waiting = performance.now();
  let text;
  if (already) text = `Press 0 on YouTube to start ${name || 'the song'} from the top, then come back here. You hear it ${secs} later, with notes.`;
  else if (picked?.q !== undefined) text = `Choose a video on YouTube, then come back here. You hear it ${secs} later, with notes.`;
  else if (picked) text = `${name || 'Your link'} is starting on YouTube. You hear it ${secs} later, with notes. If an ad comes first, call it the opening act: the score starts over with the song.`;
  else if (source?.state === 'cued') text = `Looking for ${nameOf(source.song) || 'your link'} in that tab.`;
  else if (source?.state === 'open') { text = `Pick a song on the shelf, then come straight back here. You have ${secs} before the first note.`; waiting = 0; }
  else text = `Now press play on YouTube, then come back here. You hear the song ${secs} later, with notes.`;
  card('Plugged in', text + (deck.live?.doubled ? ' You may hear it twice, once live and once from here. Updating the browser fixes that.' : ''));
}
/* It has been quiet for too long. Say what is likely wrong. */
function nudge() {
  waiting = 0;
  if (source?.state === 'cued' && !picked) return card('That was another tab', `${nameOf(source.song) || 'Your link'} is waiting in the tab called Slapback shelf. Plug that one in.`, [['Plug in the tab', plugIn, true], ['Unplug', quit]]);
  card('Still quiet', picked ? 'Have a look at the YouTube tab. It may be waiting for a click on play.' : 'Nothing has come through yet. Check that the tab you chose is the one with the music, and that its audio was switched on in the list.');
}

async function plugIn() {
  say('');
  deck.power();
  let stream;
  const sound = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: true };
  try {
    const controller = 'CaptureController' in window ? new CaptureController() : undefined;
    stream = await navigator.mediaDevices.getDisplayMedia({
      controller, audio: sound,
      video: { displaySurface: 'browser', width: { max: 960 }, height: { max: 600 }, frameRate: { max: 24 } },
      selfBrowserSurface: 'exclude', surfaceSwitching: 'include', systemAudio: 'exclude', monitorTypeSurfaces: 'exclude',
    });
    // A song that is cued up starts by itself, so stay here. Otherwise go and look at the tab.
    const stay = f => { try { controller?.setFocusBehavior(f); return true; } catch { return false; } };
    if (source?.state === 'cued') stay('focus-capturing-application') || stay('no-focus-change'); else stay('focus-captured-surface');
  } catch (e) {
    const why = e.name === 'NotAllowedError' ? 'No tab was picked. Press the button again when you are ready.' : 'The browser would not share a tab: ' + e.message;
    if (mode === 'armed') quit();
    return say(why);
  }
  const audio = stream.getAudioTracks()[0], video = stream.getVideoTracks()[0];
  if (!audio) { stream.getTracks().forEach(t => t.stop()); if (mode === 'armed') quit(); return say('That came through without sound. Pick a browser tab, not a window, and switch on its audio in the same box.'); }
  await deck.power();
  stopPicture();
  if (video) { picture = new Picture(video, () => deck.ctx.currentTime); }
  coming = song = plug = last = null; early = []; loud = quiet = 0;
  const already = source?.state === 'gone';
  picked = already ? source.song : null;
  if (already) plug = source.tab;
  await deck.listen(stream, hear);
  deck.live.doubled = audio.getSettings().suppressLocalAudioPlayback !== true;
  audio.onended = () => { if (deck.live) deck.live.over = true; if (coming) finish(coming, 'left'); else if (mode === 'armed') quit(); };
  stage.setLanes(level().lanes); stage.wipe();
  deck.saturate(false);
  go('armed');
  report();
  expect(already);
}

const BREAK = .09;            // seconds of perfect silence that mean the player itself stopped. Music all but never does that
const OPENING = 65;           // a break this early is an ad ending, an intro being skipped or a pause, so start over after it
let early = [], loud = 0;     // sound from just before a song starts
let quiet = 0;                // samples of perfect silence in a row, up to now

/* Every block of sound the tab makes lands here, DELAY seconds before you hear it. */
function hear(at, x) {
  let e = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i]; e += v * v; quiet = v === 0 ? quiet + 1 : 0; }
  const lvl = Math.sqrt(e / x.length), sr = deck.ctx.sampleRate;
  meter = Math.max(lvl, meter * .9);
  if (!coming) {
    if (source?.state === 'cued' && !source.heard && humIn(x, sr) === source.hum) { source.heard = true; plug = source.tab; report({ heard: plug }); }
    early.push([at, x]); if (early.length > 12) early.shift();
    loud = lvl > .0016 ? loud + 1 : 0;
    if (loud < 2) return;
    coming = makeSong({ kind: 'live', zero: early[0][0] + DELAY, ...about(picked) });
    waiting = 0;
    coming.listener.onRow = (f, bytes, off) => { const s = coming; if (s) (s.rows ??= []).push([f, bytes.slice(off, off + s.listener.B)]); };
    for (const [, b] of early) coming.listener.push(b);
    coming.lastLoud = coming.listener.time; coming.beat = 0; coming.levels = [];
    early = []; loud = 0;
    return;
  }
  const s = coming, L = s.listener;
  L.push(x);
  if (lvl > .0012) s.lastLoud = L.time;
  s.levels.push(lvl);
  if (++s.beat % 8 === 0) {
    const ahead = Math.min(FORESIGHT, DELAY - level().travel / prefs.speed - .5);
    s.take.add(s.charter.advance(Math.min(L.time - ahead, s.end), L.time));
  }
  // Did YouTube carry on with something we were not told about? Perhaps it is the same song again.
  if (!s.who && last && !s.compared && L.time > 3.8) { s.compared = true; if (sameStart(last.head, headOf(L), L.B)) Object.assign(s, about(last.who)); }

  const still = quiet / sr;
  if (still > BREAK && L.time - still < OPENING) finish(s, 'cut');
  else if (still > .6 && (s.who?.shuffle || faded(s, still))) finish(s);
  else if (L.time - s.lastLoud > 6.4) finish(s);        // long silence: that was the end of the song
}
/* Did the sound die away before it stopped? Then it was an ending, and not a hiccup. */
function faded(s, still) {
  const per = deck.ctx.sampleRate / 1024, a = s.levels, end = a.length - Math.ceil(still * per);
  const tail = a.slice(Math.max(0, end - Math.ceil(.3 * per)), end), usual = a.slice(Math.max(0, end - Math.ceil(20 * per)), end);
  return Math.max(...tail) < .15 * usual.reduce((p, v) => p + v, 0) / usual.length;
}
const headOf = L => L.rows.a.slice(0, Math.min(L.rows.n, 400) * L.B);
/* Are these the opening seconds of the same recording? Compares how each band moves over time, so two songs that only sound alike do not pass. */
function sameStart(a, b, B) {
  const N = 240, SLACK = 60, all = N + 2 * SLACK;
  if (Math.min(a.length, b.length) < all * B) return false;
  const mean = r => { const m = new Float32Array(B); for (let f = 0; f < all; f++) for (let k = 0; k < B; k++) m[k] += r[f * B + k] / all; return m; };
  const ma = mean(a), mb = mean(b);
  let best = 0;
  for (let d = -SLACK; d <= SLACK; d++) {
    let ab = 0, aa = 1e-9, bb = 1e-9;
    for (let f = SLACK; f < SLACK + N; f += 2) for (let k = 0; k < B; k += 2) { const p = a[(f + d) * B + k] - ma[k], q = b[f * B + k] - mb[k]; ab += p * q; aa += p * p; bb += q * q; }
    best = Math.max(best, ab / Math.sqrt(aa * bb));
  }
  return best > .7;
}
/* That is all we are getting of this one. `how` is 'cut' if it broke off early, which most likely means it was an ad,
   'left' if the player walked away from it, and nothing if it ran to its end. */
function finish(s, how) {
  s.end = Math.max(1, s.lastLoud + .15); s.cut = how === 'cut'; s.left = how === 'left';
  s.take.add(s.charter.advance(s.end, s.listener.time).filter(n => n.t < s.end));
  coming = null; early = []; loud = 0;
  if (!s.cut) settle(s);
}
/* It really was a song. Remember it in case it gets played again, and expect something else next. */
function settle(s) {
  if (s.who?.id || s.who?.q) last = { who: s.who, head: headOf(s.listener) };
  if (picked === s.who && !picked?.shuffle) picked = null;
}
function startLive(s) {
  s.after = !!song?.cut && !song.left;
  if (mode === 'results' && performance.now() - overAt < 5000) toast(song);
  song = s;
  stage.setLanes(LEVELS[s.level].lanes); stage.wipe();
  deck.saturate(false);
  go('play');
}
/* When the next song follows too closely to stop and look at the results, say them in passing. */
let toastTimer = 0;
function toast(s) {
  const [head, text] = $('toast').children;
  head.textContent = $('verdict').firstChild.textContent;
  text.textContent = `${s.title}: ${Math.round(s.take.score).toLocaleString()} points, ${Math.floor(s.take.accuracy * 100)}% of the notes, best streak ${s.take.best}`;
  $('toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 7000);
}
function stopPicture() { picture?.stop(); picture = null; $('screen').hidden = $('shade').hidden = true; }

/* Leave whatever is going on. */
function quit() {
  deck.halt(); deck.unplug(); deck.ctx && deck.saturate(false); stopPicture(); coming = picked = null; waiting = 0; go('title');
  report();
}

/* ---- pausing --------------------------------------------------------------- */

function pause() {
  if (mode === 'paused') return resume();
  if (mode === 'armed') return quit();
  if (mode !== 'play') return;
  if (song.kind === 'live') return songOver(true);
  const now = performance.now();
  song.held = { perf: now, t: songTime(now) };
  deck.brake();
  go('paused');
  card('Tape stopped', 'It rewinds a little when you carry on.', [['Carry on', resume, true], ['Start over', () => startBuffer(song)], ['New song', quit]]);
}
function resume() {
  const t = song.held.t;
  for (const n of song.take.notes) if (n.s === HOLDING) n.s = HIT;
  if (!prefs.bot) song.take.down.fill(false);
  song.zero = t > .5 ? deck.play(song.buffer, Math.max(0, t - 1.8), .1) : deck.play(song.buffer, 0, 2);
  song.held = null;
  go('play');
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { awake = null; if (mode === 'play' && song.kind === 'file') pause(); } });

/* ---- the end ----------------------------------------------------------------- */

let overAt = 0;
const VERDICTS = [[.97, "That's the one"], [.9, "That's a keeper"], [.78, 'Good take'], [.6, 'Rough take'], [0, 'Roll it back']];
function songOver(leave) {
  const s = song, k = s.take, acc = k.accuracy, live = s.kind === 'live';
  overAt = performance.now();
  deck.saturate(false);
  if (!live) deck.halt();
  if (live && deck.live?.over) leave = true;           // the browser's own Stop sharing button
  if (live && s.cut) settle(s);                        // short, but nothing came after it, so it was not an ad
  if (live && leave) { deck.unplug(); stopPicture(); coming = picked = null; report(); }
  // A live song counts if we know which one it is and it ran to the end.
  const named = !live || s.key !== 'tab', known = named && !(live && (leave || s.left));
  if (live && named) { prefs.takes[s.key] = (prefs.takes[s.key] || 0) + 1; if (known) prefs.len[s.key] = s.end; }
  const id = s.key + '|' + s.level, was = named && prefs.best[id] || 0, score = Math.round(k.score), better = !prefs.bot && score > was && k.seen > 0, record = known && better;
  if (record) prefs.best[id] = score;
  keep();
  echo($('verdict'), prefs.bot ? 'Robot take' : !k.seen ? 'Nothing played' : VERDICTS.find(v => acc >= v[0])[1]);
  $('what').textContent = `${s.artist ? `${s.title} by ${s.artist}` : s.title}, ${LEVELS[s.level].name}${named ? `, take ${prefs.takes[s.key] || 1}` : ''}.`
    + (record && was ? ` Beats your old best of ${was.toLocaleString()}.` : !known && named && better ? ' You left before the end, so the score is not kept.' : was >= score && was ? ` Your best is ${was.toLocaleString()}.` : '');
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
  $('bias').textContent = Math.abs(mid) < 6 ? 'Your timing is centred. Nothing to adjust.' : `You usually hit ${Math.abs(mid)} ms ${mid > 0 ? 'late' : 'early'}.`;
  $('fix').hidden = $('timing').hidden || Math.abs(mid) < 6;
  $('fix').textContent = `Adjust timing by ${Math.abs(mid)} ms`;
  $('fix').onclick = () => { prefs.hit = clamp(prefs.hit + mid, -150, 150); keep(); $('fix').hidden = true; $('bias').textContent = 'Adjusted. Hits like that now count as dead on.'; };

  $('again').hidden = live && leave;
  $('again').textContent = live ? 'Unplug' : 'Another take';
  $('again').className = live ? '' : 'main';
  $('again').onclick = () => live ? quit() : startBuffer(s);
  $('home').onclick = quit;
  $('home').hidden = live && !leave;
  $('next').hidden = !(live && !leave);
  $('next').textContent = plug ? 'Still plugged in. For another take, press replay in the YouTube tab. For another song, press Back there until you see the shelf.'
    : 'Still listening. Restart the video or play another one and it starts by itself.';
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
    : { cx: w * .5, half: Math.min(w * (low ? .27 : .235), h * (low ? .56 : .50)), horizon: h * (video ? .28 : .17), head: h * .83 };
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
  if (browsing) return;
  deck.tick(perf);

  // A song coming in from the tab takes the stage when its time is near, or at once if all we had was an ad or a song given up on.
  if (coming && coming !== song) {
    const wait = -3.4 - songTime(perf, coming);
    if (mode === 'armed' || (mode === 'play' && (song.cut || song.left)) || (mode === 'results' && wait < 0)) startLive(coming);
    else if (mode === 'results') { const t = `${coming.key === 'tab' ? 'Something new' : coming.title} is rolling. Back to the tape in ${Math.ceil(wait)}.`; if ($('next').textContent !== t) $('next').textContent = t; }
  }
  if (mode === 'armed' && waiting && perf - waiting > (source?.state === 'cued' && !picked ? 3000 : 20000)) nudge();

  const want = mode === 'title' ? 0 : 1;
  view = CALM ? want : view + clamp(want - view, -dt * 1.7, dt * 1.7);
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
    song.take.step(now - prefs.hit / 1000, dt, real > 1);
    if (now > song.end + (song.kind === 'live' ? .6 : .2)) {
      songOver(false);
      if (coming && songTime(perf, coming) > -6) startLive(coming);         // the next one is nearly here, so do not flash the results
    }
  }
  if (song) printRows(now, dt); else thump = 0;

  draw(now, speed, reach, dt, video);
  if (video && picture) showPicture(perf); else if (!$('screen').hidden) $('screen').hidden = $('shade').hidden = true;
  if (song || mode === 'armed') hud(now, dt, perf);
}

/* Lay the spectrum on the tape a few seconds before it is needed. */
function printRows(now, dt) {
  const L = song.listener;
  if (song.kind === 'live') {
    // Rows wait here until the tape they belong to is close, so an old song's print is not wiped early.
    const q = song.rows || [], lim = (now + 4) / L.dt;
    let i = 0;
    while (i < q.length && q[i][0] < lim) { stage.print(q[i][0], q[i][1], 0, L.B); i++; }
    if (i) q.splice(0, i);
  } else {
    const to = Math.min(L.rows.n, Math.floor((now + 4) / L.dt));
    if (now + 4 < song.printed * L.dt - 6) song.printed = Math.max(0, to - 700);
    for (; song.printed < to; song.printed++) stage.print(song.printed, L.rows.a, song.printed * L.B, L.B);
  }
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

    // Notes far to near. Holds lie under everything.
    const list = [];
    for (let i = take.first; i < take.notes.length && take.notes[i].t < far; i++) list.push(take.notes[i]);
    for (const n of list) {
      if (!n.hold) continue;
      const end = n.t + n.hold;
      if (end < now - .3) continue;
      const c = S.colors[n.lane];
      if (n.s === HOLDING) S.strip(n.lane, 0, u(end), c, { live: 1, alpha: 1 });
      else if (n.s === WAIT) S.strip(n.lane, u(n.t), Math.min(u(end), reach + 1), c, { alpha: haze(u(n.t)) });
      else S.strip(n.lane, Math.max(u(n.t), n.s === HIT ? 0 : -.3), u(end), c.map(v => v * .35 + .08), { alpha: .5 });
    }
    for (let i = 0; i < S.lanes; i++) S.target(i, take.down[i], flash[i]);
    for (let i = list.length - 1; i >= 0; i--) {
      const n = list[i], v = u(n.t);
      if (n.chord && i > 0 && list[i - 1].t === n.t && n.s === WAIT) {
        const a = S.laneX(list[i - 1].lane), b = S.laneX(n.lane);
        S.quad([[a, v - .02, .03], [b, v - .02, .03], [b, v + .02, .03], [a, v + .02, .03]], [1, .95, .82], .7 * haze(v));
      }
      if (n.s === WAIT) S.note(n.lane, v, S.colors[n.lane], { line: !(take.strum && n.hop), alpha: haze(v), T: take.strum && n.hop ? .05 : .075 });
      else if (n.s === MISSED || n.s === SKIPPED) { const a = 1 - (now - n.t - .1) * 4; if (a > 0) S.note(n.lane, v, S.colors[n.lane].map(c => c * .35 + .12), { alpha: Math.min(.8, a), line: false }); }
    }
  } else {
    for (let i = 0; i < S.lanes; i++) S.target(i, false, 0);
    if (mode === 'title') {
      const b = now * 1.9, loop = Math.floor(b / 8) * 8;
      for (let k = 2; k >= -1; k--) for (let i = PARADE.length - 1; i >= 0; i--) {
        const v = (loop + k * 8 + PARADE[i][0] - b) / 1.9 * speed;
        if (v > -.3 && v < reach + .5) S.note(PARADE[i][1], v, DARK, { alpha: v < 0 ? clamp(1 + v * 5, 0, 1) : 1 });
      }
    }
  }
  S.roller();

  // Light thrown up by hits.
  for (const b of beams) {
    b.age += dt;
    const k = 1 - b.age / (b.big ? .26 : .18), X = S.laneX(b.lane), w = 1.15 / S.lanes;
    if (k > 0) {
      S.glow(X - w, X + w, 0, 0, 0, (b.big ? 1.25 : .7) * (1.25 - k * .25), S.colors[b.lane], .75 * k, true);
      S.glow(X - w * 1.25, X + w * 1.25, -.28, .28, .02, .02, [1, .95, .85], .6 * k, false);
    }
  }
  beams = beams.filter(b => b.age < .26);
  if (song) for (const n of take.notes.slice(take.first)) if (n.s === HOLDING) {
    const X = S.laneX(n.lane), w = 1 / S.lanes, k = .5 + .2 * Math.sin(now * 40);
    S.glow(X - w, X + w, 0, 0, 0, .55 + .15 * Math.sin(now * 23), S.colors[n.lane], k, true);
  } else if (n.t > now + .2) break;
  for (const p of sparks) {
    p.age += dt; p.x += p.vx * dt; p.u += p.vu * dt; p.l += p.vl * dt; p.vl -= 7.5 * dt;
    // Clippings of tape, cut on the same slant as everything else.
    const k = 1 - p.age / p.life, r = p.w, h = .011;
    if (k > 0 && p.l > 0) S.quad([[p.x - r - h * .5, p.u, p.l - h], [p.x + r - h * .5, p.u, p.l - h], [p.x + r + h * .5, p.u, p.l + h], [p.x - r + h * .5, p.u, p.l + h]], p.c.map(v => v + (1 - v) * .35 * k), Math.min(1, k * 1.8));
  }
  sparks = sparks.filter(p => p.age < p.life && p.l > 0);
  S.flush();
}

function showPicture(perf) {
  const c = $('screen'), w = Math.min(960, stage.w), h = Math.round(w * stage.h / stage.w);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const live = picture instanceof Picture;
  const ok = picture.paint(c.getContext('2d', { alpha: false }), live ? deck.hearing(perf) - DELAY - prefs.sync / 1000 : songTime(perf), mode === 'play');
  c.hidden = $('shade').hidden = !ok;
}

/* ---- instruments ------------------------------------------------------------------ */

const WHEELS = 7;
const shown = { digits: '', times: 0, streak: -1, clock: '', needle: -1, ready: null, count: null };
function buildInstruments() {
  $('wheels').innerHTML = Array.from({ length: WHEELS }, () => '<span><i>' + [...'0123456789'].join('\n') + '</i></span>').join('');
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
  const take = song?.take;
  const digits = String(Math.min(9999999, Math.round(take ? take.score : 0))).padStart(WHEELS, '0');
  if (digits !== shown.digits) { [...digits].forEach((d, i) => { if (d !== shown.digits[i]) $('wheels').children[i].firstChild.style.setProperty('--d', d); }); shown.digits = digits; }
  const times = take ? take.times : 1, streak = take ? take.streak : 0;
  if (times !== shown.times) { $('times').textContent = times + 'x'; $('times').style.color = `var(${take?.hot > 0 ? '--cherry' : ['--bone', '--bone', '--gold', '--sea', '--pink'][Math.min(4, times)]})`; shown.times = times; }
  if (streak !== shown.streak) { $('streak').textContent = streak > 1 ? streak + ' in a row' : ''; shown.streak = streak; }

  // In the armed state the meter shows the sound coming in, so you can see the tab is heard.
  const level = take ? take.charge : clamp(Math.sqrt(meter) * 1.3, 0, 1), aim = -46 + 92 * level + (take?.hot > 0 ? Math.sin(perf / 37) * 2.5 : 0);
  shown.needle = shown.needle < -90 ? aim : shown.needle + (aim - shown.needle) * Math.min(1, dt * 9);
  $('needle').style.transform = `rotate(${shown.needle.toFixed(2)}deg)`;
  const ready = !take ? 'listen' : take.hot > 0 ? 'hot' : take.charge >= .5 ? 'ready' : 'low';
  if (ready !== shown.ready) {
    shown.ready = ready;
    $('vu').classList.toggle('ready', ready === 'ready' || ready === 'hot');
    $('face').setAttribute('fill', ready === 'hot' ? '#ffb86b' : '#fbeecb');
    $('vuline').textContent = ready === 'hot' ? 'Saturated, double points' : ready === 'ready' ? (TOUCH ? 'Tap to saturate' : 'Space to saturate') : ready === 'listen' ? 'Tab level' : TOUCH ? 'Play clean to charge' : 'Play clean to charge it';
  }

  const file = song?.kind === 'file', known = song && !song.cut && prefs.len[song.key] || 0, total = file ? song.duration : now < known + 2 ? known : 0, done = total ? clamp(now / total, 0, 1) : .5;
  if (mode !== 'paused' && !CALM) spin += dt * 150;
  const r = k => Math.sqrt(64 + k * (23.5 * 23.5 - 64));
  for (const [id, k] of [['reelL', 1 - done], ['reelR', done]]) { const g = $(id); g.firstChild.setAttribute('r', r(k).toFixed(1)); g.lastChild.setAttribute('transform', `rotate(${(spin * 14 / r(k)).toFixed(0)})`); }
  const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const clock = !song ? '' : (song.artist ? song.artist + ', ' : '') + mmss(clamp(now, 0, total || 1e9)) + (total ? ' of ' + mmss(total) : '');
  if (clock !== shown.clock) { $('clock').textContent = clock; shown.clock = clock; }
  const name = song ? song.title : 'Waiting for ' + (nameOf(picked) || 'sound');
  if ($('name').textContent !== name) $('name').textContent = name;

  // A word before the first note.
  const first = take?.notes[0], wait = first ? first.t - now : song ? -now : 0;
  let count = '';
  if (song && mode === 'play' && now < 1 && wait > 0) count = song.kind === 'live' ? `${song.after ? 'So much for the opening act.' : 'Got it.'} First notes in ${Math.ceil(wait)}` : wait > 1 ? `Ready in ${Math.ceil(wait)}` : '';
  if (count !== shown.count) { $('count').textContent = count; $('count').style.top = stage.cam.head * (stage.h > stage.w ? .52 : .46) + 'px'; shown.count = count; }
}

let callAnim = null;
function call(text, hue) {
  const el = $('call');
  if (el.textContent !== text) el.textContent = text;
  el.style.setProperty('--hue', `var(${hue})`);
  el.style.top = stage.cam.head - (stage.h > stage.w ? 150 : 140) + 'px';
  callAnim?.cancel();
  callAnim = el.animate([{ opacity: 1, transform: 'translate(-50%, 0) scale(1.08)' }, { opacity: 1, transform: 'translate(-50%, -4px) scale(1)', offset: .25 }, { opacity: 0, transform: 'translate(-50%, -14px) scale(1)' }], { duration: 480, easing: 'ease-out' });
}

/* A word with its five echoes behind it. */
function echo(el, text = el.textContent) {
  el.replaceChildren(text, ...HUES.map((h, i) => { const s = document.createElement('i'); s.textContent = text; s.style.cssText = `--n:${i + 1};color:var(${h === '--bone' ? '--gold' : h})`; if (h === '--bone') s.style.color = '#fff7e0'; s.setAttribute('aria-hidden', 'true'); return s; }));
}

/* ---- keys, touch and guitars ------------------------------------------------------- */

const lanesNow = () => LEVELS[prefs.level].lanes;
const keysFor = k => prefs.keys[k] || KEYS[k];
let layout = null;
navigator.keyboard?.getLayoutMap?.().then(m => { layout = m; labelKeys(); keyText(); }).catch(() => {});
function keyName(code) {
  if (!code) return '';
  const l = layout?.get(code);
  if (l) return l.toUpperCase();
  return code.replace(/^Key|^Digit/, '').replace(/^Arrow(.*)/, '$1 arrow').replace('Semicolon', ';').replace('Quote', "'").replace('Comma', ',').replace('Period', '.').replace('Slash', '/').replace(/([a-z])([A-Z])/g, '$1 $2');
}
function labelKeys() {
  if (!stage?.cam) return;
  const K = stage.lanes, box = $('labels');
  const names = TOUCH ? [] : prefs.strum ? ['1', '2', '3', '4', '5'] : keysFor(K).map(keyName);
  box.innerHTML = names.slice(0, K).map(() => '<span></span>').join('');
  [...box.children].forEach((s, i) => { s.textContent = names[i]; });
  placeLabels();
}
function placeLabels() {
  const box = $('labels');
  if (!stage?.cam || box.hidden) return;
  const y = Math.min(stage.h - 16, stage.project(0, -.19)[1]);
  [...box.children].forEach((s, i) => { const [x] = stage.project(stage.laneX(i), -.19); s.style.left = x + 'px'; s.style.top = y + 'px'; });
}
function keyText() {
  const K = lanesNow(), line = $('keyline');
  const cap = t => { const k = document.createElement('kbd'); k.textContent = t; return k; };
  const names = prefs.strum ? ['1', '2', '3', '4', '5'].slice(0, K) : keysFor(K).map(keyName);
  if (TOUCH) line.textContent = `${K} lanes. Tap them as the notes land, and hold the long ones.`;
  else line.replaceChildren(`${K} lanes: `, ...names.flatMap(n => [cap(n), ' ']), prefs.strum ? 'and strum with Enter' : '');
  $('keynow').replaceChildren(`${LEVELS[prefs.level].name} has ${K} lanes: `, ...names.flatMap(n => [cap(n), ' ']), prefs.strum ? ' Strum with Enter or the arrows.' : ' Space spends your charge.');
}

/* One place where every kind of input ends up. */
function act(what, on, perf) {
  if (mode !== 'play' || !song) return;
  const t = songTime(perf) - prefs.hit / 1000, take = song.take;
  if (what.startsWith('lane')) { const i = +what[4]; on ? take.press(i, t) : take.release(i, t); }
  else if (!on) return;
  else if (what === 'strum') take.strike(t);
  else if (what === 'push') take.push();
}
function keyAction(code) {
  const K = song ? song.take.lanes : lanesNow();
  let i = keysFor(K).indexOf(code);
  if (i < 0 && /^Digit[1-5]$/.test(code)) i = +code[5] - 1;
  if (i >= 0 && i < K) return 'lane' + i;
  if (prefs.strum && STRUM.includes(code)) return 'strum';
  if (code === 'Space') return 'push';
  return null;
}
addEventListener('keydown', e => {
  if (binding) { e.preventDefault(); if (!e.repeat) bound(e.code); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!$('settings').hidden) { if (e.code === 'Escape') closeSettings(); return; }
  if (mode === 'play' || mode === 'paused' || mode === 'armed') {
    if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); if (!e.repeat) pause(); return; }
  }
  if (mode !== 'play') return;
  if (e.code === 'KeyR' && song.kind === 'live' && !keysFor(song.take.lanes).includes('KeyR')) return markHere();
  const a = keyAction(e.code);
  if (!a) return;
  e.preventDefault();
  if (!e.repeat) act(a, true, e.timeStamp || performance.now());
});
addEventListener('keyup', e => { const a = mode === 'play' && keyAction(e.code); if (a) act(a, false, e.timeStamp || performance.now()); });
addEventListener('blur', () => { if (song && !prefs.bot) for (let i = 0; i < song.take.lanes; i++) act('lane' + i, false, performance.now()); });

const fingers = new Map();
function laneAt(x, y) {
  const { cx, half, horizon, head } = stage.cam, w = clamp((head - horizon) / Math.max(1, y - horizon), .86, 2.6);
  const v = (x - cx) * w / half;
  return Math.abs(v) > 1.3 || y < horizon + (head - horizon) * .35 ? -1 : clamp(Math.floor((v * .5 + .5) * stage.lanes), 0, stage.lanes - 1);
}
$('stage').addEventListener('pointerdown', e => {
  if (mode !== 'play') return;
  e.preventDefault();
  const lane = laneAt(e.clientX, e.clientY);
  if (lane < 0) return;
  $('stage').setPointerCapture?.(e.pointerId);
  fingers.set(e.pointerId, lane);
  const t = e.timeStamp || performance.now();
  act('lane' + lane, true, t);
  if (prefs.strum) act('strum', true, t);            // on glass there is nothing to strum
});
$('stage').addEventListener('pointermove', e => {
  if (!fingers.has(e.pointerId)) return;
  const was = fingers.get(e.pointerId), lane = laneAt(e.clientX, e.clientY);
  if (lane === was || lane < 0) return;
  const t = e.timeStamp || performance.now();
  if (![...fingers].some(([id, l]) => id !== e.pointerId && l === was)) act('lane' + was, false, t);
  fingers.set(e.pointerId, lane); act('lane' + lane, true, t);
});
for (const ev of ['pointerup', 'pointercancel']) $('stage').addEventListener(ev, e => {
  if (!fingers.has(e.pointerId)) return;
  const lane = fingers.get(e.pointerId); fingers.delete(e.pointerId);
  if (![...fingers.values()].includes(lane)) act('lane' + lane, false, e.timeStamp || performance.now());
});
$('stage').addEventListener('contextmenu', e => { if (mode === 'play') e.preventDefault(); });

/* Controllers. A code is b3 for button 3, or a9:-1.0 for axis 9 resting at that value when pressed. */
const padDown = new Set();
let padRest = {};
const padOn = (pad, code) => code[0] === 'b' ? !!pad.buttons[+code.slice(1)]?.pressed : Math.abs((pad.axes[+code.slice(1).split(':')[0]] ?? 9) - +code.split(':')[1]) < .3;
function pollPads(perf) {
  if (!navigator.getGamepads || (mode !== 'play' && mode !== 'paused' && !binding)) return;
  for (const pad of navigator.getGamepads()) {
    if (!pad) continue;
    if (binding) {
      const rest = padRest[pad.index] ??= { b: pad.buttons.map(b => b.pressed), a: [...pad.axes] };
      let hit = null;
      pad.buttons.forEach((b, i) => { if (b.pressed && !rest.b[i]) hit = 'b' + i; else if (!b.pressed) rest.b[i] = false; });
      pad.axes.forEach((v, i) => {
        const off = Math.abs(v - rest.a[i]) > .6;
        if (!off) { if (rest.held === i) rest.held = -1; } else if (!hit && rest.held !== i) hit = `a${i}:${v.toFixed(1)}`;   // let go before it counts again
      });
      if (hit && perf > binding.ready) { rest.b = pad.buttons.map(b => b.pressed); if (hit[0] === 'a') rest.held = parseInt(hit.slice(1)); bound('pad' + hit); }
      continue;
    }
    const map = { ...PAD, ...prefs.pad };
    const list = [...map.lanes.map((c, i) => [c, 'lane' + i]), ...map.strum.map(c => [c, 'strum']), ...map.push.map(c => [c, 'push']), ...map.pause.map(c => [c, 'pause'])];
    for (const [code, what] of list) {
      if (!code) continue;
      const id = pad.index + code + what, on = padOn(pad, code), was = padDown.has(id);
      if (on === was) continue;
      on ? padDown.add(id) : padDown.delete(id);
      if (what === 'pause') { if (on) pause(); } else act(what, on, perf);
    }
  }
}
// Read controllers far more often than we draw, so a quick strum between two frames still counts, and counts on time.
let padTimer = 0;
addEventListener('gamepaddisconnected', () => { if (![...navigator.getGamepads()].some(Boolean)) { clearInterval(padTimer); padTimer = 0; } });
addEventListener('gamepadconnected', e => {
  padTimer ||= setInterval(() => pollPads(performance.now()), 4);
  if (/guitar|strat|les paul|gibson|jaguar/i.test(e.gamepad.id)) { prefs.strum = true; keep(); syncSettings(); }
});

/* Setting your own keys: ask for each in turn. */

function startBinding() {
  const K = lanesNow(), asks = Array.from({ length: K }, (_, i) => ['lane', i, `Lane ${i + 1} of ${K}`]);
  if (prefs.strum) asks.push(['strum', 0, 'Strum down'], ['strum', 1, 'Strum up']);
  asks.push(['push', 0, 'Saturate']);
  binding = { K, asks, i: 0, keys: [...keysFor(K)], pad: { lanes: [...(prefs.pad.lanes || PAD.lanes)], strum: [...(prefs.pad.strum || PAD.strum)], push: [...(prefs.pad.push || PAD.push)], pause: PAD.pause }, ready: performance.now() + 200 };
  padRest = {};
  askBinding();
}
function askBinding() {
  $('settings').hidden = true;
  card(binding.asks[binding.i][2], 'Press the key or controller button you want for this.', [['Skip', () => bound(null)], ['Cancel', () => endBinding(false)]]);
}
function bound(code) {
  if (code === 'Escape') return endBinding(false);
  const [kind, i] = binding.asks[binding.i];
  if (code?.startsWith('pad')) { const c = code.slice(3); if (kind === 'lane') binding.pad.lanes[i] = c; else binding.pad[kind][i] = c; }
  else if (code && kind === 'lane') binding.keys[i] = code;
  binding.ready = performance.now() + 250;
  if (++binding.i >= binding.asks.length) endBinding(true); else askBinding();
}
function endBinding(save) {
  if (save) { prefs.keys[binding.K] = binding.keys; prefs.pad = binding.pad; keep(); }
  binding = null; $('card').hidden = true; $('settings').hidden = false; keyText();
}

/* Live only: an advert or a chat finished, count from here. */
function markHere() { song.take.reset(); deck.saturate(false); call('From the top', HUES[1]); }

/* ---- settings ------------------------------------------------------------------------- */

const SLIDERS = {
  speed: v => v === 1 ? 'Standard speed.' : v > 1 ? `${Math.round((v - 1) * 100)}% faster. Notes are spread further apart.` : `${Math.round((1 - v) * 100)}% slower.`,
  hit: v => v === 0 ? 'No correction. The results screen can work this out for you.' : `Hits that land ${Math.abs(v)} ms ${v > 0 ? 'late' : 'early'} count as dead on.`,
  sync: v => v === 0 ? 'If notes reach the head before you hear them, as with some wireless headphones, slide right.' : `Notes arrive ${Math.abs(v)} ms ${v > 0 ? 'later' : 'sooner'}.`,
  vol: () => '',
};
function syncSettings() {
  for (const k in SLIDERS) { $('s-' + k).value = prefs[k]; const t = $('t-' + k); if (t) t.textContent = SLIDERS[k](prefs[k]); }
  for (const k of ['strum', 'muffle', 'video', 'bot']) $('s-' + k).checked = prefs[k];
  keyText();
}
for (const k in SLIDERS) $('s-' + k).addEventListener('input', e => { prefs[k] = +e.target.value; keep(); syncSettings(); if (k === 'vol') deck.volume(prefs.vol); });
for (const k of ['strum', 'muffle', 'video', 'bot']) $('s-' + k).addEventListener('change', e => { prefs[k] = e.target.checked; keep(); syncSettings(); });
const openSettings = () => { syncSettings(); $('settings').hidden = false; $('settings').scrollTop = 0; $('closeset').focus({ preventScroll: true }); };
const closeSettings = () => { $('settings').hidden = true; $('openset').focus({ preventScroll: true }); };

/* ---- the title screen ------------------------------------------------------------------- */

/* The four levels side by side, on the title screen and on the shelf. */
function levelPicker(box, id, choose) {
  const tint = { easy: '--sea', medium: '--bone', hard: '--gold', expert: '--cherry' };
  box.insertAdjacentHTML('beforeend', Object.entries(LEVELS).map(([k, l]) => `<div style="--c:var(${tint[k]})"><input type="radio" name="${id}" id="${id}-${k}" value="${k}" ${k === prefs.level ? 'checked' : ''}><label for="${id}-${k}">${l.name}</label></div>`).join(''));
  box.addEventListener('change', e => choose(e.target.value));
}

function buildTitle() {
  echo($('title').querySelector('h1'));
  levelPicker($('levels'), 'l', v => { prefs.level = v; keep(); keyText(); report(); });

  $('tube').hidden = !CAN_TAB; $('notube').hidden = CAN_TAB;
  if (!CAN_TAB) {
    const inClaude = FRAMED && 'claude' in window;
    $('nohead').textContent = TOUCH ? 'YouTube needs a computer' : FRAMED ? 'YouTube needs the desktop copy' : 'YouTube needs Chrome or Edge';
    const stock = `${SONGS.length} classic rock and metal videos`;
    $('nowhy').textContent = TOUCH ? `${FRAMED ? 'The desktop copy of Slapback has' : 'Open this page in Chrome or Edge on a computer and it has'} ${stock} ready to play, and takes any other link too. Phones do not let a page hear another tab.`
      : FRAMED ? `${inClaude ? 'Claude keeps this page' : 'This page is kept'} from hearing other tabs. The desktop copy has ${stock} ready to play, and takes any other link too. Save it and open it in Chrome or Edge.`
        : `This browser does not let a page hear another tab. Open this page in Chrome or Edge and there are ${stock} ready to play, or paste any other link.`;
    $('browse').onclick = () => openShelf(true);
    $('house').classList.add('main');
    $('otherhead').textContent = 'Play something right here';
    $('other').parentNode.insertBefore($('other'), $('notube'));
    if (inClaude) offerCopy();
  }
  $('shelfsize').textContent = `${SONGS.length} rock and metal videos, or any link`;
  $('shelfopen').onclick = visitShelf;
  $('plug').onclick = plugIn;
  $('house').onclick = playHouse;
  $('file').onclick = () => deck.power();
  $('file').onchange = e => { playFile(e.target.files[0]); e.target.value = ''; };
  $('openset').onclick = openSettings; $('closeset').onclick = closeSettings;
  $('bind').onclick = startBinding;
  $('unbind').onclick = () => { delete prefs.keys[lanesNow()]; prefs.pad = {}; keep(); keyText(); };
  $('pause').onclick = pause; $('mark').onclick = markHere;
  $('vu').onclick = () => act('push', true, performance.now());
  $('vu').addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { e.preventDefault(); act('push', true, performance.now()); } });
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => { e.preventDefault(); if (mode === 'title') playFile(e.dataTransfer.files[0]); });
}
/* On claude.ai the page can hand over a copy of itself that runs in a normal tab. */
async function offerCopy() {
  try {
    const downloads = await window.claude.use('downloads');
    if (!downloads || TOUCH) return;
    $('save').hidden = false;
    $('save').onclick = async () => {
      try {
        const data = await (await fetch('desktop-copy.txt')).blob();
        await downloads.save({ filename: 'Slapback.html', data });
        $('nowhy').textContent = 'Saved. Open Slapback.html in Chrome or Edge and the YouTube panel will be waiting.';
      } catch (e) { if (e?.code !== 'declined') $('nowhy').textContent = 'The save did not go through. The same file is attached in the chat this page came from.'; }
    };
  } catch { /* no downloads here */ }
}

/* ---- go ------------------------------------------------------------------------------------ */

if (ON_SHELF && CAN_TAB) openShelf(); else { openGame(); if (ON_SHELF) openShelf(true); }

function openGame() {
  buildTitle();
  buildInstruments();
  syncSettings();
  if (wire && CAN_TAB) { wire.onmessage = fromShelf; report(); addEventListener('pagehide', () => report({ bye: true })); addEventListener('pageshow', e => { if (e.persisted) report(); }); }
  try {
    stage = new Stage($('stage'));
    stage.setLanes(5);
    stage.resize(); stage.look(camera(stage.w, stage.h));
    addEventListener('resize', () => requestAnimationFrame(placeLabels));
    setInterval(placeLabels, 400);
    requestAnimationFrame(frame);
  } catch (e) {
    console.error(e);
    $('title').querySelector('.lead').textContent = 'Slapback needs WebGL 2 to draw the tape, and this browser has it switched off. Turn on hardware acceleration or try another browser.';
    for (const id of ['tube', 'notube', 'other']) $(id).hidden = true;
  }
}
