#!/usr/bin/env node
'use strict';
// 0.900–0.902 · Окно таб-вставки: служебные надписи стана убраны.
//
// Владелец прислал два скриншота (2026-12-02) и сказал: «посмотри на размер
// некоторых цифр, они выбиваются» и «надпись tab в редакторе не нужна».
//
// Что видно на скриншоте окна редактора (726×882, замер по пикселям):
//   - цифры лада лада — 35 px высотой («0», «2»), а два знака размера «4/4»
//     в начале стана — 17–19 px: вдвое мельче всех остальных цифр;
//   - во второй системе стана «TAB» нарисован в полный кегль (45×24, 41×30),
//     то есть уменьшение глифов до второй <svg> не доезжало вовсе.
//
// Почему так вышло:
//   1) 0.897 ужимал ключ и размер «на глаз» до 62% кегля — размер уезжал
//      мельче цифр лада;
//   2) проход брал только ПЕРВУЮ <svg> хоста (`root.querySelector('svg')`),
//      а alphaTab кладёт систему/страницу отдельной <svg>.
//
// 0.901: владелец прислал ещё один снимок — «что это за крохотули 4/4?»:
// знак размера приходит НЕ SMuFL-глифом, а обычными цифрами мелким кеглем
// (8 px против 20 px у лада), поэтому глифовый проход 0.900 его не видел.
// Теперь он ищется по геометрии: мельче 70% кегля лада и левее первой ноты.
//
// 0.902: владелец — «надпись 4/4 не нужна». Знак размера скрывается так же,
// как ключ: и SMuFL-глиф (0xE080–0xE089), и обычные мелкие цифры слева от
// первой ноты. Цифры лада и номер такта над станом остаются.
//
// Что сделано в 0.900:
//   - ключ «TAB» в редакторе не рисуем совсем — владелец его не хочет;
//   - знак размера стал читаемым (0.901) и затем убран совсем (0.902);
//   - проход обходит ВСЕ <svg> хоста, поэтому вторая система больше не
//     остаётся с огромным «TAB»;
//   - SMuFL-знак размера скрывается и без геометрии (по коду символа);
//   - из заголовка карточки таба в сетке убрано слово «TAB» (на скриншоте
//     18:08 оно стоит над станом), счёт нот и длина остались.
//
// Запуск: node dev/tests/b13-tab-editor-staff-0900.js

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
// 1. Статика: ключ скрыт, размер подгоняется, заголовок без «TAB»
// =====================================================================
{
  // 0.909: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  // 0.910: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  assert(HTML.includes('ver 0.912'), 'STRUCHORD.html header is ver 0.910');
  assert(SW.includes("const CACHE_NAME = 'struchord-v912';"), 'sw.js CACHE_NAME is struchord-v910');
  assert(README.includes('`0.912`'), 'README header is 0.906');
  assert(ROADMAP.includes('**0.912**'), 'ROADMAP header is 0.906');
  assert(CHANGELOG.includes('## 0.908'), 'CHANGELOG has 0.907 entry');

  assert(HTML.includes('function tabAtTidyStaffGlyphs('), 'проход по глифам стана на месте');
  assert(!HTML.includes('tabAtShrinkStaffGlyphs'), 'прежний проход «на глаз 62%» убран целиком');
  assert(HTML.includes('function tabAtStaffSvgs('), 'обход всех <svg> хоста вынесен в помощник');
  assert(HTML.includes("root.querySelectorAll('svg')"), 'обход идёт по ВСЕМ <svg>, не по первой');
  assert(!HTML.includes('TAB_AT_METER_FALLBACK_SCALE'), 'подгонка кегля размера убрана — надпись скрывается');
  assert(HTML.includes('function tabAtFretHeightIn('), 'высота цифр лада измеряется по замеру');
  assert(HTML.includes('function tabAtDigitTextsIn('), 'цифры стана собираются вместе с их рамками');
  assert(HTML.includes('function tabAtIsMeterDigit('), 'крохотные «4/4» отличаются от цифр лада по геометрии');
  assert(HTML.includes("text.style.display = 'none'"), 'ключ «TAB» скрывается, а не уменьшается');
  assert.strictEqual((HTML.match(/tabAtTidyStaffGlyphs\(host\);/g) || []).length, 2,
    'проход вызывается в renderFinished и повтором в кадре');

  // Заголовок карточки: ни «TAB», ни «31 н. · 4 такта» у цифровой карточки больше нет (0.904).
  assert(!HTML.includes('tab-insert-label'), 'заголовок карточки таба без «TAB»');
  assert(!HTML.includes('<strong class="tab-insert-label">'), 'разметка «TAB» убрана');
  assert(HTML.includes('const heading = useDigits'),
    'у цифровых карточек (useDigits) заголовок не строится');
  ok('Статика 0.902/0.904: ключ и «4/4» скрыты, карточка без «TAB» и без «N н. · M т»');
}

