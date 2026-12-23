#!/usr/bin/env node
'use strict';
// 0.903 · Окно «Таб-вставка»: работающий «Авто» (замер после раскладки, старт
// с 2.1, порог 14 px и откат на 16 px), номера долей в блоке всегда на своём
// времени, подложки близких цифр слиты, края блока — ½ цифры + 4 px.
//
// jsdom не считает раскладку (clientHeight/scrollHeight = 0, rAF — таймер),
// поэтому проверяются:
//   1) статика: константы, CSS вуали и 42vh, порядок вызовов в renderFinished,
//      старт «Авто» при открытии, наблюдатель размера с фильтром полосы прокрутки;
//   2) чистое правило шага на РЕАЛЬНОЙ таблице высот из Chromium (замеры
//      стенда 0.903: «Дожди-Пистолеты» 1280×900, «Кукла Колдуна», 1 такт);
//   3) края блока — tabDigitsBlockPlace: поля padLeft/padRight, ось времени от них;
//   4) подложки — tabDigitsHaloRects: слияние < 6 px в блоке и ячейке, Лента
//      без изменений;
//   5) линейка — tabDigitsRulerPlace: номера долей не пропадают, «и/та»
//      сдвигается ≤ 8 px и ≤ room/2, кегль ≥ 9, чернила не пересекаются;
//   6) раскладка «Дождей» (31 нота / 16 долей / 909 px): такт 1 «1 2 3 4» все
//      на своих долях, 5 приглушённых номеров, 28 подложек вместо 31, первая
//      цифра ≥ 10 px от края, 3 тактовые черты;
//   7) живой DOM: блок в сетке и ячейка ряда с двузначными ладами — точки
//      между подложками исчезли, цифры на местах;
//   8) редактор: при открытии индекс масштаба — стартовый (2.1), ручной «+»
//      снимает запрос «Авто», закрытие возвращает старт.
//
// Запуск: node dev/tests/b12-tab-editor-autofit-0903.js

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..', '..',);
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
const r2 = (v) => Math.round(Number(v) * 100) / 100;
const between = (from, to) => {
  const i = HTML.indexOf(from);
  assert(i >= 0, `не найдено: ${from}`);
  const j = HTML.indexOf(to, i);
  assert(j > i, `не найдено: ${to}`);
  return HTML.slice(i, j);
};

// Интро «Дожди-Пистолеты» (реконструкция по описанию владельца: 4 такта, 31 нота).
const DOZHDI = [
  [0, 4, 3], [0, 2, 0], [0.5, 3, 2], [1, 4, 3], [1.5, 4, 1], [1.75, 4, 3],
  [2.5, 3, 2], [3, 4, 3], [3.5, 4, 1],
  [4, 2, 3], [4.5, 3, 2], [5, 4, 1], [5.5, 4, 0], [5.75, 4, 1],
  [6.5, 3, 2], [7, 4, 3], [7.5, 4, 1],
  [8, 1, 0], [8.5, 2, 2], [9, 4, 1], [9.5, 4, 0], [9.75, 4, 1],
  [10.5, 3, 2], [11, 4, 1], [11.5, 4, 0],
  [12, 0, 3], [12.5, 2, 0], [13, 4, 0], [13.5, 3, 2], [13.75, 4, 0],
  [14.5, 4, 1],
];
const notesOf = (list, dur = 0.25) => list.map(([start, string, fret]) => ({ start, dur, string, fret }));

