#!/usr/bin/env node
'use strict';
// 0.895 · Таб на отдельной строчке сохраняет свою длину.
//
// Владелец: «при перемещении таба на отдельную строчку вставка меняет размер —
// половина такта становится целым тактом».
//
// Что было: `dragMoveCommit` для цели «строка» поднимал длину таба до целых
// тактов приёмника — `Math.max(bar, ceil(beats / bar) * bar)`. Таб-ячейка на
// 2 доли в 4/4 после броска в пустое место становилась тактом из 4 долей
// (вдвое шире, ноты оставались в первой половине). Такой же подъём был в
// редакторе вставки (перенос «в ячейке» → «отдельной строкой») и в прикидке
// открытого места под грузом.
//
// Что сделано: длина строки теперь — своя длина вставки. Правило длины
// (tabInsertValidRowBeats): от 1 доли с шагом 1/16 и до 4 тактов; целые такты
// проверяются прежним правилом, неполный такт разрешён. Тем же правилом
// пользуются загрузчик песни (иначе половина такта терялась бы при открытии),
// `tabInsertSetBeats` (длина из бейджа и тяга за край) и тяга за край в списке
// квадратов (неполный такт тянется по долям, полный — по тактам).
//
// Запуск: node dev/tests/b12-tab-subbar-row-0895.js

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = fs.readFileSync(path.join(ROOT, 'STRUCHORD.html'), 'utf8');
const SW = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const README = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
const ROADMAP = fs.readFileSync(path.join(ROOT, 'ROADMAP.md'), 'utf8');
const CHANGELOG = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');

let passed = 0;
function ok(msg) {
  passed++;
  console.log('  ok  ' + msg);
}
const between = (from, to) => {
  const i = HTML.indexOf(from);
  assert(i >= 0, `не найдено: ${from}`);
  const j = HTML.indexOf(to, i);
  assert(j > i, `не найдено: ${to}`);
  return HTML.slice(i, j);
};

// 2 ноты на 2 доли — та самая «половина такта».
const TWO_NOTES = [{ start: 0, dur: 1, string: 5, fret: 1 }, { start: 1, dur: 1, string: 5, fret: 0 }];

