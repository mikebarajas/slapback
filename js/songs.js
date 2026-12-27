/* ------------------------------------------------------------------ *
 *  THE SONGS
 *  Everything here was put out by the people who made it, under a
 *  license that lets a free game play it. The files stream from the
 *  Internet Archive (archive.org) and nothing is stored on this site.
 *
 *  To add a song:
 *    1. Its record goes in RECORDS: the archive.org name of the item, the
 *       record's title, who made it, and the end of its license address on
 *       creativecommons.org.
 *    2. The song goes in ROCK or METAL: record, file name, title, length in
 *       seconds, and the artist if the record has several.
 *
 *  Two rules for picking. Leave out licenses with "nd" in them, because
 *  moving pictures set to music count as a new work. And many of these say
 *  "nc", so keep the site free and without ads, or take those off first.
 * ------------------------------------------------------------------ */

const RECORDS = {
  slip:      ['nine_inch_nails_the_slip', 'The Slip', 'Nine Inch Nails', 'by-nc-sa/3.0/us'],
  ghosts:    ['nineinchnails_ghosts_I_IV', 'Ghosts I to IV', 'Nine Inch Nails', 'by-nc-sa/3.0/us'],
  wired:     ['samplingplustracks', 'The WIRED CD', 'Spoon and Paul Westerberg', 'sampling+/1.0'],
  wiredNC:   ['nc-samplingplus', 'The WIRED CD', 'Beastie Boys, Chuck D and My Morning Jacket', 'nc-sampling+/1.0'],
  wiredAll:  ['The_WIRED_CD_Rip_Sample_Mash_Share-2769', 'The WIRED CD', 'Le Tigre', 'nc-sampling+/1.0'],
  joco:      ['JocoLooksBack', 'JoCo Looks Back', 'Jonathan Coulton', 'by-nc/3.0/us'],
  heart:     ['ArtificialHeart', 'Artificial Heart', 'Jonathan Coulton', 'by-nc/3.0'],
  outOfIt:   ['Out_Of_It-3406', 'Out of It', 'Brad Sucks', 'by-sa/3.0'],
  mess:      ['jamendo-117853', "Guess Who's a Mess", 'Brad Sucks', 'by-nc-sa/3.0'],
  freeMusic: ['50FootWaveFreeMusic', 'Free Music', '50 Foot Wave', 'by-nc-sa/2.5'],
  crown:     ['jamendo-130778', 'The Ignorant Crown', 'Muldjord', 'by-sa/3.0'],
  reign:     ['SeveredFifth_DeniedByReign', 'Denied by Reign', 'Severed Fifth', 'by-sa/3.0/us'],
  free2:     ['Free_Software_Song-10761', 'Free Software Song 2', 'Jono Bacon', 'by-sa/3.0'],
  eurotrip:  ['jamendo-114689', 'Eurotrip', 'Daniel Bautista', 'by-sa/3.0'],
  untamed:   ['jamendo-172260', 'Untamed Symphonies', 'Daniel Bautista', 'by-sa/3.0'],
  pink:      ['ThePinkAlbum', 'The Pink Album', 'Daniel Bautista', 'by/3.0'],
  incompetech: ['KevinMacLeod_2019-04_Discography', 'incompetech.com', 'Kevin MacLeod', 'by/4.0'],
};