// =====================================================================
// 1. Статика
// =====================================================================
{
  // 0.909: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  // 0.910: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  assert(HTML.includes('ver 0.910'), 'STRUCHORD.html header is ver 0.910');
  assert(SW.includes("const CACHE_NAME = 'struchord-v910';"), 'sw.js CACHE_NAME is struchord-v910');
  assert(README.includes('`0.910`'), 'README header is 0.906');
  assert(ROADMAP.includes('**0.910**'), 'ROADMAP header is 0.906');
  assert(CHANGELOG.includes('## 0.908'), 'CHANGELOG has 0.907 entry');

  // Константы правила.
  assert(/const TAB_AT_AUTO_SCALE_INDEX = 0;/.test(HTML), '«Авто» стартует с самого крупного шага (индекс 0 = 2.1)');
  assert(/const TAB_AT_FIT_MIN_DIGIT_PX = 14;/.test(HTML), 'предел поиска «всё влезло» — 14 px');
  assert(/const TAB_AT_MIN_DIGIT_PX = 16;/.test(HTML), 'откат — шаг с цифрой ≥ 16 px');
  assert(/const TAB_DIGITS_HALO_MIN_GAP = 6;/.test(HTML), 'подложки с щелью < 6 px сливаются');
  assert(/const TAB_DIGITS_BLOCK_EDGE_AIR = 4;/.test(HTML), 'воздух края блока — 4 px');
  assert(/const TAB_DIGITS_LABEL_SHIFT_MAX = 8;/.test(HTML), 'сдвиг «и/та» ≤ 8 px');
  assert(/const TAB_DIGITS_LABEL_FONT_MIN = 9;/.test(HTML), 'кегль подписи ≥ 9 px');

  // При открытии старт — самый крупный шаг на любом устройстве (прежде — по ширине окна).
  assert(!/window\.innerWidth <= 480\) \? 3 : 2;/.test(HTML), 'старт «Авто» больше не зависит от ширины окна');
  assert(/function tabAtFitRequest\(\) \{\n  tabAtFitPending = true;\n\}/.test(HTML), 'запрос «Авто» — явный флаг');
  assert(/tabAtScaleIndex = TAB_AT_AUTO_SCALE_INDEX;\n    tabAtFitRequest\(\);/.test(HTML), 'кнопка «Авто» стартует с 2.1 и запрашивает подбор');

  // renderFinished больше не меряет высоту сам — планирует после раскладки.
  const rf = between('tabAtApi.renderFinished.on(() => {', 'const pick = beat => {');
  assert(!/tabAtAutoFit\(\);/.test(rf.replace(/tabAtFitSchedule\(\);/g, '')), 'в renderFinished прямой вызов tabAtAutoFit убран');
  assert(rf.includes('tabAtFitSchedule();'), 'renderFinished планирует замер после раскладки');
  const fit = between('function tabAtFitAfterLayout() {', 'let tabAtHostObserver = null;');
  assert(ffitHasTwoFrames(HTML), 'tabAtFitSchedule ждёт два кадра (rAF → rAF → замер)');
  assert(/if \(!tabAtFitPending\) tabAtFitSetVeil\(false\);/.test(fit), 'без запроса вуаль снимается');
  assert(/tabAtAutoFit\(\);\n  \/\/ Курсор и текущий такт видны после пересчёта/.test(fit), 'подбор и курсор — после раскладки');
  assert(/if \(step\.index !== tabAtScaleIndex\) \{\n      tabAtApplyScaleIndex\(step\.index\);/.test(between('function tabAtAutoFit() {', 'function tabAtFitSetVeil(')),
    'ветка «стоп» применяет откат на 1.2');
  function ffitHasTwoFrames(html) {
    const sch = between('function tabAtFitSchedule() {', 'function tabAtFitAfterLayout() {');
    return /tabAtFitFrame = raf\(\(\) => \{\n    tabAtFitFrame = raf\(\(\) => \{ tabAtFitFrame = 0; tabAtFitAfterLayout\(\); \}\);\n  \}\);/.test(sch);
  }

  // Вуаль на время цепочки + защитный таймаут; ручной зум и закрытие её снимают.
  const veil = between('function tabAtFitSetVeil(on) {', 'function tabAtFitRequest() {');
  assert(veil.includes("host.classList.toggle('is-autofit-pending', !!on);"), 'вуаль — класс is-autofit-pending на стане');
  assert(veil.includes('}, 4000);'), 'защитный таймаут вуали — 4 с');
  assert(/\.tab-at-host\.is-autofit-pending > svg,\n\.tab-at-host\.is-autofit-pending \.tab-at-cursor,\n\.tab-at-host\.is-autofit-pending \.tab-at-cursor-dot \{ visibility: hidden; \}/.test(HTML),
    'CSS вуали прячет svg стана и курсор, размер сохраняется');
  const zoom = between('function tabAtZoom(editor, mode) {', 'function tabAtRender(editor) {');
  assert(/editor\.manualZoom = true;\n    tabAtFitPending = false;\n    tabAtFitSetVeil\(false\);/.test(zoom), 'ручной «+»/«−» снимает запрос «Авто» и вуаль');

  // Наблюдатель размера: шум полосы прокрутки отфильтрован.
  const watch = between('function tabAtWatchHost(host) {', '// Клик и курсор используют одну шкалу времени');
  assert(watch.includes("if (key === '0x0') return;"), 'стан без размеров не считается первым сообщением');
  assert(/if \(h === ph && Math\.abs\(w - pw\) < 24\) return;/.test(watch), 'полоса прокрутки (ширина −15…−17 px, та же высота) подбор не перезапускает');
  assert(/if \(first\) return;/.test(watch), 'первое сообщение — первичная раскладка, подбор уже запрошен открытием');
  assert(/tabAtApplyScaleIndex\(TAB_AT_AUTO_SCALE_INDEX\);\n    \} else \{/.test(watch), 'смена размера: перезапуск с 2.1 через renderFinished');

  // Стану — 42 % окна на экранах от 800 px; ниже — прежняя формула с минимумом 220 px.
  assert(/--tab-staff-min: clamp\(13\.75rem, 32vh, 34rem\);/.test(HTML), 'базовая высота стана — как в 0.874 (минимум 220 px)');
  assert(/@media \(min-height: 800px\) \{\n  \.tab-insert-editor \{ --tab-staff-min: clamp\(13\.75rem, 42vh, 34rem\); \}\n\}/.test(HTML),
    'на экранах от 800 px стану — 42 % высоты окна');
  assert(/beats: built\.layout\.totalSpan \|\| editor\.draft\.beats,\n      draftBeats: editor\.draft\.beats,/.test(HTML), 'длина вставки для пересчёта — доли черновика');
  assert(/prevBeats !== editor\.draft\.beats && !editor\.manualZoom/.test(HTML), 'пересчёт по длине — по долям, не по числу тактов');
  ok('Статика 0.903: константы, старт с 2.1, замер после раскладки, вуаль, наблюдатель с фильтром, 42vh');
}

