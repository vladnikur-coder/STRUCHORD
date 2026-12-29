#!/usr/bin/env python3
"""0.1019: дуга лиги над станом Ленты не пропадает (фикс 0.1018 по макету).

Владелец повторно прислал макет (16.20, 2316x622) и указал: в варианте
0.1018 пропала верхняя лига. Замер нового макета (s=29.2px):
- ячейка 155..330, стан 168..315: поле сверху 13px=0.45s, снизу 15px=0.51s
  (тама же позиция, что 0.1018 дал — 0.5s);
- дуга лиги над «12—(12)»: x 2011..2163, пик y130: 1.30s выше верхней
  линии и 0.86s ВЫШЕ верха ячейки (155) — в макете она рисуется над
  рядом, в полосе заголовка секции; цвет #1e1e2e, толщина ~3px у пика.
0.1018 срезал дугу обрезкой верха viewBox (vbY=staffTop-0.5s: всё выше
0.5s над линией вне окна SVG). Правильный приём по макету — не резать,
а сдвигать: viewBox как в 0.1017 (низ cropH, верх 0, дуга в окне),
вставка Ленты сдвигается вверх на (staffTop - 0.5s) единиц svg
атрибут applyTimelineTabStaffShift ставит inline top по фактической
ширине печати; clip-path ячейки разрешает рисование вверх на 6rem
(дуга над рядом видна, курсор/подсветка не страдают: треугольник
курсора сидит у верха ячейки, подсветка зажимается в top>=0).
Сдвиг в px считается при печати (масштаб y при зуме не меняется —
растяжение только по x), вызовы — из Apply и среза полосы.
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


# --------------------------------------------------------- rename outer var
rep(
    """  // 0.1018: обрезка верха viewBox под стан (Ленте, cropH задан): alphaTab
  // рисует над станом поле под дуги лиг/номера, и миниатюра уезжала вниз
  // (по макету владельца стан стоит внутри ряда с малым полем сверху).
  let viewBoxTopY = 0;""",
    """  // 0.1018/0.1019: сдвиг вставки Ленты вверх под стан (cropH задан):
  // alphaTab рисует над станом поле под дуги лиг/номера, и миниатюра
  // уезжала вниз (по макету владельца стан стоит внутри ряда с малым
  // полем сверху). Режем НЕ viewBox (0.1018 так срезал саму дугу —
  // владелец указал на её пропажу): сдвиг считает applyTimelineTabStaffShift
  // по атрибуту data-tab-staff-shift ниже.
  let staffShiftY = 0;""",
    "outer-var",
)
rep(
    "        if (Number.isFinite(y0Top) && y0Top > 0) viewBoxTopY = y0Top;",
    "        if (Number.isFinite(y0Top) && y0Top > 0) staffShiftY = y0Top;",
    "shift-assign",
)

# ------------------------------------------------------ viewBox full, attr set
rep(
    """  // 0.1005: миниатюрам Ленты высота viewBox обрезана под низ содержимого.
  // 0.1018: и под верх стана (viewBoxTopY из блока выше) — суммарная
  // высота обрезанного окна от vbY до hCrop, x-геометрия не тронута.
  const hCrop = (Number(cropH) > 0 && Number(cropH) < h) ? Number(cropH) : h;
  const vbY = (Number(cropH) > 0 && viewBoxTopY > 0 && viewBoxTopY < hCrop) ? viewBoxTopY : 0;
  const fmtVb = (v) => String(Math.round(Number(v) * 100) / 100);
  clone.setAttribute('viewBox', `${x0} ${fmtVb(vbY)} ${Math.max(1, w - x0 + viewBoxExtraW)} ${fmtVb(Math.max(1, hCrop - vbY))}`);""",
    """  // 0.1005: миниатюрам Ленты высота viewBox обрезана под низ содержимого.
  // 0.1019: верх viewBox НЕ режем (0.1018 резал — пропадала дуга лиги
  // над станом): поле верха уезжает сдвигом вставки вверх на
  // staffShiftY единиц svg (атрибут ниже читает applyTimelineTabStaffShift).
  const hCrop = (Number(cropH) > 0 && Number(cropH) < h) ? Number(cropH) : h;
  clone.setAttribute('viewBox', `${x0} 0 ${Math.max(1, w - x0 + viewBoxExtraW)} ${hCrop}`);
  if (Number(cropH) > 0 && staffShiftY > 0) {
    clone.setAttribute('data-tab-staff-shift', String(Math.round(staffShiftY * 100) / 100));
  }""",
    "vb-full-attr",
)

# ------------------------------------------------------------ clip allows up
rep(
    """.tl-cell.tl-cell--tab.tl-tab-gp,
