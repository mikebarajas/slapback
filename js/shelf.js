/* ------------------------------------------------------------------ *
 *  THE SHELF
 *  Songs that are ready to go. This page opens itself a second time, as
 *  #shelf, in a tab of its own. That is the tab you plug in: it goes to
 *  YouTube when you pick a song, and its Back button brings the shelf back.
 *
 *  To add a song, copy a line. First the 11 characters after v= in its
 *  YouTube address, then the title, the artist and the year.
 *  Every link here goes to an upload by the band or its label.
 * ------------------------------------------------------------------ */

const SHELF = {
  rock: [
    ['O4irXQhgMqg', 'Paint It, Black', 'The Rolling Stones', 1966],
    ['WGoDaYjdfSg', 'Purple Haze', 'Jimi Hendrix Experience', 1967],
    ['KWKXNoKgLQU', 'Sunshine of Your Love', 'Cream', 1967],
    ['TLV4_xaYynY', 'All Along the Watchtower', 'Jimi Hendrix Experience', 1968],
    ['ZWijx_AgPiA', 'Fortunate Son', 'Creedence Clearwater Revival', 1969],
    ['HQmmM_qwG4k', 'Whole Lotta Love', 'Led Zeppelin', 1969],
    ['RlNhD0oS5pk', 'Immigrant Song', 'Led Zeppelin, live', 1970],
    ['QRTNm6GLJYI', "Baba O'Riley", 'The Who', 1971],
    ['UDfAdHBtK_Q', "Won't Get Fooled Again", 'The Who, live', 1971],
    ['LBoHGatV5aQ', 'Highway Star', 'Deep Purple', 1972],
    ['Q2FzZSBD5LE', 'Smoke on the Water', 'Deep Purple', 1972],
    ['89dGC8de0CA', 'Dream On', 'Aerosmith', 1973],
    ['CqnU_sJ8V-E', 'Free Bird', 'Lynyrd Skynyrd', 1973],
    ['fJ9rUzIMcZQ', 'Bohemian Rhapsody', 'Queen', 1975],
    ['82cJgPXU-ik', 'Sweet Emotion', 'Aerosmith', 1975],
    ['2X_2IdybTV0', 'Carry On Wayward Son', 'Kansas', 1976],
    ['Dy4HA3vUv2c', "(Don't Fear) The Reaper", 'Blue Öyster Cult', 1976],
    ['BciS5krYL80', 'Hotel California', 'Eagles', 1976],
    ['t4QK8RxCAwo', 'More Than a Feeling', 'Boston', 1976],
    ['wIE5wwvicew', 'The Boys Are Back in Town', 'Thin Lizzy', 1976],
    ['PeMvMNpvB5M', 'Barracuda', 'Heart', 1977],
    ['I_2D8Eo15wE', 'Black Betty', 'Ram Jam', 1977],
    ['h0ffIJ7ZO4U', 'Sultans of Swing', 'Dire Straits', 1978],
    ['pAgnJDJN4VA', 'Back in Black', 'AC/DC', 1980],
    ['SGyOaCXr8Lw', 'Start Me Up', 'The Rolling Stones', 1981],
    ['auLBLk4ibAk', 'Tom Sawyer', 'Rush', 1981],
    ['LatorN4P9aA', 'Separate Ways', 'Journey', 1983],
    ['7wRHBLwpASw', 'Sharp Dressed Man', 'ZZ Top', 1983],
    ['6M4_Ommfvv0', 'Hot for Teacher', 'Van Halen', 1984],
    ['fuKDBPw8wQA', 'Panama', 'Van Halen', 1984],
    ['UCxgbOBVSfM', 'Rock You Like a Hurricane', 'Scorpions', 1984],
    ['1w7OgIMMRc4', "Sweet Child O' Mine", "Guns N' Roses", 1987],
    ['o1tj2zJ2Wvg', 'Welcome to the Jungle', "Guns N' Roses", 1987],
    ['7xxgRUyzgs0', 'Cult of Personality', 'Living Colour', 1988],
    ['hFDcoX7s6rE', 'I Want It All', 'Queen', 1989],
    ['v2AC41dglnM', 'Thunderstruck', 'AC/DC', 1990],
  ],
  metal: [
    ['0qanF-91aJo', 'Paranoid', 'Black Sabbath', 1970],
    ['K3b6SGoN6dA', 'War Pigs', 'Black Sabbath, live', 1970],
    ['3mbvWn1EY6g', 'Ace of Spades', 'Motörhead', 1980],
    ['L397TWLwrUU', 'Breaking the Law', 'Judas Priest', 1980],
    ['tMDFv5m18Pw', 'Crazy Train', 'Ozzy Osbourne', 1980],
    ['86URGgqONvA', 'Run to the Hills', 'Iron Maiden', 1982],
    ['2lvs2FzF64o', 'Holy Diver', 'Dio', 1983],
    ['X4bgXH3sJ2Q', 'The Trooper', 'Iron Maiden', 1983],
    ['E0ozmU9cJDg', 'Master of Puppets', 'Metallica', 1986],
    ['cbyswHABG3Q', 'Raining Blood', 'Slayer, live', 1986],
    ['WM8bTdBs-cw', 'One', 'Metallica', 1988],
    ['CmXWkMlKFkI', 'Kickstart My Heart', 'Mötley Crüe', 1989],
    ['i97OkCXwotE', 'Cowboys from Hell', 'Pantera', 1990],
    ['rUGIocJK9Tc', 'Hangar 18', 'Megadeth', 1990],
    ['9d4ui9q7eDM', 'Holy Wars... The Punishment Due', 'Megadeth', 1990],
    ['TAqZb52sgpU', 'Man in the Box', 'Alice in Chains', 1990],
    ['nM__lPTWThU', 'Painkiller', 'Judas Priest', 1990],
    ['CD-E-LDc384', 'Enter Sandman', 'Metallica', 1991],
    ['bWXazVhlyxQ', 'Killing in the Name', 'Rage Against the Machine', 1992],
    ['mipc-JxrhRk', 'Pull Me Under', 'Dream Theater', 1992],
    ['vfpgpf6QVnI', 'Symphony of Destruction', 'Megadeth', 1992],
    ['AkFqg5wAuFk', 'Walk', 'Pantera', 1992],
    ['F_6IjeprfEs', 'Roots Bloody Roots', 'Sepultura', 1996],
    ['CSvFpBOe8eY', 'Chop Suey!', 'System of a Down', 2001],
    ['MM62wjLrgmA', 'Schism', 'Tool', 2001],
    ['iywaBOMvYLI', 'Toxicity', 'System of a Down', 2001],
    ['qw2LU1yS7aw', 'Before I Forget', 'Slipknot', 2004],
    ['TsdIO8RHMTc', 'Blood and Thunder', 'Mastodon', 2004],
    ['6fVE8kSM43I', 'Duality', 'Slipknot', 2004],
    ['HL9kaJZw8iw', 'Laid to Rest', 'Lamb of God', 2004],
    ['IHS3qJdxefY', 'Bat Country', 'Avenged Sevenfold', 2005],
    ['0jgrCKhxE1s', 'Through the Fire and Flames', 'DragonForce', 2006],
    ['qc98u-eGzlc', 'Bleed', 'Meshuggah', 2008],
    ['iVvXB-Vwnco', 'Silvera', 'Gojira', 2016],
    ['VqoyKzgkqR4', 'Square Hammer', 'Ghost', 2016],
    ['FNdC_3LR2AI', 'Stranded', 'Gojira', 2016],
  ],
};

