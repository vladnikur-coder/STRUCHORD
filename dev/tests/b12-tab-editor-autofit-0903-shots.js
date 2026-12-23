#!/usr/bin/env node
/**
 * 0.903 · Приёмка окна «Таб-вставка» и блока в реальном Chromium.
 *
 * Песня — интро «Звери — Дожди-Пистолеты» (один блок, 4 такта, 31 нота):
 * раздел 0 загружает РЕАЛЬНЫЙ файл владельца из uploads/ через обычный импорт
 * приложения и сверяет ноты с реконструкцией DOZHDI (совпадает 31/31);
 * разделы 1–2 работают с реконструкцией: «Кукла Колдуна» (2 такта), 1 такт,
 * 8 тактов и ячейка ряда «2 доли × 4 шестнадцатых» с двузначными ладами.
 *
 * Проверяется (решения владельца R8, 2026-12-03):
 *   1. «Авто» после открытия: вся вставка без прокрутки при цифрах ≥ 14 px,
 *      либо цифры ≥ 16 px + тень + «ниже ещё такты ↓»; курсор виден;
 *      стан ≥ 40 % окна при высоте ≥ 800 px и ≥ 220 px при 680 px;
 *   2. «Кукла» и 1 такт — самый крупный влезающий шаг: на шаг крупнее
 *      появляется прокрутка, «Авто» возвращает прежний шаг;
 *   3. 8 тактов — открывается, признак прокрутки работает;
 *   4. блок в карточке: такт 1 «1 2 3 4» на своих долях (13 px), «та» видна,
 *      чернила не пересекаются; подложки без щелей 0…6 px; первая цифра
 *      ≥ ½ + 4 px от края; 3 тактовые черты у своих точек;
 *   5. ячейка ряда: подложек меньше, чем цифр, точек нет;
 *   6. Лента — только замер для отчёта (не правится): есть ли щели 0…6 px
 *      при шаге ≈ 28 px с двузначными ладами.
 *
 * Запуск (нужны Chromium и локальный сервер на 8000):
 *   python3 -m http.server 8000 --bind 0.0.0.0
 *   LD_LIBRARY_PATH=/tmp/al2023/lib PUPPETEER_EXECUTABLE_PATH=/tmp/chromium \
 *     NODE_PATH=node_modules node dev/tests/b12-tab-editor-autofit-0903-shots.js
 * Результат: PNG-кадры, audit.json и summary.txt в dev/bench/results/tab-editor-0.903/.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer');

const URL = process.env.STRUCHORD_URL || 'http://127.0.0.1:8000/STRUCHORD.html';
const OUT = path.join((process.env.STRUCHORD_BENCH_OUT || path.join(__dirname, '..', 'bench', 'results')), 'tab-editor-0.903');
fs.mkdirSync(OUT, { recursive: true });

const DOZHDI = [
  [0, 4, 3], [0, 2, 0], [0.5, 3, 2], [1, 4, 3], [1.5, 4, 1], [1.75, 4, 3],
  [2.5, 3, 2], [3, 4, 3], [3.5, 4, 1],
  [4, 2, 3], [4.5, 3, 2], [5, 4, 1], [5.5, 4, 0], [5.75, 4, 1],
  [6.5, 3, 2], [7, 4, 3], [7.5, 4, 1],
  [8, 1, 0], [8.5, 2, 2], [9, 4, 1], [9.5, 4, 0], [9.75, 4, 1],
  [10.5, 3, 2], [11, 4, 1], [11.5, 4, 0],
  [12, 0, 3], [12.5, 2, 0], [13, 4, 0], [13.5, 3, 2], [13.75, 4, 0],
  [14.5, 4, 1],
];
const KUKLA = [
  [0, 4, 3], [0.5, 4, 1], [1, 4, 3], [1.5, 4, 1],
  [2, 4, 3], [2.5, 4, 1], [3, 4, 3], [3.5, 4, 1],
  [4, 4, 2], [4.5, 3, 2], [5, 4, 1], [5.5, 4, 0],
  [6, 4, 3], [6.5, 4, 1], [7, 4, 3], [7.5, 4, 1],
];
const ONE = [[0, 4, 3], [0.5, 4, 1], [1, 4, 3], [1.5, 4, 1]];
const EIGHT = DOZHDI.concat([
  [16, 4, 1], [16.5, 4, 0], [17, 3, 2], [17.5, 4, 1], [18, 4, 3], [18.5, 4, 1], [19, 4, 0], [19.5, 4, 1],
  [20, 2, 0], [20.5, 4, 1], [21, 4, 3], [21.5, 4, 1], [22, 4, 0], [22.5, 4, 1], [23, 4, 3], [23.5, 4, 1],
  [24, 4, 3], [24.5, 4, 1], [25, 4, 3], [25.5, 4, 1], [26, 4, 0], [26.5, 4, 1], [27, 4, 3], [27.5, 4, 1],
  [28, 4, 1], [28.5, 4, 0], [29, 4, 3], [29.5, 4, 1], [30, 4, 0], [30.5, 4, 1], [31, 4, 3],
]);
const SONGS = { dozhdi: [DOZHDI, 16], kukla: [KUKLA, 8], one: [ONE, 4], eight: [EIGHT, 32] };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
const failures = [];
function check(name, condition, details) {
  rows.push({ name, ok: !!condition, details });
  if (!condition) {
    failures.push(name + (details ? ' — ' + JSON.stringify(details) : ''));
    console.error('FAIL ' + name + (details ? ' ' + JSON.stringify(details) : ''));
  } else console.log('ok   ' + name);
}
function info(name, details) {
  rows.push({ name, info: true, details });
  console.log('     ' + name + ': ' + JSON.stringify(details));
}

async function newPage(browser, width, height, theme, extra) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.setViewport(Object.assign({ width, height }, extra || {}));
  await page.goto(URL + '?view=editor', { waitUntil: 'load', timeout: 60000 });
  await wait(700);
  await page.evaluate((t) => {
    const btn = [...document.querySelectorAll('button')].find((b) => /Гитара/.test(b.textContent));
    if (btn) btn.click();
    if (t === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
  }, theme);
  await wait(250);
  page.__errors = errors;
  return page;
}

async function setupSong(page, song) {
  const [notes, beats] = SONGS[song];
  await page.evaluate(({ notes, beats }) => {
    localStorage.removeItem('struchord-tab-fret-pad');
    localStorage.removeItem('struchord-tab-palette-groups');
    startNewSongFromHome();
    addSection('Intro');
    const sec = sections[0];
    sec.squares = [{
      id: nextId++, type: 'tab', repeat: 1, beats, customBeats: beats, events: [],
      notes: notes.map(([start, string, fret]) => ({ start, dur: 0.25, string, fret })),
    }];
    renderSectionsGrid();
  }, { notes, beats });
  await wait(900);
}

// Замер блока в карточке (svg.tab-digits-svg): линейка, подложки, края, черты.
const CARD_MEASURE = `(() => {
  const r1 = (v) => Math.round(Number(v) * 10) / 10;
  const card = document.querySelector('.tab-insert:not(.tab-insert--lenta):not(.tab-insert--cell)');
  const svg = card && card.querySelector('svg.tab-digits-svg');
  if (!svg) return { error: 'no svg' };
  const bb = (el) => el.getBBox();
  const digits = [...svg.querySelectorAll('.tab-digits-digit')].map((t) => { const b = bb(t); return { text: t.textContent.trim(), x: Number(t.getAttribute('x')), w: b.width, size: Number(t.getAttribute('font-size')) }; });
  const counts = [...svg.querySelectorAll('.tab-digits-count')].map((t) => { const b = bb(t); return { text: t.textContent.trim(), x: Number(t.getAttribute('x')), size: Number(t.getAttribute('font-size')), dim: t.classList.contains('is-dim'), beat: t.classList.contains('is-beat'), ink0: b.x, ink1: b.x + b.width, y: b.y }; });
  const halos = [...svg.querySelectorAll('.tab-digits-halo')].map((h) => { const b = bb(h); return { x0: b.x, x1: b.x + b.width, y: b.y, w: b.width }; });
  const barlines = [...svg.querySelectorAll('.tab-digits-barline')].map((l) => Number(l.getAttribute('x1')));
  const ticks = [...svg.querySelectorAll('.tab-digits-tick')].map((l) => Number(l.getAttribute('x1')));
  const vb = (svg.getAttribute('viewBox') || '0 0 0 0').split(/\\s+/).map(Number);
  const byY = new Map();
  halos.forEach((h) => { const k = h.y.toFixed(2); if (!byY.has(k)) byY.set(k, []); byY.get(k).push(h); });
  const smallGaps = [];
  let minPositive = null;
  byY.forEach((list) => {
    list.sort((a, b) => a.x0 - b.x0);
    for (let i = 0; i < list.length - 1; i += 1) {
      const g = list[i + 1].x0 - list[i].x1;
      if (g > 0.01 && g < 6 - 1e-6) smallGaps.push(r1(g));
      if (g > 0.01 && (minPositive === null || g < minPositive)) minPositive = r1(g);
    }
  });
  const row = counts.slice().sort((a, b) => a.ink0 - b.ink0);
  const overlaps = [];
  for (let i = 0; i < row.length; i += 1) for (let j = i + 1; j < row.length; j += 1) {
    if (Math.abs(row[i].y - row[j].y) > 2) continue;
    if (row[j].ink0 < row[i].ink1 - 0.05) overlaps.push([row[i].text, row[j].text, r1(row[i].ink1 - row[j].ink0)]);
  }
  return { viewBox: vb, width: vb[2], hasHeading: !!card.querySelector('.tab-insert-heading'), digits, counts, halos: halos.length, smallGaps, minPositive, barlines, ticks, overlaps };
})()`;

const EDITOR_MEASURE = `(() => {
  const r1 = (v) => Math.round(Number(v) * 10) / 10;
  const host = document.querySelector('.tab-at-host');
  if (!host) return { error: 'no host' };
  const hr = host.getBoundingClientRect();
  const cur = document.querySelector('.tab-at-cursor');
  const cr = cur ? cur.getBoundingClientRect() : null;
  const hint = document.querySelector('.tab-at-scroll-hint');
  const hs = hint ? getComputedStyle(hint) : null;
  const scale = TAB_AT_SCALES[tabAtScaleIndex];
  return {
    scaleIndex: tabAtScaleIndex, scale, digitsPx: r1(14 * scale),
    hostClient: [host.clientWidth, host.clientHeight], hostScroll: [host.scrollWidth, host.scrollHeight],
    overflowY: host.scrollHeight > host.clientHeight + 1,
    staffPct: r1(host.clientHeight / window.innerHeight * 100),
    hint: hint ? { text: hint.textContent.trim(), visible: hint.getBoundingClientRect().height > 0 && hs.visibility !== 'hidden' && hs.opacity !== '0' } : null,
    shadow: host.classList.contains('is-scrollable-y'),
    veil: host.classList.contains('is-autofit-pending'),
    pending: tabAtFitPending,
    cursor: cr ? { top: r1(cr.top - hr.top), bottom: r1(cr.bottom - hr.top), visible: cr.top >= hr.top - 1 && cr.bottom <= hr.bottom + 1 && cr.width > 0 } : null,
    veilCss: getComputedStyle(host.querySelector('svg') || host).visibility,
    manual: !!(tabInsertEditorState && tabInsertEditorState.manualZoom),
    windowH: window.innerHeight,
  };
})()`;

async function waitSettled(page, timeoutMs) {
  const t0 = Date.now();
  for (;;) {
    const st = await page.evaluate(() => ({ pending: tabAtFitPending, veil: !!document.querySelector('.tab-at-host.is-autofit-pending') }));
    if (!st.pending && !st.veil) break;
    if (Date.now() - t0 > timeoutMs) return false;
    await wait(120);
  }
  await wait(450); // последняя перерисовка и признак прокрутки
  return true;
}

async function openEditor(page) {
  await page.evaluate(() => openTabInsertEditor(sections[0].id, sections[0].squares[0].id));
  await page.waitForFunction(() => !!document.querySelector('.tab-at-host svg'), { timeout: 30000 });
  const settled = await waitSettled(page, 20000);
  return settled;
}

function checkScaleRule(id, m) {
  const fits = !m.overflowY;
  const digits = m.digitsPx;
  check(`[${id}] правило масштаба: без прокрутки при ≥ 14 px, или ≥ 16 px + признак прокрутки`,
    (fits && digits >= 14 - 1e-6) || (!fits && digits >= 16 - 1e-6 && m.hint && m.hint.visible && m.shadow),
    { digitsPx: digits, overflowY: m.overflowY, hint: m.hint, shadow: m.shadow, content: m.hostScroll[1], area: m.hostClient[1] });
  check(`[${id}] курсор виден на стане`, !!(m.cursor && m.cursor.visible), m.cursor);
  check(`[${id}] стан не скрыт (вуаль снята)`, !m.veil && m.veilCss !== 'hidden', { veil: m.veil });
}

// Проверки блока в карточке (svg.tab-digits-svg): номера долей по времени,
// «та» видна, подложки без щелей 0…6 px, первая цифра ≥ ½ + 4 px от края,
// три тактовые черты. vw — ширина окна (на узком блоке ноты подпихиваются
// минимальным зазором 0.894, поэтому «по времени» проверяется только на широком).
function checkCard(id, vw, card) {
  const strict = /1280x900/.test(id);
if (card.error) {
    check(`[${id}] блок в карточке нарисован`, false, card);
  } else {
    // Ось времени — по засечкам долей: первая засечка = padLeft (= ½ первой
    // цифры + 4 px), последняя = width − padRight. Края — от чернил: ≥ 4 px от рамки.
    const padLeft = Math.min(...card.ticks);
    const padRight = card.width - Math.max(...card.ticks);
    const boxW = Math.max(...card.ticks) - padLeft;
    const inkLeft = Math.min(...card.digits.map((d) => d.x - d.w / 2));
    const inkRight = card.width - Math.max(...card.digits.map((d) => d.x + d.w / 2));
    // Номера долей такта 1 — на своих долях: beat b → padLeft + ((b−1)/16)·boxW.
    // Одна строка линейки: bbox «и/та» (12 px) на 2 px ниже номеров (13,5 px) — допуск 6 px.
    const rowY = Math.min(...card.counts.map((c) => c.y));
    const ruler = card.counts.filter((c) => c.y < rowY + 6).slice().sort((a, b) => a.x - b.x);
    const ghost = (b) => {
      const x = padLeft + ((b - 1) / 16) * boxW;
      return ruler.filter((c) => c.text === String(b) && c.dim && Math.abs(c.x - x) < 1.5);
    };
    // Номер доли БЕЗ ноты («3» такта 1) — всегда строго по времени, 13 px.
    const g3 = ghost(3);
    check(`[${id}] такт 1: «3» (без ноты) на своей доле (x≈${Math.round(padLeft + (2 / 16) * boxW)}), 13 px`, g3.length === 1 && Math.abs(g3[0].size - 13.5) < 0.05,
      { hit: g3.map((h) => ({ x: h.x, size: h.size })) });
    if (vw >= 1200) {
      // На широком блоке ноты не подпихиваются зазором — и номера ПОД нотами тоже по времени.
      [1, 2, 3, 4].forEach((b) => {
        const x = padLeft + ((b - 1) / 16) * boxW;
        const hit = ruler.filter((c) => c.text === String(b) && Math.abs(c.x - x) < 1.5);
        check(`[${id}] такт 1: номер «${b}» на своей доле (x≈${Math.round(x)}), 13 px`, hit.length === 1 && Math.abs(hit[0].size - 13.5) < 0.05,
          { hit: hit.map((h) => ({ x: h.x, size: h.size, dim: h.dim })) });
      });
    } else {
      // На узком блоке номера под нотами следуют за нотами (мин. зазор 18 px, 0.894) — но все на месте.
      check(`[${id}] такт 1: все четыре номера на месте, кегль 13 px`, [1, 2, 3, 4].every((b) => ruler.filter((c) => c.text === String(b) && Math.abs(c.size - 13.5) < 0.05).length >= 1),
        { texts: ruler.map((c) => c.text).join(' ') });
    }
    const ta = ruler.filter((c) => c.text === 'та');
    check(`[${id}] «та» такта 1 видна (ничего не скрыто)`, ta.length >= 1 && ruler.length >= 17, { ta: ta.map((t) => t.x), labels: ruler.length });
    check(`[${id}] чернила подписей линейки не пересекаются`, card.overlaps.length === 0, card.overlaps);
    check(`[${id}] подложки: нет щелей 0…6 px (пары «1·3», «0·1» слиты)`, card.smallGaps.length === 0, { smallGaps: card.smallGaps, minPositive: card.minPositive, halos: card.halos, digits: card.digits.length });
    check(`[${id}] первая цифра ≥ ½ + 4 px от края (центр ≥ 10, чернила ≥ 4 px)`, inkLeft >= 4 - 0.6 && padLeft >= 10 - 0.6 && Math.min(...card.digits.map((d) => d.x)) >= padLeft - 0.6,
      { axis: Math.round(padLeft * 10) / 10, firstCentre: Math.round(Math.min(...card.digits.map((d) => d.x)) * 10) / 10, inkLeft: Math.round(inkLeft * 10) / 10 });
    check(`[${id}] три тактовые черты у своих точек (±18 px)`, card.barlines.length === 3 && card.barlines.every((x, i) => Math.abs(x - (padLeft + ((i + 1) * 4 / 16) * boxW)) <= 18.5),
      { barlines: card.barlines.map((x) => Math.round(x)), expected: [1, 2, 3].map((i) => Math.round(padLeft + (i * 4 / 16) * boxW)) });
    // То же в тёмной теме — числа совпадают со светлой.
    check(`[${id}] подписи «31 н. · 4 такта» в блоке нет (0.904)`, !card.hasHeading, card.hasHeading);
    if (strict) {
      check(`[${id}] первая позиция на x≈10,2 (= ½·12 + 4), подложек 28`, Math.abs(padLeft - 10.2) < 0.6 && card.halos === 28, { padLeft, halos: card.halos });
    }
  }
}

(async () => {
  const execPath = process.env.PUPPETEER_EXECUTABLE_PATH || (fs.existsSync('/tmp/chromium') ? '/tmp/chromium' : undefined);
  const browser = await puppeteer.launch({
    executablePath: execPath, headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    const VIEWPORTS = [
      { id: '1280x900', w: 1280, h: 900, themes: ['light', 'dark'], minStaffPct: 40, minStaff: 220 },
      { id: '1366x680', w: 1366, h: 680, themes: ['light', 'dark'], minStaffPct: null, minStaff: 220 },
      { id: '768x1024', w: 768, h: 1024, themes: ['light'], minStaffPct: 40, minStaff: 200, touch: true },
      { id: '390x844', w: 390, h: 844, themes: ['light'], minStaffPct: null, minStaff: 150, touch: true, mobile: true },
      { id: '844x390', w: 844, h: 390, themes: ['light'], minStaffPct: null, minStaff: 200, touch: true, mobile: true },
    ];

    // ---------------------------------------------------------------
    // 0. Реальные файлы владельца (uploads/): импорт как из окна «Открыть»
    // ---------------------------------------------------------------
    const UPLOADS = path.join(__dirname, '..', '..', 'uploads');
    const REAL = {
      dozhdi: 'Звери - Дожди-Пистолеты.struchord.json',
      kukla: 'Шороль и Кут - Кукла Колдуна.struchord.json',
    };
    const realText = {};
    for (const k of Object.keys(REAL)) {
      const f = path.join(UPLOADS, REAL[k]);
      realText[k] = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
    }
    // Ноты реального файла против реконструкции DOZHDI (start, string, fret).
    const asSet = (notes) => notes.map((n) => [n.start, n.string, n.fret].join(':')).sort().join('|');
    if (realText.dozhdi) {
      const real = JSON.parse(realText.dozhdi);
      const sq = real.sections[0].squares[0];
      check('[real-dozhdi] файл: интро — один таб-блок, 16 долей, 31 нота', sq.type === 'tab' && sq.beats === 16 && sq.notes.length === 31 && real.sections[0].squares.length === 1,
        { type: sq.type, beats: sq.beats, notes: sq.notes.length, squares: real.sections[0].squares.length, repeat: sq.repeat, customBeats: sq.customBeats, tuning: real.tuning, ts: real.globalTimeSig });
      check('[real-dozhdi] ноты файла совпадают с реконструкцией DOZHDI (31/31)', asSet(sq.notes) === asSet(DOZHDI.map(([start, string, fret]) => ({ start, string, fret }))),
        { durs: [...new Set(sq.notes.map((n) => n.dur))], dots: sq.notes.filter((n) => n.dots).length });
    } else {
      info('[real-dozhdi] файла нет в uploads/ — проверяется только реконструкция', REAL.dozhdi);
    }
    if (realText.kukla) {
      const real = JSON.parse(realText.kukla);
      const tabSquares = real.sections.reduce((a, s) => a + (s.squares || []).filter((q) => q.type === 'tab' || (q.events || []).some((e) => e.isTab)).length, 0);
      info('[real-kukla] в файле таб-вставок нет — только аккорды и фонограмма; 2-тактовая вставка добавляется в разделе 0b', { sections: real.sections.length, tabSquares });
    }

    const importReal = async (page, key) => {
      const name = REAL[key];
      const ok = await page.evaluate(async (n) => {
        const r = await fetch('/uploads/' + encodeURI(n));
        if (!r.ok) return { error: r.status };
        const text = await r.text();
        window.importSong(new File([text], n, { type: 'application/json' }));
        return { size: text.length };
      }, name);
      if (ok.error) return ok;
      await page.waitForFunction(() => typeof sections !== 'undefined' && sections.length > 0, { timeout: 60000 });
      await wait(900);
      return ok;
    };

    // 0a. «Дожди-Пистолеты» из файла: 1280×900 и 1366×680 — приёмка владельца.
    if (realText.dozhdi) {
      for (const vp of VIEWPORTS.slice(0, 2)) {
        const id = `real-dozhdi-${vp.id}-light`;
        const page = await newPage(browser, vp.w, vp.h, 'light');
        const imp = await importReal(page, 'dozhdi');
        check(`[${id}] файл импортирован через «Открыть» (importSong)`, !imp.error, imp);
        const song = await page.evaluate(() => ({ squares: sections[0].squares.length, type: sections[0].squares[0].type, notes: sections[0].squares[0].notes.length, beats: sections[0].squares[0].beats }));
        check(`[${id}] первый квадрат секции — таб-блок на 16 долей, 31 нота`, song.type === 'tab' && song.notes === 31 && song.beats === 16, song);
        const card = await page.evaluate(CARD_MEASURE);
        checkCard(id, vp.w, card);
        const cardEl = await page.$('.tab-insert:not(.tab-insert--lenta)');
        if (cardEl) await cardEl.screenshot({ path: path.join(OUT, `card-real-dozhdi-${vp.id}-light.png`) });
        const settled = await openEditor(page);
        check(`[${id}] подбор «Авто» сошёся`, settled, null);
        const m = await page.evaluate(EDITOR_MEASURE);
        info(`[${id}] масштаб`, { scale: m.scale, digitsPx: m.digitsPx, area: m.hostClient, content: m.hostScroll, staffPct: m.staffPct, hint: m.hint && m.hint.visible, scroll: m.overflowY });
        checkScaleRule(id, m);
        if (vp.h >= 800) check(`[${id}] стан ≥ 40 % высоты окна`, m.staffPct >= 39.5, { staffPct: m.staffPct });
        else check(`[${id}] на 680 px стан 40–45 % окна`, m.staffPct >= 39.5 && m.staffPct <= 45.5, { staffPct: m.staffPct });
        check(`[${id}] стан ≥ ${vp.minStaff} px`, m.hostClient[1] >= vp.minStaff, { staff: m.hostClient[1] });
        check(`[${id}] ошибок в консоли нет`, page.__errors.length === 0, page.__errors.slice(0, 3));
        await page.screenshot({ path: path.join(OUT, `editor-${id}.png`), fullPage: false });
        await page.close();
      }
    }

    // 0b. «Кукла Колдуна» из файла + 2-тактовая таб-вставка: наибольший влезающий шаг.
    if (realText.kukla) {
      const id = 'real-kukla-2bars-1280x900-light';
      const page = await newPage(browser, 1280, 900, 'light');
      const imp = await importReal(page, 'kukla');
      check(`[${id}] файл импортирован через «Открыть» (importSong)`, !imp.error, imp);
      const before = await page.evaluate(() => ({ sections: sections.length, tabs: sections.reduce((a, s) => a + s.squares.filter((q) => q.type === 'tab').length, 0) }));
      check(`[${id}] в песне владельца таб-вставок нет (только аккорды)`, before.tabs === 0, before);
      await page.evaluate(({ notes, beats }) => {
        const sec = sections[0];
        sec.squares.push({ id: nextId++, type: 'tab', repeat: 1, beats, customBeats: null, events: [], notes: notes.map(([start, string, fret]) => ({ start, dur: 0.5, string, fret })) });
        render();
      }, { notes: KUKLA, beats: 8 });
      await wait(900);
      await page.evaluate(() => { const sec = sections[0]; const sq = sec.squares[sec.squares.length - 1]; openTabInsertEditor(sec.id, sq.id); });
      await page.waitForFunction(() => !!document.querySelector('.tab-at-host svg'), { timeout: 30000 });
      const settled = await waitSettled(page, 20000);
      check(`[${id}] подбор «Авто» сошёся`, settled, null);
      const m = await page.evaluate(EDITOR_MEASURE);
      info(`[${id}] масштаб`, { scale: m.scale, digitsPx: m.digitsPx, content: m.hostScroll[1], area: m.hostClient[1] });
      checkScaleRule(id, m);
      const idx = m.scaleIndex;
      if (idx > 0) {
        await page.evaluate(() => tabAtZoom(tabInsertEditorState, 1));
        await wait(1800);
        const up = await page.evaluate(EDITOR_MEASURE);
        check(`[${id}] шаг крупнее (${up.scale}) уже не влезает — значит, выбран самый крупный`, up.overflowY === true, { up: up.scale, content: up.hostScroll[1] });
      } else {
        check(`[${id}] выбран самый крупный шаг списка (2.1)`, Math.abs(m.scale - 2.1) < 1e-9, { scale: m.scale });
      }
      await page.evaluate(() => tabAtZoom(tabInsertEditorState, 'auto'));
      const back = await waitSettled(page, 20000);
      const m2 = await page.evaluate(EDITOR_MEASURE);
      check(`[${id}] «Авто» возвращает тот же шаг и без прокрутки`, back && m2.scaleIndex === idx && !m2.overflowY && !m2.manual, { scaleIndex: m2.scaleIndex, expected: idx, overflowY: m2.overflowY, manual: m2.manual });
      check(`[${id}] ошибок в консоли нет`, page.__errors.length === 0, page.__errors.slice(0, 3));
      await page.screenshot({ path: path.join(OUT, `editor-${id}.png`), fullPage: false });
      await page.close();
    }

    // ---------------------------------------------------------------
    // 1. «Дожди-Пистолеты»: матрица размеров × тема
    // ---------------------------------------------------------------
    for (const vp of VIEWPORTS) {
      for (const theme of vp.themes) {
        const id = `dozhdi-${vp.id}-${theme}`;
        const page = await newPage(browser, vp.w, vp.h, theme, { hasTouch: !!vp.touch, isMobile: !!vp.mobile, deviceScaleFactor: vp.w < 500 ? 2 : 1 });
        await setupSong(page, 'dozhdi');
        // Блок в карточке — до открытия редактора.
        const card = await page.evaluate(CARD_MEASURE);
        if (vp.id === '1280x900') {
          await (await page.$('.tab-insert:not(.tab-insert--lenta)')).screenshot({ path: path.join(OUT, `card-dozhdi-${theme}.png`) });
        }
        const settled = await openEditor(page);
        check(`[${id}] подбор «Авто» сошёся (вуаль снята, запрос снят)`, settled, null);
        const m = await page.evaluate(EDITOR_MEASURE);
        info(`[${id}] масштаб`, { scale: m.scale, digitsPx: m.digitsPx, area: m.hostClient, content: m.hostScroll, staffPct: m.staffPct, hint: m.hint && m.hint.visible });
        checkScaleRule(id, m);
        if (vp.h >= 800 && vp.minStaffPct != null) {
          check(`[${id}] стан ≥ ${vp.minStaffPct} % высоты окна`, m.staffPct >= vp.minStaffPct - 0.5, { staffPct: m.staffPct, staff: m.hostClient[1] });
        }
        check(`[${id}] стан ≥ ${vp.minStaff} px`, m.hostClient[1] >= vp.minStaff, { staff: m.hostClient[1] });
        if (vp.id === '1366x680') {
          check(`[${id}] на 680 px стан 40–45 % окна`, m.staffPct >= 39.5 && m.staffPct <= 45.5, { staffPct: m.staffPct });
        }
        checkCard(id, vp.w, card);
        check(`[${id}] ошибок в консоли нет`, page.__errors.length === 0, page.__errors.slice(0, 3));
        await page.screenshot({ path: path.join(OUT, `editor-${id}.png`), fullPage: false });
        await page.close();
      }
    }

    // ---------------------------------------------------------------
    // 2. «Кукла Колдуна» (2 такта), 1 такт, 8 тактов — 1280×900, светлая
    // ---------------------------------------------------------------
    for (const song of ['kukla', 'one', 'eight']) {
      const id = `${song}-1280x900-light`;
      const page = await newPage(browser, 1280, 900, 'light');
      await setupSong(page, song);
      const settled = await openEditor(page);
      check(`[${id}] подбор «Авто» сошёся`, settled, null);
      const m = await page.evaluate(EDITOR_MEASURE);
      info(`[${id}] масштаб`, { scale: m.scale, digitsPx: m.digitsPx, content: m.hostScroll[1], area: m.hostClient[1] });
      checkScaleRule(id, m);
      if (song !== 'eight') {
        // Самый крупный влезающий шаг: на шаг крупнее появляется прокрутка
        // (если крупнее шагов нет — 2.1 и есть самый крупный).
        const idx = m.scaleIndex;
        if (idx > 0) {
          await page.evaluate(() => tabAtZoom(tabInsertEditorState, 1));
          await wait(1800);
          const up = await page.evaluate(EDITOR_MEASURE);
          check(`[${id}] шаг крупнее (${up.scale}) уже не влезает — значит, выбран самый крупный`, up.overflowY === true, { up: up.scale, content: up.hostScroll[1] });
        } else {
          check(`[${id}] выбран самый крупный шаг списка (2.1) — крупнее не бывает`, Math.abs(m.scale - 2.1) < 1e-9, { scale: m.scale });
        }
        await page.evaluate(() => tabAtZoom(tabInsertEditorState, 'auto'));
        const back = await waitSettled(page, 20000);
        const m2 = await page.evaluate(EDITOR_MEASURE);
        check(`[${id}] «Авто» возвращает тот же шаг и без прокрутки`, back && m2.scaleIndex === idx && !m2.overflowY && !m2.manual, { scaleIndex: m2.scaleIndex, expected: idx, overflowY: m2.overflowY, manual: m2.manual });
      } else {
        check(`[${id}] 8 тактов: признак прокрутки виден`, !!(m.hint && m.hint.visible && m.shadow), m.hint);
        // Прокрутка внутри стана работает.
        const scrolled = await page.evaluate(() => { const h = document.querySelector('.tab-at-host'); h.scrollTop = 300; return h.scrollTop > 0; });
        check(`[${id}] стан прокручивается внутри`, scrolled, null);
      }
      check(`[${id}] ошибок в консоли нет`, page.__errors.length === 0, page.__errors.slice(0, 3));
      await page.screenshot({ path: path.join(OUT, `editor-${id}.png`), fullPage: false });
      await page.close();
    }

    // ---------------------------------------------------------------
    // 3. Ячейка ряда «2 доли × 4 шестнадцатых», двузначные лады (×3)
    // ---------------------------------------------------------------
    {
      const page = await newPage(browser, 1280, 900, 'light', { deviceScaleFactor: 3 });
      await page.evaluate(() => {
        localStorage.removeItem('struchord-tab-fret-pad');
        localStorage.removeItem('struchord-tab-palette-groups');
        const strum = (sub, s) => ({ mode: 'strum', subdivision: sub, steps: s.split('') });
        startNewSongFromHome();
        const tabNotes = [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75].map((start, i) => ({ start, dur: 0.25, string: 4, fret: [10, 12, 13, 11, 10, 12, 13, 11][i] }));
        sections = [{ id: 1, type: 'Intro', repeat: 1, key: null, shift: null, timeSig: null, bpm: null,
          strumPattern: strum(2, 'DUDUDUDU'), squares: [
            { id: 11, repeat: 1, customBeats: null, events: [{ chord: 'C', span: 1, timeSig: null }, { chord: 'G', span: 1, timeSig: null }, { chord: 'F', span: 1, timeSig: null }, { chord: 'E', span: 1, timeSig: null }] },
            { id: 12, repeat: 1, customBeats: null, events: [{ chord: 'Am', span: 2, timeSig: null }, { isTab: true, chord: '', span: 2, timeSig: null, tabNotes }] },
            { id: 13, repeat: 1, customBeats: null, events: [{ chord: 'D', span: 4, timeSig: null, strumPattern: strum(2, 'DUDUDUDU') }] },
          ] }];
        ensureSquareRhythmRefs(sections[0], sections[0].squares[0]);
        ensureSquareRhythmRefs(sections[0], sections[0].squares[2]);
        setSectionRhythmRoll(sections[0], sections[0].strumPattern);
        render();
      });
      await wait(1200);
      const cell = await page.evaluate(CARD_MEASURE.replace(".tab-insert:not(.tab-insert--lenta):not(.tab-insert--cell)", ".tab-insert--cell"));
      if (cell.error) {
        check('[cell] ячейка ряда нарисована', false, cell);
      } else {
        check('[cell] 8 цифр, подложек меньше — плашки слиты', cell.digits.length === 8 && cell.halos < 8 && cell.smallGaps.length === 0,
          { digits: cell.digits.length, halos: cell.halos, smallGaps: cell.smallGaps });
        check('[cell] цифры и подписи на месте', cell.digits.every((d) => d.x > 0) && cell.counts.length >= 6, { counts: cell.counts.map((c) => c.text).join(' ') });
        info('[cell] ширины цифр', cell.digits.map((d) => Math.round(d.w * 10) / 10));
      }
      const cellEl = await page.$('.tab-insert--cell');
      if (cellEl) await cellEl.screenshot({ path: path.join(OUT, 'cell-two-digit-after-x3.png') });
      check('[cell] ошибок в консоли нет', page.__errors.length === 0, page.__errors.slice(0, 3));

      // Лента — только заметить для отчёта (не правится): шаг ≈ 28 px с двузначными ладами.
      await page.evaluate(() => { if (!timelineMode) toggleTimelineMode(); renderTimeline(); });
      await wait(1200);
      const before = await page.evaluate(() => { const el = document.querySelector('.tab-insert--lenta svg.tab-digits-svg'); return el ? el.getBoundingClientRect().width / 4 : 0; });
      if (before > 0) await page.evaluate((k) => setTimelineZoom(timelineZoom * k), 56 / before);
      await wait(1200);
      const lenta = await page.evaluate(CARD_MEASURE.replace(".tab-insert:not(.tab-insert--lenta):not(.tab-insert--cell)", ".tab-insert--lenta"));
      info('[lenta] щели между подложками при ≈28 px на восьмую (двузначные лады)', lenta.error ? lenta : { smallGaps: lenta.smallGaps, halos: lenta.halos, digits: lenta.digits.length });
      const lentaEl = await page.$('.tab-insert--lenta');
      if (lentaEl) await lentaEl.screenshot({ path: path.join(OUT, 'lenta-two-digit-step28-report-only.png') });
      await page.close();
    }
  } finally {
    await browser.close();
  }

  fs.writeFileSync(path.join(OUT, 'audit.json'), JSON.stringify(rows, null, 2));
  const lines = rows.map((r) => (r.info ? '     ' : (r.ok ? 'ok   ' : 'FAIL ')) + r.name);
  lines.push('', failures.length ? `${failures.length} failed` : 'all checks passed');
  fs.writeFileSync(path.join(OUT, 'summary.txt'), lines.join('\n') + '\n');
  console.log('\n' + lines.join('\n'));
  process.exit(failures.length ? 1 : 0);
})().catch((err) => {
  console.error('FAILED: ' + (err && err.stack ? err.stack : err));
  process.exit(2);
});