// =====================================================================
// Живой стенд (jsdom)
// =====================================================================
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeDom() {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => {
    if (!/Could not parse CSS|Not implemented/.test(e.message)) errors.push(e.message);
  });
  let raw = HTML;
  for (const f of ['keyboard-audio.js', 'keyboard-accompaniment.js']) {
    const tag = `<script src="./${f}"></script>`;
    if (raw.includes(tag)) raw = raw.replace(tag, () => `<script>${fs.readFileSync(path.join(ROOT, f), 'utf8')}</script>`);
  }
  const dom = new JSDOM(raw, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://localhost/?view=editor', virtualConsole: vc,
    beforeParse(w) {
      w.TextEncoder = TextEncoder;
      w.TextDecoder = TextDecoder;
      w.HTMLCanvasElement.prototype.getContext = () => new Proxy(
        { measureText: () => ({ width: 10 }), createLinearGradient: () => ({ addColorStop() {} }) },
        { get: (t, p) => (p in t ? t[p] : () => {}) },
      );
      w.URL.createObjectURL = () => 'blob:autofit-test';
      w.URL.revokeObjectURL = () => {};
      w.HTMLAnchorElement.prototype.click = () => {};
      w.confirm = () => true;
      w.alert = () => {};
      // rAF-шейм: ошибка внутри кадра (в jsdom нет Element.scrollTo, который
      // зовёт alphaTab) не должна ронять процесс Node — она попадает в errors.
      w.requestAnimationFrame = (cb) => setTimeout(() => { try { cb(Date.now()); } catch (e) { errors.push('rAF: ' + (e && e.message)); } }, 8);
      w.cancelAnimationFrame = (id) => clearTimeout(id);
      w.Element.prototype.scrollTo = function () {};
      w.Element.prototype.scrollIntoView = function () {};
      if (!w.ResizeObserver) w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
      w.FontFace = class { constructor() {} load() { return Promise.resolve(this); } };
      if (!w.document.fonts) w.document.fonts = { add() {}, check: () => true, ready: Promise.resolve(), forEach() {} };
      w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
      Object.defineProperty(w.HTMLElement.prototype, 'offsetWidth', { get() { return parseFloat(this.style && this.style.width) || 100; } });
      w.Element.prototype.getBoundingClientRect = function () {
        const w0 = parseFloat(this.style && this.style.width) || 0;
        const width = this.classList && this.classList.contains('tl-cell') ? w0 : 0;
        const height = this.classList && this.classList.contains('tl-cell') ? 98 : 0;
        return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height };
      };
    },
  });
  return { dom, w: dom.window, doc: dom.window.document, errors };
}

async function boot() {
  const ctx = makeDom();
  await sleep(1200);
  assert(!ctx.errors.length, 'стенд поднялся без ошибок: ' + ctx.errors.slice(0, 2).join(' | '));
  ctx.w.eval(`
    startNewSongFromHome();
    sections = [{ id: 1, type: 'Intro', repeat: 1, key: null, shift: null, timeSig: null, bpm: null, strumPattern: null, squares: [
      { id: 11, repeat: 1, customBeats: null, events: [
        { chord: 'C', span: 1, timeSig: null }, { chord: 'G', span: 1, timeSig: null },
        { chord: 'F', span: 1, timeSig: null }, { chord: 'E', span: 1, timeSig: null } ] },
      { id: 12, repeat: 1, customBeats: null, events: [
        { chord: 'Am', span: 2, timeSig: null },
        { isTab: true, chord: '', span: 2, timeSig: null, tabNotes: [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75].map((start, i) => ({ start, dur: 0.25, string: 4, fret: [10, 12, 13, 11, 10, 12, 13, 11][i] })) } ] },
      { id: 13, type: 'tab', repeat: 1, customBeats: 16, beats: 16, events: [], notes: ${JSON.stringify(notesOf(DOZHDI))} },
      { id: 14, type: 'tab', repeat: 1, customBeats: 8, beats: 8, events: [], notes: ${JSON.stringify(notesOf([[0, 4, 3], [1, 4, 3], [1.5, 4, 1], [2, 4, 3], [3, 4, 1], [4, 4, 3], [5, 4, 1], [6, 4, 3], [7, 4, 1]], 0.5))} },
    ] } ];
    render();
    resetHistory();
  `);
  await sleep(400);
  return ctx;
}