.tl-cell.tl-cell--tab.tl-tab-gp .tab-insert--lenta {
  clip-path: inset(0 0 -6rem 0);
}""",
    """/* 0.1019: обрезка сверху тоже разрешена (-6rem): сдвинутая вверх
   вставка рисует дугу лиги над верхней струной в полосе заголовка
   секции (по макету владельца пик дуги — выше верха ячейки).
   Курсор/подсветка от этого не страдают: треугольник курсора сидит
   у верха ячейки (top:0), подсветка зажимается в top>=0 в JS. */
.tl-cell.tl-cell--tab.tl-tab-gp,
.tl-cell.tl-cell--tab.tl-tab-gp .tab-insert--lenta {
  clip-path: inset(-6rem 0 -6rem 0);
}""",
    "clip-top",
)

# ------------------------------------------------------- shift applier + calls
rep(
    """function tabThumbApply(el, payload) {""",
    """// 0.1019: сдвиг вставки Ленты вверх на поле верха стана (единицы svg —
// в data-tab-staff-shift картинки, ставит tabThumbSvgForCell): стан
// встаёт в ряд с малым полем, а дуга лиги над ним остаётся в окне SVG
// и рисуется над ячейкой (clip-path разрешает вверх, см. CSS).
// Сдвиг в px — при печати: масштаб по y при зуме не меняется
// (растяжение только по x), поэтому перестановка при зуме не нужна.
function applyTimelineTabStaffShift(cell) {
  if (!cell || !cell.querySelector) return;
  const insert = cell.querySelector('.tab-insert');
  const svg = cell.querySelector('.tab-thumb svg');
  if (!insert || !svg || !insert.style) return;
  const shiftUnits = Number(svg.getAttribute('data-tab-staff-shift')) || 0;
  if (!(shiftUnits > 0)) { insert.style.top = ''; return; }
  const parts = (svg.getAttribute('viewBox') || '').trim().split(/\\s+/).map(Number);
  const rect = svg.getBoundingClientRect ? svg.getBoundingClientRect() : null;
  const dispW = rect && rect.width ? rect.width : 0;
  if (!(dispW > 0) || !(parts[2] > 0)) return;
  insert.style.top = (-shiftUnits * (dispW / parts[2])) + 'px';
}

function tabThumbApply(el, payload) {""",
    "shift-fn",
)
rep(
    """  try { if (typeof tabThumbStretchAfterPrint === 'function') tabThumbStretchAfterPrint(el); } catch (_) {}
  const visStart = Number(item.visStart) || 0;""",
    """  try { if (typeof tabThumbStretchAfterPrint === 'function') tabThumbStretchAfterPrint(el); } catch (_) {}
  try { applyTimelineTabStaffShift(tlCell); } catch (_) {}
  const visStart = Number(item.visStart) || 0;""",
    "shift-call-slice",
)
rep(
    """  // 0.938: клетке Ленты отдаём позиции тактовых черт — общая линейка
  // переставит «1» и свою черту ровно на черту стана.
  const tlCell = el.closest ? el.closest('.tl-cell--tab') : null;
  if (tlCell && payload.timeline) {""",
    """  // 0.938: клетке Ленты отдаём позиции тактовых черт — общая линейка
  // переставит «1» и свою черту ровно на черту стана.
  const tlCell = el.closest ? el.closest('.tl-cell--tab') : null;
  try { applyTimelineTabStaffShift(tlCell); } catch (_) {}
  if (tlCell && payload.timeline) {""",
    "shift-call-apply",
)

# ------------------------------------------------------------------ version
rep("· ver 0.1018</span>", "· ver 0.1019</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1018';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1018';",
        "const CACHE_NAME = 'struchord-v1019';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1019 (staff shift instead of vb crop; arc preserved)")
