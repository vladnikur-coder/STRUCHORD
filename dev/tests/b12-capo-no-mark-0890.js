#!/usr/bin/env node
'use strict';
// 0.890 · Пометки «играть с каподастром N» в шапке секции больше нет.
//
// Владелец: «пометка играть с каподастром 1 не нужна». Так оно и было: капо
// живёт кнопкой рядом со «Строй» («каподастр на N ладу», 0.887), а плашка
// повторяла то же самое в шапке КАЖДОЙ секции и читалась как отдельное
// указание к исполнению.
//
// Что проверяется:
//   1) СТАТИКА: разметки и CSS плашки нет; на быстром пути B-25 остался
//      только снимающий её код (старая вкладка не должна показывать пометку
//      до перезагрузки); кнопка капо и пометка «капо N» в окне партий целы.
//   2) ЖИВОЙ СТЕНД: при капо 5 в шапках нет ни одной пометки, плашка капо
//      называет лад; syncSectionHeaderDom не возвращает пометку; вброшенная
//      старая пометка снимается.
//
// Запуск: node dev/tests/b12-capo-no-mark-0890.js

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
  assert(HTML.includes('ver 0.913'), 'STRUCHORD.html header is ver 0.910');
  assert(SW.includes("const CACHE_NAME = 'struchord-v913';"), 'sw.js CACHE_NAME is struchord-v910');
  assert(README.includes('`0.913`'), 'README header is 0.909');
  assert(ROADMAP.includes('**0.913**'), 'ROADMAP header is 0.909');
  assert(CHANGELOG.includes('## 0.908'), 'CHANGELOG has 0.907 entry');

  // А. Разметки нет ни в шаблоне шапки, ни в CSS.
  assert(!HTML.includes('class="capo-mark"'), 'в шапке секции плашки больше нет');
  assert(!/^\.capo-mark \{/m.test(HTML), 'и CSS-правила .capo-mark тоже нет');
  const header = between('div.innerHTML = `<div class="section-header">', '<div class="squares-row">');
  assert(!header.includes('capo-mark') && !header.includes('играть с каподастром'),
    'в разметке шапки не осталось ни класса, ни текста пометки');

  // Б. Быстрый путь B-25 снимает пометку, оставшуюся от прежнего рендера.
  const sync = between('function syncSectionHeaderDom(', 'const globalBpm =');
  assert(/header\.querySelector\('\.capo-mark'\)/.test(sync) && /staleCapoMark\.remove\(\)/.test(sync),
    'быстрый путь B-25 снимает старую пометку, а не оставляет её висеть');
  assert(!/capoMark\.textContent/.test(sync), 'и больше её не перерисовывает');

  // В. Что осталось на месте: кнопка капо и пометка в окне партий.
  assert(HTML.includes('id="capoPill"'), 'кнопка капо рядом со «Строй» цела');
  assert(HTML.includes('`каподастр на ${value} ладу`'), 'и по-прежнему называет лад словами');
  assert(/^\.pt-track-capo \{/m.test(HTML), 'пометка «капо N» на карточке дорожки в окне партий осталась');
  ok('Статика 0.890: плашки «играть с каподастром N» нет, старая снимается, кнопка капо цела');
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
      Object.defineProperty(win.HTMLElement.prototype, 'offsetWidth', {
        get() { return parseFloat(this.style && this.style.width) || 100; },
      });
      win.Element.prototype.getBoundingClientRect = function () {
        return { x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 80, width: 200, height: 80 };
      };
      win.document.elementFromPoint = () => null;
    },
  });
  return { w: dom.window, doc: dom.window.document, errors };
}

async function runLive() {
  const { w, doc, errors } = boot();
  await sleep(1300);
  assert(!errors.length, 'стенд поднялся без ошибок: ' + errors.join(' | '));

  w.eval(`
    startNewSongFromHome();
    sections = [
      { id: 1, type: 'Verse', repeat: 1, key: null, shift: null, timeSig: null, bpm: null, strumPattern: null, squares: [
        { id: 101, repeat: 1, customBeats: null, events: [{ chord: 'G', span: 4, timeSig: null }] }
      ] },
      { id: 2, type: 'Chorus', repeat: 1, key: null, shift: null, timeSig: null, bpm: null, strumPattern: null, squares: [
        { id: 201, repeat: 1, customBeats: null, events: [{ chord: 'Em', span: 4, timeSig: null }] }
      ] }
    ];
    if (typeof timelineMode !== 'undefined' && timelineMode) toggleTimelineMode();
    if (window.StruChordTracks) window.StruChordTracks.resetToEmpty();
    render();
    resetHistory();
  `);
  await sleep(250);

  const marks = () => doc.querySelectorAll('#sectionsContainer .capo-mark').length;
  const headers = () => doc.querySelectorAll('#sectionsContainer .section-header').length;

  assert(headers() === 2, 'две секции отрисованы');
  assert(marks() === 0, 'без капо пометок нет');

  // Ставим капо 5 через ту же точку, что и плашка (0.886/0.887).
  w.eval(`setSongCapoFromUi ? setSongCapoFromUi(5) : (songCapo = 5, afterCapoChange())`);
  await sleep(300);
  assert(w.eval(`Number(songCapo) === 5`), 'капо песни выставлен в 5');
  assert(marks() === 0, 'пометки «играть с каподастром 5» в шапках нет');
  assert(!doc.getElementById('sectionsContainer').textContent.includes('играть с каподастром'),
    'и самого текста пометки на экране нет');
  const pill = doc.getElementById('capoPill');
  assert(pill && /каподастр на 5 ладу/.test(pill.textContent), 'лад называет кнопка капо');

  // Быстрый путь B-25 пометку не возвращает.
  w.eval('syncSectionHeaderDom(sections[0])');
  await sleep(120);
  assert(marks() === 0, 'после syncSectionHeaderDom пометки по-прежнему нет');

  // Старая вкладка могла сохранить пометку в DOM — она снимается.
  const hdr = doc.querySelector('#sectionsContainer .section-header');
  const stale = doc.createElement('span');
  stale.className = 'capo-mark';
  stale.textContent = 'играть с каподастром 5';
  hdr.appendChild(stale);
  assert(marks() === 1, 'старая пометка вброшена в DOM');
  w.eval('syncSectionHeaderDom(sections[0])');
  await sleep(120);
  assert(marks() === 0, 'быстрый путь снял пометку, оставшуюся от прежнего рендера');

  // Капо снят — и ничего не появляется.
  w.eval(`setSongCapoFromUi ? setSongCapoFromUi(0) : (songCapo = 0, afterCapoChange())`);
  await sleep(250);
  assert(marks() === 0 && /без каподастра/.test(doc.getElementById('capoPill').textContent),
    'без капо кнопка говорит «без каподастра», пометок нет');

  assert(!errors.length, 'за весь прогон ошибок не было: ' + errors.join(' | '));
  w.close();
  ok('Живой стенд: при капо 5 в шапках пусто, лад называет кнопка, старая пометка снимается');
}

(async () => {
  await runLive();
  console.log(`\nитого: ${passed} групп OK`);
})().catch((err) => {
  console.error('\nПРОВАЛ: ' + (err && err.message ? err.message : err));
  console.error(err && err.stack ? err.stack.split('\n').slice(0, 4).join('\n') : '');
  process.exit(1);
});
