#!/usr/bin/env node
'use strict';
/**
 * 0.909 · ★ хвата (итерация) — часть 3: реальный Chromium E2E.
 * Запуск: node dev/tests/starred-fingering-0909-tooltip-browser.js
 * (сам поднимает HTTP-сервер на 127.0.0.1 со свободным портом; внешний сервер не нужен).
 *
 * Проверяет в реальной раскладке браузера (по реальным прямоугольникам и чернилам Range):
 *  1. Главный тултип гитары (STD) на масштабах интерфейса 100 / 125 / 150:
 *     - ширина карточки НЕ скачет и равна 10rem (160 / 200 / 240 px) независимо от
 *       наличия подписи Nfr (в т.ч. 11fr) и от числа ★ (0, несколько и 15 ★);
 *     - подписи Nfr (включая 11fr), ✕ и ○ лежат внутри карточки, не обрезаны сверху
 *       viewBox (у компактного тултипа viewBox начинается с 0 5 ...) и не наезжают
 *       на струны сетки; кнопки ‹ › ✎ (.tooltip-controls) на месте (у Am все три:
 *       ‹, › и ✎), внутри ширины карточки и ниже нижней линии сетки;
 *     - ★ в правом верхнем углу абсолютом (.tooltip-star-btn), не наезжает на имя
 *       аккорда (ни боксом, ни реальными чернилами текста Range): C#m7b5, F#m7(b9),
 *       слэши (C/G, C/E, C#m7b5/G#).
 *  2. Укулеле во ВСЕХ ЧЕТЫРЁХ строях (high-g, low-g, baritone, canadian) на 100/125/150:
 *     - ★ присутствует, тултип компактный (viewBox 0 5 116 175), ширина карточки
 *       всегда 8.5rem (136 / 170 / 204 px) и при открытом хвате без Nfr, и при хвате
 *       с Nfr; ★ не перекрывает длинные имена и слэши;
 *     - реальный клик по ★ ставит в starredFingerings 4-струнный хват с ключом
 *       этого строя (подпись @uke:<строй>).
 *  3. Превью (#preview-tooltip), закреп (#pinnedFingering), лента (renderFingeringSVG
 *     с аргументами ленты) и режим клавиш НЕ изменились и ★ там НЕТ:
 *     - #preview-tooltip: нет ★, нет .is-compact-fret-tip, прежний viewBox "0 0 ... 180";
 *     - реальный pinFingeringFromTooltip(): в #pinnedFingering нет ★ и нет
 *       .is-compact-fret-tip, viewBox прежнего формата 0.908 («0 0 124 174» без Nfr и
 *       «0 0 140 174» с Nfr — padLeft закрепа по-прежнему зависит от Nfr!);
 *     - renderFingeringSVG для ленты/закрепа без compactTip побайтово совпадает с
 *       вызовом с явным compactTip: false и даёт прежние атрибуты 0.908;
 *     - клавиши: #b39KeysPanel с живым svg.b39-keys-svg (rect[data-midi]) на месте,
 *       внутри нет ★ и нет compactTip.
 *  4. Несохранённые ★ в браузере переживают НАСТОЯЩИЙ page.reload(): открываем песню
 *     A из библиотеки, ставим ★ кликом, перезагружаем страницу, снова открываем песню
 *     A — ★ в памяти и применяется при ручном вводе; в песню B не перетекает.
 *  5. Приёмка R6 в Chromium:
 *     - ширина вьюпорта 390px: горизонтальной прокрутки документа/тела нет, карточка
 *       тултипа с ★ и длинным именем целиком внутри 390px;
 *     - открытие через file:// (двойной клик): работает тултип гитары с ★ и compactTip,
 *       клик по ★ сохраняет в localStorage;
 *     - за весь тест 0 ошибок в консоли браузера и 0 необработанных pageerror.
 */

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { pathToFileURL } = require('url');

if (fs.existsSync('/tmp/al2023/lib')) {
  process.env.LD_LIBRARY_PATH = ['/tmp/al2023/lib', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
}

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = fs.readFileSync(path.join(ROOT, 'STRUCHORD.html'), 'utf8');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = decodeURIComponent((req.url || '/').split('?')[0]);
      let rel = cleanUrl.replace(/^\/+/, '');
      if (!rel || rel.endsWith('/')) rel = rel + 'STRUCHORD.html';
      const full = path.resolve(ROOT, rel);
      if (!full.startsWith(ROOT + path.sep) && full !== ROOT) {
        res.statusCode = 403;
        res.end('Forbidden');
        return;
      }
      if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', MIME[path.extname(full).toLowerCase()] || 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-store');
      fs.createReadStream(full).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, url: `http://127.0.0.1:${server.address().port}/STRUCHORD.html` });
    });
  });
}

function loadPuppeteer() {
  const candidates = [
    'puppeteer',
    'puppeteer-core',
    path.join(ROOT, 'node_modules', 'puppeteer'),
    path.join(ROOT, 'node_modules', 'puppeteer-core'),
  ];
  for (const c of candidates) {
    try { return require(c); } catch (_) {}
  }
  throw new Error('Не найден модуль puppeteer/puppeteer-core');
}

