#!/usr/bin/env python3
"""0.1022: шов зацикливания таба — фикс ячеечной печати (полоса тут ни при чём).

Диагноз по скриншоту владельца 16.58 (после 0.1021): дефект тот же
пиксель в пиксель — две черты x179-181 и x186-188, разрыв линий
x182-185. Причина: повторяющиеся квадраты полоса Ленты НЕ склеивает
вовсе — meta каждой ячейки квадрата с repeat>1/repeatClose несёт
breakAfter=true, поэтому tabTimelineStripCanAppend отклоняет любую
следующую ячейку, прогоны получаются длиной 1 и ячейки уходят в
по-ячеечную печать (barRemap=null). Правка 0.1021 была только для
аффинной полосы и на этот шов не действует.

В по-ячеечной печати Ленты (feedEditor/natural, cropH>0):
- финальная тонкая черта стоит на месте толстого штриха (0.960) —
  на (thickW−thinW) левее конца линий стана, а линии стана
  заканчиваются на staffRight с отступом alphaTab от правого края
  svg. На стыке с соседней ячейкой — зазор между чертой слева и
  начальной чертой справа, линии оборваны.
- начальная черта справа стоит на barX, который отстоит от левой
  кромки viewBox на (barX − offsetLeft) — тоже вклад в разрыв.
Фикс только для Ленты (новый параметр tlEdge=natural из
tabThumbRenderPayload; сетка/редактор cropH=0 и tlEdge=0 не тронуты):
- сегменты линий стана у правого края удлиняются до ширины svg
  (guard <60 ед.), тонкая финальная черта ставится правым краем
  ровно на ширину svg;
- начальная черта (крайняя левая высокая черта у кромки) ставится
  ровно на левую кромку viewBox (offsetLeft), первые сегменты
  линий стана удлиняются влево до неё же.
Итог на швах по-ячеечных ячеек: одна черта вплотную через границу
ячеек и непрерывный стан — как внутри полосы. Полоса (0.1021) и
конец песни (songEnd) без изменений; синтетическая открывающая
черта рядов (leftBar) уже стоит на кромке — поиск начальной её
находит первой и ничего не двигает.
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


rep(
    "function tabThumbSvgForCell(svgEl, outFretList = '', offsetLeft = 0, serviceRight = 0, barRemap = null, firstBeatX0 = 0, songEnd = false, alignRight = false, leftBar = '', fitAspect = 0, blockPadPx = 0, thumbWPx = 0, cropH = 0) {",
    "function tabThumbSvgForCell(svgEl, outFretList = '', offsetLeft = 0, serviceRight = 0, barRemap = null, firstBeatX0 = 0, songEnd = false, alignRight = false, leftBar = '', fitAspect = 0, blockPadPx = 0, thumbWPx = 0, cropH = 0, tlEdge = 0) {",
    "signature",
)

rep(
    "const svg = tabThumbSvgForCell(svgEl, encodeURIComponent(JSON.stringify(outList)), offsetLeft, serviceRight, barRemap, firstBeatX0, !!(spec && spec.end), !!(spec && spec.cell), (spec && spec.rowL) || '', (Number(spec && spec.ar) || 0), Number(spec && spec.bp) || 0, width, cropH);",
    "const svg = tabThumbSvgForCell(svgEl, encodeURIComponent(JSON.stringify(outList)), offsetLeft, serviceRight, barRemap, firstBeatX0, !!(spec && spec.end), !!(spec && spec.cell), (spec && spec.rowL) || '', (Number(spec && spec.ar) || 0), Number(spec && spec.bp) || 0, width, cropH, natural ? 1 : 0);",
    "call-site",
)

rep(
    "      // 0.963: левая черта начала ряда у левого края viewBox — линии",
    """      // 0.1022: по-ячеечная печать Ленты (tlEdge, без ремапа полосы):
      // соседние ячейки стыкуются кромками, поэтому финальная тонкая
      // черта и линии стана — ровно на правую кромку svg, начальная
      // черта и первые сегменты линий — ровно на левую кромку
      // viewBox. Иначе на шве зацикливания (повторяющиеся квадраты
      // полосой не печатаются: breakAfter на каждой ячейке) видны
      // две черты с разрывом стана (16.58 владельца; 0.1021 чинил
      // только полосу). Сетка и редактор: tlEdge=0 — без изменений.
      if (Number(tlEdge) > 0 && !barRemap && Number.isFinite(staffTop) && Number.isFinite(staffBottom)) {
        const svgWTl = parseFloat(svgEl.getAttribute('width')) || 0;
        if (svgWTl > 0) {
          if (!songEnd && thin) {
            const dRightTl = svgWTl - staffRight;
            if (dRightTl > 0 && dRightTl < 60) {
              horiz.forEach((g) => {
                if (!g.el || Math.abs(g.x + g.w - staffRight) > 2) return;
                if (g.y < staffTop - 1 || g.y + g.h > staffBottom + 1) return;
                g.el.setAttribute('width', String(g.w + dRightTl));
              });
            }
            thin.el.setAttribute('x', String(svgWTl - thin.g.w));
          }
          const x0Tl = Math.max(0, Math.min(Number(offsetLeft) || 0, Math.max(0, svgWTl - 24)));
          let initBarTl = null;
          rects.forEach((r) => {
            if (r.getAttribute('transform') || r.getAttribute('stroke')) return;
            const g = geom(r);
            if (!Number.isFinite(g.x) || !Number.isFinite(g.w) || !Number.isFinite(g.h)) return;
            if (g.w <= 0 || g.w > 10 || g.h < staffSpan * 0.9) return;
            if (g.x < x0Tl - 10 || g.x > x0Tl + 45) return;
            if (!initBarTl || g.x < initBarTl.g.x) initBarTl = { el: r, g };
          });
          if (initBarTl && initBarTl.g.x > x0Tl) {
            const dLeftTl = initBarTl.g.x - x0Tl;
            initBarTl.el.setAttribute('x', String(x0Tl));
            horiz.forEach((g) => {
              if (!g.el || Math.abs(g.x - initBarTl.g.x) > 2) return;
              if (g.y < staffTop - 1 || g.y + g.h > staffBottom + 1) return;
              g.el.setAttribute('x', String(x0Tl));
              g.el.setAttribute('width', String(g.w + dLeftTl));
            });
          }
        }
      }
      // 0.963: левая черта начала ряда у левого края viewBox — линии""",
    "tl-edge-align",
)

rep("· ver 0.1021</span>", "· ver 0.1022</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1021';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1021';",
        "const CACHE_NAME = 'struchord-v1022';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1022 (per-cell timeline edge barlines flush)")
