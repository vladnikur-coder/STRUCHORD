#!/usr/bin/env python3
# 0.978 · B-137: приглушение длительностей — у всех вставок.
#
# 0.977 приглушала штили/балки/флаги только сеточных блоков
# (гейт blockPadPx>0 без alignRight). По указанию владельца —
# у всех вставок:
# 1) Миниатюры: гейт снят. Логика вынесена из tabThumbSvgForCell в
#    общий помощник tabThumbDimSvgDurations(root) и вызывается
#    безусловно — блоки, ячейки в ряду с аккордами и Лента идут
#    одним вызовом tabThumbSvgForCell (27991) и теперь приглушаются
#    одинаково. Детект стал покластерным: системы стана (в редакторе
#    их несколько) выделяются по горизонталям с порогом от шага
#    струн; пороги ширин/высот — от толщины линии стана, чтобы
#    работало и в миниатюре (линия 1.5), и в редакторе при зуме.
#    Балка — path без кривых под нижней линией системы; флаг —
#    узкий кривой path там же; лига и пути внутри стана не трогаются.
# 2) Редактор: тот же помощник вызывается в renderFinished tabAtApi
#    (кроме GP-режима gpBars — импортированные бары не трогаем).
# 3) Цифровой стан (tabDigitsSvgMarkup) штилей/балок не рисует —
#    там приглушать нечего.
# Геометрия не меняется нигде — только атрибут opacity.
import io

HTML_PATH = 'STRUCHORD.html'
SW_PATH = 'sw.js'

src = io.open(HTML_PATH, encoding='utf-8').read()


def rep(old, new, name):
    global src
    n = src.count(old)
    assert n == 1, f'{name}: occurrences={n}'
    src = src.replace(old, new)
    print('ok', name)


