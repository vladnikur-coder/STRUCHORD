#!/usr/bin/env node
'use strict';
// 0.894 · Блок редактора: ноты стоят ПО ВРЕМЕНИ (как в Ленте), а не на
// равных расстояниях.
//
// Замечание владельца: «в таб-блоке редактора ноты расставлены на равных
// расстояниях: step = boxW / count, поэтому ритм не виден — расстояние между
// долями «1 → 2» и «2 → 2и» одинаково (на «Кукле Колдуна» около 39.5 px на
// ноту). В Ленте x берётся по времени. Прошу в блоке расставить ноты по
// времени, как в Ленте».
//
// Что сделано:
//   • идеальный x = левое поле + (start / длина вставки) × ширина полосы,
//     центр цифры в этой точке; позиции с одинаковым start — одна позиция;
//   • между центрами соседних позиций не меньше max(18 px, ширины самой
//     широкой цифры пары + 4 px) — проход слева направо
//     x_i = max(идеальный, x_{i−1} + minGap);
//   • если цепочка вылезает за правое поле — блок расширяется (needWidth,
//     в разметке это minWidth квадрата, не шире ряда), а если и ряда не
//     хватило — интервалы сжимаются пропорционально, но НЕ ниже minGap;
//   • в линейке счёта: засечка на каждой доле по времени и приглушённый номер
//     доли там, где нот нет (если он не ближе 14 px к другим подписям);
//   • тактовая черта блока — в точке начала такта по времени, но не ближе
//     minGap/2 к нотам (окно — между серединами соседних нот).
//
// Не тронуто: ячейка в ряду (шаг равномерный), Лента (x по времени), кегль
// цифр, толщина и цвет линий, высота блока, шаг струн, формат данных.
//
// 0.903 (решения владельца R8) обновили в этом стенде три вещи, остальное
// — как было: номера долей без ноты ставятся ВСЕГДА (правило скрытия «ближе
// 14 px» убрано; конфликт с «и/та» разводит tabDigitsRulerPlace — сдвиг ≤ 8 px,
// затем кегль ≥ 9 px, чернила не пересекаются); края блока — не ближе ½ цифры
// + 4 px (поля padLeft/padRight, ось времени от них); подложки цифр с щелью
// < 6 px слиты. Подробно — b12-tab-editor-autofit-0903.js.
//
// Запуск: node dev/tests/b12-tab-block-rhythm-0894.js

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
const r2 = (v) => Math.round(Number(v) * 100) / 100;
const between = (from, to) => {
  const i = HTML.indexOf(from);
  assert(i >= 0, `не найдено: ${from}`);
  const j = HTML.indexOf(to, i);
  assert(j > i, `не найдено: ${to}`);
  return HTML.slice(i, j);
};

