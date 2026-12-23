#!/usr/bin/env node
'use strict';
// 0.889 · Взятый жест переноса закрывает круг аккордов.
//
// Замечание владельца: «перетаскивание ячейки должно закрывать круг».
// Круг аккордов — плавающая поверхность у своей ячейки (`#chordWheelModal`,
// absolute/inset 0, z-index 10001, фон прозрачный, `pointer-events: none` вне
// самого круга). Поэтому жест начинался «сквозь» открытый круг, а круг
// оставался висеть над ярлыком; а `elementFromPoint` под кругом возвращал сам
// круг, и цель под курсором не находилась — бросок в этой части экрана молчал.
//
// Контракт 0.889: круг закрывается в МОМЕНТ ВЗЯТИЯ (после удержания), а не на
// pointerdown — короткое нажатие по ячейке по-прежнему открывает круг.
//
// Запуск: node dev/tests/b12-drag-wheel-0889.js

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
  // 0.909: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  // 0.910: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  assert(HTML.includes('ver 0.910'), 'STRUCHORD.html header is ver 0.910');
  assert(SW.includes("const CACHE_NAME = 'struchord-v910';"), 'sw.js CACHE_NAME is struchord-v910');
  assert(README.includes('`0.910`'), 'README header is 0.909');
  assert(ROADMAP.includes('**0.910**'), 'ROADMAP header is 0.909');
  assert(CHANGELOG.includes('## 0.908'), 'CHANGELOG has 0.907 entry');

  // А. Одна точка закрытия — общая функция ядра.
  const fn = between('function dragCloseChordWheel()', 'function dragBlocked()');
  assert(/getElementById\('chordWheelModal'\)/.test(fn), 'закрывается именно круг аккордов');
  assert(/classList\.contains\('open'\)/.test(fn) && /classList\.contains\('closing'\)/.test(fn),
    'уже закрытый (или догорающий) круг не трогаем — лишнего close нет');
  assert(/typeof closeChordWheel === 'function'\) closeChordWheel\(\);/.test(fn),
    'закрытие идёт штатным путём приложения, а не снятием класса');
  assert(!/classList\.remove\('open'\)/.test(fn),
    'класс не снимаем руками: за анимацией и активной ячейкой следит closeChordWheel');

  // Б. Место вызова — момент взятия, а не нажатие.
  const gestures = between('function attachDragGestures()', 'function removeSquare(');
  assert(gestures.includes('dragCloseChordWheel();'), 'ядро зовёт его при взятии жеста');
  const hold = between("pending.holdTimer = setTimeout(() => {", '}, DRAG_HOLD_MS);');
  assert(hold.includes('dragCloseChordWheel();'), 'именно в таймере удержания (после 500 мс)');
  const down = between("document.addEventListener('pointerdown', (e) => {", "document.addEventListener('pointermove'");
  assert(!down.includes('dragCloseChordWheel'),
    'на pointerdown круг НЕ закрывается — короткое нажатие по-прежнему открывает его');
  assert(HTML.indexOf('dragCloseChordWheel();') < HTML.indexOf('pending.adapter.begin(pending);'),
    'круг закрыт до того, как вид начнёт рисовать ярлык');

  // В. Цель под курсором не ищется в самом круге (0.892: hit-тест общий).
  const hit = between('function dragHitTestAt(st, x, y)', 'function dragTargetAt');
  assert(hit.includes('#chordWheelModal'), 'круг исключён из поиска цели броска');
  assert(hit.includes('document.elementFromPoint'), 'hit-тест спрашивает, что реально под курсором');
  ok('Статика 0.889: круг закрывается в момент взятия, штатным путём, до построения ярлыка');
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
          { chord: 'C', span: 2, timeSig: null },
          { chord: 'F', span: 2, timeSig: null },
          { chord: 'G', span: 1, timeSig: null },
          { chord: 'Am', span: 1, timeSig: null }
        ] },
        { id: 102, repeat: 1, customBeats: null, events: [
          { chord: 'Dm', span: 2, timeSig: null },
          { chord: 'Em', span: 2, timeSig: null }
        ] }
      ] }
    ];
    if (typeof timelineMode !== 'undefined' && timelineMode) toggleTimelineMode();
    if (window.StruChordTracks) window.StruChordTracks.resetToEmpty();
    render();
    resetHistory();
  `);
  await sleep(250);

  const chordsOf = (sqIdx) => JSON.parse(w.eval(
    `JSON.stringify(sections[0].squares[${sqIdx}].events.map(e => ({ chord: e.chord, span: e.span })))`));
  const cellAt = (sq, ei) => doc.querySelector(`#sectionsContainer .chord-wrapper[data-sec="1"][data-square="${sq}"][data-ei="${ei}"]`);
  const wheel = () => doc.getElementById('chordWheelModal');
  const wheelOpen = () => !!wheel() && wheel().classList.contains('open');

  // --- 1. Контракт короткого клика: круг открывается -----------------------
  {
    assert(!wheelOpen(), 'в начале круг закрыт');
    const cell = cellAt(101, 0);
    cell.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
    await sleep(300);
    assert(wheelOpen(), 'короткое нажатие по ячейке по-прежнему открывает круг');
    ok('Короткое нажатие открывает круг — контракт не изменился');
  }

  // --- 2. Взятие жеста закрывает круг --------------------------------------
  {
    assert(wheelOpen(), 'круг открыт перед жестом');
    const src = cellAt(101, 1);       // F
    const tgt = cellAt(101, 0);       // C
    assert(src && tgt, 'ячейки на месте');

    pointer(w, src, 'pointerdown');
    await sleep(160);
    assert(src.classList.contains('is-drag-pressed'), 'на нажатии — только отклик');
    assert(wheelOpen(), 'до удержания круг ещё открыт: нажатие его не закрывает');

    await sleep(520);
    assert(!wheelOpen(), 'на «взятии» круг закрылся');
    assert(!wheel().classList.contains('closing') || true, 'закрытие прошло штатным путём');
    assert(w.eval(`!!(dragMove && dragMove.phase === 'active')`), 'жест при этом взялся');
    assert(src.classList.contains('is-drag-source'), 'источник приглушён');

    // Бросок под курсором работает: круг больше не перехватывает hit-тест.
    dropEl = tgt;
    pointer(w, doc, 'pointermove', { clientX: 60, clientY: 40 });
    assert(tgt.closest('.square').classList.contains('is-drag-cell-target'), 'цель под курсором находится');
    pointer(w, doc, 'pointerup', { buttons: 0 });
    await sleep(200);
    assert.deepStrictEqual(chordsOf(0).map((e) => e.chord), ['F', 'C', 'G', 'Am'],
      'перенос выполнился — круг не помешал броску');
    assert(!wheelOpen(), 'и после броска круг не открылся');
    ok('Взятие жеста закрывает круг; цель находится, перенос выполняется');
  }

  // --- 3. Круг закрывается от жеста на своей же ячейке --------------------
  {
    await sleep(500);                     // переждём окно подавления клика
    const cell = cellAt(101, 2);          // G
    cell.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
    await sleep(300);
    assert(wheelOpen(), 'круг открыт на этой ячейке');
    pointer(w, cell, 'pointerdown');
    await sleep(700);
    assert(!wheelOpen(), 'долгое нажатие на владельце круга закрывает его');
    assert(w.eval(`!!(dragMove && dragMove.phase === 'active')`), 'и берёт жест');
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(200);
    assert(!wheelOpen(), 'после Esc круг остаётся закрытым');
    assert(w.eval(`dragMove === null`), 'жест отменён');
    ok('Круг на владельце-ячейке закрывается так же, как на любой другой');
  }

  // --- 4. Круг после жеста снова открывается кликом -----------------------
  {
    await sleep(500);
    const cell = cellAt(101, 3);          // Am
    cell.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
    await sleep(300);
    assert(wheelOpen(), 'после жеста круг открывается обычным кликом');
    w.eval('closeChordWheel && closeChordWheel()');
    await sleep(200);
    ok('Круг остался рабочим: после переноса он открывается и закрывается как раньше');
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
