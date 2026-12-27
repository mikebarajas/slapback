/* ------------------------------------------------------------------ *
 *  THE SHELF
 *  Where you pick a song, and how it gets here from the archive.
 * ------------------------------------------------------------------ */

/* ---- fetching a song ------------------------------------------------- */

const tidy = path => path.split('/').map(encodeURIComponent).join('/');
const addressOf = song => `https://archive.org/download/${song.item}/${tidy(song.file)}`;
const STORE = 'slapback-songs', STORED = 24;      // songs kept on this device, so they start at once next time, even offline

/* The song's file as bytes. show(got, size) is called as they come in. */
async function fetchSong(song, show, signal) {
  const url = addressOf(song);
  let store = null;
  try {
    store = await caches.open(STORE);
    const kept = await store.match(url);
    if (kept) return await kept.arrayBuffer();
  } catch { /* a private window may have no storage */ }
  const bytes = await download(song, url, show, signal);
  if (store) (async copy => {
    await store.put(url, copy);
    const all = await store.keys();
    for (const old of all.slice(0, Math.max(0, all.length - STORED))) await store.delete(old);
  })(new Response(bytes, { headers: { 'content-type': 'audio/mpeg' } })).catch(() => { /* full, so it is fetched again next time */ });
  return bytes;
}

/* The archive keeps two copies of most songs on different machines, and now and then one of them crawls.
   So if the first is not well on its way after a moment, ask for the other too. Whichever lands first wins. */
async function download(song, url, show, signal) {
  const a = new AbortController(), b = new AbortController(), stop = () => { a.abort(); b.abort(); };
  signal.addEventListener('abort', stop);
  const got = [0, 0];
  let size = 0, host = '', done = false;
  const pull = async (address, i, { signal }) => {
    const r = await fetch(address, { signal });
    if (!i) host = new URL(r.url).host;
    if (!r.ok) throw new Error('The archive said ' + r.status);
    const all = +r.headers.get('content-length') || 0, parts = [], reader = r.body.getReader();
    size ||= all;
    for (;;) {
      const next = await Promise.race([reader.read(), wait(25000).then(() => { throw new Error('It stopped coming'); })]);
      if (next.done) break;
      parts.push(next.value); got[i] += next.value.length;
      show(Math.max(...got), size);
    }
    if (all && got[i] < all) throw new Error('It was cut short');
    done = true;
    return new Blob(parts).arrayBuffer();
  };
  const first = pull(url, 0, a);
  const second = (async () => {
    await Promise.race([first.catch(() => {}), wait(2500)]);
    if (done || (size && got[0] > size * .5)) return first;
    const ask = async what => (await (await fetch(`https://archive.org/metadata/${song.item}/${what}`, { signal: b.signal })).json()).result;
    const [other, home, dir] = await Promise.all([ask('alternate_locations'), ask('d1'), ask('dir')]);
    const places = [...(other?.workable || []), ...(other?.servers || []), { server: home, dir }];
    for (const p of places) {
      if (done || !/^[\w.-]+\.archive\.org$/.test(p.server) || p.server === host) continue;
      got[1] = 0;
      try { return await pull(`https://${p.server}${p.dir}/${tidy(song.file)}`, 1, b); } catch { /* on to the next copy */ }
    }
    return first;
  })();
  try { return await Promise.any([first, second]); }
  finally { stop(); signal.removeEventListener('abort', stop); }
}

/* ---- playing one off the shelf ---------------------------------------- */

async function playSong(song) {
  const signal = clearStage(song.title, `${song.artist}. Fetching the tape.`, browse, song);
  prefs.last = song.id; keep();
  const lost = (head, text) => { if (!signal.aborted) card(head, text, [['Try again', () => playSong(song), 'main'], ['Pick another', browse, 'back']]); };
  let bytes, buffer;
  try { bytes = await fetchSong(song, (got, size) => { if (!signal.aborted) progress(Math.min(.7, .7 * got / (size || 7e6))); }, signal); }
  catch (e) {
    if (!signal.aborted) console.warn(...(e.errors || [e]));
    return navigator.onLine === false ? lost('No connection', 'This one is not on your device yet. Songs you have already played still work without a connection.')
      : lost('That tape did not arrive', 'The Internet Archive did not send it this time. It usually works on the second try.');
  }
  if (signal.aborted) return;
  progress(.7, `${song.artist}. Writing the chart.`);
  try { buffer = await deck.ctx.decodeAudioData(bytes); }
  catch { return lost('That tape would not play', 'The song arrived but this browser could not read it. Try another one.'); }
  if (!signal.aborted) await chartBuffer(buffer, { title: song.title, artist: song.artist, key: 'song:' + song.id, record: song.record }, signal, .75);
}

/* ---- the shelf itself --------------------------------------------------- */

const shelfUp = () => !$('shelf').hidden;
const browse = () => PHONE ? quit() : openShelf();      // back to where songs are picked
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const tapes = [];              // { song, button, best }

