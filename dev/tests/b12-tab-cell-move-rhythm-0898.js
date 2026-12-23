#!/usr/bin/env node
'use strict';
// 0.898 · Перенос таб-вставки ВНУТРИ своего ряда не стирает ритм у соседей.
//
// Владелец: «при перемещении таб вставки, в соседних ячейках пропадает ритм».
//
// Причина. Перенос таб-ячейки внутри того же ряда — это перестановка событий
// в массиве `sq.events` (splice out → splice in). Окна ритма лежат в пуле
// рулонов по НОМЕРУ события (`rhythmRefKey(secId, sqId, index)`), а путь
// «тот же ряд» их не переносил: соседи получали ЧУЖИЕ окна, у части ячеек
// окна не оставалось вовсе (звучал фасад секции), а на саму таб-ячейку
// попадало окно ушедшей ячейки. Для владельца это и есть «пропал ритм».
//
// Что сделано. Ветка «тот же ряд» в `dragMoveCommit` берёт снимок
// «событие → (смещение, окно)» до перестановки и перевешивает окна после неё
// теми же помощниками 0.896 (`rhythmWindowSnapshot` / `rhythmWindowRestore`):
// окно остаётся у своей ячейки, якорь сдвигается на столько же, на сколько
// съехала сама ячейка, а на таб-ячейке окна не остаётся. Вставка/снятие
// ячейки, перенос между рядами и переезд таб-строки шли прежним путём 0.896
// и не тронуты.
//
// Запуск: node dev/tests/b12-tab-cell-move-rhythm-0898.js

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
// 1. Статика: перестановка в ряду идёт через снимок/перевес окон
// =====================================================================
{
  // 0.909: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  // 0.910: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  assert(HTML.includes('ver 0.910'), 'STRUCHORD.html header is ver 0.910');
  assert(SW.includes("const CACHE_NAME = 'struchord-v910';"), 'sw.js CACHE_NAME is struchord-v910');
  assert(README.includes('`0.910`'), 'README header is 0.906');
  assert(ROADMAP.includes('**0.910**'), 'ROADMAP header is 0.906');
  assert(CHANGELOG.includes('## 0.908'), 'CHANGELOG has 0.907 entry');

  const branch = between("      if (st.kind === 'cell' && sameSq) {", '      } else {');
  const iSnap = branch.indexOf('const reorderSnap = rhythmWindowSnapshot(srcSec, destSq);');
  const iOut = branch.indexOf('const [ev] = destSq.events.splice(st.ei, 1);');
  const iIn = branch.indexOf('destSq.events.splice(dstAt, 0, ev);');
  const iBack = branch.indexOf('rhythmWindowRestore(reorderSnap);');
  assert(iSnap >= 0, 'перестановка в ряду снимает снимок окон');
  assert(iOut > iSnap, 'снимок берётся ДО первого splice');
  assert(iIn > iOut, 'перестановка осталась прежней (splice out → splice in)');
  assert(iBack > iIn, 'окна возвращаются ПОСЛЕ перестановки');
  assert(/0\.898/.test(branch), 'в ветке есть пояснение 0.898 — куда смотреть при регрессе');
  // Прежние пути 0.896 не задеты.
  assert(HTML.includes('function rhythmWindowSnapshot(sec, sq) {'), 'снимок окон 0.896 на месте');
  assert(HTML.includes('function rhythmWindowRestore(snap) {'), 'перевес окон 0.896 на месте');
  ok('Статика 0.898: перенос внутри ряда берёт снимок окон и возвращает их после перестановки');
}

// =====================================================================
// 2. Живой стенд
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
      win.Element.prototype.getBoundingClientRect = function () {
        const w0 = parseFloat(this.style && this.style.width) || 0;
        const isCell = !!(this.classList && (this.classList.contains('tl-cell') || this.classList.contains('square')));
        const width = isCell ? (w0 || 600) : 0;
        const height = isCell ? (parseFloat(this.style && this.style.height) || 100) : 0;
        return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height };
      };
    },
  });
  return { w: dom.window, doc: dom.window.document, errors };
}

