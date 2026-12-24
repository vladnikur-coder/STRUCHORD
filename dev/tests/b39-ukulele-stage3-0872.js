#!/usr/bin/env node
'use strict';
// 0.872 · B-39 Этап 3, волна 3.
//
// Три вещи, которых не хватало волне 2:
//   1. B-136 (решение владельца): связка «вставка ↔ партия» («В партию»/«Из партии»)
//      вырезана; здесь проверяется, что сама таб-вставка осталась рабочей;
//   2. четыре строя укулеле живут в сохранённом файле и в экспорте
//      (до 0.872 санитайзер проверял укулельную партию по гитарным пресетам
//      и молча возвращал High G — Low G, баритон и Canadian терялись);
//   3. старые песни сохраняются бит-в-бит: база снята с 0.871
//      (dev/fixtures/b39-save-baseline-0872.json, генератор
//      dev/tools/gen-save-baseline-0872.js).
//
// Запуск: node dev/tests/b39-ukulele-stage3-0872.js

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const crypto = require('crypto');
const { JSDOM, VirtualConsole } = require('jsdom');
const codec = require('../gpx-bcfz-runtime');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = fs.readFileSync(path.join(ROOT, 'STRUCHORD.html'), 'utf8');
const SW = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const README = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
const ROADMAP = fs.readFileSync(path.join(ROOT, 'ROADMAP.md'), 'utf8');
const BASELINE = JSON.parse(fs.readFileSync(path.join(ROOT, 'dev', 'fixtures', 'b39-save-baseline-0872.json'), 'utf8'));
const FIXTURES = Object.keys(BASELINE.fixtures);

let passed = 0;
function ok(msg) {
  passed++;
  console.log('  ok  ' + msg);
}
function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

// =====================================================================
// 1. Статические инварианты 0.872
// =====================================================================
{
  // 0.909: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  // 0.910: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  assert(HTML.includes('ver 0.913'), 'STRUCHORD.html header is ver 0.910');
  assert(SW.includes("const CACHE_NAME = 'struchord-v913';"), 'sw.js CACHE_NAME is struchord-v910');
  assert(README.includes('`0.913`'), 'README header is 0.906');
  assert(ROADMAP.includes('**0.913**'), 'ROADMAP header is 0.906');

  assert(!HTML.includes('data-tab-to-part') && !HTML.includes('data-tab-from-part'), 'кнопок переноса «В партию» / «Из партии» нет');
  assert(!HTML.includes('function tabInsertMoveToPart(') && !HTML.includes('function tabInsertFillFromPart('), 'функции переноса вырезаны');
  assert(HTML.includes('function tabInsertEditNotes(secId, sqId, label, mutate) {'), 'общая функция правки нот таб-вставки сохранена');
  assert(HTML.includes('const tuningTable = partTuningTable(inst);'),
    'санитайзер партий берёт таблицу строёв роли (укулеле — своя)');
  assert(!HTML.includes("const tuningTable = inst === 'bass' ? PART_BASS_TUNINGS : TUNER_TUNINGS;"),
    'гитарная таблица больше не применяется к укулеле');
  ok('Статика 0.872/B-136: версии, переносы в партию вырезаны, правка нот вставки и таблица строёв роли в санитайзере сохранены');
}

// =====================================================================
// Живой стенд
// =====================================================================
function makeDom() {
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { throw new Error('jsdom: ' + e.message); });
  return new JSDOM(HTML, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://localhost/?view=editor', virtualConsole: vc,
    beforeParse(w) {
      w.TextEncoder = TextEncoder;
      w.TextDecoder = TextDecoder;
      w.HTMLCanvasElement.prototype.getContext = () => new Proxy({ measureText: () => ({ width: 10 }), createLinearGradient: () => ({ addColorStop() {} }) }, { get: (o, k) => (k in o ? o[k] : () => {}) });
      w.URL.createObjectURL = () => 'blob:stage3-test';
      w.URL.revokeObjectURL = () => {};
      w.HTMLAnchorElement.prototype.click = () => {};
      w.confirm = () => true;
      w.alert = () => {};
      w.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 8);
    },
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function boot(song) {
  const dom = makeDom();
  const w = dom.window;
  await sleep(250);
  if (song) {
    w.localStorage.setItem('struchord_songs', JSON.stringify([song]));
    w.loadSong(0);
    await sleep(200);
  }
  return { dom, w, doc: w.document };
}

function click(w, doc, selector) {
  const el = doc.querySelector(selector);
  assert(el, `кнопка ${selector} есть в редакторе`);
  el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
}

function baseSong(title, sections, parts) {
  return {
    schemaVersion: 9, metadata: { title, artist: 'STRUCHORD' }, bpm: 120, globalTimeSig: '4/4',
    globalKey: 'C', keyMode: 'manual', tuning: 'e-std', tuningNotes: null,
    parts: parts || [], sections,
  };
}