function buildShelf() {
  echo($('shelfname'));
  const bands = ['--cherry', '--gold', '--sea', '--pink'], artists = [...new Set(SONGS.map(s => s.artist))];
  for (const song of PHONE ? TAPES : SONGS) {
    const li = document.createElement('li'), button = document.createElement('button');
    button.className = 'tape';
    button.innerHTML = '<b></b><span></span><em></em><i></i>';
    const [title, artist, best, length] = button.children;
    title.textContent = song.title; artist.textContent = song.artist; length.textContent = mmss(song.secs);
    button.style.setProperty('--c', `var(${bands[(artists.indexOf(song.artist) + 4) % 4]})`);
    button.onclick = () => PHONE ? loadTape(song) : playSong(song);
    li.append(button); $(song.rack).append(li);
    tapes.push({ song, button, best });
  }
  levelPicker($('shelflevels'), 'sl');
  showBests();
  $('shelfback').onclick = closeShelf;
  for (const rack of ['rock', 'metal']) $('to-' + rack).onclick = () => $(rack).parentNode.scrollIntoView({ behavior: CALM ? 'auto' : 'smooth' });
  $('lucky').onclick = () => { const song = SONGS[Math.random() * SONGS.length | 0]; PHONE ? loadTape(song, true) : playSong(song); };
  $('records').innerHTML = Object.keys(RECORDS).map(r => `<li>${credit(r)}</li>`).join('');
}
/* Who made a record and what they allow, with links to both. */
function credit(record) {
  const [item, name, by, code] = RECORDS[record], link = (url, text) => `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;
  return `${link('https://archive.org/details/' + item, name)} by ${by}, shared under ${link(licenseUrl(code), licenseName(code))}.`;
}
function showBests() {
  for (const t of tapes) {
    const v = prefs.best[keyOf(t.song) + '|' + prefs.level];
    t.best.textContent = v ? v.toLocaleString() : '';
    t.best.title = v ? 'Your best on ' + LEVELS[prefs.level].name : '';
  }
}
function openShelf() {
  if (mode !== 'title') quit();
  showBests();
  $('shelf').hidden = false; $('title').inert = true;
  const last = tapes.find(t => PHONE ? t.song === TAPES[loaded] : t.song.id === prefs.last);
  if (last) last.button.scrollIntoView({ block: 'center' }); else $('shelf').scrollTop = 0;
  (last || tapes[0]).button.focus({ preventScroll: true });
  spare();
}
function closeShelf() { $('shelf').hidden = true; $('title').inert = false; $('shelfopen').focus({ preventScroll: true }); }

/* A cassette with the song written on it. */
function cassette(song) {
  const metal = song.rack === 'metal', t = song.title, a = song.artist;
  const safe = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const [shell, edge, card, text, line] = metal ? ['#1d1c1f', '#4b4a50', '#b9bcc4', '#0e0d0f', '#8a8d96'] : ['#efe0b6', '#b9a97b', '#fffaf0', '#14110d', '#d9cba6'];
  const hub = x => `<g transform="translate(${x} 137)"><circle r="19" fill="#fbf7ea"/><g class="hub">${[0, 60, 120, 180, 240, 300].map(d => `<rect x="-2.6" y="-17" width="5.2" height="7" fill="#14110d" transform="rotate(${d})"/>`).join('')}</g><circle r="10" fill="#0e3a40"/></g>`;
  const screw = (x, y) => `<circle cx="${x}" cy="${y}" r="5.5" fill="${edge}"/><path d="M${x - 3.4} ${y - 1.6} L${x + 3.4} ${y + 1.6}" stroke="${shell}" stroke-width="1.6"/>`;
  return `<svg viewBox="0 0 400 254" role="img" aria-label="A cassette of ${safe(t).replace(/"/g, '&quot;')}">
    <rect x="1.5" y="1.5" width="397" height="251" rx="13" fill="${shell}" stroke="${edge}" stroke-width="3"/>
    <path d="M66 252 L82 200 H318 L334 252 Z" fill="${edge}" opacity=".55"/>
    ${screw(16, 16)}${screw(384, 16)}${screw(16, 238)}${screw(384, 238)}
    <rect x="27" y="22" width="346" height="164" rx="7" fill="${card}"/>
    <path d="M42 62 H358 M42 88 H358" stroke="${line}" stroke-width="1.5"/>
    <text x="44" y="56" font-family="Shrikhand, Georgia, serif" font-size="${Math.min(29, 560 / t.length).toFixed(1)}" fill="${text}">${safe(t)}</text>
    <text x="44" y="82" font-family="Archivo, Arial, sans-serif" font-weight="600" font-size="16" fill="${text}">${safe(a)}</text>
    ${['#ec4a2f', '#f7a420', '#fbeecb', '#37bfae', '#f087bd'].map((c, i) => `<rect x="27" y="${98 + i * 15.6}" width="346" height="${i < 4 ? 16 : 15.6}" fill="${c}"/>`).join('')}
    <rect x="88" y="104" width="224" height="66" rx="33" fill="${shell}"/>
    <rect x="164" y="116" width="72" height="42" rx="4" fill="#0b0a09"/>
    <svg x="164" y="116" width="72" height="42" viewBox="164 116 72 42"><circle cx="124" cy="137" r="74" fill="#5a3823"/><circle cx="276" cy="137" r="44" fill="#5a3823"/></svg>
    ${hub(124)}${hub(276)}
  </svg>`;
}
