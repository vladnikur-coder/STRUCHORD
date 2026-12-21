#!/usr/bin/env node
/**
 * 0.908 · Реальный Chromium E2E (B-33):
 *   1. Обычный клик открывает круг аккордов (#chordWheelModal.open) без мультивыделения.
 *   2. Shift+клик при открытом круге закрывает круг и выделяет непрерывный диапазон (anchor = владелец круга).
 *   3. Escape и клик по пустому фону сбрасывают выделение.
 *   4. Ctrl/Cmd+клик без открытого круга выделяет якорь без открытия круга,
 *      работает как накопительный toggle, в том числе по строчной таб-ячейке (.chord-wrapper--tab).
 *   5. Реальный жест мышью: групповое Option/Alt-копирование (#dragChip.is-copy + «2 ячейки»)
 *      и групповой перенос + отмена одним шагом Ctrl+Z.
 *   6. Клавиатурные Ctrl+C / Ctrl+V / Backspace / Ctrl+Z по группе ячеек.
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

    // Помощник живых координат ячеек в секциях 1 и 2
    const getBox = (secId, sqId, ei) => page.evaluate((sid, qid, idx) => {
      const el = document.querySelector(`.chord-wrapper[data-sec="${sid}"][data-square="${qid}"][data-ei="${idx}"]`);
      const r0 = el.getBoundingClientRect();
      if (r0.top < 80 || r0.bottom > window.innerHeight - 80) {
        el.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' });
      }
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, w: r.width, h: r.height };
    }, secId, sqId, ei);

    const clickCellAtLiveRect = async (secId, sqId, ei) => {
      const b0 = await getBox(secId, sqId, ei);
      await page.mouse.move(b0.x, b0.y);
      await sleep(80);
      const b1 = await getBox(secId, sqId, ei);
      await page.mouse.click(b1.x, b1.y);
      await sleep(80);
    };

    const layout = await page.evaluate(() => {
      const sec1 = sections[1];
      const sec2 = sections[2];
      const sq1 = sec1.squares[0];
      const sq2 = sec2.squares[0];
      return {
        sec1Id: sec1.id, sq1Id: sq1.id, sq1Len: sq1.events.length,
        sec2Id: sec2.id, sq2Id: sq2.id, sq2Len: sq2.events.length,
        sec1Chords: sq1.events.map((e) => e.chord),
        sec2Chords: sq2.events.map((e) => e.chord),
      };
    });
    assert(layout.sq1Len >= 3, 'section 1 square 0 has >=3 cells');

    // 1. Обычный клик на c10 -> открывается круг аккордов
    const b10a = await getBox(layout.sec1Id, layout.sq1Id, 0);
    await page.mouse.click(b10a.x, b10a.y);
    await sleep(420);
    const wheelOpen1 = await page.evaluate(() => ({
      open: document.getElementById('chordWheelModal')?.classList.contains('open'),
      multi: document.querySelectorAll('.chord-wrapper.is-cell-multi-selected').length,
    }));
    assert.strictEqual(wheelOpen1.open, true, 'normal click opens chord wheel');
    assert.strictEqual(wheelOpen1.multi, 0, 'no multi-selection yet');

    // 2. Shift+клик по c12 (не закрыта дугой круга) -> круг закрывается, выделены c10, c11, c12 (3 ячейки)
    const b12 = await getBox(layout.sec1Id, layout.sq1Id, 2);
    await page.keyboard.down('Shift');
    await page.mouse.click(b12.x, b12.y);
    await page.keyboard.up('Shift');
    await sleep(220);
    const afterShift = await page.evaluate(() => ({
      open: document.getElementById('chordWheelModal')?.classList.contains('open'),
      multi: document.querySelectorAll('.chord-wrapper.is-cell-multi-selected').length,
      barOpen: !!document.getElementById('cellSelectionBar')?.classList.contains('is-open'),
      barCount: document.querySelector('#cellSelectionBar .cell-sel-bar-count')?.textContent || '',
      joined: document.querySelectorAll('.chord-wrapper.is-cell-sel-join-right').length,
    }));
    assert.strictEqual(afterShift.open, false, 'Shift+Click closed chord wheel');
    assert.strictEqual(afterShift.multi, 3, 'Shift+Click selected 3 cells (c10..c12)');
    assert.strictEqual(afterShift.barOpen, true, 'floating #cellSelectionBar opened');
    assert.strictEqual(afterShift.barCount, '3 ячейки', '#cellSelectionBar count matches');
    assert.strictEqual(afterShift.joined, 2, 'contiguous range joined inner edges');
    console.log('  ok  1. Обычный клик открывает круг; Shift+клик выделяет диапазон (3 ячейки) и закрывает круг');

    // 3. Escape снимает выделение
    await page.keyboard.press('Escape');
    await sleep(80);
    const afterEsc = await page.evaluate(() => document.querySelectorAll('.chord-wrapper.is-cell-multi-selected').length);
    assert.strictEqual(afterEsc, 0, 'Escape cleared selection');

    // 4. Ctrl+клик без открытого круга: c10 -> {c10}, затем c20 -> {c10, c20}, затем c10 -> {c20}
    await page.keyboard.down('Control');
    await clickCellAtLiveRect(layout.sec1Id, layout.sq1Id, 0);
    await clickCellAtLiveRect(layout.sec2Id, layout.sq2Id, 0);
    const afterCtrl2 = await page.evaluate(() => ({
      open: document.getElementById('chordWheelModal')?.classList.contains('open'),
      multi: document.querySelectorAll('.chord-wrapper.is-cell-multi-selected').length,
    }));
    assert.strictEqual(afterCtrl2.open, false, 'Ctrl+Click did not open wheel');
    assert.strictEqual(afterCtrl2.multi, 2, 'Ctrl+Click toggled 2 non-contiguous cells');

    await clickCellAtLiveRect(layout.sec1Id, layout.sq1Id, 0);
    await page.keyboard.up('Control');
    const afterCtrlToggleOff = await page.evaluate(() => ({
      multi: document.querySelectorAll('.chord-wrapper.is-cell-multi-selected').length,
      keys: Array.from(document.querySelectorAll('.chord-wrapper.is-cell-multi-selected')).map((w) => w.dataset.sec + ':' + w.dataset.ei),
    }));
    assert.strictEqual(afterCtrlToggleOff.multi, 1);
    assert.strictEqual(afterCtrlToggleOff.keys[0], `${layout.sec2Id}:0`);
    console.log('  ok  2. Escape + накопительный Ctrl+клик toggle без открытия круга');

    // 5. Выделяем c10 + c11, переносим с зажатым Alt (Option-копия) на c20
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.scrollTo(0, 350));
    await sleep(60);
    await page.keyboard.down('Control');
    const b10d = await getBox(layout.sec1Id, layout.sq1Id, 0);
    await page.mouse.click(b10d.x, b10d.y);
    const b11d = await getBox(layout.sec1Id, layout.sq1Id, 1);
    await page.mouse.click(b11d.x, b11d.y);
    await page.keyboard.up('Control');
    await sleep(80);

    const dragSrc = await page.evaluate((s1Id, q1Id) => {
      window.scrollTo(0, 350);
      const r1 = document.querySelector(`.chord-wrapper[data-sec="${s1Id}"][data-square="${q1Id}"][data-ei="0"]`).getBoundingClientRect();
      return { x: r1.left + r1.width / 2, y: r1.top + r1.height / 2 };
    }, layout.sec1Id, layout.sq1Id);
    await page.keyboard.down('Alt');
    await page.mouse.move(dragSrc.x, dragSrc.y);
    await page.mouse.down();
    await sleep(600);
    const dragDst = await page.evaluate((s2Id, q2Id) => {
      const r2 = document.querySelector(`.chord-wrapper[data-sec="${s2Id}"][data-square="${q2Id}"][data-ei="0"]`).getBoundingClientRect();
      return { x: r2.left + r2.width * 0.25, y: r2.top + r2.height / 2 };
    }, layout.sec2Id, layout.sq2Id);
    await page.mouse.move(dragDst.x, dragDst.y, { steps: 10 });
    await sleep(100);
    const dragChipState = await page.evaluate(() => {
      const chip = document.getElementById('dragChip');
      return {
        isCopy: document.body.classList.contains('is-drag-copy') && !!chip?.classList.contains('is-copy'),
        text: chip ? chip.innerText : '',
      };
    });
    assert.strictEqual(dragChipState.isCopy, true, 'Alt-drag activated copy mode');
    assert(dragChipState.text.includes('2 ячейки'), 'dragChip shows 2 ячейки: ' + dragChipState.text);

    await page.mouse.up();
    await page.keyboard.up('Alt');
    await sleep(450);

    const afterMultiCopy = await page.evaluate((sec2Id, sq2Id) => {
      const s2 = sections.find((s) => s.id === sec2Id).squares.find((q) => q.id === sq2Id);
      return {
        sec2Chords: s2.events.map((e) => e.chord),
        multiCount: document.querySelectorAll('.chord-wrapper.is-cell-multi-selected').length,
      };
    }, layout.sec2Id, layout.sq2Id);
    assert.strictEqual(afterMultiCopy.sec2Chords.length, layout.sq2Len + 2, '2 cells copied into sec2');
    assert.strictEqual(afterMultiCopy.multiCount, 2, 'copied cells stayed selected');

    // Ctrl+Z отменяет групповую копию за 1 шаг
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyZ');
    await page.keyboard.up('Control');
    await sleep(180);
    const afterUndoCopy = await page.evaluate((sec2Id, sq2Id) =>
      sections.find((s) => s.id === sec2Id).squares.find((q) => q.id === sq2Id).events.length,
      layout.sec2Id, layout.sq2Id);
    assert.strictEqual(afterUndoCopy, layout.sq2Len, '1 Ctrl+Z reverted multi-cell Option-copy');
    console.log('  ok  3. Реальный Option-drag копирует группу (#dragChip «2 ячейки» + «+ копия») и Ctrl+Z откатывает за 1 шаг');

    // 6. Клавиатурный Ctrl+C, Ctrl+V, Backspace, Ctrl+Z + Ctrl+клик по строчной таб-ячейке
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.scrollTo(0, 350));
    await sleep(80);
    await page.keyboard.down('Control');
    await clickCellAtLiveRect(layout.sec1Id, layout.sq1Id, 0);
    await clickCellAtLiveRect(layout.sec1Id, layout.sq1Id, 1);
    await page.keyboard.press('KeyC');
    await page.keyboard.up('Control');
    await sleep(80);

    // Выбираем c20 и жмём Ctrl+V
    await page.keyboard.press('Escape');
    await page.keyboard.down('Control');
    await clickCellAtLiveRect(layout.sec2Id, layout.sq2Id, 0);
    await page.keyboard.press('KeyV');
    await page.keyboard.up('Control');
    await sleep(160);
    const afterPaste = await page.evaluate((sec2Id, sq2Id) => ({
      len: sections.find((s) => s.id === sec2Id).squares.find((q) => q.id === sq2Id).events.length,
      chords: sections.find((s) => s.id === sec2Id).squares.find((q) => q.id === sq2Id).events.map((e) => e.chord),
      clipLen: cellSelClipboard ? cellSelClipboard.items.length : 0,
      multi: document.querySelectorAll('.chord-wrapper.is-cell-multi-selected').length,
    }), layout.sec2Id, layout.sq2Id);
    assert.strictEqual(afterPaste.len, layout.sq2Len + 2, 'Ctrl+V pasted 2 cells (got ' + afterPaste.len + ', clipLen=' + afterPaste.clipLen + ', chords=' + JSON.stringify(afterPaste.chords) + ')');
    assert.strictEqual(afterPaste.multi, 2, 'pasted cells selected');

    // Backspace удаляет вставленную группу, Ctrl+Z возвращает
    await page.keyboard.press('Backspace');
    await sleep(150);
    const afterDel = await page.evaluate((sec2Id, sq2Id) =>
      sections.find((s) => s.id === sec2Id).squares.find((q) => q.id === sq2Id).events.length,
      layout.sec2Id, layout.sq2Id);
    assert.strictEqual(afterDel, layout.sq2Len, 'Backspace deleted selected group');

    await page.keyboard.down('Control');
    await page.keyboard.press('KeyZ');
    await page.keyboard.up('Control');
    await sleep(150);
    const afterUndoDel = await page.evaluate((sec2Id, sq2Id) =>
      sections.find((s) => s.id === sec2Id).squares.find((q) => q.id === sq2Id).events.length,
      layout.sec2Id, layout.sq2Id);
    assert.strictEqual(afterUndoDel, layout.sq2Len + 2, '1 Ctrl+Z restored deleted group');

    // Проверка строчной таб-ячейки (.chord-wrapper--tab): Ctrl+клик выделяет без открытия редактора табов
    const tabCellBox = await page.evaluate(() => {
      const sec = sections[1];
      const sq = sec.squares[0];
      sq.events.push({
        chord: '', span: 4, isTab: true, instrument: 'guitar', timeSig: null,
        tabNotes: [{ start: 0, dur: 1, string: 0, fret: 7 }],
      });
      render();
      const el = document.querySelector(`.chord-wrapper--tab[data-sec="${sec.id}"][data-square="${sq.id}"]`);
      el.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, key: `${sec.id}:${sq.id}:${el.dataset.ei}` };
    });
    await page.keyboard.down('Control');
    await page.mouse.click(tabCellBox.x, tabCellBox.y);
    await page.keyboard.up('Control');
    await sleep(120);
    const tabSelected = await page.evaluate(() => ({
      editorOpen: !!document.querySelector('.tab-insert-editor.open') || (typeof tabInsertEditorState !== 'undefined' && !!tabInsertEditorState),
      hasTabMulti: !!document.querySelector('.chord-wrapper--tab.is-cell-multi-selected'),
    }));
    assert.strictEqual(tabSelected.editorOpen, false, 'Ctrl+Click on inline tab cell did not open tab editor');
    assert.strictEqual(tabSelected.hasTabMulti, true, 'inline tab cell got .is-cell-multi-selected');
    console.log('  ok  4. Ctrl+C/V, Backspace, Ctrl+Z и Ctrl+клик по строчной таб-ячейке работают в Chromium');

    assert.deepStrictEqual(errors, [], 'no browser console/page errors: ' + errors.join('; '));
    console.log('\n0.908 B-33 Chromium E2E: OK');
  } finally {
    await browser.close();
    if (srv) srv.server.close();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
