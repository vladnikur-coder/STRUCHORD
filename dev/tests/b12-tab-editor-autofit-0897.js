#!/usr/bin/env node
'use strict';
// 0.897 · Окно «Таб-вставка»: авто-масштаб по замеру стана, стан не прыгает,
// статус в шапке стана, «Приёмы» в общем ряду, ключ и размер по образцу Ленты.
//
// jsdom не считает раскладку (clientHeight/scrollHeight = 0), поэтому
// проверяются:
//   1) CSS-инварианты, на которых держится исправление: высота стана берётся
//      из окна, а не из содержимого (flex: 1 1 0), статус живёт в шапке стана
//      с резервом ≥20 px, есть индикатор прокрутки;
//   2) правило подбора авто-масштаба — чистая функция tabAtAutoFitStep:
//      самые крупные шаги, порог 16 px на высоком стане, ужимание по ширине
//      одного такта с индикатором прокрутки;
//   3) живой редактор: статус в шапке, «Приёмы» в общей полосе и свёрнуты,
//      подсказки «что внутри», уменьшение ключа/размера и неприкосновенность
//      цифр лада, кнопка «Авто» возвращает базовый шаг;
//   4) данные не поехали: ввод ноты уходит в песню как раньше.
//
// Запуск: node dev/tests/b12-tab-editor-autofit-0897.js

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
function cssBlock(selector) {
  const at = HTML.indexOf('\n' + selector);
  assert(at >= 0, 'CSS-правило найдено: ' + selector);
  const open = HTML.indexOf('{', at);
  const close = HTML.indexOf('}', open);
  return HTML.slice(open, close + 1);
}

// =====================================================================
// 1. CSS-инварианты 0.897
// =====================================================================
{
  // 0.909: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  // 0.910: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  assert(HTML.includes('ver 0.912'), 'STRUCHORD.html header is ver 0.910');
  assert(SW.includes("const CACHE_NAME = 'struchord-v912';"), 'sw.js CACHE_NAME is struchord-v910');
  assert(README.includes('`0.912`'), 'README header is 0.906');
  assert(ROADMAP.includes('**0.912**'), 'ROADMAP header is 0.906');
  assert(CHANGELOG.includes('## 0.908'), 'CHANGELOG has 0.907 entry');

  // Стан не прыгает: высоту даёт свободное место окна, содержимое — нет.
  const host = cssBlock('.tab-at-host {');
  assert(host.includes('flex: 1 1 0;'), 'высота стана берётся из окна (flex: 1 1 0)');
  assert(!host.includes('flex: 1 1 auto;'), 'содержимое стана не задаёт его высоту');
  assert(host.includes('min-height: var(--tab-staff-min);'), 'стан не схлопывается в полоску');
  assert(host.includes('overflow-y: auto;'), 'лишнее прокручивается внутри стана');

  const surface = cssBlock('.tab-editor-surface {');
  assert(surface.includes('min-height: calc(var(--tab-staff-min) + 2rem);'), 'минимум поверхности считается от стана');

  // Статус в шапке стана с резервом ≥20 px.
  const inline = cssBlock('.tab-status-slot--inline,');
  assert(inline.includes('min-height: 1.5rem;'), 'в шапке под статус ≥20 px (1.5rem)');
  assert(inline.includes('max-height: 1.5rem;'), 'длинный статус не растягивает шапку');
  assert(HTML.includes('<div class="tab-status-slot tab-status-slot--inline">'), 'слот статуса помечен как «в шапке»');

  // Индикатор прокрутки.
  assert(cssBlock('.tab-at-scroll-hint {').includes('position: absolute;'), 'индикатор прокрутки лежит поверх стана');
  assert(cssBlock('.tab-at-host.is-scrollable-y {').includes('box-shadow:'), 'у прокручиваемого стана тень на нижнем крае');
  assert(HTML.includes('class="tab-at-scroll-hint"'), 'разметка индикатора есть');

  // «Приёмы» в общей полосе + подсказки «что внутри».
  const tech = cssBlock('.tab-palette-top-band > .tab-palette-group--tech {');
  assert(tech.includes('background: transparent;') && tech.includes('border-radius: 0;'),
    '«Приёмы» не отдельная карточка, а секция общей полосы');
  assert(cssBlock('.tab-group-hint {').includes('display: none;'), 'подсказка секции скрыта, пока секция открыта');
  assert(HTML.includes('.tab-palette-group[data-open="false"] > .tab-group-toggle .tab-group-hint { display: inline; }'),
    'у свёрнутой секции подсказка видна');
  assert(HTML.includes("const TAB_PALETTE_DEFAULT_CLOSED = ['tech'];"), '«Приёмы» свёрнуты по умолчанию');

  // Правило подбора масштаба и порог читаемости на месте.
  assert(HTML.includes('const TAB_AT_MIN_DIGIT_PX = 16;'), 'порог 16 px для цифры лада задан константой');
  // 0.903: порог «высокого стана» 250 px больше не нужен — правило безусловное
  // (до 14 px ради «всё влезло», иначе откат на ≥ 16 px и прокрутка).
  assert(!HTML.includes('TAB_AT_TALL_STAFF_PX'), '0.903: порог «высокого стана» убран — правило одно для любой высоты');
  assert(HTML.includes('const TAB_AT_FIT_MIN_DIGIT_PX = 14;'), '0.903: предел поиска «всё влезло» — 14 px');
  assert(HTML.includes('function tabAtAutoFitStep('), 'правило шага вынесено в чистую функцию');
  assert(!HTML.includes('function tabAtFitWidth('), 'подгонка только по ширине больше не используется');
  ok('CSS 0.897: стан не прыгает, статус в шапке, индикатор прокрутки, «Приёмы» в общей полосе');
}

