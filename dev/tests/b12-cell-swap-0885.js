#!/usr/bin/env node
'use strict';
// 0.885 · перетаскивание ЛЮБОЙ ячейки с аккордом — ОБМЕН СОДЕРЖИМЫМ.
//
// Задача владельца (этап 1 — перестановка местами): взял ячейку удержанием
// ~0.5 с, бросил на другую ячейку с аккордом (или на пустую) — ячейки
// поменялись содержимым. На месте остаются формат места (span, timeSig),
// порядок ячеек и ритм (свой бой/перебор); переезжают имя аккорда, его
// аппликатура и данные дорожек по ключу «секция:квадрат:ячейка».
//
// Прогон держит три вещи:
//   1) МОДЕЛЬ: обмен, а не перенос. Длины/порядок/ритм на месте, данные
//      дорожек (chords/voicings/guitarShapes/…) едут вместе с аккордом.
//   2) ИСТОРИЯ: одна атомарная запись 'cell/swap' — undo/redo возвращает и
//      аккорды, и данные дорожек.
//   3) ЖЕСТ: удержание → «взятие» (чип, приглушённый источник, подсветка
//      цели), бросок → обмен, Esc/мимо → отмена без правки, короткий клик
//      по-прежнему открывает колесо, а клик после жеста — нет.
//
// Запуск: node dev/tests/b12-cell-swap-0885.js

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

// --- helpers для CSS: ищем правило по началу селектора (jsdom не ранжирует
// каскад, поэтому проверяем сами правила и адресацию классом) --------------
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

