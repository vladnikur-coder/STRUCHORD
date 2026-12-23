#!/usr/bin/env node
'use strict';
/**
 * 0.909 · ★ хвата (итерация) — часть 2: хранение ★ и черновик в localStorage.
 *
 * Проверяет реальные пользовательские пути в живом jsdom (без подмены внутренних
 * переменных IIFE — только кнопки UI, публичные window.* и localStorage):
 *  1. Двойное хранение:
 *     - клик ★ меняет Map starredFingerings и сразу пишет черновик под ключом
 *       localStorage['starredFingerings'] = JSON { fingerprint, items } —
 *       при этом СОХРАНЁННЫЙ JSON песни в localStorage['struchord_songs']
 *       от клика ★ НЕ перезаписывается, стоящая ячейка не меняется;
 *     - при «Сохранить» песни звёздочки попадают в JSON самой записи библиотеки
 *       (song.starredFingerings — массив пар [ключ, {shape,...}]);
 *     - при 0 ★ ключа localStorage['starredFingerings'] НЕТ (=== null) и поля
 *       'starredFingerings' НЕТ в сериализованной песне библиотеки
 *       (контракт побитовой сериализации b39-ukulele-stage3-0872).
 *  2. Несохранённые ★ переживают перезагрузку страницы (свежий JSDOM с тем же LS):
 *     - открытие ТОЙ ЖЕ записи библиотеки кнопкой [data-song-index="0"] возвращает ★,
 *       и ★ применяется при ручном вводе этого аккорда в новую ячейку;
 *     - простой уход на главную кнопкой #editorHomeBtn (без нажатия «Не сохранять»)
 *       и возврат в ту же песню библиотеки сохраняют ★;
 *     - но ★ НЕ текут в другую песню библиотеки (открытие песни B гасит ★ песни A
 *       и оставляет LS-ключ 'starredFingerings' пустым/удалённым).
 *  3. Очистка несохранённого черновика на всех заявленных путях:
 *     - «Новая песня» (реальный клик по кнопке #homeNewSongBtn) → Map пуста и LS-ключ null;
 *     - «Не сохранять» в диалоге несохранённых изменений (клик #editorHomeBtn →
 *       реальная кнопка «Не сохранять») → и Map пуста, и LS-ключ null, и после
 *       перезагрузки песня из библиотеки открывается без этих звёздочек;
 *     - заменяющий импорт .struchord (importSong(new File(...))):
 *       (а) файл БЕЗ starredFingerings → старые ★ не текут, LS-ключ удалён;
 *       (б) файл СО СВОИМИ starredFingerings (в т.ч. слэш C/G) → взяты строго ★
 *           из файла (и LS-черновик старой песни удалён), старые ★ песни A нет;
 *     - ветки append в midiApplyImport / gp35ApplyImport НЕ зовут очистку черновика
 *       (очистка стоит только в заменяющей ветке, проверка структуры кода).
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = fs.readFileSync(path.join(ROOT, 'STRUCHORD.html'), 'utf8');

let passed = 0;
function ok(msg) {
  passed++;
  console.log('  ok  ' + msg);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function mkSong(title, chords, starList) {
  const events = chords.map((c, i) => ({
    chord: c, span: 4, timeSig: null,
    ...(i === 0 && c === 'Am' ? { fingering: 'x,0,2,2,1,3' } : {}),
  }));
  return {
    schemaVersion: 9,
    metadata: { title, artist: 'StarGroup' },
    bpm: 120,
    globalTimeSig: '4/4',
    globalKey: 'C',
    keyMode: 'manual',
    tuning: 'e-std',
    tuningNotes: null,
    parts: [],
    ...(starList && starList.length ? { starredFingerings: starList } : {}),
    sections: [{ id: 101, type: 'Verse', repeat: 1, key: 'C', squares: [{ id: 102, repeat: 1, beats: 4, events }] }],
  };
}

function inlineDeps() {
  let raw = HTML;
  for (const f of ['keyboard-audio.js', 'keyboard-accompaniment.js']) {
    const tag = `<script src="./${f}"></script>`;
    if (raw.includes(tag)) raw = raw.replace(tag, () => `<script>${fs.readFileSync(path.join(ROOT, f), 'utf8')}</script>`);
  }
  return raw;
}

const RAW_HTML = inlineDeps();

function makeDom(seedLS, url = 'https://localhost/') {
  const errs = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => {
    if (!/Could not parse CSS|Not implemented/.test(e.message)) errs.push(e.message);
  });
  const dom = new JSDOM(RAW_HTML, {
    url,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(win) {
      win.TextEncoder = TextEncoder;
      win.TextDecoder = TextDecoder;
      win.matchMedia = () => ({
        matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {},
      });
      win.HTMLCanvasElement.prototype.getContext = () => ({
        font: '', measureText: () => ({ width: 8 }),
        clearRect() {}, beginPath() {}, arc() {}, fill() {}, stroke() {},
        moveTo() {}, lineTo() {}, closePath() {}, save() {}, restore() {}, translate() {}, rotate() {},
        fillText() {}, strokeText() {}, setTransform() {}, scale() {},
        createLinearGradient: () => ({ addColorStop() {} }),
      });
      win.Element.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 80, width: 200, height: 80 });
      win.Element.prototype.scrollIntoView = () => {};
      win.confirm = () => true;
      win.alert = () => {};
      win.localStorage.setItem('struchord-default-instrument', 'guitar');
      for (const [k, v] of Object.entries(seedLS || {})) {
        if (v !== null && v !== undefined) win.localStorage.setItem(k, String(v));
      }
    },
  });
  return { dom, w: dom.window, doc: dom.window.document, errs };
}

function snapshotLS(w) {
  return w.eval('Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)]))');
}

function click(w, el, name) {
  assert(el, 'кнопка существует: ' + (name || ''));
  el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
}

function openLibrarySongByButton(ctx, index) {
  const btn = ctx.doc.querySelector(`[data-home-action="open"][data-song-index="${index}"]`);
  assert(btn, `на главной библиотеке есть кнопка открытия песни data-song-index="${index}"`);
  click(ctx.w, btn, `open song ${index}`);
}

async function starChordInTooltip(ctx, chordName) {
  const key = await showTipAndGetStar(ctx, chordName);
  assert(key.btn, `звёздочка показана в главном тултипе для ${chordName}`);
  click(ctx.w, key.btn, 'tooltip star');
  await sleep(100);
  return ctx.w.eval(`starredFingerings.get(starredFingeringKey(${JSON.stringify(chordName)})) ? starredFingerings.get(starredFingeringKey(${JSON.stringify(chordName)})).shape.slice() : null`);
}

async function showTipAndGetStar(ctx, chordName) {
  ctx.w.eval(`(function(){
    const wrap = [...document.querySelectorAll('.chord-wrapper')].find((el) => {
      const inp = el.querySelector('.chord-input');
      return inp && inp.value === ${JSON.stringify(chordName)};
    }) || document.querySelector('.chord-wrapper');
    window.__starTipWrap = wrap;
    showFingeringTooltip(${JSON.stringify(chordName)}, wrap, false);
  })()`);
  await sleep(90);
  const tip = ctx.doc.getElementById('fingering-tooltip');
  return { tip, btn: tip && tip.querySelector('.tooltip-star-btn') };
}

function findDiscardButton(w, doc) {
  const overlays = [...doc.querySelectorAll('.home-screen-modal-overlay')].filter((o) => w.getComputedStyle(o).display !== 'none');
  for (let i = overlays.length - 1; i >= 0; i--) {
    const btn = [...overlays[i].querySelectorAll('button')].find((b) => b.textContent.trim() === 'Не сохранять');
    if (btn) return btn;
  }
  return [...doc.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'Не сохранять').pop() || null;
}

async function main() {
  const songA = mkSong('Star Alpha', ['Am', 'G', 'C']);
  const songB = mkSong('Star Beta', ['Dm', 'F', 'E']);
  const libInitial = JSON.stringify([songA, songB]);
  const seed = { struchord_songs: libInitial };

  let ctx = makeDom(seed, 'https://localhost/');
  try {
    await sleep(800);
    assert.strictEqual(ctx.errs.length, 0, 'первое окно поднялось без ошибок: ' + ctx.errs.join(' | '));

    // --- 1. Открытие песни A из библиотеки и постановка ★ кликом ---
    assert(ctx.doc.querySelector('[data-home-action="open"][data-song-index="0"]'), 'библиотека нарисовала обе песни (кнопка песни 0)');
    openLibrarySongByButton(ctx, 0);
    await sleep(350);
    assert.strictEqual(ctx.w.eval('starredFingerings.size'), 0, 'у свежей песни A из библиотеки пока 0 ★');
    assert.strictEqual(ctx.w.localStorage.getItem('starredFingerings'), null, 'до клика ★ ключа localStorage["starredFingerings"] нет');
    const ev0Before = ctx.w.eval('sections[0].squares[0].events[0].fingering || null');
    assert.strictEqual(ev0Before, 'x,0,2,2,1,3', 'у стоящей ячейки Am свой исходный fingering x,0,2,2,1,3');

    const shapeStarAm = await starChordInTooltip(ctx, 'Am');
    assert(Array.isArray(shapeStarAm) && shapeStarAm.length === 6, 'клик ★ записал в Map starredFingerings 6-струнный хват Am');
    assert.strictEqual(ctx.w.eval('starredFingerings.size'), 1, 'в памяти ровно 1 ★');
    assert.strictEqual(ctx.w.eval('starredFingerings.has(starredFingeringKey("Am"))'), true, 'ключ ★ — starredFingeringKey("Am") без привязки к тональности песни');

    const lsDraftRaw = ctx.w.localStorage.getItem('starredFingerings');
    assert(lsDraftRaw !== null, 'клик ★ ЗАПИСАЛ отдельный ключ localStorage["starredFingerings"] (дефект прототипа исправлен)');
    const lsDraft = JSON.parse(lsDraftRaw);
    assert(lsDraft && typeof lsDraft.fingerprint === 'string' && lsDraft.fingerprint.length > 0, 'у черновика в LS есть строковый fingerprint записи библиотеки');
    assert(Array.isArray(lsDraft.items) && lsDraft.items.length === 1, 'в черновике LS ровно одна звезда в items');
    assert.strictEqual(lsDraft.items[0][0], ctx.w.eval('starredFingeringKey("Am")'), 'ключ звезды в items совпадает с starredFingeringKey("Am")');
    assert.deepStrictEqual(Array.from(lsDraft.items[0][1].shape), Array.from(shapeStarAm), 'форма в LS совпадает с формой ★ в памяти');

    assert.strictEqual(ctx.w.localStorage.getItem('struchord_songs'), libInitial, 'клик ★ НЕ перезаписывает сохранённый JSON песни в localStorage["struchord_songs"]');
    assert.strictEqual(ctx.w.eval('sections[0].squares[0].events[0].fingering || null'), 'x,0,2,2,1,3', 'хват стоящей ячейки Am не изменился после клика ★');
    ok('Клик ★ пишет LS-ключ "starredFingerings" ({fingerprint, items}), но не трогает struchord_songs и стоящую ячейку');

    // --- 2. Перезагрузка страницы (новый JSDOM с тем же localStorage) → открытие песни A ---
    const libSnapshotBeforeReload = ctx.w.localStorage.getItem('struchord_songs');
    const lsSnap = snapshotLS(ctx.w);
    ctx.w.close();
    ctx = makeDom(lsSnap, 'https://localhost/');
    await sleep(800);
    assert.strictEqual(ctx.errs.length, 0, 'второе окно (после «перезагрузки») поднялось без ошибок: ' + ctx.errs.join(' | '));

    openLibrarySongByButton(ctx, 0);
    await sleep(350);
    assert.strictEqual(ctx.w.eval('starredFingerings.size'), 1, 'после перезагрузки и открытия песни A несохранённая ★ восстановлена в памяти');
    assert.strictEqual(ctx.w.eval('starredFingerings.has(starredFingeringKey("Am"))'), true, '★ для Am восстановлена в текущем строе');
    assert.strictEqual(ctx.w.localStorage.getItem('struchord_songs'), libSnapshotBeforeReload, 'при этом сохранённая запись песни A в библиотеке не менялась — восстановил именно LS-черновик');
    ok('Несохранённые ★ переживают перезагрузку (новый JSDOM) и открытие той же записи библиотеки кнопкой');

    // --- 3. Простой уход на главную (#editorHomeBtn) с возвратом в песню A ---
    assert.strictEqual(ctx.w.eval('window.hasUnsavedChanges()'), false, 'после открытия песни A с восстановленным LS-черновиком сессия помечена сохранённой');
    click(ctx.w, ctx.doc.getElementById('editorHomeBtn'), '#editorHomeBtn');
    await sleep(180);
    const shownModals = [...ctx.doc.querySelectorAll('.home-screen-modal-overlay')].filter((o) => ctx.w.getComputedStyle(o).display !== 'none');
    assert.strictEqual(shownModals.length, 0, 'простой уход на главную кнопкой #editorHomeBtn прошёл без модалки «Не сохранять»');
    assert(ctx.w.localStorage.getItem('starredFingerings') !== null, 'LS-черновик остался в localStorage при простом уходе на главную');

    openLibrarySongByButton(ctx, 0);
    await sleep(300);
    assert.strictEqual(ctx.w.eval('starredFingerings.size'), 1, 'после простого ухода на главную и возврата кнопкой песни A ★ на месте');
    assert(ctx.w.localStorage.getItem('starredFingerings') !== null, 'и LS-черновик снова подтверждён для этой песни');

    // Проверяем применение восстановленной ★ при ручном вводе (с реальной сменой имени) и при этом без потери старых ячеек:
    const manualAfterReload = ctx.w.eval(`(function(){
      const T = window.StruChordTracks; T.setActive(T.state().mainTrackId);
      T.setInstrument(T.state().mainTrackId, 'guitar');
      const sec = sections[0], sq = sec.squares[0];
      const ev = sq.events[1]; // второе событие у песни A — G
      const old0 = sq.events[0].fingering || null;
      setManualInputChord(ev, 'Am', { secId: sec.id, sqId: sq.id, ei: 1 });
      return { old0, chord: ev.chord, fing: ev.fingering || null };
    })()`);
    assert.strictEqual(manualAfterReload.chord, 'Am', 'имя во второй ячейке песни A сменилось G → Am');
    assert.strictEqual(manualAfterReload.fing, shapeStarAm.join(','), 'после перезагрузки восстановленная ★ ставит свой хват новым вхождениям Am');
    assert.strictEqual(manualAfterReload.old0, 'x,0,2,2,1,3', 'стоящая первая ячейка Am по-прежнему хранит свой хват x,0,2,2,1,3');

    // Уходим на главную, не выбирая «Не сохранять» (клик «Остаться» закрывает диалог и сохраняет ★ в текущей сессии),
    // затем покажем главный экран через openHomeScreen() после «Сохранить»? Нет — для чистого теста «не текут в другую песню»
    // открываем песню B прямо из библиотеки публичным loadSong(1):
    ctx.w.loadSong(1);
    await sleep(300);
    const titleValB = ctx.doc.getElementById('songTitle').value;
    assert(titleValB.includes('Star Beta'), `открылась песня B («${titleValB}»), а не A`);
    assert.strictEqual(ctx.w.eval('starredFingerings.size'), 0, 'в песне B звёздочек песни A НЕТ (0 ★)');
    assert.strictEqual(ctx.w.localStorage.getItem('starredFingerings'), null, 'после открытия песни B (0 ★) ключ localStorage["starredFingerings"] удалён');

    const manualOnB = ctx.w.eval(`(function(){
      const T = window.StruChordTracks; T.setActive(T.state().mainTrackId);
      T.setInstrument(T.state().mainTrackId, 'guitar');
      const sec = sections[0], sq = sec.squares[0], ev = sq.events[0];
      setManualInputChord(ev, 'Am', { secId: sec.id, sqId: sq.id, ei: 0 });
      return { chord: ev.chord, fing: ev.fingering || null };
    })()`);
    assert.strictEqual(manualOnB.chord, 'Am', 'на песне B ручной ввод Am прошёл');
    assert.notStrictEqual(manualOnB.fing, shapeStarAm.join(','), `хват ★ песни A (${shapeStarAm.join(',')}) НЕ протёк в песню B`);
    ok('Простой уход на главную с возвратом и приоритет ★ после перезагрузки работают; в другую песню B звёзды НЕ текут');

    // --- 4. «Новая песня» реальным кликом по кнопке #homeNewSongBtn с главного экрана ---
    // Откроем песню A и поставим ★ (LS-черновик в localStorage снова заполнится):
    ctx.w.loadSong(0);
    await sleep(300);
    await starChordInTooltip(ctx, 'Am');
    assert.strictEqual(ctx.w.localStorage.getItem('starredFingerings') !== null, true, 'перед уходом на главную в LS есть черновик ★');
    // Повторно ставим сессию «сохранённой» лишь в памяти нельзя — уйдём на главную через диалог кнопкой «Сохранить» нельзя (сохранит ★).
    // Поэтому для теста #homeNewSongBtn ставим ★ в песне A, возвращаемся на главную через штатный переход без discard:
    // используем window.openHomeScreen() — если откроется диалог, просто перейдём на главную через кнопку библиотеки? Нет:
    // клик #homeNewSongBtn работает из ЛЮБОЙ точки, где он видим. Проверим кликом по нему на главной библиотеки после «Остаться»:
    ctx.w.openHomeScreen();
    await sleep(150);
    {
      const ovs = [...ctx.doc.querySelectorAll('.home-screen-modal-overlay')].filter((o) => ctx.w.getComputedStyle(o).display !== 'none');
      if (ovs.length) {
        const stayBtn = [...ovs[ovs.length - 1].querySelectorAll('button')].find((b) => b.textContent.trim() === 'Остаться');
        assert(stayBtn, 'в диалоге есть кнопка «Остаться»');
        click(ctx.w, stayBtn, 'Остаться');
        await sleep(120);
      }
    }
    assert.strictEqual(ctx.w.eval('starredFingerings.size'), 1, 'выбор «Остаться» в диалоге сохраняет ★ в песне');
    // Уйти на главную без «Не сохранять» для реального клика #homeNewSongBtn: кнопка #homeNewSongBtn видна на главном экране,
    // но у неё есть inline onclick="startNewSongFromHome()". Нажимаем её напрямую как DOM-кнопку:
    const btnNew = ctx.doc.getElementById('homeNewSongBtn');
    assert(btnNew, 'кнопка «Новая песня» #homeNewSongBtn найдена в DOM');
    assert((btnNew.getAttribute('onclick') || '').includes('startNewSongFromHome()'), '#homeNewSongBtn вызывает startNewSongFromHome()');
    click(ctx.w, btnNew, '#homeNewSongBtn');
    await sleep(250);
    assert.strictEqual(ctx.w.eval('starredFingerings.size'), 0, 'клик «Новая песня» очищает ★ в памяти');
    assert.strictEqual(ctx.w.localStorage.getItem('starredFingerings'), null, 'клик «Новая песня» удаляет ключ localStorage["starredFingerings"]');

    // Ещё раз, чтобы убедиться, что LS-ключ действительно был не null до этого клика и обнулился именно кнопкой:
    ctx.w.loadSong(0);
    await sleep(300);
    await starChordInTooltip(ctx, 'Am');
    assert(ctx.w.localStorage.getItem('starredFingerings') !== null, 'перед кнопкой #homeNewSongBtn ★ и LS-ключ снова поставлены');
    click(ctx.w, ctx.doc.getElementById('homeNewSongBtn'), '#homeNewSongBtn (повтор)');
    await sleep(250);
    assert.strictEqual(ctx.w.eval('starredFingerings.size'), 0, 'повторный клик «Новая песня» снова очищает Map ★');
    assert.strictEqual(ctx.w.localStorage.getItem('starredFingerings'), null, 'повторный клик «Новая песня» снова удаляет LS-ключ');
    ok('«Новая песня» (#homeNewSongBtn) очищает несохранённые ★ в памяти и ключ localStorage["starredFingerings"]');

    // --- 5. «Не сохранять» через реальную модалку (#editorHomeBtn → «Не сохранять») ---
    ctx.w.loadSong(0);
    await sleep(300);
    await starChordInTooltip(ctx, 'Am');
    assert.strictEqual(ctx.w.eval('starredFingerings.size'), 1, 'поставили ★ перед диалогом «Не сохранять»');
    assert(ctx.w.localStorage.getItem('starredFingerings') !== null, 'черновик в LS есть перед диалогом');
    click(ctx.w, ctx.doc.getElementById('editorHomeBtn'), '#editorHomeBtn');
    await sleep(150);
    const discardBtn = findDiscardButton(ctx.w, ctx.doc);
    assert(discardBtn, 'в модалке несохранённых изменений появилась кнопка «Не сохранять»');
    click(ctx.w, discardBtn, 'Не сохранять');
    await sleep(250);
    assert.strictEqual(ctx.w.eval('starredFingerings.size'), 0, '«Не сохранять» очистила ★ из песни');
    assert.strictEqual(ctx.w.localStorage.getItem('starredFingerings'), null, '«Не сохранять» удалила черновик localStorage["starredFingerings"]');

    // Перезагрузка после «Не сохранять» — черновик не воскресает:
    const snapAfterDiscard = snapshotLS(ctx.w);
    ctx.w.close();
    ctx = makeDom(snapAfterDiscard, 'https://localhost/');
    await sleep(800);
    openLibrarySongByButton(ctx, 0);
    await sleep(300);
    assert.strictEqual(ctx.w.eval('starredFingerings.size'), 0, 'после перезагрузки песня A открывается без сброшенных «Не сохранять» звёздочек');
    assert.strictEqual(ctx.w.localStorage.getItem('starredFingerings'), null, 'после перезагрузки LS-ключ остаётся null');
    ok('«Не сохранять» удаляет несохранённые ★ и LS-черновик (переживают перезагрузку уже только сохранённые ★)');

    // --- 6. Сохранение ★ в JSON песни («Сохранить») и контракт «0 ★ → нет поля» ---
    // Вернём песне A ★ и нажмём «Сохранить» в модалке — в библиотеке (struchord_songs) должна появиться starredFingerings!
    await starChordInTooltip(ctx, 'Am');
    assert.strictEqual(ctx.w.eval('starredFingerings.size'), 1, 'поставили ★ перед «Сохранить»');
    const libLenBeforeSave = JSON.parse(ctx.w.localStorage.getItem('struchord_songs')).length;
    click(ctx.w, ctx.doc.getElementById('editorHomeBtn'), '#editorHomeBtn');
    await sleep(150);
    let saveBtn = null;
    {
      const ovs = [...ctx.doc.querySelectorAll('.home-screen-modal-overlay')].filter((o) => ctx.w.getComputedStyle(o).display !== 'none');
      for (const o of ovs) {
        const b = [...o.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Сохранить');
        if (b) saveBtn = b;
      }
      if (!saveBtn) saveBtn = [...ctx.doc.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Сохранить');
    }
    assert(saveBtn, 'кнопка «Сохранить» в модалке найдена');
    click(ctx.w, saveBtn, 'Сохранить в модалке');
    await sleep(500);
    const libAfterSave = JSON.parse(ctx.w.localStorage.getItem('struchord_songs'));
    assert(Array.isArray(libAfterSave) && libAfterSave.length >= libLenBeforeSave - 1, 'библиотека в LS обновилась (saveCurrentSong отработал)');
    // Находим сохранённую запись нашей песни Alpha:
    const savedAlpha = libAfterSave.find((s) => s && s.metadata && s.metadata.title === 'Star Alpha');
    assert(savedAlpha, 'запись «Star Alpha» найдена в struchord_songs после сохранения');
    assert(Array.isArray(savedAlpha.starredFingerings) && savedAlpha.starredFingerings.length === 1,
      'В JSON песни записи библиотеки появился массив starredFingerings ровно с 1 ★');
    assert.deepStrictEqual(Array.from(savedAlpha.starredFingerings[0][1].shape), Array.from(shapeStarAm),
      'В JSON песни сохранилась правильная форма хвата ★ (shape)');

    // Перезагрузка при наличии сохранённых ★ в самой записи (даже после очистки LS-черновика) — ★ приходят из JSON песни:
    ctx.w.localStorage.removeItem('starredFingerings');
    const snapSavedSong = snapshotLS(ctx.w);
    ctx.w.close();
    ctx = makeDom(snapSavedSong, 'https://localhost/');
    await sleep(800);
    const libSavedArr = JSON.parse(ctx.w.localStorage.getItem('struchord_songs'));
    const alphaIdx = libSavedArr.findIndex((s) => s && s.metadata && s.metadata.title === 'Star Alpha');
    assert(alphaIdx >= 0, 'индекс Star Alpha найден');
    ctx.w.loadSong(alphaIdx);
    await sleep(300);
    assert.strictEqual(ctx.w.eval('starredFingerings.size'), 1, 'Сохранённая ★ грузится из JSON песни (song.starredFingerings) при открытии из библиотеки');
    ok('Поле song.starredFingerings в JSON библиотечной записи хранит сохранённые ★ и загружается при открытии песни');

    // Контракт 0 ★: у песни B нет звёздочек → при сохранении поля НЕТ вовсе и LS-ключа нет:
    ctx.w.loadSong(1); // песня B (Star Beta, без ★)
    await sleep(300);
    assert.strictEqual(ctx.w.eval('starredFingerings.size'), 0, 'у песни B 0 ★');
    ctx.w.saveCurrentSong();
    await sleep(400);
    const libB = JSON.parse(ctx.w.localStorage.getItem('struchord_songs'));
    const betaSaved = libB.find((s) => s && s.metadata && s.metadata.title === 'Star Beta');
    assert(betaSaved, 'Star Beta сохранена в struchord_songs');
    assert.strictEqual(Object.prototype.hasOwnProperty.call(betaSaved, 'starredFingerings'), false,
      'контракт b39-ukulele-stage3: при 0 ★ поле starredFingerings в JSON песни НЕ пишется вовсе');
    assert.strictEqual(ctx.w.localStorage.getItem('starredFingerings'), null, 'при 0 ★ в LS нет ключа "starredFingerings"');
    ok('Контракт «0 ★»: ключа в localStorage нет (null), поля starredFingerings в JSON песни нет (побитовая совместимость)');

    // --- 7. Заменяющий импорт .struchord (importSong(File)): старый черновик не течёт, ★ берутся строго из файла ---
    // Подготовка: песня A с ★ Am открыта и её LS-черновик записан (в библиотеке у A теперь тоже есть сохранённая ★ —
    // поэтому проверять будем ещё строже: чтобы после импорта и LS, и Map не содержали старой ★ Am, если её нет в файле!).
    ctx.w.loadSong(alphaIdx);
    await sleep(300);
    assert(ctx.w.eval('starredFingerings.size') >= 1, 'перед импортом в открытой песне стоят ★');
    assert(ctx.w.localStorage.getItem('starredFingerings') !== null || ctx.w.eval('starredFingerings.size') > 0, 'у песни перед импортом есть ★ (и в LS синхронизировано)');
    // Добавим вторую ★ на G кликом, чтобы Map и LS гарантированно содержали богатый непустой набор:
    await starChordInTooltip(ctx, 'G');
    assert(ctx.w.eval('starredFingerings.size') >= 1, 'перед импортом звёздочки поставлены');

    const importSongNoStars = mkSong('File Without Stars', ['G', 'C', 'D']); // без поля starredFingerings!
    ctx.w.importSong(new ctx.w.File([JSON.stringify(importSongNoStars)], 'no-stars.struchord', { type: 'application/json' }));
    await sleep(900);
    assert(ctx.doc.getElementById('songTitle').value.includes('File Without Stars'), `файл .struchord заменил текущую песню (title=${ctx.doc.getElementById('songTitle').value})`);
    assert.strictEqual(ctx.w.eval('starredFingerings.size'), 0, 'после заменяющего импорта файла БЕЗ ★ в песне 0 ★ (старые ★ песни A не перетекли!)');
    assert.strictEqual(ctx.w.localStorage.getItem('starredFingerings'), null, 'заменяющий импорт удалил LS-ключ "starredFingerings" старого черновика');

    // Снова открываем песню A из библиотеки (там свои сохранённые ★!), и импортируем файл СО СВОИМИ ★ (для G и слэша C/G):
    ctx.w.loadSong(alphaIdx);
    await sleep(300);
    assert(ctx.w.eval('starredFingerings.size') >= 1, 'у песни A перед вторым импортом снова есть свои ★');
    const starPairsFile = ctx.w.eval(`(function(){
      const k1 = starredFingeringKey('G'); // в текущем строе гитары (STD)
      return [[k1, { shape: [3, 2, 0, 0, 3, 3] }], ['C/G|', { shape: ['x', 3, 2, 0, 1, 0] }]];
    })()`);
    const importSongWithStars = mkSong('File With Own Stars', ['G', 'C/G', 'D'], starPairsFile);
    ctx.w.importSong(new ctx.w.File([JSON.stringify(importSongWithStars)], 'own-stars.struchord', { type: 'application/json' }));
    await sleep(900);
    assert(ctx.doc.getElementById('songTitle').value.includes('File With Own Stars'), 'второй .struchord импорт заменил песню');
    assert.strictEqual(ctx.w.eval('starredFingerings.size'), 2, 'после импорта в песне ровно 2 ★ — строго те, что в файле (не из прошлой песни!)');
    const gotG = ctx.w.eval('starredFingerings.get(starredFingeringKey("G")) ? starredFingerings.get(starredFingeringKey("G")).shape.join(",") : null');
    const gotSlash = ctx.w.eval('starredFingerings.get("C/G|") ? starredFingerings.get("C/G|").shape.join(",") : null');
    assert.strictEqual(gotG, '3,2,0,0,3,3', 'хват ★ для G взят строго из файла (3,2,0,0,3,3)');
    assert.strictEqual(gotSlash, 'x,3,2,0,1,0', 'хват ★ для слэша C/G взят строго из файла (x,3,2,0,1,0) — ключ в файле уже с подписью строя/без неё сохраняется как есть');
    assert.strictEqual(ctx.w.localStorage.getItem('starredFingerings'), null, 'старый LS-черновик песни A удалён после импорта (не остался под старым fingerprint!)');

    assert.strictEqual(ctx.errs.length, 0, 'все окна прошли без ошибок исполнения: ' + ctx.errs.join(' | '));
    ok('Заменяющий импорт .struchord очищает старый LS-черновик и берёт строго ★ из файла (включая слэш C/G)');

    // --- 8. «Не append»: статическая проверка веток mode === 'append' у MIDI/GP импорта ---
    {
      const midiIdx = HTML.indexOf('function midiApplyImport(session, selectedIndexes, mode)');
      assert(midiIdx > 0, 'midiApplyImport найден');
      const midiBody = HTML.slice(midiIdx, midiIdx + 1500);
      const appendIdx = midiBody.indexOf('midiAppendToCurrent(');
      const clearIdx = midiBody.indexOf('clearStarredDraftToLocalStorage()');
      assert(appendIdx > 0 && clearIdx > appendIdx, 'в midiApplyImport очистка LS-черновика стоит ТОЛЬКО в заменяющей ветке ПОСЛЕ if (mode === \'append\'), а не перед ней');

      const gpIdx = HTML.indexOf('function gp35ApplyImport(');
      assert(gpIdx > 0, 'gp35ApplyImport найден');
      const gpBody = HTML.slice(gpIdx, gpIdx + 1800);
      const gpAppendIdx = gpBody.indexOf('gp35AppendToCurrent(');
      const gpClearIdx = gpBody.indexOf('clearStarredDraftToLocalStorage()');
      assert(gpAppendIdx > 0 && gpClearIdx > gpAppendIdx, 'в gp35ApplyImport очистка LS-черновика стоит ТОЛЬКО в заменяющей ветке ПОСЛЕ if (mode === \'append\')');
      ok('Режим append импорта (MIDI/GP) не сбрасывает ★ черновик — очистка только у заменяющей ветки');
    }

    // --- Статика версии 0.909 (в конце: на чистом 0.908 падаем на функционале) ---
    // 0.910: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
    assert(HTML.includes('ver 0.910'), 'STRUCHORD.html: ver 0.910');
    assert(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').includes("const CACHE_NAME = 'struchord-v910';"), 'sw.js: struchord-v910');
    ok('Статика 0.909: STRUCHORD.html и sw.js обновлены');

    ctx.w.close();
    console.log(`\n0.909 localStorage: ${passed} групп OK`);
  } catch (err) {
    console.error('FAIL:', (err && err.stack) || err);
    try { ctx.w.close(); } catch (_) {}
    process.exit(1);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
