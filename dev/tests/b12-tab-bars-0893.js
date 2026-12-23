#!/usr/bin/env node
'use strict';
// 0.893 · Таб-вставка: тактовые черты внутри стана, зазор между блоками,
// «воздух» сверху в Ленте.
//
// Замечания владельца (проверочная песня — «Кукла Колдуна», Intro: два
// таб-блока по 8 долей, ноты на струнах 4 и 5):
//   • такт внутри вставки не читается: ноты 4-й доли первого такта и 1-й
//     доли второго стоят как соседи, между ними нет черты;
//   • два таб-блока подряд слипаются в одну карточку — нужен зазор 8 px и
//     полное скругление у каждого;
//   • в Ленте верхняя цифра прилипает к верхнему краю клетки (и к плашке
//     названия секции) — нужен «воздух» сверху 2–3 px.
//
// Что держит прогон:
//   • черта есть на каждой границе такта ВНУТРИ вставки — в блоке редактора,
//     в ячейке ряда и в Ленте; на краях вставки её нет;
//   • в блоке с равномерным шагом черта стоит ровно посередине между
//     последней нотой такта и первой нотой следующего;
//   • в Ленте x черты = момент начала такта, то есть та же вертикаль, что у
//     тактовой черты линейки счёта (renderRhythmTrack);
//   • черта тонкая (1 px, цвет линий стана), рисуется до подложек, чтобы
//     нота на границе такта не превращалась в кашу;
//   • зазор между таб-блоками 8 px, у каждого полное скругление;
//   • верх стана в Ленте опущен на 2.5 px, при этом кегль ≥ 19 px,
//     шаг струн ≥ 15.5 px, нижняя цифра целиком внутри клетки.
//
// Запуск: node dev/tests/b12-tab-bars-0893.js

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
const r3 = (v) => Math.round(Number(v) * 1000) / 1000;

const between = (from, to) => {
  const i = HTML.indexOf(from);
  assert(i >= 0, `не найдено: ${from}`);
  const j = HTML.indexOf(to, i);
  assert(j > i, `не найдено: ${to}`);
  return HTML.slice(i, j);
};

// =====================================================================
// 1. Статика: где нарисовано, чем покрашено, чем отмерен зазор
// =====================================================================
{
  // 0.909: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  // 0.910: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  assert(HTML.includes('ver 0.912'), 'STRUCHORD.html header is ver 0.910');
  assert(SW.includes("const CACHE_NAME = 'struchord-v912';"), 'sw.js CACHE_NAME is struchord-v910');
  assert(README.includes('`0.912`'), 'README header is 0.906');
  assert(ROADMAP.includes('**0.912**'), 'ROADMAP header is 0.906');
  assert(CHANGELOG.includes('## 0.908'), 'CHANGELOG has 0.907 entry');

  const layout = between('function tabDigitsLayout(', 'function tabDigitsNum(');
  // А. Границы тактов считаются от размера, а не от вида карточки.
  assert(/const barlineBeats = \[\];/.test(layout), 'границы тактов собираются в одном месте раскладки');
  assert(/const firstK = Math\.max\(1, Math\.ceil\(\(beatOffset \+ 1e-6\) \/ perBar\)\);/.test(layout),
    'первая граница — ближайший такт после начала вставки');
  assert(/if \(!\(b < spanBeats - 1e-6\)\) break;/.test(layout), 'за концом вставки границ нет');
  assert(/if \(b > 1e-6\) barlineBeats\.push\(b\);/.test(layout), 'на самом начале вставки черты нет');
  assert(/barlines,/.test(layout), 'раскладка отдаёт барлайны разметке');

  // Б. x: Лента — по времени, сетка редактора — посередине между нотами.
  assert(/if \(isLenta\) return timeX\(b\);/.test(layout), 'в Ленте x черты = момент начала такта');
  assert(/if \(prev >= 0 && next >= 0\) return \(xAt\(prev\) \+ xAt\(next\)\) \/ 2;/.test(layout),
    'в равномерном шаге черта = середина между последней нотой такта и первой следующего');

  // В. Разметка: черта на всю высоту струн, толщина 1 px, ДО подложек.
  const markup = between('function tabDigitsSvgMarkup(', 'function tabDigitsSpanText(');
  assert(/class="tab-digits-barline" stroke-width="1"/.test(markup), 'черта — 1 px');
  assert(/y1="\$\{tabDigitsNum\(L\.staffTop\)\}"/.test(markup) && /y2="\$\{tabDigitsNum\(L\.staffBottom\)\}"/.test(markup),
    'черта идёт ровно от верхней струны до нижней');
  assert(markup.indexOf('tab-digits-barline') < markup.indexOf('tab-digits-halo'),
    'черта рисуется до подложек — цифра на границе такта остаётся читаемой');

  // Г. CSS: цвет линий стана, зазор 8 px, полное скругление.
  const barCss = /\.tab-digits-barline \{[^}]*\}/.exec(HTML);
  assert(barCss, 'есть правило .tab-digits-barline');
  assert(/stroke:\s*var\(--color-text-secondary\)/.test(barCss[0]),
    'цвет черты — тот же, что у линий стана');
  assert(/stroke-width:\s*1;/.test(barCss[0]), 'толщина из CSS — 1 px');
  assert(/\.squares-list > \.square--tab \{ margin-top: 8px; \}/.test(HTML),
    'таб-блок отходит от соседа на 8 px');
  assert(/\.squares-list > \.square--tab \+ \.square,/.test(HTML),
    'ряд аккордов под таб-блоком тоже отходит на 8 px');
  // Тот же зазор и во время переноса: между рядами стоит .drag-drop-gap.
  assert(/\.squares-list > \.square--tab \+ \.drag-drop-gap \+ \.square \{ margin-top: 8px; \}/.test(HTML),
    'зазор не пропадает, когда между рядами открыто место под бросок');
  assert(/\.squares-list > \.square--tab\.square--first \{ margin-top: 0; \}/.test(HTML),
    'над первым блоком секции лишнего поля нет');
  assert(/\.squares-list \.square--tab \.square-inner \{ border-radius: 1\.125rem; \}/.test(HTML),
    'у таб-блока полное скругление всех четырёх углов');

  // Д. «Воздух» сверху: константы и формула.
  assert(/const TAB_DIGITS_LENTA_TOP_SHIFT = 2\.5;/.test(HTML), 'сдвиг верха стана — 2.5 px');
  assert(/const TAB_DIGITS_LENTA_GAP_MIN = 15\.5;/.test(HTML), 'шаг струн не уже 15.5 px');
  assert(/const topShift = Math\.max\(0, Math\.min\(TAB_DIGITS_LENTA_TOP_SHIFT, avail - gapFloor\)\);/.test(HTML),
    'сдвиг берётся только из свободного места — низ стана не двигается');

  // Е. Лента передаёт место вставки в такте: без него черта не узнает,
  //    где кончается такт у ячейки, стоящей в середине такта.
  assert(/const tabBeatOffset = getSquareEventVisualOffsetUnits\(sq, ei, parentTs\);/.test(HTML),
    'Лента считает смещение вставки в такте');
  assert(/inTimeline: true, beatOffset: tabBeatOffset \}\)/.test(HTML) &&
    /isCell: true, ei, event: ev, inTimeline: true, beatOffset: tabBeatOffset \}\)/.test(HTML),
    'обе ветки клетки Ленты получают это смещение');

  ok('Статика 0.893: черты в раскладке и разметке, 1 px цветом стана, зазор 8 px, сдвиг верха 2.5 px');
}

// =====================================================================
// 2. Геометрия (jsdom): где именно встаёт черта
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
      Object.defineProperty(win.HTMLElement.prototype, 'offsetWidth', {
        get() { return parseFloat(this.style && this.style.width) || 100; },
      });
      // Клетка Ленты — настоящий прямоугольник: стан считается по ней.
      win.Element.prototype.getBoundingClientRect = function () {
        const w0 = parseFloat(this.style && this.style.width) || 0;
        const isCell = !!(this.classList && this.classList.contains('tl-cell'));
        let left = 0;
        if (isCell && this.parentElement) {
          for (const sib of [...this.parentElement.children]) {
            if (sib === this) break;
            if (sib.classList && sib.classList.contains('tl-cell')) left += parseFloat(sib.style && sib.style.width) || 0;
          }
        }
        const width = isCell ? w0 : 0;
        const height = isCell ? 98 : 0;
        return { x: left, y: 0, left, top: 0, right: left + width, bottom: height, width, height };
      };
    },
  });
  return { w: dom.window, doc: dom.window.document, errors };
}

