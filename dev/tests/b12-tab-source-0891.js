#!/usr/bin/env node
'use strict';
// 0.891 · Таб-вставка при взятии остаётся на месте и тускнеет — как ячейка.
//
// Владелец: «свести таб к виду ячеек». До 0.891 взятая таб-карточка
// СВОРАЧИВАЛАСЬ (строка — по высоте, ячейка — исчезала из раскладки, а сетка
// ряда пересчитывалась на меньший span). Это было решение 0.696: не показывать
// «две копии». Но в 0.888 у ячейки с аккордом источник остаётся и тускнеет, и
// владелец выбрал именно этот вид для обоих.
//
// Что теперь: ни высота, ни сетка ряда не меняются; источник получает
// .is-tab-drag-source (opacity .4, saturate .55, pointer-events: none), а
// распорка высоты страницы больше не нужна. Модель меняется только при броске.
//
// Проверяется: статика (CSS и код), живой жест на строке и на ячейке,
// геометрия до/после, отмена по Esc, и сама операция переноса (модель) — она
// не должна зависеть от того, виден ли источник.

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

// =====================================================================
// 1. Статика
// =====================================================================
{
  assert(HTML.includes('ver 0.891'), 'STRUCHORD.html header is ver 0.891');
  assert(SW.includes("const CACHE_NAME = 'struchord-v891';"), 'sw.js CACHE_NAME is struchord-v891');
  assert(README.includes('`0.891`'), 'README header is 0.891');
  assert(ROADMAP.includes('**0.891**'), 'ROADMAP header is 0.891');
  assert(CHANGELOG.includes('## 0.891'), 'CHANGELOG has 0.891 entry');

  // А. Источник только тускнеет: ни высоты, ни сетки.
  const take = between('function tabDragTakeSource(st)', 'function tabDragUnlockPageHeight');
  assert(/src\.classList\.add\('is-tab-drag-source'\)/.test(take), 'источник получает класс приглушения');
  assert(!/style\.height/.test(take) && !/style\.margin/.test(take),
    'высота и поля карточки не трогаются — она остаётся в раскладке');
  assert(!/gridTemplateColumns/.test(take), 'сетка ряда не пересчитывается');
  assert(!/tabDragReservePage|pageSpacer/.test(take), 'распорка высоты страницы больше не нужна');
  assert(!HTML.includes('function tabDragReservePage'), 'распорку-функцию убрали: она была нужна только схлопыванию');
  const restore = between('function tabDragRestoreSource(st)', 'function tabDragFollow');
  assert(/classList\.remove\('is-tab-drag-source', 'is-tab-drag-taken'\)/.test(restore),
    'отмена снимает приглушение (и заодно старый класс 0.696, если он остался в DOM)');
  // Высоту/поля восстановление сбрасывает только как уборку за старым
  // рендером (0.696), а сетку ряда не трогает вовсе.
  assert(!/gridTemplateColumns/.test(restore), 'и сетку ряда не «расколдовывает»');

  // Б. CSS: тусклый источник у обоих видов, старых схлопывающих правил нет.
  const dim = between('.square--tab.is-tab-drag-source,', '/* Ряд-приёмник');
  assert(/opacity:\s*0\.4/.test(dim), 'источник приглушён до 0.4 — как ячейка с аккордом');
  assert(/filter:\s*saturate\(0\.55\)/.test(dim), 'и обесцвечен так же, как у ячейки');
  assert(/pointer-events:\s*none/.test(dim), 'нажатий не ловит');
  assert(/\.square--tab\.is-tab-drag-source,\s*\n\.chord-wrapper--tab\.is-tab-drag-source/.test(dim),
    'правило одно для строки и для ячейки');
  assert(!/^\.square--tab\.is-tab-drag-taken \{/m.test(HTML), 'схлопывания строки по высоте больше нет');
  assert(!/^\.chord-wrapper--tab\.is-tab-drag-taken \{ display: none; \}/m.test(HTML),
    'ячейка больше не исчезает из раскладки');
  assert(!/^\.square\.is-tab-cell-source-taken/m.test(HTML), 'и пересчёта дорожек ряда тоже нет');

  // В. Один вид жеста: ячейка с аккордом и таб приглушают источник одинаково.
  assert(HTML.includes('.chord-wrapper.is-cell-move-source {'), 'у ячейки с аккордом — свой тусклый источник (0.888)');
  assert(HTML.includes('.chord-wrapper--tab.is-tab-drag-source'), 'у таба — тот же приём (0.891)');
  ok('Статика 0.891: таб-источник тускнеет на месте, геометрия ряда не меняется');
}

// =====================================================================
// 2. Живой стенд
// =====================================================================
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dropEl = null;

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
        return { x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 80, width: 200, height: 80 };
      };
      win.document.elementFromPoint = () => dropEl;
    },
  });
  return { w: dom.window, doc: dom.window.document, errors };
}

