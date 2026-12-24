const { chromeOptions } = require('./helpers/chrome-options'); // учитывает process.env.PUPPETEER_EXECUTABLE_PATH и Chrome (macOS) / Chromium (Linux)
// B-128 (0.914): знаки ✕ и ○ на одном вертикальном уровне в грифах аппликатур.
//
// Решения владельца (R8 перед стартом B-128):
//  1. Охват — все грифы общего рисовальщика renderFingeringSVG: главный тултип
//     #fingering-tooltip, превью «ПРЕВЬЮ» (#preview-tooltip), закреп (#pinnedFingering)
//     и карточка «Следующий» рядом с ним (#pinnedNext), панель «Сейчас»/«Дальше» в Ленте.
//  2. Двигаем ТОЛЬКО ○ (circle cy с padTop−6 = 19 на padTop−11 = 14 — на видимый центр ✕).
//     Сам ✕ (<text y=padTop−6>) не трогаем. Без срезания viewBox и налезания на порожек.
//  3. Доску окна редактора аппликатур («✎») в этой волне не трогаем.
//
// Проверки запускаются в настоящем Chromium по file:// (правило R6).
'use strict';

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const puppeteer = require('puppeteer-core');

const ROOT = path.resolve(__dirname, '..', '..');
const htmlPath = path.join(ROOT, 'STRUCHORD.html');

