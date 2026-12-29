#!/usr/bin/env python3
"""0.1008: таб-ячейка Ленты фиксированной высоты, таб свисает в зону стрелок.

По заданию владельца (проверено в браузере): ряд ячеек и линейка стоят
как в ленте без табов — табовые ячейки больше не растягивают ряд;
аккордовая ячейка прежней фиксированной высоты; табовая — та же высота
var(--tl-cell-height), а вставка внутри position:absolute с height:auto
и свисает вниз в зону стрелок боя, до линейки счёта не доходит. Стан,
цифры и штили — того же размера, что сейчас (обрезка viewBox 0.1005
не тронута; размер даёт ширина ячейки и аспект обрезанного SVG).

- .tl-cell.tl-tab-gp / .tl-cell--tab-block: height: var(--tl-cell-height)
  вместо height:auto (ряд больше не тянется табами).
- .tab-insert в таб-ячейке: position:absolute; left/right/top:0;
  height:auto (была relative) — высота вставки по содержимому.
- clip-path ячейки и вставки: inset(0) -> inset(0 0 -6rem 0): низ таба
  не обрезается на 6rem под ячейкой, по бокам обрезка как была.
- Подсветка такта и курсор покрывают свисающий блок: JS больше не
  зажимает bottom подсветки в ноль (geometry.height - bar.bottom может
  быть отрицательным — подсветка доходит до низа обрезанного SVG),
  курсор в CSS bottom:-6rem (вровень с зоной clip-path).
- Линейка счёта под табами не добавляется; сетка и редактор не тронуты.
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


# --------------------------------------------------------- fixed cell height
rep(
    """/* Отдельный таб-блок в Ленте повторяет натуральный рендер редактора:
   высота следует за SVG, чтобы ритм не сжимался в фиксированную клетку.
   Inline-табы рядом с аккордами эту высоту не меняют. */
/* 0.994: та же высота auto и для inline-таб-ячеек Ленты (.tl-tab-gp):
   иначе они зажимались в --tl-cell-height (4.875rem) и сжимались ниже блоков. */
.tl-cell.tl-cell--tab.tl-cell--tab-block,
.tl-cell.tl-cell--tab.tl-tab-gp {
  height: auto;
  min-height: var(--tl-cell-height, 4.875rem);
}""",
    """/* 0.1008: таб-ячейка Ленты — фиксированная высота ряда (--tl-cell-height),
   как аккордовая: ряд и ритм-полоса стоят на месте независимо от табов.
   Вставка внутри absolute с height:auto свисает вниз в зону стрелок боя
   (clip-path ячейки разрешает -6rem под ячейкой, по бокам обрезка как
   прежде). До 0.1008 высота следовала за SVG (0.994) и таб с длительностями
   растягивал весь ряд, отрывая линейку счёта от аккордов. */
.tl-cell.tl-cell--tab.tl-cell--tab-block,
.tl-cell.tl-cell--tab.tl-tab-gp {
  height: var(--tl-cell-height, 4.875rem);
  min-height: 0;
}""",
    "cell-fixed-height",
)

# ------------------------------------------------------------ clip + insert
rep(
    """/* Горизонтальный GP-фрагмент Ленты обрезается по своей ячейке: соседняя
   аккордовая клетка не должна просвечивать сквозь служебную зону alphaTab.
   clip-path делает ту же обрезку, но не меняет исторический контракт
   overflow: visible у таб-клетки и её карточки (0.883). */
.tl-cell.tl-cell--tab.tl-tab-gp,
.tl-cell.tl-cell--tab.tl-tab-gp .tab-insert--lenta {
  clip-path: inset(0);
}
.tl-cell.tl-cell--tab.tl-tab-gp .tab-insert {
  position: relative;
  z-index: 1;
}""",
    """/* Горизонтальный GP-фрагмент Ленты обрезается по своей ячейке: соседняя
   аккордовая клетка не должна просвечивать сквозь служебную зону alphaTab.
   clip-path делает ту же обрезку, но не меняет исторический контракт
   overflow: visible у таб-клетки и её карточки (0.883).
   0.1008: обрезка по бокам и сверху как прежде, снизу разрешено -6rem:
   вставка absolute свисает в зону стрелок боя и не обрезается краем
   фиксированной ячейки. */
.tl-cell.tl-cell--tab.tl-tab-gp,
.tl-cell.tl-cell--tab.tl-tab-gp .tab-insert--lenta {
  clip-path: inset(0 0 -6rem 0);
}
.tl-cell.tl-cell--tab.tl-tab-gp .tab-insert {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: auto;
  z-index: 1;
}""",
    "clip-and-insert",
)

# ------------------------------------------------- highlight/cursor over hang
rep(
    """.tl-tab-bar-highlight,
.tl-tab-cursor {
  position: absolute;
  top: 0;
  bottom: 0;
  pointer-events: none;
  opacity: 0;
}""",
    """.tl-tab-bar-highlight,
.tl-tab-cursor {
  position: absolute;
  top: 0;
  /* 0.1008: слои покрывают свисающий таб под фиксированной ячейкой
     (подсветка тянется JS до низа SVG; курсор — на всю зону clip-path). */
  bottom: -6rem;
  pointer-events: none;
  opacity: 0;
}""",
    "cursor-bottom",
)
rep(
    """    highlight.style.bottom = Math.max(0, geometry.height - bar.bottom) + 'px';""",
    """    // 0.1008: без зажима в ноль — при свисающем табе bar.bottom ниже ячейки,
    // и подсветка доходит до низа обрезанного SVG (clip-path режет на -6rem).
    highlight.style.bottom = (geometry.height - bar.bottom) + 'px';""",
    "highlight-bottom-js",
)

# ------------------------------------------------------------------ version
rep("· ver 0.1007</span>", "· ver 0.1008</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1007';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1007';",
        "const CACHE_NAME = 'struchord-v1008';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1008 (tab cell fixed height, tab hangs into arrows zone)")
