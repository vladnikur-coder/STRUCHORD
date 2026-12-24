#!/usr/bin/env node
/**
 * 0.905 · B-12.31 · Многотактовый таб-блок: клик в такт + перетаскивание каждого такта как ячейки.
 *
 * Проверяет:
 *   1. Статика: версия 0.905 во всех местах, монолитный рендер сохранён,
 *      помощники tabBlockBars / tabBlockBarAtClientX / tabOpenBlockAtClick /
 *      tabExtractBarFromSquare / tabInsertBarIntoSquare / tabMoveBarWithinSquare /
 *      dragMoveCommitTabBar на месте.
 *   2. Геометрия тактов и нарезка нот: реальный файл «Звери — Дожди-Пистолеты»
 *      (4 такта, 31 нота) режется ровно на 4 такта; клик по координатам
 *      такта 0/1/2/3 открывает редактор всей вставки (16 долей, 31 нота) с
 *      курсором на нажатом такте (`gpCursor.bar` / `tabAtCursor.start`).
 *   3. Живой перенос через pointerdown → hold → pointermove → pointerup:
 *      - при удержании/взятии подсвечивается/приглушается только взятый такт
 *        (`.tab-bar-slot.is-drag-pressed` / `.tab-bar-slot.is-drag-source`),
 *        вся карточка остаётся цельной и не тускнеет;
 *      - перестановка такта 1 → конец меняет порядок тактов внутри блока и
 *        откатывается одним Undo (`Ctrl+Z`);
 *      - бросок такта 1 в ряд аккордов превращает его в таб-ячейку (`isTab`)
 *        внутри ряда, а исходный блок сжимается до 3 тактов;
 *      - бросок такта 2 между рядами выносит его отдельной 1-тактовой строкой,
 *        а исходный блок сжимается до 3 тактов;
 *      - бросок 1-тактовой таб-строки или таб-ячейки в таб-блок вливает такт
 *        обратно в монолитный блок.
 *   4. Бросок такта на собственные границы (`barIndex` / `barIndex + 1`) —
 *      ничего не меняет и не плодит запись в истории.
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
const DOZHDI_JSON = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'uploads', 'Звери - Дожди-Пистолеты.struchord.json'), 'utf8'),
);

let passed = 0;
const ok = (name) => {
  passed += 1;
  console.log(`  ok  ${name}`);
};

// 1. Статика
{
  // 0.909: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  // 0.910: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  assert(HTML.includes('ver 0.913'), 'STRUCHORD.html header is ver 0.910');
  assert(SW.includes("const CACHE_NAME = 'struchord-v913';"), 'sw.js CACHE_NAME is struchord-v910');
  assert(README.includes('`0.913`'), 'README header is 0.906');
  assert(ROADMAP.includes('**0.913**'), 'ROADMAP header is 0.906');
  assert(CHANGELOG.includes('## 0.908'), 'CHANGELOG has 0.907 entry');
  assert(HTML.includes('function tabBlockBars('), 'tabBlockBars present');
  assert(HTML.includes('function tabOpenBlockAtClick('), 'tabOpenBlockAtClick present');
  assert(HTML.includes('function dragMoveCommitTabBar('), 'dragMoveCommitTabBar present');
  assert(HTML.includes('.tab-bar-slot:hover'), 'tab-bar-slot CSS :hover present');
  assert(HTML.includes('.tab-bar-slot.is-drag-pressed'), 'tab-bar-slot CSS .is-drag-pressed present');
  assert(HTML.includes('.tab-bar-slot.is-drag-source'), 'tab-bar-slot CSS .is-drag-source present');
  assert(!HTML.includes('tabBarHoverUpdate') && !HTML.includes('.tab-bar-hover-slice') && !HTML.includes('.tab-bar-drag-slice'),
    'no separate custom hover/slice entity');
  ok('Статика 0.905: версии, функции нарезки/клика/перетаскивания и единый .tab-bar-slot CSS на месте');
}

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
      });
      if (!win.Element.prototype.animate) {
        win.Element.prototype.animate = () => ({ cancel() {}, finished: Promise.resolve() });
      }
      if (!win.Element.prototype.scrollTo) win.Element.prototype.scrollTo = () => {};
      if (!win.Element.prototype.scrollIntoView) win.Element.prototype.scrollIntoView = () => {};
      if (!win.ResizeObserver) {
        win.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
      }
    },
  });
  return { dom, win: dom.window, errors };
}

function rectOf(left, top, width, height) {
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top };
}

function layoutSectionDom(win, secEl, { cardWidth = 900, barHeight = 110, chordRowHeight = 80 } = {}) {
  const listEl = secEl.querySelector('.squares-list');
  const rows = [...listEl.querySelectorAll(':scope > .square')];
  let y = 100;
  for (const row of rows) {
    const h = row.classList.contains('square--tab') ? barHeight : chordRowHeight;
    const rr = rectOf(40, y, cardWidth, h);
    row.getBoundingClientRect = () => rr;
    row.getClientRects = () => [rr];
    const inner = row.querySelector('.square-inner');
    if (inner) {
      inner.getBoundingClientRect = () => rr;
      inner.getClientRects = () => [rr];
      const wraps = [...inner.querySelectorAll(':scope > .chord-wrapper')];
      if (wraps.length) {
        const w = cardWidth / wraps.length;
        wraps.forEach((cw, i) => {
          const wr = rectOf(40 + i * w, y, w, h);
          cw.getBoundingClientRect = () => wr;
          cw.getClientRects = () => [wr];
        });
      }
    }
    const card = row.querySelector('.tab-insert');
    if (card) {
      card.getBoundingClientRect = () => rr;
      const svg = card.querySelector('.tab-digits-svg');
      if (svg) svg.getBoundingClientRect = () => rr;
      const slots = [...card.querySelectorAll(':scope > .tab-bar-slot')];
      if (slots.length) {
        const sw = cardWidth / slots.length;
        slots.forEach((slot, i) => {
          const sr2 = rectOf(40 + i * sw, y + 2, sw, Math.max(20, h - 4));
          slot.getBoundingClientRect = () => sr2;
          slot.getClientRects = () => [sr2];
        });
      }
    }
    y += h + 10;
  }
  const lr = rectOf(40, 100, cardWidth, Math.max(40, y - 100));
  listEl.getBoundingClientRect = () => lr;
  listEl.getClientRects = () => [lr];
  const sr = rectOf(20, 60, cardWidth + 40, Math.max(80, y - 40));
  secEl.getBoundingClientRect = () => sr;
  secEl.getClientRects = () => [sr];
}

function firePointer(win, el, type, x, y, extra = {}) {
  const ev = new win.Event(type, { bubbles: true, cancelable: true });
  Object.assign(ev, {
    clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0,
    buttons: type === 'pointerup' ? 0 : 1, ...extra,
  });
  el.dispatchEvent(ev);
}

async function loadDozhdi(win) {
  const file = new win.File(
    [JSON.stringify(DOZHDI_JSON)],
    'Звери - Дожди-Пистолеты.struchord.json',
    { type: 'application/json' },
  );
  await win.importSong(file);
  await sleep(40);
}

(async () => {
  const { dom, win, errors } = boot();
  try {
    await sleep(60);

    // 2. Загрузка «Дожди-Пистолеты» и клик в каждый из 4 тактов
    {
      await loadDozhdi(win);
      const sec = win.eval('sections')[0];
      const tabSq = sec.squares.find((q) => q.type === 'tab');
      assert.strictEqual(tabSq.beats, 16, 'исходно 4 такта (16 долей)');
      assert.strictEqual(tabSq.notes.length, 31, 'исходно 31 нота');

      const secEl = win.document.querySelector(`.section-card[data-id="${sec.id}"]`);
      layoutSectionDom(win, secEl);

      const card = secEl.querySelector(`.square--tab[data-square="${tabSq.id}"] .tab-insert`);
      assert(card, 'карточка таб-блока отрендерена монолитно');
      assert.strictEqual(secEl.querySelectorAll('.square--tab').length, 1, 'один монолитный .square--tab');
      assert.strictEqual(card.querySelectorAll('.tab-digits-barline').length, 3, 'три тактовые черты внутри SVG');

      const ranges = win.tabBlockBarRangesForSquare(tabSq, sec.timeSig, card);
      assert.strictEqual(ranges.length, 4, 'нарезка отдала 4 такта');
      assert.deepStrictEqual(
        JSON.parse(JSON.stringify(ranges.map((r) => [r.barIndex, r.start, r.end]))),
        [[0, 0, 4], [1, 4, 8], [2, 8, 12], [3, 12, 16]],
        'границы тактов точные',
      );

      // Потактовые слоты .tab-bar-slot (штатный CSS :hover / press / source)
      const slots = [...card.querySelectorAll(':scope > .tab-bar-slot')];
      assert.strictEqual(slots.length, 4, 'внутри многотактовой карточки ровно 4 .tab-bar-slot');
      assert.deepStrictEqual(
        slots.map((el) => Number(el.dataset.barIndex)),
        [0, 1, 2, 3],
        'индексы .tab-bar-slot совпадают с тактами 0..3',
      );

      for (let b = 0; b < 4; b += 1) {
        const midX = (ranges[b].x0 + ranges[b].x1) / 2;
        win.tabOpenBlockAtClick(sec.id, tabSq.id, { target: slots[b], currentTarget: card, clientX: midX });
        const ed = win.eval('tabInsertEditorState');
        assert(ed, `редактор открылся на такте ${b}`);
        assert.strictEqual(ed.draft.beats, 16, 'открыта ВСЯ вставка (16 долей)');
        assert.strictEqual(ed.draft.notes.length, 31, 'в редакторе все 31 нота');
        assert.strictEqual(ed.initialBarIndex, b, `передан нажатый такт ${b}`);
        const curStart = win.eval('tabAtCursor.start');
        assert(Math.abs(curStart - b * 4) < 1e-6, `курсор поставлен на начало такта ${b} (start=${curStart})`);
        const cancel = ed.overlay.querySelector('[data-tab-cancel]');
        cancel.click();
        assert.strictEqual(win.eval('tabInsertEditorState'), null, 'редактор закрыт без подтверждения');
      }
      ok('Клик по каждому из 4 тактов открывает всю вставку с курсором на нажатом такте');
    }

    // 3. Перетаскивание такта 1 в конец того же блока + Ctrl+Z
    {
      await loadDozhdi(win);
      const sec = win.eval('sections')[0];
      const tabSq = sec.squares.find((q) => q.type === 'tab');
      const secEl = win.document.querySelector(`.section-card[data-id="${sec.id}"]`);
      layoutSectionDom(win, secEl);

      const origBars = win.tabBlockBars(16, 4).map((b) =>
        win.tabSliceBarNotes(tabSq.notes, b.start, b.end, sec.timeSig, win.tabInsertDomainFrom(tabSq))
      );
      const card = secEl.querySelector(`.square--tab[data-square="${tabSq.id}"] .tab-insert`);
      const ranges = win.tabBlockBarRangesForSquare(tabSq, sec.timeSig, card);
      const bar1MidX = (ranges[1].x0 + ranges[1].x1) / 2;
      const bar1MidY = (ranges[1].x0 >= 0) ? 155 : 155;

      const slots = [...card.querySelectorAll(':scope > .tab-bar-slot')];
      const histBefore = win.historyDebugState().index;
      firePointer(win, slots[1], 'pointerdown', bar1MidX, bar1MidY);
      await sleep(160);
      const pressedSlice = card.querySelector('.tab-bar-slot[data-bar-index="1"].is-drag-pressed');
      assert(pressedSlice, 'при удержании подсвечивается только взятый .tab-bar-slot');
      assert.strictEqual(card.querySelectorAll('.tab-bar-slot.is-drag-pressed').length, 1,
        'остальные такты не зажимаются');
      assert(!secEl.querySelector(`.square--tab[data-square="${tabSq.id}"]`).classList.contains('is-drag-pressed'),
        'вся карточка целиком не зажимается');

      await sleep(420); // >= DRAG_HOLD_MS (500 мс)
      const sourceSlice = card.querySelector('.tab-bar-slot[data-bar-index="1"].is-drag-source');
      assert(sourceSlice, 'при взятии тускнеет только .tab-bar-slot такта-источника');
      assert.strictEqual(card.querySelectorAll('.tab-bar-slot.is-drag-source').length, 1,
        'остальные такты не тускнеют');
      assert(!secEl.querySelector(`.square--tab[data-square="${tabSq.id}"]`).classList.contains('is-drag-source'),
        'вся карточка не тускнеет');

      // Бросаем на правый край блока (за такт 3 → граница 4)
      const endX = ranges[3].x1 - 4;
      firePointer(win, win.document, 'pointermove', endX, bar1MidY);
      firePointer(win, win.document, 'pointerup', endX, bar1MidY);
      await sleep(20);

      assert.strictEqual(tabSq.beats, 16, 'длина блока осталась 16 долей');
      const afterBars = win.tabBlockBars(16, 4).map((b) =>
        win.tabSliceBarNotes(tabSq.notes, b.start, b.end, sec.timeSig, win.tabInsertDomainFrom(tabSq))
      );
      assert.strictEqual(JSON.stringify(afterBars[0]), JSON.stringify(origBars[0]), 'такт 0 остался на месте');
      assert.strictEqual(JSON.stringify(afterBars[1]), JSON.stringify(origBars[2]), 'такт 2 сдвинулся на место 1');
      assert.strictEqual(JSON.stringify(afterBars[2]), JSON.stringify(origBars[3]), 'такт 3 сдвинулся на место 2');
      assert.strictEqual(JSON.stringify(afterBars[3]), JSON.stringify(origBars[1]), 'такт 1 встал в конец блока');
      assert.strictEqual(win.historyDebugState().index, histBefore + 1, 'ровно 1 запись в истории');

      // Откат Ctrl+Z
      win.undoEdit();
      await sleep(20);
      const restoredSq = win.eval('sections')[0].squares.find((q) => q.type === 'tab');
      const restoredBars = win.tabBlockBars(16, 4).map((b) =>
        win.tabSliceBarNotes(restoredSq.notes, b.start, b.end, win.eval('sections')[0].timeSig, win.tabInsertDomainFrom(restoredSq))
      );
      assert.strictEqual(JSON.stringify(restoredBars), JSON.stringify(origBars), 'один Undo восстановил исходный порядок тактов');
      ok('Перестановка такта внутри блока + Undo работают чисто');
    }

    // 4. Бросок такта 1 в ряд аккордов (другой секции) как ячейки + вливание обратно + вынос отдельной строкой + no-op
    {
      await loadDozhdi(win);
      const allSecs = win.eval('sections');
      const sec = allSecs[0];
      const tabSq = sec.squares.find((q) => q.type === 'tab');
      const chordSec = allSecs.find((s) => s.squares.some((q) => q.type !== 'tab' && Array.isArray(q.events) && q.events.length > 0));
      const chordSq = chordSec && chordSec.squares.find((q) => q.type !== 'tab' && Array.isArray(q.events) && q.events.length > 0);
      assert(chordSq, 'в песне есть ряд аккордов');

      const secEl = win.document.querySelector(`.section-card[data-id="${sec.id}"]`);
      const chordSecEl = win.document.querySelector(`.section-card[data-id="${chordSec.id}"]`);
      layoutSectionDom(win, secEl);
      if (chordSecEl !== secEl) {
        layoutSectionDom(win, chordSecEl);
        const cr0 = secEl.getBoundingClientRect();
        const shiftY = cr0.bottom + 40;
        const list2 = chordSecEl.querySelector('.squares-list');
        for (const el of [chordSecEl, list2, ...list2.querySelectorAll('.square, .square-inner, .chord-wrapper, .tab-insert')]) {
          const orig = el.getBoundingClientRect();
          const shifted = rectOf(orig.left, orig.top + shiftY, orig.width, orig.height);
          el.getBoundingClientRect = () => shifted;
          if (el.getClientRects) el.getClientRects = () => [shifted];
        }
      }
      let card = secEl.querySelector(`.square--tab[data-square="${tabSq.id}"] .tab-insert`);
      let ranges = win.tabBlockBarRangesForSquare(tabSq, sec.timeSig, card);
      const bar1MidX = (ranges[1].x0 + ranges[1].x1) / 2;
      const chordRowEl = chordSecEl.querySelector(`.square[data-square="${chordSq.id}"]`);
      const chordRect = chordRowEl.getBoundingClientRect();

      const chordBeforeSpans = Array.from(chordSq.events.map((ev) => ev.chord + ':' + ev.span));
      assert.deepStrictEqual(chordBeforeSpans, ['Am:4', 'Dm:2', 'E:2'], 'исходный ряд Куплета: Am:4, Dm:2, E:2');

      // 4a. Бросок в середину ряда аккордов
      firePointer(win, card, 'pointerdown', bar1MidX, 155);
      await sleep(560);
      firePointer(win, win.document, 'pointermove', chordRect.left + 30, (chordRect.top + chordRect.bottom) / 2);
      firePointer(win, win.document, 'pointerup', chordRect.left + 30, (chordRect.top + chordRect.bottom) / 2);
      await sleep(20);

      assert.strictEqual(tabSq.beats, 12, 'в монолитном блоке осталось 3 такта (12 долей)');
      assert(chordSq.events.some((ev) => ev && ev.isTab && Math.abs(ev.span - 4) < 1e-6),
        'в ряду аккордов появилась таб-ячейка длиной 4 доли');
      assert.deepStrictEqual(
        Array.from(chordSq.events.filter((ev) => !ev.isTab).map((ev) => ev.chord + ':' + ev.span)),
        ['Am:4', 'Dm:2', 'E:2'],
        '0.905: при вставке таба в ряд длины Am, Dm и E не исказились',
      );

      // 4b. Вливаем эту таб-ячейку обратно в монолитный таб-блок!
      layoutSectionDom(win, secEl);
      layoutSectionDom(win, chordSecEl);
      if (chordSecEl !== secEl) {
        const cr0 = secEl.getBoundingClientRect();
        const shiftY = cr0.bottom + 40;
        const list2 = chordSecEl.querySelector('.squares-list');
        for (const el of [chordSecEl, list2, ...list2.querySelectorAll('.square, .square-inner, .chord-wrapper, .tab-insert')]) {
          const orig = el.getBoundingClientRect();
          const shifted = rectOf(orig.left, orig.top + shiftY, orig.width, orig.height);
          el.getBoundingClientRect = () => shifted;
          if (el.getClientRects) el.getClientRects = () => [shifted];
        }
      }
      const inlineCell = chordSecEl.querySelector(`.square[data-square="${chordSq.id}"] .chord-wrapper--tab`);
      assert(inlineCell, 'в DOM появилась .chord-wrapper--tab');
      const cellRect = inlineCell.getBoundingClientRect();
      card = secEl.querySelector(`.square--tab[data-square="${tabSq.id}"] .tab-insert`);
      const cardRect = card.getBoundingClientRect();

      firePointer(win, inlineCell, 'pointerdown', cellRect.left + cellRect.width / 2, cellRect.top + cellRect.height / 2);
      await sleep(560);
      firePointer(win, win.document, 'pointermove', cardRect.left + 10, (cardRect.top + cardRect.bottom) / 2);
      firePointer(win, win.document, 'pointerup', cardRect.left + 10, (cardRect.top + cardRect.bottom) / 2);
      await sleep(20);

      assert.strictEqual(tabSq.beats, 16, 'таб-ячейка влилась обратно в таб-блок (снова 16 долей)');
      assert(!chordSq.events.some((ev) => ev && ev.isTab), 'таб-ячейка ушла из ряда аккордов');
      assert.deepStrictEqual(
        Array.from(chordSq.events.map((ev) => ev.chord + ':' + ev.span)),
        ['Am:4', 'Dm:2', 'E:2'],
        '0.905: после возврата таба в Интро длительности Am (4), Dm (2), E (2) остались точными',
      );

      // 4c. Бросок такта 2 отдельной строкой между рядами
      layoutSectionDom(win, secEl);
      card = secEl.querySelector(`.square--tab[data-square="${tabSq.id}"] .tab-insert`);
      ranges = win.tabBlockBarRangesForSquare(tabSq, sec.timeSig, card);
      const bar2MidX = (ranges[2].x0 + ranges[2].x1) / 2;
      const sqCountBefore = sec.squares.length;
      const listRect = secEl.querySelector('.squares-list').getBoundingClientRect();

      firePointer(win, card, 'pointerdown', bar2MidX, 155);
      await sleep(560);
      firePointer(win, win.document, 'pointermove', listRect.left + 120, listRect.bottom + 15);
      firePointer(win, win.document, 'pointerup', listRect.left + 120, listRect.bottom + 15);
      await sleep(20);

      assert.strictEqual(sec.squares.length, sqCountBefore + 1, 'добавилась отдельная 1-тактовая строка');
      const newSq = sec.squares[sec.squares.length - 1];
      assert.strictEqual(newSq.type, 'tab', 'новая строка имеет type=tab');
      assert.strictEqual(newSq.beats, 4, 'длина новой строки — 1 такт (4 доли)');
      assert.strictEqual(tabSq.beats, 12, 'исходный блок уменьшился до 12 долей');

      // 4d. Бросок такта 0 на свою же границу — без правки истории
      layoutSectionDom(win, secEl);
      card = secEl.querySelector(`.square--tab[data-square="${tabSq.id}"] .tab-insert`);
      ranges = win.tabBlockBarRangesForSquare(tabSq, sec.timeSig, card);
      const hBeforeNoop = win.historyDebugState().index;
      firePointer(win, card, 'pointerdown', (ranges[0].x0 + ranges[0].x1) / 2, 155);
      await sleep(560);
      firePointer(win, win.document, 'pointermove', ranges[0].x0 + 2, 155);
      firePointer(win, win.document, 'pointerup', ranges[0].x0 + 2, 155);
      await sleep(20);
      assert.strictEqual(win.historyDebugState().index, hBeforeNoop, 'бросок на свою границу не меняет историю');

      ok('Вынос в ряд, вливание обратно, вынос отдельной строкой и no-op на свою границу');
    }

    // 5. Защита от выделения текста в Safari (is-drag-pending / selectstart / dragstart) и скрытие кнопок при переносе
    {
      await loadDozhdi(win);
      await sleep(30);
      const sec = win.eval('sections')[0];
      const tabSq = sec.squares.find((q) => q.type === 'tab');
      const secEl = win.document.querySelector(`.section-card[data-id="${sec.id}"]`);
      layoutSectionDom(win, secEl);
      const card = secEl.querySelector(`.square--tab[data-square="${tabSq.id}"] .tab-insert`);
      const slot0 = card.querySelector('.tab-bar-slot[data-bar-index="0"]');
      const chordWrap = win.document.querySelector('.chord-wrapper');
      chordWrap.classList.add('is-buttons-armed');

      firePointer(win, slot0, 'pointerdown', 60, 155);
      assert.strictEqual(win.document.body.classList.contains('is-drag-pending'), true,
        'после pointerdown на карточке сразу ставится body.is-drag-pending');

      const selEv = new win.Event('selectstart', { bubbles: true, cancelable: true });
      slot0.dispatchEvent(selEv);
      assert.strictEqual(selEv.defaultPrevented, true, 'selectstart подавляется в фазе удержания');

      const dragEv = new win.Event('dragstart', { bubbles: true, cancelable: true });
      chordWrap.dispatchEvent(dragEv);
      assert.strictEqual(dragEv.defaultPrevented, true, 'нативный HTML5 dragstart подавляется на карточках');

      await sleep(560);
      assert.strictEqual(win.document.body.classList.contains('is-drag-pending'), false,
        'после взятия жеста is-drag-pending снимается');
      assert.strictEqual(win.document.body.classList.contains('is-drag-moving'), true,
        'после взятия жеста ставится body.is-drag-moving');
      assert.strictEqual(win.document.querySelectorAll('.chord-wrapper.is-buttons-armed').length, 0,
        'при старте переноса .is-buttons-armed снимается со всех аккордов');

      firePointer(win, win.document, 'pointercancel', 60, 155);
      await sleep(20);
      assert.strictEqual(win.document.body.classList.contains('is-drag-moving'), false,
        'после pointercancel body.is-drag-moving очищается');
      assert(/body\.is-drag-moving\s+\.chord-buttons/.test(HTML),
        'в CSS есть правило скрытия .chord-buttons при body.is-drag-moving');
      ok('Защита от выделения текста (Safari) и скрытие .chord-buttons во время переноса');
    }

    assert.strictEqual(errors.length, 0, 'ошибок в jsdom не было: ' + errors.join('; '));
    console.log(`\n0.905 «Потактовое перетаскивание и клик таб-блока»: ${passed} групп OK`);
  } finally {
    dom.window.close();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