// =====================================================================
// 1. Статика: версия, вид, константы, контракт модели
// =====================================================================
{
  assert(HTML.includes('ver 0.885'), 'STRUCHORD.html header is ver 0.885');
  assert(SW.includes("const CACHE_NAME = 'struchord-v885';"), 'sw.js CACHE_NAME is struchord-v885');
  assert(README.includes('`0.885`'), 'README header is 0.885');
  assert(ROADMAP.includes('**0.885**'), 'ROADMAP header is 0.885');
  assert(CHANGELOG.includes('## 0.885'), 'CHANGELOG has 0.885 entry');

  // А. Жест: те же пороги, что у таба (0.695), — владелец просил «как у таба».
  assert(/const CELL_SWAP_HOLD_MS = 500;/.test(HTML), 'удержание до «взятия» — 500 мс');
  assert(/const CELL_SWAP_PRESS_MS = 110;/.test(HTML), 'лёгкий отклик на нажатие — 110 мс');
  assert(/const CELL_SWAP_CANCEL_PX = 10;/.test(HTML), 'сдвиг > 10 px до «взятия» отменяет жест');
  assert(HTML.includes('attachCellSwapDragEvents();'), 'жест навешивается один раз на страницу');
  assert(/attachTabSquareDragEvents\(\);\s*\n\s*\/\/ 0\.885: жест обмена содержимым ячеек с аккордом/.test(HTML),
    'ставится рядом с таб-жестом в attachDragEvents');

  // Б. Что переезжает на самой ячейке.
  assert(/const CELL_SWAP_EVENT_FIELDS = \['chord', 'fingering', 'fingeringTuning', 'barreOff', 'fingers', 'notes'\];/.test(HTML),
    'переезжают имя аккорда и вся его аппликатура (форма, строй, баррэ, пальцы) + записанные ноты');
  assert(!/CELL_SWAP_EVENT_FIELDS[^\n]*'span'/.test(HTML) && !/CELL_SWAP_EVENT_FIELDS[^\n]*'timeSig'/.test(HTML),
    'span и timeSig в обмен не входят — формат места остаётся');
  assert(!/CELL_SWAP_EVENT_FIELDS[^\n]*'strumPattern'/.test(HTML),
    'свой бой (strumPattern) остаётся на месте — ритм не переезжает');

  // В. Данные дорожек: обмен идёт командой модуля (state() отдаёт клон).
  assert(HTML.includes("var CELL_SWAP_FIELDS = ['chords','voicings','guitarShapes','guitarShapeHistory','recordedNotes'];"),
    'в дорожках местами меняются chords/voicings/guitarShapes/guitarShapeHistory/recordedNotes');
  assert(!/CELL_SWAP_FIELDS = \[[^\]]*'patterns'/.test(HTML),
    'patterns (ссылки на свой ритм) в обмен не входят — они позиционные');
  assert(HTML.includes('swapCellMaps:swapCellMaps'), 'модуль дорожек отдаёт swapCellMaps наружу');
  assert(/if \(T && typeof T\.swapCellMaps === 'function'\) T\.swapCellMaps\(keyA, keyB\);/.test(HTML),
    'обмен ячеек зовёт именно её, а не правит снимок state() снаружи');

  // Г. История: одна атомарная запись 'cell/swap'.
  assert(HTML.includes("songStore.dispatch('cell/swap', () => {"), 'обмен — одна команда cell/swap');
  assert((HTML.match(/'cell\/swap'/g) || []).length === 1, 'команда ровно одна на всю правку');
  assert(/\}, \{ quiet: true, history: 'atomic' \}\);/.test(HTML.slice(HTML.indexOf("songStore.dispatch('cell/swap'") - 200, HTML.indexOf("songStore.dispatch('cell/swap'") + 4000)),
    'внутри неё — quiet + history: atomic (один шаг отмены)');
  assert(HTML.includes('dropPreferredFingeringsAt(A.secId, A.sqId, A.ei)'),
    'запомненный хват на обоих местах сбрасывается: он был привязан к прежнему аккорду');
  assert(HTML.includes('window.StruChordNoteCandidate.refreshManaged(sec)'),
    'автоаккомпанемент (notes-v1) пересчитывается внутри той же записи истории');

  // Д. Побочные эффекты на месте.
  assert(HTML.includes("if (keyMode === 'auto') refreshAutoDetectedKey();"),
    'автотональность пересчитывается после обмена');
  assert(HTML.includes('syncEventChordDom(sec, sq, ei)'), 'перерисовка — точечная, по затронутым ячейкам');
  assert(HTML.includes('if (!synced && !rerenderSquareInnerDom(sec, sq)) requestRender();'),
    'если точечно не вышло — квадрат, и только потом весь документ');
  assert(HTML.includes('syncAllSectionHeadersDom();') && HTML.includes('updateCellsDegrees();'),
    'при смене тональности — подписи ступеней и шапки секций');

  // Е. Отсев целей и источников.
  assert(HTML.includes("if (card.classList.contains('chord-wrapper--tab') || card.closest('.square--tab')) return null;"),
    'таб-ячейка и таб-квадрат — не цель обмена');
  assert(HTML.includes("if (card.classList.contains('chord-wrapper--tab') || card.closest('.square--tab')) return;"),
    'и не источник: пресс по таб-ячейке уходит прежнему жесту 0.695');
  assert(/if \(!A \|\| !cellSwapDisplayedChord\(A\)\) return;\s+\/\/ пустая ячейка — не источник/.test(HTML),
    'пустая ячейка — цель, но не источник');
  assert(HTML.includes("t.closest('button, .tab-btn, .del-square-btn, .square-resize-handle, .resize-handle, .repeat-badge, .square-beats-badge, .chord-btn')"),
    'жест не начинается с кнопок, стрелок боя, меню ритма и ручек длины');
  assert(HTML.includes("body.classList.contains('is-resizing')") &&
    HTML.includes("body.classList.contains('is-section-dragging')") &&
    HTML.includes("body.classList.contains('is-tab-dragging')"),
    'во время изменения длины, перетаскивания секции и таба жест выключен');
  assert(HTML.includes("playbackState.isPlaying"), 'и во время воспроизведения');

  // Ж. Вид: чип, источник, цель, тело.
  const chip = ruleFrom('#cellSwapChip');
  assert(/position:\s*fixed/.test(chip.text) && /pointer-events:\s*none/.test(chip.text),
    'чип — фиксированный слой, нажатий не ловит');
  assert(/z-index:\s*1200/.test(chip.text), 'чип над сеткой');
  assert(ruleFrom('.chord-wrapper.is-cell-swap-pressed', /transform:\s*scale\(0\.985\)/), 'нажатие даёт лёгкий отклик');
  assert(ruleFrom('.chord-wrapper.is-cell-swap-source', /opacity:\s*0\.4/), 'источник остаётся на месте, но приглушён');
  assert(ruleFrom('.chord-wrapper.is-cell-swap-target', /inset 0 0 0 0\.1875rem rgba\(var\(--color-accent-rgb\)/),
    'цель подсвечена рамкой внутри ячейки');
  assert(ruleFrom('body.is-cell-swapping', /cursor:\s*grabbing/), 'во время жеста — курсор «тащит», выделение текста выключено');
  assert(/user-select:\s*none/.test(ruleFrom('body.is-cell-swapping').text), 'и текст не выделяется');
  assert(ruleFrom('#cellSwapChip.is-outside', /opacity:\s*0\.55/), 'на недопустимой цели чип гаснет');

  // З. Прежние жесты не тронуты.
  assert(HTML.includes('const TAB_DRAG_HOLD_MS = 500;') && HTML.includes('const TAB_DRAG_CANCEL_PX = 10;'),
    'таб-жест 0.695 остался прежним');
  assert(HTML.includes("songStore.dispatch('square/tab-move'"), 'перенос таб-вставки не переписан');
  assert(HTML.includes("const EDGE = 56, MAX = 16;"), 'автопрокрутка у кромок — тот же приём, что у таба');
  assert(HTML.includes("if (cellSwapDrag && cellSwapDrag.phase === 'active' && e.cancelable) e.preventDefault();"),
    'на телефоне прокрутка гасится только после «взятия»');
  assert(HTML.includes('if (e.key === \'Escape\' && cellSwapDrag && cellSwapDrag.phase === \'active\') endCellSwapDrag(false);'),
    'Esc отменяет жест без правки');
  ok('Статика 0.885: обмен содержимым, одна запись истории, таб-жест и ритм не тронуты');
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

  // Две секции: у второй свой размер (6/8) — обмен между секциями.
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
  const chordsOf = (secIdx) => JSON.parse(w.eval(`JSON.stringify(sections[${secIdx}].squares.map(sq => sq.events.map(e => ({ chord: e.chord, span: e.span }))))`));
  const flatChords = () => chordsOf(0).concat(chordsOf(1)).map((sq) => sq.map((e) => e.chord));
  const cellSel = (sec, sq, ei) => `#sectionsContainer .chord-wrapper[data-sec="${sec}"][data-square="${sq}"][data-ei="${ei}"]`;
  const cellAt = (sec, sq, ei) => doc.querySelector(cellSel(sec, sq, ei));
  const inputValueAt = (sec, sq, ei) => {
    const card = cellAt(sec, sq, ei);
    const inp = card && card.querySelector('.chord-input');
    return inp ? inp.value : undefined;
  };

  await buildSong();
  await sleep(150);
  assert(w.eval(`typeof swapCellChordContent === 'function'`), 'функция обмена доступна');
  assert(doc.querySelectorAll('#sectionsContainer .chord-wrapper').length === 8, 'сетка собралась: 8 ячеек');

  // --- 1. Обмен в одном такте: F ↔ Am -------------------------------------
  {
    const before = chordsOf(0)[0].map((e) => e.chord);
    assert.deepStrictEqual(before, ['C', 'F', 'G', 'Am'], 'исходный такт C | F | G | Am');
    const res = w.eval('swapCellChordContent({secId:1,sqId:101,ei:1},{secId:1,sqId:101,ei:3})');
    assert(res === true, 'обмен выполнен');
    const after = chordsOf(0)[0];
    assert.deepStrictEqual(after.map((e) => e.chord), ['C', 'Am', 'G', 'F'], 'стало C | Am | G | F');
    assert.deepStrictEqual(after.map((e) => e.span), [2, 2, 1, 1], 'длины ячеек остались на местах');
    assert.strictEqual(w.eval(`sections[0].squares[0].events[1].fingering || ''`), '',
      'аппликатура F переехала вместе с аккордом (в клетке Am её нет)');
    assert.strictEqual(w.eval(`sections[0].squares[0].events[3].fingering`), '1,3,3,2,1,1',
      'а форма F теперь стоит в клетке, куда приехал F');
    await sleep(120);
    assert.strictEqual(inputValueAt(1, 101, 1), 'Am', 'DOM первой ячейки обновился');
    assert.strictEqual(inputValueAt(1, 101, 3), 'F', 'DOM второй ячейки обновился');
    assert(!doc.querySelector('.chord-wrapper.is-cell-swap-source'), 'после жеста подсветок не осталось');
    ok('Обмен в такте: F ↔ Am, длины, порядок и аппликатура — по местам');
  }

  // --- 2. История: одна запись, undo/redo целиком ---------------------------
  {
    w.eval('undoEdit()');
    await sleep(120);
    assert.deepStrictEqual(chordsOf(0)[0].map((e) => e.chord), ['C', 'F', 'G', 'Am'],
      'Ctrl+Z одним шагом вернул исходный такт');
    w.eval('redoEdit()');
    await sleep(120);
    assert.deepStrictEqual(chordsOf(0)[0].map((e) => e.chord), ['C', 'Am', 'G', 'F'],
      'Ctrl+Y вернул обмен');
    ok('История: один шаг отмены и один шаг возврата на всю операцию');
  }

  // --- 3. Пустая ячейка как цель -----------------------------------------
  {
    const res = w.eval('swapCellChordContent({secId:1,sqId:101,ei:1},{secId:1,sqId:102,ei:1})');
    assert(res === true, 'обмен с пустой ячейкой выполнен');
    assert.deepStrictEqual(chordsOf(0)[1].map((e) => e.chord), ['Dm', 'Am'], 'пустая ячейка стала Am');
    assert.strictEqual(chordsOf(0)[0][1].chord, '', 'источник опустел');
    assert.strictEqual(chordsOf(0)[0][1].span, 2, 'длина источника не изменилась');
    assert.strictEqual(chordsOf(0)[1][1].span, 2, 'длина пустой ячейки тоже');
    w.eval('undoEdit()');
    await sleep(120);
    assert.deepStrictEqual(chordsOf(0)[1].map((e) => e.chord), ['Dm', ''], 'отмена вернула пустую ячейку');
    ok('Пустая ячейка — допустимая цель: аккорд переезжает, источник пустеет, длины целы');
  }

  // --- 4. Между тактами и секциями (свой размер у второй) -----------------
  {
    const res = w.eval('swapCellChordContent({secId:1,sqId:101,ei:0},{secId:2,sqId:201,ei:1})');
    assert(res === true, 'обмен между секциями выполнен');
    assert.strictEqual(chordsOf(0)[0][0].chord, 'Bm', 'в первой секции C сменился на Bm');
    assert.strictEqual(chordsOf(1)[0][1].chord, 'C', 'во второй секции Bm сменился на C');
    assert.strictEqual(chordsOf(0)[0][0].span, 2, 'длина в 4/4 осталась 2');
    assert.strictEqual(chordsOf(1)[0][1].span, 3, 'длина в 6/8 осталась 3');
    assert.strictEqual(w.eval(`sections[1].timeSig`), '6/8', 'размер второй секции не тронут');
    w.eval('undoEdit()');
    await sleep(120);
    assert.strictEqual(chordsOf(0)[0][0].chord, 'C', 'отмена вернула C на место');
    assert.strictEqual(chordsOf(1)[0][1].chord, 'Bm', 'и Bm во второй секции');
    ok('Обмен между тактами и секциями: размеры и длины у каждого места свои');
  }

  // --- 5. Данные дорожек: аккорд и его данные едут вместе, ритм — нет -----
  {
    // Главная дорожка — гитара (её аккорды живут в ev.chord), вторая — клавиши
    // (её аккорды и обращения живут в картах по ключу «секция:квадрат:ячейка»).
    const keysId = w.eval(`(function(){
      const T = window.StruChordTracks;
      T.addTrack('guitar', false);
      const id = T.addTrack('keys', false);
      T.setActive(id);
      return id;
    })()`);
    await sleep(120);
    // Явные аккорды дорожки на двух клетках (у главной это ev.chord, здесь — карта).
    w.eval(`
      (function(){
        const T = window.StruChordTracks, id = ${keysId};
        T.setTrackChord(id, '1:101:1', 'Fmaj7');
        T.setTrackChord(id, '1:101:3', 'Am7');
        T.setVoicing(id, '1:101:1', 2);
        T.setVoicing(id, '1:101:3', 5);
        T.setPattern(id, '1:101:1', { mode: 'down', subdivision: 1, steps: [1, 0, 1, 0] });
        T.setPattern(id, '1:101:3', { mode: 'up', subdivision: 1, steps: [0, 1, 0, 1] });
      })();
    `);
    const trackSnap = () => JSON.parse(w.eval(`(function(){
      const t = window.StruChordTracks.track(${keysId});
      return JSON.stringify({ chords: t.chords, voicings: t.voicings, patterns: t.patterns, shapes: t.guitarShapes || {} });
    })()`));
    const before = trackSnap();
    assert.strictEqual(before.chords['1:101:1'], 'Fmaj7', 'у дорожки на первой клетке Fmaj7');
    assert.strictEqual(before.chords['1:101:3'], 'Am7', 'на второй — Am7');
    assert.strictEqual(before.patterns['1:101:1'].mode, 'down', 'свой ритм первой клетки записан');

    w.eval('swapCellChordContent({secId:1,sqId:101,ei:1},{secId:1,sqId:101,ei:3})');
    await sleep(120);
    const after = trackSnap();
    assert.strictEqual(after.chords['1:101:1'], 'Am7', 'аккорд дорожки переехал в первую клетку');
    assert.strictEqual(after.chords['1:101:3'], 'Fmaj7', 'и наоборот');
    assert.strictEqual(after.voicings['1:101:1'], 5, 'обращение (voicing) поехало вместе с аккордом');
    assert.strictEqual(after.voicings['1:101:3'], 2, 'и встречное — тоже');
    assert.strictEqual(after.patterns['1:101:1'].mode, 'down', 'свой ритм первой клетки ОСТАЛСЯ на месте');
    assert.strictEqual(after.patterns['1:101:3'].mode, 'up', 'и у второй — тоже');

    // История возвращает и данные дорожек, а не только аккорды.
    w.eval('undoEdit()');
    await sleep(150);
    const back = JSON.parse(w.eval(`(function(){
      const T = window.StruChordTracks, st = T.state();
      const t = T.track(st.activeTrackId) || T.track(${keysId});
      return JSON.stringify({ found: !!t, chords: t ? t.chords : null, voicings: t ? t.voicings : null, patterns: t ? t.patterns : null });
    })()`));
    if (back.found) {
      assert.strictEqual(back.chords['1:101:1'], 'Fmaj7', 'отмена вернула аккорд дорожки на место');
      assert.strictEqual(back.voicings['1:101:1'], 2, 'и её обращение');
      assert.strictEqual(back.patterns['1:101:1'].mode, 'down', 'ритм отмена не сдвинула (он и не ездил)');
    }
    ok('Данные дорожек: аккорды и обращения едут вместе, свой ритм остаётся; отмена возвращает всё');
  }

  // --- 6. Жест: удержание → чип и подсветка → бросок ----------------------
  {
    await buildSong();
    await sleep(150);
    const src = cellAt(1, 101, 1);   // F
    const tgt = cellAt(1, 101, 3);   // Am
    assert(src && tgt, 'ячейки для жеста на месте');

    pointer(w, src, 'pointerdown');
    await sleep(160);
    assert(src.classList.contains('is-cell-swap-pressed'), 'на нажатии — лёгкий отклик');
    await sleep(500);
    const chip = doc.getElementById('cellSwapChip');
    assert(chip, 'чип создан');
    assert(chip.style.display === 'flex', 'после удержания чип показан');
    assert(/F/.test(chip.textContent || ''), 'в чипе — название взятого аккорда (F)');
    assert(src.classList.contains('is-cell-swap-source'), 'источник остался на месте, но приглушён');
    assert(doc.body.classList.contains('is-cell-swapping'), 'на теле — признак жеста');
    assert(!doc.querySelector('.chord-wrapper.is-cell-swap-target'), 'своя ячейка целью не подсвечена');

    dropEl = tgt;
    pointer(w, doc, 'pointermove', { clientX: 300, clientY: 300 });
    assert(tgt.classList.contains('is-cell-swap-target'), 'цель под курсором подсвечена');
    assert(!chip.classList.contains('is-outside'), 'и чип не гаснет');

    dropEl = null;
    pointer(w, doc, 'pointermove', { clientX: 320, clientY: 320 });
    assert(!tgt.classList.contains('is-cell-swap-target'), 'ушли с цели — подсветка снята');
    assert(chip.classList.contains('is-outside'), 'и чип погас');

    dropEl = tgt;
    pointer(w, doc, 'pointermove', { clientX: 300, clientY: 300 });
    pointer(w, doc, 'pointerup', { buttons: 0 });
    await sleep(150);
    assert.deepStrictEqual(chordsOf(0)[0].map((e) => e.chord), ['C', 'Am', 'G', 'F'], 'бросок на ячейку обменял аккорды');
    assert(!src.classList.contains('is-cell-swap-source'), 'приглушение снято');
    assert(!doc.body.classList.contains('is-cell-swapping'), 'признак жеста снят');

    // Клик сразу после жеста не открывает колесо/ручной ввод.
    tgt.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
    await sleep(200);
    assert(w.eval(`!document.getElementById('chordWheelModal').classList.contains('open')`),
      'после перетаскивания клик по ячейке колесо не открывает');
    ok('Жест: удержание → чип, источник приглушён, цель подсвечена, бросок обменял, клик подавлен');
  }

  // --- 7. Короткий клик работает как раньше -------------------------------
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

  // --- 8. Отмена: Esc и бросок мимо ничего не меняют ----------------------
  {
    const before = chordsOf(0)[0].map((e) => e.chord);
    const src = cellAt(1, 101, 1);
    pointer(w, src, 'pointerdown');
    await sleep(650);
    assert(src.classList.contains('is-cell-swap-source'), 'жест взялся');
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(120);
    assert(!src.classList.contains('is-cell-swap-source'), 'Esc вернул источник');
    assert(!doc.body.classList.contains('is-cell-swapping'), 'и снял признак жеста');
    assert.deepStrictEqual(chordsOf(0)[0].map((e) => e.chord), before, 'Esc ничего не изменил в модели');

    dropEl = null;
    pointer(w, cellAt(1, 101, 1), 'pointerdown');
    await sleep(650);
    pointer(w, doc, 'pointermove', { clientX: 500, clientY: 500 });
    pointer(w, doc, 'pointerup', { buttons: 0 });
    await sleep(120);
    assert.deepStrictEqual(chordsOf(0)[0].map((e) => e.chord), before, 'бросок мимо ячеек ничего не меняет');
    ok('Отмена: Esc и бросок мимо возвращают ярлык и не трогают модель');
  }

  // --- 9. Сдвиг до «взятия» — не жест ------------------------------------
  {
    const src = cellAt(1, 101, 1);
    pointer(w, src, 'pointerdown');
    pointer(w, doc, 'pointermove', { clientX: 240, clientY: 320 });
    await sleep(650);
    const chip = doc.getElementById('cellSwapChip');
    assert(chip.style.display !== 'flex' || chip.style.opacity === '0' || !src.classList.contains('is-cell-swap-source'),
      'сдвиг до «взятия» жест не начинает');
    assert(!doc.body.classList.contains('is-cell-swapping'), 'и признак жеста не ставится');
    pointer(w, doc, 'pointerup', { buttons: 0 });
    ok('Сдвиг больше 10 px до удержания — обычное нажатие/прокрутка, а не жест');
  }

  // --- 10. Таб-ячейка — не источник и не цель ----------------------------
  {
    w.eval(`
      sections[0].squares[0].events[2] = { chord: '', span: 1, timeSig: null, isTab: true,
        tabNotes: [{ start: 0, dur: 0.25, string: 0, fret: 3 }] };
      render();
    `);
    await sleep(200);
    const tabCell = doc.querySelector('#sectionsContainer .chord-wrapper--tab');
    assert(tabCell, 'таб-ячейка отрисована');
    pointer(w, tabCell, 'pointerdown');
    await sleep(650);
    const chip = doc.getElementById('cellSwapChip');
    assert(!doc.body.classList.contains('is-cell-swapping') && !tabCell.classList.contains('is-cell-swap-source'),
      'таб-ячейку новый жест не берёт — её переносит прежний жест 0.695');
    pointer(w, doc, 'pointerup', { buttons: 0 });

    const src = cellAt(1, 101, 0);
    pointer(w, src, 'pointerdown');
    await sleep(650);
    dropEl = tabCell;
    pointer(w, doc, 'pointermove', { clientX: 300, clientY: 300 });
    assert(!tabCell.classList.contains('is-cell-swap-target'), 'таб-ячейка целью обмена не подсвечивается');
    assert(doc.getElementById('cellSwapChip').classList.contains('is-outside'), 'и чип гаснет — бросок тут ничего не сделает');
    pointer(w, doc, 'pointerup', { buttons: 0 });
    await sleep(120);
    assert(w.eval(`sections[0].squares[0].events[2].isTab === true`), 'таб-ячейка осталась табом');
    ok('Таб-ячейки в обмене не участвуют ни как источник, ни как цель');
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