// =====================================================================
// 2. Правило шага на реальной таблице высот (Chromium 1280×900, хост 378 px)
// =====================================================================
function simulateChain(w, heights, hostHeight) {
  const step = w.eval('tabAtAutoFitStep');
  const scales = w.eval('TAB_AT_SCALES');
  let index = 0;
  const path = [index];
  for (let guard = 0; guard < 40; guard += 1) {
    const h = heights[Math.min(index, heights.length - 1)];
    const r = step(index, { overflowX: false, overflowY: h > hostHeight + 1, hostHeight });
    if (r.stop) return { index: r.index, scroll: r.scroll, scale: scales[r.index], path };
    index = r.index;
    path.push(index);
  }
  throw new Error('цепочка не сошлась');
}

async function main() {
  // -------------------------------------------------------------------
  // 2. Правило шага — таблица высот из Chromium
  // -------------------------------------------------------------------
  {
    const ctx = await boot();
    const { w } = ctx;
    const scales = w.eval('TAB_AT_SCALES');
    const digit = (i) => 14 * scales[i];

    // «Дожди-Пистолеты», 1280×900, хост 1155×378: высоты содержимого по шагам
    // (стенд 0.903: 2.1 → 1016, 1.9 → 924, 1.7 → 836, 1.5 → 737, 1.35 → 671,
    // 1.2 → 604, 1.05 → 537; дальше — оценка по возрастанию, для правила не важна).
    const dozhdi = simulateChain(w, [1016, 924, 836, 737, 671, 604, 537, 479, 426, 303, 280], 378);
    assert(Math.abs(dozhdi.scale - 1.2) < 1e-9, `«Дожди» 1280×900: итог 1.2 (16,8 px), а не ${dozhdi.scale}`);
    assert(dozhdi.scroll === true, '«Дожди» 1280×900: не влезло и при 14 px — явная прокрутка');
    assert.deepStrictEqual(dozhdi.path, [0, 1, 2, 3, 4, 5, 6], 'цепочка прошла 2.1 → 1.05 и откатилась на 1.2');
    assert(digit(dozhdi.index) >= 16 - 1e-9, 'цифры не мельче 16 px при прокрутке');

    // Та же вставка при более высоком стане (например, 600 px): влезает на 1.05 (14,7 px) без прокрутки.
    const tall = simulateChain(w, [1016, 924, 836, 737, 671, 604, 537, 479, 426, 303, 280], 600);
    assert(Math.abs(tall.scale - 1.05) < 1e-9 && tall.scroll === false, 'стан 600 px: «Дожди» влезают на 1.05 (14,7 px ≥ 14) без прокрутки');

    // «Кукла Колдуна» (2 такта): 2.1 → 545, 1.9 → 499, 1.7 → 455, 1.5 → 409, 1.35 → 378 — влезло.
    const kukla = simulateChain(w, [545, 499, 455, 409, 378, 340], 378);
    assert(Math.abs(kukla.scale - 1.35) < 1e-9 && kukla.scroll === false, '«Кукла»: самый крупный влезающий шаг — 1.35 (18,9 px)');

    // 1 такт: влезает на 2.1 — старт и есть ответ.
    const one = simulateChain(w, [378], 378);
    assert.strictEqual(one.index, 0, '1 такт: 2.1 (29,4 px) без прокрутки');

    // 8 тактов: как «Дожди», но с прокруткой — откат на 1.2.
    const eight = simulateChain(w, [1957, 1775, 1597, 1417, 1276, 1141, 1007], 378);
    assert(Math.abs(eight.scale - 1.2) < 1e-9 && eight.scroll === true, '8 тактов: 1.2 (16,8 px) + прокрутка');
    ok('Правило шага на таблице Chromium: «Дожди» → 1.2 + прокрутка, «Кукла» → 1.35, 1 такт → 2.1, 8 тактов → 1.2 + прокрутка');

    // -------------------------------------------------------------------
    // 3. Края блока — tabDigitsBlockPlace
    // -------------------------------------------------------------------
    const place = w.eval('tabDigitsBlockPlace');
    // Одна цифра 20 px: ½ = 6.2 → поле 10.2 (> padX 8); последняя — симметрично.
    let P = place({ starts: [0, 1, 2, 3, 4], beats: 4, halfW: [6.2, 6.2, 6.2, 6.2, 6.2], padX: 8, width: 400 });
    assert.strictEqual(r2(P.padLeft), 10.2, 'левое поле = ½ цифры + 4 px');
    assert.strictEqual(r2(P.padRight), 10.2, 'правое поле симметрично');
    assert.strictEqual(r2(P.xs[0]), 10.2, 'первая позиция — на левом поле');
    assert(Math.abs(P.xs[1] - (10.2 + 0.25 * (400 - 20.4))) < 1e-6, 'ось времени идёт от padLeft до width − padRight (пропорции сохранены)');
    // Двузначный аккорд в начале: ½ = 12 → поле 16.
    P = place({ starts: [0, 1], beats: 2, halfW: [12, 6.2], padX: 8, width: 300 });
    assert.strictEqual(r2(P.padLeft), 16, 'двузначная первая цифра — поле 16 px');
    assert.strictEqual(r2(P.padRight), 10.2, 'однозначная последняя — 10.2 px');
    // Узкие цифры: поле не меньше padX.
    P = place({ starts: [0, 1], beats: 2, halfW: [2, 2], padX: 8, width: 300 });
    assert.strictEqual(r2(P.padLeft), 8, 'поле не уже обычного padX');
    // Последняя позиция не дальше правого поля.
    P = place({ starts: [0, 1.9], beats: 2, halfW: [6.2, 6.2], padX: 8, width: 300 });
    assert(P.xs[1] <= 300 - 10.2 + 1e-6, 'последняя позиция — внутри правого поля');
    // needWidth — целое и на нём нет сжатия.
    P = place({ starts: [0, 0.25, 0.5, 0.75], beats: 1, halfW: [10.6, 10.6, 10.6, 10.6], padX: 8, width: 100 });
    assert(Number.isInteger(P.needWidth), `needWidth целое (${P.needWidth})`);
    assert.strictEqual(place({ starts: [0, 0.25, 0.5, 0.75], beats: 1, halfW: [10.6, 10.6, 10.6, 10.6], padX: 8, width: P.needWidth }).compressed, false,
      'на needWidth сжатия нет');
    ok('Края блока: padLeft/padRight = max(padX, ½ цифры + 4), ось времени от них, needWidth целое');

    // -------------------------------------------------------------------
    // 4. Подложки — tabDigitsHaloRects
    // -------------------------------------------------------------------
    const layout = (notes, beats, opts) => w.eval(`tabDigitsLayout(${JSON.stringify(notes)}, ${beats}, '4/4', tabInsertDomainFrom({ tabInstrument: 'guitar' }), ${JSON.stringify(opts)})`);
    const rectsOf = (L) => w.eval('tabDigitsHaloRects')(L);
    const gapStats = (rects) => {
      const byY = new Map();
      rects.forEach((r) => { const k = r.y.toFixed(3); if (!byY.has(k)) byY.set(k, []); byY.get(k).push(r); });
      let small = 0;
      let minPositive = Infinity;
      byY.forEach((list) => {
        list.sort((a, b) => a.x0 - b.x0);
        for (let i = 0; i < list.length - 1; i += 1) {
          const g = list[i + 1].x0 - list[i].x1;
          if (g > 1e-6 && g < 6 - 1e-6) small += 1;
          if (g > 1e-6 && g < minPositive) minPositive = g;
        }
      });
      return { small, minPositive: minPositive === Infinity ? null : r2(minPositive) };
    };
    const Lb = layout(notesOf(DOZHDI), 16, { layout: 'block', width: 909, height: 120 });
    const digitsB = Lb.positions.reduce((n, p) => n + p.digits.length, 0);
    const Rb = Array.from(rectsOf(Lb));
    assert.strictEqual(digitsB, 31, 'в блоке 31 цифра');
    assert.strictEqual(Rb.length, 28, `подложек 28 — три пары «1·3»/«0·1»/«0·1» слиты (а не ${Rb.length})`);
    assert.strictEqual(gapStats(Rb).small, 0, 'в блоке не осталось щелей 0…6 px между подложками');
    assert(gapStats(Rb).minPositive >= 6 - 1e-6, `любая оставшаяся линия между подложками ≥ 6 px (${gapStats(Rb).minPositive})`);
    // Лента — столько же плашек, сколько цифр (правило не трогает).
    const Ll = layout(notesOf(DOZHDI), 16, { layout: 'lenta', width: 909, height: 120 });
    assert.strictEqual(Array.from(rectsOf(Ll)).length, digitsB, 'Лента: подложка под каждой цифрой, как раньше');
    // Ячейка ряда с двузначными ладами: 8 цифр вплотную — одна плашка.
    const Lc = layout([0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75].map((start, i) => ({ start, dur: 0.25, string: 4, fret: [10, 12, 13, 11, 10, 12, 13, 11][i] })), 2, { layout: 'cell', width: 179, height: 82 });
    const Rc = Array.from(rectsOf(Lc));
    assert(Rc.length < 8 && gapStats(Rc).small === 0, `ячейка: ${Rc.length} плашек на 8 цифр, точек нет`);
    // Разметка: подложек в SVG столько же, сколько вернул помощник.
    const svgB = String(w.eval('tabDigitsSvgMarkup')(Lb));
    assert.strictEqual((svgB.match(/class="tab-digits-halo"/g) || []).length, 28, 'в разметке блока 28 подложек');
    assert(svgB.lastIndexOf('tab-digits-halo') < svgB.indexOf('class="tab-digits-digit"'), 'подложки по-прежнему слоем ниже цифр');
    ok('Подложки: блок и ячейка — слияние < 6 px, Лента не тронута, слой ниже цифр');

    // -------------------------------------------------------------------
    // 5. Линейка — tabDigitsRulerPlace
    // -------------------------------------------------------------------
    const ruler = w.eval('tabDigitsRulerPlace');
    // «Дожди», такт 1: «3» на x=121.3, «та» под нотой на 111.5, соседняя «и» на 93.5 (room 18).
    let R = ruler({
      marks: [{ x: 121.3, text: '3' }],
      notes: [{ x: 93.5, noteX: 93.5, text: 'и', beat: false, font: 12, room: 18 }, { x: 111.5, noteX: 111.5, text: 'та', beat: false, font: 12, room: 18 }, { x: 65.7, text: '2', beat: true, font: 13.5 }],
      beatFont: 13.5, countFont: 12,
    });
    assert.strictEqual(R.marks.length, 1, 'номер доли «3» никуда не делся');
    assert.strictEqual(R.marks[0].x, 121.3, '«3» — строго на своём времени');
    assert.strictEqual(R.marks[0].font, 13.5, '«3» — полным кеглем');
    const ta = R.notes.find((l) => l.text === 'та');
    assert(ta.x < 111.5 && 111.5 - ta.x <= 8 + 1e-9, `«та» сдвинута влево на ${r2(111.5 - ta.x)} px (≤ 8)`);
    assert(111.5 - ta.x <= 18 / 2 + 1e-9, 'сдвиг не больше половины расстояния до соседней ноты');
    assert(111.5 - ta.x < ta.x - 93.5, '«та» ближе к своей ноте, чем к соседней');
    const half = (t, f) => (String(t).length * 0.62 * f) / 2;
    assert(Math.abs(121.3 - ta.x) >= half('3', 13.5) + half('та', ta.font) + 3 - 1e-6, 'чернила «3» и «та» не пересекаются (зазор 3 px)');
    assert.strictEqual(ta.font, 12, 'кегля «та» хватило — не уменьшена');
    assert.strictEqual(R.notes.find((l) => l.text === '2').font, 13.5, 'номер под нотой не тронут');
    // Без конфликта ничего не двигается.
    R = ruler({ marks: [{ x: 300, text: '4' }], notes: [{ x: 100, noteX: 100, text: 'и', beat: false, font: 12, room: 30 }], beatFont: 13.5, countFont: 12 });
    assert.strictEqual(R.notes[0].x, 100, 'без конфликта подпись на месте');
    // Безнадёжный конфликт (нота стоит вплотную к номеру, сдвигать некуда): кегль ≥ 9, ничего не скрыто.
    R = ruler({
      marks: [{ x: 100, text: '3' }],
      notes: [{ x: 100, noteX: 100, text: 'та', beat: false, font: 12, room: 0.5 }],
      beatFont: 13.5, countFont: 12,
    });
    assert.strictEqual(R.notes.length, 1, 'подпись не скрыта');
    assert(R.notes[0].font >= 9 - 1e-9, `кегль не ниже 9 (${R.notes[0].font})`);
    assert.strictEqual(R.marks[0].font, 13.5, 'номер доли не уменьшен');
    // Два номера долей вплотную (8 тактов в узком блоке): пара сжимает кегль, но не ниже 9.
    R = ruler({ marks: [{ x: 399, text: '3' }, { x: 426.7, text: '4' }], notes: [{ x: 406.2, noteX: 406.2, text: '4', beat: true, font: 13.5, room: 27 }], beatFont: 13.5, countFont: 12 });
    const allMarks = R.marks.concat(R.notes);
    assert.strictEqual(allMarks.length, 3, 'ни один номер не пропал');
    assert(allMarks.every((m) => m.font >= 9 - 1e-9), 'кегль номеров не ниже 9');
    assert(R.marks[0].font < 13.5 || R.notes[0].font < 13.5, 'конфликтующая пара поджата');
    // Вход с пустыми списками не ломается.
    assert.deepStrictEqual(JSON.parse(JSON.stringify(ruler({ marks: [], notes: [] }))), { marks: [], notes: [] }, 'пустая линейка — пустой ответ');
    ok('Линейка: номер доли всегда на месте и полным кеглем; «и/та» — сдвиг ≤ 8 и ≤ room/2, затем кегль ≥ 9; ничего не скрыто');

    // -------------------------------------------------------------------
    // 6. Раскладка «Дождей» в блоке 909×120 (как в карточке на 1280 px)
    // -------------------------------------------------------------------
    {
      const L = Lb;
      const boxW = L.width - L.padLeft - L.padRight;
      assert.strictEqual(L.positions.length, 30, '30 позиций (31 нота: первый удар — аккорд из двух нот)');
      assert.strictEqual(L.ghostLabels.length, 5, 'пять номеров долей без нот (2, 6, 10, 14, 15) — все на месте');
      const ghostBeats = Array.from(L.ghostLabels, (g) => Math.round(((g.x - L.padLeft) / boxW) * 16));
      assert.deepStrictEqual(ghostBeats, [2, 6, 10, 14, 15], 'номера без нот — ровно на своих долях');
      assert.deepStrictEqual(Array.from(L.ghostLabels, (g) => g.text), ['3', '3', '3', '3', '4'], 'текст номеров — по счёту внутри такта');
      L.ghostLabels.forEach((g) => assert(Math.abs(g.font - 13.5) < 0.01, 'номер доли без ноты — кеглем 13,5 px (как под нотой)'));
      // Такт 1: «1» «2» «3» «4» — все четыре на своих долях.
      const counts = L.labels.concat(L.ghostLabels).map((l, i) => ({
        text: l.text, x: l.x, font: l.font,
        // «номер доли» — под нотой (beat) или без ноты (ghost); остальное — «и/та»
        beatMark: i >= L.labels.length ? true : !!l.beat,
      }));
      [1, 2, 3, 4].forEach((b) => {
        const x = L.padLeft + ((b - 1) / 16) * boxW;
        const hit = counts.filter((c) => c.text === String(b) && Math.abs(c.x - x) < 0.6);
        assert.strictEqual(hit.length, 1, `такт 1: номер «${b}» на своей доле (x≈${r2(x)})`);
        assert.strictEqual(hit[0].font, 13.5, `такт 1: «${b}» полным кеглем`);
      });
      const ta2 = counts.filter((c) => c.text === 'та');
      assert.strictEqual(ta2.length, 4, 'все четыре «та» (по одной в такте) на месте — ни одна не спрятана');
      // Чернила соседних подписей не пересекаются (оценка), либо кегль на полу 9.
      const row = counts.slice().sort((a, b) => a.x - b.x);
      for (let i = 1; i < row.length; i += 1) {
        const dx = row[i].x - row[i - 1].x;
        // Пара с номером доли — с запасом 3 px; две «и/та» под соседними нотами —
        // лишь без пересечения по оценке (в Chromium у них реальный зазор ≈ 3 px).
        const withMark = row[i].beatMark || row[i - 1].beatMark;
        const need = half(row[i].text, row[i].font) + half(row[i - 1].text, row[i - 1].font) + (withMark ? 3 : 0);
        assert(dx >= need - 0.6 || (withMark && (row[i].font === 9 || row[i - 1].font === 9)),
          `«${row[i - 1].text}»/«${row[i].text}»: ${r2(dx)} px против ${r2(need)}`);
      }
      assert.strictEqual(counts.length, 35, 'подписей 35 = 30 позиций + 5 номеров долей — счёт не уменьшился');
      // Края и тактовые черты.
      assert(L.positions[0].x >= 6.2 + 4 - 1e-6, 'первая цифра — ≥ 10 px от края (½ 20-px цифры + 4)');
      assert.strictEqual(L.barlines.length, 3, 'три тактовые черты внутри четырёх тактов');
      L.barlines.forEach((b, i) => {
        const xTime = L.padLeft + (((i + 1) * 4) / 16) * boxW;
        assert(Math.abs(b.x - xTime) <= 18 + 1e-6, `черта ${i + 1} — у точки начала такта по времени (±minGap): ${r2(b.x)} против ${r2(xTime)}`);
      });
      L.beatTicks.forEach((t, i) => assert(Math.abs(t.x - (L.padLeft + (i / 16) * boxW)) < 0.6, `засечка ${i} — по времени от padLeft`));
      ok('Раскладка «Дождей»: такт 1 «1 2 3 4» на долях, 5 приглушённых номеров, 36 подписей, края ≥ 10 px, 3 черты');

      // -------------------------------------------------------------------
      // 7. Живой DOM: блок в сетке и ячейка ряда
      // -------------------------------------------------------------------
      const { doc } = ctx;
      const card = doc.querySelector('.square--tab[data-square="13"] .tab-insert');
      assert(card, 'таб-блок «Дождей» построен в сетке');
      const body = card.querySelector('.tab-insert-body--digits');
      Object.defineProperty(body, 'clientWidth', { configurable: true, get: () => 909 });
      Object.defineProperty(body, 'clientHeight', { configurable: true, get: () => 120 });
      ctx.w.tabDigitsPaint(doc);
      await sleep(80);
      const svg = body.querySelector('svg.tab-digits-svg');
      assert(svg, 'стан блока нарисован');
      assert.strictEqual(svg.querySelectorAll('.tab-digits-halo').length, 28, 'в DOM 28 подложек — пары слиты');
      assert.strictEqual(svg.querySelectorAll('text.tab-digits-count.is-dim').length, 5, 'в DOM пять приглушённых номеров долей');
      const firstX = Number(svg.querySelector('text.tab-digits-digit').getAttribute('x'));
      assert(firstX >= 10 - 0.6, `первая цифра в DOM — ${firstX} px от края (≥ 10)`);
      const dimFonts = [...svg.querySelectorAll('text.tab-digits-count.is-dim')].map((t) => Number(t.getAttribute('font-size')));
      assert(dimFonts.every((f) => Math.abs(f - 13.5) < 0.05), 'приглушённые номера — кеглем 13,5 (полным)');
      // Ячейка ряда с двузначными ладами.
      const cell = doc.querySelector('.chord-wrapper--tab .tab-insert--cell');
      assert(cell, 'ячейка ряда с табом построена');
      const cellBody = cell.querySelector('.tab-insert-body--digits');
      Object.defineProperty(cellBody, 'clientWidth', { configurable: true, get: () => 179 });
      Object.defineProperty(cellBody, 'clientHeight', { configurable: true, get: () => 82 });
      ctx.w.tabDigitsPaint(doc);
      await sleep(80);
      const cellSvg = cellBody.querySelector('svg.tab-digits-svg');
      const cellHalos = cellSvg.querySelectorAll('.tab-digits-halo').length;
      const cellDigits = cellSvg.querySelectorAll('text.tab-digits-digit').length;
      assert.strictEqual(cellDigits, 8, 'в ячейке 8 цифр');
      assert(cellHalos < cellDigits, `в ячейке подложек меньше, чем цифр (${cellHalos} < 8) — плашки слиты`);
      // Цифры и подписи те же, что даёт чистая раскладка (слияние подложек их не двигает).
      const cellXs = [...cellSvg.querySelectorAll('text.tab-digits-digit')].map((t) => Number(t.getAttribute('x')));
      Lc.positions.forEach((p, i) => assert(Math.abs(cellXs[i] - p.x) < 0.6, `цифра ${i} ячейки на месте (${cellXs[i]} ≈ ${p.x})`));
      assert(!ctx.errors.length, 'за стенд ошибок нет: ' + ctx.errors.slice(0, 2).join(' | '));
      ok('Живой DOM: блок и ячейка ряда — подложки слиты, номера долей на месте, цифры не сдвинуты');
    }

    // -------------------------------------------------------------------
    // 8. Редактор: старт «Авто» при открытии, ручной зум, закрытие
    // -------------------------------------------------------------------
    {
      const { w } = ctx;
      w.openTabInsertEditor(1, 13);
      await sleep(350);
      const editor = w.eval('tabInsertEditorState');
      assert(editor, 'редактор открыт');
      assert.strictEqual(w.eval('tabAtScaleIndex'), 0, 'при открытии индекс масштаба — стартовый 2.1 (прежде 2 на десктопе)');
      assert.strictEqual(editor.manualZoom, false, 'режим — «Авто»');
      w.tabAtZoom(editor, 1); // кнопка «+» передаёт 1 (крупнее), «−» — −1
      assert.strictEqual(editor.manualZoom, true, '«+» — ручной режим');
      assert.strictEqual(w.eval('tabAtFitPending'), false, 'ручной «+» снимает запрос «Авто»');
      assert.strictEqual(w.eval('tabAtScaleIndex'), 0, 'на стартовом шаге «+» уже не увеличивает');
      w.tabAtZoom(editor, -1);
      assert.strictEqual(w.eval('tabAtScaleIndex'), 1, '«−» — шаг вниз');
      w.tabAtZoom(editor, -1);
      assert.strictEqual(w.eval('tabAtScaleIndex'), 2, 'ещё «−» — ещё шаг вниз');
      assert.strictEqual(w.eval('tabAtFitPending'), false, 'ручные шаги подбор не запрашивают');
      w.tabAtZoom(editor, 'auto');
      assert.strictEqual(w.eval('tabAtScaleIndex'), 0, '«Авто» возвращает старт с 2.1');
      assert.strictEqual(w.eval('tabAtFitPending'), true, '«Авто» запрашивает подбор');
      assert.strictEqual(editor.manualZoom, false, '«Авто» снимает ручной режим');
      // Закрытие — кнопкой «Отмена» окна (функция close локальна в openTabInsertEditor).
      const cancel = ctx.doc.querySelector('.tab-insert-editor [data-tab-cancel]');
      assert(cancel, 'в окне есть кнопка «Отмена»');
      cancel.click();
      await sleep(150);
      assert(!ctx.doc.querySelector('.tab-insert-editor'), 'окно закрыто');
      assert.strictEqual(w.eval('tabAtScaleIndex'), 0, 'после закрытия индекс — стартовый');
      assert.strictEqual(w.eval('tabAtFitPending'), false, 'после закрытия запрос снят');
      ok('Редактор: открытие — старт 2.1, «+»/«−» отменяют «Авто», «Авто» запрашивает подбор, закрытие всё сбрасывает');
    }
    ctx.dom.window.close();
  }
}

main().then(() => {
  console.log(`\n0.903 «Окно „Таб-вставка“: работающий „Авто“, номера долей, подложки, края»: ${passed} групп OK`);
}).catch((e) => {
  console.error(e && e.stack ? e.stack : e);
  process.exit(1);
});
