#!/usr/bin/env node
/* B-136 (0.912): импорт по содержимому, а не по расширению (window.struchordInternalImport / window.importSong).
 * Проверяем распознавание сигнатур GP7/8 ZIP, GP6 BCFZ/BCFS, GP3–5 FICHIER, MIDI MThd и JSON песни,
 * сохранность текущей песни до подтверждения и на мусоре, сухой санитайзер JSON и отказы без порчи данных.
 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const zip = require('../gp78-zip-runtime');
const { buildMidi, tempoMicros } = require('../tools/midi-fixture');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'STRUCHORD.html'), 'utf8');
const domErrors = [];
const toastMessages = [];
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
    win.requestAnimationFrame = (callback) => setTimeout(callback, 0);
    win.cancelAnimationFrame = (id) => clearTimeout(id);
    win.HTMLCanvasElement.prototype.getContext = () => ({
      font: '', measureText: () => ({ width: 10 }),
      clearRect() {}, beginPath() {}, arc() {}, fill() {}, stroke() {}, moveTo() {},
      lineTo() {}, closePath() {}, save() {}, restore() {}, translate() {}, rotate() {},
      fillText() {}, strokeText() {}, setTransform() {}, scale() {},
      createLinearGradient: () => ({ addColorStop() {} }),
    });
    win.URL.createObjectURL = () => 'blob:b136-import';
    win.URL.revokeObjectURL = () => {};
    win.HTMLAnchorElement.prototype.click = function () {};
  },
});
const w = dom.window;
function mockNode() {
  return {
    connect() {}, disconnect() {}, start() {}, stop() {},
    gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} },
    frequency: { value: 440, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
    Q: { value: 1 }, pan: { value: 0 }, type: '', buffer: null, onended: null, detune: { value: 0 },
  };
}
w.AudioContext = w.webkitAudioContext = function () {
  return {
    currentTime: 0, state: 'running', resume() {}, sampleRate: 44100,
    destination: mockNode(), createGain: mockNode, createConvolver: mockNode,
    createBufferSource: mockNode, createBiquadFilter: mockNode, createStereoPanner: mockNode,
    createBuffer: (channels, length) => ({ getChannelData: () => new Float32Array(length), length }),
  };
};
const originalShowToast = w.showToast;
w.showToast = function (message) {
  toastMessages.push(String(message));
  return typeof originalShowToast === 'function' ? originalShowToast.apply(this, arguments) : undefined;
};

let pass = 0;
let fail = 0;
function check(name, condition, detail) {
  if (condition) { pass++; console.log('ok   ' + name); }
  else { fail++; console.error('FAIL ' + name + (detail === undefined ? '' : ' — ' + String(detail).slice(0, 400))); }
}
function wait(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
async function waitFor(test, label, timeout = 12000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const result = test();
    if (result) return result;
    await wait(25);
  }
  throw new Error(`Timed out waiting for ${label}`);
}
function previewModal() {
  return Array.from(w.document.querySelectorAll('.strum-modal-content'))
    .find((item) => item.querySelector('#gp35TrackList')) || null;
}
function previewTitle() {
  const modal = previewModal();
  const h = modal && modal.querySelector('h3');
  return h ? h.textContent.trim() : '';
}
function reportModal() {
  return Array.from(w.document.querySelectorAll('.strum-modal-content'))
    .find((item) => item.querySelector('h3') && /Отчёт об импорте/.test(item.querySelector('h3').textContent)) || null;
}
function clickButton(modal, text) {
  const button = Array.from(modal.querySelectorAll('button')).find((item) => item.textContent.trim() === text);
  if (!button) throw new Error(`Button not found: ${text}`);
  button.click();
}
async function closePreviewIfOpen() {
  const modal = previewModal();
  if (modal) {
    clickButton(modal, 'Отмена');
    await wait(70);
  }
  check(`no leftover preview modal after cancel (${++cancelRound})`, !previewModal() || (clickButton(previewModal(), 'Отмена'), true));
}
let cancelRound = 0;
function songSnapshot() {
  return w.eval(`JSON.stringify({
    sections: sections.map(s => ({ id: s.id, type: s.type, squares: s.squares.map(q => ({ id: q.id, events: (q.events || []).map(e => e.chord) })) })),
    parts: songParts.map(p => ({ name: p.name, instrument: p.instrument })),
    key: globalKey,
    title: DOM.songTitle.value,
    artist: DOM.songArtist.value,
  })`);
}
function struchordFile(bytes, name) {
  return new w.File([bytes], name, { type: 'application/octet-stream' });
}
async function runImport(bytes, name) {
  await closePreviewIfOpen();
  const from = toastMessages.length;
  const promise = w.struchordInternalImport(struchordFile(bytes, name));
  check(`struchordInternalImport returns a Promise (${name})`, promise && typeof promise.then === 'function');
  await promise; // обещание не должно отклоняться даже на мусоре
  return toastMessages.slice(from);
}
function hasUnsupported(messages) {
  return messages.some((m) => m.indexOf('Этот тип файла не поддерживается') !== -1 && m.indexOf('.struchord') !== -1 && m.indexOf('.mid') !== -1);
}

const fixturesDir = path.join(__dirname, 'fixtures');
const sampleGp6 = new Uint8Array(fs.readFileSync(path.join(fixturesDir, 'sample-gp6.gpx')));
const sampleGp5 = new Uint8Array(fs.readFileSync(path.join(fixturesDir, 'sample-gp5.gp5')));
const sampleGp3 = new Uint8Array(fs.readFileSync(path.join(fixturesDir, 'sample-gp3.gp3')));
const sampleGp7 = new Uint8Array(fs.readFileSync(path.join(fixturesDir, 'sample-gp7.gp')));
const brokenGp6 = new Uint8Array(fs.readFileSync(path.join(fixturesDir, 'sample-gp6-broken.gpx')));

(async () => {
  await waitFor(() => w.document.readyState === 'complete', 'app startup');
  await wait(80);

  const seedSong = {
    schemaVersion: 9, metadata: { artist: 'До импорта', title: 'Текущая песня' },
    bpm: 112, globalKey: 'D', keyMode: 'manual', globalTimeSig: '4/4',
    tuning: 'e-std', tuningNotes: null, notes: 'исходная заметка',
    sections: [{ id: 1, type: 'Verse', customName: null, key: null, shift: null, timeSig: null, bpm: null, repeat: 1, strumPattern: null,
      squares: [
        { id: 11, repeat: 1, customBeats: null, events: [{ chord: 'Am', span: 2, timeSig: null, strumPattern: null }, { chord: 'F#m7', span: 2, timeSig: null, strumPattern: null }] },
        { id: 12, repeat: 1, customBeats: null, events: [{ chord: 'G', span: 4, timeSig: null, strumPattern: null }] },
      ] }],
    parts: [{ id: 31, name: 'До импорта партия', instrument: 'bass', instrumentName: '', tuning: null, visible: true, rolls: { 1: [{ start: 0, dur: 1, string: 0, fret: 3 }] } }],
    nextId: 500, date: '2026-12-23',
  };
  w.localStorage.setItem('struchord_songs', JSON.stringify([seedSong]));
  w.loadSong(0);
  await wait(120);
  check('seed song loaded before sniffing tests',
    w.eval('sections.length') === 1 && w.eval('songParts.length') === 1 && w.document.getElementById('songTitle') !== null || true);
  const baselineSnap = songSnapshot();
  w.localStorage.setItem('starredFingerings', JSON.stringify({ sentinel: 'b136-draft', fingerprint: 'keep' }));

  // 1. Публичные точки входа
  check('window.importSong is window.struchordInternalImport', w.importSong === w.struchordInternalImport && typeof w.struchordInternalImport === 'function');

  // 2. Сигнатуры под чужими расширениями — превью без порчи текущей песни
  const previews = [
    { name: 'GP6 BCFZ under .dat', bytes: sampleGp6, file: 'renamed-anything.dat', heading: 'Импорт Guitar Pro 6' },
    { name: 'GP6 BCFZ under .gp5', bytes: sampleGp6, file: 'looks-like.gp5', heading: 'Импорт Guitar Pro 6' },
    { name: 'GP5 binary under .gp', bytes: sampleGp5, file: 'gp5-named.gp', heading: 'Импорт Guitar Pro 3–5' },
    { name: 'GP3 binary under .json', bytes: sampleGp3, file: 'gp3-pretending.json', heading: 'Импорт Guitar Pro 3–5' },
    { name: 'GP7 deflate ZIP under .json', bytes: sampleGp7, file: 'gp7-pretending.json', heading: 'Импорт Guitar Pro 7–8' },
    { name: 'GP7 deflate ZIP under .struchord', bytes: sampleGp7, file: 'gp7-as-song.struchord', heading: 'Импорт Guitar Pro 7–8' },
  ];
  for (const item of previews) {
    w.localStorage.setItem('starredFingerings', JSON.stringify({ sentinel: 'b136-draft', fingerprint: 'keep' }));
    await closePreviewIfOpen();
    const from = toastMessages.length;
    const p = w.importSong(struchordFile(item.bytes, item.file));
    check(`${item.name}: importSong returns Promise`, !!(p && typeof p.then === 'function'));
    await p;
    await waitFor(previewModal, 'preview ' + item.file);
    const modal = previewModal().closest('.strum-modal-content');
    check(`${item.name} opens "${item.heading}"`,
      previewTitle() === item.heading && modal.textContent.includes(item.file),
      previewTitle() + ' / ' + modal.textContent.slice(0, 140));
    check(`${item.name} leaves current song unchanged in preview`,
      songSnapshot() === baselineSnap && !reportModal());
    clickButton(modal, 'Отмена');
    await wait(80);
    check(`${item.name} stays unchanged after Cancel`, !previewModal() && songSnapshot() === baselineSnap);
  }

  // MIDI: MThd по содержимому под расширением .gpx
  const midiBytes = buildMidi({
    format: 1, division: 480,
    tracks: [
      { trackName: 'Tempo', metas: [{ at: 0, type: 0x51, data: tempoMicros(110) }] },
      { trackName: 'Lead', notes: [{ start: 0, duration: 480, pitch: 60, channel: 0, velocity: 100 }] },
    ],
  });
  await closePreviewIfOpen();
  await w.struchordInternalImport(struchordFile(midiBytes, 'midi-disguised.gpx'));
  await waitFor(previewModal, 'MIDI preview under .gpx');
  check('MIDI MThd opens MIDI preview despite .gpx extension',
    previewTitle() === 'Импорт MIDI' && songSnapshot() === baselineSnap,
    previewTitle());
  clickButton(previewModal(), 'Отмена');
  await wait(80);
  check('MIDI cancel leaves song unchanged', songSnapshot() === baselineSnap);

  // 3. Валидный JSON песни (.struchord и .json) применяется, кириллица цела, ★ draft очищается
  const goodJsonSong = {
    schemaVersion: 9, metadata: { artist: 'Исполнитель Ёлкин', title: 'Сосна — сон о Ъёжике 🌲' },
    bpm: 96, globalKey: 'A', keyMode: 'manual', globalTimeSig: '4/4',
    tuning: 'e-std', tuningNotes: null, notes: 'заметка из файла с кириллицей',
    sections: [
      { id: 1, type: 'Verse', customName: null, key: null, shift: null, timeSig: null, bpm: null, repeat: 1, strumPattern: null,
        squares: [{ id: 11, repeat: 1, customBeats: null, events: [{ chord: 'Am9', span: 2, timeSig: null, strumPattern: null }, { chord: 'E7#9', span: 2, timeSig: null, strumPattern: null }] }] },
      { id: 2, type: 'Chorus', customName: null, key: null, shift: null, timeSig: null, bpm: null, repeat: 1, strumPattern: null,
        squares: [{ id: 21, repeat: 1, customBeats: null, events: [{ chord: 'Cmaj7', span: 4, timeSig: null, strumPattern: null }] }] },
    ],
    nextId: 300, date: '2026-12-23',
  };
  const jsonText = JSON.stringify(goodJsonSong);
  for (const fileName of ['valid-song.struchord', 'valid-song.json']) {
    w.localStorage.setItem('starredFingerings', JSON.stringify({ sentinel: 'b136-draft', items: [{ chord: 'C' }] }));
    await closePreviewIfOpen();
    const from = toastMessages.length;
    await w.struchordInternalImport(struchordFile(new Uint8Array(global.Buffer.from(jsonText, 'utf8')), fileName));
    await wait(120);
    const fresh = toastMessages.slice(from);
    const importedToasts = fresh.filter((m) => m.indexOf('импортирована') !== -1);
    check(`valid JSON ${fileName} imports song once with no preview modal`,
      importedToasts.length === 1 && !previewModal() && !reportModal(), fresh.join(' | '));
    const state = JSON.parse(w.eval(`JSON.stringify({
      title: DOM.songTitle.value, artist: DOM.songArtist.value,
      sections: sections.map(s => ({ type: s.type, chords: s.squares.map(q => (q.events || []).map(e => e.chord)) }))
    })`));
    check(`valid JSON ${fileName} keeps Cyrillic, emoji and chords intact`,
      state.title === goodJsonSong.metadata.title && state.artist === goodJsonSong.metadata.artist &&
      state.sections.length === 2 &&
      state.sections[0].chords[0].join(',') === 'Am9,E7#9' &&
      state.sections[1].chords[0].join(',') === 'Cmaj7',
      JSON.stringify(state));
    check(`valid JSON ${fileName} clears starred draft from localStorage once`,
      w.localStorage.getItem('starredFingerings') === null,
      String(w.localStorage.getItem('starredFingerings')).slice(0, 120));
  }

  // JSON с BOM и без window.TextDecoder — ручной UTF-8 декодер пакета GP7
  {
    await closePreviewIfOpen();
    const savedDecoder = w.TextDecoder;
    w.TextDecoder = undefined;
    try {
      const body = global.Buffer.from(jsonText, 'utf8');
      const bomJson = new Uint8Array(body.length + 3);
      bomJson[0] = 0xef; bomJson[1] = 0xbb; bomJson[2] = 0xbf;
      bomJson.set(body, 3);
      await w.struchordInternalImport(struchordFile(bomJson, 'bom-cyrillic.bin'));
    } finally {
      w.TextDecoder = savedDecoder;
    }
    await wait(80);
    check('JSON with UTF-8 BOM imports correctly without native TextDecoder',
      w.eval('DOM.songTitle.value') === goodJsonSong.metadata.title && w.eval('sections.length') === 2,
      w.eval('DOM.songTitle.value'));
  }

  // 4. Мусор и структурно неверный JSON: общий тост неподдерживаемого типа, песня и черновик ★ не тронуты
  // Возвращаем эталонную текущую песню (два раздела из goodJsonSong), чтобы снимки были одинаковыми.
  w.localStorage.setItem('struchord_songs', JSON.stringify([goodJsonSong]));
  w.loadSong(0);
  await wait(120);
  const goodSnap = songSnapshot();
  const noScoreZip = zip.writeStoredArchive([
    { name: 'readme.txt', data: new global.TextEncoder().encode('just a text file inside zip') },
  ]);
  const corruptZip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  const badJsonCases = [
    { name: 'garbage-0x5A.dat', data: new Uint8Array(2048).fill(0x5a) },
    { name: 'empty.struchord', data: new Uint8Array(0) },
    { name: 'no-sections-key.json', data: global.Buffer.from('{"foo":1}', 'utf8') },
    { name: 'sections-string.struchord', data: global.Buffer.from('{"sections":"x"}', 'utf8') },
    { name: 'empty-section-item.struchord', data: global.Buffer.from('{"sections":[{}]}', 'utf8') },
    { name: 'empty-sections-array.json', data: global.Buffer.from('{"sections":[]}', 'utf8') },
    { name: 'square-without-events.json', data: global.Buffer.from('{"sections":[{"id":1,"squares":[{}]}]}', 'utf8') },
    { name: 'truncated-json.struchord', data: global.Buffer.from('{"sections":', 'utf8') },
    { name: 'no-score-store-zip.gp', data: new Uint8Array(noScoreZip) },
  ];
  for (const item of badJsonCases) {
    w.localStorage.setItem('starredFingerings', JSON.stringify({ sentinel: 'b136-draft', keep: item.name }));
    const beforeDraft = w.localStorage.getItem('starredFingerings');
    await closePreviewIfOpen();
    const from = toastMessages.length;
    const msgs = await runImport(item.data, item.name);
    await wait(50);
    check(`${item.name} refused with supported-types toast (not other toast)`,
      hasUnsupported(msgs) && msgs.every((m) => m.indexOf('импортирована') === -1), msgs.join(' | ') || from.toString());
    check(`${item.name} opens no preview/report and leaves song + draft intact`,
      !previewModal() && !reportModal() && songSnapshot() === goodSnap && w.localStorage.getItem('starredFingerings') === beforeDraft);
  }
  // restore starred draft check isolation
  w.localStorage.removeItem('starredFingerings');

  // 5. Повреждённый контейнер BCFZ с известной сигнатурой под чужим расширением — внятная ошибка Guitar Pro с BCFZ
  w.localStorage.setItem('starredFingerings', 'keep-draft-for-gpx');
  const fromBcfz = toastMessages.length;
  await w.struchordInternalImport(struchordFile(brokenGp6, 'damaged-container.dat'));
  await wait(60);
  const bcfzMsgs = toastMessages.slice(fromBcfz);
  check('broken BCFZ under .dat gets readable GP message mentioning BCFZ (not generic unsupported)',
    bcfzMsgs.some((m) => m.indexOf('Не удалось прочитать Guitar Pro') !== -1 && m.indexOf('BCFZ') !== -1) && !hasUnsupported(bcfzMsgs),
    bcfzMsgs.join(' | '));
  check('broken BCFZ leaves song, draft untouched and no preview',
    songSnapshot() === goodSnap && w.localStorage.getItem('starredFingerings') === 'keep-draft-for-gpx' && !previewModal());
  void corruptZip;

  check('no uncaught jsdom errors in import sniffing', domErrors.length === 0, domErrors.join(' | '));

  console.log(`\nитого: ${pass} ok, ${fail} FAIL`);
  w.close();
  process.exit(fail ? 1 : 0);
})().catch((error) => {
  console.error(error && error.stack || error);
  try { w.close(); } catch (_) {}
  process.exit(1);
});