let passed = 0;
let failed = 0;
const check = (label, ok, detail = '') => {
  if (ok) {
    passed += 1;
    console.log('   ok   ' + label);
  } else {
    failed += 1;
    console.error('   FAIL ' + label + (detail ? ' — ' + detail : ''));
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const html = fs.readFileSync(htmlPath, 'utf8');

  // --- 1. Статика исходника: изменён ровно нужный кружок, ничего лишнего ---
  check('в renderFingeringSVG кружок ○ рисуется на cy = padTop − 11 (14), а старого cy=padTop−6 нет',
    html.includes('cy="${padTop - 11}" r="4" fill="none" stroke="var(--fingering-open-marker)" stroke-width="1.5"/>') &&
    !html.includes('cy="${padTop - 6}"'));
  check('знак ✕ в renderFingeringSVG не изменён ни атрибутом y, ни шрифтом',
    html.includes('svg += `<text x="${x}" y="${padTop - 6}" text-anchor="middle" font-size="14" fill="var(--color-danger)" font-weight="bold">✕</text>`;'));
  check('viewBox и topTrim компактного тултипа прежние (viewBox и высота карточки не меняются)',
    html.includes('const topTrim = compactTip ? 5 : 0;') && html.includes('const viewHeight = height - topTrim;'));
  check('доска редактора аппликатур («✎») по решению R8 не тронута',
    html.includes('const markY = padTop - 10;') && html.includes('y="${markY + 4}"') && html.includes('cy="${markY}"'));

  const browser = await puppeteer.launch(await chromeOptions({ args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 960 } }));

  try {
    const page = await browser.newPage();
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

    await page.evaluateOnNewDocument(() => {
      try { localStorage.setItem('struchord-default-instrument', 'guitar'); } catch (_) {}
    });
    await page.setViewport({ width: 1280, height: 960 });
    await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => typeof window.renderFingeringSVG === 'function' && typeof window.showFingeringTooltip === 'function', { timeout: 20000 });
    await sleep(700);

    // R6 #1: приложение действительно открыто с двойным кликом (file://).
    check('R6: STRUCHORD.html открыт по file://', page.url().startsWith('file://'), page.url());

    // Общий замер одного грифа в реальном DOM с помощью getScreenCTM (учитывает и scale, и --ui-scale).
    const evalSvgMetrics = `(function(svg) {
      var p = svg.createSVGPoint();
      function sy(uY) { p.x = 0; p.y = uY; return p.matrixTransform(svg.getScreenCTM()).y; }
      var rect = svg.getBoundingClientRect();
      var strings = Array.from(svg.querySelectorAll('line.fing-string'));
      var texts = Array.from(svg.querySelectorAll('text')).filter(function(t){ return t.textContent === '✕'; });
      var opens = Array.from(svg.querySelectorAll('circle')).filter(function(c){ return c.getAttribute('fill') === 'none'; });
      var scale = strings.length ? (sy(25) - sy(0)) / 25 : 1; // px на 1 единицу SVG
      var circleCentersMatchSvg14 = opens.every(function(c) {
        var b = c.getBoundingClientRect();
        return Math.abs((b.top + b.bottom) / 2 - sy(Number(c.getAttribute('cy')))) < 1;
      });
      // Внешний контур ○: r=4 + половина stroke 0.75 = 4.75
      var outerBottomSvg = opens.length ? Math.max.apply(null, opens.map(function(c){ return Number(c.getAttribute('cy')) + 4.75; })) : 0;
      var outerTopSvg = opens.length ? Math.min.apply(null, opens.map(function(c){ return Number(c.getAttribute('cy')) - 4.75; })) : 0;
      var nutSvgY = strings.length ? Number(strings[0].getAttribute('y1')) : 25;
      // Зазор от низа ○ (с обводкой) до верхнего края порожка (y=nutSvgY, половина stroke 3 = 1.5)
      var clearanceNutUnits = nutSvgY - 1.5 - outerBottomSvg;
      var clearanceStringsUnits = nutSvgY - outerBottomSvg;
      var topInsideSvgUnits = (outerTopSvg - rect.top / 1); // посчитаем ниже в юнитах через sy
      var topInsideViewBoxUnits = (outerTopSvg - (svg.viewBox.baseVal.y || 0));
      // Совпадение с видимым центром текста ✕ по getBBox (диагностика + контроль разбега)
      var circleCenterUser = opens.length ? Number(opens[0].getAttribute('cy')) : null;
      var xBox = texts.length ? texts[0].getBBox() : null;
      var xBoxCenterUser = xBox ? xBox.y + xBox.height / 2 : null;
      return {
        stringsCount: strings.length,
        openCount: opens.length,
        xCount: texts.length,
        openCys: opens.map(function(c){ return Number(c.getAttribute('cy')); }),
        openCxs: opens.map(function(c){ return Number(c.getAttribute('cx')); }),
        xAttrYs: texts.map(function(t){ return t.getAttribute('y'); }),
        stringXs: strings.map(function(l){ return Number(l.getAttribute('x1')); }),
        circleCentersMatchSvg14: circleCentersMatchSvg14,
        scale: scale,
        clearanceNutUnits: clearanceNutUnits,
        clearanceStringsUnits: clearanceStringsUnits,
        topInsideViewBoxUnits: topInsideViewBoxUnits,
        xBoxCenterUser: xBoxCenterUser,
        xBoxDiffUnits: (circleCenterUser !== null && xBoxCenterUser !== null) ? Math.abs(circleCenterUser - xBoxCenterUser) : 0,
        viewBox: svg.getAttribute('viewBox'),
        compactClass: !!(svg.closest('.fingering-content') && svg.closest('.fingering-content').classList.contains('is-compact-fret-tip')),
      };
    })`;

    // Функция в браузере проверяет гриф внутри заданного корня.
    const measureRootExpr = `(function(rootId) {
      var root = document.getElementById(rootId);
      if (!root) return { missing: true };
      var svgs = Array.from(root.querySelectorAll('svg')).filter(function(s){ return s.querySelector('line.fing-string'); });
      var svg = svgs[0];
      if (!svg) return { noSvg: true, rootId: rootId };
      var m = ${evalSvgMetrics}(svg);
      m.hostVisible = getComputedStyle(root).display !== 'none';
      return m;
    })`;

    // --- 2. Прямая геометрия renderFingeringSVG: гитара и укулеле, хваты с Nfr и баррэ, 100/125/150% ---
    await page.evaluate(() => {
      window.__b128Host = document.createElement('div');
      window.__b128Host.id = 'b128Host';
      window.__b128Host.style.cssText = 'position:fixed;left:40px;top:40px;z-index:2147483646;background:var(--color-surface,#fff);display:block;';
      document.body.appendChild(window.__b128Host);
    });

    for (const pct of [100, 125, 150]) {
      await page.evaluate((p) => setUiScale(p), pct);
      await sleep(80);
      const direct = await page.evaluate(`(function(){
        var host = document.getElementById('b128Host');
        var cases = [
          ['gtrAmCompact', ['x', 0, 2, 2, 1, 0], 30, { compactTip: true }],
          ['gtrAmFull', ['x', 0, 2, 2, 1, 0], 30, {}],
          ['pinScale108', ['x', 0, 2, 2, 2, 'x'], 24, { scale: 1.08 }],
          ['uke4', ['x', 0, 3, 'x'], 30, { compactTip: true }],
          ['highNfr', ['x', 0, 8, 10, 8, 0], 30, { compactTip: true }],
          ['barreOffShape', ['x', 0, 3, 3, 3, 'x'], 30, { barreOff: [3], compactTip: true }]
        ];
        var out = {};
        var fn = ${evalSvgMetrics};
        cases.forEach(function(c) {
          host.innerHTML = renderFingeringSVG(c[1], c[2], c[3]);
          var svg = host.querySelector('svg');
          out[c[0]] = fn(svg);
          out[c[0]].padLeftMatches = out[c[0]].stringXs.every(function(x, i){
            return i === 0 || Math.abs(x - out[c[0]].stringXs[0] - i * (out[c[0]].stringsCount === 4 ? 22 : 18)) < 0.01;
          });
        });
        return out;
      })()`);
      let allOk = true, summary = [];
      for (const [name, m] of Object.entries(direct)) {
        // Открытые струны кружков стоят ровно над линиями своих струн (openCxs ⊂ stringXs).
        const cxOnStrings = m.openCxs.every((cx) => m.stringXs.some((sx) => Math.abs(sx - cx) < 0.01));
        const ok = m.openCount > 0 && m.openCys.every((v) => v === 14) &&
          m.xCount >= 0 && m.xAttrYs.every((y) => y === '19') &&
          m.circleCentersMatchSvg14 && cxOnStrings &&
          m.clearanceNutUnits >= 4 && m.clearanceStringsUnits >= 6 &&
          m.topInsideViewBoxUnits >= 4 && m.xBoxDiffUnits < 3.5;
        if (!ok) allOk = false;
        summary.push(`${name}:{cy=${JSON.stringify(m.openCys)},nutGap=${m.clearanceNutUnits.toFixed(2)},vbTopGap=${m.topInsideViewBoxUnits.toFixed(2)},xBoxDiff=${m.xBoxDiffUnits.toFixed(2)}}`);
      }
      check(`${pct}% UI-scale: ○ стоит на y=14 у гитары/укулеле/позиционного Nfr/barreOff, в одной строке с ✕, без обрезки viewBox и касания порожка`,
        allOk, summary.join(' '));
    }

    // Перед тестами реальных поверхностей — стандартный масштаб 125% и песня с фиксированным хватом Am x,0,2,2,1,0.
    await page.evaluate(() => {
      setUiScale(125);
      starredFingerings.clear();
      startNewSongFromHome();
      const T = window.StruChordTracks, tid = T.state().mainTrackId;
      T.setActive(tid);
      T.setInstrument(tid, 'guitar');
      b39ChangeTuning('e-std');
      T.setActive(tid);
      if (document.getElementById('showFingers')) document.getElementById('showFingers').checked = true;
      globalKey = 'C'; keyMode = 'manual';
      sections.splice(0, sections.length, {
        id: 810, type: 'Verse', repeat: 1, key: 'C', timeSig: '4/4',
        squares: [{
          id: 811, repeat: 1, beats: 4, customBeats: 4,
          events: [{ chord: 'Am', span: 4, timeSig: null, fingering: 'x,0,2,2,1,0', fingeringTuning: tuningKeySuffix() }],
        }, {
          id: 812, repeat: 1, beats: 4, customBeats: 4,
          events: [{ chord: 'Am', span: 4, timeSig: null, fingering: 'x,0,2,2,1,0', fingeringTuning: tuningKeySuffix() }],
        }],
      });
      render();
    });
    await sleep(250);

    // (a) Главный тултип #fingering-tooltip
    await page.evaluate(() => {
      const w = document.querySelector('.chord-wrapper');
      w.scrollIntoView({ block: 'center', inline: 'center' });
      hideFingeringTooltip(false, true);
      showFingeringTooltip('Am', w, false);
    });
    await sleep(250);
    const mMain = await page.evaluate(measureRootExpr + '("fingering-tooltip")');
    check('#fingering-tooltip (главный тултип): ○ на y=14, ✕ на прежнем y=19, геометрия верная',
      !mMain.missing && !mMain.noSvg && mMain.openCount > 0 && mMain.openCys.every((v) => v === 14) &&
      mMain.xCount > 0 && mMain.xAttrYs.every((y) => y === '19') && mMain.clearanceNutUnits >= 4,
      JSON.stringify(mMain));

    // (b) Превью #preview-tooltip
    await page.evaluate(() => {
      showFingeringTooltip('Am', document.querySelector('.chord-wrapper'), true);
    });
    await sleep(250);
    const mPrev = await page.evaluate(measureRootExpr + '("preview-tooltip")');
    check('#preview-tooltip (превью «ПРЕВЬЮ»): ○ поднят на тот же уровень y=14, что и в главном тултипе',
      !mPrev.missing && !mPrev.noSvg && mPrev.openCount > 0 && mPrev.openCys.every((v) => v === 14) &&
      mPrev.xAttrYs.every((y) => y === '19') && mPrev.clearanceNutUnits >= 4 && mPrev.topInsideViewBoxUnits >= 4,
      JSON.stringify(mPrev));
    await page.evaluate(() => hideFingeringTooltip(true, true));

    // (c) Закреп #pinnedFingering (реальный pinFingeringFromTooltip)
    const pinOk = await page.evaluate(() => pinFingeringFromTooltip());
    await sleep(320);
    const mPin = await page.evaluate(measureRootExpr + '("pinnedFingering")');
    check('#pinnedFingering (закреп карточки): ○ на том же уровне y=14 (при своём scale:1.08 тоже)',
      pinOk === true && mPin.hostVisible && mPin.openCount > 0 && mPin.openCys.every((v) => v === 14) &&
      mPin.xAttrYs.every((y) => y === '19') && mPin.clearanceNutUnits >= 4,
      JSON.stringify(mPin));

    // (d) Карточка «Следующий» у закрепа #pinnedNext
    await page.evaluate(() => {
      renderPinnedNext({ secId: 810, squareId: 812, eventIndex: 0 });
    });
    await sleep(250);
    const mPinNext = await page.evaluate(measureRootExpr + '("pinnedNext")');
    check('#pinnedNext («Следующий» рядом с закрепом): ○ тоже на y=14',
      mPinNext.hostVisible && mPinNext.openCount > 0 && mPinNext.openCys.every((v) => v === 14) &&
      mPinNext.xAttrYs.every((y) => y === '19'),
      JSON.stringify(mPinNext));

    // (e) Лента — панели «Сейчас» (#tlNowFing) и «Дальше» (#tlNextFing) через реальный fillTimelinePanel
    await page.evaluate(() => {
      fillTimelinePanel('now', 'Am', { secId: 810, squareId: 811, eventIndex: 0 });
      fillTimelinePanel('next', 'Am', { secId: 810, squareId: 812, eventIndex: 0 });
    });
    await sleep(120);
    const mTlNow = await page.evaluate(measureRootExpr + '("tlNowFing")');
    const mTlNext = await page.evaluate(measureRootExpr + '("tlNextFing")');
    check('Лента (панели «Сейчас» и «Дальше» — #tlNowFing, #tlNextFing): ○ стоит на y=14',
      !mTlNow.noSvg && mTlNow.openCount > 0 && mTlNow.openCys.every((v) => v === 14) &&
      !mTlNext.noSvg && mTlNext.openCount > 0 && mTlNext.openCys.every((v) => v === 14),
      JSON.stringify({ now: mTlNow, next: mTlNext }));

    await page.evaluate(() => { if (typeof unpinFingering === 'function') unpinFingering(); });

    // (f) Укулеле — 4-струнный тултип и 4-струнный гриф с ✕ и ○ одновременно
    await page.evaluate(() => {
      const T = window.StruChordTracks, tid = T.state().mainTrackId;
      T.setActive(tid);
      T.setInstrument(tid, 'ukulele');
      b39ChangeTuning('high-g');
      T.setActive(tid);
      sections.splice(0, sections.length, {
        id: 820, type: 'Verse', repeat: 1, key: 'C', timeSig: '4/4',
        squares: [{ id: 821, repeat: 1, beats: 4, customBeats: 4,
          events: [{ chord: 'Am', span: 4, timeSig: null, fingering: '2,0,0,0', fingeringTuning: tuningKeySuffix() }] }],
      });
      render();
    });
    await sleep(250);
    await page.evaluate(() => {
      const w = document.querySelector('.chord-wrapper');
      hideFingeringTooltip(false, true);
      showFingeringTooltip('Am', w, false);
    });
    await sleep(250);
    const mUkeTip = await page.evaluate(measureRootExpr + '("fingering-tooltip")');
    check('Укулеле (4 струны) в главном тултипе: все ○ открытых струн стоят на y=14, viewBox компактный не обрезает',
      mUkeTip.stringsCount === 4 && mUkeTip.openCount >= 3 &&
      mUkeTip.openCys.every((v) => v === 14) && mUkeTip.topInsideViewBoxUnits >= 4 &&
      mUkeTip.clearanceNutUnits >= 4,
      JSON.stringify(mUkeTip));

    await page.evaluate(() => {
      document.getElementById('b128Host').innerHTML = renderFingeringSVG(['x', 0, 3, 'x'], 30, { compactTip: true });
    });
    const mUkeMixed = await page.evaluate(measureRootExpr + '("b128Host")');
    check('Укулеле 4 струны с одновременными ✕ (струны 0 и 3) и ○ (струна 1): ✕ остаётся на y=19, ○ на y=14 в уровне ✕',
      mUkeMixed.stringsCount === 4 && mUkeMixed.openCount === 1 &&
      mUkeMixed.openCys[0] === 14 && mUkeMixed.xCount === 2 &&
      mUkeMixed.xAttrYs.every((y) => y === '19') && mUkeMixed.xBoxDiffUnits < 3.5,
      JSON.stringify(mUkeMixed));

    // R6 #3: 390px — нет горизонтальной прокрутки на странице и в открытом тултипе.
    await page.setViewport({ width: 390, height: 844 });
    await sleep(250);
    await page.evaluate(() => {
      const w = document.querySelector('.chord-wrapper');
      if (w) showFingeringTooltip('Am', w, false);
    });
    await sleep(250);
    const mob = await page.evaluate(() => ({
      docOver: document.documentElement.scrollWidth > window.innerWidth + 1,
      bodyOver: document.body.scrollWidth > window.innerWidth + 1,
      docScrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    }));
    check('R6: на ширине 390px нет горизонтальной прокрутки документа и body', !mob.docOver && !mob.bodyOver, JSON.stringify(mob));

    // R6 #2: нет pageerror и console.error (кроме штатной ошибки регистрации SW по file://, как в release-check).
    await sleep(300);
    const realConsole = consoleErrors.filter((t) => !/sw\.js|ServiceWorker|serviceWorker|Failed to register/i.test(t));
    check('R6: 0 необработанных ошибок страницы (pageerror)', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
    check('R6: 0 ошибок в консоли (console.error), исключая известную ошибку SW по file://',
      realConsole.length === 0, realConsole.slice(0, 3).join(' | ') + (consoleErrors.length !== realConsole.length ? ` (отфильтрованы известные SW-on-file://: ${consoleErrors.length - realConsole.length})` : ''));
  } finally {
    await browser.close();
  }

  console.log(`\nИтого: ${passed} ok, ${failed} FAIL`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
