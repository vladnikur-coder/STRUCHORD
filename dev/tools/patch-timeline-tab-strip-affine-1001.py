#!/usr/bin/env python3
"""0.1001: полоса Ленты — естественная раскладка alphaTab внутри такта.

Замечание владельца по 0.1000: расстановка нот по времени (barRemap.timeX)
— ошибка; в Ленте нужна естественная раскладка alphaTab, как у одиночного
блока («Шамиля - Зима») и в редакторе. Прошлые формулировки про перенос
нот это не отменяют.

1. Полосе — аффинный ремап по тактам (tabThumbStripAffineRemap):
   контрольные точки только на границах тактов (slotLeft/slotWidth
   tabThumbBarRemap); внутри такта одно линейное преобразование
   «естественная ширина такта -> ширина слота». Черты ровно на границах
   ячеек/тактов Ленты; ноты, штили, флажки, точки и балки едут одним
   преобразованием такта — раскладка внутри такта естественная.
2. Умный курсор остаётся: точки — якоря нот после той же подгонки.
3. Курсор на стыке ячеек не прыгает к черте: концы среза берутся
   интерполяцией общей функции полосы между последней нотой такта и
   первой нотой следующего (tabThumbApplyStripSlice).

Сплошной стан и одна черта на стыке сохранены; линейки счёта нет;
сетка, редактор и одиночные табы («Зима») не затронуты; переключатель
0.1000 не меняется (шаг 2 — по-прежнему только после приёмки).
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / "STRUCHORD.html"
SW = ROOT / "sw.js"

html = HTML.read_text(encoding="utf-8")


def rep(old, new, label):
    global html
    n = html.count(old)
    assert n == 1, f"{label}: count={n}"
    html = html.replace(old, new, 1)


# ------------------------------------------------- payload: affine remap
rep(
    """  if (natural && spec && spec.strip && !barRemap) {
    barRemap = tabThumbBarRemap(anchors, offB, Number(spec.b) || 0, spanB);
  }""",
    """  if (natural && spec && spec.strip && !barRemap) {
    barRemap = tabThumbBarRemap(anchors, offB, Number(spec.b) || 0, spanB);
  }
  // 0.1001: полосе Ленты — аффинный ремап по тактам, НЕ timeX: внутри
  // такта естественная раскладка alphaTab одним линейным
  // преобразованием до границ слота (см. tabThumbStripAffineRemap).
  if (natural && spec && spec.strip && barRemap) {
    barRemap = tabThumbStripAffineRemap(barRemap);
  }""",
    "payload-affine",
)

# ------------------------------------------------ affine helper + header
rep(
    """// 0.1000 (шаг 1, полоса Ленты): таймлайн полосы после тактового ремапа.
