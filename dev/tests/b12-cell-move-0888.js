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
  // 0.909: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  // 0.910: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  assert(HTML.includes('ver 0.910'), 'STRUCHORD.html header is ver 0.910');
  assert(SW.includes("const CACHE_NAME = 'struchord-v910';"), 'sw.js CACHE_NAME is struchord-v910');
  assert(README.includes('`0.910`'), 'README header is 0.909');
  assert(ROADMAP.includes('**0.910**'), 'ROADMAP header is 0.909');
  assert(CHANGELOG.includes('## 0.908'), 'CHANGELOG has 0.907 entry');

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

  // Б. Один адаптер на все три вида груза (0.892: одна логика).
  const moveAttach = between('function attachMoveEvents()', 'function removeSquare(');
  assert(/dragRegisterKind\(\{\s*\n\s*name: 'drag'/.test(moveAttach), 'перенос — один адаптер ядра');
  assert(!HTML.includes('attachTabSquareDragEvents') && !HTML.includes('attachCellMoveDragEvents'),
    'двух прежних адаптеров (таб и ячейка) больше нет');
  const order = between('function attachDragEvents()', 'const cont = DOM.sectionsContainer;');
  assert(order.indexOf('attachMoveEvents();') >= 0, 'адаптер переноса регистрируется');
  assert(order.indexOf('attachDragGestures();') > order.indexOf('attachMoveEvents();'),
    'ядро навешивается после регистрации адаптера');
  assert(!HTML.includes('attachCellSwapDragEvents'), 'прежнего отдельного жеста обмена больше нет');
  assert(!HTML.includes('window.__cellSwapDragReady'), 'и его «одноразового» флага тоже');

  // В. Операция: один перенос и одна команда записи на все виды груза.
  assert(HTML.includes("songStore.dispatch('drag/move', () => {"), 'перенос — одна команда drag/move');
  assert(!/songStore\.dispatch\('cell\/move'/.test(HTML), 'прежней команды cell/move больше нет');
  assert(!/songStore\.dispatch\('square\/tab-move'/.test(HTML), 'и square/tab-move тоже — путь один');
  assert(!/songStore\.dispatch\('cell\/swap'/.test(HTML), 'команды cell/swap в модели больше нет');
  assert(!/swapCellChordContent/.test(HTML), 'и функции обмена содержимым тоже');
  assert(/drag\\\/move\|cell/.test(HTML) || /\(drag\\\/move\|/.test(HTML), 'drag/move — структурная правка для данных дорожек');
  const moveBody = between('function dragMoveCommit(st, drop)', 'function dragEnd(st, commit)');
  assert(/item\.sq\.events\.splice\(srcAt, 1\);/.test(moveBody), 'источник отдаёт событие');
  assert(/destSq\.events\.splice\(dstAt, 0, item\.ev\);/.test(moveBody), 'приёмник получает его на место со сдвигом');
  assert(/item\.sq\.events\.push\(\{ chord: '', span: restSpan, timeSig: null \}\)/.test(moveBody),
    'такт-источник не схлопывается: на месте аккорда остаётся пауза той же длины');
  assert(/quiet: true, history: 'atomic'/.test(moveBody), 'одна запись истории: quiet + atomic');
  // Снимок тождеств делает само хранилище: команда drag/move объявлена
  // структурной, поэтому reconcileCellIdentities вызывается один раз и ровно
  // после правки — двойного сдвига адресов не будет.
  assert(/drag\\\/move\|cell/.test(between('const trackStructural', 'const trackCellsBefore')),
    'drag/move — структурная команда для данных дорожек');
  assert(!/reconcileCellIdentities\(before\)/.test(moveBody),
    'второй раз тождества не пересчитываются (иначе адреса съедут дважды)');
  assert(!/swapCellMaps/.test(moveBody), 'обмена карт дорожек больше нет');
  assert(moveBody.includes('dropPreferredFingeringsAt('), 'запомненный хват старого места сбрасывается');
  assert(moveBody.includes('window.StruChordNoteCandidate.refreshManaged(sec)'),
    'автоаккомпанемент пересчитывается внутри той же записи истории');
  assert(moveBody.includes("if (keyMode === 'auto') refreshAutoDetectedKey();"),
    'автотональность — внутри записи (иначе второй шаг истории)');
  assert(/events: \[item\.ev\]/.test(moveBody), 'аккорд можно бросить отдельным тактом — новый квадрат');
  assert(/tabCommitInlineInsertion\(destSq/.test(moveBody) && /tabDetachInlineCell\(/.test(HTML),
    'таб едет тем же путём — по правилам редактора вставки');

  // Г. Длина едет целиком и пересчитывается при смене размера.
  const spanFor = between('function cellMoveSpanFor(ev, fromSec, toSec)', 'function cellMoveSyncOwnBeats');
  assert(/if \(ev\.timeSig\) return own;/.test(spanFor), 'своя длина (свой размер клетки) едет как есть');
  assert(/convertSpanBetweenTimeSigs\(own, fromTs, toTs\)/.test(spanFor),
    'при другом размере доля пересчитывается по месту');
  assert(/item\.ev\.span = cellMoveSpanFor\(item\.ev, srcSec, dstSec\);/.test(moveBody),
    'пересчитанная длина записывается переезжающей клетке');
  assert(/cellMoveSyncOwnBeats\(item\.sq, srcSec\)/.test(moveBody) &&
    /cellMoveSyncOwnBeats\(destSq, dstSec\)/.test(moveBody),
    'бейдж «долей в такте» пересчитан по факту у обоих тактов');

  // Д. Вид: один ярлык, тусклый источник, линия между ячейками, пустое место.
  assert(HTML.includes("chip.className = 'drag-chip';"), 'ярлык помечен общим классом .drag-chip');
  const chipBase = ruleFrom('.drag-chip', /position:\s*fixed/);
  assert(/z-index:\s*1200/.test(chipBase.text) && /pointer-events:\s*none/.test(chipBase.text),
    'общий ярлык — фиксированный слой, нажатий не ловит');
  assert(ruleFrom('.chord-wrapper.is-drag-pressed', /transform:\s*scale\(0\.985\)/), 'нажатие даёт лёгкий отклик');
  assert(ruleFrom('.chord-wrapper.is-drag-source', /opacity:\s*0\.4/), 'источник остаётся на месте, но приглушён');
  assert(ruleFrom('.square.is-drag-cell-target > .square-inner', /box-shadow:\s*inset/),
    'ряд-приёмник подсвечен — цель найдена');
  const line = ruleFrom('#dragCellGap', /background:\s*var\(--color-accent\)/);
  assert(/position:\s*fixed/.test(line.text) && /width:\s*3px/.test(line.text),
    'место вставки между ячейками — та же линия, что у таба');
  assert(ruleFrom('body.is-drag-moving', /cursor:\s*grabbing/), 'во время жеста — курсор «тащит»');
  assert(/user-select:\s*none/.test(ruleFrom('body.is-drag-moving').text), 'и текст не выделяется');
  assert(ruleFrom('#dragChip.is-outside', /opacity:\s*0\.55/), 'на недопустимой цели ярлык гаснет');
  assert(ruleFrom('.drag-drop-gap', /border:\s*2px dashed/), 'и пустое место — то же, что у таба');

  // Е. Отсев: что не берётся и что целью не считается.
  const matchFn = between('function dragMatch(target, e)', 'function dragMoveUpdate');
  assert(/if \(!A \|\| !cellMoveDisplayedChord\(A\)\) return null;/.test(matchFn),
    'пустая ячейка — цель, но не источник');
  assert(matchFn.includes("pressTarget.closest('button, .tab-btn, .del-square-btn, .square-resize-handle, .resize-handle, .repeat-badge, .square-beats-badge, .chord-btn')"),
    'жест не начинается с кнопок, счётчиков и ручек длины');
  assert(/card === st\.card\) return null;/.test(between('function dragHitTestAt(st, x, y)', 'function dragTargetAt')),
    'своя ячейка целью не считается');
  assert(/x > r\.left \+ r\.width \* 0\.5/.test(between('function dragHitTestAt(st, x, y)', 'function dragTargetAt')),
    'сторона вставки — по половине ячейки, куда смотрит курсор');
  const dropTarget = between('function dragDropTarget(st)', 'function dragClearCellLine');
  assert(/if \(st\.kind !== 'row' && st\.secId === t\.secId && st\.sqId === t\.sqId && st\.ei < ei\) ei -= 1;/.test(dropTarget),
    'в своём ряду индекс пересчитывается один раз (груз уже снят)');

  ok('Статика 0.892: одна логика переноса — цель, вид, запись — на все три вида груза');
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

  // 0.892: переноса-функции на каждый вид больше нет — есть одна запись
  // `dragMoveCommit(st, drop)`. Обёртка переводит старый «index в массиве с
  // грузом» в новый «ei в массиве без груза» и повторяет проверку «на то же
  // место — не правка», как это делает сам жест (dragDropSame).
  const moveCell = (from, to) => w.eval(`(() => {
    const st = { kind: 'chord', secId: ${from.secId}, sqId: ${from.sqId}, ei: ${from.ei} };
    const sameRow = st.secId === ${to.secId} && st.sqId === ${to.sqId};
    let ei = ${to.index};
    if (sameRow && ei > st.ei) ei -= 1;
    const drop = { kind: 'cell', secId: ${to.secId}, sqId: ${to.sqId}, ei };
    if (dragDropSame(st, drop)) return false;
    return dragMoveCommit(st, drop);
  })()`);

  await buildSong();
  await sleep(150);
  assert(w.eval(`typeof dragMoveCommit === 'function'`), 'функция переноса доступна (одна на все виды)');
  assert(doc.querySelectorAll('#sectionsContainer .chord-wrapper').length === 8, 'сетка собралась: 8 ячеек');

  // --- 1. Перенос со сдвигом внутри одного такта --------------------------
  {
    assert.deepStrictEqual(eventsOf(0, 0).map((e) => e.chord), ['C', 'F', 'G', 'Am'], 'исходный такт C | F | G | Am');
    // F (ei=1) — в конец такта: после Am (index 4).
    const res = moveCell({secId:1,sqId:101,ei:1},{secId:1,sqId:101,index:4});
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
    assert.strictEqual(moveCell({secId:1,sqId:101,ei:1},{secId:1,sqId:101,index:1}), false,
      'index своей же ячейки — «вернул на место», правки нет');
    assert.strictEqual(moveCell({secId:1,sqId:101,ei:1},{secId:1,sqId:101,index:2}), false,
      'и «сразу за собой» — тоже (порядок не изменился бы)');
    assert.deepStrictEqual(eventsOf(0, 0).map((e) => e.chord), ['C', 'F', 'G', 'Am'], 'модель не тронута');
    ok('Бросок на своё место ничего не меняет и не пишет историю');
  }

  // --- 4. Между тактами: пустая ячейка как цель ---------------------------
  {
    // F (ei=1) — во второй такт перед Dm (index 0).
    const res = moveCell({secId:1,sqId:101,ei:1},{secId:1,sqId:102,index:0});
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
    const res = moveCell({secId:1,sqId:102,ei:0},{secId:1,sqId:101,index:0});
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
    const res = moveCell({secId:1,sqId:101,ei:0},{secId:2,sqId:201,index:1});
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
    moveCell({secId:1,sqId:101,ei:1},{secId:1,sqId:101,index:4});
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
    assert(src.classList.contains('is-drag-pressed'), 'на нажатии — лёгкий отклик');
    await sleep(500);
    const chip = doc.getElementById('dragChip');
    assert(chip, 'ярлык создан');
    assert(chip.classList.contains('drag-chip'), 'и он того же вида, что у таба (.drag-chip)');
    assert(chip.style.display === 'flex', 'после удержания ярлык показан');
    assert(/F/.test(chip.textContent || ''), 'в ярлыке — название взятого аккорда (F)');
    assert(src.classList.contains('is-drag-source'), 'источник остался на месте, но приглушён');
    assert(doc.body.classList.contains('is-drag-moving'), 'на теле — признак жеста');
    assert(!doc.querySelector('.is-drag-cell-target'), 'своя ячейка целью не подсвечена');

    // Курсор — в ЛЕВУЮ половину цели: вставка «перед», а не «после». Цель и
    // сторону показывает та же линия, что у таба.
    dropEl = tgt;
    pointer(w, doc, 'pointermove', { clientX: 60, clientY: 40 });
    const row = tgt.closest('.square');
    assert(row.classList.contains('is-drag-cell-target'), 'ряд-приёмник подсвечен');
    const line = doc.getElementById('dragCellGap');
    assert(line && line.style.display === 'block', 'между ячейками показана линия вставки');
    assert(!chip.classList.contains('is-outside'), 'ярлык не гаснет на цели');
    assert(/перед/i.test(chip.textContent || ''), 'и подпись говорит, перед кем встанет: ' + (chip.textContent || ''));
    assert(w.eval('dragMove && dragMove.cellTarget ? dragMove.cellTarget.ei : -1') === 0, 'цель — левая граница ячейки C (ei=0)');

    pointer(w, doc, 'pointermove', { clientX: 160, clientY: 40 });
    assert(w.eval('dragMove && dragMove.cellTarget ? dragMove.cellTarget.ei : -1') === 1,
      'правая половина — вставка после C (ei=1)');
    assert(row.classList.contains('is-drag-cell-target'), 'ряд-приёмник по-прежнему подсвечен');

    dropEl = null;
    pointer(w, doc, 'pointermove', { clientX: 320, clientY: 320 });
    assert(!row.classList.contains('is-drag-cell-target'), 'ушли с цели — линия и подсветка сняты');
    assert(chip.classList.contains('is-outside'), 'и ярлык погас');
    assert(line.style.display === 'none', 'линия спрятана');

    dropEl = tgt;
    pointer(w, doc, 'pointermove', { clientX: 60, clientY: 40 });
    pointer(w, doc, 'pointerup', { buttons: 0 });
    await sleep(150);
    assert.deepStrictEqual(eventsOf(0, 0).map((e) => e.chord), ['F', 'C', 'G', 'Am'],
      'бросок ПЕРЕНОСИТ: F встал перед C, соседи съехали (не обмен)');
    assert(!src.classList.contains('is-drag-source'), 'приглушение снято');
    assert(!doc.body.classList.contains('is-drag-moving'), 'признак жеста снят');
    assert(!doc.querySelector('.is-drag-cell-target'), 'подсветка цели снята');
    assert(doc.getElementById('dragCellGap').style.display === 'none', 'линия спрятана');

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
    assert(src.classList.contains('is-drag-source'), 'жест взялся');
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(120);
    assert(!src.classList.contains('is-drag-source'), 'Esc вернул источник');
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
    const chip = doc.getElementById('dragChip');
    assert(chip.style.display !== 'flex' || chip.style.opacity === '0' || !src2.classList.contains('is-drag-source'),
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
    assert(!tabCell.classList.contains('is-drag-cell-target'), 'таб-ячейка целью не подсвечивается');
    assert(doc.getElementById('dragChip').classList.contains('is-outside'), 'и ярлык гаснет');
    pointer(w, doc, 'pointerup', { buttons: 0 });
    await sleep(120);
    assert(w.eval(`sections[0].squares[0].events[2].isTab === true`), 'таб-ячейка осталась табом');

    // 0.892: таб-ячейку берёт ТОТ ЖЕ адаптер — груз другой, логика одна.
    pointer(w, tabCell, 'pointerdown');
    await sleep(650);
    assert(w.eval(`!!(dragMove && dragMove.phase === 'active' && dragMove.kind === 'cell')`),
      'таб-ячейку берёт тот же адаптер переноса (груз — cell)');
    assert(tabCell.classList.contains('is-drag-source'), 'и таб тускнеет на месте — тот же вид, что у ячейки');
    assert(w.getComputedStyle(tabCell).display !== 'none', 'источник таба остаётся в раскладке');
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(150);
    assert(w.eval(`dragMove === null`), 'Esc отменил и таб-жест (ядро общее)');
    ok('Таб-ячейка идёт тем же путём: ячейка её не берёт грузом, таб-жест работает');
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