// Ноты Intro «Куклы Колдуна» (sq 25): струны 5 и 4, начало такта на 4-й доле.
const OWNER_NOTES = [
  [0, 5, 1], [1, 5, 0], [1.5, 5, 0], [2.5, 4, 3], [3, 4, 3],
  [4, 5, 1], [4.5, 5, 0], [5.5, 4, 3], [6.5, 4, 3], [7, 5, 0], [7.5, 5, 1],
];

async function runGeometry() {
  const { w, errors } = boot();
  await sleep(1200);
  assert(!errors.length, 'стенд поднялся без ошибок: ' + errors.slice(0, 2).join(' | '));

  w.__notes = OWNER_NOTES.map(([start, string, fret]) => ({ start, dur: 0.5, string, fret }));
  const g = w.eval(`
    (function () {
      const notes = window.__notes;
      const dom = tabInsertDomainFrom({ tabInstrument: 'guitar' });
      const ts = globalTimeSig || '4/4';
      const mk = (n, beats, opts) => tabDigitsLayout(n, beats, ts, dom, opts);
      const lenta = mk(notes, 8, { layout: 'lenta', width: 400, height: 98 });
      const lentaNarrow = mk(notes, 8, { layout: 'lenta', width: 96, height: 98 });
      const block = mk(notes, 8, { layout: 'block', width: 400, height: 120 });
      const oneBar = mk(notes.slice(0, 5), 4, { layout: 'lenta', width: 200, height: 98 });
      // Ячейка в ряду: 2 доли, смещения 2 и 3 внутри такта 4/4.
      const cellEdge = mk(notes.slice(0, 4), 2, { layout: 'cell', width: 96, height: 78, beatOffset: 2 });
      const cellMid = mk(notes.slice(0, 4), 2, { layout: 'cell', width: 96, height: 78, beatOffset: 3 });
      // Блок на два такта, но ноты только в первом: граница есть, нот после неё нет.
      const gapOnlyFirst = mk(notes.slice(0, 5), 8, { layout: 'block', width: 400, height: 120 });
      // 3/4: такт короче, граница на 3-й доле.
      const threeFour = tabDigitsLayout(notes.slice(0, 6), 6, '3/4', dom, { layout: 'lenta', width: 300, height: 98 });
      // Низкая клетка телефона: сдвига верха быть не должно, сдвиг съел бы шаг.
      const low = mk(notes, 8, { layout: 'lenta', width: 300, height: 78 });
      const svg = tabDigitsSvgMarkup(lenta);
      const barLine = (svg.match(/<line class="tab-digits-barline"[^>]*>/g) || [])[0] || '';
      return {
        lentaBars: lenta.barlines.map((b) => b.x),
        lentaBeat: lenta.barlines.map((b) => b.beat),
        lentaFont: lenta.font, lentaGap: lenta.lineGap,
        lentaTop: lenta.staffTop, lentaBottom: lenta.staffBottom,
        narrowBars: lentaNarrow.barlines.map((b) => b.x),
        blockBars: block.barlines.map((b) => b.x),
        blockPos: block.positions.map((p) => p.x),
        oneBar: oneBar.barlines.length,
        cellEdge: cellEdge.barlines.length,
        cellMid: cellMid.barlines.map((b) => b.x),
        cellMidPos: cellMid.positions.map((p) => p.x),
        gapOnlyFirst: gapOnlyFirst.barlines.map((b) => b.x),
        gapOnlyLastPos: gapOnlyFirst.positions.slice(-1).map((p) => p.x)[0],
        gapOnlyStep: gapOnlyFirst.step,
        threeFour: threeFour.barlines.map((b) => b.x),
        lowTop: low.staffTop, lowFont: low.font, lowGap: low.lineGap,
        lowBars: low.barlines.length,
        barLine: barLine,
        barCount: (svg.match(/tab-digits-barline/g) || []).length,
      };
    })()
  `);

  // А. Лента: такт 4/4 внутри вставки из 8 долей — ровно одна черта в середине.
  assert.deepStrictEqual(Array.from(g.lentaBars).map(r3), [200],
    `в Ленте одна черта и она на половине клетки (${Array.from(g.lentaBars).map(r3)})`);
  assert.deepStrictEqual(Array.from(g.lentaBeat).map(r3), [4], 'черта стоит на 5-й доле, то есть на границе такта');
  assert(Array.from(g.narrowBars).map(r3)[0] === 48, 'на масштабе «−» черта пересчитана от новой ширины (48 из 96)');
  assert.deepStrictEqual(Array.from(g.threeFour).map(r3), [150],
    'в 3/4 черта на 3-й доле: половина вставки из 6 долей');
  assert.strictEqual(g.barCount, 1, 'в разметке ровно одна такая линия');

  // Б. Разметка: 1 px и от верхней струны до нижней.
  assert(/stroke-width="1"/.test(g.barLine), 'черта в разметке тонкая — 1 px');
  assert(Math.abs(Number(/y1="([\d.]+)"/.exec(g.barLine)[1]) - g.lentaTop) < 0.01,
    'верх черты = верхняя струна');
  assert(Math.abs(Number(/y2="([\d.]+)"/.exec(g.barLine)[1]) - g.lentaBottom) < 0.01,
    'низ черты = нижняя струна');

  // В. Сетка редактора: у «Куклы» нота стоит ровно на границе такта, поэтому
  //    черта отступает от неё на половину зазора и встаёт ровно посередине
  //    между нотами со стартами 3 и 4 (0.894: x нот — по времени).
  const blockPos = Array.from(g.blockPos).map(r3);
  const expectedBlockX = (blockPos[4] + blockPos[5]) / 2;
  assert.strictEqual(Array.from(g.blockBars).map(r3).length, 1, 'в блоке одна черта');
  assert(Math.abs(Array.from(g.blockBars)[0] - expectedBlockX) < 0.05,
    `в блоке черта ровно посередине между нотами 3-й и 5-й доли (${r3(Array.from(g.blockBars)[0])} против ${r3(expectedBlockX)})`);

  // Г. Края вставки — не граница.
  assert.strictEqual(g.oneBar, 0, 'одиночная вставка на один такт: черт внутри нет');
  assert.strictEqual(g.cellEdge, 0, 'ячейка, кончающаяся на границе такта: черты на её краю нет');
  assert.strictEqual(Array.from(g.cellMid).length, 1, 'ячейка со смещением 3 внутри такта: одна черта');
  const cellPos = Array.from(g.cellMidPos).map(r3);
  assert(Math.abs(Array.from(g.cellMid)[0] - (cellPos[0] + cellPos[1]) / 2) < 0.05,
    'в ячейке ряда черта тоже посередине между нотами соседних тактов');
  // Д. Нот после границы нет — черта стоит в точке начала такта по времени.
  // 0.894: в блоке x нот считается по времени, поэтому граница такта — это
  // её собственный момент: 8 px поля + 4/8 полосы (400 − 16) = 200.
  assert.strictEqual(Array.from(g.gapOnlyFirst).length, 1, 'граница такта есть, даже если второй такт пуст');
  assert(Math.abs(Array.from(g.gapOnlyFirst)[0] - (8 + (4 / 8) * 384)) < 0.05,
    'при пустом втором такте черта — в точке начала такта по времени');

  // Е. «Воздух» сверху не съел ни кегль, ни шаг, ни низ.
  const INK = 0.72;
  const halfInk = (g.lentaFont * INK) / 2;
  assert(g.lentaFont >= 19, `кегль цифры в Ленте ≥ 19 px (${r3(g.lentaFont)})`);
  assert(g.lentaGap >= 15.5, `шаг струн ≥ 15.5 px (${r3(g.lentaGap)})`);
  assert(Math.abs(g.lentaGap - 15.88) < 0.05, `шаг струн 15.88 px (${r3(g.lentaGap)})`);
  assert(Math.abs(g.lentaTop - (1 + halfInk + 2.5)) < 0.01,
    `верх стана опущен ровно на 2.5 px (${r3(g.lentaTop)})`);
  assert(Math.abs(g.lentaBottom + halfInk - 97) < 0.6,
    `нижняя цифра по-прежнему в 1 px от низа клетки (${r3(g.lentaBottom + halfInk)})`);
  assert(g.lentaBottom + halfInk <= 97.5, 'нижняя цифра не срезана');
  // Низкая клетка: сдвига нет, шаг не тронут.
  assert(Math.abs(g.lowTop - (1 + (g.lowFont * INK) / 2)) < 0.01,
    `в клетке 78 px стан не сдвигается (${r3(g.lowTop)})`);
  assert(g.lowBars === 1, 'черта в низкой клетке на месте');
  console.log(
    `      Лента 98 px: кегль ${r3(g.lentaFont)}, шаг ${r3(g.lentaGap)}, ` +
    `верх ${r3(g.lentaTop)}, низ ${r3(g.lentaBottom)}, черта x=${r3(Array.from(g.lentaBars)[0])}`,
  );
  ok('Геометрия 0.893: одна черта внутри вставки, посередине такта, края без черт, верх стана ниже на 2.5 px');
  w.close();
}