// =====================================================================
// 2. Стенд: синтетический стан alphaTab с замером getBBox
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
    },
  });
  return { w: dom.window, doc: dom.window.document, errors };
}

// Модель alphaTab в SVG: кегль задан на <text> (px или % от родителя), глиф
// растёт от базовой линии вверх. Цифра лада — 0.72 кегля, SMuFL-глиф — 1.
const GLYPH_MODEL = `
  window.__glyphPx = function (el) {
    var chain = [], node = el, px = 16;
    while (node && node.style) { chain.push(node); node = node.parentNode; }
    for (var i = chain.length - 1; i >= 0; i -= 1) {
      var v = chain[i].style && chain[i].style.fontSize;
      if (!v) continue;
      px = /%$/.test(v) ? px * parseFloat(v) / 100 : parseFloat(v);
    }
    return px;
  };
  window.__translateOf = function (el) {
    var dx = 0, dy = 0, node = el;
    while (node && node.getAttribute) {
      var tr = node.getAttribute('transform') || '';
      var k = tr.indexOf('translate(');
      if (k >= 0) {
        var body = tr.slice(k + 10).split(')')[0].replace(',', ' ').trim().split(' ');
        dx += parseFloat(body[0]) || 0;
        dy += parseFloat(body[1]) || 0;
      }
      node = node.parentNode;
    }
    return { x: dx, y: dy };
  };
  window.__boxOf = function (el) {
    var box = null;
    var texts = el.tagName && String(el.tagName).toLowerCase() === 'text'
      ? [el] : Array.prototype.slice.call(el.querySelectorAll ? el.querySelectorAll('text') : []);
    for (var i = 0; i < texts.length; i += 1) {
      var t = texts[i];
      var px = window.__glyphPx(t);
      var label = (t.textContent || '').trim();
      var isDigit = /^[0-9]{1,2}$/.test(label);
      var h = px * (isDigit ? 0.72 : 1);
      var w = Math.max(px * 0.6 * Math.max(label.length, 1), 1);
      var off = window.__translateOf(t);
      var x = off.x + parseFloat(t.getAttribute('x') || 0);
      var y = off.y + parseFloat(t.getAttribute('y') || 0) - h;
      if (!box) box = { x: x, y: y, width: w, height: h };
      else {
        var right = Math.max(box.x + box.width, x + w);
        var bottom = Math.max(box.y + box.height, y + h);
        box.x = Math.min(box.x, x); box.y = Math.min(box.y, y);
        box.width = right - box.x; box.height = bottom - box.y;
      }
    }
    return box || { x: 0, y: 0, width: 0, height: 0 };
  };
  SVGElement.prototype.getBBox = function () { return window.__boxOf(this); };
`;