function pointer(w, el, type, opts) {
  const ev = new w.MouseEvent(type, Object.assign({ bubbles: true, cancelable: true, clientX: 200, clientY: 300, buttons: 1 }, opts || {}));
  ev.pointerId = 7;
  ev.pointerType = (opts && opts.pointerType) || 'mouse';
  el.dispatchEvent(ev);
  return ev;
}

async function runLive() {
  const { w, doc, errors } = boot();
  await sleep(1300);
  assert(!errors.length, 'стенд поднялся без ошибок: ' + errors.join(' | '));

  w.eval(`
    startNewSongFromHome();
    sections = [
      { id: 1, type: 'Verse', repeat: 1, key: null, shift: null, timeSig: null, bpm: null, strumPattern: null, squares: [
        { id: 101, repeat: 1, customBeats: null, events: [
          { chord: 'Am', span: 2, timeSig: null },
          { chord: 'F', span: 2, timeSig: null }
        ] },
        { id: 102, type: 'tab', repeat: 1, customBeats: null, beats: 8,
          notes: [{ start: 0, dur: 0.5, string: 0, fret: 3 }, { start: 0.5, dur: 0.5, string: 1, fret: 4 }], events: [] },
        { id: 103, repeat: 1, customBeats: null, events: [{ chord: 'C', span: 4, timeSig: null }] }
      ] },
      { id: 2, type: 'Chorus', repeat: 1, key: null, shift: null, timeSig: null, bpm: null, strumPattern: null, squares: [
        { id: 201, repeat: 1, customBeats: null, events: [
          { chord: 'Am', span: 2, timeSig: null },
          { chord: '', span: 1, timeSig: null, isTab: true,
            tabNotes: [{ start: 0, dur: 0.5, string: 0, fret: 7 }] },
          { chord: 'G', span: 1, timeSig: null }
        ] }
      ] }
    ];
    if (typeof timelineMode !== 'undefined' && timelineMode) toggleTimelineMode();
    if (window.StruChordTracks) window.StruChordTracks.resetToEmpty();
    render();
    resetHistory();
  `);
  await sleep(300);

  const rowTab = () => doc.querySelector('#sectionsContainer .square--tab[data-square="102"]');
  const cellTab = () => doc.querySelector('#sectionsContainer .chord-wrapper--tab[data-square="201"]');
  assert(rowTab(), 'таб-строка отрисована');
  assert(cellTab(), 'таб-ячейка отрисована');

  // --- 1. Строка: взятие не меняет геометрию -------------------------------
  {
    const el = rowTab();
    const h0 = Math.round(el.getBoundingClientRect().height);
    const listH0 = Math.round(doc.querySelector('#sectionsContainer .squares-list').getBoundingClientRect().height);
    pointer(w, el, 'pointerdown');
    await sleep(700);
    assert(el.classList.contains('is-tab-drag-source'), 'источник помечен тусклым');
    assert(!el.classList.contains('is-tab-drag-taken'), 'старого «схлопнуть» больше нет');
    assert(Math.round(el.getBoundingClientRect().height) === h0, 'высота карточки прежняя');
    assert(Math.round(doc.querySelector('#sectionsContainer .squares-list').getBoundingClientRect().height) === listH0,
      'высота ряда прежняя — место источника не закрывалось');
    assert(!doc.querySelector('.tab-drag-page-spacer'), 'распорки высоты страницы нет');
    assert(doc.body.classList.contains('is-tab-dragging'), 'признак жеста на теле');
    assert(w.getComputedStyle(el).opacity !== '' , 'приглушение задано стилями');
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(200);
    assert(!el.classList.contains('is-tab-drag-source') || !el.isConnected, 'Esc снял приглушение');
    assert(!doc.body.classList.contains('is-tab-dragging'), 'и признак жеста');
    ok('Строка: взятие только приглушает источник, геометрия не меняется, Esc возвращает вид');
  }

  // --- 2. Ячейка: не исчезает, сетка ряда не пересчитывается --------------
  {
    const el = cellTab();
    assert(el, 'таб-ячейка на месте');
    const row = el.closest('.square');
    const tpl0 = row.querySelector('.square-inner').style.gridTemplateColumns;
    const widths0 = [...row.querySelectorAll('.square-inner > .chord-wrapper')].map((x) => Math.round(x.getBoundingClientRect().width));
    pointer(w, el, 'pointerdown');
    await sleep(700);
    assert(el.classList.contains('is-tab-drag-source'), 'ячейка-источник тускнеет');
    assert(w.getComputedStyle(el).display !== 'none', 'и остаётся в раскладке');
    assert(row.querySelector('.square-inner').style.gridTemplateColumns === tpl0, 'сетка ряда не пересчитана');
    const widths1 = [...row.querySelectorAll('.square-inner > .chord-wrapper')].map((x) => Math.round(x.getBoundingClientRect().width));
    assert(JSON.stringify(widths1) === JSON.stringify(widths0), 'соседние аккорды не растянулись');
    assert(!row.classList.contains('is-tab-cell-source-taken'), 'маркера «источник снят» нет');
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(200);
    assert(!cellTab().classList.contains('is-tab-drag-source'), 'Esc вернул обычный вид');
    ok('Ячейка: не исчезает и не перестраивает ряд, Esc возвращает вид');
  }

  // --- 3. Операция переноса не зависит от видимости источника -------------
  {
    const orders = () => JSON.parse(w.eval('JSON.stringify(sections[0].squares.map(q => q.id))'));
    assert.deepStrictEqual(orders(), [101, 102, 103], 'порядок до переноса: аккорды | таб | аккорды');
    // Сеанс жеста как его видит tabMoveCommit: источник ВСЁ ЕЩЁ в DOM.
    const res = w.eval(`tabMoveCommit({
      kind: 'row', secId: 1, sqId: 102, ei: null, chip: null, landedId: null
    }, { kind: 'row', secId: 1, index: 0 })`);
    assert(res === true, 'перенос строки выполнен');
    assert.deepStrictEqual(orders(), [102, 101, 103], 'таб встал в начало — соседи съехали');
    const tabBeats = w.eval(`sections[0].squares[0].beats`);
    assert(tabBeats === 8, 'длина таба переехала с ним');

    // И обратно, чтобы не оставлять модель изменённой.
    w.eval(`tabMoveCommit({ kind: 'row', secId: 1, sqId: 102, ei: null, chip: null, landedId: null },
      { kind: 'row', secId: 1, index: 2 })`);
    assert.deepStrictEqual(orders(), [101, 103, 102], 'перенос обратно тоже сработал');

    // Ячейка внутри ряда: перестановка «перед» соседом.
    const cellOrder = () => JSON.parse(w.eval(
      'JSON.stringify(sections[1].squares[0].events.map(e => (e.isTab ? "TAB" : e.chord)))'));
    assert.deepStrictEqual(cellOrder(), ['Am', 'TAB', 'G'], 'ряд до перестановки');
    w.eval(`tabMoveCommit({ kind: 'cell', secId: 2, sqId: 201, ei: 1, chip: null, landedId: null },
      { kind: 'cell', secId: 2, sqId: 201, ei: 0 })`);
    assert.deepStrictEqual(cellOrder(), ['TAB', 'Am', 'G'], 'таб-ячейка переставилась в начало ряда');
    ok('Операция переноса работает как раньше: видимый источник ей не мешает');
  }

  assert(!errors.length, 'за весь прогон ошибок не было: ' + errors.join(' | '));
  // Окно не закрываем: живой стенд держит кадры анимации, и close() роняет
  // процесс уже после отчёта. Достаточно выйти.

}

(async () => {
  await runLive();
  console.log(`\nитого: ${passed} групп OK`);
  process.exit(0);
})().catch((err) => {
  console.error('\nПРОВАЛ: ' + (err && err.message ? err.message : err));
  console.error(err && err.stack ? err.stack.split('\n').slice(0, 4).join('\n') : '');
  process.exit(1);
});