/* A song, wherever it is mentioned: { id, title, artist, year, rack }, or { q } for a search, or { shuffle: [ids] }. */
const SONGS = Object.entries(SHELF).flatMap(([rack, list]) => list.map(([id, title, artist, year]) => ({ id, title, artist, year, rack })));

function videoId(q) {
  const m = q.match(/(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts|live|v)\/)([\w-]{11})/);
  return m ? m[1] : /^[\w-]{11}$/.test(q) && /[A-Z0-9_-]/.test(q) ? q : null;
}
function addressOf(song) {
  if (song.id) return 'https://www.youtube.com/watch?v=' + song.id;
  if (song.shuffle) return 'https://www.youtube.com/watch_videos?video_ids=' + song.shuffle.join(',');
  return song.q ? 'https://www.youtube.com/results?search_query=' + encodeURIComponent(song.q) : 'https://www.youtube.com/';
}

/* The game's tab and the shelf's tab talk over this. If they cannot, everything still works by hand. */
let wire = null;
try { wire = new BroadcastChannel('slapback'); } catch { /* no wire */ }
const tell = m => { try { wire?.postMessage(m); } catch { /* no wire */ } };

const ON_SHELF = location.hash === '#shelf' && window.self === window.top;

/* A page cannot ask which tab it was given to listen to. So while a song waits, its tab hums one of
   these notes, far too faint and high to notice, and the game knows the tab when it hears it. */
const HUM = Array.from({ length: 12 }, (_, i) => 14000 + 200 * i), HUM_LEVEL = 2e-4;

/* Which of those notes is this block of sound, if it is nothing else? */
function humIn(x, sampleRate) {
  let all = 0;
  for (let i = 0; i < x.length; i++) all += x[i] * x[i];
  if (!all || all / x.length > 1e-6) return -1;
  for (let h = 0; h < HUM.length; h++) {
    const k = 2 * Math.cos(2 * Math.PI * HUM[h] / sampleRate);
    let a = 0, b = 0;
    for (let i = 0; i < x.length; i++) { const c = x[i] + k * a - b; b = a; a = c; }
    if (2 * (a * a + b * b - k * a * b) / x.length > .6 * all) return h;
  }
  return -1;
}

