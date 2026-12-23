#!/usr/bin/env node
/**
 * 0.904 · B-12.30 · таб-блок без подписи «31 н. · 4 такта»
 *
 * Замечание владельца: «31н 4т инфа не нужна».
 * Проверяет:
 *   1. Статика: версия 0.904 во всех местах, у цифровых карточек (useDigits)
 *      заголовок .tab-insert-heading не строится, мёртвые CSS-правила сняты.
 *   2. JSDOM: renderTabInsertHtml для отдельного блока (4 такта, 31 нота),
 *      ячейки ряда, пустого блока и клетки Ленты НЕ выводит .tab-insert-heading
 *      и .tab-insert-count («н. · такта»), сохраняя полную справку в
 *      title и aria-label; только старый alphaTab-путь (!useDigits) оставляет
 *      заголовок для фолбэка.
 */
'use strict';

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
function ok(msg) { passed += 1; console.log('  ok  ' + msg); }

// 1. Статика
{
  // 0.909: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  // 0.910: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  assert(HTML.includes('ver 0.911'), 'STRUCHORD.html header is ver 0.910');
  assert(SW.includes("const CACHE_NAME = 'struchord-v911';"), 'sw.js CACHE_NAME is struchord-v910');
  assert(README.includes('`0.911`'), 'README header is 0.906');
  assert(ROADMAP.includes('**0.911**'), 'ROADMAP header is 0.906');
  assert(CHANGELOG.includes('## 0.908'), 'CHANGELOG has 0.907 entry');

  assert(!HTML.includes('.tab-insert--digits .tab-insert-heading'), 'мёртвый CSS заголовка цифровой карточки убран');
  assert(!HTML.includes('.tab-insert--digits .tab-insert-count'), 'мёртвый CSS счётчика цифровой карточки убран');
  assert(!HTML.includes('shortText'), 'неиспользуемый shortText удалён');
  ok('Статика 0.904: версии сходятся, заголовок и мёртвый CSS убраны');
}

// 2. Живой рендер renderTabInsertHtml
function boot() {
  let raw = HTML;
  for (const f of ['keyboard-audio.js', 'keyboard-accompaniment.js']) {
    const tag = `<script src="./${f}"></script>`;
    if (raw.includes(tag)) {
      raw = raw.replace(tag, () => `<script>${fs.readFileSync(path.join(ROOT, f), 'utf8')}</script>`);
    }
  }
  const vc = new VirtualConsole();
  const dom = new JSDOM(raw, {
    url: 'http://127.0.0.1:8080/STRUCHORD.html',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(win) {
      win.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      win.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
      win.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
      win.Element.prototype.scrollTo = () => {};
      win.Element.prototype.scrollIntoView = () => {};
    },
  });
  return dom;
}

const dom = boot();
const w = dom.window;

const cases = [
  { name: 'отдельный блок 4 такта с нотами', sq: { id: 1, type: 'tab', beats: 16, notes: [{ start: 0, dur: 0.5, string: 4, fret: 3 }, { start: 1, dur: 0.5, string: 2, fret: 0 }] }, cellOpts: null, expectHeading: false },
  { name: 'пустой отдельный блок', sq: { id: 2, type: 'tab', beats: 8, notes: [] }, cellOpts: null, expectHeading: false },
  { name: 'ячейка ряда', sq: { id: 3, beats: 4 }, cellOpts: { ev: { span: 2, tabNotes: [{ start: 0, dur: 0.5, string: 1, fret: 2 }] }, ei: 0 }, expectHeading: false },
  { name: 'клетка Ленты', sq: { id: 4, type: 'tab', beats: 8, notes: [{ start: 0, dur: 0.5, string: 1, fret: 2 }] }, cellOpts: { inTimeline: true }, expectHeading: false },
  { name: 'резервный alphaTab-путь (!useDigits)', sq: { id: 5, type: 'tab', beats: 8, notes: [{ start: 0, dur: 0.5, string: 1, fret: 2 }] }, cellOpts: { engine: 'alphatab' }, expectHeading: true },
];

for (const c of cases) {
  const res = w.eval(`(() => {
    const sec = { id: 10, name: 'Intro', timeSig: '4/4', squares: [] };
    const html = renderTabInsertHtml(sec, ${JSON.stringify(c.sq)}, '4/4', true, ${JSON.stringify(c.cellOpts)});
    const box = document.createElement('div');
    box.innerHTML = html;
    const card = box.querySelector('.tab-insert');
    const head = box.querySelector('.tab-insert-heading');
    const count = box.querySelector('.tab-insert-count');
    return {
      hasHeading: !!head,
      hasCount: !!count,
      text: (card.textContent || '').trim(),
      title: card.getAttribute('title') || '',
      aria: card.getAttribute('aria-label') || '',
    };
  })()`);
  assert.strictEqual(res.hasHeading, c.expectHeading, c.name + ': hasHeading');
  assert.strictEqual(res.hasCount, c.expectHeading, c.name + ': hasCount');
  if (!c.expectHeading) {
    assert(!/\d+\s*н\.\s*·/.test(res.text), c.name + ': текст без «N н. · …», получили: ' + res.text);
    assert(res.title.includes('Таб занимает'), c.name + ': справка осталась в title');
    assert(res.aria.includes('Таб занимает'), c.name + ': справка осталась в aria-label');
  }
  ok(c.name);
}

dom.window.close();
console.log(`\n0.904 «Таб-блок без «31 н. · 4 такта»»: ${passed} групп OK`);