// Ноты Intro «Куклы Колдуна» (sq 25): струны 5 и 4, старты 0…7.5.
const OWNER_NOTES = [
  [0, 5, 1], [1, 5, 0], [1.5, 5, 0], [2.5, 4, 3], [3, 4, 3],
  [4, 5, 1], [4.5, 5, 0], [5.5, 4, 3], [6.5, 4, 3], [7, 5, 0], [7.5, 5, 1],
];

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

  // А. Чистая функция раскладки и её константы.
  assert(HTML.includes('function tabDigitsBlockPlace(opts)'), 'расстановка по времени — отдельная чистая функция');
  assert(/const TAB_DIGITS_BLOCK_INK_EXTRA = 4;/.test(HTML), 'запас поверх ширины цифры — 4 px');
  // 0.903: зазор 14 px больше не прячет номера долей; вместо него — константы
  // краёв, слияния подложек и разводки линейки.
  assert(!/const TAB_DIGITS_LABEL_MIN_GAP/.test(HTML), '0.903: константы «не ближе 14 px» в коде больше нет (осталось только упоминание в комментарии 0.894)');
  assert(/const TAB_DIGITS_BLOCK_EDGE_AIR = 4;/.test(HTML), '0.903: воздух края блока — 4 px');
  assert(/const TAB_DIGITS_HALO_MIN_GAP = 6;/.test(HTML), '0.903: подложки с щелью < 6 px сливаются');
  assert(/const TAB_DIGITS_LABEL_SHIFT_MAX = 8;/.test(HTML), '0.903: сдвиг «и/та» от номера доли ≤ 8 px');
  assert(/const TAB_DIGITS_LABEL_FONT_MIN = 9;/.test(HTML), '0.903: кегль подписи не ниже 9 px');
  assert(/const TAB_DIGITS_TICK_H = 6;/.test(HTML), 'засечка доли — своя высота');
  const place = between('function tabDigitsBlockPlace(opts)', '// Чистая раскладка стана:');
  assert(/const ideal = padLeft \+ \(Math\.max\(0, Number\(starts\[i\]\) \|\| 0\) \/ spanBeats\) \* inner;/.test(place),
    'идеальный x — по времени от левого поля (0.903: padLeft)');
  assert(/const lo = i === 0 \? padLeft : xs\[i - 1\] \+ gapAt\(i - 1\);/.test(place),
    'проход слева направо: x_i = max(идеальный, x_{i−1} + minGap), первая — на левом поле');
  assert(/const padLeft = Math\.max\(padX, half\(0\) \+ TAB_DIGITS_BLOCK_EDGE_AIR\);/.test(place) &&
    /const padRight = Math\.max\(padX, half\(n - 1\) \+ TAB_DIGITS_BLOCK_EDGE_AIR\);/.test(place),
    '0.903: поля краёв — ½ ширины крайней цифры + 4 px, но не меньше padX');
  assert(/Math\.max\(half\(i\), half\(i \+ 1\)\) \* 2 \+ TAB_DIGITS_BLOCK_INK_EXTRA/.test(place),
    'minGap считается по самой широкой цифре пары');
  assert(/const k = room > 1e-6 \? Math\.min\(1, over \/ room\) : 0;/.test(place),
    'сжатие — пропорционально запасу, но не ниже minGap');
  assert(/return \{ xs, gaps, needWidth: Math\.ceil\(needWidth - 1e-9\), compressed, padLeft, padRight \};/.test(place),
    'функция отдаёт координаты, зазоры, нужную ширину (вверх до целого px — 0.903), признак сжатия и поля краёв');

  // Б. Только блок: ячейка и Лента идут прежними путями.
  const layout = between('function tabDigitsLayout(', 'function tabDigitsNum(');
  assert(/let blockPlace = null;[\s\S]{0,400}?if \(!isLenta && !isCell\) \{/.test(layout), 'по времени считает только блок (между объявлением и веткой — поля краёв 0.903)');
  assert(/let padLeft = padX;\n  let padRight = padX;/.test(layout), '0.903: у клетки и Ленты поля краёв — прежний padX');
  assert(/const x = isLenta\n      \? timeX\(group\.start\)\n      : \(blockPlace \? blockPlace\.xs\[index\] : firstX \+ index \* step\);/.test(layout),
    'ячейка ряда по-прежнему на равномерном шаге');

  // В. Линейка счёта: засечки и приглушённые номера — только у блока.
  assert(/const beatTicks = \[\];/.test(layout) && /const ghostLabels = \[\];/.test(layout),
    'засечки и приглушённые номера собираются в раскладке');
  assert(/if \(blockPlace\) \{\n    const beatsTotal = Math\.max\(1, Math\.round\(spanBeats\)\);/.test(layout),
    'линейка блока живёт только в режиме block');
  assert(!/const taken = labels\.map/.test(layout), '0.903: списка «занятых» подписей нет — номер доли не пропускается');
  assert(/const settled = tabDigitsRulerPlace\(\{/.test(layout), '0.903: номера долей и подписи разводит tabDigitsRulerPlace');
  assert(/ghostLabels\.push\(\.\.\.settled\.marks\);/.test(layout), 'номера долей без нот попадают в линейку все');
  const markup = between('function tabDigitsSvgMarkup(', 'function tabDigitsSpanText(');
  assert(/class="tab-digits-tick/.test(markup), 'засечка доли рисуется в SVG');
  assert(/class="tab-digits-count is-dim"/.test(markup), 'приглушённый номер доли рисуется в SVG');

  // Г. CSS и рост блока.
  assert(/\.tab-digits-tick \{ stroke: var\(--color-text-secondary\); stroke-width: 1; opacity: 0\.4; \}/.test(HTML),
    'засечка — тонкая, цвета линий стана');
  assert(/\.tab-digits-count\.is-dim \{ opacity: 0\.5; \}/.test(HTML), 'приглушённый номер — бледный');
  const fit = between('function tabDigitsFit(root)', 'let tabDigitsFitQueued = false;');
  assert(/need = Number\(needLayout\.needWidth\) \|\| 0;/.test(fit), 'рост блока считается по needWidth раскладки');
  assert(/const target = Math\.min\(cap, Math\.max\(natural, need\)\);/.test(fit),
    'блок растёт не шире ряда и не сужается ниже своей ширины');

  ok('Статика 0.894/0.903: время в блоке, minGap, рост и сжатие, края padLeft/padRight, номера долей всегда; ячейка и Лента целы');
}

// =====================================================================
// 2. Чистая раскладка (jsdom): числа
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
      win.Element.prototype.getBoundingClientRect = function () {
        const w0 = parseFloat(this.style && this.style.width) || 0;
        const isCell = !!(this.classList && this.classList.contains('tl-cell'));
        const width = isCell ? w0 : 0;
        const height = isCell ? 98 : 0;
        return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height };
      };
    },
  });
  return { w: dom.window, doc: dom.window.document, errors };
}