// =====================================================================
// Живой стенд
// =====================================================================
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeDom() {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(e.message));
  const dom = new JSDOM(HTML, {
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
      w.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 8);
      if (!w.ResizeObserver) w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
      w.FontFace = class { constructor() {} load() { return Promise.resolve(this); } };
      if (!w.document.fonts) w.document.fonts = { add() {}, check: () => true, ready: Promise.resolve(), forEach() {} };
    },
  });
  return { dom, w: dom.window, doc: dom.window.document, errors };
}

function songOf() {
  return {
    schemaVersion: 9, metadata: { title: 'autofit 0897', artist: 'STRUCHORD' }, bpm: 120, globalTimeSig: '4/4',
    globalKey: 'C', keyMode: 'manual', tuning: 'e-std', tuningNotes: null, parts: [],
    sections: [{
      id: 201, type: 'Verse', repeat: 1, squares: [
        { id: 202, type: 'tab', beats: 8, customBeats: null, repeat: 1, events: [], notes: [] },
        { id: 203, type: 'tab', beats: 4, customBeats: null, repeat: 1, events: [], notes: [{ start: 0, dur: 1, string: 0, fret: 3 }] },
      ],
    }],
  };
}

async function boot() {
  const ctx = makeDom();
  const { w } = ctx;
  await sleep(250);
  w.localStorage.setItem('struchord_songs', JSON.stringify([songOf()]));
  w.loadSong(0);
  await sleep(200);
  w.localStorage.removeItem('struchord-tab-fret-pad');
  w.localStorage.removeItem('struchord-tab-palette-groups');
  return ctx;
}

async function open(ctx, sqId = 202) {
  const { w } = ctx;
  w.openTabInsertEditor(201, sqId);
  await sleep(350);
  ctx.editor = w.eval('tabInsertEditorState');
}