// =====================================================================
// 1. Статика
// =====================================================================
{
  // 0.909: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  // 0.910: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  assert(HTML.includes('ver 0.913'), 'STRUCHORD.html header is ver 0.910');
  assert(SW.includes("const CACHE_NAME = 'struchord-v913';"), 'sw.js CACHE_NAME is struchord-v910');
  assert(README.includes('`0.913`'), 'README header is 0.906');
  assert(ROADMAP.includes('**0.913**'), 'ROADMAP header is 0.906');
  assert(CHANGELOG.includes('## 0.908'), 'CHANGELOG has 0.907 entry');

  // А. Правило длины строки.
  const rule = between('function tabInsertValidRowBeats(', '// Длина, с которой таб встаёт в отдельную строку');
  assert(/if \(beats >= bar - 1e-8\) return tabInsertValidBeats\(beats, parentTs\);/.test(rule),
    'целые такты проверяются прежним правилом');
  assert(/if \(beats < 1 - 1e-8\) return false;/.test(rule), 'меньше доли — не длина строки');
  assert(/Math\.abs\(beats \* 16 - Math\.round\(beats \* 16\)\) < 1e-6/.test(rule), 'шаг неполного такта — 1/16');
  const rowFor = between('function tabRowBeatsFor(', '// Чистая раскладка стана:');
  assert(/if \(tabInsertValidRowBeats\(v, parentTs\)\) return v;/.test(rowFor), 'tabRowBeatsFor сохраняет годную длину как есть');
  assert(/const rounded = Math\.max\(bar, Math\.ceil\(v \/ bar - 1e-6\) \* bar\);/.test(rowFor),
    'негодную длину доводит до целых тактов — строка всегда валидна');

  // Б. Перенос больше не поднимает длину до такта.
  const commit = between('function dragMoveCommit(st, drop)', 'function dragEnd(st, commit)');
  assert(/const rowBeats = isChord \? null : tabRowBeatsFor\(beats, dstTs\);/.test(commit),
    'бросок в пустое место берёт длину груза, а не целый такт');
  assert(!/Math\.ceil\(beats \/ barUnits/.test(commit), 'прежнего подъёма до такта в записи больше нет');
  assert(/const srcMeter = \(!isChord && item\.ev && item\.ev\.timeSig\) \? item\.ev\.timeSig : srcTs;/.test(commit),
    'у таб-ячейки со своим размером перевод идёт от её размера');
  const probe = between('function dragRowBeatsForProbe(st, sec)', 'function dragGapHeight(st, list)');
  assert(/return tabRowBeatsFor\(beats, dstTs\);/.test(probe), 'открытое место под грузом меряется той же длиной');
  assert(/const srcMeter = \(ev && ev\.timeSig\) \? ev\.timeSig : srcTs;/.test(probe),
    'прикидка переводит от размера самой ячейки, как и запись');

  // В. Редактор вставки: оба переноса в строку.
  const editor = between("if (event.target.closest('[data-tab-apply]')) {", "overlay.addEventListener('change'");
  assert.strictEqual((editor.match(/tabRowBeatsFor\(/g) || []).length, 2,
    'оба пути «в строку» в редакторе берут длину как есть');
  assert(/convertSpanBetweenTimeSigs\(editor\.draft\.beats, current\.ev\.timeSig, curSecTs\)/.test(editor),
    'ячейка со своим размером переводится в единицы секции');

  // Г. Загрузка, длина из бейджа, тяга за край, подписи.
  assert(/isTab \? \(rawSq\.events\.length !== 0 \|\| !tabInsertValidRowBeats\(rawSq\.beats, parentTs\)\) : !rawSq\.events\.length/.test(HTML),
    'загрузчик принимает неполный такт (иначе половина такта терялась бы)');
  assert(/if \(!tabInsertValidRowBeats\(beats, ts\)\) \{ showToast\('Длина таб-вставки — от 1 доли: неполный такт/.test(HTML),
    'tabInsertSetBeats разрешает неполный такт');
  assert(!/не больше 4 тактов|целыми тактами'\)/.test(HTML),
    'подсказки длины не обещают прежнего правила «только целыми тактами»');
  const resize = between('const calcTabBeats = (cx) => {', 'const onMoveTab');
  assert(/rawBeats < beatsPerBar - 1e-6\n              \? Math\.max\(1, Math\.round\(rawBeats\)\)/.test(resize),
    'неполный такт тянется по долям');
  assert(/Math\.round\(rawBeats \/ beatsPerBar\) \* beatsPerBar/.test(resize), 'полный и дальше — по тактам');
  assert(/function squareBeatsLabel\(bars\)/.test(HTML), 'у бейджа есть подпись «½ такта»');
  assert(/if \(beats < beatsPerBar - 1e-6\) \{\n    const bFmt = formatSquareBars\(beats\);/.test(HTML),
    'шапка вставки подписывает неполный такт долями и у строки');
  const spanText = between('function tabDigitsSpanText(', 'function tabDigitsSpanWidth(');
  assert(/if \(b > 0 && b < beatsPerBar - 1e-6 && Math\.abs\(b - Math\.round\(b\)\) < 1e-6\) \{/.test(spanText),
    '«Таб занимает доли 1–2» — и у строки');
  // Конвертация размера неполного такта.
  const conv = between('function tabInsertConvertMeter(sq, oldTs, newTs) {', 'function tabInsertConvertEventMeter(');
  assert(/const subBar = !tabInsertValidBeats\(sq\.beats, oldTs\) && tabInsertValidRowBeats\(sq\.beats, oldTs\);/.test(conv),
    'смена размера понимает неполный такт');
  // Д. Рост, когда ноты не помещаются: у строки — до целых тактов.
  assert(/function tabValidBeatsFor\(beats, parentTs, isCell\)/.test(HTML),
    'одна проверка длины для ячейки и строки');
  assert(/function tabGrownBeats\(beats, parentTs, isCell\)/.test(HTML),
    'один расчёт роста для ячейки и строки');
  assert.strictEqual((HTML.match(/tabGrownBeats\(/g) || []).length, 3,
    'оба места роста (правка нот и курсор стана) идут через tabGrownBeats');
  assert(!/const extended = next\.beats \+ getGridUnitsPerBar\(ts\);\n    if \(!tabInsertValidBeats/.test(HTML),
    'правка нот больше не отказывает строке на неполный такт');
  assert(!/const extended = st\.beats \+ st\.unitsPerBar;\n    if \(!tabInsertValidBeats/.test(HTML),
    'курсор стана больше не отказывает строке на неполный такт');
  ok('Статика 0.895: строка таба сохраняет свою длину — в переносе, редакторе, загрузке, тяге и подписях');
}

// =====================================================================
// 2. Чистые правила длины
// =====================================================================
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
      win.Element.prototype.getBoundingClientRect = function () {
        const w0 = parseFloat(this.style && this.style.width) || 0;
        const isCell = !!(this.classList && (this.classList.contains('tl-cell') || this.classList.contains('square')));
        const width = isCell ? (w0 || 600) : 0;
        const height = isCell ? (parseFloat(this.style && this.style.height) || 100) : 0;
        return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height };
      };
    },
  });
  return { w: dom.window, doc: dom.window.document, errors };
}

async function runLive() {
  const { w, doc, errors } = boot();
  await sleep(1200);

  w.__two = TWO_NOTES;
  w.eval(`
    startNewSongFromHome();
    sections = [{ id: 1, type: 'Intro', repeat: 1, key: null, shift: null, timeSig: null, bpm: null, strumPattern: null, squares: [
      { id: 101, repeat: 1, customBeats: null, events: [
        { chord: 'Am', span: 1, timeSig: null },
        { isTab: true, chord: '', span: 2, timeSig: null, tabNotes: window.__two },
        { chord: 'E', span: 1, timeSig: null }
      ] },
      { id: 102, repeat: 1, customBeats: null, events: [{ chord: 'Dm', span: 4, timeSig: null }] }
    ] }];
    render(); resetHistory();
  `);
  await sleep(200);

  // А. Правила длины.
  {
    const rule = w.eval(`(function(){
      const ts = '4/4';
      const v = (b) => tabInsertValidRowBeats(b, ts);
      return {
        half: v(2), one: v(1), beats3: v(3), full: v(4), twoBars: v(8),
        quarter: v(0.25), tiny: v(0.5),
        oneAndHalfBars: v(6), notGrid: v(2.3), zero: v(0), nan: v(NaN), fiveBars: v(20),
        row2: tabRowBeatsFor(2, ts), row4: tabRowBeatsFor(4, ts), rowBad: tabRowBeatsFor(6, ts), rowZero: tabRowBeatsFor(0, ts),
        half24: tabInsertValidRowBeats(1, '2/4'), bar24: tabInsertValidRowBeats(2, '2/4'), three24: tabInsertValidRowBeats(3, '2/4'),
      };
    })()`);
    assert.strictEqual(rule.half, true, 'половина такта — годная длина строки');
    assert.strictEqual(rule.one, true, 'одна доля — тоже');
    assert.strictEqual(rule.beats3, true, 'три доли — тоже');
    assert.strictEqual(rule.full, true, 'целый такт — по-прежнему');
    assert.strictEqual(rule.twoBars, true, 'два такта — по-прежнему');
    assert.strictEqual(rule.quarter, false, 'четверть доли — меньше доли, отказ');
    assert.strictEqual(rule.tiny, false, 'полдоли — меньше доли, отказ');
    assert.strictEqual(rule.oneAndHalfBars, false, 'полтора такта в 4/4 — не длина строки');
    assert.strictEqual(rule.notGrid, false, '2.3 доли — не по сетке 1/16, отказ');
    assert.strictEqual(rule.zero, false, 'ноль — отказ');
    assert.strictEqual(rule.nan, false, 'NaN — отказ');
    assert.strictEqual(rule.fiveBars, true, 'верхнего предела нет (c 0.883) — пять тактов годно');
    assert.strictEqual(rule.row2, 2, 'tabRowBeatsFor(2) = 2 — длина не меняется');
    assert.strictEqual(rule.row4, 4, 'tabRowBeatsFor(4) = 4');
    assert.strictEqual(rule.rowBad, 8, 'tabRowBeatsFor(6) — негодную длину доводит до целых тактов');
    assert.strictEqual(rule.rowZero, 4, 'tabRowBeatsFor(0) — хотя бы такт');
    assert.strictEqual(rule.half24, true, 'в 2/4 одна доля — неполный такт, годно');
    assert.strictEqual(rule.bar24, true, 'в 2/4 две доли — целый такт');
    assert.strictEqual(rule.three24, false, 'в 2/4 три доли — полтора такта, отказ');
    ok('Правила длины: неполный такт годен от одной доли по сетке 1/16, негодное доводится до целых тактов');
  }

  // Б. Перетаскивание ячейки-половинки в пустое место — длина та же.
  {
    const res = w.eval(`(() => {
      const before = JSON.stringify(sections[0].squares.map(q => ({ t: q.type || 'chord', beats: q.beats, ev: (q.events || []).map(e => ({ c: e.chord, span: e.span, tab: !!e.isTab })) })));
      const preview = dragRowBeatsForProbe({ kind: 'cell', secId: 1, sqId: 101, ei: 1 }, sections[0]);
      const moved = dragMoveCommit({ kind: 'cell', secId: 1, sqId: 101, ei: 1 }, { kind: 'row', secId: 1, index: 1 });
      const sq = sections[0].squares[1];
      return { before, preview, moved, type: sq.type, beats: sq.beats, notes: sq.notes, chordRow: sections[0].squares[0].events.map(e => e.chord + ':' + e.span), count: sections[0].squares.length };
    })()`);
    assert.strictEqual(res.moved, true, 'перенос выполнен');
    assert.strictEqual(res.preview, 2, 'открытое место под грузом — 2 доли (не такт)');
    assert.strictEqual(res.type, 'tab', 'ячейка стала отдельной строкой');
    assert.strictEqual(res.beats, 2, 'длина осталась 2 доли — вставка не выросла до такта');
    assert.strictEqual(res.notes.length, 2, 'обе ноты на месте');
    assert.deepStrictEqual(Array.from(res.notes, (n) => [n.start, n.string, n.fret]),
      [[0, 5, 1], [1, 5, 0]], 'ноты не сдвинулись и не растянулись');
    // 0.905: освободившееся место не отдаётся соседям — соседние аккорды
    // сохраняют свои длины, пересчитывается customBeats ряда (как при переносе аккорда).
    assert.deepStrictEqual(Array.from(res.chordRow), ['Am:1', 'E:1'], 'соседи сохранили свои длины, Am не раздулся');
    assert.strictEqual(res.count, 3, 'строк стало три');
    ok('Бросок ячейки на половину такта в пустое место: таб стал строкой на 2 доли, ноты и соседи целы');
  }

  // В. Как это выглядит в разметке.
  {
    const view = w.eval(`(() => {
      const sq = sections[0].squares[1];
      const el = document.querySelector('.square--tab[data-square="' + sq.id + '"]');
      const inner = el && el.querySelector('.square-inner');
      const badge = el && el.querySelector('.square-beats-badge');
      const card = el && el.querySelector('.tab-insert');
      return {
        found: !!el,
        widthPct: inner ? inner.style.width : '',
        badge: badge ? badge.textContent.trim() : '',
        title: card ? (card.getAttribute('title') || '') : '',
        digits: el ? el.querySelectorAll('text.tab-digits-digit').length : -1,
        ticks: el ? el.querySelectorAll('line.tab-digits-tick').length : -1,
        label: tabDigitsSpanText(sq.beats, 4, 0, false),
        widthRef: getSquareDisplayWidthPercent(sq, '4/4', getSectionMaxVisualBeats(sections[0])),
        squaresBeats: getSquareBeats(sq, '4/4'),
        playback: getSquarePlaybackEvents(sq, '4/4'),
      };
    })()`);
    assert.strictEqual(view.found, true, 'строка таба нарисована');
    assert(Math.abs(parseFloat(view.widthPct) - view.widthRef) < 1e-6,
      `ширина строки — по её длине (${view.widthPct} против ${view.widthRef}%)`);
    assert(view.widthRef < 50, `половина такта — меньше половины строки секции (${view.widthRef}%)`);
    assert.strictEqual(view.badge, '½ такта', 'бейдж длины: «½ такта»');
    assert(view.title.indexOf('доли 1–2') >= 0, 'подсказка говорит «доли 1–2», а не «0.5 такта»: ' + view.title);
    assert.strictEqual(view.digits, 2, 'на стане две цифры');
    assert.strictEqual(view.ticks, 3, 'засечки на двух долях — три штуки (0, 1, 2)');
    assert.strictEqual(view.squaresBeats, 2, 'длина квадрата — 2 доли');
    assert.strictEqual(Array.from(view.playback)[0].span, 2, 'звук берёт 2 доли');
    ok('Вид строки: ширина по длине, «½ такта», «доли 1–2», стан и звук на 2 доли');
  }

  // Г. Прикидка открытого места совпадает с записью — и у ячейки со своим размером.
  {
    const res = w.eval(`(() => {
      startNewSongFromHome();
      const own = [{ start: 0, dur: 1, string: 5, fret: 3 }, { start: 1, dur: 1, string: 5, fret: 2 }];
      sections = [{ id: 1, type: 'Intro', repeat: 1, key: null, shift: null, timeSig: null, bpm: null, strumPattern: null, squares: [
        { id: 601, repeat: 1, customBeats: null, events: [{ chord: 'Am', span: 2, timeSig: null }, { isTab: true, chord: '', span: 2, timeSig: '2/4', tabNotes: own }, { chord: 'E', span: 2, timeSig: null }] }
      ] }];
      render(); resetHistory();
      const probe = dragRowBeatsForProbe({ kind: 'cell', secId: 1, sqId: 601, ei: 1 }, sections[0]);
      dragMoveCommit({ kind: 'cell', secId: 1, sqId: 601, ei: 1 }, { kind: 'row', secId: 1, index: 1 });
      const written = sections[0].squares[1].beats;
      return { probe, written, notes: sections[0].squares[1].notes.map(n => n.start) };
    })()`);
    assert.strictEqual(res.probe, 4, 'ячейка своего размера 2/4 на 2 доли — это такт 4/4: прикидка это знает');
    assert.strictEqual(res.written, 4, 'и запись делает то же самое — размер ячейки не потерян');
    // Знаменатели у 2/4 и 4/4 одинаковые (4), поэтому доли не пересчитываются:
    // вставка была тактом своего размера и стала тактом 4/4 — ноты на долях 1 и 2.
    assert.deepStrictEqual(Array.from(res.notes), [0, 1], 'ноты остались на своих долях');
    ok('Ячейка со своим размером: прикидка и запись считают от её размера — такт 2/4 это такт 4/4');
  }

  // Д. Отмена — один шаг.
  {
    const res = w.eval(`(() => {
      startNewSongFromHome();
      sections = [{ id: 1, type: 'Intro', repeat: 1, key: null, shift: null, timeSig: null, bpm: null, strumPattern: null, squares: [
        { id: 701, repeat: 1, customBeats: null, events: [
          { chord: 'Am', span: 1, timeSig: null },
          { isTab: true, chord: '', span: 2, timeSig: null, tabNotes: window.__two },
          { chord: 'E', span: 1, timeSig: null }] }
      ] }];
      render(); resetHistory();
      dragMoveCommit({ kind: 'cell', secId: 1, sqId: 701, ei: 1 }, { kind: 'row', secId: 1, index: 1 });
      const afterMove = sections[0].squares.length;
      undoEdit();
      const sq = sections[0].squares[0];
      const cell = sq.events[1];
      return { afterMove, count: sections[0].squares.length, isTab: !!cell.isTab, span: cell.span, notes: (cell.tabNotes || []).length };
    })()`);
    assert.strictEqual(res.afterMove, 2, 'перенос создал вторую строку');
    assert.strictEqual(res.count, 1, 'Ctrl+Z вернул один квадрат');
    assert.strictEqual(res.isTab, true, 'ячейка таба на месте');
    assert.strictEqual(res.span, 2, 'длина ячейки — 2 доли');
    assert.strictEqual(res.notes, 2, 'ноты ячейки целы');
    ok('Отмена возвращает перенос одним шагом, длина ячейки прежняя');
  }

  // Е. Обратный перенос: строка на 2 доли снова становится ячейкой на 2 доли.
  {
    const res = w.eval(`(() => {
      startNewSongFromHome();
      sections = [{ id: 1, type: 'Intro', repeat: 1, key: null, shift: null, timeSig: null, bpm: null, strumPattern: null, squares: [
        { id: 801, repeat: 1, customBeats: null, events: [
          { chord: 'Am', span: 1, timeSig: null },
          { isTab: true, chord: '', span: 2, timeSig: null, tabNotes: window.__two },
          { chord: 'E', span: 1, timeSig: null }] }
      ] }];
      render(); resetHistory();
      dragMoveCommit({ kind: 'cell', secId: 1, sqId: 801, ei: 1 }, { kind: 'row', secId: 1, index: 1 });
      const rowId = sections[0].squares[1].id;
      const back = dragMoveCommit({ kind: 'row', secId: 1, sqId: rowId }, { kind: 'cell', secId: 1, sqId: 801, ei: 0 });
      const cell = sections[0].squares[0].events.find(e => e.isTab) || {};
      return { back, squares: sections[0].squares.length, isTab: !!cell.isTab, span: cell.span, notes: (cell.tabNotes || []).length,
        chords: sections[0].squares[0].events.map(e => e.chord + ':' + e.span) };
    })()`);
    assert.strictEqual(res.back, true, 'строка встала обратно в ряд');
    assert.strictEqual(res.squares, 1, 'отдельной строки не осталось');
    assert.strictEqual(res.isTab, true, 'в ряду снова таб-ячейка');
    assert.strictEqual(res.span, 2, 'длина ячейки — те же 2 доли');
    assert.strictEqual(res.notes, 2, 'ноты целы');
    ok('Обратный перенос строки в ряд: длина не меняется ни в одну сторону');
  }

  // Ж. Целые такты и чужие размеры — прежнее поведение.
  {
    const res = w.eval(`(() => {
      const build = (cells, ts) => { startNewSongFromHome(); sections = [{ id: 1, type: 'Intro', repeat: 1, key: null, shift: null, timeSig: ts, bpm: null, strumPattern: null, squares: [{ id: 201, repeat: 1, customBeats: null, events: cells }] }]; render(); resetHistory(); };
      // целый такт 4/4
      build([{ isTab: true, chord: '', span: 4, timeSig: null, tabNotes: [{ start: 0, dur: 1, string: 5, fret: 1 }] }], null);
      dragMoveCommit({ kind: 'cell', secId: 1, sqId: 201, ei: 0 }, { kind: 'row', secId: 1, index: 1 });
      const full = sections[0].squares[1].beats;
      // 2/4: ячейка на весь такт
      build([{ isTab: true, chord: '', span: 2, timeSig: null, tabNotes: [{ start: 0, dur: 1, string: 5, fret: 1 }] }], '2/4');
      dragMoveCommit({ kind: 'cell', secId: 1, sqId: 201, ei: 0 }, { kind: 'row', secId: 1, index: 1 });
      const twoFour = sections[0].squares[1].beats;
      // 4/4 с ячейкой своего размера 2/4
      build([{ isTab: true, chord: '', span: 2, timeSig: '2/4', tabNotes: [{ start: 0, dur: 1, string: 5, fret: 1 }] }], null);
      dragMoveCommit({ kind: 'cell', secId: 1, sqId: 201, ei: 0 }, { kind: 'row', secId: 1, index: 1 });
      const ownMeter = sections[0].squares[1].beats;
      return { full, twoFour, ownMeter };
    })()`);
    assert.strictEqual(res.full, 4, 'целый такт 4/4 остался тактом');
    assert.strictEqual(res.twoFour, 2, 'в 2/4 ячейка на весь такт осталась тактом (2 доли)');
    assert.strictEqual(res.ownMeter, 4, 'ячейка своего размера 2/4 стала тактом 4/4 (такт есть такт)');
    ok('Целые такты и свои размеры ячеек: прежнее поведение не изменилось');
  }

  // З. Длина из бейджа/тяги: 2 и 3 доли можно, 6 и 4.5 — нет.
  {
    const res = w.eval(`(() => {
      startNewSongFromHome();
      sections = [{ id: 1, type: 'Intro', repeat: 1, key: null, shift: null, timeSig: null, bpm: null, strumPattern: null, squares: [
        { id: 301, repeat: 1, customBeats: null, events: [{ chord: 'Am', span: 4, timeSig: null }] },
        { id: 302, type: 'tab', repeat: 1, customBeats: null, beats: 2, notes: window.__two, events: [] }
      ] }];
      render(); resetHistory();
      const sq = () => sections[0].squares[1];
      const out = {};
      out.to3 = tabInsertSetBeats(1, 302, 3); out.b3 = sq().beats;
      out.to2 = tabInsertSetBeats(1, 302, 2); out.b2 = sq().beats;
      out.to4 = tabInsertSetBeats(1, 302, 4); out.b4 = sq().beats;
      out.to6 = tabInsertSetBeats(1, 302, 6); out.b6 = sq().beats;
      out.to45 = tabInsertSetBeats(1, 302, 4.5); out.b45 = sq().beats;
      out.to1 = tabInsertSetBeats(1, 302, 1); out.b1 = sq().beats;
      return out;
    })()`);
    assert.strictEqual(res.to3, true, 'длину 3 доли можно поставить');
    assert.strictEqual(res.b3, 3, 'и она встала');
    assert.strictEqual(res.to2, true, 'обратно на 2 доли — можно');
    assert.strictEqual(res.b2, 2, 'вернулось 2');
    assert.strictEqual(res.to4, true, 'целый такт — можно');
    assert.strictEqual(res.b4, 4, 'и встал');
    assert.strictEqual(res.to6, false, 'полтора такта — отказ');
    assert.strictEqual(res.b6, 4, 'длина не поехала');
    assert.strictEqual(res.to45, false, '4.5 доли — отказ');
    assert.strictEqual(res.b45, 4, 'длина не поехала');
    assert.strictEqual(res.to1, false, 'уже последней ноты — отказ (ноты за границей)');
    ok('Длина строки ставится по долям (2, 3) и по тактам (4), полтора такта и 4.5 — отказ');
  }

  // И. Рост строки на половину такта: нота не помещается — сразу целые такты.
  {
    const res = w.eval(`(() => {
      startNewSongFromHome();
      sections = [{ id: 1, type: 'Intro', repeat: 1, key: null, shift: null, timeSig: null, bpm: null, strumPattern: null, squares: [
        { id: 501, type: 'tab', repeat: 1, customBeats: null, beats: 2, notes: window.__two, events: [] }
      ] }];
      render(); resetHistory();
      const sq = () => sections[0].squares[0];
      const before = sq().beats;
      // Ноты занимают все 2 доли; новая встаёт на 2 и длится долю — за границей.
      tabInsertAddNote(1, 501);           // 2 + такт = 6 → строка 8 долей, а не отказ
      return { before, after: sq().beats, notes: sq().notes.length, ends: sq().notes.map(n => n.start) };
    })()`);
    assert.strictEqual(res.before, 2, 'строка была на 2 доли');
    assert.deepStrictEqual(Array.from(res.ends), [0, 1, 2], 'новая нота встала на третью долю');
    assert.strictEqual(res.after, 8, 'нота за границей растит строку до целых тактов (8 долей), а не отказывает');
    assert.strictEqual(res.notes, 3, 'все три ноты на месте');
    ok('Рост строки: половина такта плюс такт — это два такта, ноты не теряются');
  }

  // З. Сохранение и открытие: половина такта не теряется.
  {
    const res = w.eval(`(() => {
      window.prompt = () => 'Тест 0.895';
      window.confirm = () => true;
      startNewSongFromHome();
      sections = [{ id: 1, type: 'Intro', repeat: 1, key: null, shift: null, timeSig: null, bpm: null, strumPattern: null, squares: [
        { id: 401, repeat: 1, customBeats: null, events: [{ chord: 'Am', span: 1, timeSig: null }, { isTab: true, chord: '', span: 2, timeSig: null, tabNotes: window.__two }, { chord: 'E', span: 1, timeSig: null }] }
      ] }];
      render(); resetHistory();
      dragMoveCommit({ kind: 'cell', secId: 1, sqId: 401, ei: 1 }, { kind: 'row', secId: 1, index: 1 });
      saveCurrentSong();
      const stored = JSON.parse(localStorage.getItem('struchord_songs') || '[]');
      const saved = (stored[stored.length - 1].sections[0].squares.find(q => q.type === 'tab') || {}).beats;
      loadSong(stored.length - 1);
      const tab = sections[0].squares.find(q => q.type === 'tab');
      render();
      const el = document.querySelector('.square--tab');
      const badge = el && el.querySelector('.square-beats-badge');
      return { saved, loaded: tab ? tab.beats : null, notes: tab ? tab.notes.length : 0, rendered: !!el,
        badge: badge ? badge.textContent.trim() : '',
        title: el && el.querySelector('.tab-insert') ? (el.querySelector('.tab-insert').getAttribute('title') || '') : '',
        squares: sections[0].squares.length };
    })()`);
    assert.strictEqual(res.saved, 2, 'в файл ушла длина 2 доли');
    assert.strictEqual(res.loaded, 2, 'и вернулась 2 доли — строку не потеряли');
    assert.strictEqual(res.notes, 2, 'с обеими нотами');
    assert.strictEqual(res.rendered, true, 'после открытия строка нарисована');
    assert.strictEqual(res.badge, '½ такта', 'и бейдж снова «½ такта»');
    assert(res.title.indexOf('доли 1–2') >= 0, 'и подсказка «доли 1–2»: ' + res.title);
    assert.strictEqual(res.squares, 2, 'квадратов два, как до сохранения');
    ok('Сохранение и открытие: строка на половину такта не теряется и не растёт');
  }

  assert(!errors.length, 'за весь стенд ошибок нет: ' + errors.slice(0, 3).join(' | '));
  ok('Живой стенд 0.895: целиком — перенос, вид, отмена, обратный перенос, длины и сохранение');
  w.close();
}

(async () => {
  await runLive();
  console.log(`\n0.895 «Таб на отдельной строчке сохраняет свою длину»: ${passed} групп OK`);
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