const SHELF = {
  rock: [
    ['slip', '04_discipline.mp3', 'Discipline', 259],
    ['wiredNC', 'TheBeastieBoysNowGetBusy.mp3', 'Now Get Busy', 146, 'Beastie Boys'],
    ['wiredNC', 'MyMorningJacketOneBigHoliday.mp3', 'One Big Holiday', 322, 'My Morning Jacket'],
    ['joco', '01CodeMonkey.mp3', 'Code Monkey', 191],
    ['slip', '02_1000000.mp3', '1,000,000', 236],
    ['wired', 'SpoonRevenge.mp3', 'Revenge!', 148, 'Spoon'],
    ['joco', '19ReYourBrains.mp3', 'Re: Your Brains', 272],
    ['slip', '03_letting_you.mp3', 'Letting You', 230],
    ['wiredAll', 'Le_Tigre_-_09_-_Fake_French.mp3', 'Fake French', 173, 'Le Tigre'],
    ['freeMusic', '01Hot_Pink_Distorted.mp3', 'Hot Pink, Distorted', 214],
    ['slip', '05_echoplex.mp3', 'Echoplex', 285],
    ['joco', '10SkullcrusherMountain.mp3', 'Skullcrusher Mountain', 260],
    ['wired', 'PaulWesterbergLookingUpInHeaven.mp3', 'Looking Up in Heaven', 192, 'Paul Westerberg'],
    ['outOfIt', 'Brad_Sucks_-_07_-_Total_Breakdown.mp3', 'Total Breakdown', 139],
    ['ghosts', '14_Ghosts_II.mp3', '14 Ghosts II', 186],
    ['heart', '11GoodMorningTucson.mp3', 'Good Morning Tucson', 148],
    ['incompetech', 'Kevin MacLeod/Take the Lead/Kevin MacLeod - 06 - Eighties Action.mp3', 'Eighties Action', 171],
    ['joco', '20TheFutureSoon.mp3', 'The Future Soon', 230],
    ['mess', '01-1001519-Brad Sucks-In Your Face.mp3', 'In Your Face', 201],
    ['slip', '10_demon_seed.mp3', 'Demon Seed', 299],
    ['ghosts', '34_Ghosts_IV.mp3', '34 Ghosts IV', 352],
  ],
  metal: [
    ['crown', '01-1096660-Muldjord-All Hail Metal.mp3', 'All Hail Metal', 237],
    ['pink', 'Daniel Bautista - The Pink Album - 10 Dies Irae (Verdi).mp3', 'Dies Irae (Verdi)', 134],
    ['reign', 'severedfifth-deniedbyreign-takethetest.mp3', 'Take the Test', 181],
    ['free2', 'Jono_Bacon_-_01_-_Free_Software_Song_2.mp3', 'Free Software Song 2', 198],
    ['eurotrip', '07-973976-Daniel Bautista-Caprice No. 24 _Paganini_.mp3', 'Caprice No. 24 (Paganini)', 161],
    ['crown', '02-1096657-Muldjord-Let It RIP.mp3', 'Let It RIP', 216],
    ['wiredNC', 'ChuckDWithFineArtsMilitiaNoMeaningNo.mp3', 'No Meaning No', 193, 'Chuck D with Fine Arts Militia'],
    ['incompetech', 'Kevin MacLeod/Royalty Free/Kevin MacLeod - 00 - Hall of the Mountain King.mp3', 'Hall of the Mountain King', 153],
    ['reign', 'severedfifth-deniedbyreign-kickback.mp3', 'Kick Back', 247],
    ['untamed', '09-1493151-Daniel Bautista-From The New World _Dvorak_.mp3', 'From the New World (Dvořák)', 107],
    ['crown', '04-1096659-Muldjord-Meat Golem.mp3', 'Meat Golem', 246],
    ['ghosts', '31_Ghosts_IV.mp3', '31 Ghosts IV', 146],
    ['incompetech', 'Kevin MacLeod/Royalty Free/Kevin MacLeod - 00 - Metalmania.mp3', 'Metalmania', 190],
    ['reign', 'severedfifth-deniedbyreign-dollarplague.mp3', 'Dollar Plague', 239],
    ['pink', 'Daniel Bautista - The Pink Album - 07 So Metal It Hurts.mp3', 'So Metal It Hurts', 281],
    ['crown', '08-1096663-Muldjord-A Sweaty Nightmare.mp3', 'A Sweaty Nightmare', 219],
    ['incompetech', 'Kevin MacLeod/Final Battle/Kevin MacLeod - 03 - Ready Aim Fire.mp3', 'Ready Aim Fire', 217],
  ],
};

/* The same songs as objects, which is how the rest of the game knows them. */
const SONGS = Object.entries(SHELF).flatMap(([rack, list]) => list.map(([record, file, title, secs, artist]) => ({
  id: record + '/' + file, rack, record, item: RECORDS[record][0], file, title, secs, artist: artist || RECORDS[record][2],
})));

const licenseUrl = code => 'https://creativecommons.org/licenses/' + code + '/';
/* 'by-nc-sa/3.0/us' in words. */
function licenseName(code) {
  const [kind, version] = code.split('/'), words = { by: 'Attribution', nc: 'NonCommercial', sa: 'ShareAlike', 'sampling+': 'Sampling Plus' };
  return kind.split('-').map(w => words[w]).join(' ') + ' ' + version;
}
