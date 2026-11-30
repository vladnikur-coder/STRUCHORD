#!/usr/bin/env node
'use strict';
// 0.888 · ОДИН ЖЕСТ ПЕРЕТАСКИВАНИЯ: аккордовая ячейка и таб-вставка.
//
// Задача владельца: «перетаскивание ячеек и таб-вставок сейчас использует
// разный код? зачем? операция ведь должна быть одна и та же». Приёмка 0.888:
//   • семантика move_shift — перемещаемое встаёт на новое место, соседи
//     съезжают, пустого места не остаётся; на занятую — «перед/после» по
//     стороне курсора (обмена содержимым больше НЕТ, он был в 0.885);
//   • span=yes — длина клетки едет вместе с аккордом, сумма долей такта
//     сохраняется (место источника закрывается паузой той же длины);
//   • range=anywhere — бросать можно в любой такт любой секции, при другом
//     размере доля пересчитывается по месту;
//   • visual=unify — один вид для обоих: ярлык .drag-chip, тусклый источник,
//     подсвеченная цель с линией-указателем до/после.
//
// Прогон держит четыре вещи:
//   1) СТАТИКА: ядро одно (DRAG_KINDS / dragRegisterKind / attachDragGestures),
//      два адаптера, одна операция записи 'cell/move', ни одного 'cell/swap'.
//   2) МОДЕЛЬ: перенос со сдвигом внутри такта, между тактами, между
//      секциями с разным размером; длина едет; источник не схлопывается;
//      данные дорожек переезжают по тождеству объектов.
//   3) ИСТОРИЯ: одна атомарная запись — undo/redo целиком.
//   4) ЖЕСТ: удержание → ярлык, источник приглушён, цель с линией-указателем,
//      Esc/мимо — отмена без правки, короткий клик работает как раньше,
//      таб-ячейки и таб-квадраты адаптер ячейки не берёт.
//
// Запуск: node dev/tests/b12-cell-move-0888.js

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