async function runNumbers() {
  const { w, errors } = boot();
  await sleep(1200);
  assert(!errors.length, 'стенд поднялся без ошибок: ' + errors.slice(0, 2).join(' | '));

  w.__notes = OWNER_NOTES.map(([start, string, fret]) => ({ start, dur: 0.5, string, fret }));
  w.__sixteenths = Array.from({ length: 16 }, (_, i) => ({
    start: i * 0.25, dur: 0.25, string: i % 6, fret: i % 3 === 0 ? 12 : (i % 5) + 1,
  }));

  const g = w.eval(`
    (function () {
      const dom = tabInsertDomainFrom({ tabInstrument: 'guitar' });
      const ts = globalTimeSig || '4/4';
      const mk = (n, beats, opts) => tabDigitsLayout(n, beats, ts, dom, opts);
      const notes = window.__notes;
      const s16 = window.__sixteenths;
      const block = mk(notes, 8, { layout: 'block', width: 500, height: 96 });
      const blockNarrow = mk(notes, 8, { layout: 'block', width: 200, height: 96 });
      const s16narrow = mk(s16, 4, { layout: 'block', width: 300, height: 96 });
      const s16wide = mk(s16, 4, { layout: 'block', width: 1200, height: 96 });
      const s16need = s16narrow.needWidth;
      const s16exact = mk(s16, 4, { layout: 'block', width: s16need, height: 96 });
      const single = mk([{ start: 0, dur: 1, string: 2, fret: 5 }], 4, { layout: 'block', width: 400, height: 96 });
      const emptyL = mk([], 4, { layout: 'block', width: 400, height: 96 });
      const chord = [];
      for (let i = 0; i < 4; i += 1) for (const st of [0, 1, 2]) chord.push({ start: i * 0.25, dur: 0.25, string: st, fret: 11 + st });
      const chordL = mk(chord, 1, { layout: 'block', width: 360, height: 96 });
      // Второй такт пуст — черта стоит в точке начала такта.
      const restBar = mk(notes.slice(0, 5), 8, { layout: 'block', width: 400, height: 96 });
      // Затакт: первая нота не с начала такта.
      const offbeat = mk([{ start: 1, dur: 1, string: 1, fret: 2 }, { start: 2, dur: 1, string: 2, fret: 4 }], 4, { layout: 'block', width: 400, height: 96 });
      const cell = mk(notes.slice(0, 4), 2, { layout: 'cell', width: 96, height: 78, beatOffset: 3 });
      const lenta = mk(notes, 8, { layout: 'lenta', width: 400, height: 98 });
      const strip = (L) => ({
        xs: L.positions.map((p) => p.x),
        starts: L.positions.map((p) => p.start),
        labels: L.labels.map((l) => ({ x: l.x, text: l.text, font: l.font })),
        ghosts: L.ghostLabels.map((l) => ({ x: l.x, text: l.text, font: l.font })),
        ticks: L.beatTicks.map((t) => t.x),
        bars: L.barlines.map((b) => b.x),
        font: L.font, padX: L.padX, padLeft: L.padLeft, padRight: L.padRight, width: L.width, step: L.step,
        needWidth: L.needWidth, compressed: L.compressed, empty: L.empty,
        digits: L.positions.map((p) => p.digits.map((d) => ({ label: d.label, font: d.font, w: d.w }))),
      });
      return {
        block: strip(block), blockNarrow: strip(blockNarrow),
        s16narrow: strip(s16narrow), s16wide: strip(s16wide), s16exact: strip(s16exact),
        s16need, single: strip(single), empty: strip(emptyL), chord: strip(chordL),
        restBar: strip(restBar), offbeat: strip(offbeat),
        cell: strip(cell), lenta: strip(lenta),
      };
    })()
  `);

  const lentaPadX = 0;   // у Ленты полей нет
  // Помощник: минимальный зазор пары по правилу владельца.
  const minGapOf = (A, i) => {
    const widest = (k) => {
      const ds = A.digits[k] || [];
      return ds.reduce((m, d) => Math.max(m, 0.62 * d.label.length * d.font), 0);
    };
    return Math.max(18, Math.max(widest(i), widest(i + 1)) + 4);
  };
  const assertMinGaps = (A, name) => {
    for (let i = 1; i < A.xs.length; i += 1) {
      const gap = A.xs[i] - A.xs[i - 1];
      const need = minGapOf(A, i - 1);
      assert(gap >= need - 1e-6,
        `${name}: зазор между позициями ${i - 1} и ${i} — ${r2(gap)} px, а минимум ${r2(need)}`);
    }
  };

  // А. Пропорциональность: «Кукла Колдуна», блок 8 долей в 500 px.
  {
    const A = g.block;
    // 0.903: ось времени — между полями краёв (padLeft/padRight ≥ padX).
    const boxW = A.width - A.padLeft - A.padRight;
    const rows = [];
    let pushed = 0;
    A.starts.forEach((start, i) => {
      const ideal = A.padLeft + (start / 8) * boxW;
      rows.push([start, ideal, A.xs[i]]);
      if (Math.abs(A.xs[i] - ideal) > 1) pushed += 1;
    });
    console.log('      start | ожидаемый x | фактический x');
    rows.forEach(([start, ideal, x]) => {
      console.log(`      ${String(start).padStart(5)} | ${r2(ideal).toFixed(8).padStart(11)} | ${r2(x).toString().padStart(13)}`);
    });
    // Все ноты, кроме первой (её сдвинуло поле), стоят ровно по времени:
    // минимальный зазор 18 px здесь не срабатывает.
    assert.strictEqual(pushed, 0, 'все позиции «Куклы» стоят ровно по времени (±1 px)');
    assert.strictEqual(r2(A.xs[0]), r2(A.padLeft), 'первая нота — на левом поле (padLeft)');
    assert(A.padLeft >= A.padX - 1e-9 && A.padRight >= A.padX - 1e-9, '0.903: поля краёв не уже обычного поля');
    assert(Math.abs((A.xs[1] - A.xs[0]) - boxW / 8) < 0.01, 'доля «1 → 2» — ровно 1/8 полосы');
    assert(Math.abs((A.xs[2] - A.xs[1]) - boxW / 16) < 0.01, 'доля «2 → 2и» — половина этого, 1/16 полосы');
    assert(A.xs[2] - A.xs[1] < A.xs[1] - A.xs[0], 'расстояние до «и» меньше, чем до следующей доли — ритм виден');
    assert.strictEqual(A.compressed, false, 'на широком блоке сжатия нет');
    assertMinGaps(A, 'Кукла 500');
    ok('Пропорциональность: «Кукла Колдуна» — x по времени (таблица выше), зазоры не меньше minGap');
  }

  // Б. Минимальный зазор держится везде — включая сжатые и плотные случаи.
  {
    assertMinGaps(g.blockNarrow, 'Кукла 200 (сжатие)');
    assertMinGaps(g.s16narrow, '16-е 300 (сжатие)');
    assertMinGaps(g.s16wide, '16-е 1200');
    assertMinGaps(g.s16exact, '16-е на needWidth');
    assertMinGaps(g.chord, 'аккорды с двузначными ладами');
    assert.strictEqual(g.blockNarrow.compressed, true, 'узкий блок сжат');
    assert.strictEqual(g.s16narrow.compressed, true, '16-е в 300 px сжаты');
    assert.strictEqual(g.s16wide.compressed, false, '16-е в 1200 px не сжаты');
    // Каждая цифра не шире своего минимального зазора — налезать нечем.
    [g.s16narrow, g.s16exact, g.chord, g.blockNarrow].forEach((A, k) => {
      A.digits.forEach((ds, i) => {
        const left = i > 0 ? (A.xs[i] - A.xs[i - 1]) / 2 : Infinity;
        const right = i < A.xs.length - 1 ? (A.xs[i + 1] - A.xs[i]) / 2 : Infinity;
        ds.forEach((d) => {
          assert(0.62 * d.label.length * d.font <= Math.min(left, right) * 2 + 0.5,
            `случай ${k}: лад «${d.label}» шире отведённого места`);
        });
      });
    });
    ok('Минимальный зазор: ни одна пара позиций не ближе max(18, ширина цифры + 4) — сжатие и плотные случаи');
  }

  // В. Рост: needWidth — это ширина, при которой сжатие не нужно.
  {
    assert(g.s16narrow.needWidth > g.s16narrow.width,
      `16-м нотам в такте нужно ${r2(g.s16narrow.needWidth)} px против ${g.s16narrow.width} — блок просит роста`);
    const A = g.s16exact;
    assert.strictEqual(A.compressed, false, 'на needWidth сжатия уже нет');
    const halfLast = 0.62 * A.digits[A.digits.length - 1][0].label.length * A.font / 2;
    const halfFirstA = 0.62 * A.digits[0].reduce((m, d) => Math.max(m, d.label.length), 1) * A.digits[0][0].font / 2;
    // 0.903: крайние цифры — не ближе ½ чернил + 4 px от края стана.
    assert(A.xs[A.xs.length - 1] + halfLast <= A.width - 4 + 0.6,
      'на needWidth последняя цифра целиком внутри правого поля (½ + 4 px)');
    assert(A.xs[0] - halfFirstA >= 4 - 0.6, 'и первая — слева (½ + 4 px)');
    assert(Math.abs(A.padRight - Math.max(A.padX, halfLast + 4)) < 0.6, 'правое поле = max(padX, ½ крайней + 4)');
    // Широкий блок: снова чистая пропорциональность и никакого сжатия.
    const W = g.s16wide;
    const boxW = W.width - W.padLeft - W.padRight;
    W.starts.forEach((start, i) => {
      // Первая цифра — на левом поле края (padLeft), остальные — по времени.
      const ideal = Math.max(W.padLeft + (start / 4) * boxW, i === 0 ? W.padLeft : 0);
      if (Math.abs(W.xs[i] - ideal) > 1) {
        assert(false, `16-е в 1200 px: позиция ${i} — ${r2(W.xs[i])} вместо ${r2(ideal)}`);
      }
    });
    ok(`Рост: needWidth ${r2(g.s16narrow.needWidth)} px > ${g.s16narrow.width}; на нём сжатия нет, крайние цифры целы`);
  }

  // Г. Сжатие: интервалы не ниже minGap, цепочка упирается ровно в правое поле.
  {
    const A = g.blockNarrow;
    // 0.903: правая граница цепочки — width − padRight.
    const hi = A.width - A.padRight;
    assert(Math.abs(A.xs[A.xs.length - 1] - hi) < 0.6,
      `сжатая цепочка кончается у правого поля (${r2(A.xs[A.xs.length - 1])} против ${r2(hi)})`);
    assert(A.xs[0] >= A.padLeft - 1e-6, 'начало цепочки не уехало за левое поле');
    ok('Сжатие: «Кукла» в 200 px — интервалы не ниже minGap, последняя позиция у правого поля');
  }

  // Д. Одна позиция и пустая вставка.
  {
    assert.strictEqual(g.single.xs.length, 1, 'одна нота — одна позиция');
    assert.strictEqual(r2(g.single.xs[0]), r2(g.single.padLeft), 'одиночная нота стоит на левом поле (padLeft)');
    assert.strictEqual(g.single.compressed, false, 'одной ноте сжимать нечего');
    const ghosts = Array.from(g.single.ghosts, (l) => String(l.text));
    assert.deepStrictEqual(ghosts, ['2', '3', '4'], 'в линейке остались номера долей без нот');
    assert.strictEqual(g.empty.empty, true, 'пустая вставка помечена пустой');
    assert.strictEqual(g.empty.needWidth, 0, 'пустой вставке ширина не нужна');
    assert.strictEqual(w.eval(`tabDigitsSvgMarkup(tabDigitsLayout([], 4, '4/4', tabInsertDomainFrom({tabInstrument:'guitar'}), {layout:'block',width:400,height:96}))`), '',
      'пустая вставка не рисует стан');
    ok('Одна позиция и пустая вставка: крайние случаи не ломают раскладку');
  }

  // Е. Засечки долей и приглушённые номера.
  {
    const A = g.block;
    assert.strictEqual(A.ticks.length, 9, 'на 8 долей — 9 засечек (от начала до конца)');
    const boxW = A.width - A.padLeft - A.padRight;
    A.ticks.forEach((x, i) => {
      assert(Math.abs(x - (A.padLeft + (i / 8) * boxW)) < 0.6, `засечка ${i} — по времени от padLeft`);
    });
    // 0.903: номер доли без ноты стоит на КАЖДОЙ доле без ноты — ничего не скрыто.
    const ghostBeats = Array.from(A.ghosts, (l) => Math.round(((l.x - A.padLeft) / boxW) * 8));
    const expectedGhosts = [];
    for (let b = 0; b < 8; b += 1) if (!A.starts.some((s) => Math.abs(s - b) < 1e-6)) expectedGhosts.push(b);
    assert.deepStrictEqual(ghostBeats.sort((a, b) => a - b), expectedGhosts,
      'приглушённые номера — ровно на всех долях без нот (0.903: ни один не спрятан)');
    A.ghosts.forEach((l) => {
      assert(Math.abs(l.font - 13.5) < 0.01 || l.font >= 9, `номер доли без ноты — полным кеглем (${l.font}), не мельче 9`);
    });
    assert(ghostBeats.length >= 1, 'в «Кукле» есть доли без нот — они подписаны');
    // 0.903: подписи не пересекаются чернилами (оценка ширины — как в раскладке),
    // либо та, что меньше, стоит на полу кегля 9 px.
    const all = A.labels.concat(A.ghosts).slice().sort((a, b) => a.x - b.x);
    const half = (l) => (String(l.text).length * 0.62 * l.font) / 2;
    for (let i = 1; i < all.length; i += 1) {
      const dx = all[i].x - all[i - 1].x;
      const need = half(all[i]) + half(all[i - 1]) + 3;
      assert(dx >= need - 0.6 || all[i].font === 9 || all[i - 1].font === 9,
        `подписи «${all[i - 1].text}» и «${all[i].text}» разнесены: ${r2(dx)} px против ${r2(need)}`);
    }
    // В пустом такте приглушена каждая доля без нот.
    assert.strictEqual(g.single.ghosts.length, 3, 'одна нота в такте — три приглушённых номера');
    // У ячейки ряда и Ленты своих засечек нет: там своя линейка.
    assert.strictEqual(g.cell.ticks.length, 0, 'у ячейки ряда засечек нет');
    assert.strictEqual(g.lenta.ticks.length, 0, 'у Ленты засечек нет');
    assert.strictEqual(g.lenta.ghosts.length, 0, 'у Ленты приглушённых номеров нет');
    ok('Линейка счёта: засечка на каждой доле по времени, приглушённые номера только там, где нот нет');
  }

  // Ж. Тактовая черта блока.
  {
    const A = g.block;
    // У «Куклы» нота стоит ровно на границе такта (start 4): черта отступает
    // на половину зазора и встаёт посередине между нотами 3-й и 5-й доли.
    const bar = A.bars[0];
    const prevX = A.xs[4];
    const nextX = A.xs[5];
    assert(Math.abs(bar - (prevX + nextX) / 2) < 0.6,
      `нота на границе такта: черта посередине между соседями (${r2(bar)} против ${r2((prevX + nextX) / 2)})`);
    assert(bar - prevX >= 9 - 1e-6 && nextX - bar >= 9 - 1e-6, 'черта не ближе minGap/2 к обеим нотам');
    // Второй такт пуст: черта — в точке начала такта по времени (от padLeft, 0.903).
    const boxW = g.restBar.width - g.restBar.padLeft - g.restBar.padRight;
    assert(Math.abs(g.restBar.bars[0] - (g.restBar.padLeft + (4 / 8) * boxW)) < 0.6,
      `пустой второй такт: черта на своей доле (${r2(g.restBar.bars[0])})`);
    // Затакт: граница такта есть, нотам она не мешает.
    assert.strictEqual(g.offbeat.bars.length, 0, 'вставка в один такт — черт внутри нет');
    ok('Тактовая черта блока: по времени, но не ближе minGap/2 к нотам');
  }

  // З. Ячейка ряда и Лента не изменились.
  {
    const C = g.cell;
    const boxC = 0.62; // только для читаемости
    void boxC;
    // Ячейка: x = firstX + index * step (равномерный шаг, как в 0.879).
    C.xs.forEach((x, i) => {
      assert(Math.abs(x - (C.padX + (C.width - C.padX * 2 - C.step * C.xs.length) / 2 + C.step / 2 + i * C.step)) < 0.01,
        `ячейка ряда: позиция ${i} на равномерном шаге`);
    });
    assert.strictEqual(C.needWidth, 0, 'у ячейки нет «нужной ширины» — её ширину держит ряд');
    // Лента: x = время × ширина клетки, полей нет.
    const L = g.lenta;
    L.starts.forEach((start, i) => {
      assert(Math.abs(L.xs[i] - (lentaPadX + (start / 8) * L.width)) < 0.01, `Лента: позиция ${i} — по времени`);
    });
    assert.strictEqual(L.needWidth, 0, 'у Ленты нет роста ширины');
    ok('Ячейка ряда (равномерный шаг) и Лента (x по времени) остались как в 0.893');
  }

  w.close();
}

