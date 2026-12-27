/* ------------------------------------------------------------------ *
 *  THE POCKET PLAYER
 *  What the game is on a phone: a cassette player you hold in both
 *  hands. Flick through the tapes and press a key. In a song, held
 *  upright, you tap the circles on the tape. Held sideways, each thumb
 *  gets its own circles at the edge of the screen.
 *
 *  Computers see none of this. Phones do not see the title screen or
 *  the big instruments that computers get.
 * ------------------------------------------------------------------ */

const HOUSETAPE = { id: 'house', rack: 'houserack', title: 'Slack Tide', artist: 'The house track', secs: 87 };
const TAPES = [...SONGS, HOUSETAPE];
const keyOf = song => song === HOUSETAPE ? 'house' : 'song:' + song.id;
const buzz = pattern => { if (PHONE && prefs.buzz) try { navigator.vibrate?.(pattern); } catch { /* no motor */ } };

/* Digits on wheels, like the counter on a tape deck. */
function buildWheels(el, n = 7) { el.innerHTML = Array.from({ length: n }, () => '<span><i>' + [...'0123456789'].join('\n') + '</i></span>').join(''); }
function setWheels(el, value) {
  const digits = String(Math.min(10 ** el.children.length - 1, Math.round(value))).padStart(el.children.length, '0');
  if (el.dataset.at === digits) return;
  [...digits].forEach((d, i) => el.children[i].firstChild.style.setProperty('--d', d));
  el.dataset.at = digits;
}

/* ---- the tapes ----------------------------------------------------------- */

let loaded = 0, aim = 0;       // the tape in the window, and the one it is winding to
const atHome = () => PHONE && mode === 'title' && !shelfUp() && $('card').hidden && $('tuner').hidden && $('settings').hidden;
const pitch = () => { const [a, b] = $('reels').children; return b.offsetLeft - a.offsetLeft; };

