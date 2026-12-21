#!/usr/bin/env node
/**
 * 0.907 · Реальный Chromium E2E:
 *   1. Option/Alt + перетаскивание аккорда:
 *      - при зажатом Alt включается body.is-drag-copy и #dragChip.is-copy;
 *      - бросок в другой такт оставляет исходник на месте и вставляет копию;
 *      - Ctrl+Z отменяет копию за 1 шаг.
 *   2. Option/Alt + перетаскивание 1 такта из 4-тактового таб-блока в ряд аккордов:
 *      - исходный блок остаётся 4-тактовым, в ряду аккордов появляется копия таб-ячейки.
 *   3. Открытие реального редактора табов (alphaTab) и ввод цифры (клавиатурой и кнопкой [data-tab-digit]):
 *      - звук ноты проигрывается мгновенно через WebAudio (pluckString / AudioContext).
 */

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');

if (fs.existsSync('/tmp/al2023/lib')) {
  process.env.LD_LIBRARY_PATH = ['/tmp/al2023/lib', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
}

const ROOT = path.resolve(__dirname, '..', '..');
const DOZHDI_PATH = path.join(ROOT, 'uploads', 'Звери - Дожди-Пистолеты.struchord.json');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      let rel = decodeURIComponent(cleanUrl === '/' ? '/STRUCHORD.html' : cleanUrl).replace(/^\/+/, '');
      const full = path.resolve(ROOT, rel);
      if (!full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      const ext = path.extname(full).toLowerCase();
      res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
      fs.createReadStream(full).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}/STRUCHORD.html` });
    });
  });
}

async function resolveChromium() {
  if (process.env.CHROMIUM_BIN && fs.existsSync(process.env.CHROMIUM_BIN)) return process.env.CHROMIUM_BIN;
  if (fs.existsSync('/tmp/chromium')) return '/tmp/chromium';
  const sp = require('@sparticuz/chromium');
  const mod = sp.default || sp;
  return await mod.executablePath();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const puppeteer = require('puppeteer');
  const executablePath = await resolveChromium();
  const srv = process.env.STRUCHORD_URL ? null : await startStaticServer();
  const baseUrl = process.env.STRUCHORD_URL || srv.url;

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
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 2 });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push('console.error: ' + m.text());
    });

    await page.goto(baseUrl, { waitUntil: 'networkidle0', timeout: 60000 });
    await sleep(300);

    const dozhdiJson = fs.readFileSync(DOZHDI_PATH, 'utf8');
    await page.evaluate(async (raw) => {
      const f = new File([raw], 'Звери - Дожди-Пистолеты.struchord.json', { type: 'application/json' });
      await window.importSong(f);
    }, dozhdiJson);
    await sleep(350);

    // 1. Option/Alt + перетаскивание аккорда из секции 1 (Am) в секцию 2 (перед Dm)
    const chordCoords = await page.evaluate(() => {
      window.scrollTo(0, 350);
      const sec1 = sections[1];
      const sec2 = sections[2];
      const srcSq = sec1.squares[0];
      const dstSq = sec2.squares[0];
      const srcEl = document.querySelector(`.chord-wrapper[data-sec="${sec1.id}"][data-square="${srcSq.id}"][data-ei="0"]`);
      const dstEl = document.querySelector(`.chord-wrapper[data-sec="${sec2.id}"][data-square="${dstSq.id}"][data-ei="0"]`);
      const sr = srcEl.getBoundingClientRect();
      const dr = dstEl.getBoundingClientRect();
      return {
        srcSecId: sec1.id,
        dstSecId: sec2.id,
        srcSqId: srcSq.id,
        dstSqId: dstSq.id,
        srcChords: srcSq.events.map((e) => e.chord),
        dstChords: dstSq.events.map((e) => e.chord),
        sx: sr.left + sr.width / 2,
        sy: sr.top + sr.height / 2,
        dx: dr.left + dr.width * 0.2,
        dy: dr.top + dr.height / 2,
      };
    });

    await page.mouse.move(chordCoords.sx, chordCoords.sy);
    await page.mouse.down();
    await sleep(600);
    await page.keyboard.down('Alt');
    await page.mouse.move(chordCoords.dx, chordCoords.dy, { steps: 10 });
    await sleep(80);

    const duringCopyDrag = await page.evaluate(() => ({
      bodyMoving: document.body.classList.contains('is-drag-moving'),
      bodyCopy: document.body.classList.contains('is-drag-copy'),
      chipCopy: !!document.querySelector('#dragChip.is-copy'),
      chipText: document.getElementById('dragChip')?.textContent || '',
    }));
    assert.strictEqual(duringCopyDrag.bodyMoving, true, 'перенос активен');
    assert.strictEqual(duringCopyDrag.bodyCopy, true, 'удержание Alt включает body.is-drag-copy');
    assert.strictEqual(duringCopyDrag.chipCopy, true, 'чип получает класс .is-copy');

    await page.mouse.up();
    await page.keyboard.up('Alt');
    await sleep(250);

    const afterChordCopy = await page.evaluate((c) => {
      const sec1 = sections.find((s) => s.id === c.srcSecId);
      const sec2 = sections.find((s) => s.id === c.dstSecId);
      const srcSq = sec1.squares.find((q) => q.id === c.srcSqId);
      const dstSq = sec2.squares.find((q) => q.id === c.dstSqId);
      return {
        srcChords: srcSq.events.map((e) => e.chord),
        dstChords: dstSq.events.map((e) => e.chord),
      };
    }, chordCoords);
    assert.deepStrictEqual(afterChordCopy.srcChords, chordCoords.srcChords, 'исходный аккорд не исчез после Option-drag');
    assert.strictEqual(afterChordCopy.dstChords.length, chordCoords.dstChords.length + 1, 'в целевом квадрате появилась копия');
    assert.strictEqual(afterChordCopy.dstChords[0], chordCoords.srcChords[0], 'скопированный аккорд встал в начало целевого квадрата');

    // Ctrl+Z отменяет копию
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyZ');
    await page.keyboard.up('Control');
    await sleep(200);

    const afterUndoChord = await page.evaluate((c) => {
      const sec2 = sections.find((s) => s.id === c.dstSecId);
      return sec2.squares.find((q) => q.id === c.dstSqId).events.map((e) => e.chord);
    }, chordCoords);
    assert.deepStrictEqual(afterUndoChord, chordCoords.dstChords, 'Ctrl+Z убрал скопированный аккорд');
    console.log('ok  [chromium] Option+drag аккорда: копия + #dragChip.is-copy + Ctrl+Z');

    // 2. Option/Alt + перетаскивание 2-го такта 4-тактового таб-блока в ряд аккордов секции 1
    const tabDragCoords = await page.evaluate(() => {
      window.scrollTo(0, 0);
      const tabCard = document.querySelector('#sectionsContainer .square--tab .tab-insert');
      const sec0 = sections[0];
      const tabSq = sec0.squares.find((q) => q.type === 'tab');
      const bars = tabBlockBarRangesForSquare(tabSq, sec0.timeSig, tabCard);
      const bar2 = bars[1];
      const tr = tabCard.getBoundingClientRect();
      const dstEl = document.querySelector(`#sectionsContainer .section-card[data-id="${sections[1].id}"] .chord-wrapper[data-ei="0"]`);
      const dr = dstEl.getBoundingClientRect();
      return {
        sx: (bar2.x0 + bar2.x1) / 2,
        sy: tr.top + tr.height / 2,
        dx: dr.left + dr.width * 0.85,
        dy: dr.top + dr.height / 2,
        tabSqBeatsBefore: tabSq.beats,
        dstEvLenBefore: sections[1].squares[0].events.length,
      };
    });

    await page.keyboard.down('Alt');
    await page.mouse.move(tabDragCoords.sx, tabDragCoords.sy);
    await page.mouse.down();
    await sleep(600);
    await page.mouse.move(tabDragCoords.dx, tabDragCoords.dy, { steps: 10 });
    await sleep(80);
    await page.mouse.up();
    await page.keyboard.up('Alt');
    await sleep(250);

    const afterTabCopy = await page.evaluate(() => {
      const tabSq = sections[0].squares.find((q) => q.type === 'tab');
      const dstSq = sections[1].squares[0];
      return {
        tabSqBeats: tabSq.beats,
        dstTypes: dstSq.events.map((e) => (isInlineTabEvent(e) ? 'tab' : e.chord)),
      };
    });
    assert.strictEqual(afterTabCopy.tabSqBeats, tabDragCoords.tabSqBeatsBefore, 'исходный 4-тактовый таб-блок остался 4-тактовым');
    assert.strictEqual(afterTabCopy.dstTypes.length, tabDragCoords.dstEvLenBefore + 1, 'в ряду появилась копия такта таба');
    assert(afterTabCopy.dstTypes.includes('tab'), 'в ряду аккордов появилась таб-ячейка');
    console.log('ok  [chromium] Option+drag такта из таб-блока в ряд: источник 4 такта + копия в ряду');

    // 3. Звук ноты при вводе цифры в редакторе табов (клавиатура + кнопка [data-tab-digit])
    await page.evaluate(() => {
      window.__pluckCalls = [];
      const origPluck = window.pluckString;
      window.pluckString = function(ctx, opts) {
        window.__pluckCalls.push({ freq: opts.freq, gain: opts.gain, duration: opts.duration });
        return origPluck.call(this, ctx, opts);
      };
    });

    // Открываем редактор по клику по 1-му такту таб-блока
    const openPt = await page.evaluate(() => {
      window.scrollTo({ top: 0, behavior: 'instant' });
      const tabCard = document.querySelector('#sectionsContainer .square--tab .tab-insert');
      tabCard.scrollIntoView({ block: 'center', behavior: 'instant' });
      const bars = tabBlockBarRangesForSquare(sections[0].squares.find((q) => q.type === 'tab'), sections[0].timeSig, tabCard);
      const r = tabCard.getBoundingClientRect();
      return { x: (bars[0].x0 + bars[0].x1) / 2, y: r.top + r.height / 2 };
    });
    await sleep(450);
    await page.mouse.click(openPt.x, openPt.y);
    await sleep(1400);

    const modalOpen = await page.evaluate(() => !!document.querySelector('[data-tab-apply]') && typeof tabInsertEditorState !== 'undefined' && !!tabInsertEditorState);
    assert.strictEqual(modalOpen, true, 'редактор табов открылся');

    // Нажимаем цифру '5' с клавиатуры
    await page.keyboard.press('Digit5');
    await sleep(120);
    // Кликаем кнопку '7' на экранном грифе/цифровой панели
    await page.evaluate(() => {
      const btn = document.querySelector('[data-tab-digit="7"]');
      if (btn) btn.click();
    });
    await sleep(120);

    const audioCheck = await page.evaluate(() => ({
      plucks: window.__pluckCalls,
      audioCtxState: typeof audioCtx !== 'undefined' && audioCtx ? audioCtx.state : 'none',
    }));
    assert(audioCheck.plucks.length >= 2, 'оба ввода цифр (клавиатура 5 и кнопка 7) озвучили ноты: ' + JSON.stringify(audioCheck.plucks));
    assert(audioCheck.plucks[0].freq > 50 && audioCheck.plucks[1].freq > audioCheck.plucks[0].freq,
      '7-й лад выше 5-го лада по частоте: ' + JSON.stringify(audioCheck.plucks));
    console.log('ok  [chromium] звук ноты при вводе цифр в табы:', JSON.stringify(audioCheck.plucks.map((p) => Math.round(p.freq * 10) / 10)));

    assert.strictEqual(errors.length, 0, 'без ошибок браузера: ' + errors.join('; '));
    console.log('\n0.907 Chromium E2E: OK');
  } finally {
    await browser.close();
    if (srv) srv.server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