// Стан alphaTab: ключ (0xE06D), знак размера (0xE080 — TimeSig0), цифры лада.
function staffSvg(clefSize, digitSize, meterSize, smallSize) {
  const d = (x, y, label, size) => `<g transform="translate(${x} ${y})">`
    + `<text x="0" y="0" style="font-size: ${size}px">${label}</text></g>`;
  return '<svg>'
    + `<g transform="translate(148 200)"><text x="0" y="0" style="font-size: ${clefSize}">&#57453;</text></g>`
    + `<g transform="translate(250 180)"><text x="0" y="0" style="font-size: ${meterSize || '62%'}">&#57472;</text></g>`
    + `<g transform="translate(250 240)"><text x="0" y="0" style="font-size: ${meterSize || '62%'}">&#57476;</text></g>`
    + `<g transform="translate(213 137)"><text x="0" y="0" style="font-size: ${smallSize || '10px'}">4</text></g>`
    + `<g transform="translate(213 199)"><text x="0" y="0" style="font-size: ${smallSize || '10px'}">4</text></g>`
    + `<g transform="translate(430 96)"><text x="0" y="0" style="font-size: ${smallSize || '10px'}">2</text></g>`
    + d(324, 220, '0', digitSize)
    + d(430, 180, '4', digitSize)
    + d(610, 180, '2', digitSize)
    + '</svg>';
}