/* Runs instead of the game when this page is opened as #shelf. Where a page cannot hear other tabs, on a phone
   for one, the game opens it over itself with `browse` set, and then it is only a list of links. */
let browsing = false;
function openShelf(browse) {
  if (browse && $('rock').children.length) { browsing = true; $('shelf').hidden = false; return; }
  const games = new Map();      // the game tabs we have heard from, normally one
  let cued = null;              // the song waiting for the plug

  // A name for this tab that survives the trip to YouTube and back.
  let tab = String(Math.random()).slice(2);
  if (!browse) try { tab = sessionStorage.getItem('slapback tab') || tab; sessionStorage.setItem('slapback tab', tab); } catch { /* then every visit is a new tab */ }
  const hum = +tab.slice(-6) % HUM.length;
  const say = (state, song) => tell({ from: 'shelf', tab, hum, state, song });

  $('shelf').hidden = false;
  echo($('shelfname'));
  if (browse) { browsing = true; $('shelf').classList.add('browse'); }
  else { document.title = 'Slapback shelf'; document.body.classList.add('shelving'); $('title').hidden = true; }

  /* ---- the tapes ---- */

  const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9 ]+/g, '');
  const DECADE = { 196: '--pink', 197: '--gold', 198: '--cherry', 199: '--sea', 200: '--bone', 201: '--pink' };
  const tapes = SONGS.map(song => {
    const li = document.createElement('li'), a = document.createElement('a');
    a.href = addressOf(song);
    a.innerHTML = '<b></b><span></span><em></em><i></i>';
    const [title, artist, best, year] = a.children;
    title.textContent = song.title; artist.textContent = song.artist; year.textContent = song.year;
    a.style.setProperty('--c', `var(${DECADE[song.year / 10 | 0] || '--sea'})`);
    if (browse) { if (window.self === window.top) { a.target = '_blank'; a.rel = 'noopener'; } }
    else a.onclick = e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); pick(song); };
    li.append(a); $(song.rack).append(li);
    return { song, li, a, best, words: plain(song.title + ' ' + song.artist + ' ' + song.year) };
  });
  const scores = () => { for (const t of tapes) { const v = prefs.best['tab:' + t.song.id + '|' + prefs.level]; t.best.textContent = v ? v.toLocaleString() : ''; t.best.title = v ? 'Your best on ' + LEVELS[prefs.level].name : ''; } };

  /* ---- picking one ---- */

  let voice = null;
  function humming(on) {
    if (on && !voice) try {
      voice = new AudioContext();
      const o = voice.createOscillator(), g = voice.createGain();
      o.frequency.value = HUM[hum]; g.gain.value = HUM_LEVEL;
      o.connect(g).connect(voice.destination); o.start();
    } catch { voice = null; }
    else if (!on && voice) { voice.close(); voice = null; }
  }
  function pick(song) { games.size ? cue(song) : leave(song); }
  function cue(song) {
    cued = song;
    humming(true);
    say('cued', song);
    document.title = 'Slapback shelf' + (song.title ? ': ' + song.title : '');
    $('tapeart').innerHTML = cassette(song);
    $('cue').hidden = false;
    $('uncue').focus({ preventScroll: true });
    scrollLock(true);
  }
  function uncue() {
    cued = null; humming(false); $('cue').hidden = true; document.title = 'Slapback shelf'; scrollLock(false);
    say('open');
  }
  const scrollLock = on => { document.documentElement.style.overflow = on ? 'hidden' : ''; };
  let going = false;
  function leave(song) {
    if (going) return;
    going = true;
    humming(false);
    say('gone', song);
    $('cue').classList.add('rolling');
    setTimeout(() => { location.href = addressOf(song); }, 350);         // time for the message to get out, and the reels to turn
  }
  $('uncue').onclick = uncue;
  $('uncued').onclick = () => leave(cued);
  $('shuffle').onclick = () => {
    const ids = SONGS.map(s => s.id);
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [ids[i], ids[j]] = [ids[j], ids[i]]; }
    pick({ shuffle: ids.slice(0, 50), title: 'Shuffle', artist: 'Both racks, no particular order' });       // YouTube takes 50 at a time
  };

  /* ---- the finder: filters as you type, and takes any link ---- */

  const find = $('find'), leaveIt = () => { browsing = false; $('shelf').hidden = true; };
  const given = () => { const q = find.value.trim(), id = videoId(q); return id ? SONGS.find(s => s.id === id) || { id, title: '', artist: '' } : { q }; };
  function sift() {
    const q = find.value.trim(), id = videoId(q), w = plain(q).split(' ').filter(Boolean);
    let n = 0;
    for (const t of tapes) { const on = !!id || w.every(k => t.words.includes(k)); t.li.hidden = !on; if (on) n++; }
    for (const r in SHELF) $(r).parentNode.classList.toggle('bare', !tapes.some(t => t.song.rack === r && !t.li.hidden));
    $('fetch').textContent = browse ? 'Back to the game' : !q ? 'Open YouTube' : id ? 'Play this link' : 'Search YouTube';
    $('nomatch').hidden = n > 0;
    return id ? 0 : n;
  }
  find.oninput = sift;
  if (browse) {
    find.placeholder = 'Find a song'; find.setAttribute('aria-label', 'Find a song');
    $('nomatch').textContent = 'That one is not on the shelf.';
    $('plugnote').textContent = `These are ready to play ${window.self === window.top ? 'when you open this page in Chrome or Edge on a computer' : 'in the desktop copy of Slapback'}. From here, each one opens on YouTube.`;
    $('shelftools').hidden = true;
    $('fetch').onclick = leaveIt; $('finder').onsubmit = e => { e.preventDefault(); find.blur(); };
    addEventListener('keydown', e => { if (e.key === 'Escape' && browsing) leaveIt(); });
    return sift();
  }
  $('fetch').onclick = () => { const s = given(); s.id ? pick(s) : leave(s); };      // a search needs you there, so there is nothing to wait for
  $('finder').onsubmit = e => {
    e.preventDefault();
    const first = find.value.trim() && sift() ? tapes.find(t => !t.li.hidden) : null;
    first ? pick(first.song) : $('fetch').click();
  };
  addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (cued) uncue(); else { find.value = ''; sift(); find.focus(); }
  });

  /* ---- staying in step with the game ---- */

  levelPicker($('shelflevels'), 'sl', v => { prefs.level = v; scores(); tell({ from: 'shelf', tab, level: v }); });
  function paint() {
    const all = [...games.values()], near = all.length > 0, plugged = all.some(m => m.live && (m.plug === tab || !m.plug));
    $('plugnote').textContent = plugged ? `Plugged in. Pick a song, then switch back to the Slapback tab. You have ${DELAY} seconds.`
      : near ? 'Pick a song. It waits until this tab is plugged in, so you catch the first note.'
        : 'Pick a song to open it on YouTube. To play along, open Slapback in another tab and plug this one in.';
    $('plugnote').classList.toggle('on', plugged);
    $('shelflevels').hidden = !near;
    const r = $('sl-' + prefs.level); if (r) r.checked = true;
    scores();
  }
  if (wire) wire.onmessage = ({ data: m }) => {
    if (m.from !== 'game') return;
    const known = games.has(m.me);
    m.bye ? games.delete(m.me) : games.set(m.me, m);
    if (LEVELS[m.level]) prefs.level = m.level;
    if (cued && m.heard === tab) return leave(cued);
    if (!known && !m.bye) say(cued ? 'cued' : 'open', cued);          // a new game tab: tell it where we are
    paint();
  };
  addEventListener('storage', e => { if (e.key === 'slapback') { recall(); scores(); } });
  // From a website, Back can bring this page up exactly as it was left: halfway out of the door. So tidy up.
  addEventListener('pageshow', e => { if (!e.persisted) return; going = false; games.clear(); $('cue').classList.remove('rolling'); recall(); uncue(); paint(); });
  sift(); paint();
  say('open');
  find.focus({ preventScroll: true });
}

/* A cassette with the song written on it. */
function cassette(song) {
  const metal = song.rack === 'metal', t = song.title || 'Your link', a = song.artist || 'Whatever it turns out to be';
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
    <clipPath id="onlabel"><rect x="27" y="98" width="346" height="78"/></clipPath>
    <g clip-path="url(#onlabel)">${['#ec4a2f', '#f7a420', '#fbeecb', '#37bfae', '#f087bd'].map((c, i) => `<rect x="27" y="${98 + i * 15.6}" width="346" height="16" fill="${c}"/>`).join('')}</g>
    <rect x="88" y="104" width="224" height="66" rx="33" fill="${shell}"/>
    <clipPath id="window"><rect x="164" y="116" width="72" height="42" rx="4"/></clipPath>
    <rect x="164" y="116" width="72" height="42" rx="4" fill="#0b0a09"/>
    <g clip-path="url(#window)"><circle cx="124" cy="137" r="74" fill="#5a3823"/><circle cx="276" cy="137" r="44" fill="#5a3823"/></g>
    ${hub(124)}${hub(276)}
  </svg>`;
}
