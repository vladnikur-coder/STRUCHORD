#!/usr/bin/env node
/**
 * 0.908 · B-33 Регрессионный тест: множественное выделение ячеек и групповые операции.
 *   1. Статика: версии, CSS (.is-cell-multi-selected), songStore cells/(delete|paste),
 *      StruChordTracks.snapshotCellData/restoreCellData, cellSel*, dragMoveCommitMulti.
 *   2. Обычный клик без модификаторов не ломается: открывает круг аккордов / редактор таб-ячейки.
 *   3. Открытый круг аккордов + Shift+клик: владелец круга становится якорем, выделяется
 *      непрерывный линейный диапазон (включая аккорды и строчные таб-ячейки), круг закрывается.
 *   4. Cmd/Ctrl+клик без открытого круга выделяет ячейку-якорь без открытия круга/редактора;
 *      последующие Cmd/Ctrl+клики работают как накопительный toggle ({A} -> {A,B} -> {A,B,C} -> {A,C}).
 *   5. Групповое перетаскивание (dragMoveCommitMulti) и Option-копирование переносят/копируют
 *      всю выбранную группу (в другой такт и в отдельный такт), мигрируют StruChordTracks,
 *      оставляют паузу в опустевшем исходнике и отменяются одним undoEdit().
 *   6. Delete/Backspace (cells/delete), Cmd/Ctrl+C/X/V (cells/paste + restoreCellData),
 *      Escape и клик по пустому пространству + отмена одним шагом Ctrl/Cmd+Z.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = fs.readFileSync(path.join(ROOT, 'STRUCHORD.html'), 'utf8');
const SW = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const README = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
const ROADMAP = fs.readFileSync(path.join(ROOT, 'ROADMAP.md'), 'utf8');
const CHANGELOG = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');

function ok(name) { console.log('  ok ', name); }

// 1. Статика
{
  // 0.909: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  // 0.910: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  assert(HTML.includes('ver 0.911'), 'STRUCHORD.html header is ver 0.910');
  assert(SW.includes("const CACHE_NAME = 'struchord-v911';"), 'sw.js CACHE_NAME is struchord-v910');
  assert(README.includes('`0.911`'), 'README header is 0.909');
  assert(ROADMAP.includes('**0.911**'), 'ROADMAP header is 0.909');
  assert(CHANGELOG.includes('## 0.908'), 'CHANGELOG has 0.908 entry');

  assert(HTML.includes('.chord-wrapper.is-cell-multi-selected'), 'CSS .is-cell-multi-selected exists');
  assert(HTML.includes('function cellSelHandleClick('), 'cellSelHandleClick exists');
  assert(HTML.includes('function handleInlineTabCellClick('), 'handleInlineTabCellClick exists');
  assert(HTML.includes('function dragMoveCommitMulti('), 'dragMoveCommitMulti exists');
  assert(HTML.includes('snapshotCellData:'), 'StruChordTracks.snapshotCellData exists');
  assert(HTML.includes('restoreCellData:'), 'StruChordTracks.restoreCellData exists');
  assert(HTML.includes('cells\\/(delete|paste)'), 'songStore trackStructural includes cells/(delete|paste)');
  ok('Статика 0.908 B-33: версии, CSS, выделение, перенос группы и буфер обмена');
}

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
    },
  });
  const win = dom.window;
  win.requestAnimationFrame = (fn) => setTimeout(fn, 0);
  win.cancelAnimationFrame = (id) => clearTimeout(id);
  return { dom, win, errors };
}

(async () => {
  const { dom, win, errors } = boot();
  for (let i = 0; i < 60 && win.eval("typeof startNewSongFromHome !== 'function'"); i++) {
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.strictEqual(win.eval("typeof startNewSongFromHome"), 'function', 'app booted');

  // 2. Выделение: обычный клик, активный круг + Shift, Cmd/Ctrl накопительный toggle, inline tab-cell, Escape & пустой клик
  {
    const res = JSON.parse(win.eval(`JSON.stringify((() => {
      const check = (cond, msg) => { if (!cond) throw new Error(msg); };
      startNewSongFromHome();
      sections = [{
        id: 1, name: 'Куплет', repeat: 1, bpm: 120, timeSig: '4/4',
        squares: [
          {
            id: 101, repeat: 1, customBeats: null,
            events: [
              { chord: 'Am', span: 4, timeSig: null },
              { chord: 'F', span: 4, timeSig: null },
              { chord: '', span: 4, isTab: true, instrument: 'guitar', beats: 4, timeSig: null, notes: [{ beat: 0, string: 0, fret: 5, dur: 1 }] },
              { chord: 'G', span: 4, timeSig: null },
            ],
          },
          {
            id: 102, repeat: 1, customBeats: null,
            events: [
              { chord: 'C', span: 8, timeSig: null },
              { chord: 'Em', span: 8, timeSig: null },
            ],
          },
        ],
      }];
      nextId = 200;
      render();

      const w = (sqId, ei) => document.querySelector(\`.chord-wrapper[data-sec="1"][data-square="\${sqId}"][data-ei="\${ei}"]\`);

      // Обычный клик открывает круг и не запускает multi-selection
      const inp0 = w(101, 0).querySelector('.chord-input');
      openChordWheel(inp0);
      check(DOM.chordWheelModal.classList.contains('open'), 'wheel opened on normal cell');
      check(cellSelKeys.size === 0, 'no multi-selection while wheel alone is open');

      // Shift+клик по строчной таб-ячейке (101:2) при открытом круге на (101:0):
      // круг закрывается, (101:0) становится якорем, выделяются 0, 1, 2
      handleInlineTabCellClick(1, 101, 2, {
        shiftKey: true, metaKey: false, ctrlKey: false,
        currentTarget: w(101, 2), target: w(101, 2),
        preventDefault() {}, stopPropagation() {},
      });
      check(!DOM.chordWheelModal.classList.contains('open'), 'wheel closed on Shift+Click');
      check(cellSelKeys.size === 3, 'Shift+Click from wheel owner selected 3 cells: ' + cellSelKeys.size);
      check(w(101, 0).classList.contains('is-cell-multi-selected'), 'cell 0 multi-selected');
      check(w(101, 0).classList.contains('is-cell-sel-anchor'), 'cell 0 marked anchor');
      check(w(101, 0).classList.contains('is-cell-sel-join-right') && !w(101, 0).classList.contains('is-cell-sel-join-left'), 'cell 0 joined right');
      check(w(101, 1).classList.contains('is-cell-multi-selected'), 'cell 1 multi-selected');
      check(w(101, 1).classList.contains('is-cell-sel-join-left') && w(101, 1).classList.contains('is-cell-sel-join-right'), 'cell 1 joined both sides');
      check(w(101, 2).classList.contains('is-cell-multi-selected'), 'tab-cell 2 multi-selected');
      check(w(101, 2).classList.contains('is-cell-sel-join-left') && !w(101, 2).classList.contains('is-cell-sel-join-right'), 'tab-cell 2 joined left');
      check(!w(101, 3).classList.contains('is-cell-multi-selected'), 'cell 3 not selected');
      const selBar = document.getElementById('cellSelectionBar');
      check(selBar && selBar.classList.contains('is-open'), 'floating selection bar opened');
      check(selBar.querySelector('.cell-sel-bar-count').textContent === '3 ячейки', 'selection bar count matches');

      // Escape снимает выделение
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      check(cellSelKeys.size === 0, 'Escape cleared selection');
      check(!w(101, 0).classList.contains('is-cell-multi-selected'), 'DOM class cleared on Escape');
      check(!selBar.classList.contains('is-open'), 'selection bar closed on Escape');

      // Cmd/Ctrl+клик без открытого круга выделяет ячейку без открытия круга
      w(101, 0).dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true }));
      check(!DOM.chordWheelModal.classList.contains('open'), 'Cmd+Click did not open chord wheel');
      check(cellSelKeys.size === 1 && cellSelKeys.has('1:101:0'), 'Cmd+Click seeded {0}');

      // Накопительный Cmd+клик добавляет 2 (tab-cell) и 102:1 (Em), затем снимает 101:0
      handleInlineTabCellClick(1, 101, 2, {
        shiftKey: false, metaKey: true, ctrlKey: false,
        currentTarget: w(101, 2), target: w(101, 2),
        preventDefault() {}, stopPropagation() {},
      });
      w(102, 1).dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
      check(cellSelKeys.size === 3, 'cumulative Cmd/Ctrl+Click selected 3 non-contiguous cells');

      w(101, 0).dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true }));
      check(cellSelKeys.size === 2 && !cellSelKeys.has('1:101:0') && cellSelKeys.has('1:101:2') && cellSelKeys.has('1:102:1'),
        'second Cmd+Click toggled off cell 0 while keeping others');

      // Клик по пустому фону снимает выделение
      const secEl = document.querySelector('.section-card');
      secEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      check(cellSelKeys.size === 0, 'background click cleared selection');

      // Shift+клик без открытого круга выделяет первую ячейку как якорь, второй Shift+клик расширяет диапазон через такты
      w(101, 1).dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
      check(cellSelKeys.size === 1 && cellSelKeys.has('1:101:1'), 'initial Shift+Click set anchor');
      w(102, 0).dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
      check(cellSelKeys.size === 4, 'second Shift+Click selected 4 cells across bars: ' + Array.from(cellSelKeys).join(','));

      return { ok: true, size: cellSelKeys.size };
    })())`));
    assert.strictEqual(res.ok, true);
    ok('Выделение: обычный клик, wheel+Shift, Cmd накопительный toggle, tab-cell, Escape и фон');
  }

  // 3. Групповое перетаскивание (dragMoveCommitMulti) и Option-копирование + StruChordTracks + Undo
  {
    const res = JSON.parse(win.eval(`JSON.stringify((() => {
      const check = (cond, msg) => { if (!cond) throw new Error(msg); };
      startNewSongFromHome();
      sections = [
        {
          id: 1, name: 'A', repeat: 1, bpm: 120, timeSig: '4/4',
          squares: [
            {
              id: 101, repeat: 1, customBeats: null,
              events: [
                { chord: 'Am', span: 4, timeSig: null },
                { chord: '', span: 4, isTab: true, instrument: 'guitar', beats: 4, timeSig: null, notes: [{ beat: 0, string: 1, fret: 3, dur: 1 }] },
                { chord: 'G', span: 8, timeSig: null },
              ],
            },
            {
              id: 102, repeat: 1, customBeats: null,
              events: [
                { chord: 'C', span: 16, timeSig: null },
              ],
            },
          ],
        },
        {
          id: 2, name: 'B', repeat: 1, bpm: 120, timeSig: '3/4',
          squares: [
            {
              id: 201, repeat: 1, customBeats: null,
              events: [
                { chord: 'Dm', span: 12, timeSig: null },
              ],
            },
          ],
        },
      ];
      nextId = 300;
      const T = window.StruChordTracks;
      const keysId = T.addTrack('keys', false);
      T.setTrackChord(keysId, '1:101:0', 'Am-cust');
      T.setTrackChord(keysId, '1:101:2', 'G-cust');
      render();

      // Выбираем несмежные ячейки 1:101:0 (Am) и 1:101:2 (G)
      cellSelSetKeys(['1:101:0', '1:101:2'], { secId: 1, sqId: 101, ei: 0 });
      const ordered = cellSelOrderedItems();
      check(ordered.length === 2, '2 ordered selected items');

      // Option-копирование в секцию 2 (3/4), перед Dm (drop.kind = 'cell', ei = 0)
      const stCopy = {
        kind: 'chord', secId: 1, sqId: 101, ei: 0,
        sec: sections[0], copy: true,
        multiItems: ordered,
        multiKeys: new Set(ordered.map((m) => m.key)),
        multiTitle: 'Am · G',
      };
      const copied = dragMoveCommit(stCopy, { kind: 'cell', secId: 2, sqId: 201, ei: 0 });
      check(copied === true, 'multi Option-copy committed');
      check(sections[0].squares[0].events.length === 3, 'source square intact after Option-copy');
      check(sections[1].squares[0].events.map((e) => e.chord).join(',') === 'Am,G,Dm',
        'dest square got copied group: ' + sections[1].squares[0].events.map((e) => e.chord).join(','));
      check(T.track(keysId).chords['2:201:0'] === 'Am-cust' && T.track(keysId).chords['2:201:1'] === 'G-cust',
        'StruChordTracks cloned to copied group');
      check(cellSelKeys.has('2:201:0') && cellSelKeys.has('2:201:1'), 'selection moved to copied cells');

      // Один шаг Undo откатывает всю групповую копию
      undoEdit();
      check(sections[1].squares[0].events.map((e) => e.chord).join(',') === 'Dm', '1 Undo reverted group copy');
      check(T.track(keysId).chords['2:201:0'] === 'Dm' && !T.track(keysId).chords['2:201:1'], 'track data restored to Dm on Undo');
      window.__b33KeysId = keysId;
      return { ok: true };
    })())`));
    assert.strictEqual(res.ok, true);

    await new Promise((r) => setTimeout(r, 30));

    const res2 = JSON.parse(win.eval(`JSON.stringify((() => {
      const check = (cond, msg) => { if (!cond) throw new Error(msg); };
      const T = window.StruChordTracks;
      const keysId = window.__b33KeysId;

      // Теперь обычный групповой перенос (Am + inline tab-cell) в новый такт (drop.kind = 'row')
      cellSelSetKeys(['1:101:0', '1:101:1'], { secId: 1, sqId: 101, ei: 0 });
      const ordered2 = cellSelOrderedItems();
      const stMove = {
        kind: 'chord', secId: 1, sqId: 101, ei: 0,
        sec: sections[0], copy: false,
        multiItems: ordered2,
        multiKeys: new Set(ordered2.map((m) => m.key)),
        multiTitle: 'Am · TAB',
      };
      const moved = dragMoveCommit(stMove, { kind: 'row', secId: 1, index: 2 });
      check(moved === true, 'multi move to new row committed');
      check(sections[0].squares.length === 3, 'section 1 now has 3 squares');
      check(sections[0].squares[0].events.map((e) => e.chord).join(',') === 'G', 'source kept G');
      const newSq = sections[0].squares[2];
      check(newSq.events.length === 2 && newSq.events[0].chord === 'Am' && isInlineTabEvent(newSq.events[1]),
        'new square received Am + inline tab-cell');
      check(T.track(keysId).chords['1:' + newSq.id + ':0'] === 'Am-cust', 'track data migrated to new square');

      // Перенос единственных ячеек такта оставляет паузу
      cellSelSetKeys(['1:' + newSq.id + ':0', '1:' + newSq.id + ':1'], { secId: 1, sqId: newSq.id, ei: 0 });
      const ordered3 = cellSelOrderedItems();
      const stMoveEmpty = {
        kind: 'chord', secId: 1, sqId: newSq.id, ei: 0,
        sec: sections[0], copy: false,
        multiItems: ordered3,
        multiKeys: new Set(ordered3.map((m) => m.key)),
        multiTitle: 'Am · TAB',
      };
      dragMoveCommit(stMoveEmpty, { kind: 'cell', secId: 1, sqId: 102, ei: 1 });
      check(newSq.events.length === 1 && newSq.events[0].chord === '', 'emptied square left with rest');
      check(sections[0].squares[1].events.length === 3 && sections[0].squares[1].events[1].chord === 'Am',
        'dest square 102 received group after C');

      // Откат до исходного состояния
      undoEdit();
      undoEdit();
      check(sections[0].squares.length === 2 && sections[0].squares[0].events.length === 3, 'undo restored original layout');
      return { ok: true };
    })())`));
    assert.strictEqual(res2.ok, true);
    ok('Групповой drag-move, Option-copy, миграция StruChordTracks, пауза и 1-шаговый Undo');
  }

  await new Promise((r) => setTimeout(r, 30));

  // 4. Delete/Backspace, Cmd+C / Cmd+X / Cmd+V + сохранение данных дорожек + Undo
  {
    const res = JSON.parse(win.eval(`JSON.stringify((() => {
      const check = (cond, msg) => { if (!cond) throw new Error(msg); };
      startNewSongFromHome();
      sections = [{
        id: 1, name: 'Куплет', repeat: 1, bpm: 120, timeSig: '4/4',
        squares: [
          {
            id: 101, repeat: 1, customBeats: null,
            events: [
              { chord: 'Am', span: 4, timeSig: null },
              { chord: 'F', span: 4, timeSig: null },
              { chord: 'C', span: 4, timeSig: null },
              { chord: 'G', span: 4, timeSig: null },
            ],
          },
          {
            id: 102, repeat: 1, customBeats: null,
            events: [
              { chord: 'Dm', span: 8, timeSig: null },
              { chord: '', span: 8, timeSig: null },
            ],
          },
        ],
      }];
      nextId = 200;
      const T = window.StruChordTracks;
      const keysId = T.addTrack('keys', false);
      T.setTrackChord(keysId, '1:101:1', 'F-voicing');
      T.setTrackChord(keysId, '1:101:2', 'C-voicing');
      render();

      // Выбираем F (101:1) и C (101:2) -> Cmd+C
      cellSelSetKeys(['1:101:1', '1:101:2'], { secId: 1, sqId: 101, ei: 1 });
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', code: 'KeyC', metaKey: true, bubbles: true }));
      check(cellSelClipboard && cellSelClipboard.items.length === 2, 'Cmd+C copied 2 items');

      // Выбираем пустую ячейку (102:1) -> Cmd+V (должна заменить пустую одиночную ячейку!)
      cellSelSetKeys(['1:102:1'], { secId: 1, sqId: 102, ei: 1 });
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', code: 'KeyV', metaKey: true, bubbles: true }));
      check(sections[0].squares[1].events.map((e) => e.chord).join(',') === 'Dm,F,C',
        'Cmd+V replaced single empty cell: ' + sections[0].squares[1].events.map((e) => e.chord).join(','));
      check(T.track(keysId).chords['1:102:1'] === 'F-voicing' && T.track(keysId).chords['1:102:2'] === 'C-voicing',
        'Cmd+V restored StruChordTracks data');
      check(cellSelKeys.has('1:102:1') && cellSelKeys.has('1:102:2'), 'pasted cells became selected');

      // Undo в 1 шаг откатывает вставку
      undoEdit();
      check(sections[0].squares[1].events.map((e) => e.chord).join(',') === 'Dm,', '1 Undo reverted Cmd+V');
      window.__b33KeysId4 = keysId;
      return { ok: true };
    })())`));
    assert.strictEqual(res.ok, true);

    await new Promise((r) => setTimeout(r, 30));

    const res2 = JSON.parse(win.eval(`JSON.stringify((() => {
      const check = (cond, msg) => { if (!cond) throw new Error(msg); };
      const T = window.StruChordTracks;
      const keysId = window.__b33KeysId4;

      // Cmd+X вырезает (101:1, 101:2) и вставляет в конец (102:0 -> после Dm)
      cellSelSetKeys(['1:101:1', '1:101:2'], { secId: 1, sqId: 101, ei: 1 });
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', code: 'KeyX', metaKey: true, bubbles: true }));
      check(sections[0].squares[0].events.map((e) => e.chord).join(',') === 'Am,G', 'Cmd+X removed F,C from 101');
      check(cellSelKeys.size === 0, 'selection cleared after cut');

      cellSelSetKeys(['1:102:0'], { secId: 1, sqId: 102, ei: 0 });
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', code: 'KeyV', ctrlKey: true, bubbles: true }));
      check(sections[0].squares[1].events.map((e) => e.chord).join(',') === 'Dm,F,C,',
        'Ctrl+V inserted after Dm: ' + sections[0].squares[1].events.map((e) => e.chord).join(','));
      check(T.track(keysId).chords['1:102:1'] === 'F-voicing' && T.track(keysId).chords['1:102:2'] === 'C-voicing',
        'Cut+Paste restored snapshotCellData track voicings');

      // Delete/Backspace удаляет выбранную группу и откатывается 1 Undo
      cellSelSetKeys(['1:102:1', '1:102:2'], { secId: 1, sqId: 102, ei: 1 });
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
      check(sections[0].squares[1].events.map((e) => e.chord).join(',') === 'Dm,', 'Backspace deleted group');
      undoEdit();
      check(sections[0].squares[1].events.map((e) => e.chord).join(',') === 'Dm,F,C,', '1 Undo restored deleted group');

      return { ok: true };
    })())`));
    assert.strictEqual(res2.ok, true);
    ok('Delete/Backspace, Cmd/Ctrl+C/X/V, восстановление StruChordTracks и 1-шаговый Undo');
  }

  assert.deepStrictEqual(errors, [], 'no jsdom errors');
  console.log('\n0.908 B-33 «Выделение нескольких ячеек и групповые операции»: 4 группы OK');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