// Ряд из четырёх ячеек со своими рисунками + отдельная строка с таб-ячейкой.
const SCENE = `
  const strum = (sub, s) => ({ mode: 'strum', subdivision: sub, steps: s.split('') });
  startNewSongFromHome();
  sections = [{ id: 1, type: 'Intro', repeat: 1, key: null, shift: null, timeSig: null, bpm: null,
    strumPattern: strum(2, 'DUDUDUDU'), squares: [
      { id: 11, repeat: 1, customBeats: null, events: [
        { chord: 'C', span: 1, timeSig: null, strumPattern: strum(2, 'D_DU') },
        { chord: 'G', span: 1, timeSig: null, strumPattern: strum(2, '_UDU') },
        { chord: 'F', span: 1, timeSig: null },
        { chord: 'E', span: 1, timeSig: null, strumPattern: strum(2, 'DU_U') } ] },
      { id: 12, repeat: 1, customBeats: null, events: [
        { chord: 'Am', span: 2, timeSig: null },
        { isTab: true, chord: '', span: 2, timeSig: null,
          tabNotes: [{ start: 0, dur: 1, string: 5, fret: 1 }, { start: 1, dur: 1, string: 5, fret: 0 }] } ] },
      { id: 13, repeat: 1, customBeats: null, events: [
        { chord: 'D', span: 4, timeSig: null, strumPattern: strum(2, 'DUDUDUDU') } ] }
    ] }];
`;
const SETUP = `
  ensureSquareRhythmRefs(sections[0], sections[0].squares[0]);
  ensureSquareRhythmRefs(sections[0], sections[0].squares[2]);
  setSectionRhythmRoll(sections[0], sections[0].strumPattern);
  render(); resetHistory();
`;
// Звучание ячейки по её объекту: рисунок ищется по ТЕКУЩЕМУ номеру (как в пуле).
const HELPERS = `
  const soundOf = (sq, e, at) => {
    const i = typeof at === 'number' ? at : sq.events.indexOf(e);
    if (i < 0) return 'GONE';
    const p = rhythmSoundingForEvent(sections[0], sq, e, i);
    return p ? p.steps.map(x => Array.isArray(x) ? x.join('+') : x).join('') : '-';
  };
  const refOf = (sq, e) => {
    const i = sq.events.indexOf(e);
    return i < 0 ? null : (songRhythmRolls.refs.get(rhythmRefKey(1, sq.id, i)) || null);
  };
`;
// Таб-ячейка встаёт между C и G (это же делает перенос из строки 12).
const PUT_TAB_IN_ROW = `
  dragMoveCommit({ kind: 'cell', secId: 1, sqId: 12, ei: 1 }, { kind: 'cell', secId: 1, sqId: 11, ei: 1 });
`;