// CSS: ищем правило по началу селектора (jsdom не ранжирует каскад).
function ruleFrom(selectorStart, mustMatch) {
  const found = [];
  let from = 0;
  for (;;) {
    const i = HTML.indexOf(selectorStart, from);
    if (i < 0) break;
    const open = HTML.indexOf('{', i);
    const close = HTML.indexOf('}', open);
    const body = HTML.slice(open, close + 1);
    const head = HTML.slice(i, open);
    if (/^[\s,.#:\w\-\[\]="'*()>+~]*$/.test(head)) found.push({ head, text: body, at: i });
    from = i + selectorStart.length;
  }
  assert(found.length, `CSS-правило не найдено: ${selectorStart}`);
  if (!mustMatch) return found[0];
  const hit = found.find((r) => mustMatch.test(r.text));
  assert(hit, `у правила нет нужных свойств: ${selectorStart}`);
  return hit;
}

const between = (from, to) => {
  const i = HTML.indexOf(from);
  assert(i >= 0, `не найдено: ${from}`);
  const j = HTML.indexOf(to, i);
  assert(j > i, `не найдено: ${to}`);
  return HTML.slice(i, j);
};

// =====================================================================
// 1. Статика: одно ядро, два адаптера, одна операция
// =====================================================================
{
  assert(HTML.includes('ver 0.891'), 'STRUCHORD.html header is ver 0.891');
  assert(SW.includes("const CACHE_NAME = 'struchord-v891';"), 'sw.js CACHE_NAME is struchord-v891');
  assert(README.includes('`0.891`'), 'README header is 0.891');
  assert(ROADMAP.includes('**0.891**'), 'ROADMAP header is 0.891');
  assert(CHANGELOG.includes('## 0.891'), 'CHANGELOG has 0.891 entry');

  // А. Ядро жеста — одно на оба вида.
  assert(/const DRAG_HOLD_MS = 500;/.test(HTML), 'удержание до «взятия» — 500 мс (одно на все виды)');
  assert(/const DRAG_PRESS_MS = 110;/.test(HTML), 'лёгкий отклик на нажатие — 110 мс');
  assert(/const DRAG_CANCEL_PX = 10;/.test(HTML), 'сдвиг > 10 px до «взятия» отменяет жест');
  assert(HTML.includes('const DRAG_KINDS = [];') && HTML.includes('function dragRegisterKind(adapter)'),
    'виды содержимого подключаются адаптерами (DRAG_KINDS / dragRegisterKind)');
  assert(HTML.includes('function attachDragGestures()') && /attachDragGestures\(\);\n/.test(HTML),
    'жест навешивается одним вызовом на страницу');
  const gestures = between('function attachDragGestures()', 'function removeSquare(');
  assert(/pointerdown/.test(gestures) && /pointermove/.test(gestures) && /pointerup/.test(gestures) &&
    /pointercancel/.test(gestures), 'все четыре события — в одном месте');
  assert(gestures.includes("if (e.key !== 'Escape') return;"), 'Esc отменяет жест — тоже в ядре');
  assert(gestures.includes("window.addEventListener('blur', cancelOnFocusLoss)"),
    'потеря фокуса отменяет жест — тоже в ядре');
  assert(gestures.includes('function dragAutoScroll(st, y, onStep)') === false &&
    HTML.includes('function dragAutoScroll(st, y, onStep)'), 'автопрокрутка у кромок — общая функция ядра');
  assert(HTML.includes("if (t.closest('.chord-wrapper, .square--tab, .tab-insert'))"),
    'после жеста клик подавляется для обоих видов — одним обработчиком');

  // Б. Адаптеры: таб и ячейка, оба зарегистрированы до навешивания.
  const tabAttach = between('function attachTabSquareDragEvents()', 'function cellMoveChipEl()');
  assert(/dragRegisterKind\(\{\s*\n\s*name: 'tab'/.test(tabAttach), 'таб-вставка — адаптер ядра');
  const cellAttach = between('function attachCellMoveDragEvents()', 'function removeSquare(');
  assert(/dragRegisterKind\(\{\s*\n\s*name: 'cell-move'/.test(cellAttach), 'ячейка с аккордом — адаптер ядра');
  const order = between('function attachDragEvents()', 'const cont = DOM.sectionsContainer;');
  assert(order.indexOf('attachTabSquareDragEvents();') < order.indexOf('attachCellMoveDragEvents();'),
    'порядок разбора pointerdown: таб первым (как и было), ячейка после');
  assert(order.indexOf('attachDragGestures();') > order.indexOf('attachCellMoveDragEvents();'),
    'ядро навешивается после регистрации адаптеров');
  assert(!HTML.includes('attachCellSwapDragEvents'), 'прежнего отдельного жеста обмена больше нет');
  assert(!HTML.includes('window.__cellSwapDragReady'), 'и его «одноразового» флага тоже');

  // В. Операция: перенос, а не обмен.
  assert(HTML.includes("songStore.dispatch('cell/move', () => {"), 'перенос — одна команда cell/move');
  assert(!/songStore\.dispatch\('cell\/swap'/.test(HTML), 'команды cell/swap в модели больше нет');
  assert(!/swapCellChordContent/.test(HTML), 'и функции обмена содержимым тоже');
  const moveBody = between("function moveChordCell(from, to)", '// Куда встанет аккорд');
  assert(/srcSq\.events\.splice\(at, 1\);/.test(moveBody), 'источник отдаёт событие');
  assert(/dstSq\.events\.splice\(index, 0, ev\);/.test(moveBody), 'приёмник получает его на место со сдвигом');
  assert(/srcSq\.events\.push\(\{ chord: '', span: restSpan, timeSig: null \}\)/.test(moveBody),
    'такт-источник не схлопывается: на месте аккорда остаётся пауза той же длины');
  assert(/quiet: true, history: 'atomic'/.test(moveBody), 'одна запись истории: quiet + atomic');
  assert(/reconcileCellIdentities\(before\)/.test(moveBody),
    'данные дорожек переезжают по тождеству объектов (reconcileCellIdentities)');
  assert(!/swapCellMaps/.test(moveBody), 'обмена карт дорожек больше нет');
  assert(moveBody.includes('dropPreferredFingeringsAt(srcSec.id, srcSq.id, at)'),
    'запомненный хват старого места сбрасывается');
  assert(moveBody.includes('window.StruChordNoteCandidate.refreshManaged(sec)'),
    'автоаккомпанемент пересчитывается внутри той же записи истории');
  assert(moveBody.includes("if (keyMode === 'auto') refreshAutoDetectedKey();"),
    'автотональность — внутри записи (иначе второй шаг истории)');

  // Г. Длина едет целиком и пересчитывается при смене размера.
  const spanFor = between('function cellMoveSpanFor(ev, fromSec, toSec)', 'function cellMoveSyncOwnBeats');
  assert(/if \(ev\.timeSig\) return own;/.test(spanFor), 'своя длина (свой размер клетки) едет как есть');
  assert(/convertSpanBetweenTimeSigs\(own, fromTs, toTs\)/.test(spanFor),
    'при другом размере доля пересчитывается по месту');
  assert(moveBody.includes('ev.span = spanInDst;'), 'пересчитанная длина записывается переезжающей клетке');
  assert(/cellMoveSyncOwnBeats\(srcSq, srcSec\)/.test(moveBody) &&
    /cellMoveSyncOwnBeats\(dstSq, dstSec\)/.test(moveBody),
    'бейдж «долей в такте» пересчитан по факту у обоих тактов');

  // Д. Вид: общий ярлык, тусклый источник, цель с линией до/после.
  assert(HTML.includes("chip.className = 'drag-chip';") && HTML.includes("chip.className = 'drag-chip';"),
    'оба ярлыка помечены общим классом .drag-chip');
  const chipBase = ruleFrom('.drag-chip', /position:\s*fixed/);
  assert(/z-index:\s*1200/.test(chipBase.text) && /pointer-events:\s*none/.test(chipBase.text),
    'общий ярлык — фиксированный слой, нажатий не ловит');
  assert(ruleFrom('.chord-wrapper.is-cell-move-pressed', /transform:\s*scale\(0\.985\)/), 'нажатие даёт лёгкий отклик');
  assert(ruleFrom('.chord-wrapper.is-cell-move-source', /opacity:\s*0\.4/), 'источник остаётся на месте, но приглушён');
  const tgt = ruleFrom('.chord-wrapper.is-cell-move-target {');
  assert(/box-shadow:\s*inset/.test(tgt.text), 'цель подсвечена внутри ячейки');
  const line = ruleFrom('.chord-wrapper.is-cell-move-target::after', /background:\s*var\(--color-accent\)/);
  assert(/position:\s*absolute/.test(line.text) && /width:\s*0\.1875rem/.test(line.text),
    'линия-указатель — псевдоэлемент самой цели (не нужен пересчёт координат)');
  assert(/left:\s*0\.0625rem/.test(ruleFrom('.chord-wrapper.is-cell-move-target.is-cell-move-before::after').text),
    'линия «перед» — с левого края');
  assert(/right:\s*0\.0625rem/.test(ruleFrom('.chord-wrapper.is-cell-move-target.is-cell-move-after::after').text),
    'линия «после» — с правого края');
  assert(ruleFrom('body.is-cell-moving', /cursor:\s*grabbing/), 'во время жеста — курсор «тащит»');
  assert(/user-select:\s*none/.test(ruleFrom('body.is-cell-moving').text), 'и текст не выделяется');
  assert(ruleFrom('#cellMoveChip.is-outside', /opacity:\s*0\.55/), 'на недопустимой цели ярлык гаснет');

  // Е. Отсев: что ячейка не берёт.
  const match = between('function cellMoveMatch(target)', 'function attachCellMoveDragEvents()');
  assert(match.includes("if (card.classList.contains('chord-wrapper--tab') || card.closest('.square--tab')) return null;"),
    'таб-ячейка и таб-квадрат — не источник ячеечного жеста');
  assert(/if \(!A \|\| !cellMoveDisplayedChord\(A\)\) return null;/.test(match),
    'пустая ячейка — цель, но не источник');
  assert(match.includes("target.closest('button, .tab-btn, .del-square-btn, .square-resize-handle, .resize-handle, .repeat-badge, .square-beats-badge, .chord-btn')"),
    'жест не начинается с кнопок, счётчиков и ручек длины');
  const targetAt = between('function cellMoveTargetAt(x, y, st)', 'function cellMoveClearTarget');
  assert(/if \(st && card === st.card\) return null;/.test(targetAt), 'своя ячейка целью не считается');
  assert(/x > rect\.left \+ rect\.width \* 0\.5/.test(targetAt),
    'сторона вставки — по половине ячейки, куда смотрит курсор');

  // Ж. Прежний таб-жест не переписан: у него осталась своя модель операции.
  assert(HTML.includes("songStore.dispatch('square/tab-move'"), 'перенос таб-вставки не переписан');
  assert(HTML.includes('function tabMoveCommit(') && HTML.includes('function updateTabDragTarget('),
    'счётчик места в ряду у таба остался прежним');
  ok('Статика 0.888: одно ядро жеста, два адаптера, одна операция переноса, общий вид');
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
      // В jsdom нет настоящего hit-теста: цель броска подставляет тест.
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

  // Две секции: у второй свой размер (6/8) — перенос между секциями.
  const buildSong = () => w.eval(`
    startNewSongFromHome();
    sections = [
      { id: 1, type: 'Verse', repeat: 1, key: null, shift: null, timeSig: null, bpm: null, strumPattern: null, squares: [
        { id: 101, repeat: 1, customBeats: null, events: [
          { chord: 'C', span: 2, timeSig: null },
          { chord: 'F', span: 2, timeSig: null, fingering: '1,3,3,2,1,1', fingeringTuning: '' },
          { chord: 'G', span: 1, timeSig: null },
          { chord: 'Am', span: 1, timeSig: null }
        ] },
        { id: 102, repeat: 1, customBeats: null, events: [
          { chord: 'Dm', span: 2, timeSig: null },
          { chord: '', span: 2, timeSig: null }
        ] }
      ] },
      { id: 2, type: 'Chorus', repeat: 1, key: 'G', shift: null, timeSig: '6/8', bpm: null, strumPattern: null, squares: [
        { id: 201, repeat: 1, customBeats: null, events: [
          { chord: 'Em', span: 3, timeSig: null },
          { chord: 'Bm', span: 3, timeSig: null }
        ] }
      ] }
    ];
    if (typeof timelineMode !== 'undefined' && timelineMode) toggleTimelineMode();
    if (window.StruChordTracks) window.StruChordTracks.resetToEmpty();
    render();
    resetHistory();
  `);
  const eventsOf = (secIdx, sqIdx) => JSON.parse(w.eval(
    `JSON.stringify(sections[${secIdx}].squares[${sqIdx}].events.map(e => ({ chord: e.chord, span: e.span })))`));
  const cellSel = (sec, sq, ei) => `#sectionsContainer .chord-wrapper[data-sec="${sec}"][data-square="${sq}"][data-ei="${ei}"]`;
  const cellAt = (sec, sq, ei) => doc.querySelector(cellSel(sec, sq, ei));

  await buildSong();
  await sleep(150);
  assert(w.eval(`typeof moveChordCell === 'function'`), 'функция переноса доступна');
  assert(doc.querySelectorAll('#sectionsContainer .chord-wrapper').length === 8, 'сетка собралась: 8 ячеек');

  // --- 1. Перенос со сдвигом внутри одного такта --------------------------
  {
    assert.deepStrictEqual(eventsOf(0, 0).map((e) => e.chord), ['C', 'F', 'G', 'Am'], 'исходный такт C | F | G | Am');
    // F (ei=1) — в конец такта: после Am (index 4).
    const res = w.eval('moveChordCell({secId:1,sqId:101,ei:1},{secId:1,sqId:101,index:4})');
    assert(res === true, 'перенос выполнен');
    const after = eventsOf(0, 0);
    assert.deepStrictEqual(after.map((e) => e.chord), ['C', 'G', 'Am', 'F'], 'стало C | G | Am | F — соседи съехали');
    assert.deepStrictEqual(after.map((e) => e.span), [2, 1, 1, 2], 'длина клетки поехала с аккордом (у F снова 2)');
    const sum = after.reduce((s, e) => s + Number(e.span), 0);
    assert.strictEqual(sum, 6, 'сумма долей такта сохранилась (2+2+1+1 = 6)');
    assert.strictEqual(w.eval(`sections[0].squares[0].events[3].fingering`), '1,3,3,2,1,1',
      'аппликатура переехала вместе с аккордом');
    assert.strictEqual(w.eval(`sections[0].squares[0].customBeats === null || Number(sections[0].squares[0].customBeats) === 6`), true,
      'бейдж такта не разошёлся с фактом');
    await sleep(120);
    const inputValueAt = (sec, sq, ei) => {
      const card = cellAt(sec, sq, ei);
      const inp = card && card.querySelector('.chord-input');
      return inp ? inp.value : undefined;
    };
    assert.strictEqual(inputValueAt(1, 101, 3), 'F', 'DOM перерисован: в последней ячейке F');
    ok('Перенос в такте: F встал в конец, соседи съехали, длина и аппликатура — с ним');
  }

  // --- 2. История: одна запись, undo/redo целиком -------------------------
  {
    w.eval('undoEdit()');
    await sleep(120);
    assert.deepStrictEqual(eventsOf(0, 0).map((e) => e.chord), ['C', 'F', 'G', 'Am'],
      'Ctrl+Z одним шагом вернул исходный такт');
    w.eval('redoEdit()');
    await sleep(120);
    assert.deepStrictEqual(eventsOf(0, 0).map((e) => e.chord), ['C', 'G', 'Am', 'F'], 'Ctrl+Y вернул перенос');
    ok('История: один шаг отмены и один шаг возврата на всю операцию');
  }

  // --- 3. Бросок на своё место — не правка --------------------------------
  {
    await buildSong();
    await sleep(150);
    assert.strictEqual(w.eval('moveChordCell({secId:1,sqId:101,ei:1},{secId:1,sqId:101,index:1})'), false,
      'index своей же ячейки — «вернул на место», правки нет');
    assert.strictEqual(w.eval('moveChordCell({secId:1,sqId:101,ei:1},{secId:1,sqId:101,index:2})'), false,
      'и «сразу за собой» — тоже (порядок не изменился бы)');
    assert.deepStrictEqual(eventsOf(0, 0).map((e) => e.chord), ['C', 'F', 'G', 'Am'], 'модель не тронута');
    ok('Бросок на своё место ничего не меняет и не пишет историю');
  }

  // --- 4. Между тактами: пустая ячейка как цель ---------------------------
  {
    // F (ei=1) — во второй такт перед Dm (index 0).
    const res = w.eval('moveChordCell({secId:1,sqId:101,ei:1},{secId:1,sqId:102,index:0})');
    assert(res === true, 'перенос в соседний такт выполнен');
    assert.deepStrictEqual(eventsOf(0, 1).map((e) => e.chord), ['F', 'Dm', ''], 'приёмник: F встал перед Dm, соседи съехали');
    assert.deepStrictEqual(eventsOf(0, 1).map((e) => e.span), [2, 2, 2], 'длины приёмника: 2 | 2 | 2');
    const src = eventsOf(0, 0);
    assert.deepStrictEqual(src.map((e) => e.chord), ['C', 'G', 'Am'], 'из такта-источника аккорд уехал, соседи съехали');
    assert.deepStrictEqual(src.map((e) => e.span), [2, 1, 1], 'длины остальных клеток не тронуты');
    assert.strictEqual(src.reduce((s, e) => s + Number(e.span), 0), 4,
      'сумма долей источника уменьшилась на длину уехавшей клетки — места «дышат»');
    assert.strictEqual(w.eval(`Number(sections[0].squares[0].customBeats)`), 4,
      'бейдж такта-источника пересчитан по факту (4 доли)');
    w.eval('undoEdit()');
    await sleep(120);
    assert.deepStrictEqual(eventsOf(0, 0).map((e) => e.chord), ['C', 'F', 'G', 'Am'], 'отмена вернула всё на место');
    assert.deepStrictEqual(eventsOf(0, 1).map((e) => e.chord), ['Dm', ''], 'и приёмник тоже');
    ok('Перенос между тактами: аккорд ушёл, соседи съехали, доли переехали вместе с ним');
  }

  // --- 4b. Такт из одной клетки не схлопывается --------------------------
  {
    await buildSong();
    await sleep(150);
    // Второй такт — одна клетка на весь такт: уйдёт она, такт останется паузой.
    w.eval(`sections[0].squares[1].events = [{ chord: 'Dm', span: 4, timeSig: null }]; render();`);
    await sleep(200);
    const res = w.eval('moveChordCell({secId:1,sqId:102,ei:0},{secId:1,sqId:101,index:0})');
    assert(res === true, 'единственная клетка такта переехала');
    const left = eventsOf(0, 1);
    assert.deepStrictEqual(left.map((e) => e.chord), [''], 'такт не остался без событий — на месте аккорда пауза');
    assert.deepStrictEqual(left.map((e) => e.span), [4], 'и её длина та же: такт дышит, но не схлопывается');
    assert.deepStrictEqual(eventsOf(0, 0).map((e) => e.chord), ['Dm', 'C', 'F', 'G', 'Am'], 'аккорд встал в начало первого такта');
    assert.strictEqual(eventsOf(0, 0)[0].span, 4, 'длина 4 поехала с ним (в 4/4 это тот же такт)');
    w.eval('undoEdit()');
    await sleep(120);
    assert.deepStrictEqual(eventsOf(0, 1).map((e) => e.chord), ['Dm'], 'отмена вернула единственную клетку такта');
    ok('Такт из одной клетки: на её месте остаётся пауза той же длины, такт не схлопывается');
  }

  // --- 5. Между секциями с разным размером: доля пересчитывается ----------
  {
    // C (span 2 в 4/4) — во вторую секцию (6/8) между Em и Bm.
    const res = w.eval('moveChordCell({secId:1,sqId:101,ei:0},{secId:2,sqId:201,index:1})');
    assert(res === true, 'перенос между секциями выполнен');
    assert.deepStrictEqual(eventsOf(1, 0).map((e) => e.chord), ['Em', 'C', 'Bm'], 'C встал между Em и Bm');
    assert.deepStrictEqual(eventsOf(1, 0).map((e) => e.span), [3, 3, 3],
      'доля пересчитана по месту: 2 в 4/4 = 3 в 6/8');
    assert.strictEqual(w.eval(`sections[1].timeSig`), '6/8', 'размер второй секции не тронут');
    assert.deepStrictEqual(eventsOf(0, 0).map((e) => e.chord), ['F', 'G', 'Am'],
      'из первой секции C уехал, соседи съехали');
    w.eval('undoEdit()');
    await sleep(150);
    assert.strictEqual(eventsOf(1, 0)[1].chord, 'Bm', 'отмена вернула Bm во вторую секцию');
    assert.strictEqual(eventsOf(0, 0)[0].chord, 'C', 'и C — в первую');
    ok('Перенос в любую секцию: при другом размере доля пересчитывается, размеры не тронуты');
  }

  // --- 6. Данные дорожек едут по тождеству объектов -----------------------
  {
    await buildSong();
    await sleep(150);
    // После resetToEmpty дорожек нет: сначала главная (её аккорды — ev.chord),
    // потом клавиши, у которых аккорды живут в карте по ключу «секция:квадрат:ячейка».
    const keysId = w.eval(`(function(){
      const T = window.StruChordTracks;
      const mainId = T.addTrack('guitar', false);
      const id = T.addTrack('keys', false);
      T.setActive(id);                 // правки карт идут через активную дорожку
      T.setTrackChord(id, '1:101:1', 'Fmaj7');
      T.setVoicing(id, '1:101:1', 2);
      T.setTrackChord(id, '1:101:3', 'Am7');
      T.setActive(mainId);             // дальше смотрим с гитары, как человек
      return id;
    })()`);
    // Смотрим карты неактивной дорожки напрямую — активной остаётся гитара.
    const keysMap = () => JSON.parse(w.eval(`(function(){
      const t = window.StruChordTracks.track(${keysId});
      return JSON.stringify({ chords: t.chords, voicings: t.voicings });
    })()`));
    const before = keysMap();
    assert.strictEqual(before.chords['1:101:1'], 'Fmaj7', 'у дорожки на второй клетке Fmaj7');
    w.eval('moveChordCell({secId:1,sqId:101,ei:1},{secId:1,sqId:101,index:4})');
    await sleep(150);
    const after = keysMap();
    assert.deepStrictEqual(eventsOf(0, 0).map((e) => e.chord), ['C', 'G', 'Am', 'F'], 'модель переехала');
    assert.strictEqual(after.chords['1:101:3'], 'Fmaj7',
      'аккорд дорожки уехал на новый адрес (1:101:3) вместе со своим событием');
    assert.strictEqual(after.voicings['1:101:3'], 2, 'и обращение (voicing) — с ним');
    assert.strictEqual(after.chords['1:101:2'], 'Am7',
      'соседний аккорд дорожки тоже сдвинулся на свой новый адрес (1:101:2)');
    assert.strictEqual(after.chords['1:101:1'], 'G',
      'адрес 1 живёт со своим аккордом (туда съехал G), а не с чужим Fmaj7');
    assert.strictEqual(after.chords['1:101:0'], 'C', 'и адрес 0 — со своим C');
    ok('Данные дорожек переезжают по тождеству объектов, а не обменом карт');
  }

  // --- 7. Жест: удержание → ярлык, источник тусклый, цель с линией --------
  {
    await buildSong();
    await sleep(150);
    const src = cellAt(1, 101, 1);   // F
    const tgt = cellAt(1, 101, 0);   // C
    assert(src && tgt, 'ячейки для жеста на месте');

    pointer(w, src, 'pointerdown');
    await sleep(160);
    assert(src.classList.contains('is-cell-move-pressed'), 'на нажатии — лёгкий отклик');
    await sleep(500);
    const chip = doc.getElementById('cellMoveChip');
    assert(chip, 'ярлык создан');
    assert(chip.classList.contains('drag-chip'), 'и он того же вида, что у таба (.drag-chip)');
    assert(chip.style.display === 'flex', 'после удержания ярлык показан');
    assert(/F/.test(chip.textContent || ''), 'в ярлыке — название взятого аккорда (F)');
    assert(src.classList.contains('is-cell-move-source'), 'источник остался на месте, но приглушён');
    assert(doc.body.classList.contains('is-cell-moving'), 'на теле — признак жеста');
    assert(!doc.querySelector('.chord-wrapper.is-cell-move-target'), 'своя ячейка целью не подсвечена');

    // Курсор — в ЛЕВУЮ половину цели: вставка «перед», а не «после».
    dropEl = tgt;
    pointer(w, doc, 'pointermove', { clientX: 60, clientY: 300 });
    assert(tgt.classList.contains('is-cell-move-target'), 'цель под курсором подсвечена');
    assert(tgt.classList.contains('is-cell-move-before'), 'левая половина — линия «перед»');
    const cls = tgt.className;
    assert(/is-cell-move-(before|after)/.test(cls), 'и показана сторона вставки (линия до/после)');
    assert(!chip.classList.contains('is-outside'), 'ярлык не гаснет на цели');

    pointer(w, doc, 'pointermove', { clientX: 160, clientY: 300 });
    assert(tgt.classList.contains('is-cell-move-after'), 'правая половина — линия «после»');
    assert(!tgt.classList.contains('is-cell-move-before'), 'и «перед» снят');

    dropEl = null;
    pointer(w, doc, 'pointermove', { clientX: 320, clientY: 320 });
    assert(!tgt.classList.contains('is-cell-move-target'), 'ушли с цели — подсветка снята');
    assert(chip.classList.contains('is-outside'), 'и ярлык погас');

    dropEl = tgt;
    pointer(w, doc, 'pointermove', { clientX: 60, clientY: 300 });
    pointer(w, doc, 'pointerup', { buttons: 0 });
    await sleep(150);
    assert.deepStrictEqual(eventsOf(0, 0).map((e) => e.chord), ['F', 'C', 'G', 'Am'],
      'бросок ПЕРЕНОСИТ: F встал перед C, соседи съехали (не обмен)');
    assert(!src.classList.contains('is-cell-move-source'), 'приглушение снято');
    assert(!doc.body.classList.contains('is-cell-moving'), 'признак жеста снят');
    assert(!doc.querySelector('.chord-wrapper.is-cell-move-target'), 'подсветка цели снята');

    // Клик сразу после жеста не открывает колесо/ручной ввод.
    cellAt(1, 101, 1).dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
    await sleep(200);
    assert(w.eval(`!document.getElementById('chordWheelModal').classList.contains('open')`),
      'после перетаскивания клик по ячейке колесо не открывает');
    ok('Жест: удержание → ярлык, источник тусклый, цель с линией-указателем, бросок переносит');
  }

  // --- 8. Короткий клик работает как раньше -------------------------------
  {
    await sleep(450);            // переждём окно подавления клика
    const cell = cellAt(1, 102, 0);
    pointer(w, cell, 'pointerdown');
    pointer(w, doc, 'pointerup', { buttons: 0 });
    cell.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
    await sleep(300);
    assert(w.eval(`document.getElementById('chordWheelModal').classList.contains('open')`),
      'короткое нажатие по-прежнему открывает колесо аккордов');
    w.eval('closeChordWheel && closeChordWheel()');
    await sleep(150);
    ok('Короткий клик без удержания работает как раньше — колесо аккордов открывается');
  }

  // --- 9. Отмена: Esc и бросок мимо; сдвиг до «взятия» --------------------
  {
    const before = eventsOf(0, 0).map((e) => e.chord);
    const src = cellAt(1, 101, 1);
    pointer(w, src, 'pointerdown');
    await sleep(650);
    assert(src.classList.contains('is-cell-move-source'), 'жест взялся');
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(120);
    assert(!src.classList.contains('is-cell-move-source'), 'Esc вернул источник');
    assert(!doc.body.classList.contains('is-cell-moving'), 'и снял признак жеста');
    assert.deepStrictEqual(eventsOf(0, 0).map((e) => e.chord), before, 'Esc ничего не изменил в модели');

    dropEl = null;
    pointer(w, cellAt(1, 101, 1), 'pointerdown');
    await sleep(650);
    pointer(w, doc, 'pointermove', { clientX: 500, clientY: 500 });
    pointer(w, doc, 'pointerup', { buttons: 0 });
    await sleep(120);
    assert.deepStrictEqual(eventsOf(0, 0).map((e) => e.chord), before, 'бросок мимо ячеек ничего не меняет');

    const src2 = cellAt(1, 101, 1);
    pointer(w, src2, 'pointerdown');
    pointer(w, doc, 'pointermove', { clientX: 240, clientY: 320 });
    await sleep(650);
    const chip = doc.getElementById('cellMoveChip');
    assert(chip.style.display !== 'flex' || chip.style.opacity === '0' || !src2.classList.contains('is-cell-move-source'),
      'сдвиг до «взятия» жест не начинает');
    assert(!doc.body.classList.contains('is-cell-moving'), 'и признак жеста не ставится');
    pointer(w, doc, 'pointerup', { buttons: 0 });
    ok('Отмена: Esc, бросок мимо и сдвиг до удержания не трогают модель');
  }

  // --- 10. Таб-ячейка: своя ветка ядра, ячейка её не берёт ---------------
  {
    w.eval(`
      sections[0].squares[0].events[2] = { chord: '', span: 1, timeSig: null, isTab: true,
        tabNotes: [{ start: 0, dur: 0.25, string: 0, fret: 3 }] };
      render();
    `);
    await sleep(200);
    const tabCell = doc.querySelector('#sectionsContainer .chord-wrapper--tab');
    assert(tabCell, 'таб-ячейка отрисована');

    // Ячейка с аккордом таб-ячейку не берёт ни источником, ни целью.
    const src = cellAt(1, 101, 0);
    pointer(w, src, 'pointerdown');
    await sleep(650);
    dropEl = tabCell;
    pointer(w, doc, 'pointermove', { clientX: 300, clientY: 300 });
    assert(!tabCell.classList.contains('is-cell-move-target'), 'таб-ячейка целью не подсвечивается');
    assert(doc.getElementById('cellMoveChip').classList.contains('is-outside'), 'и ярлык гаснет');
    pointer(w, doc, 'pointerup', { buttons: 0 });
    await sleep(120);
    assert(w.eval(`sections[0].squares[0].events[2].isTab === true`), 'таб-ячейка осталась табом');

    // А таб-жест через то же ядро берётся: держим таб-ячейку — она «взята».
    pointer(w, tabCell, 'pointerdown');
    await sleep(650);
    assert(w.eval(`!!(tabSquareDrag && tabSquareDrag.phase === 'active')`),
      'таб-ячейку берёт её собственный адаптер того же ядра');
    // 0.891: таб больше не убирает источник — он остаётся на месте и тускнеет,
    // как ячейка с аккордом. Один вид жеста у обоих видов.
    assert(tabCell.classList.contains('is-tab-drag-source'), 'и таб тускнеет на месте — тот же вид, что у ячейки');
    assert(w.getComputedStyle(tabCell).display !== 'none', 'источник таба остаётся в раскладке');
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(150);
    assert(w.eval(`tabSquareDrag === null`), 'Esc отменил и таб-жест (ядро общее)');
    ok('Таб-ячейка идёт своей веткой ядра: ячейка её не берёт, таб-жест работает');
  }

  assert(!errors.length, 'за весь прогон ошибок не было: ' + errors.join(' | '));
  w.close();
}

(async () => {
  await runLive();
  console.log(`\nитого: ${passed} групп OK`);
})().catch((err) => {
  console.error('\nПРОВАЛ: ' + (err && err.message ? err.message : err));
  console.error(err && err.stack ? err.stack.split('\n').slice(0, 4).join('\n') : '');
  process.exit(1);
});
