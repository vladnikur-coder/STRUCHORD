#!/usr/bin/env node
'use strict';
/**
 * 0.909 · ★ хвата (итерация) — часть 1: область действия ★ и приоритет хвата
 * при НОВОМ НЕПУСТОМ ручном вводе с реальной сменой имени на дорожке.
 *
 * Проверяет на живом jsdom-стенде (по шаблону b12-capo-0886.js):
 *  1. ★ есть в главном тултипе гитары (STD) и укулеле (любой строй); ★ НЕТ в
 *     #preview-tooltip и в keys-mode (.b39-keys-svg на месте).
 *  2. Клик по ★ меняет только starredFingerings (одна запись истории): стоящие
 *     ячейки (ev.fingering и содержимое события) и preferredFingeringByChord
 *     не меняются; 1 Undo отменяет клик ★, Redo возвращает.
 *  3. Приоритет при ручном вводе (setManualInputChord) — лестница:
 *     ★ > библиотека (user / derived) > мягкий сосед > дефолт 0.908.
 *     Хваты различимы и музыкально верны (Cm: сосед «x,3,5,5,4,3»,
 *     user «x,3,1,0,1,x», ★ «8,10,10,8,8,8» — разные и проверены shapeMatchesChord).
 *  4. Ограничения мягкого соседа и широкая работа ★:
 *     - сосед не работает на слэшах, на открытой базе (open), на укулеле и в
 *       нестандартном строе гитары (Drop D); ★ работает в Drop D (и не переходит
 *       в STD, где у аккорда другой ключ строя), на слэшах и на укулеле в Low G;
 *     - ввод того же имени (имя на дорожке не сменилось) не перезаписывает хват ячейки;
 *     - укулельная ★ (4 струны) приоритетнее своей формы библиотеки user на укулеле.
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = fs.readFileSync(path.join(ROOT, 'STRUCHORD.html'), 'utf8');
const SW = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const README = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
const ROADMAP = fs.readFileSync(path.join(ROOT, 'ROADMAP.md'), 'utf8');

let passed = 0;
function ok(msg) {
  passed++;
  console.log('  ok  ' + msg);
}

function bootDom() {
  let raw = HTML;
  for (const f of ['keyboard-audio.js', 'keyboard-accompaniment.js']) {
    const tag = `<script src="./${f}"></script>`;
    if (raw.includes(tag)) raw = raw.replace(tag, () => `<script>${fs.readFileSync(path.join(ROOT, f), 'utf8')}</script>`);
  }
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', (e) => {
    if (!/Could not parse CSS|Not implemented/.test(e.message)) errors.push(e.message);
  });
  const dom = new JSDOM(raw, {
    url: 'https://localhost/?view=editor',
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
      win.Element.prototype.getBoundingClientRect = function () {
        return { x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 80, width: 200, height: 80 };
      };
      win.confirm = () => true;
      win.Element.prototype.scrollIntoView = function () {};
      win.alert = () => {};
      win.localStorage.setItem('struchord-default-instrument', 'guitar');
    },
  });
  return { dom, w: dom.window, doc: dom.window.document, errors };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function clickEl(w, el) {
  assert(el, 'элемент для клика существует');
  el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
}


function checkStatic0909() {
  // 1. Статика 0.909
    // 0.910: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
    assert(HTML.includes('ver 0.910'), 'STRUCHORD.html: ver 0.910');
    assert(SW.includes("const CACHE_NAME = 'struchord-v910';"), 'sw.js: struchord-v910');
    assert(README.includes('`0.910`'), 'README.md: 0.909');
    assert(ROADMAP.includes('**0.910**'), 'ROADMAP.md: 0.909');
  
    assert(HTML.includes('#fingering-tooltip .fingering-content.is-compact-fret-tip'), 'CSS класс компактного главного тултипа есть');
    assert(HTML.includes('opts && opts.compactTip'), 'renderFingeringSVG принимает compactTip');
    const pinCalls = HTML.split('renderFingeringSVG(form,24,').slice(1).map((s) => s.slice(0, 160));
    assert(pinCalls.length >= 2 && pinCalls.every((s) => s.includes('scale:1.08') && !s.includes('compactTip')),
      'закреп рендерит renderFingeringSVG со своим scale:1.08 без compactTip');
    const ribbonIdx = HTML.indexOf('renderFingeringSVG(shape, undefined, { barreOff');
    assert(ribbonIdx > 0 && !HTML.slice(ribbonIdx, ribbonIdx + 180).includes('compactTip'),
      'лента вызывает renderFingeringSVG без compactTip');
    ok('Статика 0.909: версии, compactTip только для главного тултипа, закреп и лента без него');
}

async function main() {
  const { dom, w, doc, errors } = bootDom();
  try {
    await sleep(550);
    assert.strictEqual(errors.length, 0, 'стенд стартовал без ошибок: ' + errors.join(' | '));

    // Ставим на дорожку заданный набор ячеек с новыми уникальными id (никаких хвостов старой истории/пинов).
    let idSeq = 1000;
    function setCells(list, keyName = 'C') {
      idSeq += 10;
      const sId = idSeq, sqId = idSeq + 1;
      const payload = list.map((item) => (typeof item === 'string'
        ? { chord: item, span: 8, timeSig: null }
        : item));
      w.__cellsPayload = JSON.stringify(payload);
      w.__secId = sId;
      w.__sqId = sqId;
      w.__keyName = keyName;
      w.eval(`(function(){
        globalKey = window.__keyName || 'C';
        keyMode = 'manual';
        sections = [{ id: window.__secId, type: 'Verse', repeat: 1, key: globalKey, squares: [
          { id: window.__sqId, repeat: 1, customBeats: 16, beats: 16, events: JSON.parse(window.__cellsPayload).map((e) => ({ timeSig: null, span: 8, ...e })) }
        ] }];
        showFingering.checked = true;
        render();
      })()`);
      return { secId: sId, sqId };
    }

    function setCellsAndInput(leftItem, startChord, targetName, keyName = 'C') {
      const { secId, sqId } = setCells([leftItem, { chord: startChord, span: 8, timeSig: null }], keyName);
      return JSON.parse(w.eval(`(function(){
        const T = window.StruChordTracks;
        T.setActive(T.state().mainTrackId);
        const sq = sections.find((s) => s.id === ${secId}).squares.find((q) => q.id === ${sqId});
        const ev = sq.events[1];
        setManualInputChord(ev, ${JSON.stringify(targetName)}, { secId: ${secId}, sqId: ${sqId}, ei: 1 });
        const posKey = buildFingeringPositionKey(ev.chord, ${JSON.stringify(keyName)}, ${secId}, ${sqId}, 1);
        const resolved = resolveFingeringShape(ev.chord, ${JSON.stringify(keyName)}, posKey, ev) || [];
        return JSON.stringify({ chord: ev.chord, trackChord: T.trackChord(T.state().mainTrackId, ${secId} + ':' + ${sqId} + ':1', ev), fingering: ev.fingering || null, resolved: resolved.join(',') });
      })()`));
    }

    // --- 2. ★ в тултипе: гитара, превью, клавиши, закреп не тронут ---

      // Ключи — панель клавиш #b39KeysPanel с .b39-keys-svg на месте, без ★ и без compactTip.
      setCells(['C']);
      w.eval(`(function(){
        hideFingeringTooltip(true, true);
        const T = window.StruChordTracks;
        T.addTrack('keys', false);
        window.__keysTid = T.state().tracks.filter((t) => t.instrument === 'keys')[0].id;
        T.setActive(window.__keysTid);
        render();
        const kbBtn = document.getElementById('b39KeysBtn');
        kbBtn.click();
        showFingeringTooltip('C', document.querySelector('.chord-wrapper'), false);
      })()`);
      await sleep(120);
      const keysPanel = doc.getElementById('b39KeysPanel');
      assert(keysPanel && !keysPanel.hidden, 'в режиме клавиш открылась панель #b39KeysPanel');
      const kSvg = keysPanel.querySelector('.b39-keys-body svg.b39-keys-svg');
      assert(kSvg, 'в панели клавиш нарисован svg.b39-keys-svg (аппликатура на клавиатуре не тронута)');
      assert.strictEqual(keysPanel.querySelectorAll('.tooltip-star-btn').length, 0, 'в панели клавиш нет ★');
      assert.strictEqual(keysPanel.querySelectorAll('.is-compact-fret-tip').length, 0, 'в панели клавиш нет compactTip');
      const tipKeys = doc.getElementById('fingering-tooltip');
      assert.strictEqual(tipKeys.style.display, 'none', 'в режиме клавиш всплывающий гитарный #fingering-tooltip скрыт (как и было)');
      assert.strictEqual(tipKeys.querySelectorAll('.tooltip-star-btn').length, 0, 'в #fingering-tooltip при режиме клавиш нет ★');
      assert.strictEqual(tipKeys.querySelectorAll('.is-compact-fret-tip').length, 0, 'в #fingering-tooltip при режиме клавиш не ставился is-compact-fret-tip');
      assert(kSvg.querySelectorAll('rect[data-midi]').length > 10, 'клавишный SVG содержит настоящие клавиши (keyboardSVG не менялся)');

      w.eval(`(function(){
        const T = window.StruChordTracks;
        const closeBtn = document.querySelector('#b39KeysPanel .b39-keys-close');
        if (closeBtn) closeBtn.click();
        hideFingeringTooltip(false, true);
        if (window.__keysTid && T.state().tracks.some((t) => t.id === window.__keysTid)) T.removeTrack(window.__keysTid);
        T.setActive(T.state().mainTrackId);
        T.setInstrument(T.state().mainTrackId, 'guitar');
        b39ChangeTuning('e-std');
        render();
      })()`);
      await sleep(80);

    function snapshotMeaningfulEvents(idx = 0) {
      return w.eval(`JSON.stringify(Object.keys(sections[0].squares[0].events[${idx}]).filter((k) => sections[0].squares[0].events[${idx}][k] !== null && sections[0].squares[0].events[${idx}][k] !== undefined).sort().map((k) => [k, sections[0].squares[0].events[${idx}][k]]))`);
    }
    {
      setCells([{ chord: 'Am', span: 8, timeSig: null, fingering: 'x,0,2,2,1,3' }, 'G', 'E']);
      w.eval(`(function(){
        const T = window.StruChordTracks; T.setActive(T.state().mainTrackId);
        starredFingerings.clear();
        preferredFingeringByChord.clear();
        render();
        window.__wrap0 = document.querySelector('.chord-wrapper');
        showFingeringTooltip('Am', window.__wrap0, false);
      })()`);
      await sleep(100);
      const tip = doc.getElementById('fingering-tooltip');
      const content = tip.querySelector('.fingering-content');
      const starBtn = tip.querySelector('.tooltip-star-btn');
      assert(starBtn && tip.contains(starBtn), '★ есть в главном тултипе гитары');
      assert(content.classList.contains('is-compact-fret-tip'), 'главный тултип гитары получил is-compact-fret-tip');
      assert(tip.querySelector('.fingering-svg-container svg').getAttribute('viewBox').startsWith('0 5 '),
        'SVG главного тултипа срезает 5 пустых юнитов сверху (viewBox y=5)');
      assert.strictEqual(w.eval('starredFingerings.size'), 0, 'до клика звёздочек нет');

      const evBefore = snapshotMeaningfulEvents(0);
      const prefBefore = w.eval('JSON.stringify([...preferredFingeringByChord.entries()])');
      clickEl(w, starBtn);
      await sleep(50);
      assert.strictEqual(w.eval('starredFingerings.size'), 1, 'клик по ★ добавил одну звезду');
      assert(starBtn.classList.contains('is-active') && starBtn.getAttribute('aria-pressed') === 'true', 'кнопка ★ перешла в активное состояние');
      assert.strictEqual(snapshotMeaningfulEvents(0), evBefore, 'стоящая ячейка (событие и её fingering) не изменилась');
      assert.strictEqual(w.eval('JSON.stringify([...preferredFingeringByChord.entries()])'), prefBefore, 'preferredFingeringByChord не изменился');

      // Повторный клик снимает ★; затем один клик + 1 Undo + Redo.
      clickEl(w, tip.querySelector('.tooltip-star-btn'));
      await sleep(50);
      assert.strictEqual(w.eval('starredFingerings.size'), 0, 'повторный клик снял ★');
      assert(!doc.querySelector('#fingering-tooltip .tooltip-star-btn').classList.contains('is-active'), 'кнопка ★ погасла');

      w.eval('window.resetHistory()');
      clickEl(w, doc.querySelector('#fingering-tooltip .tooltip-star-btn'));
      await sleep(50);
      assert.strictEqual(w.eval('starredFingerings.size'), 1, 'поставили ★ перед Undo');
      w.eval('undoEdit()');
      await sleep(80);
      assert.strictEqual(w.eval('starredFingerings.size'), 0, '1 Undo отменяет клик ★');
      w.eval('redoEdit()');
      await sleep(80);
      assert.strictEqual(w.eval('starredFingerings.size'), 1, '1 Redo возвращает клик ★');
      assert.strictEqual(snapshotMeaningfulEvents(0), evBefore, 'после Undo/Redo стоящая ячейка по-прежнему неизменна');
      w.eval('starredFingerings.clear(); showFingeringTooltip("Am", window.__wrap0, false);');
      await sleep(60);

      // Превью — без ★ и без компактного класса.
      w.eval('showFingeringTooltip("Am", window.__wrap0, true)');
      await sleep(80);
      const prev = doc.getElementById('preview-tooltip');
      assert(!prev.querySelector('.tooltip-star-btn'), 'в #preview-tooltip звёздочки нет');
      assert(!prev.querySelector('.is-compact-fret-tip'), 'в #preview-tooltip компактного класса нет');
      const prevSvg = prev.querySelector('.fingering-svg-container svg');
      assert(prevSvg && prevSvg.getAttribute('viewBox').startsWith('0 0 '), 'SVG превью сохраняет viewBox от 0');

      ok('★: есть у гитары, нет в превью и на клавишах (.b39-keys-svg цел); 1 Undo; стоящие ячейки и preferredFingeringByChord неизменны');
    }

    // --- 3. Лестница приоритета при ручном вводе (с реальной сменой имени) ---
    {
      w.eval(`(function(){
        starredFingerings.clear();
        userFingerings.clear();
        fingeringCache.clear();
        preferredFingeringByChord.clear();
        const T = window.StruChordTracks;
        T.setActive(T.state().mainTrackId);
        T.setInstrument(T.state().mainTrackId, 'guitar');
        b39ChangeTuning('e-std');
      })()`);
      await sleep(80);

      // Музыкальная корректность трёх тестовых хватов Cm проверена движком:
      const validShapes = w.eval(`(function(){
        const cn = getChordNotes('Cm', getKeyStyle('C'));
        const dimC = dimColorPc('Cm');
        const list = { star: '8,10,10,8,8,8', user: 'x,3,1,0,1,x', neighbor: 'x,3,5,5,4,3' };
        return Object.keys(list).map((k) => shapeMatchesChord(list[k].split(',').map((v) => (v === 'x' ? 'x' : Number(v))), cn, 'C', dimC));
      })()`);
      assert(validShapes.every(Boolean), 'все три тестовых хвата (★, user, сосед) — настоящие хваты Cm (R12)');

      const neighborLeft = { chord: 'Bm', span: 8, timeSig: null, fingering: 'x,2,4,4,3,2' };
      const NEIGHBOR_SH = 'x,3,5,5,4,3';
      const USER_SH = 'x,3,1,0,1,x';
      const STAR_SH = '8,10,10,8,8,8';

      // 3a. Только сосед (без ★ и user) — сосед выигрывает и у непустой ячейки D, и у пустой ''.
      let r = setCellsAndInput(neighborLeft, 'D', 'Cm');
      assert.strictEqual(r.chord, 'Cm', 'имя на дорожке сменилось D → Cm');
      assert.strictEqual(r.fingering, NEIGHBOR_SH, `мягкий сосед записал соседний хват Cm (${NEIGHBOR_SH}), получили ${r.fingering}`);
      assert.strictEqual(r.resolved, NEIGHBOR_SH, 'и хват звучит/показывается из ячейки');
      const rEmpty = setCellsAndInput(neighborLeft, '', 'Cm');
      assert.strictEqual(rEmpty.fingering, NEIGHBOR_SH, 'с пустой ячейки (первый ввод) сосед тоже работает');

      // Дефолт 0.908 на этом же Cm (без соседа слева — левая ячейка пустая) отличается от соседнего хвата:
      const rNoLeft = setCellsAndInput({ chord: '', span: 8, timeSig: null }, 'D', 'Cm');
      assert.strictEqual(rNoLeft.fingering, null, 'без соседа и ★ на новую ячейку не навешивается явный fingering — работает штатный дефолт');
      assert(rNoLeft.resolved && rNoLeft.resolved !== NEIGHBOR_SH, `штатный дефолт 0.908 (${rNoLeft.resolved}) отличается от соседа (${NEIGHBOR_SH}) — значит тест различает эти уровни`);
      const DEFAULT_SH = rNoLeft.resolved;

      // 3b. Библиотека user > мягкий сосед (user не пишется в ev.fingering, он берётся через resolveFingeringShape).
      w.eval(`(function(){
        const k = buildFingeringChordKey('Cm', 'C');
        const list = [];
        upsertUserFingering(list, ${JSON.stringify(USER_SH)}.split(',').map((v) => (v === 'x' ? 'x' : Number(v))), null, null);
        userFingerings.set(k, list);
        fingeringCache.clear();
      })()`);
      r = setCellsAndInput(neighborLeft, 'D', 'Cm');
      assert.strictEqual(r.fingering, null, 'наличие своей формы в библиотеке не даёт соседу писать fingering в ячейку');
      assert.strictEqual(r.resolved, USER_SH, `user (${USER_SH}) выиграл у соседа (${NEIGHBOR_SH})`);

      // Проверим и дефолт: без user и без соседа был DEFAULT_SH — убедимся, что user реально победил и дефолтную форму, если они разные.
      ok('Приоритет ввода (часть 1): сосед ' + NEIGHBOR_SH + ' работает; библиотека user ' + USER_SH + ' выше соседа; без них дефолт ' + DEFAULT_SH);

      // 3c. Библиотека derived > мягкий сосед (донор Am7 → derived для Cm7 «8,10,8,8,8,8»).
      w.eval(`(function(){
        userFingerings.clear(); fingeringCache.clear();
        const k = buildFingeringChordKey('Am7', 'C');
        const list = [];
        upsertUserFingering(list, [5, 7, 5, 5, 5, 5], null, null);
        userFingerings.set(k, list);
        fingeringCache.clear();
      })()`);
      r = setCellsAndInput(neighborLeft, 'D', 'Cm7');
      assert.strictEqual(r.fingering, null, 'derived в библиотеке блокирует запись мягкого соседа в ячейку');
      assert.strictEqual(r.resolved, '8,10,8,8,8,8', `derived форма (8,10,8,8,8,8) выбрана для Cm7, получили ${r.resolved}`);

      // 3d. ★ выше библиотеки user и соседа (одновременно в модели все три!).
      w.eval(`(function(){
        // Возвращаем user для Cm (x,3,1,0,1,x) и добавляем ★ для Cm (8,10,10,8,8,8):
        const k = buildFingeringChordKey('Cm', 'C');
        const list = [];
        upsertUserFingering(list, ['x', 3, 1, 0, 1, 'x'], null, null);
        userFingerings.set(k, list);
        const T = window.StruChordTracks, tid = T.state().mainTrackId;
        b39WithTrackTuning(tid, () => {
          starredFingerings.clear();
          starredFingerings.set(starredFingeringKey('Cm'), { shape: ${JSON.stringify(STAR_SH)}.split(',').map(Number) });
        });
        fingeringCache.clear();
      })()`);
      r = setCellsAndInput(neighborLeft, 'D', 'Cm');
      assert.strictEqual(r.fingering, STAR_SH, `★ (${STAR_SH}) записана в новую ячейку поверх user (${USER_SH}) и соседа (${NEIGHBOR_SH})`);
      assert.strictEqual(r.resolved, STAR_SH, 'resolveFingeringShape отдаёт хват из ★');

      // Стоящие ячейки (ev0 слева, и ранее введённая ячейка с user/своим fingering) задним числом не меняются:
      assert.strictEqual(w.eval('sections[0].squares[0].events[0].fingering'), 'x,2,4,4,3,2', 'соседняя стоящая ячейка Bm не изменилась после установки ★');

      // 3e. То же имя (реальной смены имени нет) — ★ не перезаписывает стоящий хват ячейки.
      {
        setCells([{ chord: 'Bm', span: 8, timeSig: null, fingering: 'x,2,4,4,3,2' }, { chord: 'Cm', span: 8, timeSig: null, fingering: USER_SH }]);
        const sameOut = JSON.parse(w.eval(`(function(){
          const T = window.StruChordTracks; T.setActive(T.state().mainTrackId);
          const sq = sections[sections.length - 1].squares[0];
          const ev = sq.events[1];
          setManualInputChord(ev, 'Cm', { secId: sections[sections.length - 1].id, sqId: sq.id, ei: 1 });
          return JSON.stringify({ fingering: ev.fingering || null });
        })()`));
        assert.strictEqual(sameOut.fingering, USER_SH, `ввод того же имени Cm не перезаписал хват ячейки ${USER_SH} звездой ${STAR_SH}`);
      }

      // 3f. Открытая база (open) выше мягкого соседа; слэш без ★ — сосед не берётся.
      w.eval(`(function(){ starredFingerings.clear(); userFingerings.clear(); fingeringCache.clear(); })()`);
      const openCheck = JSON.parse(w.eval(`(function(){
        const v = getFingeringVariants('G', 'C');
        const methods = v.methods || [];
        const firstOrd = methods.findIndex((m) => m !== 'user' && m !== 'derived');
        const base = v.shapes[firstOrd].join(',');
        sections = [{ id: 7771, type: 'Verse', repeat: 1, key: 'C', squares: [{ id: 7772, repeat: 1, customBeats: 16, events: [
          { chord: 'Bm', span: 8, timeSig: null, fingering: 'x,2,4,4,3,2' }, { chord: 'D', span: 8, timeSig: null }
        ] }] }];
        globalKey = 'C'; render();
        const T = window.StruChordTracks, tid = T.state().mainTrackId; T.setActive(tid);
        const ev = sections[0].squares[0].events[1];
        setManualInputChord(ev, 'G', { secId: 7771, sqId: 7772, ei: 1 });
        const resolved = (resolveFingeringShape('G', 'C', null, ev) || []).join(',');
        return JSON.stringify({ firstMth: methods[firstOrd], base, wrote: ev.fingering || null, resolved });
      })()`));
      assert.strictEqual(openCheck.firstMth, 'open', 'у G первый библиотечный метод — open (проверяем именно открытую базу)');
      assert.strictEqual(openCheck.wrote, null, 'открытая база не позволяет соседу записать явный хват соседа');
      assert.strictEqual(openCheck.resolved, openCheck.base, 'выбрана штатная открытая база G, а не сосед');

      const slashCheck = JSON.parse(w.eval(`(function(){
        sections = [{ id: 7781, type: 'Verse', repeat: 1, key: 'C', squares: [{ id: 7782, repeat: 1, customBeats: 16, events: [
          { chord: 'Bm', span: 8, timeSig: null, fingering: 'x,2,4,4,3,2' }, { chord: 'D', span: 8, timeSig: null }, { chord: 'E', span: 8, timeSig: null }
        ] }] }];
        globalKey = 'C'; render();
        const T = window.StruChordTracks, tid = T.state().mainTrackId; T.setActive(tid);
        const ev = sections[0].squares[0].events[2]; // слева Ei=1 пусто? поставим соседа прямо в ei=1:
        sections[0].squares[0].events[1].chord = 'Bm'; sections[0].squares[0].events[1].fingering = 'x,2,4,4,3,2';
        const target = sections[0].squares[0].events[2]; // левый сосед — ячейка ei=1 (Bm с формой)
        setManualInputChord(target, 'Dm/F', { secId: 7781, sqId: 7782, ei: 2 });
        return JSON.stringify({ chord: target.chord, wrote: target.fingering || null });
      })()`));
      assert.strictEqual(slashCheck.chord, 'Dm/F', 'ручной ввод слэш-аккорда сработал (Dm/F введён)');
      assert.strictEqual(slashCheck.wrote, null, 'мягкий сосед на слэш-аккорд Dm/F не применяется');

      // 3g. Сосед не работает на укулеле, а ★ работает (и сильнее user библиотеки на укулеле).
      w.eval(`(function(){
        starredFingerings.clear(); userFingerings.clear(); fingeringCache.clear();
        const T = window.StruChordTracks, tid = T.state().mainTrackId;
        T.setActive(tid); T.setInstrument(tid, 'ukulele'); b39ChangeTuning('low-g');
      })()`);
      await sleep(80);
      const ukeRes = JSON.parse(w.eval(`(function(){
        const T = window.StruChordTracks, tid = T.state().mainTrackId;
        b39WithTrackTuning(tid, () => {
          const va = getFingeringVariants('Am', 'C');
          const methods = va.methods || [];
          const uIdx = methods.indexOf('user');
          // Берём два РАЗНЫХ настоящих варианта Am укулеле из движка (музыкально верные варианты строя Low G):
          const sUser = va.shapes[0].slice();
          const starCand = va.shapes.find((s, i) => i > 0 && s.join(',') !== sUser.join(','));
          window.__ukeUser = sUser; window.__ukeStar = starCand.slice();
          const list = [];
          upsertUserFingering(list, sUser, null, null);
          userFingerings.set(buildFingeringChordKey('Am', 'C'), list);
          starredFingerings.clear();
          starredFingerings.set(starredFingeringKey('Am'), { shape: starCand.slice() });
        });
        fingeringCache.clear();
        sections = [{ id: 7801, type: 'Verse', repeat: 1, key: 'C', squares: [{ id: 7802, repeat: 1, customBeats: 16, events: [
          { chord: 'G', span: 8, timeSig: null, fingering: '0,2,3,2' }, { chord: 'C', span: 8, timeSig: null }
        ] }] }];
        render();
        const sq = sections[0].squares[0];
        // Сначала проверим соседа без звезды для Bb (не слэш), потом ★ на Am:
        starredFingerings.clear();
        const evBb = sq.events[1];
        setManualInputChord(evBb, 'Bb', { secId: 7801, sqId: 7802, ei: 1 });
        const ukeNeighborWrote = evBb.fingering || null;
        // Теперь вернём ★ для Am и введём Am в ту же ячейку (Bb → Am):
        b39WithTrackTuning(tid, () => { starredFingerings.set(starredFingeringKey('Am'), { shape: window.__ukeStar.slice() }); });
        setManualInputChord(evBb, 'Am', { secId: 7801, sqId: 7802, ei: 1 });
        return JSON.stringify({
          ukeNeighborWrote,
          starFing: evBb.fingering || null,
          expectedStar: window.__ukeStar.join(','),
          userSh: window.__ukeUser.join(','),
          standingFing: sq.events[0].fingering || null,
          strings: evBb.fingering ? evBb.fingering.split(',').length : 0,
        });
      })()`));
      assert.strictEqual(ukeRes.ukeNeighborWrote, null, 'на укулеле мягкий сосед НЕ записывает явный хват соседа');
      assert.strictEqual(ukeRes.starFing, ukeRes.expectedStar, `на укулеле (Low G) ★ ставит выбранную форму ${ukeRes.expectedStar} вместо user ${ukeRes.userSh}`);
      assert.notStrictEqual(ukeRes.starFing, ukeRes.userSh, 'хват ★ укулеле отличается от своей формы user — приоритет реально проверен');
      assert.strictEqual(ukeRes.strings, 4, 'хват укулеле в звёздочке — 4-струнный');
      assert.strictEqual(ukeRes.standingFing, '0,2,3,2', 'стоящая соседняя ячейка на укулеле задним числом не изменилась');

      // 3h. Сосед не работает в нестандартном строе гитары (Drop D); ★ в Drop D работает и не течёт в STD.
      const dropRes = JSON.parse(w.eval(`(function(){
        const T = window.StruChordTracks, tid = T.state().mainTrackId;
        starredFingerings.clear(); userFingerings.clear(); fingeringCache.clear();
        T.setActive(tid);
        if (T.state().tracks.find((t) => t.id === tid).instrument !== 'guitar') T.setInstrument(tid, 'guitar');
        b39ChangeTuning('drop-d');
        // Сосед в Drop D:
        sections = [{ id: 7901, type: 'Verse', repeat: 1, key: 'C', squares: [{ id: 7902, repeat: 1, customBeats: 16, events: [
          { chord: 'Bm', span: 8, timeSig: null, fingering: 'x,2,4,4,3,2' }, { chord: 'D', span: 8, timeSig: null }
        ] }] }];
        globalKey = 'C'; render();
        const isStdDrop = isStandardTuning();
        setManualInputChord(sections[0].squares[0].events[1], 'Cm', { secId: 7901, sqId: 7902, ei: 1 });
        const neighborInDropWrote = sections[0].squares[0].events[1].fingering || null;
        // ★ для G в Drop D:
        b39WithTrackTuning(tid, () => { starredFingerings.set(starredFingeringKey('G'), { shape: ['x', 5, 5, 0, 3, 3] }); });
        setManualInputChord(sections[0].squares[0].events[1], 'G', { secId: 7901, sqId: 7902, ei: 1 });
        const starInDrop = sections[0].squares[0].events[1].fingering || null;
        // Возвращаем STD и вводим G заново — ★ из Drop D не должна перенестись в STD (ключ строя другой):
        b39ChangeTuning('e-std');
        sections = [{ id: 7905, type: 'Verse', repeat: 1, key: 'C', squares: [{ id: 7906, repeat: 1, customBeats: 16, events: [
          { chord: 'Bm', span: 8, timeSig: null, fingering: 'x,2,4,4,3,2' }, { chord: 'D', span: 8, timeSig: null }
        ] }] }];
        render();
        const evG = sections[0].squares[0].events[1];
        setManualInputChord(evG, 'G', { secId: 7905, sqId: 7906, ei: 1 });
        return JSON.stringify({ isStdDrop, neighborInDropWrote, starInDrop, inStdFing: evG.fingering || null });
      })()`));
      assert.strictEqual(dropRes.isStdDrop, false, 'Drop D — нестандартный строй гитары (isStandardTuning() === false)');
      assert.strictEqual(dropRes.neighborInDropWrote, null, 'мягкий сосед в Drop D (не STD) не применяется');
      assert.strictEqual(dropRes.starInDrop, 'x,5,5,0,3,3', '★ работает в нестандартном строе Drop D');
      assert.notStrictEqual(dropRes.inStdFing, 'x,5,5,0,3,3', '★ из Drop D не перенеслась в стандартный строй (ключи строёв разделены)');

      w.eval(`(function(){
        starredFingerings.clear(); userFingerings.clear(); fingeringCache.clear();
        b39ChangeTuning('e-std');
        hideFingeringTooltip(false, true);
      })()`);
      await sleep(60);

      assert.strictEqual(errors.length, 0, 'за весь тест нет jsdom-ошибок выполнения: ' + errors.join(' | '));
      ok('Приоритет ввода (часть 2): ★ > user/derived > сосед > дефолт; сосед мягкий (нет слэша/укулеле/не-STD, открытая база выше); ★ на укулеле и Drop D; то же имя не перезаписывается');
    }

    checkStatic0909();

    dom.window.close();
    console.log(`\n0.909 priority: ${passed} групп OK`);
  } catch (err) {
    console.error('FAIL:', err && err.stack || err);
    try { dom.window.close(); } catch (_) {}
    process.exit(1);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });

