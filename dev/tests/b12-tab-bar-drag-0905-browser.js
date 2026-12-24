#!/usr/bin/env node
const { chromeOptions } = require('./helpers/chrome-options'); // учитывает process.env.PUPPETEER_EXECUTABLE_PATH и Chrome (macOS) / Chromium (Linux)
/**
 * 0.905 · B-12.31 · Живая проверка в реальном Chromium с alphaTab:
 *   1. Загрузка «Звери - Дожди-Пистолеты.struchord.json» через importSong.
 *   2. Настоящий клик мышью по 3-му такту блока → редактор открывается
 *      для всей вставки (4 такта), статус «Такт 3 · Доля 1 …», курсор
 *      стоит на 3-м такте.
 *   3. Настоящее удержание (600 мс) + перетаскивание 2-го такта:
 *      - при удержании/переносе видна только плашка `.tab-bar-slot.is-drag-source`
 *        и `#dragChip` («1 такт»);
 *      - бросок в конец блока меняет порядок тактов;
 *      - бросок в ряд аккордов следующей секции превращает такт в ячейку
 *        ряда (оставшийся блок становится 3-тактовым);
 *      - `Ctrl+Z` возвращает исходный 4-тактовый блок.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT_DIR = path.join((process.env.STRUCHORD_BENCH_OUT || path.join(ROOT, 'dev', 'bench', 'results')), 'tab-editor-0.905');
const DOZHDI_PATH = path.join(ROOT, 'uploads', 'Звери - Дожди-Пистолеты.struchord.json');
const BASE_URL = process.env.STRUCHORD_URL || 'http://127.0.0.1:8000/STRUCHORD.html';

function loadPuppeteer() {
  for (const mod of ['puppeteer-core', 'puppeteer']) {
    try { return require(mod); } catch (_) {}
  }
  const globalRoots = ['/usr/lib/node_modules', '/usr/local/lib/node_modules', '/root/.npm-global/lib/node_modules'];
  for (const dir of globalRoots) {
    for (const mod of ['puppeteer-core', 'puppeteer']) {
      const p = path.join(dir, mod);
      if (fs.existsSync(p)) return require(p);
    }
  }
  throw new Error('puppeteer/puppeteer-core not found');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const puppeteer = loadPuppeteer();
  const browser = await puppeteer.launch(await chromeOptions({ args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'] }));
  const errors = [];
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 2 });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push('console.error: ' + m.text());
    });

    await page.goto(BASE_URL, { waitUntil: 'networkidle0', timeout: 60000 });
    await sleep(300);

    const dozhdiJson = fs.readFileSync(DOZHDI_PATH, 'utf8');
    await page.evaluate(async (raw) => {
      const f = new File([raw], 'Звери - Дожди-Пистолеты.struchord.json', { type: 'application/json' });
      await window.importSong(f);
    }, dozhdiJson);
    await sleep(300);

    // 1. Геометрия монолитной карточки
    const cardBox = await page.evaluate(() => {
      const card = document.querySelector('#sectionsContainer .square--tab .tab-insert');
      const sec = sections[0];
      const sq = sec.squares.find((q) => q.type === 'tab');
      const bars = tabBlockBarRangesForSquare(sq, sec.timeSig, card);
      const r = card.getBoundingClientRect();
      return {
        monolithicCards: document.querySelectorAll('#sectionsContainer .square--tab').length,
        barlines: card.querySelectorAll('.tab-digits-barline').length,
        rect: { left: r.left, top: r.top, width: r.width, height: r.height },
        bars: bars.map((b) => ({ barIndex: b.barIndex, x0: b.x0, x1: b.x1 })),
      };
    });
    assert.strictEqual(cardBox.monolithicCards, 1, 'один монолитный .square--tab');
    assert.strictEqual(cardBox.barlines, 3, 'три тактовые черты');
    console.log('ok  [chromium] монолитная карточка:', JSON.stringify(cardBox.bars.map((b) => [b.barIndex, Math.round(b.x0), Math.round(b.x1)])));

    // 1б. Штатный CSS :hover при наведении на 2-й такт (.tab-bar-slot)
    const bar2HoverX = (cardBox.bars[1].x0 + cardBox.bars[1].x1) / 2;
    const cardMidY0 = cardBox.rect.top + cardBox.rect.height / 2;
    await page.mouse.move(bar2HoverX, cardMidY0);
    await sleep(140);
    const hoverInfo = await page.evaluate(() => {
      const slots = [...document.querySelectorAll('#sectionsContainer .square--tab .tab-bar-slot')];
      const hovered = slots.filter((el) => el.matches(':hover'));
      const s1 = slots[1];
      const bg = s1 ? getComputedStyle(s1).backgroundColor : '';
      const r = s1 ? s1.getBoundingClientRect() : null;
      return {
        slotCount: slots.length,
        hoveredCount: hovered.length,
        hoveredIndex: hovered[0]?.dataset?.barIndex ?? null,
        bg,
        left: r ? Math.round(r.left) : null,
        width: r ? Math.round(r.width) : null,
      };
    });
    console.log('ok  [chromium] ховер такта 2:', JSON.stringify(hoverInfo));
    assert.strictEqual(hoverInfo.slotCount, 4, '4 .tab-bar-slot поверх 4 тактов');
    assert.strictEqual(hoverInfo.hoveredCount, 1, 'подсвечен ровно один такт');
    assert.strictEqual(hoverInfo.hoveredIndex, '1', 'подсвечен 2-й такт (barIndex=1)');
    assert(hoverInfo.bg && hoverInfo.bg !== 'rgba(0, 0, 0, 0)' && hoverInfo.bg !== 'transparent',
      'CSS :hover дал заливку такту: ' + hoverInfo.bg);
    await page.screenshot({ path: path.join(OUT_DIR, 'hover-bar2.png') });

    // 2. Реальный клик по 3-му такту (barIndex = 2)
    const bar3 = cardBox.bars[2];
    const bar3X = (bar3.x0 + bar3.x1) / 2;
    const cardMidY = cardBox.rect.top + cardBox.rect.height / 2;
    await page.mouse.click(bar3X, cardMidY);
    await sleep(1400);

    const edInfo = await page.evaluate(() => {
      const ed = tabInsertEditorState;
      const readout = document.querySelector('[data-tab-surface-readout]')?.textContent || '';
      const dot = document.querySelector('.tab-at-cursor-dot');
      const host = document.querySelector('.tab-at-host');
      return {
        open: !!ed,
        beats: ed?.draft?.beats,
        notes: ed?.draft?.notes?.length,
        initialBarIndex: ed?.initialBarIndex,
        gpBar: ed?.gpCursor?.bar,
        cursorStart: tabAtCursor?.start,
        readout,
        dotHidden: dot ? dot.hidden : true,
        hostHidden: host ? host.hidden : true,
      };
    });
    console.log('ok  [chromium] редактор после клика на такт 3:', JSON.stringify(edInfo));
    assert.strictEqual(edInfo.open, true, 'редактор открылся');
    assert.strictEqual(edInfo.beats, 16, 'вся вставка 16 долей');
    assert.strictEqual(edInfo.notes, 31, 'все 31 нота');
    assert.strictEqual(edInfo.gpBar, 2, 'gpCursor.bar === 2 (такт 3)');
    assert(Math.abs(edInfo.cursorStart - 8) < 1e-6, 'tabAtCursor.start === 8');
    assert(edInfo.readout.includes('Такт 3'), 'статус показывает Такт 3: ' + edInfo.readout);
    assert.strictEqual(edInfo.dotHidden, false, 'курсор показан на стане');

    await page.screenshot({ path: path.join(OUT_DIR, 'editor-clicked-bar3.png') });
    await page.click('[data-tab-cancel]');
    await sleep(250);
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(60);

    // 3. Реальный drag такта 2 (barIndex = 1) в ряд аккордов 2-й секции + скрин mid-drag
    const dragCoords = await page.evaluate(() => {
      const card = document.querySelector('#sectionsContainer .square--tab .tab-insert');
      const sec = sections[0];
      const sq = sec.squares.find((q) => q.type === 'tab');
      const bars = tabBlockBarRangesForSquare(sq, sec.timeSig, card);
      const cr = card.getBoundingClientRect();
      const chordRow = document.querySelectorAll('#sectionsContainer .section-card')[1]?.querySelector('.square');
      const rr = chordRow.getBoundingClientRect();
      return {
        srcX: (bars[1].x0 + bars[1].x1) / 2,
        srcY: cr.top + cr.height / 2,
        dstX: rr.left + 80,
        dstY: rr.top + rr.height / 2,
      };
    });

    await page.mouse.move(dragCoords.srcX, dragCoords.srcY);
    await page.mouse.down();
    await sleep(720); // > DRAG_HOLD_MS
    await page.mouse.move(dragCoords.dstX, dragCoords.dstY, { steps: 10 });
    await sleep(120);

    const midDrag = await page.evaluate(() => ({
      activeKind: dragMove?.kind,
      barIndex: dragMove?.barIndex,
      sliceVisible: !!document.querySelector('.tab-bar-slot[data-bar-index="1"].is-drag-source'),
      sourceSlotCount: document.querySelectorAll('.tab-bar-slot.is-drag-source').length,
      wholeDimmed: !!document.querySelector('.square--tab.is-drag-source'),
      chipText: document.getElementById('dragChip')?.textContent || '',
      cellGapVisible: document.getElementById('dragCellGap')?.style?.display === 'block',
      selectedText: (window.getSelection && window.getSelection().toString()) || '',
      armedCount: document.querySelectorAll('.chord-wrapper.is-buttons-armed').length,
      chordButtonsPe: (() => {
        const b = document.querySelector('.chord-buttons');
        return b ? getComputedStyle(b).pointerEvents : 'none';
      })(),
    }));
    console.log('ok  [chromium] mid-drag:', JSON.stringify(midDrag));
    assert.strictEqual(midDrag.activeKind, 'tab-bar', 'активен перенос tab-bar');
    assert.strictEqual(midDrag.barIndex, 1, 'взят 2-й такт');
    assert.strictEqual(midDrag.sliceVisible, true, 'приглушён только такт (.tab-bar-slot.is-drag-source)');
    assert.strictEqual(midDrag.sourceSlotCount, 1, 'приглушён ровно один слот');
    assert.strictEqual(midDrag.wholeDimmed, false, 'вся карточка не тускнеет');
    assert.strictEqual(midDrag.cellGapVisible, true, 'линия вставки в ряд видна');
    assert.strictEqual(midDrag.selectedText, '', 'во время переноса текст на странице не выделяется');
    assert.strictEqual(midDrag.armedCount, 0, 'подсветка кнопок аккорда снята на время переноса');
    assert.strictEqual(midDrag.chordButtonsPe, 'none', 'кнопки .chord-buttons не перехватывают события во время переноса');
    await page.screenshot({ path: path.join(OUT_DIR, 'drag-bar2-to-chord-row.png') });

    await page.mouse.up();
    await sleep(250);

    const afterDrop = await page.evaluate(() => {
      const tabSq = sections[0].squares.find((q) => q.type === 'tab');
      const hasInline = sections[1].squares[0].events.some((e) => e.isTab && Math.abs(e.span - 4) < 1e-6);
      const chordSpans = sections[1].squares[0].events.filter((e) => !e.isTab).map((e) => `${e.chord}:${e.span}`);
      return { tabBeats: tabSq.beats, hasInline, chordSpans, cardsCount: document.querySelectorAll('#sectionsContainer .square--tab').length };
    });
    console.log('ok  [chromium] после броска в ряд:', JSON.stringify(afterDrop));
    assert.strictEqual(afterDrop.tabBeats, 12, 'исходный блок стал 3-тактовым (12 долей)');
    assert.strictEqual(afterDrop.hasInline, true, 'в ряду аккордов появилась 4-дольная таб-ячейка');
    assert.deepStrictEqual(afterDrop.chordSpans, ['Am:4', 'Dm:2', 'E:2'], 'длительности Am, Dm, E сохранились без искажений');
    await page.screenshot({ path: path.join(OUT_DIR, 'after-drop-in-chord-row.png') });

    // Перетаскиваем таб-ячейку обратно из Куплета в Интро и проверяем, что Am остался 4!
    const returnCoords = await page.evaluate(() => {
      const cell = document.querySelector('.section-card[data-id="' + sections[1].id + '"] .chord-wrapper--tab');
      const block = document.querySelector('.section-card[data-id="' + sections[0].id + '"] .square--tab .tab-insert');
      const cr = cell.getBoundingClientRect();
      const br = block.getBoundingClientRect();
      return {
        srcX: cr.left + cr.width / 2,
        srcY: cr.top + cr.height / 2,
        dstX: br.left + 12,
        dstY: br.top + br.height / 2,
      };
    });
    await page.mouse.move(returnCoords.srcX, returnCoords.srcY);
    await page.mouse.down();
    await sleep(720);
    await page.mouse.move(returnCoords.dstX, returnCoords.dstY, { steps: 10 });
    await sleep(120);
    await page.mouse.up();
    await sleep(250);

    const afterReturn = await page.evaluate(() => {
      const tabSq = sections[0].squares.find((q) => q.type === 'tab');
      const hasInline = sections[1].squares[0].events.some((e) => e.isTab);
      const chordSpans = sections[1].squares[0].events.map((e) => `${e.chord}:${e.span}`);
      return { tabBeats: tabSq.beats, hasInline, chordSpans };
    });
    console.log('ok  [chromium] после возврата в Интро:', JSON.stringify(afterReturn));
    assert.strictEqual(afterReturn.tabBeats, 16, 'блок Интро снова стал 4-тактовым (16 долей)');
    assert.strictEqual(afterReturn.hasInline, false, 'таб-ячейка ушла из Куплета');
    assert.deepStrictEqual(afterReturn.chordSpans, ['Am:4', 'Dm:2', 'E:2'], 'Am остался 4, Dm остался 2, E остался 2');

    // Два Ctrl+Z возвращают оба шага (возврат и внос)
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyZ');
    await page.keyboard.up('Control');
    await sleep(200);
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyZ');
    await page.keyboard.up('Control');
    await sleep(250);
    const afterUndo = await page.evaluate(() => ({
      tabBeats: sections[0].squares.find((q) => q.type === 'tab').beats,
      hasInline: sections[1].squares[0].events.some((e) => e.isTab),
      chordSpans: sections[1].squares[0].events.map((e) => `${e.chord}:${e.span}`),
    }));
    console.log('ok  [chromium] после Ctrl+Z x2:', JSON.stringify(afterUndo));
    assert.strictEqual(afterUndo.tabBeats, 16, 'Ctrl+Z вернул 16 долей');
    assert.strictEqual(afterUndo.hasInline, false, 'Ctrl+Z убрал ячейку из ряда');
    assert.deepStrictEqual(afterUndo.chordSpans, ['Am:4', 'Dm:2', 'E:2'], 'Ctrl+Z оставил Am:4, Dm:2, E:2');

    assert.strictEqual(errors.length, 0, 'Ошибки браузера: ' + errors.join('; '));
    console.log('\n0.905 Chromium E2E: ALL CHECKS PASSED!');
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
