#!/usr/bin/env node
'use strict';
// 0.892 · Одна логика переноса: таб-строка, таб-ячейка и аккорд.
//
// Владелец: «приведи логику перемещения ячеек к логике перемещения таб
// вставки. они должны использовать одну логику». До 0.892 их было две:
// у таба своя машинерия цели (пустое место строкой + линия между ячейками),
// у аккордовой ячейки своя (подсветка карточки и линия-указатель её
// псевдоэлементом). Команды записи тоже были разные: `cell/move` и
// `square/tab-move`.
//
// Теперь: один адаптер (`attachMoveEvents`, имя `drag`), одна сессия
// (`dragMove`), один поиск цели (`dragTargetAt`), один вид (`#dragChip`,
// `.is-drag-source`, `#dragCellGap`, `.drag-drop-gap`, `body.is-drag-moving`)
// и одна запись — команда `drag/move`.
//
// Что проверяется: статика (одна реализация на три вида груза), живой жест
// (обе сессии — это один `dragMove`, обе цели — это один поиск), запись
// (аккорд можно бросить отдельным тактом; один Ctrl+Z возвращает всё) и
// равенство путей у таба.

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
// 1. Статика: одна реализация на три вида груза
// =====================================================================
{
  // 0.909: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  // 0.910: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  assert(HTML.includes('ver 0.913'), 'STRUCHORD.html header is ver 0.910');
  assert(SW.includes("const CACHE_NAME = 'struchord-v913';"), 'sw.js CACHE_NAME is struchord-v910');
  assert(README.includes('`0.913`'), 'README header is 0.909');
  assert(ROADMAP.includes('**0.913**'), 'ROADMAP header is 0.909');
  assert(CHANGELOG.includes('## 0.908'), 'CHANGELOG has 0.907 entry');

  // А. Один адаптер и одна сессия.
  const attach = between('function attachMoveEvents()', 'function removeSquare(');
  assert(/dragRegisterKind\(\{\s*\n\s*name: 'drag'/.test(attach), 'адаптер переноса один — name: drag');
  assert(attach.includes('active: () => (dragMove && dragMove.phase'), 'сессия переноса одна — dragMove');
  assert(!HTML.includes('attachTabSquareDragEvents') && !HTML.includes('attachCellMoveDragEvents'),
    'прежних двух адаптеров нет');
  assert(!HTML.includes('tabSquareDrag') && !HTML.includes('cellMoveDrag'),
    'прежних двух сессий нет');
  assert(/^let dragMove = null;/m.test(HTML) && /^let dragRaf = 0;/m.test(HTML),
    'сессия и кадр анимации — по одной переменной');

  // Б. Один поиск цели и один вид.
  const paint = between('function dragPaintTarget(st)', 'function dragTakeSource(st)');
  assert(paint.includes('dragTargetAt(st, st.lastX, st.lastY)'), 'цель ищет одна функция');
  assert(!HTML.includes('function cellMoveTargetAt'), 'прежнего поиска цели у ячейки нет');
  assert(HTML.includes('function dragHitTestAt(st, x, y)'), 'прямое попадание в ячейку — тоже общее');
  const take = between('function dragTakeSource(st)', 'function dragUnlockPageHeight');
  assert(/src\.classList\.add\('is-drag-source'\)/.test(take), 'источник тускнеет одним классом');
  assert(!HTML.includes('#cellMoveChip') && !HTML.includes('#tabDragChip'), 'ярлык один — #dragChip');
  assert(!HTML.includes('.tab-drop-gap') && HTML.includes('.drag-drop-gap'), 'пустое место одно');
  assert(!HTML.includes('#tabCellGap') && HTML.includes('#dragCellGap'), 'линия вставки одна');
  assert(!HTML.includes('is-cell-moving') && !HTML.includes('is-tab-dragging'),
    'признак жеста на теле один — is-drag-moving');

  // В. Одна запись: команда drag/move на все виды груза.
  const commit = between('function dragMoveCommit(st, drop)', 'function dragEnd(st, commit)');
  const dispatchCount = (commit.match(/songStore\.dispatch\('drag\/move'/g) || []).length;
  assert(dispatchCount === 2, 'в записи всего две ветки: ячейкой ряда и отдельным тактом');
  assert(!/songStore\.dispatch\('(cell\/move|square\/tab-move)'/.test(HTML),
    'прежних команд cell/move и square/tab-move нет');
  assert(/item\.kind === 'chord'/.test(commit) && /tabCommitInlineInsertion\(destSq/.test(commit),
    'груз таба и груз аккорда идут через одну и ту же запись');
  assert(/events: \[item\.ev\]/.test(commit),
    'аккорд, брошенный между рядами, становится отдельным тактом');
  assert(/dragMoveCommit\(\{ kind: 'row'/.test(between('function moveTabSquare(', 'function attachMoveEvents')),
    'сдвиг таб-квадрата кнопкой идёт тем же путём (без отдельной команды)');

  // Г. Три вида груза различаются только полезной нагрузкой.
  const item = between('function dragItemOf(st, sec)', '// ── Поиск цели (общий)');
  assert(item.includes("kind: 'tab-row'") && item.includes("kind: 'tab-cell'") && item.includes("kind: 'chord'"),
    'груз бывает трёх видов и расшифровывается в одном месте');

  ok('Статика 0.892: один адаптер, одна сессия, один поиск цели, один вид, одна запись');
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

  const buildSong = async () => {
    w.eval(`
      startNewSongFromHome();
      sections = [
        { id: 1, type: 'Verse', repeat: 1, key: null, shift: null, timeSig: null, bpm: null, strumPattern: null, squares: [
          { id: 101, repeat: 1, customBeats: null, events: [
            { chord: 'Am', span: 2, timeSig: null },
            { chord: 'F', span: 2, timeSig: null }
          ] },
          { id: 102, type: 'tab', repeat: 1, customBeats: null, beats: 4,
            notes: [{ start: 0, dur: 0.5, string: 0, fret: 3 }, { start: 0.5, dur: 0.5, string: 1, fret: 4 }],
            events: [] }
        ] },
        { id: 2, type: 'Chorus', repeat: 1, key: null, shift: null, timeSig: null, bpm: null, strumPattern: null, squares: [
          { id: 201, repeat: 1, customBeats: null, events: [
            { chord: 'C', span: 2, timeSig: null },
            { chord: 'G', span: 2, timeSig: null }
          ] }
        ] }
      ];
      if (typeof timelineMode !== 'undefined' && timelineMode) toggleTimelineMode();
      if (window.StruChordTracks) window.StruChordTracks.resetToEmpty();
      render();
      resetHistory();
    `);
    await sleep(250);
  };

  const cellAt = (sec, sq, ei) => doc.querySelector(
    `#sectionsContainer .chord-wrapper[data-sec="${sec}"][data-square="${sq}"][data-ei="${ei}"]`);
  const tabRow = () => doc.querySelector('#sectionsContainer .square--tab[data-square="102"]');

  await buildSong();

  // --- 1. Одна сессия: аккорд и таб ведёт один dragMove --------------------
  {
    const cell = cellAt(1, 101, 0);
    assert(cell, 'ячейка с аккордом на месте');
    pointer(w, cell, 'pointerdown');
    await sleep(650);
    assert(w.eval('!!(dragMove && dragMove.phase === "active" && dragMove.kind === "chord")'),
      'аккорд ведёт сессия dragMove с грузом chord');
    const chip = doc.getElementById('dragChip');
    assert(chip && chip.style.display === 'flex', 'ярлык один — #dragChip');
    assert(!chip.classList.contains('is-tab'), 'ярлык аккорда — без таб-разметки');
    assert(cell.classList.contains('is-drag-source'), 'источник приглушён общим классом');
    assert(doc.body.classList.contains('is-drag-moving'), 'признак жеста на теле общий');
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(200);
    assert(w.eval('dragMove === null'), 'Esc снял сессию');

    const row = tabRow();
    assert(row, 'таб-строка на месте');
    pointer(w, row, 'pointerdown');
    await sleep(650);
    assert(w.eval('!!(dragMove && dragMove.phase === "active" && dragMove.kind === "row")'),
      'таб-строка ведёт та же сессия, груз row');
    assert(doc.getElementById('dragChip') === chip, 'ярлык тот же самый элемент');
    assert(chip.classList.contains('is-tab'), 'и разметка ярлыка — табовая');
    assert(row.classList.contains('is-drag-source'), 'источник приглушён тем же классом');
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(200);
    assert(w.eval('dragMove === null'), 'Esc снял и таб-сессию');
    ok('Одна сессия: аккорд и таб идут одним dragMove, вид и классы общие');
  }

  // --- 2. Один поиск цели: у аккорда те же две цели, что у таба -----------
  {
    const cell = cellAt(1, 101, 1);   // F
    pointer(w, cell, 'pointerdown');
    await sleep(650);
    // а) пустое место во всю ширину — как у таба
    dropEl = null;
    pointer(w, doc, 'pointermove', { clientX: 100, clientY: 10 });
    assert(w.eval('dragMove && dragMove.target && dragMove.target.mode === "row"'),
      'над кромкой ряда цель — отдельный такт (row)');
    assert(doc.querySelector('.drag-drop-gap'), 'и открыто пустое место — то же, что у таба');
    assert(doc.querySelector('.section-card.is-drag-drop-target'), 'секция-приёмник подсвечена');
    // б) линия между ячейками
    dropEl = cellAt(2, 201, 0);       // C во второй секции
    pointer(w, doc, 'pointermove', { clientX: 60, clientY: 40 });
    const line = doc.getElementById('dragCellGap');
    assert(w.eval('dragMove && dragMove.target && dragMove.target.mode === "cell"'),
      'над ячейкой цель — вставка в ряд (cell)');
    assert(line && line.style.display === 'block', 'и показана та же линия, что у таба');
    assert(cellAt(2, 201, 0).closest('.square').classList.contains('is-drag-cell-target'),
      'ряд-приёмник подсвечен');
    assert(!doc.querySelector('.drag-drop-gap'), 'пустое место при этом закрыто');
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(200);
    assert(!doc.querySelector('.drag-drop-gap') && line.style.display === 'none',
      'Esc убрал и пустое место, и линию');
    assert(w.eval('sections[0].squares[0].events.length === 2'), 'модель не тронута');

    // в) у таба — ровно те же две цели
    pointer(w, tabRow(), 'pointerdown');
    await sleep(650);
    dropEl = null;
    pointer(w, doc, 'pointermove', { clientX: 100, clientY: 10 });
    assert(w.eval('dragMove && dragMove.target && dragMove.target.mode === "row"'),
      'у таба та же цель «отдельный такт»');
    dropEl = cellAt(2, 201, 0);
    pointer(w, doc, 'pointermove', { clientX: 60, clientY: 40 });
    assert(w.eval('dragMove && dragMove.target && dragMove.target.mode === "cell"'),
      'и та же цель «ячейкой ряда»');
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(200);
    ok('Один поиск цели: ряд + линия у обоих грузов, различий нет');
  }

  // --- 3. Одна запись: аккорд отдельным тактом и один шаг истории ---------
  {
    await buildSong();
    w.eval("sections[0].squares[0].events[0].fingering = 'x,3,2,0,1,0'");
    const before = w.eval('sections[0].squares.length');
    assert(before === 2, 'в секции два квадрата: ряд аккордов и таб');
    const res = w.eval(`dragMoveCommit({ kind: 'chord', secId: 1, sqId: 101, ei: 0 },
      { kind: 'row', secId: 1, index: 2 })`);
    assert(res === true, 'аккорд, брошенный между рядами, перенесён');
    const state = JSON.parse(w.eval('JSON.stringify({ squares: sections[0].squares.map((q) => ({ type: q.type || "chord", events: (q.events || []).map((e) => ({ chord: e.chord, span: e.span, fingering: e.fingering || null })) })) })'));
    assert(state.squares.length === 3, 'в секции стало три квадрата');
    assert(state.squares[2].events.length === 1 && state.squares[2].events[0].chord === 'Am',
      'новый такт — с одним этим аккордом');
    assert(state.squares[2].events[0].fingering === 'x,3,2,0,1,0',
      'и с его формой: едет сам объект события, а не копия имени');
    assert(state.squares[0].events.length === 1 && state.squares[0].events[0].chord === 'F',
      'в прежнем ряду остался сосед — такт не схлопнулся');
    assert(w.eval('sections[0].squares[2].customBeats !== undefined'), 'бейдж долей пересчитан');

    w.eval('undoEdit()');
    await sleep(150);
    assert(w.eval('sections[0].squares.length === 2'), 'один Ctrl+Z вернул всё: нового такта нет');
    assert(w.eval("sections[0].squares[0].events.map((e) => e.chord).join(',') === 'Am,F'"),
      'и аккорд вернулся в свой ряд');
    w.eval('redoEdit()');
    await sleep(150);
    assert(w.eval('sections[0].squares.length === 3'), 'Ctrl+Y вернул перенос одним шагом');
    ok('Одна запись: аккорд становится отдельным тактом, история — один шаг на всё');
  }

  // --- 3б. Тот же бросок, но через жест: отпустили над пустым местом ------
  {
    await buildSong();
    const cell = cellAt(1, 101, 0);   // Am
    pointer(w, cell, 'pointerdown');
    await sleep(650);
    dropEl = null;
    pointer(w, doc, 'pointermove', { clientX: 100, clientY: 10 });
    assert(doc.querySelector('.drag-drop-gap'), 'пустое место открыто');
    pointer(w, doc, 'pointerup', { buttons: 0 });
    await sleep(200);
    const after = JSON.parse(w.eval('JSON.stringify(sections[0].squares.map((q) => (q.events || []).map((e) => e.chord).join("|")))'));
    assert(after.length === 3, 'жест создал третий квадрат: ' + after.join(' / '));
    assert(after.some((row) => row === 'Am'), 'аккорд стал отдельным тактом');
    assert(after[0] === 'F' || after[1] === 'F', 'а в прежнем ряду остался сосед F');
    assert(!doc.querySelector('.drag-drop-gap') && !doc.querySelector('.is-drag-source'),
      'служебная графика убрана после броска');
    w.eval('undoEdit()');
    await sleep(150);
    assert(w.eval('sections[0].squares.length === 2'), 'один Ctrl+Z убрал новый такт');
    ok('Жест доводит дело до записи: бросок в пустое место = новый такт, отмена — один шаг');
  }

  // --- 4. Таб идёт тем же путём ------------------------------------------
  {
    await buildSong();
    const res = w.eval(`dragMoveCommit({ kind: 'row', secId: 1, sqId: 102 },
      { kind: 'row', secId: 1, index: 0 })`);
    assert(res === true, 'таб-строка перенесена той же записью');
    assert(w.eval('sections[0].squares[0].type === "tab"'), 'таб встал первым');
    assert(w.eval('sections[0].squares[0].beats === 4'), 'длина переехала с ним');
    assert(w.eval('sections[0].squares[0].notes.length === 2'), 'и ноты тоже');
    w.eval('undoEdit()');
    await sleep(150);
    assert(w.eval('sections[0].squares[1].type === "tab"'), 'Ctrl+Z вернул таб на место одним шагом');
    ok('Таб едет тем же путём и той же командой — различий в записи нет');
  }

  assert(!errors.length, 'за весь прогон ошибок не было: ' + errors.join(' | '));
  // Окно не закрываем: живой стенд держит кадры анимации.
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