// Координаты x — в пространстве viewBox всей полосы (offB + слоты
// ремапа), start/end — в визуальных долях от начала полосы; нарезка
// по ячейкам — в tabThumbApplyStripSlice. Тактовые черты стоят на
// границах слотов ремапа (slotLeft), ноты едут по функции времени.
function tabThumbStripTimeline(anchors, offsetLeft, spanB, spec, svgEl, barRemap) {
  if (!barRemap || !Array.isArray(barRemap.bars) || !barRemap.bars.length || typeof barRemap.timeX !== 'function') return null;""",
    """// 0.1001: полосе Ленты — аффинный ремап по тактам вместо timeX.
// Контрольные точки — только границы тактов (segs из tabThumbBarRemap:
// «естественная позиция черты -> граница слота»); внутри такта одно
// линейное преобразование. Естественная раскладка нот alphaTab
// сохраняется, как у одиночного блока и в редакторе: штили, флажки,
// точки и частичные балки едут вместе со своим тактом.
function tabThumbStripAffineRemap(barRemap) {
  if (!barRemap || !Array.isArray(barRemap.segs) || !barRemap.segs.length) return barRemap;
  const ctrl = [];
  barRemap.segs.forEach((s) => ctrl.push([s.from, s.tFrom]));
  const lastSeg = barRemap.segs[barRemap.segs.length - 1];
  ctrl.push([lastSeg.to, lastSeg.tTo]);
  const spanT = lastSeg.tTo;
  function apply(x) {
    if (!Number.isFinite(x)) return x;
    if (ctrl.length < 2) return x;
    if (x <= ctrl[0][0]) {
      const x0 = ctrl[0][0], y0 = ctrl[0][1], x1 = ctrl[1][0], y1 = ctrl[1][1];
      return y0 + ((x - x0) / Math.max(1e-9, x1 - x0)) * (y1 - y0);
    }
    for (let k = 0; k + 1 < ctrl.length; k++) {
      if (x < ctrl[k + 1][0]) {
        const x0 = ctrl[k][0], y0 = ctrl[k][1], x1 = ctrl[k + 1][0], y1 = ctrl[k + 1][1];
        const y = y0 + ((x - x0) / Math.max(1e-9, x1 - x0)) * (y1 - y0);
        return y > spanT ? spanT : y;
      }
    }
    return spanT;
  }
  return Object.assign({}, barRemap, { apply, affine: true });
}

// 0.1000 (шаг 1, полоса Ленты): таймлайн полосы после тактового ремапа.
// Координаты x — в пространстве viewBox всей полосы (offB + слоты
// ремапа), start/end — в визуальных долях от начала полосы; нарезка
// по ячейкам — в tabThumbApplyStripSlice. Тактовые черты стоят на
// границах слотов ремапа (slotLeft); точки курсора — якоря нот после
// аффинной подгонки такта (0.1001), не по функции времени.
function tabThumbStripTimeline(anchors, offsetLeft, spanB, spec, svgEl, barRemap) {
  if (!barRemap || !Array.isArray(barRemap.bars) || !barRemap.bars.length
      || (typeof barRemap.apply !== 'function' && typeof barRemap.timeX !== 'function')) return null;""",
    "affine-helper",
)

# --------------------------------------------------- strip points: affine
rep(
    """  const points = list.map((a) => ({ start: a.start * ratio, x: off + barRemap.timeX(a.start) }));
  if (!points.length || points[0].start > 1e-7) points.unshift({ start: 0, x: off + barRemap.timeX(0) });""",
    """  // 0.1001: точки курсора — сами ноты после аффинной подгонки такта
  // (onX едет тем же преобразованием, что и картинка), а не timeX.
  const anchorXAt = (a) => (Number.isFinite(a.onX) ? a.onX : (Number.isFinite(a.x0) ? a.x0 : off));
  const points = list.map((a) => {
    const ax = anchorXAt(a);
    const lx = typeof barRemap.apply === 'function' ? barRemap.apply(ax - off) : barRemap.timeX(a.start);
    return { start: a.start * ratio, x: off + lx };
  });
  if (!points.length || points[0].start > 1e-7) {
    points.unshift({ start: 0, x: points.length ? points[0].x : off });
  }""",
    "strip-points",
)

# --------------------------------------------- slice points: smooth seam
rep(
    """  const points = (timeline.points || [])
    .filter((p) => p && p.start >= visStart - 1e-7 && p.start < visEnd - 1e-7)
    .map((p) => ({ start: Math.round((p.start - visStart) * 1e6) / 1e6, x: p.x }));
  if (!points.length || points[0].start > 1e-7) {
    points.unshift({ start: 0, x: points.length ? points[0].x : sliceX });
  }
  const rightX = sliceX + sliceW;
  const lastPoint = points[points.length - 1];
  if (lastPoint && lastPoint.start > visBeats - 1e-7) lastPoint.x = rightX;
  else points.push({ start: visBeats, x: rightX });""",
    """  // 0.1001: точки курсора среза — из общей функции полосы (ноты после
  // аффинной подгонки). Концы среза берём интерполяцией между последней
  // нотой предыдущего такта и первой нотой следующего: курсор плавно
  // переходит границу ячейки, а не идёт в конце такта к черте и не
  // стартует от первой ноты со скачком.
  const globalPoints = (timeline.points || [])
    .filter((p) => p && Number.isFinite(p.start) && Number.isFinite(p.x))
    .slice()
    .sort((a, b) => a.start - b.start || a.x - b.x);
  const xAtVis = (t) => {
    if (!globalPoints.length) return sliceX;
    if (t <= globalPoints[0].start) return globalPoints[0].x;
    const lastG = globalPoints[globalPoints.length - 1];
    if (t >= lastG.start) return lastG.x;
    for (let i = 0; i + 1 < globalPoints.length; i++) {
      const a = globalPoints[i], b = globalPoints[i + 1];
      if (t >= a.start && t <= b.start && b.start > a.start) {
        return a.x + (b.x - a.x) * ((t - a.start) / (b.start - a.start));
      }
    }
    return lastG.x;
  };
  const points = globalPoints
    .filter((p) => p.start >= visStart - 1e-7 && p.start < visEnd - 1e-7)
    .map((p) => ({ start: Math.round((p.start - visStart) * 1e6) / 1e6, x: p.x }));
  if (!points.length || points[0].start > 1e-7) {
    points.unshift({ start: 0, x: xAtVis(visStart) });
  } else {
    points[0].start = 0;
    points[0].x = xAtVis(visStart);
  }
  const endPointX = xAtVis(visEnd);
  const lastPoint = points[points.length - 1];
  if (lastPoint && lastPoint.start > visBeats - 1e-7) {
    lastPoint.start = visBeats;
    lastPoint.x = endPointX;
  } else {
    points.push({ start: visBeats, x: endPointX });
  }""",
    "slice-points",
)

# ------------------------------------------- cursor clamp: strip seam
rep(
    """  const tabCursorX = Math.max(0, Math.min(geometry.width, tabTimelineXAt(geometry, beat)));""",
    """  // 0.1001: у полосы курсор на стыке ячеек идёт от последней ноты такта
  // к первой ноте следующего — точка за правым краем среза не зажимается
  // к черте, иначе глобальный бегунок прыгает на величину отступа d.
  const cursorLimitX = geometry.data && geometry.data.strip ? Number.POSITIVE_INFINITY : geometry.width;
  const tabCursorX = Math.max(0, Math.min(cursorLimitX, tabTimelineXAt(geometry, beat)));""",
    "cursor-clamp",
)

# ------------------------------------------------------------------ version
rep("· ver 0.1000</span>", "· ver 0.1001</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1000';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1000';",
        "const CACHE_NAME = 'struchord-v1001';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1001 (strip: natural layout per-bar affine, smooth cursor seam)")
