#!/usr/bin/env python3
"""0.1018: стан Ленты — внутри ряда, как на макете владельца (15.58).

Сверка фактического скриншота владельца (16.07) с макетом (15.58),
нормировка по шагу струн s:
- поле сверху: макет 11px = 0.42s (ячейка 129..282, стан 140..270);
  приложение 44px = 1.34s (ячейка 211..406, стан 255..420);
- нижняя линия стана: макет на 12px (0.46s) ВЫШЕ низа ряда, приложение —
  на 14px НИЖЕ низа ряда (420 против 406);
- черта границы секции ниже стана: макет 12px до низа ряда, приложение 0
  (обрывается на нижней линии стана).
Цвета/пропорции совпадают и так (линии #4a4a59, цифры 0.79s×2.87s,
балки #c2c1bf, внутренние черты 0.12s) — расхождение только в
вертикальном положении стана: alphaTab рисует верхнее поле под дуги
лиг (пик дуги в приложении на 1.28s выше верхней линии), и миниатюра
Ленты показывала его целиком, уезжая вниз за пределы ряда.

Фикс: миниатюрам Ленты (cropH задан — только они: natural=feedEditor)
верх viewBox обрезается симметрично низу 0.1005: vbY = staffTop −
0.5×шаг струн. Стан встаёт в ряд с полем 0.5s (макет 0.42s), черта
секции видна ниже стана до низа ряда, флажки свисают на ту же величину
меньше. Дуга лиги над верхней струной при этом уходит выше верха
ячейки и срезается её clip-path (в макете дуги над станом тоже нет).
Метаданные Ленты (caller + срез полосы) несут ту же обрезанную
геометрию (y/h), геометрия подсветки переводит высоты по полному
диапазону viewBox (parts[1]..parts[1]+parts[3]) — раньше там стояли
0..parts[3], что было верно только при vbY=0. Сетка и редактор не
тронуты (cropH у них 0).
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


# ------------------------------------------------- outer var for vb top crop
rep(
    """  // 0.963: доп. ширина viewBox при расширении под аспект бокса (см. ниже).
  let viewBoxExtraW = 0;""",
    """  // 0.963: доп. ширина viewBox при расширении под аспект бокса (см. ниже).
  let viewBoxExtraW = 0;
  // 0.1018: обрезка верха viewBox под стан (Ленте, cropH задан): alphaTab
  // рисует над станом поле под дуги лиг/номера, и миниатюра уезжала вниз
  // (по макету владельца стан стоит внутри ряда с малым полем сверху).
  let viewBoxTopY = 0;""",
    "outer-vby",
)

# ------------------------------------------------------- compute vb top inside
rep(
    "    const staffSpan = staffBottom - staffTop;",
    """    const staffSpan = staffBottom - staffTop;
    // 0.1018: Ленте верх viewBox режем под стан с полем 0.5 шага струн
    // (макет владельца: 0.42 шага от верха ряда до верхней линии) —
    // симметрично нижней обрезке 0.1005. Шаг — span/(число струн−1) по
    // тем же рядам у правого края; меньше 3 рядов — не режем (не стан).
    if (Number(cropH) > 0 && Number.isFinite(staffTop) && Number.isFinite(staffSpan) && staffSpan > 8) {
      const lineYs = new Set();
      horiz.forEach((g) => {
        if (Math.abs(g.x + g.w - staffRight) > 2) return;
        lineYs.add(Math.round(g.y * 2) / 2);
      });
      if (lineYs.size >= 3) {
        const marginTop = (staffSpan / (lineYs.size - 1)) * 0.5;
        const y0Top = staffTop - marginTop;
        if (Number.isFinite(y0Top) && y0Top > 0) viewBoxTopY = y0Top;
      }
    }""",
    "vby-compute",
)

# ------------------------------------------------------------ apply in viewBox
rep(
    """  // 0.1005: миниатюрам Ленты высота viewBox обрезана под низ содержимого.
  const hCrop = (Number(cropH) > 0 && Number(cropH) < h) ? Number(cropH) : h;
  clone.setAttribute('viewBox', `${x0} 0 ${Math.max(1, w - x0 + viewBoxExtraW)} ${hCrop}`);""",
    """  // 0.1005: миниатюрам Ленты высота viewBox обрезана под низ содержимого.
  // 0.1018: и под верх стана (viewBoxTopY из блока выше) — суммарная
  // высота обрезанного окна от vbY до hCrop, x-геометрия не тронута.
  const hCrop = (Number(cropH) > 0 && Number(cropH) < h) ? Number(cropH) : h;
  const vbY = (Number(cropH) > 0 && viewBoxTopY > 0 && viewBoxTopY < hCrop) ? viewBoxTopY : 0;
  const fmtVb = (v) => String(Math.round(Number(v) * 100) / 100);
  clone.setAttribute('viewBox', `${x0} ${fmtVb(vbY)} ${Math.max(1, w - x0 + viewBoxExtraW)} ${fmtVb(Math.max(1, hCrop - vbY))}`);""",
    "vby-apply",
)

# ------------------------------------------- caller metadata: carry y/h cropped
rep(
    """  if (cropH > 0 && horizontalData && horizontalData.timeline && horizontalData.timeline.viewBox) horizontalData.timeline.viewBox.h = cropH;""",
    """  if (cropH > 0 && horizontalData && horizontalData.timeline && horizontalData.timeline.viewBox) {
    // 0.1018: в метаданные Ленты — обрезанная геометрия из DOM-viewBox
    // (низ 0.1005 + верх 0.1018), чтобы срезы полосы делили тот же crop.
    const vbMatch = String(svg).match(/viewBox="([-\\d.]+)\\s+([-\\d.]+)\\s+([-\\d.]+)\\s+([-\\d.]+)"/);
    if (vbMatch) {
      horizontalData.timeline.viewBox.y = Number(vbMatch[2]) || 0;
      horizontalData.timeline.viewBox.h = Number(vbMatch[4]) || cropH;
    } else {
      horizontalData.timeline.viewBox.h = cropH;
    }
  }""",
    "caller-meta",
)

# ------------------------------------------------ strip slice carries vbY
rep(
    """  const vbH = Number(timeline.viewBox && timeline.viewBox.h) > 0 ? Number(timeline.viewBox.h) : 100;
  const vbX = Number(timeline.viewBox && timeline.viewBox.x) || 0;""",
    """  const vbH = Number(timeline.viewBox && timeline.viewBox.h) > 0 ? Number(timeline.viewBox.h) : 100;
  // 0.1018: срез наследует обрезанный верх полосы, иначе обрезка терялась.
  const vbY = Number(timeline.viewBox && timeline.viewBox.y) || 0;
  const vbX = Number(timeline.viewBox && timeline.viewBox.x) || 0;""",
    "slice-vby",
)
rep(
    """  svg = svg.replace(/viewBox="[^"]*"/, `viewBox="${sliceX} 0 ${sliceW} ${vbH}"`);""",
    """  svg = svg.replace(/viewBox="[^"]*"/, `viewBox="${sliceX} ${vbY} ${sliceW} ${vbH}"`);""",
    "slice-vb-attr",
)
rep(
    "    viewBox: { x: sliceX, y: 0, w: sliceW, h: vbH },",
    "    viewBox: { x: sliceX, y: vbY, w: sliceW, h: vbH },",
    "slice-meta-y",
)

# ------------------------------------------- geometry: full vb range for mapY
rep(
    """      top: mapY(0),
      bottom: mapY(parts[3]),""",
    """      // 0.1018: верх/низ картинки — по полному диапазону viewBox
      // (y может быть >0 после обрезки верха); раньше 0..parts[3]
      // было верно только при vbY=0.
      top: mapY(parts[1]),
      bottom: mapY(parts[1] + parts[3]),""",
    "geometry-mapy",
)

# ------------------------------------------------------------------ version
rep("· ver 0.1017</span>", "· ver 0.1018</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1017';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1017';",
        "const CACHE_NAME = 'struchord-v1018';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1018 (timeline thumb vb top crop under staff)")