# 1) Общий помощник после tabThumbBarlineCenters.
rep("""  groups.forEach((gr) => { gr.center = (gr.left + gr.right) / 2; });
  return groups;
}""",
    """  groups.forEach((gr) => { gr.center = (gr.left + gr.right) / 2; });
  return groups;
}

// 0.978: приглушение длительностей SVG пейлоада alphaTab (opacity 0.5).
// Штили — тонкие вертикальные rect, кроме тактовых черт (ровно от
// верха до низа своей системы) и синтетики 0.963; балки — path без
// кривых (прямоугольник/параллелограмм) целиком под нижней линией
// системы; флаги — узкие кривые path там же. В редакторе стан может
// идти несколькими системами: системы — кластеры горизонталей по Y
// (порог разрыва — от шага струн), пороги ширин/высот — от толщины
// линии стана, чтобы работало и в миниатюре, и в полном размере.
// Геометрию не трогает — только атрибут opacity. Работает и по клону
// миниатюры (tabThumbSvgForCell), и по живому хосту редактора.
function tabThumbDimSvgDurations(root) {
  if (!root || !root.querySelectorAll) return;
  try {
    const rectEls = Array.from(root.querySelectorAll('rect'));
    const geoms = rectEls.map((r) => ({
      el: r,
      x: parseFloat(r.getAttribute('x')), y: parseFloat(r.getAttribute('y')),
      w: parseFloat(r.getAttribute('width')), h: parseFloat(r.getAttribute('height')),
    }));
    const horiz = geoms.filter((g) => Number.isFinite(g.x) && Number.isFinite(g.y) && Number.isFinite(g.w) && Number.isFinite(g.h) && g.h > 0 && g.h <= 6 && g.w > g.h * 3);
    if (!horiz.length) return;
    const lineH = horiz.map((g) => g.h).sort((a, b) => a - b)[Math.floor(horiz.length / 2)] || 1.5;
    const lineYs = Array.from(new Set(horiz.map((g) => Math.round(g.y)))).sort((a, b) => a - b);
    let minDiff = Infinity;
    for (let i = 1; i < lineYs.length; i += 1) minDiff = Math.min(minDiff, lineYs[i] - lineYs[i - 1]);
    const gapThresh = Number.isFinite(minDiff) && minDiff > 0 ? minDiff * 2.5 : 40;
    const systems = [];
    lineYs.forEach((y) => {
      const last = systems[systems.length - 1];
      if (!last || y - last.lastY > gapThresh) systems.push({ top: y, lastY: y, bottom: y });
      else { last.lastY = y; last.bottom = y; }
    });
    systems.forEach((s) => {
      const hs = horiz.filter((g) => Math.round(g.y) === s.bottom);
      if (hs.length) s.bottom += Math.max(...hs.map((g) => g.h));
    });
    const valid = systems.filter((s) => s.bottom - s.top > lineH * 20);
    if (!valid.length) return;
    const isBarlineDim = (g) => valid.some((s) => Math.abs(g.y - s.top) <= 2 && Math.abs(g.y + g.h - s.bottom) <= 2);
    const stemMaxW = Math.max(3.5, lineH * 1.8);
    geoms.forEach((g) => {
      const cls = g.el.getAttribute && g.el.getAttribute('class') ? g.el.getAttribute('class') : '';
      if (cls.indexOf('tab-open-bar') >= 0) return;
      if (!Number.isFinite(g.x) || !Number.isFinite(g.y) || !Number.isFinite(g.w) || !Number.isFinite(g.h)) return;
      if (g.w <= 0 || g.w > stemMaxW || g.h < 12) return;
      if (isBarlineDim(g)) return;
      g.el.setAttribute('opacity', '0.5');
    });
    root.querySelectorAll('path').forEach((p) => {
      const d = p.getAttribute && p.getAttribute('d') ? p.getAttribute('d') : '';
      if (!d) return;
      let tyD = 0;
      const trm = (p.getAttribute('transform') || '').match(/translate\\(\\s*(-?[\\d.]+)(?:[\\s,]+(-?[\\d.]+))?/);
      if (trm) tyD = parseFloat(trm[2] || '0') || 0;
      const nums = d.match(/-?\\d*\\.?\\d+(?:e[-+]?\\d+)?/gi) || [];
      let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
      for (let i = 0; i + 1 < nums.length; i += 2) {
        const xv = parseFloat(nums[i]);
        const yv = parseFloat(nums[i + 1]) + tyD;
        if (Number.isFinite(xv)) { minX = Math.min(minX, xv); maxX = Math.max(maxX, xv); }
        if (Number.isFinite(yv)) { minY = Math.min(minY, yv); maxY = Math.max(maxY, yv); }
      }
      if (!Number.isFinite(minY) || !Number.isFinite(minX)) return;
      if (!valid.some((s) => s.bottom < minY - 2)) return;
      const widthD = maxX - minX;
      const heightD = maxY - minY;
      const curved = /[CcSsQqTtAa]/.test(d);
      const isBeam = !curved && heightD <= Math.max(14, lineH * 5.5) && widthD > heightD;
      const isFlag = curved && heightD >= Math.max(9, lineH * 5) && heightD <= Math.max(60, lineH * 40) && widthD < heightD * 2;
      if (!isBeam && !isFlag) return;
      if (valid.some((s) => minY >= s.top - 2 && maxY <= s.bottom + 2)) return;
      p.setAttribute('opacity', '0.5');
    });
  } catch (_) {}
}""",
    'dim-helper')

# 2) Миниатюры: гейт снят — помощник безусловно.
rep("""      // 0.977: длительности сеточного блока приглушены (непрозрачность
      // 50%): штили — тонкие вертикальные rect (тактические черты не
      // трогаем: те ровно на высоту стана от его верха; синтетику
      // 0.963 — тоже), балки и флаги — path целиком под нижней линией
      // стана (у балок собственный translate — учитываем сдвиг по Y).
      // Только блокам (bp>0 без alignRight): ячейка, Лента и редактор
      // идут прежним путём. Геометрия не меняется — только атрибут
      // opacity, ремапы 0.971/0.976 и кэш картинок не страдают.
      if (blockPadPx > 0 && !alignRight) {
        rects.forEach((r) => {
          const clsR = r.getAttribute && r.getAttribute('class') ? r.getAttribute('class') : '';
          if (clsR.indexOf('tab-open-bar') >= 0) return;
          const g = geom(r);
          if (!Number.isFinite(g.x) || !Number.isFinite(g.y) || !Number.isFinite(g.w) || !Number.isFinite(g.h)) return;
          if (g.w <= 0 || g.w > 3.5 || g.h < 12) return;
          if (Math.abs(g.y - staffTop) <= 2 && Math.abs(g.y + g.h - staffBottom) <= 2) return;
          r.setAttribute('opacity', '0.5');
        });
        clone.querySelectorAll('path').forEach((p) => {
          const d = p.getAttribute && p.getAttribute('d') ? p.getAttribute('d') : '';
          if (!d) return;
          let tyD = 0;
          const trm = (p.getAttribute('transform') || '').match(/translate\\(\\s*(-?[\\d.]+)(?:[\\s,]+(-?[\\d.]+))?/);
          if (trm) tyD = parseFloat(trm[2] || '0') || 0;
          const nums = d.match(/-?\\d*\\.?\\d+(?:e[-+]?\\d+)?/gi) || [];
          let minY = Infinity;
          for (let i = 1; i + 1 <= nums.length; i += 2) {
            const yv = parseFloat(nums[i]) + tyD;
            if (Number.isFinite(yv) && yv < minY) minY = yv;
          }
          if (Number.isFinite(minY) && minY > staffBottom + 2) p.setAttribute('opacity', '0.5');
        });
      }""",
    """      // 0.978: длительности приглушены (непрозрачность 50%) у всех
      // вставок — блоков, ячеек и Ленты (в 0.977 был гейт только на
      // блоки). Детект — в tabThumbDimSvgDurations; тот же помощник
      // работает в редакторе после рендера alphaTab.
      tabThumbDimSvgDurations(clone);""",
    'thumbs-ungated')

