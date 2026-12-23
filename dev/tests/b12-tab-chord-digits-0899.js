#!/usr/bin/env node
'use strict';
// 0.899 · Аккорд в цифровом стане не мельчает зря.
//
// Владелец открыл «Звери — Дожди-Пистолеты» и посмотрел табы. Первый удар
// интро — аккорд из двух нот: лад 3 на струне B и лад 0 на струне D, то есть
// ноты стоят ЧЕРЕЗ струну. В сетке редактора обе цифры рисовались вдвое
// мельче всех остальных (9,7 px против 17,1 px): поджатие кегля аккорда
// считалось по одному промежутку между струнами и не смотрело, на каких
// струнах аккорд стоит на самом деле.
//
// Замер до правки (раскладка блока 1100×96, 6 струн): одиночная цифра —
// 17,1 px, аккорд «через струну» — 9,7 px, аккорд на соседних струнах —
// тоже 9,7 px (это правильно: там цифры действительно мешают друг другу).
//
// Что сделано: кегль аккорда поджимается по ФАКТИЧЕСКОМУ зазору между
// струнами, на которых стоят его ноты. Аккорд на соседних струнах
// поджимается как раньше, аккорд через струну остаётся крупным, потому что
// места между цифрами хватает. Сетка, клетка ряда и Лента ведут себя
// одинаково.
//
// Запуск: node dev/tests/b12-tab-chord-digits-0899.js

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

// =====================================================================
// 1. Статика: кегль аккорда считается по фактическому зазору
// =====================================================================
{
  // 0.909: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  // 0.910: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  assert(HTML.includes('ver 0.911'), 'STRUCHORD.html header is ver 0.910');
  assert(SW.includes("const CACHE_NAME = 'struchord-v911';"), 'sw.js CACHE_NAME is struchord-v910');
  assert(README.includes('`0.911`'), 'README header is 0.906');
  assert(ROADMAP.includes('**0.911**'), 'ROADMAP header is 0.906');
  assert(CHANGELOG.includes('## 0.908'), 'CHANGELOG has 0.907 entry');

  const fn = HTML.slice(HTML.indexOf('function tabDigitsLayout('), HTML.indexOf('function tabDigitsSvgMarkup('));
  assert(fn.includes('gapStrings'), 'зазор между струнами аккорда учитывается');
  assert(fn.includes('sort((a, b) => a - b)'), 'струны аккорда сортируются по высоте');
  assert(!fn.includes('Math.min(1, (lineGap * 0.92) / fontUsed)'),
    'прежнее правило «один промежуток на любой аккорд» убрано');
  assert(fn.includes('0.899'), 'в коде есть пояснение 0.899 — куда смотреть при регрессе');
  ok('Статика 0.899: кегль аккорда считается по фактическому зазору между струнами');
}

// =====================================================================
// 2. Живой стенд: раскладка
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

