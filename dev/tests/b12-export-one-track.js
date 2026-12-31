#!/usr/bin/env node
/*
 * b12-export-one-track.js — 0.1034: одна дорожка при экспорте.
 *
 * Требование владельца: в песне при экспорте должна быть одна дорожка,
 * в ней — и табы, и аккорды (как в Ленте). Проверяем GP5 и MIDI:
 *  1. Синтезированный аккомпанемент + таб-квадрат → одна дорожка со
 *     стрелками боя и таб-нотами; MIDI — conductor + одна дорожка;
 *  2. Замьюченная главная гитара: GP5 — одна дорожка (семантика 0.1032),
 *     MIDI — аккорды больше не теряются (паритет 0.1034);
 *  3. Настоящая B-39-дорожка: хозяин слияния — она;
 *  4. Строй дорожки ≠ строй песни: слияния нет, табы — своей дорожкой.
 */
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const { readScore, notes } = require('./helpers/export-oracle');
const root = path.resolve(__dirname, '../..');
const errors = [];
const vc = new VirtualConsole(); vc.on('jsdomError', (e) => errors.push(e.message));
const dom = new JSDOM(fs.readFileSync(path.join(root, 'STRUCHORD.html'), 'utf8'), {
  runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://localhost/?view=editor', virtualConsole: vc,
  beforeParse(w) {
    w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
    w.HTMLCanvasElement.prototype.getContext = () => new Proxy({ measureText: () => ({ width: 10 }), createLinearGradient: () => ({ addColorStop() {} }) }, { get: (o, k) => k in o ? o[k] : () => {} });
    w.URL.createObjectURL = () => 'blob:one-track'; w.URL.revokeObjectURL = () => {};
    w.HTMLAnchorElement.prototype.click = () => {}; w.confirm = () => true;
  },
});
const w = dom.window, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(label, cond, detail = '') {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${label} ${detail}`);
  if (cond) pass++; else fail++;
}

async function main() {
  await sleep(250);
  const build = async (mutate) => {
    w.eval(`
      startNewSongFromHome(); addSection('Verse');
      var s = sections[0];
      s.squares[0].events = [{ chord: 'C', span: 4, timeSig: null, fingering: 'x,3,2,0,1,0' }];
      s.strumPattern = { mode: 'strum', subdivision: 2, steps: ['D','U','D','U','D','U','D','U'] };
      s.squares.push({ id: 9100, type: 'tab', beats: 4, repeat: 1, events: [],
        notes: [ {start:0,dur:1,string:5,fret:3}, {start:1,dur:1,string:4,fret:2}, {start:2,dur:2,string:3,fret:0} ] });
    `);
    if (mutate) w.eval(mutate);
    await sleep(150);
  };
  const gp5 = () => readScore(w.gpExportBytesGP5().bytes);
  const midiOns = () => {
    const m = require('midi-file').parseMidi(w.midiExportBytes().bytes);
    const evs = m.tracks.flatMap((tr, i) => { let at = 0; return tr.map((e) => { at += e.deltaTime; return { ...e, at, track: i }; }); });
    return { m, evs };
  };
  const brushCount = (score) => {
    let n = 0;
    for (const t of score.tracks) for (const bar of t.staves[0].bars) for (const v of bar.voices) for (const b of v.beats) if (b.pickStroke) n++;
    return n;
  };
  const mainId = 'StruChordTracks.state().tracks.find(function(t){ return t.id === StruChordTracks.state().mainTrackId; }).id';

  // 1. Синтезированный аккомпанемент + таб-квадрат.
  await build(null);
  let s = gp5();
  check('GP5: одна дорожка «Песня (аккорды)» — аккорды и табы вместе',
    s.tracks.length === 1 && s.tracks[0].name === 'Песня (аккорды)', s.tracks.map((t) => t.name).join(','));
  check('GP5: знаки медиатора аккомпанемента на месте (8)', brushCount(s) === 8, String(brushCount(s)));
  const chNames = s.tracks[0].staves[0].chords ? Array.from(s.tracks[0].staves[0].chords.values()).map((c) => c.name) : [];
  check('GP5: аккорд C подписан над своей ячейкой (0.1036)', chNames.join(',') === 'C', chNames.join(','));
  const all1 = notes(s);
  check('GP5: таб-ноты (3) — во втором такте той же дорожки',
    all1.filter((n) => n.bar === 1).length === 3, `bar1=${all1.filter((n) => n.bar === 1).length} total=${all1.length}`);
  let mm = midiOns();
  const ons1 = mm.evs.filter((e) => e.type === 'noteOn' && e.track === 1);
  check('MIDI: conductor + одна музыкальная дорожка с аккордами и табами',
    mm.m.tracks.length === 2 && ons1.length >= 43, `tracks=${mm.m.tracks.length} ons=${ons1.length}`);

  // 2. Замьюченная главная гитара (как «Зима» с бэкинг-треком).
  await build(`StruChordTracks.setMute(${mainId}, true);`);
  s = gp5();
  check('GP5 mute: одна дорожка — аккомпанемент и табы вместе',
    s.tracks.length === 1 && notes(s).length === 43 && brushCount(s) === 8,
    `tracks=${s.tracks.length} notes=${notes(s).length} brushes=${brushCount(s)}`);
  mm = midiOns();
  const ons2 = mm.evs.filter((e) => e.type === 'noteOn' && e.track === 1);
  check('MIDI mute: аккорды не теряются — одна дорожка с аккордами и табами (паритет с GP5 0.1032)',
    mm.m.tracks.length === 2 && ons2.length >= 43, `tracks=${mm.m.tracks.length} ons=${ons2.length}`);

  // 3. Настоящая B-39-дорожка (недефолтная громкость → hasTracks).
  await build(`StruChordTracks.setVolume(${mainId}, 80);`);
  s = gp5();
  check('GP5 B-39: одна дорожка трека с аккордами и табами',
    s.tracks.length === 1 && notes(s).length === 43,
    `tracks=${s.tracks.map((t) => t.name).join(',')} notes=${notes(s).length}`);
  mm = midiOns();
  const ons3 = mm.evs.filter((e) => e.type === 'noteOn' && e.track === 1);
  check('MIDI B-39: conductor + одна дорожка (без отдельной «Таб-вставки»)',
    mm.m.tracks.length === 2 && ons3.length >= 43, `tracks=${mm.m.tracks.length} ons=${ons3.length}`);

  // 4. Строй дорожки ≠ строй песни: слияния быть не должно.
  await build(`var m4 = StruChordTracks.state().tracks.find(function(t){ return t.id === StruChordTracks.state().mainTrackId; });
    StruChordTracks.setVolume(m4.id, 80); StruChordTracks.setTuning(m4.id, { id: 'dadgad', notes: null });`);
  s = gp5();
  check('GP5: разный строй — табы остаются отдельной дорожкой',
    s.tracks.length === 2, s.tracks.map((t) => t.name).join(','));
  mm = midiOns();
  check('MIDI: разный строй — отдельная таб-дорожка сохранена (3 трека с conductor)',
    mm.m.tracks.length === 3, String(mm.m.tracks.length));

  check('нет ошибок страницы', errors.length === 0, errors.join(' | '));
  console.log(`\nитого: ${pass} ok, ${fail} FAIL`);
  dom.window.close();
  process.exit(fail ? 1 : 0);
}
main().catch((e) => {
  console.error(e && e.stack || e);
  try { dom.window.close(); } catch (_) {}
  process.exit(1);
});