// =====================================================================
// 3. Живой стенд: SVG в DOM, рост блока через tabDigitsFit
// =====================================================================
async function runLive() {
  const { w, doc, errors } = boot();
  await sleep(1200);
  assert(!errors.length, 'стенд поднялся без ошибок: ' + errors.slice(0, 2).join(' | '));

  const notes = JSON.stringify(OWNER_NOTES.map(([start, string, fret]) => ({ start, dur: 0.5, string, fret })));
  const s16 = JSON.stringify(Array.from({ length: 16 }, (_, i) => ({
    start: i * 0.25, dur: 0.25, string: i % 6, fret: i % 3 === 0 ? 12 : (i % 5) + 1,
  })));
  w.eval(`
    startNewSongFromHome();
    sections = [{ id: 1, type: 'Intro', repeat: 1, key: null, shift: null, timeSig: null, bpm: null, strumPattern: null, squares: [
      { id: 101, repeat: 1, customBeats: null, events: [{ chord: 'Am', span: 4, timeSig: null }] },
      { id: 102, type: 'tab', repeat: 1, customBeats: null, beats: 8, notes: ${notes}, events: [] },
      { id: 103, type: 'tab', repeat: 1, customBeats: null, beats: 4, notes: ${s16}, events: [] },
      { id: 104, repeat: 1, customBeats: null, events: [{ chord: 'E', span: 4, timeSig: null }] }
    ] }];
    if (typeof timelineMode !== 'undefined' && timelineMode) toggleTimelineMode();
    if (window.StruChordTracks) window.StruChordTracks.resetToEmpty();
    render();
    resetHistory();
  `);
  await sleep(400);

  const blockCard = doc.querySelector('#sectionsContainer .square--tab[data-square="102"] .tab-insert');
  assert(blockCard, 'таб-блок построен');
  const body = blockCard.querySelector('.tab-insert-body--digits');
  assert(body, 'у блока есть тело стана');
  // Стан в браузере рисуется по фактическому прямоугольнику: подменяем замеры.
  Object.defineProperty(body, 'clientWidth', { configurable: true, get: () => 700 });
  Object.defineProperty(body, 'clientHeight', { configurable: true, get: () => 96 });
  w.tabDigitsPaint(doc);
  await sleep(80);

  const svg = body.querySelector('svg.tab-digits-svg');
  assert(svg, 'стан нарисован');
  const xs = [...svg.querySelectorAll('text.tab-digits-digit')].map((t) => Number(t.getAttribute('x')));
  // 0.903: поля краёв берём из той же раскладки (½ крайней цифры + 4 px ≥ padX).
  const pads = w.eval(`(function () {
    const L = tabDigitsLayout(${notes}, 8, globalTimeSig || '4/4', tabInsertDomainFrom({ tabInstrument: 'guitar' }), { layout: 'block', width: 700, height: 96 });
    return { padLeft: L.padLeft, padRight: L.padRight };
  })()`);
  const boxW = 700 - pads.padLeft - pads.padRight;
  assert.strictEqual(xs.length, 11, '11 цифр — по одной на ноту');
  [0, 1, 1.5, 2.5, 3, 4].forEach((start, i) => {
    assert(Math.abs(xs[i] - (pads.padLeft + (start / 8) * boxW)) < 1,
      `нота ${start}: x=${r2(xs[i])} вместо ${r2(pads.padLeft + (start / 8) * boxW)}`);
  });
  // Засечки и приглушённые номера — в разметке блока.
  assert.strictEqual(svg.querySelectorAll('line.tab-digits-tick').length, 9, 'в блоке 9 засечек долей');
  const dim = [...svg.querySelectorAll('text.tab-digits-count.is-dim')];
  assert(dim.length >= 1, 'приглушённые номера долей на месте');
  // 0.903: номер доли без ноты не прячется; с подписью ноты его разводит
  // сдвиг/кегль подписи — чернила не пересекаются (оценка 0.62 × знаки × кегль).
  const inkHalf = (t) => (t.textContent.trim().length * 0.62 * Number(t.getAttribute('font-size'))) / 2;
  dim.forEach((t) => {
    const x = Number(t.getAttribute('x'));
    assert(Number(t.getAttribute('font-size')) >= 13 - 1e-6, 'номер доли без ноты — полным кеглем 13 px (не мельче)');
    const others = [...svg.querySelectorAll('text.tab-digits-count:not(.is-dim)')];
    others.forEach((o) => {
      const ox = Number(o.getAttribute('x'));
      const need = inkHalf(t) + inkHalf(o) + 3;
      assert(Math.abs(ox - x) >= need - 0.6 || Number(o.getAttribute('font-size')) === 9,
        `приглушённый номер и подпись «${o.textContent}» разнесены: ${r2(Math.abs(ox - x))} px против ${r2(need)}`);
    });
  });
  // Рост: узкому блоку с шестнадцатыми мало его ширины — квадрат просит больше.
  const sq16 = doc.querySelector('#sectionsContainer .square--tab[data-square="103"]');
  const inner16 = sq16.querySelector('.square-inner');
  const wideHost = 900;
  Object.defineProperty(sq16, 'clientWidth', { configurable: true, get: () => wideHost });
  Object.defineProperty(inner16, 'clientWidth', { configurable: true, get: () => wideHost });
  const body16 = inner16.querySelector('.tab-insert-body--digits');
  Object.defineProperty(body16, 'clientHeight', { configurable: true, get: () => 96 });
  w.tabDigitsFit(doc);
  const minW = inner16.style.minWidth;
  assert(/px$/.test(minW), `блок с 16-ми просит ширину (${minW || 'не просит'})`);
  const need = parseFloat(minW);
  assert(need > 0 && need <= wideHost + 0.5, `запрошенная ширина ${need} px не больше ряда (${wideHost})`);
  // После роста стан ставит ноты по времени без сжатия.
  Object.defineProperty(body16, 'clientWidth', { configurable: true, get: () => Math.round(need) });
  w.tabDigitsPaint(doc);
  await sleep(80);
  const svg16 = body16.querySelector('svg.tab-digits-svg');
  const xs16 = [...svg16.querySelectorAll('text.tab-digits-digit')].map((t) => Number(t.getAttribute('x'))).sort((a, b) => a - b);
  for (let i = 1; i < xs16.length; i += 1) {
    assert(xs16[i] - xs16[i - 1] >= 18 - 1e-6,
      `после роста зазор ${i} — ${r2(xs16[i] - xs16[i - 1])} px (минимум 18)`);
  }
  // Ячейка в ряду и Лента не получили ни засечек, ни приглушённых номеров.
  assert.strictEqual(doc.querySelectorAll('#sectionsContainer .chord-wrapper--tab line.tab-digits-tick').length, 0,
    'в ячейке ряда засечек нет');
  w.eval('toggleTimelineMode();');
  await sleep(500);
  assert.strictEqual(doc.querySelectorAll('#timelineTrack line.tab-digits-tick').length, 0,
    'в Ленте засечек нет');
  assert.strictEqual(doc.querySelectorAll('#timelineTrack text.tab-digits-count.is-dim').length, 0,
    'в Ленте приглушённых номеров нет');
  w.eval('toggleTimelineMode();');
  await sleep(200);

  assert(!errors.length, 'за весь стенд ошибок нет: ' + errors.slice(0, 2).join(' | '));
  ok('Живой стенд 0.894: в DOM ноты по времени, засечки и приглушённые номера в блоке, рост блока, Лента и ячейка целы');
  w.close();
}

async function main() {
  await runNumbers();
  await runLive();
  console.log(`\n0.894 «Блок редактора: ноты по времени»: ${passed} групп OK`);
}

main().catch((e) => {
  console.error(e && e.stack ? e.stack : e);
  process.exit(1);
});