async function runLive() {
  const { w, errors } = boot();
  await sleep(1200);

  // А. Тащим таб-ячейку в КОНЕЦ своего же ряда.
  {
    const res = w.eval(`(() => {
      ${SCENE}${SETUP}${HELPERS}${PUT_TAB_IN_ROW}
      const sq = sections[0].squares[0];
      const keep = sq.events.filter(e => !e.isTab);
      const before = keep.map(e => soundOf(sq, e));
      const tabEi = sq.events.findIndex(e => e.isTab);
      const moved = dragMoveCommit({ kind: 'cell', secId: 1, sqId: 11, ei: tabEi }, { kind: 'cell', secId: 1, sqId: 11, ei: sq.events.length - 1 });
      const tab = sq.events.find(e => e.isTab);
      return { moved, before, after: keep.map(e => soundOf(sq, e)),
        events: sq.events.map(e => (e.isTab ? 'TAB' : e.chord) + ':' + e.span),
        tabHasRef: !!refOf(sq, tab),
        refs: keep.map(e => { const r = refOf(sq, e); return r ? (r.roll + '@' + r.anchor) : '—'; }) };
    })()`);
    assert.strictEqual(res.moved, true, 'таб-ячейка переставлена в ряду');
    assert.deepStrictEqual(Array.from(res.events), ['C:1', 'G:1', 'F:1', 'E:1', 'TAB:2'], 'порядок: таб в конце ряда');
    assert.deepStrictEqual(Array.from(res.before), ['D_', '_U', 'DU', 'DU'], 'до переноса у каждой ячейки свой рисунок');
    assert.deepStrictEqual(Array.from(res.after), ['D_', '_U', 'DU', 'DU'],
      'после переноса рисунки остались у своих ячеек — соседи не потеряли ритм');
    assert.strictEqual(res.tabHasRef, false, 'на таб-ячейке окна ритма нет');
    ok('Таб-ячейка уехала в конец своего ряда: рисунки соседей целы');
  }

  // Б. Тащим таб-ячейку В НАЧАЛО своего же ряда.
  {
    const res = w.eval(`(() => {
      ${SCENE}${SETUP}${HELPERS}${PUT_TAB_IN_ROW}
      const sq = sections[0].squares[0];
      const keep = sq.events.filter(e => !e.isTab);
      const before = keep.map(e => soundOf(sq, e));
      const tabEi = sq.events.findIndex(e => e.isTab);
      dragMoveCommit({ kind: 'cell', secId: 1, sqId: 11, ei: tabEi }, { kind: 'cell', secId: 1, sqId: 11, ei: 0 });
      return { before, after: keep.map(e => soundOf(sq, e)),
        events: sq.events.map(e => (e.isTab ? 'TAB' : e.chord) + ':' + e.span) };
    })()`);
    assert.deepStrictEqual(Array.from(res.events), ['TAB:2', 'C:1', 'G:1', 'F:1', 'E:1'], 'порядок: таб первым');
    assert.deepStrictEqual(Array.from(res.after), Array.from(res.before), 'рисунки те же, что до переноса');
    ok('Таб-ячейка уехала в начало своего ряда: рисунки соседей целы');
  }

  // В. Сдвиг на ОДНУ позицию (самый частый случай в жизни).
  {
    const res = w.eval(`(() => {
      ${SCENE}${SETUP}${HELPERS}${PUT_TAB_IN_ROW}
      const sq = sections[0].squares[0];
      const keep = sq.events.filter(e => !e.isTab);
      const before = keep.map(e => soundOf(sq, e));
      const tabEi = sq.events.findIndex(e => e.isTab);
      dragMoveCommit({ kind: 'cell', secId: 1, sqId: 11, ei: tabEi }, { kind: 'cell', secId: 1, sqId: 11, ei: tabEi + 1 });
      return { before, after: keep.map(e => soundOf(sq, e)),
        events: sq.events.map(e => (e.isTab ? 'TAB' : e.chord) + ':' + e.span) };
    })()`);
    assert.deepStrictEqual(Array.from(res.events), ['C:1', 'G:1', 'TAB:2', 'F:1', 'E:1'], 'порядок: таб на одну позицию правее');
    assert.deepStrictEqual(Array.from(res.after), Array.from(res.before), 'рисунки те же');
    ok('Сдвиг таб-ячейки на одну позицию: рисунки соседей целы');
  }

  // Г. Перестановка туда-обратно возвращает исходное звучание и якоря.
  {
    const res = w.eval(`(() => {
      ${SCENE}${SETUP}${HELPERS}${PUT_TAB_IN_ROW}
      const sq = sections[0].squares[0];
      const keep = sq.events.filter(e => !e.isTab);
      const before = keep.map(e => soundOf(sq, e));
      const refsBefore = keep.map(e => { const r = refOf(sq, e); return r ? r.anchor : null; });
      let tabEi = sq.events.findIndex(e => e.isTab);
      dragMoveCommit({ kind: 'cell', secId: 1, sqId: 11, ei: tabEi }, { kind: 'cell', secId: 1, sqId: 11, ei: 4 });
      tabEi = sq.events.findIndex(e => e.isTab);
      dragMoveCommit({ kind: 'cell', secId: 1, sqId: 11, ei: tabEi }, { kind: 'cell', secId: 1, sqId: 11, ei: 1 });
      return { before, after: keep.map(e => soundOf(sq, e)),
        refsBefore, refsAfter: keep.map(e => { const r = refOf(sq, e); return r ? r.anchor : null; }),
        events: sq.events.map(e => (e.isTab ? 'TAB' : e.chord) + ':' + e.span) };
    })()`);
    assert.deepStrictEqual(Array.from(res.events), ['C:1', 'TAB:2', 'G:1', 'F:1', 'E:1'], 'таб вернулся на прежнее место');
    assert.deepStrictEqual(Array.from(res.after), Array.from(res.before), 'рисунки те же, что в начале');
    assert.deepStrictEqual(Array.from(res.refsAfter), Array.from(res.refsBefore), 'якоря окон вернулись к прежним значениям');
    ok('Туда и обратно: рисунки и якоря окон возвращаются к исходным');
  }

  // Д. Отмена переноса возвращает и порядок ряда, и рисунки.
  {
    const res = w.eval(`(() => {
      ${SCENE}${SETUP}${HELPERS}${PUT_TAB_IN_ROW}
      const sq = sections[0].squares[0];
      // Сверяем ПОЗИЦИИ ряда: отмена перезагружает песню из снимка, поэтому
      // старые ссылки на события после неё недействительны.
      const orderBefore = sq.events.map(e => (e.isTab ? 'TAB' : e.chord));
      const before = sq.events.map((e, i) => soundOf(sq, e, i));
      const tabEi = sq.events.findIndex(e => e.isTab);
      dragMoveCommit({ kind: 'cell', secId: 1, sqId: 11, ei: tabEi }, { kind: 'cell', secId: 1, sqId: 11, ei: 3 });
      const orderMoved = sections[0].squares[0].events.map(e => (e.isTab ? 'TAB' : e.chord));
      undoEdit();
      const sq2 = sections[0].squares[0];
      return { before, orderBefore, orderMoved,
        after: sq2.events.map((e, i) => soundOf(sq2, e, i)),
        orderAfter: sq2.events.map(e => (e.isTab ? 'TAB' : e.chord)) };
    })()`);
    assert.notDeepStrictEqual(Array.from(res.orderMoved), Array.from(res.orderBefore), 'перенос действительно изменил порядок ряда');
    assert.deepStrictEqual(Array.from(res.orderAfter), Array.from(res.orderBefore), 'Ctrl+Z вернул прежний порядок ряда');
    assert.deepStrictEqual(Array.from(res.after), Array.from(res.before), 'и рисунки прежние');
    ok('Отмена переноса внутри ряда возвращает порядок и рисунки');
  }

  // Е. Прежние пути переноса не сломаны: таб-ячейка в ДРУГОЙ ряд.
  {
    const res = w.eval(`(() => {
      ${SCENE}${SETUP}${HELPERS}${PUT_TAB_IN_ROW}
      const sq = sections[0].squares[0];
      const keep = sq.events.filter(e => !e.isTab);
      const before = keep.map(e => soundOf(sq, e));
      const tabEi = sq.events.findIndex(e => e.isTab);
      dragMoveCommit({ kind: 'cell', secId: 1, sqId: 11, ei: tabEi }, { kind: 'cell', secId: 1, sqId: 13, ei: 0 });
      const after = keep.map(e => soundOf(sq, e));
      const wide = sections[0].squares.find(q => q.id === 13);
      return { before, after, events: sq.events.map(e => (e.isTab ? 'TAB' : e.chord) + ':' + e.span),
        wide: wide.events.map(e => (e.isTab ? 'TAB' : e.chord) + ':' + e.span) };
    })()`);
    assert.deepStrictEqual(Array.from(res.wide), ['TAB:2', 'D:4'], 'таб встал в чужой ряд, сосед D сохранил 4 доли');
    res.before.forEach((was, i) => {
      const now = res.after[i];
      assert.strictEqual(typeof now, 'string', `ячейка ${i} осталась в ряду`);
      assert(now === was || now.startsWith(was), `ячейка ${i} играет свой рисунок с того же места: «${now}» vs «${was}»`);
    });
    ok('Перенос таб-ячейки в другой ряд работает как в 0.896');
  }

  assert.deepStrictEqual(errors, [], 'в живом стенде нет ошибок выполнения: ' + errors.join('; '));
}

runLive()
  .then(() => {
    console.log('');
    console.log(passed + ' groups passed, 0 failed');
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