async function runLive() {
  const { w, doc, errors } = boot();
  await sleep(1200);
  w.eval(GLYPH_MODEL);
  const tidy = w.eval('tabAtTidyStaffGlyphs');

  // А. Две системы стана: ключ и «4/4» скрыты в обеих, цифры лада целы.
  {
    const box = doc.createElement('div');
    // Первая система — как в 0.897: ключ уже 62%, вторая — в полный кегль
    // (так alphaTab рисовал вторую <svg>, до которой проход не доезжал).
    box.innerHTML = staffSvg('62%', '20') + staffSvg('38px', '20');
    doc.body.appendChild(box);
    const svgs = Array.from(box.querySelectorAll('svg'));
    assert.strictEqual(svgs.length, 2, 'стан пришёл двумя <svg>');

    const touched = tidy(box);
    assert(touched > 0, 'проход тронул глифы');

    svgs.forEach((svg, i) => {
      const texts = Array.from(svg.querySelectorAll('text'));
      const clef = texts[0];
      assert.strictEqual(clef.style.display, 'none', 'ключ «TAB» скрыт в системе ' + (i + 1));
      assert.strictEqual(clef.getAttribute('aria-hidden'), 'true',
        'скрытый ключ убран из озвучки в системе ' + (i + 1));
      // 0 — ключ, 1–2 — SMuFL-знак размера, 3–4 — мелкие «4/4» цифрами,
      // 5 — номер такта над станом (его не трогаем), 6–8 — цифры лада.
      const frets = texts.slice(6);
      [1, 2, 3, 4].forEach((k) => {
        assert.strictEqual(texts[k].style.display, 'none',
          'знак размера (' + k + ') скрыт в системе ' + (i + 1));
      });
      assert.notStrictEqual(texts[5].style.display, 'none',
        'номер такта над станом остался (он не левее первой ноты)');
      assert.strictEqual(texts[5].style.fontSize, '10px', 'кегль номера такта не тронут');
      frets.forEach((t) => {
        assert.notStrictEqual(t.style.display, 'none', 'цифра лада осталась видимой');
        assert.strictEqual(t.style.fontSize, '20px', 'кегль цифры лада не тронут');
      });
    });
    ok('Две системы стана: «TAB» и «4/4» скрыты в обеих, цифры лада целы');

    // Б. Повтор (renderFinished + кадр) ничего не двигает.
    const before = svgs.map((svg) => Array.from(svg.querySelectorAll('text'))
      .map((t) => t.style.fontSize + '|' + (t.parentNode.getAttribute('transform') || '')).join(','));
    const again = tidy(box);
    const after = svgs.map((svg) => Array.from(svg.querySelectorAll('text'))
      .map((t) => t.style.fontSize + '|' + (t.parentNode.getAttribute('transform') || '')).join(','));
    assert.strictEqual(again, 0, 'повторный проход не находит работы');
    assert.deepStrictEqual(after, before, 'повтор не двигает и не масштабирует глифы');
    ok('Повторный проход идемпотентен: ничего не двигается и не масштабируется');
    box.remove();
  }

  // В. Без геометрии (jsdom/скрытый стан) — запасной шаг 62%, ключ скрыт.
  {
    const saved = w.SVGElement.prototype.getBBox;
    delete w.SVGElement.prototype.getBBox;
    const box = doc.createElement('div');
    box.innerHTML = staffSvg('100%', '20', '100%');
    doc.body.appendChild(box);
    const touched = tidy(box);
    const texts = Array.from(box.querySelectorAll('text'));
    assert.strictEqual(texts[0].style.display, 'none', 'ключ скрыт и без геометрии');
    texts.slice(1, 3).forEach((t, k) => {
      assert.strictEqual(t.style.display, 'none',
        'SMuFL-знак размера скрыт без геометрии (по коду символа), №' + k);
      assert.strictEqual(t.style.fontSize, '100%', 'кегль при скрытии не меняется');
    });
    // Обычные мелкие цифры без геометрии не опознать — их не трогаем.
    texts.slice(3, 5).forEach((t) => {
      assert.notStrictEqual(t.style.display, 'none', 'мелкие цифры без замера не скрываются наугад');
    });
    assert.strictEqual(touched, 3, 'скрыты ключ и два SMuFL-знака размера');
    w.SVGElement.prototype.getBBox = saved;
    box.remove();
    ok('Без getBBox: ключ и SMuFL-размер скрыты по коду символа, стан не ломается');
  }

  // Г. Пустой хост и хост без <svg> — тишина, без исключений.
  {
    const empty = doc.createElement('div');
    doc.body.appendChild(empty);
    assert.strictEqual(tidy(empty), 0, 'пустой хост: нечего трогать');
    const noSvg = doc.createElement('div');
    noSvg.innerHTML = '<div class="tab-at-status">Стан недоступен</div>';
    doc.body.appendChild(noSvg);
    assert.strictEqual(tidy(noSvg), 0, 'хост без стана: нечего трогать');
    empty.remove(); noSvg.remove();
    ok('Пустой хост и хост без стана не роняют проход');
  }

  // Д. Заголовок карточки в сетке: без «TAB» и без «N н. · M такта» (0.904), справка — в title/aria-label.
  {
    const head = w.eval(`(() => {
      const sec = { id: 1, name: 'Intro', timeSig: '4/4', squares: [{ id: 13, beats: 16 }] };
      const sq = sec.squares[0];
      const html = renderTabInsertHtml(sec, sq, '4/4', true);
      const box = document.createElement('div');
      box.innerHTML = html;
      const head = box.querySelector('.tab-insert-heading');
      const card = box.querySelector('.tab-insert');
      return {
        hasHeading: !!head,
        hasCount: !!(head && head.querySelector('.tab-insert-count')),
        label: box.querySelectorAll('.tab-insert-label').length,
        title: card ? (card.getAttribute('title') || '') : '',
      };
    })()`);
    assert.strictEqual(head.hasHeading, false, 'заголовка «31 н. · 4 такта» в цифровой карточке нет (0.904)');
    assert.strictEqual(head.hasCount, false, 'счётчика .tab-insert-count в цифровой карточке нет');
    assert.strictEqual(head.label, 0, 'разметки «TAB» в карточке нет');
    assert(head.title.includes('Таб занимает'), 'справка о тактах и нотах осталась в title: ' + head.title);
    ok('Карточка таба в сетке: без «TAB» и без «N н. · M такта», справка в title на месте');
  }

  const real = errors.filter((e) => !/alphaTab|worker|AudioContext/i.test(e));
  assert.deepStrictEqual(real, [], 'в консоли нет новых ошибок: ' + real.join(' | '));
}

runLive().then(() => {
  console.log('\n' + passed + ' ok, 0 fail');
}).catch((err) => {
  console.error('\nFAIL: ' + (err && err.message || err));
  if (err && err.stack) console.error(err.stack.split('\n').slice(0, 6).join('\n'));
  process.exit(1);
});
