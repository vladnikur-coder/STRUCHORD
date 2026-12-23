#!/usr/bin/env node
/**
 * 0.907 · Регрессионный тест:
 *   1. Копирование ячейки/таба при зажатом Option (Alt) во время перетаскивания:
 *      - аккорд внутри своего ряда (в том числе вплотную к исходнику) — исходник на месте,
 *        копия встаёт по целевому индексу, окна ритм-рисунков соседей и хват источника целы,
 *        данные дорожек клонируются через trackAliases, Ctrl+Z отменяет копию за 1 шаг;
 *      - аккорд в другой ряд и в пустой зазор (отдельный такт);
 *      - таб-ячейка (tab-cell) и таб-строка (tab-row);
 *      - отдельный такт многотактового таб-блока (tab-bar) внутри блока и в ряд аккордов;
 *      - живое переключение altKey при pointerdown/pointermove/keydown/keyup.
 *   2. Звук ноты как в Guitar Pro при вводе цифры в редакторе табов:
 *      - ввод цифры (0..9) с клавиатуры и нажатием кнопки [data-tab-digit] сразу вызывает
 *        getAudioContext() + resume() + pluckString() с точной частотой струны/лада;
 *      - быстрый двузначный ввод (1 → 2 = 12) проигрывает 1-й лад и сразу следом 12-й (2× частота);
 *      - повторное нажатие той же цифры на уже стоящей ноте тоже озвучивает ноту;
 *      - работает как для гитары, так и для 4-струнного укулеле (домен ukulele, нейлон);
 *      - fallback-путь tabAtPutFretCore и playTabNote тоже используют getAudioContext() и домен.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = fs.readFileSync(path.join(ROOT, 'STRUCHORD.html'), 'utf8');
const SW = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const README = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
const ROADMAP = fs.readFileSync(path.join(ROOT, 'ROADMAP.md'), 'utf8');
const CHANGELOG = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');

function ok(name) { console.log('  ok ', name); }

// 1. Статика: версии и ключевые механизмы 0.907
{
  // 0.909: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  // 0.910: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  assert(HTML.includes('ver 0.912'), 'STRUCHORD.html header is ver 0.910');
  assert(SW.includes("const CACHE_NAME = 'struchord-v912';"), 'sw.js CACHE_NAME is struchord-v910');
  assert(README.includes('`0.912`'), 'README header is 0.907');
  assert(ROADMAP.includes('**0.912**'), 'ROADMAP header is 0.907');
  assert(CHANGELOG.includes('## 0.908'), 'CHANGELOG has 0.907 entry');

  assert(HTML.includes('function dragSetCopyMode('), 'dragSetCopyMode helper exists');
  assert(HTML.includes('body.is-drag-moving.is-drag-copy'), 'copy cursor CSS rule exists');
  assert(HTML.includes('#dragChip.is-copy'), 'copy chip CSS rule exists');
  assert(HTML.includes('opts && opts.trackAliases'), 'songStore forwards trackAliases');
  assert(HTML.includes('function tabPlayNoteAtEditor('), 'tabPlayNoteAtEditor helper exists');
  ok('Статика 0.907: версии, CSS/логика Option-копирования и озвучивание ввода цифр в табах');
}

function boot() {
  let raw = HTML;
  for (const f of ['keyboard-audio.js', 'keyboard-accompaniment.js']) {
    const tag = `<script src="./${f}"></script>`;
    if (raw.includes(tag)) {
      raw = raw.replace(tag, () => `<script>${fs.readFileSync(path.join(ROOT, f), 'utf8')}</script>`);
    }
  }
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', (e) => {
    if (!/Could not parse CSS|Not implemented/.test(e.message)) errors.push(e.message);
  });
  const dom = new JSDOM(raw, {
    url: 'http://127.0.0.1:8080/STRUCHORD.html',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(win) {
      win.matchMedia = () => ({
        matches: false, addListener() {}, removeListener() {},
        addEventListener() {}, removeEventListener() {},
      });
      win.HTMLCanvasElement.prototype.getContext = () => ({
        font: '', measureText: () => ({ width: 8 }),
        clearRect() {}, beginPath() {}, arc() {}, fill() {}, stroke() {},
        moveTo() {}, lineTo() {}, closePath() {}, save() {}, restore() {},
        translate() {}, rotate() {}, fillText() {}, strokeText() {},
        setTransform() {}, scale() {},
        createLinearGradient: () => ({ addColorStop() {} }),
      });
    },
  });
  const win = dom.window;
  win.requestAnimationFrame = (fn) => setTimeout(fn, 0);
  win.cancelAnimationFrame = (id) => clearTimeout(id);
  return { dom, win, errors };
}

(async () => {
  const { dom, win, errors } = boot();
  for (let i = 0; i < 60 && win.eval("typeof startNewSongFromHome !== 'function'"); i++) {
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.strictEqual(win.eval("typeof startNewSongFromHome"), 'function', 'app booted');

  // Подставляем шпионский AudioContext в jsdom для проверки озвучивания цифр
  win.eval(`
    window.__audioSpies = { resumed: 0, plucks: [] };
    window.AudioContext = function MockAudioContext() {
      this.state = 'suspended';
      this.currentTime = 1.0;
      this.resume = () => {
        window.__audioSpies.resumed++;
        this.state = 'running';
        return Promise.resolve();
      };
    };
    window.__origPluckString = pluckString;
    pluckString = function(ctx, opts) {
      window.__audioSpies.plucks.push({
        freq: opts.freq,
        gain: opts.gain,
        duration: opts.duration,
        instrument: opts.instrument || 'guitar',
        sound: opts.sound || null,
      });
    };
  `);

  // 2. Option-drag копирование аккорда внутри своего ряда, в другой ряд и в новый квадрат
  {
    const res = JSON.parse(win.eval(`JSON.stringify((() => {
      const check = (cond, msg) => { if (!cond) throw new Error(msg); };
      startNewSongFromHome();
      sections = [
        {
          id: 1, name: 'Куплет', repeat: 1, bpm: 120, timeSig: '4/4',
          squares: [
            {
              id: 10, repeat: 1, customBeats: null,
              events: [
                { chord: 'Am', span: 2, timeSig: null, fingering: '0,0,2,2,1,0' },
                { chord: 'F', span: 2, timeSig: null },
              ],
            },
            {
              id: 20, repeat: 1, customBeats: null,
              events: [
                { chord: 'C', span: 2, timeSig: null },
                { chord: 'G', span: 2, timeSig: null },
              ],
            },
          ],
        },
      ];
      nextId = 100;
      const T = window.StruChordTracks;
      const mainId = T.addTrack('guitar', false);
      const keysId = T.addTrack('keys', false);
      T.setActive(keysId);
      T.setTrackChord(keysId, '1:10:0', 'Am9');
      T.setVoicing(keysId, '1:10:0', 2);
      T.setTrackChord(keysId, '1:10:1', 'Fmaj7');
      T.setActive(mainId);

      preferredFingeringByChord.clear();
      preferredFingeringByChord.set('Am|1|10|0', '0,0,2,2,1,0');
      render();

      // А. Копирование Am (ei=0) вплотную после себя / в конец того же ряда (drop ei=2, copy=true)
      const stSame = { kind: 'chord', secId: 1, sqId: 10, ei: 0, copy: true };
      const targetEnd = dragDropTarget({ ...stSame, cellTarget: { secId: 1, sqId: 10, ei: 2 } });
      check(targetEnd.ei === 2, 'dragDropTarget при copy=true не вычитает индекс источника: ' + targetEnd.ei);
      check(dragDropSame(stSame, { kind: 'cell', secId: 1, sqId: 10, ei: 1 }) === false,
        'dragDropSame при copy=true разрешает вставку вплотную к исходнику');
      const okSame = dragMoveCommit(stSame, targetEnd);
      const sq10Chords = sections[0].squares[0].events.map((e) => e.chord);
      const tKeys = T.track(keysId);
      const sameCopyTrack = tKeys.chords['1:10:0'] === 'Am9' && tKeys.chords['1:10:2'] === 'Am9'
        && tKeys.voicings['1:10:0'] === 2 && tKeys.voicings['1:10:2'] === 2;
      const neighborPatternKept = tKeys.chords['1:10:1'] === 'Fmaj7';
      const srcPinKept = preferredFingeringByChord.get('Am|1|10|0') === '0,0,2,2,1,0';

      // Б. Отмена (Ctrl+Z) удаляет только копию, источник не задет
      undoEdit();
      const afterUndoChords = sections[0].squares[0].events.map((e) => e.chord);
      const tKeysAfterUndo = T.track(keysId);
      const afterUndoNoCopyKey = !tKeysAfterUndo.chords['1:10:2'] && tKeysAfterUndo.chords['1:10:0'] === 'Am9';

      // В. Копирование Am (ei=0) во второй квадрат перед G (ei=1) и вынос копии в новый такт
      const okOther = dragMoveCommit(
        { kind: 'chord', secId: 1, sqId: 10, ei: 0, copy: true },
        { kind: 'cell', secId: 1, sqId: 20, ei: 1 }
      );
      const sq20Chords = sections[0].squares[1].events.map((e) => e.chord);
      const tKeysAfterOther = T.track(keysId);
      const otherCopyTrack = tKeysAfterOther.chords['1:20:1'] === 'Am9' && tKeysAfterOther.chords['1:10:0'] === 'Am9';

      const okRow = dragMoveCommit(
        { kind: 'chord', secId: 1, sqId: 10, ei: 0, copy: true },
        { kind: 'row', secId: 1, index: 2 }
      );
      const sqCountAfterRow = sections[0].squares.length;
      const newSqChords = sections[0].squares[2].events.map((e) => e.chord);

      return {
        okSame,
        sq10Chords: Array.from(sq10Chords),
        sameCopyTrack,
        neighborPatternKept,
        srcPinKept,
        afterUndoChords: Array.from(afterUndoChords),
        afterUndoNoCopyKey,
        okOther,
        sq20Chords: Array.from(sq20Chords),
        otherCopyTrack,
        okRow,
        sqCountAfterRow,
        newSqChords: Array.from(newSqChords),
        sq10StillIntact: Array.from(sections[0].squares[0].events.map((e) => e.chord)),
      };
    })())`));

    assert.strictEqual(res.okSame, true);
    assert.deepStrictEqual(res.sq10Chords, ['Am', 'F', 'Am']);
    assert.strictEqual(res.sameCopyTrack, true, 'данные дорожки клонированы на копию ячейки без потери источника');
    assert.strictEqual(res.neighborPatternKept, true, 'данные дорожки соседа F остались на месте');
    assert.strictEqual(res.srcPinKept, true, 'запомненный хват исходного Am сохранён');
    assert.deepStrictEqual(res.afterUndoChords, ['Am', 'F']);
    assert.strictEqual(res.afterUndoNoCopyKey, true, 'Ctrl+Z убрал данные скопированной ячейки и оставил источник');
    assert.strictEqual(res.okOther, true);
    assert.deepStrictEqual(res.sq20Chords, ['C', 'Am', 'G']);
    assert.strictEqual(res.otherCopyTrack, true, 'данные дорожки клонированы в другой квадрат');
    assert.strictEqual(res.okRow, true);
    assert.strictEqual(res.sqCountAfterRow, 3);
    assert.deepStrictEqual(res.newSqChords, ['Am']);
    assert.deepStrictEqual(res.sq10StillIntact, ['Am', 'F']);
    ok('Копирование аккорда (Option): в свой ряд, в другой ряд, в отдельный такт, trackAliases и Undo');
  }

  // 3. Option-drag копирование tab-cell, tab-row и 1 такта из tab-bar
  {
    const res = JSON.parse(win.eval(`JSON.stringify((() => {
      startNewSongFromHome();
      sections = [
        {
          id: 1, name: 'Припев', repeat: 1, bpm: 120, timeSig: '4/4',
          squares: [
            {
              id: 100, type: 'tab', repeat: 1, beats: 8, customBeats: null, events: [],
              notes: [
                { start: 0, string: 0, fret: 5, dur: 1 },
                { start: 4, string: 1, fret: 7, dur: 1 },
              ],
            },
            {
              id: 200, repeat: 1, customBeats: null,
              events: [
                { chord: 'Em', span: 2, timeSig: null },
                { isTab: true, chord: '', span: 2, timeSig: null, tabNotes: [{ start: 0, string: 2, fret: 9, dur: 1 }] },
              ],
            },
          ],
        },
      ];
      nextId = 300;
      render();

      // А. Копия 1-го такта tab-bar в конец того же 2-тактового таб-блока (2 такта -> 3 такта)
      const okBarSame = dragMoveCommit(
        { kind: 'tab-bar', secId: 1, sqId: 100, barIndex: 0, barStart: 0, barEnd: 4, barBeats: 4, copy: true },
        { kind: 'tab-bar', secId: 1, sqId: 100, barIndex: 2 }
      );
      const sq100BeatsAfterSame = sections[0].squares[0].beats;
      const sq100NotesAfterSame = sections[0].squares[0].notes.map((n) => [n.start, n.fret]);

      // Б. Копия 2-го такта tab-bar в ряд аккордов 200 (перед Em, ei=0)
      const okBarToCell = dragMoveCommit(
        { kind: 'tab-bar', secId: 1, sqId: 100, barIndex: 1, barStart: 4, barEnd: 8, barBeats: 4, copy: true },
        { kind: 'cell', secId: 1, sqId: 200, ei: 0 }
      );
      const sq200Types = sections[0].squares[1].events.map((e) => (isInlineTabEvent(e) ? 'tab' : e.chord));

      // В. Копия tab-cell (теперь на ei=2 в sq=200) в начало ряда (ei=0)
      const okCellCopy = dragMoveCommit(
        { kind: 'cell', secId: 1, sqId: 200, ei: 2, copy: true },
        { kind: 'cell', secId: 1, sqId: 200, ei: 0 }
      );
      const sq200AfterCellCopy = sections[0].squares[1].events.map((e) => (isInlineTabEvent(e) ? 'tab:' + e.tabNotes[0].fret : e.chord));

      // Г. Копия tab-row (sq=100) новой строкой в конец секции
      const okRowCopy = dragMoveCommit(
        { kind: 'row', secId: 1, sqId: 100, copy: true },
        { kind: 'row', secId: 1, index: 2 }
      );
      const rowsAfterCopy = sections[0].squares.map((q) => [q.id, q.type || 'chord', q.beats || 0]);

      return {
        okBarSame,
        sq100BeatsAfterSame,
        sq100NotesAfterSame: Array.from(sq100NotesAfterSame),
        okBarToCell,
        sq200Types: Array.from(sq200Types),
        okCellCopy,
        sq200AfterCellCopy: Array.from(sq200AfterCellCopy),
        okRowCopy,
        rowsAfterCopy: Array.from(rowsAfterCopy),
      };
    })())`));

    assert.strictEqual(res.okBarSame, true);
    assert.strictEqual(res.sq100BeatsAfterSame, 12, 'исходный 2-тактовый блок вырос до 3 тактов (12 долей)');
    assert.deepStrictEqual(res.sq100NotesAfterSame, [[0, 5], [4, 7], [8, 5]]);
    assert.strictEqual(res.okBarToCell, true);
    assert.deepStrictEqual(res.sq200Types, ['tab', 'Em', 'tab']);
    assert.strictEqual(res.okCellCopy, true);
    assert.deepStrictEqual(res.sq200AfterCellCopy, ['tab:9', 'tab:7', 'Em', 'tab:9']);
    assert.strictEqual(res.okRowCopy, true);
    assert.strictEqual(res.rowsAfterCopy.length, 3);
    assert.notStrictEqual(res.rowsAfterCopy[2][0], 100, 'скопированная строка получила новый square.id');
    assert.strictEqual(res.rowsAfterCopy[0][2], 12);
    assert.strictEqual(res.rowsAfterCopy[2][2], 12);
    ok('Копирование таба (Option): tab-bar (в свой блок и в ряд), tab-cell и tab-row');
  }

  // 4. Живое отслеживание Option (Alt) через dragSetCopyMode / #dragChip / body.is-drag-copy
  {
    const res = JSON.parse(win.eval(`JSON.stringify((() => {
      const chip = document.createElement('div');
      chip.id = 'dragChip';
      chip.className = 'drag-chip';
      const st = {
        phase: 'active', kind: 'chord', secId: 1, sqId: 200, ei: 0,
        chord: 'Em', beats: 2, notes: [], sec: sections[0], chip, copy: false,
      };
      dragSetCopyMode(st, true);
      const bodyHasCopyOn = document.body.classList.contains('is-drag-copy');
      const chipHasCopyOn = chip.classList.contains('is-copy');
      const chipHtmlOn = chip.innerHTML;
      dragSetCopyMode(st, false);
      const bodyHasCopyOff = document.body.classList.contains('is-drag-copy');
      const chipHasCopyOff = chip.classList.contains('is-copy');
      return { bodyHasCopyOn, chipHasCopyOn, chipHtmlOn, bodyHasCopyOff, chipHasCopyOff };
    })())`));

    assert.strictEqual(res.bodyHasCopyOn, true);
    assert.strictEqual(res.chipHasCopyOn, true);
    assert(res.chipHtmlOn.includes('копия'), 'в чипе появилась пометка копирования: ' + res.chipHtmlOn);
    assert.strictEqual(res.bodyHasCopyOff, false);
    assert.strictEqual(res.chipHasCopyOff, false);
    ok('Живое переключение режима копирования: body.is-drag-copy и #dragChip.is-copy');
  }

  // 5. Звук ноты при вводе цифр в табы (Guitar + Ukulele, 1-значные, 2-значные, повтор, кнопка и fallback)
  {
    const res = JSON.parse(win.eval(`JSON.stringify((() => {
      window.__audioSpies = { resumed: 0, plucks: [] };
      audioCtx = null;

      // Гитара (стандартный строй, 1-я струна E4 ≈ 329.63 Гц)
      const gSec = {
        id: 50, name: 'Таб', repeat: 1, bpm: 120, timeSig: '4/4',
        squares: [
          { id: 501, type: 'tab', repeat: 1, beats: 4, notes: [], customBeats: null, events: [] },
        ],
      };
      sections = [gSec];
      render();

      const editor = {
        secId: 50,
        sqId: 501,
        overlay: document.createElement('div'),
        draft: { beats: 4, notes: [] },
        gpBars: [[{ wholeBar: true, dur: 4, notes: [] }]],
        gpCursor: { bar: 0, index: 0 },
        gpSelection: null,
        history: [],
        forward: [],
      };
      tabInsertEditorState = editor;
      tabAtCursor = { start: 0, string: 0 };

      // 1) Цифра '5' на 1-й струне (E4 * 2^(5/12))
      tabAtLastDigit = null;
      tabGpPut(editor, 5);
      // 2) Повторное нажатие '5' на той же ноте (тоже должно прозвучать как в Guitar Pro!)
      tabAtLastDigit = null;
      tabGpPut(editor, 5);
      // 3) Быстрый ввод '1' затем '2' → 1 лад и 12 лад (2x частота открытой струны)
      tabAtLastDigit = null;
      tabAtInputFret(1);
      tabAtInputFret(2);
      const guitarPlucks = window.__audioSpies.plucks.slice();
      const resumedAfterGuitar = window.__audioSpies.resumed;

      // 4) Укулеле-вставка (4 струны, нейлоновый тембр ukulele)
      window.__audioSpies.plucks = [];
      const uSec = {
        id: 60, name: 'Уку', repeat: 1, bpm: 120, timeSig: '4/4',
        squares: [
          { id: 601, type: 'tab', repeat: 1, beats: 4, notes: [], tabInstrument: 'ukulele', customBeats: null, events: [] },
        ],
      };
      sections = [uSec];
      editor.secId = 60;
      editor.sqId = 601;
      editor.domain = tabInsertDomainFrom(uSec.squares[0]);
      editor.gpBars = [[{ wholeBar: true, dur: 4, notes: [] }]];
      editor.gpCursor = { bar: 0, index: 0 };
      tabAtCursor = { start: 0, string: 0 };
      tabAtLastDigit = null;
      tabGpPut(editor, 3);
      const ukePlucks = window.__audioSpies.plucks.slice();

      // 5) Fallback-режим без gpBars (tabAtPutFretCore)
      window.__audioSpies.plucks = [];
      editor.gpBars = null;
      editor.draft = { beats: 4, notes: [] };
      tabAtCursor = { start: 0, string: 0 };
      tabAtPutFretCore(7);
      const fallbackPlucks = window.__audioSpies.plucks.slice();

      tabInsertEditorState = null;
      return {
        resumedAfterGuitar,
        openString0Freq: tabInsertStringFreqs({ instrument: 'guitar' })[0],
        guitarPlucks: Array.from(guitarPlucks),
        ukePlucks: Array.from(ukePlucks),
        fallbackPlucks: Array.from(fallbackPlucks),
      };
    })())`));

    assert(res.resumedAfterGuitar >= 1, 'getAudioContext + ctx.resume вызваны при вводе первой цифры');
    assert.strictEqual(res.guitarPlucks.length, 4, 'сыграны все 4 ввода цифр: 5, повтор 5, 1 и 12');
    const base0 = res.openString0Freq;
    assert(Math.abs(res.guitarPlucks[0].freq - base0 * Math.pow(2, 5 / 12)) < 0.5, 'частота 5-го лада струны 0 точная');
    assert(Math.abs(res.guitarPlucks[1].freq - base0 * Math.pow(2, 5 / 12)) < 0.5, 'повторная цифра на той же ноте тоже звучит');
    assert(Math.abs(res.guitarPlucks[2].freq - base0 * Math.pow(2, 1 / 12)) < 0.5, 'первая цифра «1» звучит сразу');
    assert(Math.abs(res.guitarPlucks[3].freq - base0 * 2) < 0.5, 'вторая цифра «2» даёт 12-й лад (октава вверх)');

    assert.strictEqual(res.ukePlucks.length, 1, 'ввод цифры на укулеле тоже звучит');
    assert.strictEqual(res.ukePlucks[0].instrument, 'ukulele', 'передаётся домен/тембр укулеле');
    assert.strictEqual(res.fallbackPlucks.length, 1, 'fallback tabAtPutFretCore тоже звучит');
    ok('Озвучивание ввода цифр в табах (Guitar Pro): 1/2-значные лады, повтор, гитара/укулеле и fallback');
  }

  assert.strictEqual(errors.length, 0, 'без ошибок jsdom: ' + errors.join('; '));
  console.log('\n0.907 «Option-копирование и звук ноты при вводе в табы»: 5 групп OK');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
