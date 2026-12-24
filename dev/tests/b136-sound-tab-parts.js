#!/usr/bin/env node
/* B-136 (0.912): звук (звон боя, стыки, строй/капо табов, партии, Stop/Pause, pad) и скрытие входов в «Партии»
 * при сохранении модели/звука партий, Escape и переносов таб-вставки.
 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.join(__dirname, '..', '..');
let html = fs.readFileSync(path.join(ROOT, 'STRUCHORD.html'), 'utf8');
const rawHtml = html;
for (const f of ['keyboard-audio.js', 'keyboard-accompaniment.js']) {
  const tag = `<script src="./${f}"></script>`;
  if (html.includes(tag)) html = html.replace(tag, () => `<script>${fs.readFileSync(path.join(ROOT, f), 'utf8')}</script>`);
}

const domErrors = [];
const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', (error) => {
  if (!/Could not parse CSS|Not implemented/.test(error.message)) domErrors.push(String(error));
});

const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'https://localhost/',
  virtualConsole,
  beforeParse(win) {
    win.TextDecoder = global.TextDecoder;
    win.TextEncoder = global.TextEncoder;
    win.requestAnimationFrame = (cb) => setTimeout(cb, 0);
    win.cancelAnimationFrame = (id) => clearTimeout(id);
    win.HTMLCanvasElement.prototype.getContext = () => ({
      font: '', measureText: () => ({ width: 10 }),
      clearRect() {}, beginPath() {}, arc() {}, fill() {}, stroke() {}, moveTo() {},
      lineTo() {}, closePath() {}, save() {}, restore() {}, translate() {}, rotate() {},
      fillText() {}, strokeText() {}, setTransform() {}, scale() {},
      createLinearGradient: () => ({ addColorStop() {} }),
    });
    win.URL.createObjectURL = () => 'blob:b136-sound';
    win.URL.revokeObjectURL = () => {};
    win.HTMLAnchorElement.prototype.click = function () {};
    win.scrollTo = () => {};
  },
});
const w = dom.window;

function audioParam() {
  return {
    value: 0,
    setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {},
    cancelScheduledValues() {}, setTargetAtTime() {}, setValueCurveAtTime() {},
  };
}
function audioNode() {
  const n = {
    __stops: [], __started: 0,
    connect() {}, disconnect() {},
    start() { n.__started += 1; },
    stop(t) { n.__stops.push(t === undefined ? null : t); },
    gain: audioParam(), frequency: audioParam(), Q: audioParam(), pan: audioParam(),
    detune: audioParam(), playbackRate: audioParam(),
    threshold: audioParam(), knee: audioParam(), ratio: audioParam(),
    attack: audioParam(), release: audioParam(),
    type: '', buffer: null, loop: false, loopStart: 0, loopEnd: 0, curve: null, oversample: '', onended: null,
  };
  return n;
}
const contexts = [];
w.AudioContext = w.webkitAudioContext = function () {
  const ctx = {
    currentTime: 0, state: 'running', sampleRate: 44100, destination: audioNode(),
    resume() {}, suspend() {}, close() {},
    __srcs: [], __oscs: [],
    createGain: audioNode, createConvolver: audioNode, createBiquadFilter: audioNode,
    createStereoPanner: audioNode, createDynamicsCompressor: audioNode,
    createWaveShaper: () => audioNode(),
    createOscillator: function () { const n = audioNode(); ctx.__oscs.push(n); return n; },
    createBufferSource: function () { const n = audioNode(); ctx.__srcs.push(n); return n; },
    createBuffer: (channels, length, rate) => ({
      length, numberOfChannels: channels, duration: length / (rate || 44100),
      getChannelData: () => new Float32Array(length),
    }),
  };
  contexts.push(ctx);
  return ctx;
};

let pass = 0;
let fail = 0;
function check(name, condition, detail) {
  if (condition) { pass++; console.log('ok   ' + name); }
  else { fail++; console.error('FAIL ' + name + (detail === undefined ? '' : ' — ' + String(detail).slice(0, 500))); }
}
function wait(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
async function waitFor(test, label, timeout = 10000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const r = test();
    if (r) return r;
    await wait(25);
  }
  throw new Error('Timed out waiting for ' + label);
}
const j = (code) => JSON.parse(w.eval('JSON.stringify(' + code + ')'));

(async () => {
  await waitFor(() => w.document.readyState === 'complete', 'app load');
  await wait(120);

  // --- Статика, ограничения B-130/B-136 ---
  check('version 0.913 in devPanelTrigger and struchord-v913 cache',
    w.document.getElementById('devPanelTrigger').textContent.includes('ver 0.913') &&
    fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').includes("struchord-v913"));
  check('exactly two player seam damps use onlyStrum=true (main track and extra track)',
    (rawHtml.match(/dampRingingVoicesAt\(ctx, evStart, 0\.04, (?:mainTrack\.id|track\.id), true\)/g) || []).length === 2);
  check('B-130 player/preview mix ratios and preview literal 1.4 are untouched',
    rawHtml.includes('const strokeDur = STRUM_RING_SECONDS;') &&
    rawHtml.includes('strumChordDirectional(ctx, shape, chord, key, t, strokeDur, softMix ? 0.22 : 0.34') &&
    rawHtml.includes('const pickGain = softMix ? 0.24 : 0.42;') &&
    rawHtml.includes('strumChord(ctx, shape, c, key, st, STRUM_RING_SECONDS, 0.18);') &&
    rawHtml.includes('strumChordDirectional(ctx, shape, chordName, key, t, 1.4, 0.34'));

  // --- Песня с гитарной партией ---
  const seedSong = {
    schemaVersion: 9, metadata: { artist: 'B-136', title: 'Звук и партии' },
    bpm: 120, globalKey: 'C', keyMode: 'manual', globalTimeSig: '4/4',
    tuning: 'e-std', tuningNotes: null, notes: '',
    sections: [{ id: 1, type: 'Verse', customName: null, key: null, shift: null, timeSig: null, bpm: null, repeat: 1, strumPattern: null,
      squares: [
        { id: 11, repeat: 1, customBeats: null, events: [{ chord: 'Am', span: 2, timeSig: null, strumPattern: null }, { chord: 'C', span: 2, timeSig: null, strumPattern: null }] },
      ] }],
    parts: [{
      id: 7, name: 'Мелодия Drop D', instrument: 'guitar', tuning: 'drop-d', capo: 2, visible: true,
      rolls: { '1': [{ start: 0, dur: 1, string: 5, fret: 3 }, { start: 1, dur: 1, string: 0, fret: 0 }] },
    }],
    nextId: 500,
  };
  w.localStorage.setItem('struchord_songs', JSON.stringify([seedSong]));
  w.loadSong(0);
  await wait(120);
  const modelBefore = w.eval('JSON.stringify({parts: songParts.map(function(p){ return {id:p.id, name:p.name, instrument:p.instrument, tuning:p.tuning, capo:p.capo, rolls:p.rolls}; }), sectionsCount: sections.length})');

  // --- 1. Звон боя STRUM_RING_SECONDS и isStrum ---
  w.eval(`(function(){
    window.__pluckCalls = [];
    window.__origPluckB136 = pluckString;
    pluckString = function(ctx, opts) {
      window.__pluckCalls.push({ d: opts.duration, g: opts.gain, isStrum: !!opts.isStrum, freq: opts.freq });
      return window.__origPluckB136.apply(this, arguments);
    };
  })()`);
  w.eval('stopAllAudio(); window.__pluckCalls = []; playChordScheduled("Am", getAudioContext().currentTime + 0.05, 0.4, {key:"C"});');
  const chordDurations = j('window.__pluckCalls');
  check('STRUM_RING_SECONDS === 1.4', w.eval('STRUM_RING_SECONDS') === 1.4);
  check('playChordScheduled strums all strings for STRUM_RING_SECONDS with isStrum=true',
    chordDurations.length > 0 && chordDurations.every((c) => c.d === 1.4 && c.isStrum === true), JSON.stringify(chordDurations));

  w.eval(`(function(){
    stopAllAudio(); window.__pluckCalls = [];
    schedulePatternForEvent('Am', getAudioContext().currentTime + 0.05, 0.5, {key:'C'},
      { mode: 'strum', subdivision: 2, steps: ['D'] }, 120, '4/4', sections[0].squares[0], 0, 1, true, sections[0],
      { audio: true, visuals: false, softPlayerMix: true });
  })()`);
  const patternCalls = j('window.__pluckCalls');
  check('player pattern step D plays with STRUM_RING_SECONDS and isStrum=true',
    patternCalls.length > 0 && patternCalls.every((c) => c.d === 1.4 && c.isStrum === true), JSON.stringify(patternCalls));

  // Restore original pluckString for real ringingVoices tests
  w.eval('pluckString = window.__origPluckB136;');

  // --- 2. Мягкое глушение на стыке только боя своей дорожки ---
  const dampResult = w.eval(`(function(){
    var ctx = getAudioContext();
    stopAllAudio();
    b39WithGuitarGain(1, function(){ pluckString(ctx, {freq:220, startTime:0, duration:3, gain:0.4, isStrum:true, instrument:'guitar'}); }, 101);
    b39WithGuitarGain(1, function(){ pluckString(ctx, {freq:330, startTime:0, duration:3, gain:0.4, instrument:'guitar'}); }, 101);
    b39WithGuitarGain(1, function(){ pluckString(ctx, {freq:440, startTime:0, duration:3, gain:0.4, isStrum:true, instrument:'guitar'}); }, 202);
    // Нота партии (trackId null) через планировщик партий:
    schedulePartsForEvent(ctx, sections[0], sections[0].squares[0], 0, 0, 1);
    // Таб-нота вставки через playTabNotesAt:
    var tabSq = { id: 771, type: 'tab', beats: 4, notes: [{ start: 0, dur: 1, string: 1, fret: 2 }], events: [] };
    sections[0].squares.push(tabSq);
    playTabNotesAt(tabSq, 0, 120, '4/4', sections[0], null, 0, null);
    sections[0].squares.pop();

    var before = ringingVoices.map(function(v){ return { tid: v.trackId, strum: !!v.isStrum, n: v.src.__stops.length }; });
    dampRingingVoicesAt(ctx, 0.05, 0.04, 101, true);
    var afterSeam = ringingVoices.map(function(v){ return { tid: v.trackId, strum: !!v.isStrum, n: v.src.__stops.length }; });
    // 4-аргументный вызов (старый режим по trackId) гасит и перебор этой дорожки:
    dampRingingVoicesAt(ctx, 0.06, 0.04, 101);
    var afterTrackDamp = ringingVoices.map(function(v){ return { tid: v.trackId, strum: !!v.isStrum, n: v.src.__stops.length }; });
    // X без trackId (2 аргумента) гасит все звучащие дорожки:
    dampRingingVoicesAt(ctx, 0.07);
    var afterX = ringingVoices.map(function(v){ return v.src.__stops.length; });
    stopAllAudio();
    return { before: before, afterSeam: afterSeam, afterTrackDamp: afterTrackDamp, afterX: afterX };
  })()`);
  // После демпфирования decayEnd меняется, но сам массив голосов остаётся (фильтр только >400) — проверяем по позициям/полям
  {
    const b = dampResult.before;
    const s = dampResult.afterSeam;
    const td = dampResult.afterTrackDamp;
    const x = dampResult.afterX;
    const strum101 = b.findIndex((v, i) => v.tid === 101 && v.strum);
    const pick101 = b.findIndex((v) => v.tid === 101 && !v.strum);
    const strum202 = b.findIndex((v, i) => v.tid === 202 && v.strum);
    check('ringingVoices holds voices of both tracks plus tab/part notes', b.length >= 4 && strum101 >= 0 && pick101 >= 0 && strum202 >= 0,
      JSON.stringify(b));
    check('seam damp (onlyStrum=true) stops ONLY strum of own track',
      s[strum101] && s[strum101].n > b[strum101].n &&
      s[pick101] && s[pick101].n === b[pick101].n &&
      s[strum202] && s[strum202].n === b[strum202].n,
      JSON.stringify({ b, s }));
    check('seam damp leaves non-strum tab/part voices alive',
      b.every((v, i) => !v.strum ? (s[i] && s[i].n === v.n) : true), JSON.stringify({ b, s }));
    check('legacy 4-arg dampRingingVoicesAt(ctx,t,fade,trackId) still damps pick of that track too',
      pick101 >= 0 && td[pick101] && td[pick101].n > s[pick101].n, JSON.stringify({ s, td }));
    check('X-style dampRingingVoicesAt(ctx,t) without trackId still damps remaining voices (other tracks too)',
      strum202 >= 0 && x[strum202] > td[strum202].n, JSON.stringify({ td, x }));
  }

  // --- 3. Строй и капо дорожки/домена для таб-вставок и таб-нот ---
  w.eval(`(function(){
    var T = window.StruChordTracks;
    var beforeIds = T.state().tracks.map(function(t){ return t.id; });
    T.addTrack('guitar');
    var gId = T.state().tracks.find(function(t){ return beforeIds.indexOf(t.id) === -1; }).id;
    T.setTuning(gId, { id: 'dadgad', notes: null });
    T.setCapo(gId, 3);
    T.addTrack('ukulele');

    var uTr = T.state().tracks.find(function(t){ return t.instrument === 'ukulele' && beforeIds.indexOf(t.id) === -1; }) || T.state().tracks.filter(function(t){ return t.instrument === 'ukulele'; }).pop();
    T.setTuning(uTr.id, { id: 'low-g', notes: null });
    T.setCapo(uTr.id, 2);
  })()`);
  const idsInfo = j(`(function(){
    var T = window.StruChordTracks;
    var tracks = T.state().tracks;
    var g = tracks.find(function(t){ return t.instrument === 'guitar' && t.trackTuning && t.trackTuning.id === 'dadgad'; });
    var u = tracks.find(function(t){ return t.instrument === 'ukulele' && t.trackTuning && t.trackTuning.id === 'low-g'; });
    songCapo = 5; // капо песни отличается от капо дополнительной дорожки — ловим домножение не на то капо
    return {
      guitarId: g.id, ukeId: u.id, mainId: T.state().mainTrackId,
      guitarCapoVal: capoTrackValue(g), ukeCapoVal: capoTrackValue(u), songCapoVal: songCapo,
    };
  })()`);
  check('second guitar track has dadgad and track capo 3 while songCapo is 5',
    idsInfo.guitarCapoVal === 3 && idsInfo.songCapoVal === 5, JSON.stringify(idsInfo));
  check('ukulele track has low-g tuning and track capo 2',
    idsInfo.ukeCapoVal === 2, JSON.stringify(idsInfo));

  w.eval(`(function(){
    var tt = window.StruChordTracks.tuning(${idsInfo.guitarId});
    var TUNINGS = (typeof TUNER_TUNINGS !== 'undefined' && Array.isArray(TUNER_TUNINGS)) ? TUNER_TUNINGS : [];
    var preset = TUNINGS.find(function(x){ return x.id === (tt && tt.id); });
    var openNotes = (tt && tt.notes && tt.notes.length >= 6) ? tt.notes : (preset ? preset.notes : TUNINGS[0].notes);
    window.__tabOpenNotes = openNotes;
    var factor = Math.pow(2, ${idsInfo.guitarCapoVal} / 12);
    window.__tabExpectedOpen = openNotes.map(function(n){ return noteToFrequency(n) * factor; });
  })()`);

  const tabGuitarCheck = w.eval(`(function(){
    var sq = { id: 781, type: 'tab', beats: 4, notes: [
      { start: 0, dur: 1, string: 0, fret: 0 },
      { start: 1, dur: 1, string: 2, fret: 0 },
      { start: 2, dur: 1, string: 5, fret: 0 }
    ], events: [] };
    sections[0].squares.push(sq);
    var gotExplicit = [], gotNull = [], gotWrongInst = [];
    var orig = pluckString;
    try {
      pluckString = function(ctx, o){ gotExplicit.push(o.freq); };
      playTabNotesAt(sq, 0, 120, '4/4', sections[0], null, 0, ${idsInfo.guitarId});
      pluckString = function(ctx, o){ gotNull.push(o.freq); };
      var T = window.StruChordTracks;
      T.setActive(${idsInfo.guitarId});
      playTabNotesAt(sq, 0, 120, '4/4', sections[0], null, 0, null);
      T.setActive(${idsInfo.ukeId}); // активна укулельная дорожка (чужой инструмент для гитарного домена)
      T.setActive(${idsInfo.guitarId});

      pluckString = function(ctx, o){ gotWrongInst.push(o.freq); };
      playTabNotesAt(sq, 0, 120, '4/4', sections[0], null, 0, ${idsInfo.ukeId}); // явный trackId укулеле на гитарном домене
      pluckString = orig;
      var dom = tabInsertDomainFrom(sq);
      var legacyFreqs = tabInsertStringFreqs(dom).slice();
      return {
        gotExplicit: gotExplicit, gotNull: gotNull, gotWrongInst: gotWrongInst,
        expected: [window.__tabExpectedOpen[0], window.__tabExpectedOpen[2], window.__tabExpectedOpen[5]],
        legacyFreqs: legacyFreqs, expectedLegacyStrings: [legacyFreqs[0], legacyFreqs[2], legacyFreqs[5]],
      };
    } finally {
      pluckString = orig;
      sections[0].squares = sections[0].squares.filter(function(q){ return q.id !== sq.id; });
    }
  })()`);
  check('guitar tab insert with trackId plays track trackTuning (dadgad) + track capo once',
    tabGuitarCheck.gotExplicit.length === 3 &&
    tabGuitarCheck.gotExplicit.every((f, i) => Math.abs(f - tabGuitarCheck.expected[i]) < 1e-6),
    JSON.stringify(tabGuitarCheck));
  check('guitar tab insert from player (trackId=null, active guitar track) also uses active track tuning/capo',
    tabGuitarCheck.gotNull.length === 3 &&
    tabGuitarCheck.gotNull.every((f, i) => Math.abs(f - tabGuitarCheck.expected[i]) < 1e-6),
    JSON.stringify(tabGuitarCheck));
  check('explicit trackId of another instrument does not override guitar domain string frequencies',
    tabGuitarCheck.gotWrongInst.length === 3 &&
    tabGuitarCheck.gotWrongInst.every((f, i) => Math.abs(f - tabGuitarCheck.expectedLegacyStrings[i]) < 1e-6),
    JSON.stringify(tabGuitarCheck));

  // Таб-нота из редактора/вне его и домен укулеле
  const tabSingleAndUke = w.eval(`(function(){
    var T = window.StruChordTracks;
    var domainUkeSq = { id: 782, type: 'tab', beats: 4, tabInstrument: 'ukulele', tabTuning: 'uke-low-g',
      notes: [ {start:0,dur:1,string:0,fret:0}, {start:1,dur:1,string:1,fret:0}, {start:2,dur:1,string:2,fret:0}, {start:3,dur:1,string:3,fret:0} ],
      events: [] };
    sections[0].squares.push(domainUkeSq);
    var gotUke = [];
    var orig = pluckString;
    try {
      pluckString = function(ctx, o){ gotUke.push(o.freq); };
      playTabNotesAt(domainUkeSq, 0, 120, '4/4', sections[0], null, 0, ${idsInfo.ukeId});
      T.setActive(${idsInfo.guitarId});
      pluckString = function(ctx, o){ window.__singleFreqs.push({ freq: o.freq, inst: o.instrument }); };
      window.__singleFreqs = [];
      playTabNote(0, 2); // строй и капо активной (гитарной dadgad, капо 3) дорожки, лад 2
      pluckString = orig;
      var expectedD2 = window.__tabExpectedOpen[0] * Math.pow(2, 2/12);
      return { gotUke: gotUke, expectedUkeOpen: ['G3','C4','E4','A4'].map(function(n){ return noteToFrequency(n) * Math.pow(2, ${idsInfo.ukeCapoVal}/12); }), single: window.__singleFreqs, expectedSingleFreq: expectedD2 };
    } finally {
      pluckString = orig;
      sections[0].squares = sections[0].squares.filter(function(q){ return q.id !== 782; });
    }
  })()`);
  check('ukulele tab domain low-g uses domain open strings G3 C4 E4 A4 and track capo once (not songCapo)',
    tabSingleAndUke.gotUke.length === 4 &&
    tabSingleAndUke.gotUke.every((f, i) => Math.abs(f - tabSingleAndUke.expectedUkeOpen[i]) < 1e-6),
    JSON.stringify(tabSingleAndUke));
  check('playTabNote single tab-note preview uses active track tuning/capo with fret offset (no double capo)',
    tabSingleAndUke.single.length === 1 &&
    Math.abs(tabSingleAndUke.single[0].freq - tabSingleAndUke.expectedSingleFreq) < 1e-6 &&
    tabSingleAndUke.single[0].inst === 'guitar',
    JSON.stringify(tabSingleAndUke));

  // Строй и капо в превью редактора таб-вставки (tabPlayNoteAtEditor через openTabInsertEditor + playTabNote)
  const editorInfo = w.eval(`(function(){
    var T = window.StruChordTracks;
    T.setActive(${idsInfo.guitarId});
    var sq = { id: 790, type: 'tab', beats: 4, notes: [{ start: 0, dur: 1, string: 1, fret: 0 }], events: [] };
    sections[0].squares.push(sq);
    openTabInsertEditor(sections[0].id, sq.id);
    var root = document.querySelector('.tab-insert-editor');
    var actions = root ? root.querySelector('.tab-editor-actions') : null;
    var buttons = actions ? Array.prototype.slice.call(actions.querySelectorAll('button')) : [];
    var hasTransfer = !!(root && (root.querySelector('[data-tab-to-part]') || root.querySelector('[data-tab-from-part]')));
    var played = [];
    var orig = pluckString;
    try {
      pluckString = function(ctx, o){ played.push(o.freq); };
      playTabNote(1, 0); // при открытом редакторе зовёт tabPlayNoteAtEditor -> domain guitar -> строй/капо дорожки
      pluckString = orig;
    } finally {
      pluckString = orig;
      if (root) {
        var cancel = root.querySelector('[data-tab-cancel]');
        if (cancel) cancel.click();
        var leave = root.querySelector('[data-tab-confirm-leave]');
        var box = root.querySelector('[data-tab-confirm-discard]');
        if (leave && box && !box.hidden) leave.click();
      }
      sections[0].squares = sections[0].squares.filter(function(q){ return q.id !== sq.id; });
      T.setActive(${idsInfo.mainId});
    }
    var open1 = noteToFrequency(window.__tabOpenNotes[1]) * Math.pow(2, ${idsInfo.guitarCapoVal}/12);
    return {
      hadRoot: !!root,
      buttonCount: buttons.length,
      labels: buttons.map(function(b){ return b.textContent.trim(); }),
      visibleButtons: buttons.map(function(b){ return !b.hidden && getComputedStyle(b).display !== 'none'; }),
      isCancelFirst: !!(buttons[0] && buttons[0].hasAttribute('data-tab-cancel')),
      isApplySecond: !!(buttons[1] && buttons[1].hasAttribute('data-tab-apply')),
      hasTransfer: hasTransfer,
      played: played, expectedOpen1: open1,
    };
  })()`);
  check('tab-insert editor has only visible «Отмена» and «Применить» (no «В партию» / «Из партии» buttons)',
    editorInfo.hadRoot && editorInfo.buttonCount === 2 &&
    editorInfo.labels[0] === 'Отмена' && editorInfo.labels[1] === 'Применить' &&
    editorInfo.visibleButtons[0] && editorInfo.visibleButtons[1] &&
    editorInfo.isCancelFirst && editorInfo.isApplySecond && !editorInfo.hasTransfer,
    JSON.stringify(editorInfo));
  check('HTML has no transfer buttons/handlers/dead transfer functions and keeps tabInsertEditNotes',
    !rawHtml.includes('data-tab-to-part') && !rawHtml.includes('data-tab-from-part') &&
    !rawHtml.includes('tabInsertMoveToPart') && !rawHtml.includes('tabInsertFillFromPart') &&
    rawHtml.includes('function tabInsertEditNotes(secId, sqId, label, mutate) {'),
    'static cut check');

  // Таб-вставка работает самостоятельно после вырезания переносов:
  {
    const sec0Id = w.eval('sections[0].id');
    w.eval(`(function(){
      sections[0].squares.push({ id: 795, type: 'tab', beats: 4, events: [],
        notes: [{ start: 0, dur: 1, string: 1, fret: 2 }] });
    })()`);
    w.openTabInsertEditor(sec0Id, 795);
    await wait(120);
    w.tabInsertSetFret(sec0Id, 795, 0, 6); // правит черновик открытого редактора через общий tabInsertEditNotes
    const applyBtn = w.document.querySelector('.tab-insert-editor [data-tab-apply]');
    if (applyBtn) applyBtn.click();
    await wait(80);
    const applied = JSON.parse(w.eval(`JSON.stringify((function(){
      var sq = sections[0].squares.find(function(q){ return q.id === 795; });
      return { exists: !!sq, fret: sq && sq.notes && sq.notes[0] ? sq.notes[0].fret : -1, open: !!document.querySelector('.tab-insert-editor') };
    })())`));
    check('tab-insert «Применить» still saves edited notes into the song and closes editor after cutting transfer code',
      applied.exists && applied.fret === 6 && !applied.open, JSON.stringify(applied));

    const offOk = w.tabInsertSetFret(sec0Id, 795, 0, 3); // при закрытом редакторе пишет напрямую в ноты вставки в песне
    const savedFret = w.eval(`(function(){
      var sq = sections[0].squares.find(function(q){ return q.id === 795; });
      var f = sq && sq.notes && sq.notes[0] ? sq.notes[0].fret : -1;
      sections[0].squares = sections[0].squares.filter(function(q){ return q.id !== 795; });
      return f;
    })()`);
    check('tabInsertEditNotes still edits saved tab-insert notes off-editor (fret 6 -> 3 on the string)',
      offOk === true && savedFret === 3, JSON.stringify({ offOk, savedFret }));
  }
  check('tab note preview while editor open (tabPlayNoteAtEditor) uses track tuning/capo of guitar domain',
    editorInfo.played.length === 1 && Math.abs(editorInfo.played[0] - editorInfo.expectedOpen1) < 1e-6,
    JSON.stringify(editorInfo));

  // --- 4. Плеер партий играет от partOpenFreqs(part) (строй и капо партии) ---
  const partFreqs = w.eval(`(function(){
    var part = songParts.find(function(p){ return p.name === 'Мелодия Drop D'; }) || songParts[0];
    var openFreqs = partOpenFreqs(part);
    var notes = partRollFor(part, sections[0].id).filter(function(n){ return n.start >= 0 && n.start < 2; });
    window.__pf = [];
    var orig = pluckString;
    pluckString = function(ctx, o){ window.__pf.push(o.freq); };
    try {
      schedulePartsForEvent(getAudioContext(), sections[0], sections[0].squares[0], 0, 20, 1);
    } finally {
      pluckString = orig;
    }
    return { openFreqs: openFreqs, notes: notes, played: window.__pf, partTuning: part.tuning, partCapo: partCapoNumber(part), expectedOpenFreqs: partTuningNotes(part).map(function(n){ return noteToFrequency(n) * partCapoFactor(part); }) };
  })()`);
  {
    const exp = [];
    for (const n of partFreqs.notes) {
      if (n.start >= 0 && n.start < 4) exp.push(partFreqs.openFreqs[n.string] * Math.pow(2, n.fret / 12));
    }
    check('part exists with custom tuning drop-d and capo 2 and partOpenFreqs matches tuning*capo',
      partFreqs.notes.length >= 1 && partFreqs.partCapo === 2 &&
      partFreqs.expectedOpenFreqs.length === 6 &&
      partFreqs.expectedOpenFreqs.every(function(e, i){ return Math.abs(partFreqs.openFreqs[i] - e) < 1e-9; }),
      JSON.stringify(partFreqs));
    check('part player plays notes from partOpenFreqs(part) (open*2^(fret/12))',
      partFreqs.played.length >= 1 && partFreqs.played.some((f) => exp.some((e) => Math.abs(f - e) < 1e-6)),
      JSON.stringify({ played: partFreqs.played, exp }));
  }

  // --- 5. Источники партий в activeOscillators и полная остановка на stopAllAudio / Stop / Pause ---
  const stopInfo = w.eval(`(function(){
    var ctx = getAudioContext();
    stopAllAudio();
    var part = songParts[0];
    var okO = partScheduleOscillator(ctx, part, 440, ctx.currentTime + 0.05, 0.4, 90, {});
    var okN = partScheduleNoise(ctx, part, ctx.currentTime + 0.05, 0.3, 90, 0.2, 800);
    var oscillatorsInSet = activeOscillators.size;
    var lastOsc = ctx.__oscs[ctx.__oscs.length - 1];
    var lastSrc = ctx.__srcs[ctx.__srcs.length - 1];
    var stopsBefore = { osc: lastOsc.__stops.length, src: lastSrc.__stops.length };
    stopAllAudio();
    var afterStopAll = {
      activeSize: activeOscillators.size,
      oscStops: lastOsc.__stops.length - stopsBefore.osc,
      srcStops: lastSrc.__stops.length - stopsBefore.src,
    };

    // Stop и Pause: заводим источники партий и клавишные, ставим флажок игры и вызываем транспортные функции
    var A = window.StruChordAudio;
    var liveBefore = 0;
    var okForStop = partScheduleOscillator(ctx, part, 330, ctx.currentTime + 0.01, 2, 90, {});
    var okForPause = partScheduleNoise(ctx, part, ctx.currentTime + 0.01, 2, 90, 0.2, 600);
    playbackState.isPlaying = true;
    stopPlayback();
    var afterTransportStop = { isPlaying: playbackState.isPlaying, active: activeOscillators.size };

    partScheduleOscillator(ctx, part, 392, ctx.currentTime + 0.01, 2, 90, {});
    partScheduleNoise(ctx, part, ctx.currentTime + 0.01, 2, 90, 0.2, 500);
    playbackState.isPlaying = true;
    pausePlayback();
    var afterPause = { isPlaying: playbackState.isPlaying, active: activeOscillators.size };

    return {
      okO: okO, okN: okN, oscillatorsInSet: oscillatorsInSet, stopsBefore: stopsBefore,
      afterStopAll: afterStopAll, afterTransportStop: afterTransportStop, afterPause: afterPause,
      liveBefore: liveBefore,
      okForStop: okForStop, okForPause: okForPause,
      audioModulePresent: !!A,
    };
  })()`);
  check('partScheduleOscillator and partScheduleNoise add their sources to activeOscillators',
    stopInfo.okO === true && stopInfo.okN === true && stopInfo.oscillatorsInSet >= 2, JSON.stringify(stopInfo));
  check('stopAllAudio stops both part sources and clears activeOscillators',
    stopInfo.afterStopAll.activeSize === 0 && stopInfo.afterStopAll.oscStops >= 1 && stopInfo.afterStopAll.srcStops >= 1,
    JSON.stringify(stopInfo.afterStopAll));
  check('Stop (stopPlayback) and Pause (pausePlayback) stop playback and clear all scheduled sources',
    stopInfo.afterTransportStop.isPlaying === false && stopInfo.afterTransportStop.active === 0 &&
    stopInfo.afterPause.isPlaying === false && stopInfo.afterPause.active === 0,
    JSON.stringify(stopInfo));

  // Фонограмма: stopAllAudio зовёт stopAudio у StruChordBackingTrack
  const btStopInfo = w.eval(`(function(){
    if (!window.StruChordBackingTrack) return { skipped: true };
    var bt = window.StruChordBackingTrack;
    var saved = bt.stopAudio;
    var calls = 0;
    bt.stopAudio = function(){ calls++; };
    try { stopAllAudio(); } finally { bt.stopAudio = saved; }
    return { skipped: false, calls: calls };
  })()`);
  check('stopAllAudio stops backing track audio (фонограмма)',
    btStopInfo.skipped || btStopInfo.calls === 1, JSON.stringify(btStopInfo));

  // Клавишный pad: гасится в паузах (пустой аккорд / шаг тишины) и на stopAll
  const padInfo = w.eval(`(function(){
    var A = window.StruChordAudio;
    if (!A) return { present: false };
    var T = window.StruChordTracks;
    T.addTrack('keys');
    var keysTrack = T.state().tracks.filter(function(t){ return t.instrument === 'keys'; }).pop();
    T.setTimbre(keysTrack.id, 'pad');
    var sec = sections[0], sq = sec.squares[0];
    var cell0 = T.cellKey(sec, sq, 0), cell1 = T.cellKey(sec, sq, 1);
    T.setTrackChord(keysTrack.id, cell0, 'C');
    T.setTrackChord(keysTrack.id, cell1, '');
    var sampleBuffer = { getChannelData: function(){ return new Float32Array(44100); }, length: 44100, duration: 1 };
    window.StruChordSampleBank = { nearest: function(){ return { buffer: sampleBuffer, midi: 60, loopStart: 0, loopEnd: 1 }; } };
    var ctx = getAudioContext();
    A.reset();
    A.setVoicingProvider(function(){ return [60, 64, 67]; });
    A.setPatternPlanner(function(){
      return [{ timbre: 'pad', pad: { lead: 0.1 }, notes: [60, 64, 67], at: 0, dur: 0.5 }];
    });
    var c0 = ctx.__srcs.length;
    A.scheduleEvent(ctx, sec, sq, sq.events[0], 0, 30, 0.5, 120, '4/4');
    var voices1 = ctx.__srcs.slice(c0);
    var st1 = voices1.map(function(s){ return s.__stops.length; });
    A.scheduleEvent(ctx, sec, sq, sq.events[1], 1, 30.5, 0.5, 120, '4/4');
    var stGhost = voices1.map(function(s){ return s.__stops.length; });

    // Теперь шаг pad с пустыми нотами / тишиной
    var c2 = ctx.__srcs.length;
    A.scheduleEvent(ctx, sec, sq, sq.events[0], 0, 31, 0.5, 120, '4/4');
    var voices2 = ctx.__srcs.slice(c2);
    var stBeforeSilence = voices2.map(function(s){ return s.__stops.length; });
    A.setPatternPlanner(function(){
      return [{ timbre: 'pad', pad: { silence: true, lead: 0.1 }, notes: [], at: 0, dur: 0.5 }];
    });
    A.scheduleEvent(ctx, sec, sq, sq.events[0], 0, 31.5, 0.5, 120, '4/4');
    var stAfterSilence = voices2.map(function(s){ return s.__stops.length; });

    A.setPatternPlanner(function(){
      return [{ timbre: 'pad', pad: { lead: 0.1 }, notes: [60, 64, 67], at: 0, dur: 0.5 }];
    });
    var c3 = ctx.__srcs.length;
    A.scheduleEvent(ctx, sec, sq, sq.events[0], 0, 32, 0.5, 120, '4/4');
    var voices3 = ctx.__srcs.slice(c3);
    var liveBeforeStopAll = A.stats().liveVoices;
    A.stopAll();
    var liveAfterStopAll = A.stats().liveVoices;

    A.setVoicingProvider(null); A.setPatternPlanner(null); A.reset();
    return {
      present: true, created1: voices1.length, st1: st1, stGhost: stGhost,
      created2: voices2.length, stBeforeSilence: stBeforeSilence, stAfterSilence: stAfterSilence,
      created3: voices3.length, liveBeforeStopAll: liveBeforeStopAll, liveAfterStopAll: liveAfterStopAll,
    };
  })()`);
  check('keyboard pad step creates pad voices and ghost cell releases them softly',
    padInfo.present && padInfo.created1 === 3 &&
    padInfo.st1.every((n) => n === 1) && padInfo.stGhost.every((n) => n === 2),
    JSON.stringify(padInfo));
  check('keyboard pad releases on silence pad step (notes:[] / silence) without hanging on',
    padInfo.stBeforeSilence.every((n) => n === 1) && padInfo.stAfterSilence.every((n) => n === 2), JSON.stringify(padInfo));
  check('StruChordAudio.stopAll kills pad lines (liveVoices 0, sources stopped)',
    padInfo.created3 === 3 && padInfo.liveBeforeStopAll > 0 && padInfo.liveAfterStopAll === 0, JSON.stringify(padInfo));

  // --- 6. Входы в «Партии» скрыты, модель и звук живы, Escape и togglePartsMode работают, P/п не открывают ---
  const visNormal = j(`({
    btn: getComputedStyle(document.getElementById('btnPartsToggle')).display,
    view: getComputedStyle(document.querySelector('[data-song-view="parts"]')).display,
    btnHidden: document.getElementById('btnPartsToggle').hidden
  })`);
  w.document.documentElement.classList.add('is-dev');
  const visDev = j(`({
    btn: getComputedStyle(document.getElementById('btnPartsToggle')).display,
    view: getComputedStyle(document.querySelector('[data-song-view="parts"]')).display
  })`);
  w.document.documentElement.classList.remove('is-dev');
  check('#btnPartsToggle and [data-song-view="parts"] are display:none (normal and is-dev)',
    visNormal.btn === 'none' && visNormal.view === 'none' && visNormal.btnHidden &&
    visDev.btn === 'none' && visDev.view === 'none', JSON.stringify({ visNormal, visDev }));
  check('#btnPartsToggle keeps its onclick="togglePartsMode()" model hook in source',
    rawHtml.includes('id="btnPartsToggle"') && rawHtml.includes('onclick="togglePartsMode()"'));

  for (const key of ['p', 'P', 'п', 'П']) {
    w.eval('togglePartsMode(false);');
    w.document.body.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    check(`key "${key}" does not enter parts mode`, w.eval('partsMode') === false && !w.document.body.classList.contains('is-parts'));
  }

  w.eval("setPartsScoreEngine('native'); togglePartsMode(true);");
  check('togglePartsMode(true) still opens parts mode and renders part chips',
    w.eval('partsMode') === true && w.document.body.classList.contains('is-parts') &&
    w.document.getElementById('partsTrack').querySelectorAll('rect').length > 0);
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  check('Escape exits parts mode back to editor', w.eval('partsMode') === false && !w.document.body.classList.contains('is-parts'));

  const modelAfter = w.eval('JSON.stringify({parts: songParts.map(function(p){ return {id:p.id, name:p.name, instrument:p.instrument, tuning:p.tuning, capo:p.capo, rolls:p.rolls}; }), sectionsCount: sections.length})');
  check('parts model (rolls/tuning/capo) survived hiding UI entries unchanged',
    modelBefore === modelAfter, `${modelBefore} vs ${modelAfter}`);
  check('no uncaught jsdom errors in sound/parts suite', domErrors.length === 0, domErrors.slice(0, 5).join(' | '));

  console.log(`\nитого: ${pass} ok, ${fail} FAIL`);
  w.close();
  process.exit(fail ? 1 : 0);
})().catch((error) => {
  console.error(error && error.stack || error);
  try { w.close(); } catch (_) {}
  process.exit(1);
});

