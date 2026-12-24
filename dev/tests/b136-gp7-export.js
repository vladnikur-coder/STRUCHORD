#!/usr/bin/env node
/* B-136 (0.912): экспорт Guitar Pro 7 (.gp):
 * - gpExportBytesGP7 / gpExportGp7Bytes (STORE ZIP, VERSION=7.0, Content/score.gpif с <GPVersion>7.0</GPVersion>);
 * - пятая кнопка диалога форматов «Guitar Pro 7 (.gp)» с ti ti-music;
 * - скачивание .gp через exportGuitarPro7 и отложенный (60 c) URL.revokeObjectURL;
 * - обратное открытие скачанного .gp через importSong (превью «Импорт Guitar Pro 7–8») и импорт аккордов.
 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const zip = require('../gp78-zip-runtime');

const ROOT = path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(ROOT, 'STRUCHORD.html'), 'utf8');
const writerSource = fs.readFileSync(path.join(ROOT, 'dev', 'gpif-writer.js'), 'utf8');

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
    // Намеренно НЕ выдаём TextEncoder/TextDecoder: приложение само поднимает UTF-8 фолбэк (gp78EnsureUtf8Codecs).
    win.requestAnimationFrame = (cb) => setTimeout(cb, 0);
    win.cancelAnimationFrame = (id) => clearTimeout(id);
    win.HTMLCanvasElement.prototype.getContext = () => ({
      font: '', measureText: () => ({ width: 10 }),
      clearRect() {}, beginPath() {}, arc() {}, fill() {}, stroke() {}, moveTo() {},
      lineTo() {}, closePath() {}, save() {}, restore() {}, translate() {}, rotate() {},
      fillText() {}, strokeText() {}, setTransform() {}, scale() {},
      createLinearGradient: () => ({ addColorStop() {} }),
    });
    win.URL.createObjectURL = () => 'blob:gp7-initial';
    win.URL.revokeObjectURL = () => {};
    win.__clicks = [];
    win.HTMLAnchorElement.prototype.click = function () {
      win.__clicks.push({ download: String(this.download || ''), href: String(this.href || '') });
    };
  },
});
const w = dom.window;
w.AudioContext = w.webkitAudioContext = function () {
  return {
    currentTime: 0, state: 'running', resume() {}, sampleRate: 44100,
    createBuffer: (channels, length) => ({ getChannelData: () => new Float32Array(length) }),
  };
};

let pass = 0;
let fail = 0;
function check(name, condition, detail) {
  if (condition) { pass++; console.log('ok   ' + name); }
  else { fail++; console.error('FAIL ' + name + (detail === undefined ? '' : ' — ' + String(detail).slice(0, 600))); }
}
function wait(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
async function waitFor(test, label, timeout = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const result = test();
    if (result) return result;
    await wait(25);
  }
  throw new Error(`Timed out waiting for ${label}`);
}
function formatDialog() {
  return Array.from(w.document.querySelectorAll('.strum-modal-content'))
    .find((m) => m.querySelector('#gpExportGp7Btn')) || null;
}
function reportModal() {
  return Array.from(w.document.querySelectorAll('.strum-modal-content'))
    .find((m) => m.querySelector('#gpExportReportClose')) || null;
}
function importReportModal() {
  return Array.from(w.document.querySelectorAll('.strum-modal-content'))
    .find((m) => m.querySelector('h3') && m.querySelector('h3').textContent.trim() === 'Отчёт об импорте Guitar Pro') || null;
}
function readBlobBytes(blob) {
  return new Promise((resolve, reject) => {
    const reader = new w.FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result));
    reader.onerror = () => reject(reader.error || new Error('FileReader error'));
    reader.readAsArrayBuffer(blob);
  });
}

(async () => {
  await waitFor(() => w.document.readyState === 'complete', 'app startup');
  await wait(100);

  // --- 0. Статические свойства одиночного файла и писателя ---
  const externalScripts = Array.from(html.matchAll(/<script[^>]*\bsrc=["']([^"']+)["']/gi)).map((m) => m[1]);
  check('single-file HTML loads only keyboard-audio.js and keyboard-accompaniment.js externally',
    JSON.stringify(externalScripts) === JSON.stringify(['./keyboard-audio.js', './keyboard-accompaniment.js']),
    JSON.stringify(externalScripts));
  check('dev/gpif-writer.js keeps default GP_VERSION=6 and supports settings.gpVersion override',
    /const GP_VERSION = ['"]6['"];/.test(writerSource) && writerSource.includes('settings.gpVersion || GP_VERSION'));

  // --- 1. Пустая песня: байтовый хук бросает, публичный экспорт ловит ошибку и не качает файл ---
  let emptyThrew = false;
  try { w.gpExportBytesGP7(); } catch (_) { emptyThrew = true; }
  const clicksBeforeEmptyUi = w.__clicks.length;
  const emptyUiResult = w.exportGuitarPro7();
  check('empty song: gpExportBytesGP7 throws and exportGuitarPro7 catches it without downloading',
    emptyThrew && emptyUiResult === null && w.__clicks.length === clicksBeforeEmptyUi &&
    !formatDialog() && !reportModal(), JSON.stringify({ emptyThrew, emptyUiResult }));

  // --- 2. Загружаем песню с кириллицей, аккордами и разными размерами ---
  const song = {
    schemaVersion: 9,
    metadata: { artist: 'Весна', title: 'Северное сияние' },
    bpm: 126, globalKey: 'Am', keyMode: 'manual', globalTimeSig: '4/4',
    tuning: 'e-std', tuningNotes: null, notes: 'Комментарий ✨',
    sections: [
      { id: 1, type: 'Verse', customName: null, key: null, shift: null, timeSig: null, bpm: null, repeat: 1, strumPattern: null,
        squares: [
          { id: 11, repeat: 1, customBeats: null, events: [{ chord: 'Am', span: 2, timeSig: null, strumPattern: null }, { chord: 'F', span: 2, timeSig: null, strumPattern: null }] },
          { id: 12, repeat: 1, customBeats: null, events: [{ chord: 'C', span: 4, timeSig: null, strumPattern: null }] },
        ] },
      { id: 2, type: 'Chorus', customName: null, key: null, shift: null, timeSig: null, bpm: null, repeat: 2, strumPattern: null,
        squares: [
          { id: 21, repeat: 1, customBeats: null, events: [{ chord: 'G', span: 2, timeSig: null, strumPattern: null }, { chord: 'Em7', span: 2, timeSig: null, strumPattern: null }] },
        ] },
    ],
    parts: [{
      id: 31, name: 'Гитара партия', instrument: 'guitar', viewMode: 'tab', tuning: 'e-std', capo: 0, visible: true,
      rolls: {
        1: [{ start: 0, dur: 1, string: 5, fret: 3 }, { start: 1, dur: 1, string: 4, fret: 2 }, { start: 2, dur: 2, string: 3, fret: 0 }],
        2: [{ start: 0, dur: 2, string: 4, fret: 3 }, { start: 2, dur: 2, string: 3, fret: 5 }],
      },
      pitchRolls: {}, lyrics: [],
    }],
    nextId: 500,
  };
  w.localStorage.setItem('struchord_songs', JSON.stringify([song]));
  w.loadSong(0);
  await wait(120);

  // --- 3. Хук байтов без скачивания и модалок ---
  const clicksBeforeHook = w.__clicks.length;
  const modalCountBeforeHook = w.document.querySelectorAll('.strum-modal-content').length;
  const hookResult = w.gpExportBytesGP7();
  const aliasHookResult = w.gpExportGp7Bytes();
  check('gpExportGp7Bytes is alias of gpExportBytesGP7',
    w.gpExportGp7Bytes === w.gpExportBytesGP7);
  check('byte hooks return plain {report, bytes} synchronously (not Promise), bytes is byte Array',
    !!(hookResult && aliasHookResult &&
    typeof hookResult.then === 'undefined' &&
    Array.isArray(hookResult.bytes) && hookResult.bytes.length > 500 &&
    hookResult.bytes.every((b) => Number.isInteger(b) && b >= 0 && b <= 255) &&
    Array.isArray(aliasHookResult.bytes) && aliasHookResult.bytes.length === hookResult.bytes.length),
    JSON.stringify({ type: typeof hookResult, bytesLen: hookResult && hookResult.bytes && hookResult.bytes.length, isArr: Array.isArray(hookResult && hookResult.bytes) }));
  check('byte hooks do not trigger downloads or open modal dialogs',
    w.__clicks.length === clicksBeforeHook &&
    w.document.querySelectorAll('.strum-modal-content').length === modalCountBeforeHook);

  const hookBytes = Uint8Array.from(hookResult.bytes);
  check('GP7 container starts with ZIP local header PK\\x03\\x04',
    hookBytes[0] === 0x50 && hookBytes[1] === 0x4b && hookBytes[2] === 0x03 && hookBytes[3] === 0x04);
  const archive = zip.readArchive(hookBytes);
  check('ZIP contains VERSION and Content/score.gpif entries',
    archive.entries.some((e) => e.name === 'VERSION') &&
    archive.entries.some((e) => e.name === 'Content/score.gpif'),
    JSON.stringify(archive.entries.map((e) => e.name)));
  check('every ZIP entry is STORE (method 0, compressedSize === uncompressedSize)',
    archive.entries.length >= 2 && archive.entries.every((e) => e.method === 0 && e.compressedSize === e.uncompressedSize),
    JSON.stringify(archive.entries.map((e) => ({ n: e.name, m: e.method, cs: e.compressedSize, us: e.uncompressedSize }))));

  const dec = new TextDecoder('utf-8');
  const versionEntry = archive.entries.find((e) => e.name === 'VERSION');
  const scoreEntry = archive.entries.find((e) => e.name === 'Content/score.gpif');
  const versionText = versionEntry ? dec.decode(versionEntry.data) : '';
  const gpifXml = scoreEntry ? dec.decode(scoreEntry.data) : '';
  check('VERSION entry holds exactly "7.0"',
    versionText === '7.0' && versionEntry.data.length === 3, JSON.stringify(versionText));
  check('Content/score.gpif has exactly one <GPVersion>7.0</GPVersion> and no other GPVersion',
    gpifXml.split('<GPVersion>7.0</GPVersion>').length === 2 &&
    (gpifXml.match(/<GPVersion>/g) || []).length === 1);

  const rep = hookResult.report;
  check('report metadata: version 7.0, container ZIP, .gp filename, byte count matches bytes length',
    !!rep && rep.version === '7.0' && rep.container === 'ZIP' &&
    /\.gp$/i.test(rep.fileName) && !/\.(gpx|gp5)$/i.test(rep.fileName) &&
    rep.bytes === hookBytes.length && Number(rep.stats && rep.stats.bars) > 0 &&
    rep.fileName.includes('Северное сияние'),
    JSON.stringify(rep));

  // Дефолтный GP6 writer внутри STRUCHORD не испорчен gpVersion 7.0:
  check('default GP6 export (gpExportBytes / .gpx) still exposed separately and unaffected',
    typeof w.gpExportBytes === 'function' && typeof w.exportGuitarPro === 'function');

  // --- 4. Диалог форматов: пятая кнопка Guitar Pro 7 (.gp), порядок кнопок, иконка, клики ---
  w.exportSong();
  await wait(60);
  const dlg = formatDialog();
  check('window.exportSong() opens format dialog with gpExportGp7Btn',
    !!dlg && (() => { const h3 = dlg.querySelector('h3'); return !h3 || h3.textContent.trim() === 'Экспорт песни'; })());
  const buttonIds = dlg ? Array.from(dlg.querySelectorAll('button')).map((b) => b.id) : [];
  check('dialog buttons order: Struchord, GP6, GP5, MIDI, GP7, then Cancel',
    JSON.stringify(buttonIds) === JSON.stringify([
      'gpExportStruchordBtn', 'gpExportGpBtn', 'gpExportGp5Btn', 'gpExportMidiBtn',
      'gpExportGp7Btn', 'gpExportCancelBtn',
    ]), JSON.stringify(buttonIds));

  const gp7Btn = dlg && dlg.querySelector('#gpExportGp7Btn');
  const gp7Icon = gp7Btn && gp7Btn.querySelector('i');
  check('GP7 button is visible, 5th format button, caption Guitar Pro 7 (.gp), icon ti ti-music',
    !!gp7Btn && !gp7Btn.hidden && w.getComputedStyle(gp7Btn).display !== 'none' &&
    gp7Btn.parentElement.parentElement.querySelectorAll(':scope > div > button').length === 5 &&
    gp7Btn.textContent.includes('Guitar Pro 7 (.gp)') &&
    !!gp7Icon && gp7Icon.classList.contains('ti') && gp7Icon.classList.contains('ti-music'),
    gp7Btn ? gp7Btn.outerHTML.slice(0, 200) : 'no button');

  w.__gp7ExportCalls = 0;
  const savedExportGuitarPro7 = w.exportGuitarPro7;
  w.exportGuitarPro7 = function () { w.__gp7ExportCalls += 1; return { ok: true }; };
  gp7Btn.click();
  await wait(30);
  check('clicking #gpExportGp7Btn closes format dialog and calls window.exportGuitarPro7()',
    w.__gp7ExportCalls === 1 && !formatDialog());
  w.exportSong();
  await wait(30);
  const dlg2 = formatDialog();
  if (dlg2) dlg2.querySelector('#gpExportCancelBtn').click();
  await wait(30);
  check('clicking #gpExportCancelBtn closes dialog without exporting',
    !formatDialog() && w.__gp7ExportCalls === 1);
  w.exportGuitarPro7 = savedExportGuitarPro7;

  // --- 5. Скачивание .gp через window.exportGuitarPro7 и отложенный revokeObjectURL ---
  const lateTimers = [];
  const revokedUrls = [];
  let lastCreatedBlob = null;
  let createdUrlCounter = 0;
  const testUrl = 'blob:gp7-b136-download-test';
  const origSetTimeout = w.setTimeout;
  w.setTimeout = function (fn, ms) {
    if (Number(ms) === 60000) {
      lateTimers.push(fn);
      return { unref() {} };
    }
    return origSetTimeout.call(w, fn, ms);
  };
  w.URL.createObjectURL = function (blob) {
    lastCreatedBlob = blob;
    createdUrlCounter += 1;
    return testUrl + '-' + createdUrlCounter;
  };
  w.URL.revokeObjectURL = function (u) { revokedUrls.push(String(u)); };
  // Подменим URL на кастомный только для вызова exportGuitarPro7? Нет: URL в window глобальный, создадим явный алиас через eval на текущих функциях:
  const clicksBeforeDownload = w.__clicks.length;
  const dlReport = w.exportGuitarPro7();
  w.setTimeout = origSetTimeout;

  const downloadedUrl = dlReport ? `${testUrl}-${createdUrlCounter}` : '';
  const dlClicks = w.__clicks.slice(clicksBeforeDownload);
  check('window.exportGuitarPro7() returns report and downloads one .gp anchor to created blob URL',
    !!dlReport && /\.gp$/i.test(dlReport.fileName) &&
    dlClicks.length === 1 && dlClicks[0].download === dlReport.fileName &&
    dlClicks[0].href === downloadedUrl && !!lastCreatedBlob &&
    lastCreatedBlob.size === dlReport.bytes, JSON.stringify({ fileName: dlReport && dlReport.fileName, clicks: dlClicks }));

  check('revokeObjectURL is NOT called synchronously for downloaded .gp URL (60s delay scheduled instead)',
    lateTimers.length === 1 && !revokedUrls.includes(downloadedUrl),
    JSON.stringify({ lateTimers: lateTimers.length, revokedUrls }));
  if (lateTimers[0]) lateTimers.shift()();
  check('revoking fires when the delayed timer callback runs (exactly once)',
    revokedUrls.filter((u) => u === downloadedUrl).length === 1, JSON.stringify(revokedUrls));

  // Отчёт об экспорте закрываем штатной кнопкой «Готово»
  const expRepModal = reportModal();
  check('export opens «Отчёт об экспорте» with GP 7.0 summary and closes by Готово',
    !!expRepModal && expRepModal.textContent.includes('Отчёт об экспорте') &&
    expRepModal.textContent.includes('версия GP 7.0') && expRepModal.textContent.includes(dlReport.fileName));
  if (expRepModal) expRepModal.querySelector('#gpExportReportClose').click();
  await wait(30);
  check('export report modal closed cleanly', !reportModal());

  // --- 6. Открытие скачанного .gp обратно через importSong ---
  const downloadedBytes = await readBlobBytes(lastCreatedBlob);
  check('downloaded Blob bytes match the generated ZIP bytes and size',
    downloadedBytes.length === dlReport.bytes &&
    zip.readArchive(downloadedBytes).entries.some((e) => e.name === 'Content/score.gpif'));

  const snapshotCode = `JSON.stringify((function(){
    var rows = [];
    sections.forEach(function(s){
      var chords = [];
      (s.squares || []).forEach(function(q){
        (q.events || []).forEach(function(e){ chords.push(e.chord); });
      });
      rows.push([s.type, chords]);
    });
    return { title: DOM.songTitle.value, artist: DOM.songArtist.value, rows: rows };
  })())`;
  const beforeImportSong = w.eval(snapshotCode);

  const impPromise = w.importSong(new w.File([downloadedBytes], dlReport.fileName, { type: 'application/octet-stream' }));
  check('importSong returns a Promise and importSong === struchordInternalImport',
    impPromise instanceof w.Promise && typeof impPromise.then === 'function' && w.importSong === w.struchordInternalImport);
  let rejectedErr = null;
  await impPromise.then(() => {}, (err) => { rejectedErr = err; });
  check('importSong promise resolves without rejection for exported .gp', rejectedErr === null, String(rejectedErr));

  const trackList = await waitFor(() => w.document.querySelector('#gp35TrackList'), 'GP7-8 import preview');
  const previewModal = trackList.closest('.strum-modal-content');
  const previewHeading = previewModal.querySelector('h3').textContent.trim();
  const trackBoxes = trackList.querySelectorAll('input[type="checkbox"]');
  check('re-importing exported .gp opens «Импорт Guitar Pro 7–8» preview with tracks',
    previewHeading === 'Импорт Guitar Pro 7–8' && trackBoxes.length >= 1, previewHeading + ' boxes=' + trackBoxes.length);
  check('preview does not modify current song before confirmation',
    beforeImportSong === w.eval(snapshotCode));

  // Подтверждаем импорт и проверяем, что аккорды песни вернулись
  const confirmBtn = Array.from(previewModal.querySelectorAll('button'))
    .find((b) => b.textContent.trim() === 'Импортировать');
  check('preview has «Импортировать» button', !!confirmBtn);
  if (confirmBtn) confirmBtn.click();
  const impReport = await waitFor(importReportModal, 'import report modal after roundtrip');
  check('roundtrip import reaches «Отчёт об импорте Guitar Pro» modal', !!impReport);
  const impDoneBtn = Array.from(impReport.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Готово');
  if (impDoneBtn) impDoneBtn.click();
  await wait(80);

  const afterImportState = JSON.parse(w.eval(`JSON.stringify((function(){
    var sectionTypes = sections.map(function(s){ return s.type; });
    var partNotes = 0;
    songParts.forEach(function(p){
      Object.keys(p.rolls || {}).forEach(function(k){ partNotes += (p.rolls[k] || []).length; });
      Object.keys(p.pitchRolls || {}).forEach(function(k){ partNotes += (p.pitchRolls[k] || []).length; });
    });
    return { sectionsCount: sections.length, sectionTypes: sectionTypes, partNotes: partNotes, partsCount: songParts.length };
  })())`));
  check('roundtrip import restores Verse/Chorus sections and part notes from exported .gp',
    afterImportState.sectionsCount === 2 &&
    afterImportState.sectionTypes.indexOf('Verse') !== -1 &&
    afterImportState.sectionTypes.indexOf('Chorus') !== -1 &&
    afterImportState.partsCount >= 1 && afterImportState.partNotes >= 1,
    JSON.stringify(afterImportState));

  check('no uncaught jsdom errors during B-136 GP7 export suite',
    domErrors.length === 0, domErrors.slice(0, 5).join(' | '));

  console.log(`\nитого: ${pass} ok, ${fail} FAIL`);
  w.close();
  process.exit(fail ? 1 : 0);
})().catch((error) => {
  console.error(error && error.stack || error);
  try { w.close(); } catch (_) {}
  process.exit(1);
});
