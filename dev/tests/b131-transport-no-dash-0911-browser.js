// B-131: плашка «—» (#playbackPos) убрана из шапки транспорта, правое место кнопки «Лента» сохранено.
// Открывает реальный STRUCHORD.html по file:// в Chromium (без сервера, правило R6).
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const chromium = require('@sparticuz/chromium').default;
const puppeteer = require('puppeteer-core');

const ROOT = path.resolve(__dirname, '..', '..');
const htmlPath = path.join(ROOT, 'STRUCHORD.html');

let passed = 0;
let failed = 0;
const check = (label, ok, detail = '') => {
  if (ok) {
    passed++;
    console.log('   ok   ' + label);
  } else {
    failed++;
    console.error('   FAIL ' + label + (detail ? ' — ' + detail : ''));
  }
};

(async () => {
  process.env.AWS_EXECUTION_ENV ||= 'AWS_Lambda_nodejs22.x';
  const html = fs.readFileSync(htmlPath, 'utf8');

  // 1. Чистота кода: мёртвой плашки и её функции обновления нигде не осталось.
  check('элемент #playbackPos удалён из разметки и кода', !html.includes('id="playbackPos"'));
  check('CSS-класс .playback-position убран из стилей приложения', !/\.playback-position\s*\{/.test(html));
  check('функция updatePlaybackPosition удалена вместе со своими вызовами', !/function\s+updatePlaybackPosition\s*\(/.test(html) && !/\bupdatePlaybackPosition\s*\(/.test(html));
  check('шаг боя/перебора не делает лишнюю запись плашки в плеере', !html.includes("getElementById('playbackPos')"));
  check('у «Ленты» свой прижим вправо, а на мобильных обнуление сохранено',
    html.includes('.transport-bar > #btnModeToggle {\n  margin-left: auto;\n}') &&
    html.includes('.transport-bar > #btnModeToggle {\n    margin-left: 0;\n  }'));

  const browser = await puppeteer.launch({
    args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage'],
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || await chromium.executablePath(),
    headless: 'shell',
    defaultViewport: { width: 1280, height: 900 },
    env: {
      ...process.env,
      LD_LIBRARY_PATH: ['/tmp/al2023/lib', '/tmp/libs/al2023/lib', process.env.LD_LIBRARY_PATH]
        .filter(Boolean).join(':'),
    },
  });
  try {
    const page = await browser.newPage();
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

    await page.goto(pathToFileURL(htmlPath).href + '?b131-test=' + Date.now(), { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => typeof window.startNewSongFromHome === 'function' && typeof window.stopPlayback === 'function', { timeout: 15000 });
    check('приложение открывается по file:// без ошибок страницы', pageErrors.length === 0, pageErrors.join(' | '));

    // Входим в редактор с новой песней.
    await page.evaluate(() => window.startNewSongFromHome());
    await page.waitForFunction(() => !document.documentElement.classList.contains('is-home-screen'), { timeout: 10000 });

    for (const w of [1440, 1280, 1024]) {
      await page.setViewport({ width: w, height: 900 });
      await new Promise((r) => setTimeout(r, 200));
      const m = await page.evaluate(() => {
        const r = (el) => { const b = el.getBoundingClientRect(); return { x: b.x, right: b.right, w: b.width }; };
        const tb = document.querySelector('.transport-bar');
        const bpm = document.getElementById('bpmInput');
        const mode = document.getElementById('btnModeToggle');
        return {
          posEl: !!document.getElementById('playbackPos'),
          posClass: !!document.querySelector('.playback-position'),
          dashText: [...document.querySelectorAll('.transport-bar *')].some((el) => el.children.length === 0 && el.textContent.trim() === '—'),
          tbRight: r(tb).right,
          bpmRight: r(bpm).right,
          modeRight: r(mode).right,
          modeDisplay: getComputedStyle(mode).display,
          hOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        };
      });
      check(`${w}px: плашки и одиночного «—» в транспорте нет`, !m.posEl && !m.posClass && !m.dashText);
      check(`${w}px: «Лента» видна и не прилипла к BPM (остался разрыв справа от поля темпа)`,
        m.modeDisplay !== 'none' && m.modeRight > m.bpmRight + 150,
        `mode.right=${m.modeRight}, bpm.right=${m.bpmRight}`);
      check(`${w}px: «Лента» осталась у правого края панели транспорта (как до удаления плашки)`,
        m.tbRight - m.modeRight >= 70 && m.tbRight - m.modeRight <= 110,
        `отступ от правого края панели до «Ленты» = ${Math.round(m.tbRight - m.modeRight)} px`);
      check(`${w}px: горизонтальной прокрутки нет`, !m.hOverflow);
    }

    // Мобильный размер 390 px — свёрнутый и развёрнутый транспорт.
    await page.setViewport({ width: 390, height: 900 });
    await new Promise((r) => setTimeout(r, 200));
    const mobCollapsed = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      modeShown: getComputedStyle(document.getElementById('btnModeToggle')).display !== 'none',
      posExists: !!document.getElementById('playbackPos'),
    }));
    check('390px (свёрнутый транспорт): плашки нет, «Лента» в свёрнутом виде скрыта как прежде, горизонтального скролла нет',
      !mobCollapsed.posExists && !mobCollapsed.modeShown && !mobCollapsed.overflow);

    await page.evaluate(() => document.querySelector('.transport-bar').classList.add('is-mobile-expanded'));
    await new Promise((r) => setTimeout(r, 200));
    const mobExpanded = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      modeMl: getComputedStyle(document.getElementById('btnModeToggle')).marginLeft,
      modeVisible: getComputedStyle(document.getElementById('btnModeToggle')).display !== 'none',
    }));
    check('390px (развёрнутый транспорт): у «Ленты» margin-left = 0 (без прыжка вправо), горизонтального скролла нет',
      mobExpanded.modeVisible && mobExpanded.modeMl === '0px' && !mobExpanded.overflow,
      `margin-left = ${mobExpanded.modeMl}`);

    // Запуск и остановка воспроизведения — без плашки и без ошибок, подсветка ритма гаснет при остановке.
    await page.setViewport({ width: 1280, height: 900 });
    const playState = await page.evaluate(() => {
      try { window.playAll(); } catch (e) { return { err: String(e) }; }
      return { playing: playbackState.isPlaying };
    });
    check('воспроизведение запускается без ошибок после удаления плашки', !playState.err, playState.err || '');
    await new Promise((r) => setTimeout(r, 600));
    const stopState = await page.evaluate(() => {
      try { window.stopPlayback(); } catch (e) { return { err: String(e) }; }
      return {
        playing: playbackState.isPlaying,
        posExists: !!document.getElementById('playbackPos'),
        liveSec: typeof livePlayingSectionId !== 'undefined' ? livePlayingSectionId : null,
      };
    });
    check('остановка воспроизведения проходит штатно, подсветка ритма сброшена, плашка не воскресает',
      !stopState.err && !stopState.playing && !stopState.posExists && stopState.liveSec === null,
      JSON.stringify(stopState));

    check('в консоли браузера нет ошибок за весь сценарий', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
    check('ошибок страницы (pageerror) за весь сценарий нет', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  } finally {
    await browser.close();
  }

  console.log(`\nB-131 transport: ${passed} ok, ${failed} FAIL`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error('ОШИБКА теста B-131:', e && e.stack ? e.stack : e);
  process.exit(1);
});