async function main() {
  // -------------------------------------------------------------------
  // 2. Правило авто-масштаба (чистая функция, без раскладки)
  // -------------------------------------------------------------------
  {
    const ctx = await boot();
    const { w } = ctx;
    const step = w.eval('tabAtAutoFitStep');
    const scales = w.eval('TAB_AT_SCALES');
    const indexOfScale = (s) => scales.findIndex((v) => Math.abs(v - s) < 1e-9);

    // Цифра лада: 23,8 px при 1.7 (замер владельца) — 14 px на единицу.
    assert(Math.abs(w.eval('tabAtDigitPx')(1.7) - 23.8) < 0.01, 'цифра при 1.7 — 23,8 px, как в замере');

    // Всё влезло — ничего не трогаем.
    let r = step(2, { overflowX: false, overflowY: false, hostHeight: 342 });
    assert.strictEqual(r.index, 2, 'влезло: масштаб не меняется');
    assert.strictEqual(r.stop, true, 'влезло: подбор закончен');
    assert.strictEqual(r.scroll, false, 'влезло: прокрутка не нужна');

    // Не влезло по высоте — шаг вниз ровно на один (рендер асинхронный).
    r = step(2, { overflowX: false, overflowY: true, hostHeight: 342 });
    assert.strictEqual(r.index, 3, 'не влезло: ровно один шаг вниз');
    assert.strictEqual(r.stop, false, 'после шага подбор продолжается');

    // 0.903 (решение владельца): ради «всё влезло без прокрутки» ужимаемся
    // до 14 px — то есть и с 1.2 (16,8 px) ещё на шаг вниз, до 1.05 (14,7 px).
    const readable = w.eval('tabAtReadableScaleIndex')();
    assert(Math.abs(scales[readable] - 1.2) < 1e-9, 'самый крупный шаг с цифрой ≥ 16 px — 1.2 (16,8 px)');
    const fitMin = w.eval('tabAtScaleIndexForDigitPx')(14);
    assert(Math.abs(scales[fitMin] - 1.05) < 1e-9, 'самый мелкий шаг поиска «всё влезло» — 1.05 (14,7 px ≥ 14)');
    assert.strictEqual(fitMin, readable + 1, 'между 16 px и 14 px — ровно один шаг');
    r = step(readable, { overflowX: false, overflowY: true, hostHeight: 342 });
    assert.strictEqual(r.index, readable + 1, 'не влезло на 1.2 — шаг вниз до 14 px');
    assert.strictEqual(r.stop, false, 'подбор продолжается');

    // Не влезло и при 14 px — откат на 1.2 (16,8 px) и явная прокрутка.
    r = step(fitMin, { overflowX: false, overflowY: true, hostHeight: 342 });
    assert.strictEqual(r.index, readable, 'после 14 px — откат на самый крупный шаг с цифрой ≥ 16 px');
    assert.strictEqual(r.stop, true, 'откат — конец подбора');
    assert.strictEqual(r.scroll, true, 'и включает индикатор прокрутки');
    // Если мы уже мельче 1.2 (ручной зум, смена длины) — тот же откат.
    r = step(fitMin + 2, { overflowX: false, overflowY: true, hostHeight: 342 });
    assert.strictEqual(r.index, readable, 'с более мелкого шага откат идёт на 1.2, а не вверх на один');

    // Не влезает по ширине — ужимаемся и ниже порога: ширина одного такта важнее.
    r = step(readable, { overflowX: true, overflowY: true, hostHeight: 342 });
    assert.strictEqual(r.index, readable + 1, 'ради ширины шагаем ниже 16 px');
    assert.strictEqual(r.stop, false, 'подбор ширины продолжается');
    r = step(fitMin, { overflowX: true, overflowY: true, hostHeight: 342 });
    assert.strictEqual(r.index, fitMin + 1, 'ради ширины шагаем ниже 14 px без отката');

    // Высота стана больше не влияет (0.897: на низком 220 px шли дальше).
    const tall = step(readable, { overflowX: false, overflowY: true, hostHeight: 342 });
    const low = step(readable, { overflowX: false, overflowY: true, hostHeight: 220 });
    assert.deepStrictEqual(low, tall, 'низкий и высокий стан — одно правило');

    // Последний шаг списка — дальше некуда, прокрутка обязана быть видна.
    r = step(scales.length - 1, { overflowX: false, overflowY: true, hostHeight: 342 });
    assert.strictEqual(r.index, readable, '0.903: и с последнего шага — откат на 1.2 (16,8 px), а не мельочь');
    assert.strictEqual(r.scroll, true, 'на последнем шаге прокрутка включена');
    r = step(scales.length - 1, { overflowX: true, overflowY: true, hostHeight: 342 });
    assert.strictEqual(r.index, scales.length - 1, 'по ширине на последнем шаге масштаб не меняется');
    assert.strictEqual(r.scroll, true, 'и прокрутка включена');
    ok('Правило авто-масштаба: шаг вниз по одному до 14 px, откат на 16 px с прокруткой, ужимание по ширине');
    ctx.dom.window.close();
  }

  // -------------------------------------------------------------------
  // 3. Ключ TAB скрыт (0.900), размер — в рост цифр лада, цифры и паузы целы
  // -------------------------------------------------------------------
  {
    const ctx = await boot();
    const { w, doc } = ctx;
    const box = doc.createElement('div');
    // Так выглядит стан alphaTab: глифы — <text> с SMuFL-кодом в содержимом.
    box.innerHTML = '<svg><g transform="translate(10 20)"><text style="font-size: 100%; stroke: none">&#57453;</text></g>'
      + '<g transform="translate(30 20)"><text style="font-size: 62%; stroke: none">&#57472;</text></g>'
      + '<g transform="translate(50 20)"><text style="font-size: 62%; stroke: none">&#57476;</text></g>'
      + '<g transform="translate(70 20)"><text style="font-size: 100%; stroke: none">7</text></g>'
      + '<g transform="translate(90 20)"><text style="font-size: 100%; stroke: none">&#58595;</text></g></svg>';
    doc.body.appendChild(box);
    // Служебные надписи стана скрываются (0.900 — ключ, 0.902 — размер).
    const count = w.eval('tabAtTidyStaffGlyphs')(box);
    const texts = Array.from(box.querySelectorAll('text'));
    assert.strictEqual(count, 3, 'скрыты ключ TAB и оба знака размера');
    assert.strictEqual(texts[0].style.display, 'none', 'ключ TAB больше не рисуется (0.900)');
    assert.strictEqual(texts[1].style.display, 'none', 'числитель размера скрыт (0.902)');
    assert.strictEqual(texts[2].style.display, 'none', 'знаменатель размера скрыт (0.902)');
    assert.strictEqual(texts[1].style.fontSize, '62%', 'кегль при скрытии не меняется');
    assert.strictEqual(texts[3].style.fontSize, '100%', 'цифра лада не тронута');
    assert.strictEqual(texts[4].style.fontSize, '100%', 'глиф паузы не тронут');
    // Цифра лада — обычный текст: вид по образцу Ленты не меняет ввод.
    assert.strictEqual(w.eval('tabAtStaffGlyphKind')('7'), null, 'цифра лада не считается глифом ключа');
    ok('Ключ TAB и знак размера скрыты, цифры лада и паузы не тронуты');
    ctx.dom.window.close();
  }

  // -------------------------------------------------------------------
  // 4. Живой редактор: статус в шапке, «Приёмы» в полосе, кнопка «Авто»
  // -------------------------------------------------------------------
  {
    const ctx = await boot();
    await open(ctx);
    const { w, doc } = ctx;

    // Статус живёт в шапке стана — отдельной полосы над станом нет.
    const slots = doc.querySelectorAll('.tab-status-slot');
    assert.strictEqual(slots.length, 1, 'слот статуса ровно один');
    assert(doc.querySelector('.tab-surface-bar .tab-status-slot [data-tab-gp-error]'),
      'статус внутри шапки стана, рядом с «Такт · Доля · Струна · Длительность»');
    assert.strictEqual(doc.querySelector('.tab-editor-body > .tab-status-slot'), null,
      'пустой полосы между «Длина/Позиция» и станом нет');
    const surface = doc.querySelector('.tab-editor-surface');
    const hintEl = surface.querySelector('[data-tab-scroll-hint]');
    assert(hintEl && hintEl.hidden, 'индикатор прокрутки есть и по умолчанию скрыт');
    assert(hintEl.textContent.trim().length > 0, 'у индикатора есть подпись «ниже ещё такты»');

    // «Приёмы» — секция общей полосы, свёрнута, с подсказкой «что внутри».
    const band = doc.querySelector('.tab-palette-top-band');
    const tech = band && band.querySelector('[data-tab-group="tech"]');
    assert(tech, '«Приёмы» стоят в общей полосе с «Длительности»/«Правка»/«Навигация»');
    assert.strictEqual(tech.getAttribute('data-open'), 'false', '«Приёмы» свёрнуты по умолчанию');
    assert.strictEqual(doc.querySelectorAll('.tab-palette > .tab-palette-group--tech').length, 0,
      'отдельной карточки «Приёмы» под полосой больше нет');
    const hint = tech.querySelector('.tab-group-hint');
    assert(hint && /лига|PM/.test(hint.textContent), 'справа от заголовка видно, что внутри');
    for (const key of ['dur', 'edit', 'nav']) {
      const g = band.querySelector('[data-tab-group="' + key + '"] .tab-group-hint');
      assert(g && g.textContent.trim().length > 0, 'у секции «' + key + '» тоже есть подсказка');
    }

    // Кнопка «Авто» возвращает базовый шаг и режим автоматики.
    w.tabAtZoom(ctx.editor, '1');
    await sleep(120);
    assert.strictEqual(w.eval('tabInsertEditorState.manualZoom'), true, '«+» переводит в ручной режим');
    const base = w.eval('TAB_AT_AUTO_SCALE_INDEX');
    w.tabAtZoom(ctx.editor, 'auto');
    await sleep(120);
    assert.strictEqual(w.eval('tabInsertEditorState.manualZoom'), false, '«Авто» возвращает автоподбор');
    assert.strictEqual(w.eval('tabAtScaleIndex'), base, '«Авто» стартует с самого крупного шага, а не с жёстких 1.7');

    // Цифра ставится как раньше — стан и панели не сломали ввод.
    w.tabGpPut(ctx.editor, 5);
    await sleep(200);
    const notes = ctx.editor.gpBars.flat().flatMap((g) => g.notes);
    assert.strictEqual(notes.length, 1, 'цифра поставила одну ноту');
    assert.strictEqual(notes[0].fret, 5, 'лад взят из нажатой цифры');

    // Недописанный такт: статус «не заполнен» и кнопка живут в шапке стана.
    const status = doc.querySelector('[data-tab-gp-error]');
    await sleep(150);
    assert.strictEqual(status.hidden, false, 'у недописанного такта статус виден');
    assert(/не заполнен/.test(status.textContent), 'статус говорит «не заполнен»');
    const fix = status.querySelector('[data-tab-gp-fix="pad"]');
    assert(fix, 'кнопка «Заполнить паузами» рядом со статусом');
    assert(doc.querySelector('.tab-surface-bar').contains(fix), 'кнопка в той же строке шапки');
    ok('Живой редактор: статус в шапке стана, «Приёмы» свёрнуты в полосе, «Авто» = автоподбор, ввод цел');
    ctx.dom.window.close();
  }

  console.log('');
  console.log('4 groups passed, 0 failed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