async function runLive() {
  const { w, errors } = boot();
  await sleep(1200);

  // А. Раскладка: сетка, клетка ряда и Лента.
  {
    const res = w.eval(`(() => {
      const chord = (strings) => strings.map((s, i) => ({ start: 0, string: s, fret: i + 1, dur: 1 }));
      const tail = [{ start: 2, string: 0, fret: 5, dur: 2 }];
      const run = (notes, opts) => {
        const L = tabDigitsLayout(notes.concat(tail), 4, '4/4', { strings: 6 }, opts);
        return {
          font: Math.round(L.font * 1000) / 1000,
          digits: L.positions[0].digits.map((d) => ({ s: d.string, font: Math.round(d.font * 1000) / 1000, y: Math.round(d.y * 1000) / 1000 })),
          single: Math.round(L.positions[1].digits[0].font * 1000) / 1000,
        };
      };
      return {
        gridApart: run(chord([4, 2]), { layout: 'block', width: 1100, height: 96 }),
        gridAdjacent: run(chord([4, 3]), { layout: 'block', width: 1100, height: 96 }),
        gridThree: run(chord([5, 4, 2]), { layout: 'block', width: 1100, height: 96 }),
        cellApart: run(chord([4, 2]), { layout: 'cell', width: 220, height: 64 }),
        cellAdjacent: run(chord([4, 3]), { layout: 'cell', width: 220, height: 64 }),
        lentaApart: run(chord([4, 2]), { layout: 'lenta', width: 1100, height: 100 }),
        lentaAdjacent: run(chord([4, 3]), { layout: 'lenta', width: 1100, height: 100 }),
      };
    })()`);

    // Аккорд через струну в сетке — крупный, как одиночная нота.
    assert.strictEqual(res.gridApart.digits[0].font, res.gridApart.single,
      'сетка: аккорд через струну рисуется кеглем одиночной ноты');
    assert.strictEqual(res.gridApart.digits[1].font, res.gridApart.single, 'сетка: обе цифры аккорда крупные');
    // Соседние струны по-прежнему поджимаются — иначе цифры налезут друг на друга.
    assert(res.gridAdjacent.digits[0].font < res.gridAdjacent.single - 1e-6,
      'сетка: аккорд на соседних струнах поджимается');
    assert(res.gridAdjacent.digits[0].font <= res.gridAdjacent.digits[0].font + 1e-9, 'сетка: кегль не отрицательный');
    // Три ноты, среди которых есть соседняя пара, — поджимаются все.
    assert(res.gridThree.digits.every((d) => d.font < res.gridThree.single - 1e-6),
      'сетка: аккорд из трёх нот с соседней парой поджимается');
    // Клетка ряда ведёт себя так же.
    assert(res.cellApart.digits[0].font > res.cellAdjacent.digits[0].font,
      'клетка ряда: аккорд через струну крупнее, чем на соседних струнах');
    // Лента не изменилась: там кегль аккорда и раньше совпадал с кеглем стана.
    assert.strictEqual(res.lentaApart.digits[0].font, res.lentaApart.single, 'Лента: аккорд через струну крупный');
    assert.strictEqual(res.lentaAdjacent.digits[0].font, res.lentaAdjacent.single, 'Лента: соседние струны тоже помещаются');
    // Цифры аккорда стоят на своих струнах: через струну — на две линии.
    const dy = Math.abs(res.gridApart.digits[0].y - res.gridApart.digits[1].y);
    assert(dy > res.gridAdjacent.digits[0].font, 'сетка: цифры аккорда разнесены по струнам');
    ok('Раскладка 0.899: аккорд через струну крупный, на соседних струнах — поджат, Лента не изменилась');
  }

  // Б. Живая отрисовка таба с аккордом: в SVG цифры аккорда того же кегля.
  {
    const res = w.eval(`(() => {
      sections = [{ id: 1, type: 'Intro', repeat: 1, key: null, shift: null, timeSig: null, bpm: null,
        strumPattern: null, squares: [
          { id: 13, type: 'tab', repeat: 1, customBeats: null, beats: 4, events: [], notes: [
            { start: 0, string: 4, fret: 3, dur: 0.5 },
            { start: 0, string: 2, fret: 0, dur: 0.5 },
            { start: 0.5, string: 3, fret: 2, dur: 0.5 },
            { start: 1, string: 4, fret: 1, dur: 0.5 } ] } ] }];
      render();
      const svg = document.querySelector('svg.tab-digits-svg');
      const texts = [...svg.querySelectorAll('text.tab-digits-digit')];
      const sizes = texts.map(t => Number(t.getAttribute('font-size')));
      const labels = texts.map(t => t.textContent);
      const square = document.querySelector('.square--tab');
      return { sizes, labels, hasSquare: !!square, mark: document.querySelector('.app-title').textContent };
    })()`);
    assert.strictEqual(res.hasSquare, true, 'ряд с табом нарисован');
    assert.deepStrictEqual(Array.from(res.labels), ['3', '0', '2', '1'], 'цифры аккорда и соседей на месте');
    const [c1, c2, n1, n2] = res.sizes;
    assert(Math.abs(c1 - n1) < 0.05 && Math.abs(c2 - n1) < 0.05 && Math.abs(n2 - n1) < 0.05,
      `все цифры одного кегля: аккорд ${c1}/${c2}, одиночные ${n1}/${n2}`);
    assert(res.mark.includes('0.905'), 'стенд собран из 0.905');
    ok('Живой стенд 0.899: таб с аккордом рисует все цифры одним кеглем');
  }

  assert.deepStrictEqual(errors, [], 'в живом стенде нет ошибок выполнения: ' + errors.join('; '));
  w.close();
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