async function resolveChromium() {
  if (process.env.CHROMIUM_BIN && fs.existsSync(process.env.CHROMIUM_BIN)) return process.env.CHROMIUM_BIN;
  if (fs.existsSync('/tmp/chromium')) return '/tmp/chromium';
  try {
    const sp = require('@sparticuz/chromium');
    const mod = sp.default || sp;
    return await mod.executablePath();
  } catch (_) {
    return undefined; // puppeteer подставит свой дефолтный путь
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let okCount = 0;
function ok(msg) {
  okCount++;
  console.log('  ok  ' + msg);
}

// Общая функция измерения видимого тултипа внутри браузера.
async function measureTip(page, tipId) {
  return page.evaluate((tid) => {
    const tip = document.getElementById(tid);
    const rRect = (r) => r ? ({
      l: +r.left.toFixed(2), r: +r.right.toFixed(2),
      t: +r.top.toFixed(2), b: +r.bottom.toFixed(2),
      w: +r.width.toFixed(2), h: +r.height.toFixed(2),
    }) : null;
    const overlap = (a, b) => !!(a && b && !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b));
    const inkOf = (el) => {
      if (!el) return null;
      const rg = document.createRange();
      rg.selectNodeContents(el);
      return rRect(rg.getBoundingClientRect());
    };
    const tr = tip.getBoundingClientRect();
    const content = tip.querySelector('.fingering-content');
    const svg = tip.querySelector('.fingering-svg-container svg');
    const svgR = svg ? svg.getBoundingClientRect() : null;
    const nameEl = tip.querySelector('.fingering-chord-name');
    const nameBox = nameEl ? rRect(nameEl.getBoundingClientRect()) : null;
    const nameInk = inkOf(nameEl);
    const star = tip.querySelector('.tooltip-star-btn');
    const starR = star ? rRect(star.getBoundingClientRect()) : null;
    const ctrl = tip.querySelector('.tooltip-controls');
    const ctrlR = ctrl ? rRect(ctrl.getBoundingClientRect()) : null;

    const hLines = svg ? [...svg.querySelectorAll('line')].filter((l) => l.getAttribute('x1') !== l.getAttribute('x2')).map((l) => l.getBoundingClientRect()) : [];
    const vLines = svg ? [...svg.querySelectorAll('line')].filter((l) => l.getAttribute('x1') === l.getAttribute('x2')).map((l) => l.getBoundingClientRect()) : [];
    const minGridLeft = vLines.length ? Math.min(...vLines.map((v) => v.left)) : null;
    const maxGridBottom = hLines.length ? Math.max(...hLines.map((h) => h.bottom)) : null;

    const fr = svg ? [...svg.querySelectorAll('text')].filter((t) => /fr$/.test(t.textContent)).map((t) => {
      const b = rRect(t.getBoundingClientRect());
      return {
        txt: t.textContent,
        l: +(b.l - tr.left).toFixed(2),
        r: +(b.r - tr.left).toFixed(2),
        inCardLeft: b.l >= tr.left - 0.5,
        clearOfGrid: minGridLeft === null || b.r <= minGridLeft + 1.5,
      };
    }) : [];

    const xs = svg ? [...svg.querySelectorAll('text')].filter((t) => t.textContent === '✕').map((t) => rRect(t.getBoundingClientRect())) : [];
    // Только маркеры открытых струн над грифом: их SVG cy < 25 (порожек на y=25).
    const openCircles = svg ? [...svg.querySelectorAll('circle')].filter((c) => Number(c.getAttribute('cy')) < 25).map((c) => rRect(c.getBoundingClientRect())) : [];

    return {
      disp: getComputedStyle(tip).display,
      tipW: +tr.width.toFixed(2), tipH: +tr.height.toFixed(2),
      tipLeft: +tr.left.toFixed(2), tipRight: +tr.right.toFixed(2),
      viewBox: svg ? svg.getAttribute('viewBox') : null,
      compact: !!(content && content.classList.contains('is-compact-fret-tip')),
      starCount: tip.querySelectorAll('.tooltip-star-btn').length,
      star: starR, starPos: star ? getComputedStyle(star).position : null,
      starInCard: starR ? (starR.l >= tr.left - 0.5 && starR.r <= tr.right + 0.5 && starR.t >= tr.top - 0.5) : false,
      starOverNameBox: overlap(starR, nameBox), starOverNameInk: overlap(starR, nameInk),
      nameText: nameEl ? nameEl.textContent : null, nameInk, nameBox,
      nameInkInCard: nameInk ? (nameInk.l >= tr.left - 0.5 && nameInk.r <= tr.right + 0.5) : true,
      // ✕ и ○ не обрезаны сверху срезанным viewBox: их верх и низ внутри отображаемой области SVG:
      xsCount: xs.length,
      xsInsideSvg: xs.every((x) => (!svgR || (x.t >= svgR.top - 0.5 && x.b <= svgR.bottom + 0.5))),
      openCount: openCircles.length,
      openInsideSvg: openCircles.every((c) => (!svgR || (c.t >= svgR.top - 0.5 && c.b <= svgR.bottom + 0.5))),
      fr,
      ctrlPresent: !!ctrl,
      ctrlBtns: ctrl ? [...ctrl.querySelectorAll('button')].map((b) => b.className) : [],
      ctrlOk: ctrlR ? (ctrlR.l >= tr.left - 0.5 && ctrlR.r <= tr.right + 0.5 && (maxGridBottom === null || ctrlR.t >= maxGridBottom - 1.5)) : null,
    };
  }, tipId);
}

function assertCleanCompactTip(m, expectedW, label) {
  assert.strictEqual(m.disp, 'block', label + ': тултип реально видим (display:block)');
  assert.strictEqual(m.compact, true, label + ': у главного тултипа есть .is-compact-fret-tip');
  assert(m.viewBox && m.viewBox.startsWith('0 5 '), `${label}: viewBox компактного тултипа начинается с "0 5 ", получили ${m.viewBox}`);
  assert(Math.abs(m.tipW - expectedW) <= 1, `${label}: ширина карточки ${m.tipW}px (ожидается ${expectedW}px)`);
  assert.strictEqual(m.starCount, 1, label + ': ровно одна кнопка ★');
  assert(m.star && m.starPos === 'absolute' && m.starInCard, label + ': ★ в абсолютном слое внутри угла карточки');
  assert.strictEqual(m.starOverNameInk, false, `${label}: ★ не перекрывает чернила названия (${m.nameText})`);
  assert.strictEqual(m.starOverNameBox, false, label + ': ★ не перекрывает бокс названия');
  assert.strictEqual(m.nameInkInCard, true, label + ': название целиком внутри ширины карточки');
  assert(m.xsInsideSvg, label + ': все ✕ внутри видимой области SVG (не обрезаны срезом viewBox сверху)');
  assert(m.openInsideSvg, label + ': все ○ внутри видимой области SVG (не обрезаны срезом viewBox сверху)');
  assert(m.fr.every((f) => f.inCardLeft && f.clearOfGrid), label + ': все подписи Nfr/11fr внутри левого края карточки и не наезжают на сетку');
  assert.strictEqual(m.ctrlOk, true, label + ': панель управления .tooltip-controls внутри ширины карточки и ниже сетки');
}

(async () => {
  const puppeteer = loadPuppeteer();
  const executablePath = await resolveChromium();
  const srv = await startStaticServer();
  const baseUrl = srv.url;
  const browser = await puppeteer.launch({
    executablePath,
    headless: 'new',
    env: {
      ...process.env,
      LD_LIBRARY_PATH: ['/tmp/al2023/lib', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':'),
    },
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
  });

  const errors = [];
  const attachWatch = (p, tag) => {
    // В странице есть штатный beforeunload при несохранённых правках (строка 89413) —
    // принимаем системные диалоги при программных переходах, чтобы навигация не висела.
    p.on('dialog', (d) => { d.accept().catch(() => {}); });
    p.on('pageerror', (e) => errors.push(`${tag} pageerror: ` + e.message));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(`${tag} console.error: ` + m.text());
    });
  };

  try {
    const page = await browser.newPage();
    attachWatch(page, 'main');
    await page.setViewport({ width: 1280, height: 960, deviceScaleFactor: 1 });
    await page.evaluateOnNewDocument(() => {
      try {
        localStorage.setItem('struchord-default-instrument', 'guitar');
      } catch (_) {}
    });
    await page.goto(baseUrl, { waitUntil: 'load', timeout: 60000 });
    await sleep(1000);

    // Подготовка стенда в окне: ячейки с явным хвата/именем, чтобы рисовался ровно нужный рисунок.
    // Одноразовая подготовка текущей открытой песни в гитаре STD без сброса песни на каждом кадре:
    async function initGuitarStdSong() {
      await page.evaluate(() => {
        starredFingerings.clear();
        startNewSongFromHome();
        const T = window.StruChordTracks, tid = T.state().mainTrackId;
        T.setActive(tid);
        T.setInstrument(tid, 'guitar');
        b39ChangeTuning('e-std');
        T.setActive(tid);
        showFingering.checked = true;
        globalKey = 'C'; keyMode = 'manual';
      });
      await sleep(120);
    }

    // В showTip меняем только ячейки (sections) и starredFingerings — строй и инструмент дорожки не сбрасываем!
    async function showTip(name, fing, starsCount) {
      await page.evaluate(({ n, f, sc }) => {
        starredFingerings.clear();
        for (let i = 0; i < (sc || 0); i++) starredFingerings.set('ProbeStar' + i + '|', { shape: [0, 2, 2, 1, 0, 0] });
        sections.splice(0, sections.length, {
          id: 810, type: 'Verse', repeat: 1, key: 'C', timeSig: '4/4',
          squares: [{
            id: 811, repeat: 1, beats: 4, customBeats: 4,
            events: [{ chord: n, span: 4, timeSig: null, fingering: f === null ? null : f, fingeringTuning: (typeof tuningKeySuffix === 'function' ? tuningKeySuffix() : '') }],
          }],
        });
        globalKey = 'C'; keyMode = 'manual';
        render();
      }, { n: name, f: fing, sc: starsCount || 0 });
      await sleep(240);
      await page.evaluate((n) => {
        const w = document.querySelector('.chord-wrapper');
        if (w) w.scrollIntoView({ block: 'center', inline: 'center' });
        hideFingeringTooltip(false, true);
        hideFingeringTooltip(true, true);
        showFingeringTooltip(n, w, false);
      }, name);
      await sleep(220);
    }

    const firstModalOpen = await page.evaluate(() => {
      const m = document.querySelector('.first-instrument-modal');
      return !!m && !!m.closest('.strum-modal-overlay') && m.getBoundingClientRect().height > 0 && getComputedStyle(m.closest('.strum-modal-overlay')).display !== 'none';
    });
    assert.strictEqual(firstModalOpen, false, 'модальное окно первого запуска «На чём вы играете?» не перекрывает рабочее поле');
    ok('Старт в браузере без блокирующих модалок первого запуска (default-instrument записан в LS заранее)');

    // --- 1. Масштабы гитары 100 / 125 / 150 ---
    const GUITAR_CASES = [
      { label: 'Am открытый без Nfr (есть ✕ и ○)', name: 'Am', fing: 'x,0,2,2,1,0', expectXs: true, expectOpen: true, expectFr: false },
      { label: 'Am позиционный 5fr', name: 'Am', fing: 'x,5,7,7,5,8', expectFr: true },
      { label: 'F#m7(b9) позиция 11fr — длинное имя из ТЗ + 11fr', name: 'F#m7(b9)', fing: '11,13,13,11,11,11', expectFr: true, expect11fr: true },
      { label: 'C#m7b5 — имя из ТЗ + ✕', name: 'C#m7b5', fing: 'x,4,5,4,5,x', expectFr: true, expectXs: true },
      { label: 'Слэш C/E', name: 'C/E', fing: 'x,3,2,0,1,0', expectXs: true, expectOpen: true },
      { label: 'Слэш с длинным басом C#m7b5/G#', name: 'C#m7b5/G#', fing: '4,5,4,4,5,x', expectFr: true },
      { label: 'Слэш C/G', name: 'C/G', fing: 'x,3,2,0,1,0', expectOpen: true },
    ];
    const scaleWidthsG = {};
    for (const pct of [100, 125, 150]) {
      await page.evaluate((p) => {
        setUiScale(p); // пишет localStorage['struchord-ui-scale'] и --ui-scale (штатная настройка масштаба)
      }, pct);
      // Проверим ранний применяемый LS-скрипт: на 150 дополнительно перезагрузим страницу реально
      if (pct === 150) {
        await page.reload({ waitUntil: 'load', timeout: 60000 });
        await sleep(900);
      }
      await initGuitarStdSong();
      const remPx = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
      assert(Math.abs(remPx - (pct / 100) * 16) < 0.25, `масштаб ${pct}%: 1rem = ${remPx}px (ожидалось ${16 * pct / 100}px)`);
      const expW = 10 * remPx;

      const measured = [];
      for (const c of GUITAR_CASES) {
        await showTip(c.name, c.fing, 0);
        const m = await measureTip(page, 'fingering-tooltip');
        assertCleanCompactTip(m, expW, `[guitar ${pct}%] ${c.label}`);
        if (c.expectXs) assert(m.xsCount >= 1, `${c.label}: на грифе действительно есть маркеры ✕`);
        if (c.expectOpen) assert(m.openCount >= 1, `${c.label}: на грифе действительно есть кружки ○ открытых струн`);
        if (c.expectFr) assert(m.fr.length >= 1, `${c.label}: подпись Nfr действительно нарисована`);
        if (!c.expectFr) assert.strictEqual(m.fr.length, 0, `${c.label}: подписи Nfr нет`);
        if (c.expect11fr) assert(m.fr.some((f) => f.txt === '11fr'), `${c.label}: подпись именно «11fr» нарисована и читаема`);
        measured.push({ c, m });
      }
      const wNoFr = measured[0].m.tipW;
      const w11fr = measured.find((x) => x.c.expect11fr).m.tipW;
      assert.strictEqual(w11fr, wNoFr, `гитара ${pct}%: ширина при «11fr» (${w11fr}) идентична ширине без Nfr (${wNoFr}) — никакого скачка 180↔200`);

      // Число ★ не влияет на ширину: 0 ★ (проверено выше) против 15 ★:
      await showTip('Am', 'x,0,2,2,1,0', 15);
      const mStars15 = await measureTip(page, 'fingering-tooltip');
      assertCleanCompactTip(mStars15, expW, `[guitar ${pct}%] при 15 ★ в модели`);
      assert.strictEqual(mStars15.tipW, wNoFr, `гитара ${pct}%: при 15 ★ ширина (${mStars15.tipW}) такая же, как при 0 ★ (${wNoFr})`);

      scaleWidthsG[pct] = expW;
      ok(`Гитара при масштабе ${pct}%: ширина всегда ${Math.round(expW)}px (0 ★ и 15 ★, без Nfr и с 5fr/11fr), ✕/○/Nfr/‹ › ✎ и имена без наложений`);
    }

    // Проверим наличие ВСЕХ трёх кнопок ‹ › ✎ на настоящем библиотечном Am (несколько вариантов):
    await page.evaluate(() => setUiScale(125));
    await showTip('Am', null, 0);
    const mAmVariants = await measureTip(page, 'fingering-tooltip');
    assert(mAmVariants.ctrlBtns.includes('tooltip-nav-left') && mAmVariants.ctrlBtns.includes('tooltip-nav-right') && mAmVariants.ctrlBtns.includes('tooltip-edit-btn'),
      'на библиотечном Am в тултипе присутствуют все три кнопки управления ‹ (nav-left), › (nav-right) и ✎ (edit)');
    assert.strictEqual(mAmVariants.tipW, 200, 'библиотечный Am тоже имеет ширину 200px при масштабе 125%');
    ok('Тултип содержит рабочий ряд ‹ › ✎ (.tooltip-nav-left, .tooltip-nav-right, .tooltip-edit-btn), проверен на Am');

    // --- 2. Укулеле — 4 строя (high-g, low-g, baritone, canadian) на 100 / 125 / 150 ---
    for (const pct of [100, 125, 150]) {
      await page.evaluate((p) => setUiScale(p), pct);
      const remPx = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
      const expW = 8.5 * remPx;
      const ukeTrackId = await page.evaluate(() => {
        startNewSongFromHome();
        const T = window.StruChordTracks, tid = T.state().mainTrackId;
        T.setActive(tid);
        T.setInstrument(tid, 'ukulele');
        return tid;
      });
      await sleep(200);
      for (const ut of ['high-g', 'low-g', 'baritone', 'canadian']) {
        const ukeOk = await page.evaluate(({ tid, t }) => {
          const T = window.StruChordTracks;
          T.setActive(tid);
          b39ChangeTuning(t);
          return tuningKeySuffix();
        }, { tid: ukeTrackId, t: ut });
        assert.strictEqual(ukeOk, '@uke:' + ut, `активный строй укулеле переключён ровно на ${ut} (tuningKeySuffix = ${ukeOk})`);
        await sleep(120);

        // Хват без Nfr и с ○ (2,0,0,0 — на 0.908 давал ширину 150px вместо 170px):
        await showTip('Am', '2,0,0,0', 0);
        const m1 = await measureTip(page, 'fingering-tooltip');
        assertCleanCompactTip(m1, expW, `[uke ${ut} ${pct}%] 2,0,0,0`);
        assert.strictEqual(m1.nameText, 'Am', `[uke ${ut}] в тултипе нарисовано название Am`);
        assert(m1.openCount >= 3, `[uke ${ut}] на грифе 2,0,0,0 действительно нарисованы ○ открытых струн (получили ${m1.openCount})`);
        assert.strictEqual(m1.fr.length, 0, `[uke ${ut}] на 2,0,0,0 нет подписи Nfr`);

        // Хват с Nfr (5,7,7,5 — минимальный лад 5, подпись 5fr):
        await showTip('G', '5,7,7,5', 0);
        const m2 = await measureTip(page, 'fingering-tooltip');
        assertCleanCompactTip(m2, expW, `[uke ${ut} ${pct}%] G 5,7,7,5 (с Nfr)`);
        assert(m2.fr.length >= 1, `[uke ${ut}] на 5,7,7,5 действительно есть подпись Nfr`);
        assert(m2.fr.some((f) => f.txt === '5fr'), `[uke ${ut}] на 5,7,7,5 нарисована именно подпись «5fr» (получили ${JSON.stringify(m2.fr.map((f) => f.txt))})`);
        assert.strictEqual(m2.tipW, m1.tipW, `укулеле ${ut} (${pct}%): ширина с Nfr (${m2.tipW}) = ширине без Nfr (${m1.tipW})`);

        // Проверим ✕ (хват с приглушённой струной 'x,5,7,5') и длинное имя/слэш на узком укулельном тултипе:
        await showTip('F#m7(b9)', 'x,5,7,5', 0);
        const m3 = await measureTip(page, 'fingering-tooltip');
        assertCleanCompactTip(m3, expW, `[uke ${ut} ${pct}%] F#m7(b9) 'x,5,7,5'`);
        assert.strictEqual(m3.nameText, 'F#m7(b9)', `[uke ${ut}] в тултипе нарисовано название F#m7(b9)`);
        assert(m3.xsCount >= 1, `[uke ${ut}] на хвате 'x,5,7,5' нарисован ✕ на первой струне`);

        // Самый жёсткий по ширине вариант имени — длинный слэш C#m7b5/G# на карточке шириной 8.5rem:
        await showTip('C#m7b5/G#', 'x,4,6,5', 0);
        const m4 = await measureTip(page, 'fingering-tooltip');
        assertCleanCompactTip(m4, expW, `[uke ${ut} ${pct}%] длинный слэш C#m7b5/G# на ширине 8.5rem`);
        assert.strictEqual(m4.nameText, 'C#m7b5/G#', `[uke ${ut}] нарисовано полное длинное слэш-имя C#m7b5/G#`);

        // Реальный клик по ★ ставит 4-струнный хват укулеле с ключом этого строя и применяется при вводе:
        await showTip('G', '0,2,3,2', 0);
        const btnHandle = await page.$('#fingering-tooltip .tooltip-star-btn');
        assert(btnHandle, `[uke ${ut}] звёздочка в тултипе укулеле найдена для реального клика`);
        const hit = await page.evaluate(() => {
          const b = document.querySelector('#fingering-tooltip .tooltip-star-btn');
          const r = b.getBoundingClientRect();
          const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          const el = document.elementFromPoint(cx, cy);
          return { cx, cy, hitsStar: !!(el && el.closest && el.closest('.tooltip-star-btn')) };
        });
        assert(hit.hitsStar, `[uke ${ut}] точка реального мышиного клика по ★ (${hit.cx}, ${hit.cy}) не перекрыта другими панелями/модалками`);
        await page.mouse.click(hit.cx, hit.cy);
        await sleep(200);
        const starInfo = await page.evaluate(({ name, tuningId }) => {
          const all = [...starredFingerings.entries()];
          const item = all.length === 1 ? all[0] : null;
          const key = item ? item[0] : null;
          const shape = item && item[1] && Array.isArray(item[1].shape) ? item[1].shape.slice() : null;
          // Проверим сквозное применение этой ★ при ручном вводе G в НОВУЮ ячейку (с реальной сменой имени):
          const T = window.StruChordTracks, tid = T.state().mainTrackId;
          T.setActive(tid);
          const sec = sections[0], sq = sec.squares[0];
          sq.events.push({ chord: 'C', span: 4, timeSig: null, fingeringTuning: tuningKeySuffix() });
          render();
          const evNew = sq.events[sq.events.length - 1];
          const tSuffixNow = tuningKeySuffix();
          setManualInputChord(evNew, name, { secId: sec.id, sqId: sq.id, ei: sq.events.length - 1 });
          const toStr = (v) => v == null ? null : (Array.isArray(v) ? v.join(',') : String(v));
          const lsRaw = localStorage.getItem('starredFingerings');
          return {
            size: starredFingerings.size, key, shape, tSuffixNow,
            suffixOk: typeof key === 'string' && key.endsWith('@uke:' + tuningId),
            newFing: toStr(evNew.fingering),
            standingFing: toStr(sq.events[0].fingering),
            lsHas: !!lsRaw,
          };
        }, { name: 'G', tuningId: ut });
        assert.strictEqual(starInfo.size, 1, `[uke ${ut}] после клика ★ ровно одна запись в starredFingerings`);
        assert(starInfo.shape && starInfo.shape.length === 4,
          `[uke ${ut}] клик ★ записал 4-струнный хват в starredFingerings (получили ${JSON.stringify(starInfo.shape)})`);
        assert(starInfo.suffixOk, `[uke ${ut}] ключ ★ содержит подпись именно этого строя @uke:${ut}, получили ключ ${starInfo.key}`);
        assert.strictEqual(starInfo.tSuffixNow, '@uke:' + ut, `[uke ${ut}] в момент проверки ввода активен именно строй ${ut}`);
        assert.strictEqual(starInfo.newFing, starInfo.shape.join(','),
          `[uke ${ut}] после клика ★ новое ручное вхождение G на укулеле получило хват ★ (${starInfo.newFing} = ${starInfo.shape.join(',')})`);
        assert.strictEqual(starInfo.standingFing, '0,2,3,2', `[uke ${ut}] стоящая ячейка G на укулеле не изменилась`);
        assert(starInfo.lsHas, `[uke ${ut}] клик ★ на укулеле синхронизировал LS-ключ 'starredFingerings'`);
      }
      ok(`Укулеле на масштабе ${pct}%: все 4 строя (high-g/low-g/baritone/canadian) — ширина ${Math.round(expW)}px независимо от Nfr, ✕/○ целы, клик ★ даёт 4-струнный хват со своим строем`);
    }

    // Вернём гитару в STD и масштаб 125%:
    await page.evaluate(() => {
      setUiScale(125);
      const T = window.StruChordTracks, tid = T.state().mainTrackId;
      T.setActive(tid);
      T.setInstrument(tid, 'guitar');
      b39ChangeTuning('e-std');
      starredFingerings.clear();
    });
    await sleep(200);

    // --- 3. Превью (#preview-tooltip), закреп (#pinnedFingering), лента и клавиши НЕ изменились ---
    {
      // (a) Превью: тот же хват Am x,0,2,2,1,0 на соседнем аккорде, открываем с isPreview = true
      await showTip('Am', 'x,0,2,2,1,0', 0);
      await page.evaluate(() => {
        showFingeringTooltip('Am', document.querySelector('.chord-wrapper'), true);
      });
      await sleep(260);
      const mPrev = await measureTip(page, 'preview-tooltip');
      assert.strictEqual(mPrev.starCount, 0, 'в #preview-tooltip НЕТ кнопки ★');
      assert.strictEqual(mPrev.compact, false, 'у #preview-tooltip НЕТ класса .is-compact-fret-tip');
      assert(mPrev.viewBox && mPrev.viewBox.startsWith('0 0 ') && mPrev.viewBox.endsWith(' 180'),
        `у #preview-tooltip прежний viewBox с верхом 0 и высотой 180 (получили ${mPrev.viewBox})`);
      ok('Превью #preview-tooltip без ★ и без compactTip — прежний viewBox «0 0 ... 180»');

      // Закроем превью, проверим закреп реальным pinFingeringFromTooltip():
      await page.evaluate(() => { hideFingeringTooltip(true, true); });
      await showTip('Am', 'x,0,2,2,1,0', 0);
      const pinnedOpenW = await measureTip(page, 'fingering-tooltip');
      assert(pinnedOpenW.viewBox === '0 5 140 175', 'перед закрепом главный тултип показывает компактный гриф');

      const pinRes = await page.evaluate(async () => {
        const r = pinFingeringFromTooltip();
        await new Promise((res) => setTimeout(res, 260));
        const host = document.getElementById('pinnedFingering');
        const svg = host.querySelector('.fingering-svg-container svg');
        return {
          ret: r, display: getComputedStyle(host).display, hidden: host.hidden,
          vb: svg && svg.getAttribute('viewBox'),
          starCount: host.querySelectorAll('.tooltip-star-btn').length,
          compactCount: host.querySelectorAll('.is-compact-fret-tip').length,
          contentCls: (host.querySelector('.fingering-content') || {}).className || '',
        };
      });
      assert.strictEqual(pinRes.ret, true, 'pinFingeringFromTooltip() штатно закрепил хват');
      assert(pinRes.display !== 'none' && !pinRes.hidden, '#pinnedFingering виден после закрепа');
      assert.strictEqual(pinRes.starCount, 0, 'в закрепе #pinnedFingering НЕТ ★');
      assert.strictEqual(pinRes.compactCount, 0, 'в закрепе НЕТ класса .is-compact-fret-tip');
      assert.strictEqual(pinRes.contentCls, 'fingering-content', 'контейнер закрепа остаётся обычным .fingering-content');
      assert.strictEqual(pinRes.vb, '0 0 124 174', `закреп рисует прежний viewBox "0 0 124 174" (как 0.908), получили ${pinRes.vb}`);

      // И закреп с Nfr («11fr»): padLeft закрепа по-прежнему зависит от Nfr (0 0 140 174), а НЕ фиксирован как в главном тултипе!
      await page.evaluate(() => { if (typeof unpinFingering === 'function') unpinFingering(); });
      await sleep(120);
      await showTip('F#m', '11,13,13,11,11,11', 0);
      const pin11 = await page.evaluate(async () => {
        const r = pinFingeringFromTooltip();
        await new Promise((res) => setTimeout(res, 260));
        const host = document.getElementById('pinnedFingering');
        const svg = host.querySelector('.fingering-svg-container svg');
        return { ret: r, vb: svg && svg.getAttribute('viewBox'), compact: host.querySelectorAll('.is-compact-fret-tip').length };
      });
      assert.strictEqual(pin11.ret, true, 'позиционный хват тоже закрепился штатно');
      assert.strictEqual(pin11.vb, '0 0 140 174', `в закрепе при 11fr сохранился прежний viewBox "0 0 140 174" (viewBox закрепа по-прежнему зависит от Nfr — поведение 0.908!), получили ${pin11.vb}`);
      assert.strictEqual(pin11.compact, 0, 'у позиционного хвата в закрепе тоже нет compactTip');

      // Лента и общий вызов renderFingeringSVG без compactTip — байт-в-байт как с compactTip:false и с прежними viewBox:
      const ribbonSvg = await page.evaluate(() => {
        const a = renderFingeringSVG(['x', 0, 2, 2, 1, 0], undefined, { barreOff: null, customFingers: null, chord: 'Am', cellKey: '1:1:0' });
        const b = renderFingeringSVG(['x', 0, 2, 2, 1, 0], undefined, { barreOff: null, customFingers: null, chord: 'Am', cellKey: '1:1:0', compactTip: false });
        const pinA = renderFingeringSVG(['x', 0, 2, 2, 1, 0], 24, { scale: 1.08, barreOff: null, customFingers: null, chord: 'Am', cellKey: '1:1:0' });
        const pinB = renderFingeringSVG(['x', 0, 2, 2, 1, 0], 24, { scale: 1.08, barreOff: null, customFingers: null, chord: 'Am', cellKey: '1:1:0', compactTip: false });
        return { eqRibbon: a === b, eqPin: pinA === pinB, vbRibbon: (a.match(/viewBox="([^"]+)"/) || [])[1], vbPin: (pinA.match(/viewBox="([^"]+)"/) || [])[1] };
      });
      assert(ribbonSvg.eqRibbon && ribbonSvg.eqPin, 'renderFingeringSVG без compactTip побайтово равен вызову с compactTip: false (полная обратная совместимость для ленты и закрепа)');
      assert.strictEqual(ribbonSvg.vbRibbon, '0 0 124 174', 'у ленты (bottomPad по умолчанию 24, compactTip не передан) viewBox прежний "0 0 124 174"');
      assert.strictEqual(ribbonSvg.vbPin, '0 0 124 174', 'у прямого вызова закрепа viewBox прежний "0 0 124 174"');

      await page.evaluate(() => {
        if (typeof unpinFingering === 'function') unpinFingering();
        hideFingeringTooltip(false, true);
      });
      ok('Закреп #pinnedFingering (реальный pinFingeringFromTooltip) и лента renderFingeringSVG рисуют ровно как в 0.908 — без ★ и без compactTip');

      // (b) Клавиши: настоящая клавишная панель #b39KeysPanel с svg.b39-keys-svg:
      const keysRes = await page.evaluate(async () => {
        const T = window.StruChordTracks;
        T.addTrack('keys', false);
        const kid = T.state().tracks.filter((t) => t.instrument === 'keys')[0].id;
        T.setActive(kid);
        render();
        const kbBtn = document.getElementById('b39KeysBtn');
        kbBtn.click();
        showFingeringTooltip('C', document.querySelector('.chord-wrapper'), false);
        await new Promise((r) => setTimeout(r, 260));
        const kp = document.getElementById('b39KeysPanel');
        const svg = kp && kp.querySelector('.b39-keys-body svg.b39-keys-svg');
        const rectCount = kp ? kp.querySelectorAll('svg.b39-keys-svg rect[data-midi]').length : 0;
        const out = {
          panelShown: !!kp && !kp.hidden && getComputedStyle(kp).display !== 'none',
          hasKeysSvg: !!svg, rectCount,
          starInKeys: kp ? kp.querySelectorAll('.tooltip-star-btn').length : 0,
          compactInKeys: kp ? kp.querySelectorAll('.is-compact-fret-tip').length : 0,
          guitarTipVisible: getComputedStyle(document.getElementById('fingering-tooltip')).display !== 'none',
          aria: svg ? svg.getAttribute('aria-label') : null,
        };
        // Чистим дорожку клавиш и закрываем панель:
        const closeBtn = document.querySelector('#b39KeysPanel .b39-keys-close');
        if (closeBtn) closeBtn.click();
        T.removeTrack(kid);
        T.setActive(T.state().mainTrackId);
        T.setInstrument(T.state().mainTrackId, 'guitar');
        b39ChangeTuning('e-std');
        render();
        return out;
      });
      assert(keysRes.panelShown && keysRes.hasKeysSvg && keysRes.rectCount > 10, `режим клавиш рисует .b39-keys-svg с настоящими клавишами (получили ${JSON.stringify(keysRes)})`);
      assert.strictEqual(keysRes.starInKeys, 0, 'в панели клавиш НЕТ ★');
      assert.strictEqual(keysRes.compactInKeys, 0, 'в панели клавиш НЕТ is-compact-fret-tip');
      assert.strictEqual(keysRes.guitarTipVisible, false, 'в режиме клавиш всплывающий гитарный #fingering-tooltip скрыт, как и раньше');
      ok('Режим клавиш не изменился: #b39KeysPanel с .b39-keys-svg (клавиши с data-midi) на месте, без ★ и без compactTip');
    }

    // --- 4. Браузерный настоящий page.reload() для несохранённых ★ ---
    {
      const ps = await browser.newPage();
      attachWatch(ps, 'reload');
      await ps.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
      const songA = {
        schemaVersion: 9, metadata: { title: 'Browser Alpha', artist: 'Band' }, bpm: 120,
        globalTimeSig: '4/4', globalKey: 'C', keyMode: 'manual', tuning: 'e-std', tuningNotes: null, parts: [],
        sections: [{ id: 31, type: 'Verse', repeat: 1, squares: [{ id: 32, repeat: 1, beats: 4, events: ['Am', 'G', 'C'].map((c) => ({ chord: c, span: 4, timeSig: null })) }] }],
      };
      const songB = {
        schemaVersion: 9, metadata: { title: 'Browser Beta', artist: 'Band' }, bpm: 120,
        globalTimeSig: '4/4', globalKey: 'C', keyMode: 'manual', tuning: 'e-std', tuningNotes: null, parts: [],
        sections: [{ id: 41, type: 'Verse', repeat: 1, squares: [{ id: 42, repeat: 1, beats: 4, events: ['Dm', 'F', 'E'].map((c) => ({ chord: c, span: 4, timeSig: null })) }] }],
      };
      await ps.evaluateOnNewDocument((sA, sB) => {
        try {
          localStorage.setItem('struchord-default-instrument', 'guitar');
          if (!localStorage.getItem('struchord_songs')) localStorage.setItem('struchord_songs', JSON.stringify([sA, sB]));
          localStorage.removeItem('struchord-last-view');
          localStorage.setItem('struchord-ui-scale', '125');
        } catch (e) {}
      }, songA, songB);
      await ps.goto(baseUrl, { waitUntil: 'load', timeout: 60000 });
      await sleep(1100);

      // Открываем песню A кнопкой библиотеки на главной:
      await ps.evaluate(() => {
        // Гарантируем, что открыт именно главный экран (если в старте открыт редактор):
        const btn = document.querySelector('[data-home-action="open"][data-song-index="0"]');
        if (btn) btn.click();
        else window.loadSong(0);
      });
      await sleep(400);
      // Кликаем ★ на ячейке Am:
      await ps.evaluate(() => {
        const w = document.querySelector('.chord-wrapper');
        showFingeringTooltip('Am', w, false);
      });
      await sleep(250);
      const clickedInfo = await ps.evaluate(() => {
        const tip = document.getElementById('fingering-tooltip');
        const btn = tip && tip.querySelector('.tooltip-star-btn');
        if (btn) btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        return { hasBtn: !!btn };
      });
      assert(clickedInfo.hasBtn, 'на странице песни A в браузере звёздочка показана');
      await sleep(200);
      const beforeReload = await ps.evaluate(() => ({
        size: starredFingerings.size,
        ls: localStorage.getItem('starredFingerings') !== null,
        shape: (() => {
          const k = starredFingeringKey('Am');
          return starredFingerings.get(k) ? starredFingerings.get(k).shape.join(',') : null;
        })(),
      }));
      assert.strictEqual(beforeReload.size, 1, 'в браузере клик ★ поставил 1 ★');
      assert(beforeReload.ls, 'в браузере клик ★ записал ключ localStorage["starredFingerings"]');

      // НАСТОЯЩАЯ перезагрузка страницы браузера:
      await ps.reload({ waitUntil: 'load', timeout: 60000 });
      await sleep(1200);
      await ps.evaluate(() => {
        const btn = document.querySelector('[data-home-action="open"][data-song-index="0"]');
        if (btn) btn.click();
        else window.loadSong(0);
      });
      await sleep(400);
      const afterReload = await ps.evaluate(() => {
        const T = window.StruChordTracks; T.setActive(T.state().mainTrackId);
        T.setInstrument(T.state().mainTrackId, 'guitar');
        const sec = sections[0], sq = sec.squares[0];
        const ev = sq.events[1]; // G -> Am
        const old0 = sq.events[0].fingering || null;
        setManualInputChord(ev, 'Am', { secId: sec.id, sqId: sq.id, ei: 1 });
        return { size: starredFingerings.size, chord: ev.chord, newFing: ev.fingering || null, old0 };
      });
      assert.strictEqual(afterReload.size, 1, 'после настоящего page.reload() и открытия песни A ★ восстановлена в браузере');
      assert.strictEqual(afterReload.chord, 'Am', 'в песне A в браузере ручной ввод изменил имя G → Am');
      assert.strictEqual(afterReload.newFing, beforeReload.shape, `после page.reload() ★ применяется к новому вхождению Am (${beforeReload.shape})`);
      assert.strictEqual(afterReload.old0, null, 'стоящая ячейка Am (без явного fing) не обросла явным fingering при правке соседней ячейки');

      // Открываем песню B — ★ песни A не перетекают:
      await ps.evaluate(() => window.loadSong(1));
      await sleep(350);
      const onB = await ps.evaluate(() => ({ size: starredFingerings.size, ls: localStorage.getItem('starredFingerings') }));
      assert.strictEqual(onB.size, 0, 'при открытии песни B в браузере ★ песни A сброшены');
      assert.strictEqual(onB.ls, null, 'в браузере на песне B LS-ключ "starredFingerings" пустой (null)');
      await ps.close();
      ok('Браузерный E2E: несохранённые ★ переживают настоящий page.reload(), применяются к новым вхождениям и не текут в песню B');
    }

    // --- 5a. Приёмка R6: 390px без горизонтальной прокрутки ---
    {
      const p390 = await browser.newPage();
      attachWatch(p390, '390px');
      await p390.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
      await p390.evaluateOnNewDocument(() => {
        try {
          localStorage.setItem('struchord-default-instrument', 'guitar');
          localStorage.setItem('struchord-ui-scale', '125');
        } catch (e) {}
      });
      await p390.goto(baseUrl, { waitUntil: 'load', timeout: 60000 });
      await sleep(1100);
      const m390 = await p390.evaluate(async () => {
        const s = (ms) => new Promise((r) => setTimeout(r, ms));
        startNewSongFromHome();
        const T = window.StruChordTracks; T.setActive(T.state().mainTrackId);
        sections.splice(0, sections.length, {
          id: 61, type: 'Verse', repeat: 1, key: 'C',
          squares: [{ id: 62, repeat: 1, beats: 4, events: [{ chord: 'F#m7(b9)', span: 4, fingering: '11,13,13,11,11,11' }] }],
        });
        globalKey = 'C'; render();
        await s(320);
        const w = document.querySelector('.chord-wrapper');
        hideFingeringTooltip(false, true); hideFingeringTooltip(true, true);
        showFingeringTooltip('F#m7(b9)', w, false);
        await s(320);
        const tip = document.getElementById('fingering-tooltip');
        const tr = tip.getBoundingClientRect();
        return {
          innerW: window.innerWidth,
          docScrollW: document.documentElement.scrollWidth,
          bodyScrollW: document.body.scrollWidth,
          tipL: +tr.left.toFixed(2), tipR: +tr.right.toFixed(2), tipW: +tr.width.toFixed(2),
          star: !!tip.querySelector('.tooltip-star-btn'),
        };
      });
      assert(m390.docScrollW <= 390 && m390.bodyScrollW <= 390, `на ширине 390px нет горизонтальной прокрутки документа (scrollWidth doc=${m390.docScrollW}, body=${m390.bodyScrollW})`);
      assert(m390.tipW === 200 && m390.star, 'на мобильных 390px главный тултип с ★ открыт со стандартной компактной шириной 200px');
      assert(m390.tipL >= 0 && m390.tipR <= m390.innerW + 0.5, `на 390px тултип с длинным именем F#m7(b9) целиком внутри экрана (${m390.tipL}..${m390.tipR} из ${m390.innerW})`);
      await p390.close();
      ok('Ширина 390px: нет горизонтальной прокрутки (scrollWidth ≤ 390), тултип F#m7(b9) с 11fr и ★ целиком внутри экрана');
    }

    // --- 5b. Приёмка R6: file:// (открытие двойным кликом по файлу) ---
    {
      const pf = await browser.newPage();
      attachWatch(pf, 'file://');
      await pf.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
      await pf.evaluateOnNewDocument(() => {
        try {
          localStorage.setItem('struchord-default-instrument', 'guitar');
          localStorage.setItem('struchord-ui-scale', '125');
        } catch (e) {}
      });
      await pf.goto(pathToFileURL(path.join(ROOT, 'STRUCHORD.html')).href, { waitUntil: 'load', timeout: 60000 });
      await sleep(1200);
      const mf = await pf.evaluate(async () => {
        const s = (ms) => new Promise((r) => setTimeout(r, ms));
        startNewSongFromHome();
        const T = window.StruChordTracks; T.setActive(T.state().mainTrackId);
        sections.splice(0, sections.length, {
          id: 71, type: 'Verse', repeat: 1, key: 'C',
          squares: [{ id: 72, repeat: 1, beats: 4, events: [{ chord: 'Am', span: 4 }] }],
        });
        globalKey = 'C'; render();
        await s(300);
        const w = document.querySelector('.chord-wrapper');
        hideFingeringTooltip(false, true); hideFingeringTooltip(true, true);
        showFingeringTooltip('Am', w, false);
        await s(300);
        const tip = document.getElementById('fingering-tooltip');
        const btn = tip.querySelector('.tooltip-star-btn');
        if (btn) btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        await s(160);
        return {
          protocol: location.protocol,
          hasStar: !!btn, compact: !!tip.querySelector('.is-compact-fret-tip'),
          tipW: +tip.getBoundingClientRect().width.toFixed(2),
          starSize: starredFingerings.size,
          lsOk: !!localStorage.getItem('starredFingerings'),
        };
      });
      assert.strictEqual(mf.protocol, 'file:', 'тест открытия прошёл именно на схеме file://');
      assert(mf.hasStar && mf.compact && mf.tipW === 200, `на file:// главный тултип с ★ компактный (ширина ${mf.tipW}px)`);
      assert.strictEqual(mf.starSize, 1, 'на file:// клик по ★ сохранил ★ в модель');
      assert(mf.lsOk, 'на file:// клик по ★ записал localStorage["starredFingerings"]');
      await pf.close();
      ok('Открытие через file:// работает без ошибок: компактный тултип с ★, клик пишет ★ в память и в localStorage');
    }

    // --- Статика версии в конце (на чистом 0.908 падём выше на скачке ширины) ---
    // 0.910: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
    assert(HTML.includes('ver 0.910'), 'STRUCHORD.html: ver 0.910');
    assert(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').includes("const CACHE_NAME = 'struchord-v910';"), 'sw.js: struchord-v910');
    ok('Версии STRUCHORD.html (0.909) и кэша SW (struchord-v909) синхронны');

    assert.deepStrictEqual(errors, [], 'за весь прогон 0 ошибок консоли и необработанных исключений в браузере:\n' + errors.join('\n'));
    ok('Приёмка R6: за весь Chromium E2E 0 ошибок консоли и pageerror');

    console.log(`\n0.909 Chromium tooltip E2E: ${okCount} групп OK`);
  } finally {
    await browser.close();
    srv.server.close();
  }
})().catch((err) => {
  console.error('FAIL:', err && err.stack || err);
  process.exit(1);
});