function gpxXml(w) {
  const result = w.gpExportBytes();
  const files = codec.readContainer(Uint8Array.from(result.bytes)).entries;
  const file = files.find((f) => f.name === 'score.gpif');
  return new TextDecoder().decode(file.data || file.bytes);
}

async function main() {
  // -------------------------------------------------------------------
  // 2–4. B-136: самостоятельная таб-вставка после вырезания переносов в партию
  // -------------------------------------------------------------------
  {
    const preexistingPart = {
      id: 'p-uke', name: 'Укулеле', instrument: 'ukulele', tuning: 'uke-baritone', viewMode: 'tab', visible: true,
      pitchRolls: {},
      rolls: { 101: [{ start: 1, dur: 1, string: 1, fret: 2 }] },
    };
    const song = baseSong('stage3 cut transfer', [{
      id: 101, type: 'Verse', repeat: 1, squares: [
        { id: 102, type: 'tab', beats: 4, repeat: 1, events: [], notes: [{ start: 0, dur: 1, string: 0, fret: 3 }], tabInstrument: 'guitar' },
        { id: 103, type: 'tab', beats: 4, repeat: 1, events: [],
          notes: [{ start: 0, dur: 1, string: 0, fret: 0 }, { start: 2, dur: 1, string: 2, fret: 3 }],
          tabInstrument: 'ukulele', tabTuning: 'uke-high-g' },
        { id: 105, repeat: 1, events: [
          { chord: 'Am', span: 2, timeSig: null },
          { chord: '', span: 2, timeSig: null, isTab: true, tabNotes: [{ start: 0, dur: 0.5, string: 1, fret: 1 }], tabInstrument: 'ukulele', tabTuning: 'uke-low-g' },
        ] },
      ],
    }], [preexistingPart]);
    const { dom, w, doc } = await boot(song);
    const partsBeforeJson = JSON.stringify(w.eval('songParts'));

    // Квадратная укулельная вставка: только «Отмена» и «Применить», «Применить» пишет в песню.
    w.openTabInsertEditor(101, 103);
    await sleep(350);
    const editorRoot = doc.querySelector('.tab-insert-editor');
    assert(editorRoot, 'редактор вставки открылся');
    const buttons = Array.from(editorRoot.querySelectorAll('.tab-editor-actions button'));
    assert.strictEqual(buttons.length, 2, 'в панели действий осталось ровно две кнопки');
    assert.strictEqual(buttons[0].getAttribute('data-tab-cancel') !== null, true, 'первая — Отмена');
    assert.strictEqual(buttons[1].getAttribute('data-tab-apply') !== null, true, 'вторая — Применить');
    assert.strictEqual(buttons.map((b) => b.textContent.trim()).join('|'), 'Отмена|Применить', 'подписи «Отмена» и «Применить»');
    assert(buttons.every((b) => !b.hidden), 'обе кнопки видимы');
    assert(!doc.querySelector('[data-tab-to-part]') && !doc.querySelector('[data-tab-from-part]'), 'кнопок «В партию» / «Из партии» в DOM нет');

    // Общая правка нот вставки (та же функция tabInsertEditNotes, которую используют поля редактора) + «Применить».
    assert.strictEqual(w.tabInsertSetFret(101, 103, 0, 5), true, 'лад первой ноты в черновике изменён через tabInsertSetFret');
    click(w, doc, '[data-tab-apply]');
    await sleep(300);
    assert(!doc.querySelector('.tab-insert-editor'), 'после «Применить» редактор закрыт');
    const afterApply = w.tabInsertTarget(101, 103);
    assert(afterApply && afterApply.sq.type === 'tab', 'вставка-квадрат осталась на месте в песне');
    assert.strictEqual(JSON.stringify(afterApply.sq.notes.map((n) => [n.string, n.fret])), JSON.stringify([[0, 5], [2, 3]]),
      'новый лад записан в ноты вставки, строй/ноты укулеле не повреждены');

    // Правка прямо в сохранённой вставке при закрытом редакторе — тот же tabInsertEditNotes работает и вне окна.
    assert.strictEqual(w.tabInsertSetFret(101, 103, 0, 4), true, 'при закрытом окне лад правится прямо в песне');
    assert.strictEqual(w.tabInsertTarget(101, 103).sq.notes[0].fret, 4, 'в песне записан лад 4');

    // Ячеечная вставка (таб внутри события аккордового квадрата) открывается через свой редактор с теми же двумя кнопками.
    w.openTabInsertEditor(101, 105, { ei: 1 });
    await sleep(350);
    const cellEditor = doc.querySelector('.tab-insert-editor');
    assert(cellEditor, 'редактор ячеечной вставки открылся');
    assert.strictEqual(cellEditor.querySelectorAll('.tab-editor-actions button').length, 2, 'в ячеечной вставке тоже только «Отмена» и «Применить»');
    assert(!doc.querySelector('[data-tab-to-part]') && !doc.querySelector('[data-tab-from-part]'), 'в ячеечной вставке нет кнопок переноса');
    assert.strictEqual(w.tabInsertSetFret(101, 105, 0, 2), true, 'лад ячеечной таб-вставки изменён в черновике');
    click(w, doc, '[data-tab-apply]');
    await sleep(300);
    assert(!doc.querySelector('.tab-insert-editor'), 'редактор ячеечной вставки закрыт после «Применить»');
    const cellTarget = w.tabInsertTarget(101, 105, 1);
    assert(cellTarget && cellTarget.ev.isTab === true && cellTarget.ev.tabNotes[0].fret === 2, 'tabNotes ячейки обновлены, таб-ячейка на месте');

    // Партии не получили чужих нот и ничего не удалили: модель партий жива как была.
    assert.strictEqual(JSON.stringify(w.eval('songParts')), partsBeforeJson, 'модель партий не изменилась');
    assert(w.tabInsertTarget(101, 102) && w.tabInsertTarget(101, 102).sq.notes[0].fret === 3, 'соседняя гитарная вставка цела');

    ok('Таб-вставка без переноса в партию: квадратная и ячеечная вставки редактируются и сохраняются, партии не тронуты');
    dom.window.close();
  }

  // -------------------------------------------------------------------
  // 5. Четыре строя: сохранение, перезагрузка и экспорт
  // -------------------------------------------------------------------
  {
    const tunings = [
      ['uke-high-g', '67 60 64 69'],
      ['uke-low-g', '55 60 64 69'],
      ['uke-baritone', '50 55 59 64'],
      ['uke-canadian', '69 62 66 71'],
    ];
    const { dom, w } = await boot(null);
    for (const [tuning, pitches] of tunings) {
      const song = baseSong('stage3 ' + tuning, [{
        id: 101, type: 'Verse', repeat: 1, squares: [
          { id: 102, type: 'tab', beats: 4, repeat: 1, events: [], notes: [{ start: 0, dur: 1, string: 0, fret: 0 }],
            tabInstrument: 'ukulele', tabTuning: tuning },
        ],
      }], [{
        id: 'p-uke', name: 'Укулеле', instrument: 'ukulele', tuning, viewMode: 'tab', visible: true,
        pitchRolls: {}, rolls: { 101: [{ start: 0, dur: 1, string: 0, fret: 3 }] },
      }]);
      w.localStorage.setItem('struchord_songs', JSON.stringify([song]));
      w.loadSong(0);
      await sleep(180);
      assert.strictEqual(w.partActivePart().tuning, tuning, `${tuning}: строй не сброшен при загрузке`);
      const xml = gpxXml(w);
      assert(new RegExp('<Pitches>' + pitches + '</Pitches>').test(xml), `${tuning}: GPX пишет <Pitches>${pitches}</Pitches>`);

      const saving = w.saveCurrentSong();
      if (saving && typeof saving.then === 'function') await saving;
      await sleep(150);
      const stored = JSON.parse(w.localStorage.getItem('struchord_songs') || '[]');
      assert.strictEqual((stored[0].parts || [])[0].tuning, tuning, `${tuning}: строй записан в файл`);
      w.loadSong(0);
      await sleep(150);
      assert.strictEqual(w.partActivePart().tuning, tuning, `${tuning}: строй пережил перезагрузку файла`);
    }
    ok('Четыре строя укулеле: загрузка → GPX → сохранение → перезагрузка, ничего не откатывается в High G');
    dom.window.close();
  }

  // -------------------------------------------------------------------
  // 6. Старые песни: сохранение бит-в-бит с 0.871
  // -------------------------------------------------------------------
  {
    // Каждый фикстур — в свежем стенде: база снята так же, а «источник»
    // библиотеки от прошлой песни иначе включил бы диалог переименования.
    for (const fixture of FIXTURES) {
      const { dom, w } = await boot(null);
      const raw = fs.readFileSync(path.join(ROOT, 'dev', 'fixtures', fixture), 'utf8');
      const song = JSON.parse(raw);
      w.localStorage.setItem('struchord_songs', JSON.stringify([song]));
      w.loadSong(0);
      await sleep(180);
      const saving = w.saveCurrentSong();
      if (saving && typeof saving.then === 'function') await saving;
      await sleep(150);
      const stored = JSON.parse(w.localStorage.getItem('struchord_songs') || '[]');
      assert(stored.length === 1, `${fixture}: песня сохранилась`);
      const saved = { ...stored[0] };
      delete saved.date; // метка сохранения по определению новая
      const text = JSON.stringify(saved);
      const expected = BASELINE.fixtures[fixture];
      assert.strictEqual(Buffer.byteLength(text, 'utf8'), expected.bytes, `${fixture}: та же длина, что на 0.871`);
      assert.strictEqual(sha256(text), expected.sha256, `${fixture}: те же байты, что на 0.871`);
      dom.window.close();
    }
    ok('Миграция: все пять фикстур сохраняются бит-в-бит с базой 0.871');
  }

  console.log(`\n${passed} groups passed, 0 failed`);
}

main().catch((err) => {
  console.error('\nFAILED: ' + (err && err.stack ? err.stack : err));
  process.exit(1);
});
