#!/usr/bin/env node
'use strict';
// 0.896 · Таб-ячейка в ряду не трогает ритм соседей.
//
// Владелец: «теперь при переносе таба в ячейке стирается ритм».
//
// Причина. Окно ритма ячейки лежит в пуле рулонов по НОМЕРУ события
// (`{roll, anchor}`), а начало окна считается от СМЕЩЕНИЯ ячейки в квадрате:
// `rhythmRollWindowFor` → `startStep = (offset + phase − anchor) × sub`.
// Вставка таб-ячейки в ряд добавляет событие: у соседей меняются и номера, и
// смещения. Прежний код менял только сами события — окна оставались на старых
// номерах, поэтому рисунок «переезжал» на чужую долю, а его место звучало
// фасадом секции. Владелец видел это как «ритм стёрся».
//
// Что сделано. Перед правкой ряда снимается снимок «событие → (смещение,
// окно)», после правки окна вешаются на новые номера с якорем, сдвинутым на
// столько же, на сколько съехала сама ячейка (окно остаётся на своей доле):
//   * `rhythmWindowSnapshot` / `rhythmWindowRestore` — снимок и перевес окон;
//   * `tabCommitInlineInsertion` — вставка таб-ячейки в ряд (перенос и
//     редактор вставки идут одним путём);
//   * `tabRemoveInlineCellAt` — снятие ячейки из ряда (та же работа, что делал
//     `tabDetachInlineCell`, плюс окна), им же пользуется редактор вставки;
//   * редактор вставки: смена длины таб-ячейки на месте тоже двигает соседей —
//     снимок/перевес вокруг правки.
//
// Запуск: node dev/tests/b12-tab-row-rhythm-0896.js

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
  assert(HTML.includes('ver 0.897'), 'STRUCHORD.html header is ver 0.897');
  assert(SW.includes("const CACHE_NAME = 'struchord-v897';"), 'sw.js CACHE_NAME is struchord-v897');
  assert(README.includes('`0.897`'), 'README header is 0.897');
  assert(ROADMAP.includes('**0.897**'), 'ROADMAP header is 0.897');
  assert(CHANGELOG.includes('## 0.897'), 'CHANGELOG has 0.897 entry');

  // А. Снимок и перевес окон.
  const snap = between('function rhythmWindowSnapshot(sec, sq) {', 'function tabCommitInlineInsertion(');
  assert(/rows\.push\(\{ ev, off, ref: st\.refs\.get\(rhythmRefKey\(sec\.id, sq\.id, i\)\) \|\| null \}\);/.test(snap),
    'снимок держит событие, его смещение и окно');
  assert(/const anchor = Math\.round\(\(Number\(prev\.ref\.anchor\) \|\| 0\) \+ \(off - prev\.off\)\) \* 1e6 \/ 1e6;/.test(snap),
    'якорь окна сдвигается на столько же, на сколько съехала ячейка');
  assert(/for \(const key of Array\.from\(st\.refs\.keys\(\)\)\) \{\n    if \(key\.startsWith\(prefix\)\) st\.refs\.delete\(key\);/.test(snap),
    'старые окна квадрата снимаются — на таб-ячейке окна быть не должно');

  // Б. Вставка: обёртка вокруг прежнего тела.
  const insert = between('function tabCommitInlineInsertion(destSq, mode, idx, tabSpan, cleanNotes, parentTs, domain) {', 'function tabCommitInlineInsertionRaw(');
  assert(/const snap = tabRhythmSnapshotForSquare\(destSq\);/.test(insert), 'вставка снимает снимок до правки');
  assert(/tabCommitInlineInsertionRaw\(destSq, mode, idx, tabSpan, cleanNotes, parentTs, domain\);/.test(insert),
    'тело вставки не изменилось');
  assert(/rhythmWindowRestore\(snap\);/.test(insert), 'и возвращает окна после правки');
  assert(/const sec = sections\.find\(\(s\) => Array\.isArray\(s\.squares\) && s\.squares\.includes\(sq\)\);/.test(insert),
    'секция находится по самому квадрату — путь переноса знает только его');

  // В. Снятие ячейки из ряда — один путь.
  const rm = between('function tabRemoveInlineCellAt(sec, sq, ei) {', 'function tabDetachInlineCell(');
  assert(/const snap = rhythmWindowSnapshot\(sec, sq\);/.test(rm), 'снятие снимает окна до правки');
  assert(/give\.span = Math\.round\(\(\(Number\(give\.span\) \|\| 0\) \+ oldSpan\) \* 1e6\) \/ 1e6;/.test(rm),
    'освободившаяся длина по-прежнему уходит соседу');
  assert(/rhythmWindowRestore\(snap\);/.test(rm), 'и возвращает окна после правки');
  const detach = between('function tabDetachInlineCell(', '// ── Поиск цели (общий)');
  assert(/tabRemoveInlineCellAt\(sec, sq, ei\);/.test(detach), 'tabDetachInlineCell идёт через общий путь');
  assert.strictEqual((HTML.match(/tabRemoveInlineCellAt\(/g) || []).length, 4,
    'общий путь снятия: объявление + tabDetachInlineCell + два места редактора');

  // Г. Редактор: длина таб-ячейки на месте.
  assert(/const spanSnap = rhythmWindowSnapshot\(current\.sec, current\.sq\);/.test(HTML),
    'смена длины ячейки на месте берёт снимок');
  assert(/current\.ev\.tabNotes = cleanNotes;\n              rhythmWindowRestore\(spanSnap\);/.test(HTML),
    'и возвращает окна соседей после правки');
  // Никаких ручных сносок ячейки в редакторе не осталось.
  assert(!/const giveIdx = editor\.cellIndex > 0 \? editor\.cellIndex - 1 : 1;/.test(HTML),
    'редактор больше не снимает ячейку руками');
  ok('Статика 0.896: снимок/перевес окон, вставка, снятие и длина ячейки идут одним путём');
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

// Сцена: ряд из четырёх ячеек по доле со своими рисунками, широкий квадрат
// с рисунком на 4 доли и ряд с таб-ячейкой на 2 доли.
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
// Звучание ряда/квадрата: ячейка → её рисунок (по индексу, как в пуле).
const SOUND_OF = (sqExpr) => `
  const snd = (sq) => sq.events.map((e, i) => {
    const p = rhythmSoundingForEvent(sections[0], sq, e, i);
    return (e.isTab ? 'TAB' : (e.chord || '_')) + '=' + (p ? p.steps.map(x => Array.isArray(x) ? x.join('+') : x).join('') : '-');
  });
  const chordOf = (evs, tags) => evs.map((e) => tags.indexOf(e));
`;

async function runLive() {
  const { w, errors } = boot();
  await sleep(1200);

  // А. Таб встаёт в СЕРЕДИНУ ряда: рисунки всех четырёх ячеек целы.
  {
    const res = w.eval(`(() => {
      ${SCENE}${SETUP}
      const sq = sections[0].squares[0];
      const keep = sq.events.slice();
      const before = keep.map((e, i) => { const p = rhythmSoundingForEvent(sections[0], sq, e, i); return p.steps.map(x => Array.isArray(x) ? x.join('+') : x).join(''); });
      const moved = dragMoveCommit({ kind: 'cell', secId: 1, sqId: 12, ei: 1 }, { kind: 'cell', secId: 1, sqId: 11, ei: 1 });
      const after = keep.map((e, i) => { const p = rhythmSoundingForEvent(sections[0], sq, e, sq.events.indexOf(e)); return p.steps.map(x => Array.isArray(x) ? x.join('+') : x).join(''); });
      return { moved, before, after,
        events: sq.events.map(e => (e.isTab ? 'TAB' : e.chord) + ':' + e.span),
        tabHasRef: !!songRhythmRolls.refs.get(rhythmRefKey(1, 11, 1)) };
    })()`);
    assert.strictEqual(res.moved, true, 'таб-ячейка встала в ряд');
    assert.deepStrictEqual(Array.from(res.events), ['C:1', 'TAB:2', 'G:1', 'F:1', 'E:1'], 'ряд: таб между C и G');
    assert.deepStrictEqual(Array.from(res.before), ['D_', '_U', 'DU', 'DU'], 'до переноса: D_, _U, фасад, DU');
    assert.deepStrictEqual(Array.from(res.after), ['D_', '_U', 'DU', 'DU'],
      'после переноса каждый рисунок остался у своей ячейки');
    assert.strictEqual(res.tabHasRef, false, 'на таб-ячейке окна ритма нет');
    ok('Таб встал в середину ряда: рисунки соседей не съехали и не пропали');
  }

  // Б. Таб встаёт В НАЧАЛО ряда.
  {
    const res = w.eval(`(() => {
      ${SCENE}${SETUP}
      const sq = sections[0].squares[0];
      const keep = sq.events.slice();
      const before = keep.map((e, i) => { const p = rhythmSoundingForEvent(sections[0], sq, e, i); return p.steps.map(x => Array.isArray(x) ? x.join('+') : x).join(''); });
      dragMoveCommit({ kind: 'cell', secId: 1, sqId: 12, ei: 1 }, { kind: 'cell', secId: 1, sqId: 11, ei: 0 });
      const after = keep.map((e) => { const i = sq.events.indexOf(e), p = rhythmSoundingForEvent(sections[0], sq, e, i); return p.steps.map(x => Array.isArray(x) ? x.join('+') : x).join(''); });
      return { before, after, events: sq.events.map(e => (e.isTab ? 'TAB' : e.chord) + ':' + e.span) };
    })()`);
    assert.deepStrictEqual(Array.from(res.events), ['TAB:2', 'C:1', 'G:1', 'F:1', 'E:1'], 'ряд: таб первым');
    assert.deepStrictEqual(Array.from(res.after), Array.from(res.before), 'рисунки те же');
    ok('Таб встал в начало ряда: рисунки те же');
  }

  // В. Таб встаёт ПЕРЕД широкой ячейкой: её рисунок начинается с того же.
  {
    const res = w.eval(`(() => {
      ${SCENE}${SETUP}
      const wide = sections[0].squares[2];
      const cell0 = wide.events[0];
      const p0 = rhythmSoundingForEvent(sections[0], wide, cell0, 0);
      const before = p0.steps.map(x => Array.isArray(x) ? x.join('+') : x).join('');
      dragMoveCommit({ kind: 'cell', secId: 1, sqId: 12, ei: 1 }, { kind: 'cell', secId: 1, sqId: 13, ei: 0 });
      const i = wide.events.indexOf(cell0);
      const p1 = rhythmSoundingForEvent(sections[0], wide, cell0, i);
      const after = p1.steps.map(x => Array.isArray(x) ? x.join('+') : x).join('');
      return { before, after, span: cell0.span, events: wide.events.map(e => (e.isTab ? 'TAB' : e.chord) + ':' + e.span) };
    })()`);
    assert.deepStrictEqual(Array.from(res.events), ['TAB:2', 'D:2'], 'широкая ячейка стала на 2 доли, таб встал перед ней');
    assert.strictEqual(res.before, 'DUDUDUDU', 'до: рисунок на 4 доли');
    assert.strictEqual(res.after, 'DUDU', 'после: тот же рисунок с того же места, короче на половину');
    ok('Широкая ячейка после вставки таба играет свой рисунок с того же места');
  }

  // Г. Таб уходит из ряда отдельной строкой: рисунки оставшихся целы.
  {
    const res = w.eval(`(() => {
      ${SCENE}${SETUP}
      // Таб-ячейку кладём внутрь ряда 11 — как после переноса.
      dragMoveCommit({ kind: 'cell', secId: 1, sqId: 12, ei: 1 }, { kind: 'cell', secId: 1, sqId: 11, ei: 1 });
      const sq = sections[0].squares[0];
      const keep = sq.events.filter(e => !e.isTab);
      const before = keep.map((e) => { const i = sq.events.indexOf(e), p = rhythmSoundingForEvent(sections[0], sq, e, i); return p.steps.map(x => Array.isArray(x) ? x.join('+') : x).join(''); });
      // Теперь тащим таб-ячейку из ряда в отдельную строку.
      const tabId = sq.id, tabEi = sq.events.findIndex(e => e.isTab);
      dragMoveCommit({ kind: 'cell', secId: 1, sqId: tabId, ei: tabEi }, { kind: 'row', secId: 1, index: 1 });
      const sq2 = sections[0].squares[0];
      const after = keep.map((e) => { const i = sq2.events.indexOf(e); if (i < 0) return 'GONE'; const p = rhythmSoundingForEvent(sections[0], sq2, e, i); return p.steps.map(x => Array.isArray(x) ? x.join('+') : x).join(''); });
      return { before, after, events: sq2.events.map(e => (e.isTab ? 'TAB' : e.chord) + ':' + e.span) };
    })()`);
    assert.deepStrictEqual(Array.from(res.before), ['D_', '_U', 'DU', 'DU'], 'в ряду с табом у каждой ячейки свой рисунок');
    // Сосед слева от таба забирает освободившиеся доли и потому играет
    // ДОЛЬШЕ, но с того же места рулона: прежний рисунок — его начало.
    res.before.forEach((was, i) => {
      const now = res.after[i];
      assert.strictEqual(typeof now, 'string', `ячейка ${i} осталась в ряду`);
      assert(now === was || now.startsWith(was), `рисунок ячейки ${i} начинается там же: «${now}» vs «${was}»`);
    });
    assert.deepStrictEqual(Array.from(res.after), ['D_DUD_', '_U', 'DU', 'DU'], 'рисунки не съехали: длиннее стал только сосед слева');
    ok('Таб ушёл из ряда отдельной строкой: рисунки оставшихся целы');
  }

  // Д. Путь редактора вставки: вставка в чужой ряд и снятие из своего.
  {
    const res = w.eval(`(() => {
      ${SCENE}${SETUP}
      const sq = sections[0].squares[0];
      const keep = sq.events.slice();
      const before = keep.map((e, i) => { const p = rhythmSoundingForEvent(sections[0], sq, e, i); return p.steps.map(x => Array.isArray(x) ? x.join('+') : x).join(''); });
      const notes = [{ start: 0, dur: 1, string: 5, fret: 3 }];
      tabCommitInlineInsertion(sq, 'before', 2, 2, notes, '4/4');
      const afterInsert = keep.map((e) => { const i = sq.events.indexOf(e), p = rhythmSoundingForEvent(sections[0], sq, e, i); return p.steps.map(x => Array.isArray(x) ? x.join('+') : x).join(''); });
      const tabEi = sq.events.findIndex(e => e.isTab);
      tabRemoveInlineCellAt(sections[0], sq, tabEi);
      const afterRemove = keep.map((e) => { const i = sq.events.indexOf(e), p = rhythmSoundingForEvent(sections[0], sq, e, i); return p.steps.map(x => Array.isArray(x) ? x.join('+') : x).join(''); });
      return { before, afterInsert, afterRemove, events: sq.events.map(e => (e.isTab ? 'TAB' : e.chord) + ':' + e.span) };
    })()`);
    assert.deepStrictEqual(Array.from(res.before), ['D_', '_U', 'DU', 'DU'], 'до правки');
    assert.deepStrictEqual(Array.from(res.afterInsert), ['D_', '_U', 'DU', 'DU'], 'после вставки (путь редактора)');
    res.before.forEach((was, i) => {
      const now = res.afterRemove[i];
      assert(now === was || now.startsWith(was), `после снятия рисунок ячейки ${i} с того же места: «${now}» vs «${was}»`);
    });
    assert.deepStrictEqual(Array.from(res.afterRemove), ['D_', '_UDU_U', 'DU', 'DU'],
      'после снятия таба сосед слева забрал доли и играет свой рисунок дальше');
    assert.strictEqual(res.events.length, 4, 'ряд снова из четырёх ячеек');
    ok('Редактор вставки: и вставка в ряд, и снятие из ряда держат рисунки соседей');
  }

  // Е. Отмена возвращает и модель, и рисунки.
  {
    const res = w.eval(`(() => {
      ${SCENE}${SETUP}
      const sq = sections[0].squares[0];
      const before = sq.events.map((e, i) => { const p = rhythmSoundingForEvent(sections[0], sq, e, i); return p.steps.map(x => Array.isArray(x) ? x.join('+') : x).join(''); });
      dragMoveCommit({ kind: 'cell', secId: 1, sqId: 12, ei: 1 }, { kind: 'cell', secId: 1, sqId: 11, ei: 1 });
      undoEdit();
      const sq2 = sections[0].squares[0];
      const undone = sq2.events.map((e, i) => { const p = rhythmSoundingForEvent(sections[0], sq2, e, i); return p.steps.map(x => Array.isArray(x) ? x.join('+') : x).join(''); });
      return { before, undone, events: sq2.events.map(e => (e.isTab ? 'TAB' : e.chord) + ':' + e.span) };
    })()`);
    assert.deepStrictEqual(Array.from(res.events), ['C:1', 'G:1', 'F:1', 'E:1'], 'Ctrl+Z вернул ряд без таба');
    assert.deepStrictEqual(Array.from(res.undone), Array.from(res.before), 'и рисунки прежние');
    ok('Отмена переноса возвращает и ряд, и рисунки');
  }

  // Ж. Сохранение и открытие: рисунки живут в пуле — проверим круговой путь.
  {
    const res = w.eval(`(() => {
      ${SCENE}${SETUP}
      window.prompt = () => 'Ритм 0.896';
      window.confirm = () => true;
      const sq = sections[0].squares[0];
      dragMoveCommit({ kind: 'cell', secId: 1, sqId: 12, ei: 1 }, { kind: 'cell', secId: 1, sqId: 11, ei: 1 });
      const after = sq.events.map((e, i) => { const p = rhythmSoundingForEvent(sections[0], sq, e, i); return p.steps.map(x => Array.isArray(x) ? x.join('+') : x).join(''); });
      saveCurrentSong();
      const stored = JSON.parse(localStorage.getItem('struchord_songs') || '[]');
      loadSong(stored.length - 1);
      const sq2 = sections[0].squares[0];
      const loaded = sq2.events.map((e, i) => { const p = rhythmSoundingForEvent(sections[0], sq2, e, i); return p.steps.map(x => Array.isArray(x) ? x.join('+') : x).join(''); });
      return { after, loaded, events: sq2.events.map(e => (e.isTab ? 'TAB' : e.chord) + ':' + e.span) };
    })()`);
    assert.deepStrictEqual(Array.from(res.events), ['C:1', 'TAB:2', 'G:1', 'F:1', 'E:1'], 'в файл ушёл ряд с табом');
    assert.deepStrictEqual(Array.from(res.loaded), ['D_', 'DUDU', '_U', 'DU', 'DU'],
      'после открытия рисунки стоят на своих ячейках (у таба — фасад секции)');
    assert.deepStrictEqual(Array.from(res.after), Array.from(res.loaded), 'и звучат так же, как до сохранения');
    ok('Сохранение и открытие: рисунки и таб в ряду держатся');
  }

  assert(!errors.length, 'за весь стенд ошибок нет: ' + errors.slice(0, 3).join(' | '));
  ok('Живой стенд 0.896: вставка в середину и в начало, широкая ячейка, уход таба, редактор, отмена и файл');
  w.close();
}

(async () => {
  await runLive();
  console.log(`\n0.896 «Таб-ячейка в ряду не трогает ритм соседей»: ${passed} групп OK`);
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
