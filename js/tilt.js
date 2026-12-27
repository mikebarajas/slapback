/* ------------------------------------------------------------------ *
 *  TILT
 *  Tip the phone for star power, the way you would lift a guitar's neck.
 *
 *  The motion sensor says which way is down. A slow average of that is
 *  how you normally hold the phone. Swing away from it far enough and
 *  fast enough, in any direction, and it counts. Shifting in your chair
 *  does not, because the average comes along.
 * ------------------------------------------------------------------ */

const SETTLE = 1.2;            // seconds until a new way of holding the phone is the normal one
const tilt = { on: false, refused: false, seen: 0, rest: null, lean: 0, armed: true };

const tilting = () => tilt.on && performance.now() - tilt.seen < 1500;       // is the sensor really talking to us?

/* Start listening. iPhones want to be asked, and only in answer to a tap. */
async function askTilt() {
  if (!PHONE || !prefs.tilt || tilt.on || !('DeviceOrientationEvent' in window)) return;
  tilt.on = true; tilt.refused = false;
  try {
    if (DeviceOrientationEvent.requestPermission && await DeviceOrientationEvent.requestPermission() !== 'granted') throw new Error('no');
  } catch { tilt.on = false; tilt.refused = true; return; }
  addEventListener('deviceorientation', leaned);
}
function leaned(e) {
  if (e.beta === null || e.gamma === null) return;
  const b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180, c = Math.cos(b);
  swing([c * Math.sin(g), -Math.sin(b), -c * Math.cos(g)], performance.now());
}
/* `down` is the direction of gravity as the phone sees it, one long. */
function swing(down, perf) {
  const dt = Math.min(.1, (perf - tilt.seen) / 1000), rest = tilt.rest ||= [...down];
  tilt.seen = perf;
  const long = Math.hypot(...rest) || 1, cos = down.reduce((s, v, i) => s + v * rest[i], 0) / long;
  tilt.lean = Math.acos(clamp(cos, -1, 1)) * 180 / Math.PI;
  for (let i = 0; i < 3; i++) rest[i] += (down[i] - rest[i]) * (1 - Math.exp(-dt / SETTLE));
  if (tilt.armed && tilt.lean > prefs.lean) { tilt.armed = false; tipped(perf); }
  else if (tilt.lean < prefs.lean * .5) tilt.armed = true;                    // back again before it counts once more
}
function tipped(perf) {
  if (mode === 'play') { if (prefs.tilt && hands !== 'guitar') act('push', true, perf); }
  else if (!$('settings').hidden) $('tiltstar').animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.7) rotate(36deg)', opacity: 1, offset: .3 }, { transform: 'scale(1)', opacity: 1 }], 500);
}
/* Picking the phone up, or putting it down, is not a tilt. */
const settle = () => { tilt.rest = null; tilt.armed = true; };

/* The little bubble in the settings, so you can try it. */
function showTilt() {
  if ($('settings').hidden || !PHONE) return;
  const live = tilting();
  $('tiltbar').firstChild.style.width = live ? Math.min(100, 100 * tilt.lean / 45) + '%' : 0;
  $('tiltmark').style.left = 100 * prefs.lean / 45 + '%';
  $('tiltline').textContent = !prefs.tilt ? 'Off. Tap the star meter instead.' : live ? 'Tip the phone up or sideways, quickly, like lifting the neck of a guitar. Past the mark counts.'
    : tilt.refused ? 'This phone said no to motion. Allow it in the browser settings, or tap the star meter instead.' : 'No motion from this phone or browser yet. Tapping the star meter always works.';
  requestAnimationFrame(showTilt);
}