function windTo(i, jump) {
  aim = clamp(i, 0, TAPES.length - 1);
  $('reels').scrollTo({ left: aim * pitch(), behavior: jump || CALM ? 'instant' : 'smooth' });
}
function showTape() {
  const song = TAPES[loaded], best = prefs.best[keyOf(song) + '|' + prefs.level];
  [...$('reels').children].forEach((li, i) => li.classList.toggle('in', i === loaded));
  setWheels($('p-best'), best || 0);
  $('p-bestline').textContent = best ? `Your best on ${level().name}` : `Not played on ${level().name} yet`;
  $('p-length').textContent = mmss(song.secs);
}
function playLoaded() {
  const song = TAPES[loaded];
  askTilt();
  prefs.last = song.id; keep();
  if (song === HOUSETAPE) playHouse(); else playSong(song);
}
/* From the list of all tapes: put this one in the player. */
function loadTape(song, wind) {
  closeShelf();
  windTo(TAPES.indexOf(song), !wind);
  if (!wind && !CALM) $('reels').children[aim].firstChild.animate([{ transform: 'translateY(-46px)', opacity: 0 }, { transform: 'translateY(5px)', opacity: 1, offset: .75 }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
}
function showPocket() {
  if (!PHONE) return;
  const i = TAPES.findIndex(s => s.id === prefs.last);
  windTo(Math.max(0, i), true); loaded = aim; showTape();
}

function buildPocket() {
  buildWheels($('p-best')); buildWheels($('p-wheels'));
  $('ladder').innerHTML = '<i></i>'.repeat(12);
  if (!PHONE) return;
  echo($('pocket').querySelector('h1'));
  levelPicker($('p-levels'), 'pl');
  const reels = $('reels');
  TAPES.forEach((song, i) => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.className = 'reel'; b.innerHTML = cassette(song);
    b.onclick = () => i === loaded ? playLoaded() : windTo(i);
    li.append(b); reels.append(li);
  });
  let due = 0;
  reels.addEventListener('scroll', () => {
    due ||= requestAnimationFrame(() => {
      due = 0;
      const i = clamp(Math.round(reels.scrollLeft / pitch()), 0, TAPES.length - 1);
      if (i !== loaded && !$('pocket').hidden) { loaded = i; showTape(); }
    });
  }, { passive: true });
  reels.addEventListener('pointerdown', () => { aim = loaded; });
  addEventListener('resize', () => { if (!$('pocket').hidden) windTo(loaded, true); });
  $('k-play').onclick = playLoaded;
  $('k-tapes').onclick = openShelf;
  $('k-file').onclick = () => { deck.power(); askTilt(); $('file').click(); };
  $('k-cal').onclick = openCal;
  $('k-set').onclick = openSettings;
  $('p-axe').onclick = () => tuneUp(axe);
  $('p-pause').onclick = toggle;
  $('p-star').addEventListener('pointerdown', e => { e.preventDefault(); act('push', true, e.timeStamp || performance.now()); });
}

/* ---- in a song ------------------------------------------------------------- */

const pshown = { times: 0, streak: -1, lamps: -1, state: '', intro: null, count: null };
function pocketHud(now, perf) {
  const { take } = song, { times, streak, charge, hot } = take, s = pshown;
  setWheels($('p-wheels'), take.score);
  if (times !== s.times) {
    $('p-times').textContent = times + 'x'; s.times = times;
    $('p-times').style.color = `var(${hot > 0 ? '--cherry' : ['--bone', '--bone', '--gold', '--sea', '--pink'][Math.min(4, times)]})`;
  }
  if (streak !== s.streak) { $('p-streak').textContent = streak > 1 ? streak + ' in a row' : ''; s.streak = streak; }
  const n = Math.round(charge * 12);
  if (n !== s.lamps) { [...$('ladder').children].forEach((l, i) => l.classList.toggle('on', i < n)); s.lamps = n; }
  const state = hot > 0 ? 'hot' : charge >= .5 ? hands === 'guitar' ? 'Lift!' : tilting() && prefs.tilt ? 'Tilt!' : 'Tap!' : '';
  if (state !== s.state) {
    s.state = state;
    $('p-star').className = state === 'hot' ? 'hot' : state ? 'ready' : '';
    $('p-call').textContent = state === 'hot' ? 'Double' : state;
  }
  $('p-done').style.transform = `scaleX(${clamp(now / song.duration, 0, 1).toFixed(4)})`;

  // Before the first note: what is playing, and a countdown.
  const first = take.notes[0], left = first ? first.t - now : -now, intro = mode === 'play' && now < 1 && left > level().travel * .8 ? song.title : '';
  if (intro !== s.intro) { s.intro = intro; $('p-intro').hidden = !intro; $('p-title').textContent = intro; $('p-artist').textContent = song.artist; }
  const count = mode === 'play' && now < 1 && left > .25 && left < 3.2 ? String(Math.ceil(left)) : '';
  if (count !== s.count) { s.count = count; $('p-count').textContent = count; if (count && !CALM) $('p-count').animate([{ transform: 'scale(1.5)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'ease-out' }); }
  placeThumbs();
  for (const t of thumbs) { const on = take.down[t.lane]; if (on !== t.on) { t.on = on; t.el.classList.toggle('on', on); } }
}

/* Sideways: two or three circles for each thumb, along the arc it swings in. With an odd number of lanes both thumbs get the middle one. */
let thumbs = [], arranged = '';
const thumbsUp = () => PHONE && hands !== 'guitar' && stage.w > stage.h;
function placeThumbs() {
  const { w, h, lanes } = stage, want = thumbsUp() ? [w, h, lanes].join() : '';
  if (want === arranged) return;
  arranged = want; thumbs = [];
  if (want) {
    const n = Math.ceil(lanes / 2), d = thumbSize(), reach = d * (n > 2 ? 1.95 : 1.55), from = n > 2 ? 14 : 22, apart = n > 2 ? 31.5 : 40;
    for (const side of [0, 1]) for (let i = 0; i < n; i++) {
      const a = (from + apart * i) * Math.PI / 180, x = 12 + reach * Math.cos(a), y = h - 12 - reach * Math.sin(a);       // i = 0 is the innermost
      thumbs.push({ side, lane: side ? lanes - n + i : n - 1 - i, x: side ? w - x : x, y, r: d / 2 });
    }
  }
  $('thumbs').replaceChildren(...thumbs.map(t => {
    const el = t.el = document.createElement('i');
    el.style.cssText = `left:${t.x}px;top:${t.y}px;--d:${t.r * 2}px;--c:${FRET_COLORS[t.lane]}`;
    return el;
  }));
}
const thumbSize = () => stage.lanes > 4 ? Math.min(stage.h * .225, 104) : Math.min(stage.h * .27, 124);
/* How much of the width the thumbs need at each side. */
const thumbRoom = () => { const n = Math.ceil(stage.lanes / 2), d = thumbSize(); return 12 + d * (n > 2 ? 1.95 * .97 : 1.55 * .93) + d / 2; };

/* Which circle is a finger on? `other` is the one next door, if the finger is close to it too. */
function thumbAt(x, y) {
  const near = thumbs.filter(t => t.side === +(x > stage.w / 2)).map(t => [Math.hypot(t.x - x, t.y - y), t]).sort((a, b) => a[0] - b[0]);
  if (!near.length || near[0][0] > near[0][1].r * 2.1) return null;
  return { lane: near[0][1].lane, other: near[1][0] < near[0][0] * 1.7 ? near[1][1].lane : -1 };
}