// =====================================================================
// 3. Живой стенд: редактор и Лента на той же модели, зазор 8 px
// =====================================================================
async function runLive() {
  const { w, doc, errors } = boot();
  await sleep(1200);
  assert(!errors.length, 'стенд поднялся без ошибок: ' + errors.slice(0, 2).join(' | '));

  const notes = JSON.stringify(OWNER_NOTES.map(([start, string, fret]) => ({ start, dur: 0.5, string, fret })));
  w.eval(`
    startNewSongFromHome();
    sections = [{ id: 1, type: 'Intro', repeat: 1, key: null, shift: null, timeSig: null, bpm: null, strumPattern: null, squares: [
      { id: 101, repeat: 1, customBeats: null, events: [{ chord: 'Am', span: 4, timeSig: null }] },
      { id: 102, type: 'tab', repeat: 1, customBeats: null, beats: 8, notes: ${notes}, events: [] },
      { id: 103, type: 'tab', repeat: 1, customBeats: null, beats: 8, notes: ${notes}, events: [] },
      { id: 104, repeat: 1, customBeats: null, events: [{ chord: 'E', span: 4, timeSig: null }] }
    ] }];
    if (typeof timelineMode !== 'undefined' && timelineMode) toggleTimelineMode();
    if (window.StruChordTracks) window.StruChordTracks.resetToEmpty();
    render();
    resetHistory();
  `);
  await sleep(400);

  const sq = (id) => doc.querySelector(`#sectionsContainer .square[data-square="${id}"]`);
  const tab1 = sq(102);
  const tab2 = sq(103);
  const chordBefore = sq(101);
  const chordAfter = sq(104);
  assert(tab1 && tab2 && chordBefore && chordAfter, 'четыре ряда построены');

  // А. Черта в блоке редактора — по одной на такт-границу.
  const bars1 = tab1.querySelectorAll('.tab-digits-barline');
  assert.strictEqual(bars1.length, 1, `в таб-блоке одна тактовая черта (${bars1.length})`);
  assert.strictEqual(tab2.querySelectorAll('.tab-digits-barline').length, 1, 'во втором блоке тоже одна');
  assert.strictEqual(Number(bars1[0].getAttribute('stroke-width')), 1, 'черта блока — 1 px');
  assert.strictEqual(tab1.querySelector('.tab-insert').dataset.tabBeatOffset, '0',
    'у отдельного блока смещение в такте — 0');
  assert.strictEqual(tab1.querySelectorAll('.tab-digits-line').length, 6, 'шесть линий струн на месте');

  // Б. Зазор 8 px и полное скругление.
  const mt = (el) => w.getComputedStyle(el).marginTop;
  const radius = (el) => w.getComputedStyle(el.querySelector('.square-inner')).borderRadius;
  assert.strictEqual(mt(tab1), '8px', `над первым таб-блоком 8 px (${mt(tab1)})`);
  assert.strictEqual(mt(tab2), '8px', `между двумя таб-блоками 8 px (${mt(tab2)})`)
  assert.strictEqual(mt(chordAfter), '8px', `между таб-блоком и рядом аккордов 8 px (${mt(chordAfter)})`);
  assert.strictEqual(mt(chordBefore), '0px', 'над первым рядом секции лишнего поля нет');
  assert.strictEqual(radius(tab1), '1.125rem', `у таб-блока полное скругление (${radius(tab1)})`);
  assert.strictEqual(radius(tab2), '1.125rem', 'у второго таб-блока тоже');

  // В. Ничего из 0.892 не поехало: ряд и жест на месте.
  assert(doc.querySelector('#sectionsContainer .square--tab[data-square="102"]'), 'таб-блок остался таб-блоком');
  assert(w.eval('typeof dragMove') === 'object', 'сессия переноса одна и на месте');

  // Г. Лента: клетка, черта и её совпадение с чертой линейки счёта.
  w.eval("toggleTimelineMode();");
  await sleep(500);
  const cell = doc.querySelector('#timelineTrack .tl-cell--tab');
  assert(cell, 'таб-клетка в Ленте построена');
  const cellW = parseFloat(cell.style.width);
  const lentaBars = cell.querySelectorAll('.tab-digits-barline');
  assert.strictEqual(lentaBars.length, 1, `в клетке Ленты одна тактовая черта на два такта (${lentaBars.length})`);
  const barX = Number(lentaBars[0].getAttribute('x1'));
  assert(Math.abs(barX - cellW / 2) < 0.6,
    `черта стоит на половине клетки: ${r3(barX)} при ширине ${r3(cellW)}`);
  assert.strictEqual(cell.querySelector('.tab-insert').dataset.tabBeatOffset, '0',
    'клетка Ленты получает смещение вставки в такте');
  // Линейка счёта: тактовая черта `.tl-tick.is-bar` должна стоять на той же x.
  const ruler = doc.getElementById('timelineRhythm');
  const barTicks = [...ruler.querySelectorAll('.tl-tick.is-bar')].map((t) => parseFloat(t.style.left));
  const cellLeft = (() => {
    let left = 0;
    for (const sib of [...cell.parentElement.children]) {
      if (sib === cell) break;
      if (sib.classList && sib.classList.contains('tl-cell')) left += parseFloat(sib.style.width) || 0;
    }
    return left;
  })();
  const want = cellLeft + barX;
  assert(barTicks.some((x) => Math.abs(x - want) <= 1),
    `черта стана совпадает с тактовой чертой линейки (±1 px): ${r3(want)} среди ${barTicks.slice(0, 6).map(r3)}`);
  // Верх стана в Ленте ниже, чем был: воздух сверху.
  const lentaSvg = cell.querySelector('svg.tab-digits-svg');
  const digitY = Number(lentaSvg.querySelector('.tab-digits-digit').getAttribute('y'));
  const digitFont = Number(lentaSvg.querySelector('.tab-digits-digit').getAttribute('font-size'));
  assert(digitFont >= 19, `цифра Ленты ≥ 19 px (${r3(digitFont)})`);
  assert(digitY - (digitFont * 0.72) / 2 >= 3,
    `над верхней цифрой не меньше 3 px воздуха (${r3(digitY - (digitFont * 0.72) / 2)})`);
  w.eval("toggleTimelineMode();");
  await sleep(200);

  assert(!errors.length, 'за весь стенд ошибок нет: ' + errors.slice(0, 2).join(' | '));
  ok('Живой стенд 0.893: черта в блоке и в Ленте на одной вертикали с линейкой, зазор 8 px, верх стана ниже');
  w.close();
}

async function main() {
  await runGeometry();
  await runLive();
  console.log(`\n0.893 «Тактовые черты в табе, зазор 8 px, воздух сверху»: ${passed} групп OK`);
}

main().catch((e) => {
  console.error(e && e.stack ? e.stack : e);
  process.exit(1);
});