# 3) Редактор: тот же помощник после каждого рендера alphaTab.
rep("""        tabTechConsolidateHarmonics(host);""",
    """        tabTechConsolidateHarmonics(host);
        // 0.978: длительности приглушены и в редакторе (все вставки).
        tabThumbDimSvgDurations(host);""",
    'editor-renderfinished')

# 1b) По-svg обработка (редактор: svg на систему) + флаги-глифы текстом.
rep("""function tabThumbDimSvgDurations(root) {
  if (!root || !root.querySelectorAll) return;
  try {
    const rectEls = Array.from(root.querySelectorAll('rect'));""",
    """function tabThumbDimSvgDurations(root) {
  if (!root || !root.querySelectorAll) return;
  try {
    // Редактор держит по одному <svg> на систему со своей системой
    // координат — обрабатываем каждый svg отдельно (миниатюра — один).
    const svgs = [];
    if (root.tagName && String(root.tagName).toLowerCase() === 'svg') svgs.push(root);
    else root.querySelectorAll('svg').forEach((s) => svgs.push(s));
    if (!svgs.length) svgs.push(root);
    svgs.forEach((s) => { try { tabThumbDimOneSvgDurations(s); } catch (_) {} });
  } catch (_) {}
}

function tabThumbDimOneSvgDurations(svgRoot) {
  if (!svgRoot || !svgRoot.querySelectorAll) return;
  try {
    const rectEls = Array.from(svgRoot.querySelectorAll('rect'));""",
    'dim-per-svg')
rep("""    root.querySelectorAll('path').forEach((p) => {""",
    """    svgRoot.querySelectorAll('path').forEach((p) => {""",
    'dim-per-svg-paths')
rep("""      if (valid.some((s) => minY >= s.top - 2 && maxY <= s.bottom + 2)) return;
      p.setAttribute('opacity', '0.5');
    });
  } catch (_) {}
}""",
    """      if (valid.some((s) => minY >= s.top - 2 && maxY <= s.bottom + 2)) return;
      p.setAttribute('opacity', '0.5');
    });
    // Флаги в редакторе (ShowWithBeams) — SMuFL-глифы U+E240–U+E24F.
    svgRoot.querySelectorAll('text').forEach((t) => {
      const code = (String(t.textContent || '').trim()).codePointAt(0);
      if (code >= 0xe240 && code <= 0xe24f) t.setAttribute('opacity', '0.5');
    });
  } catch (_) {}
}""",
    'dim-flag-glyphs')

# 4) Версия 0.978.
rep("""<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.977</span>""",
    """<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.978</span>""",
    'version-html')

io.open(HTML_PATH, 'w', encoding='utf-8').write(src)
print('html written', len(src.encode('utf-8')))

sw = io.open(SW_PATH, encoding='utf-8').read()
assert sw.count("const CACHE_NAME = 'struchord-v977';") == 1, 'sw version occurrences'
sw = sw.replace("const CACHE_NAME = 'struchord-v977';", "const CACHE_NAME = 'struchord-v978';")
io.open(SW_PATH, 'w', encoding='utf-8').write(sw)
print('sw.js written')
