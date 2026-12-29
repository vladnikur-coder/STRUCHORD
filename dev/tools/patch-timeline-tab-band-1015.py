#!/usr/bin/env python3
"""0.1015: фоновая полоса под секцией на высоту свисания таба (вариант 4).

Второй вариант из обсуждения скачка на стыке аккорд–таб (после
прозрачного свиса 0.1014): фон ячейки тянется вниз под всем рядом
секции на высоту самого высокого свисающего таба в секции — стык
ровный, стан прежнего размера, ряд ячеек прежней высоты.

- CSS: .tl-squares position:relative + ::after полосой фона ячейки
  (var(--tl-cell-bg)) от низа ряда на var(--tl-tab-band, 0px), не выше
  6rem; pointer-events:none. Без переменной (песня/секция без свиса)
  высота 0 — визуально ничего не меняется.
- JS updateTimelineTabBand(): по таб-ячейкам секции меряет
  вставка.offsetHeight - ячейка.offsetHeight, максимум ставит в
  --tl-tab-band на .tl-squares секции (предварительно сбрасывая у всех).
  Вызовы: отложенно (rAF) из tabThumbStretchAfterPrint (после печати
  миниатюры в ячейку Ленты) и из setTimelineZoom после перестройки.
- Вставка таба остаётся прозрачной (0.1014): в зоне свисания стан лежит
  на полосе фона секции и поверх полосы ритма (стэкинг ячейки), как в
  варианте с фоном вставки, но без ступеньки на границах ячеек.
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


# --------------------------------------------------------------------- CSS
rep(
    """.tl-squares {
  display: flex;
  align-items: stretch;
  flex: 1 1 auto;
}""",
    """.tl-squares {
  display: flex;
  align-items: stretch;
  flex: 1 1 auto;
  /* 0.1015: якорь полосы свисания (::after ниже) */
  position: relative;
}
/* 0.1015: фоновая полоса под рядом секции на высоту свисания самого
   высокого таба в секции (переменная ставит JS): стык аккорд–таб ровный,
   стан прежнего размера. Без свисания высота 0 — ничего не меняется. */
.tl-squares::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 100%;
  height: min(var(--tl-tab-band, 0px), 6rem);
  background: var(--tl-cell-bg);
  pointer-events: none;
}""",
    "band-css",
)

# ---------------------------------------------------------------------- JS
helper = """// 0.1015: полоса фона под секцией на высоту свисания таба (вариант 4
// из обсуждения скачка на стыке аккорд–таб). Меряем по таб-ячейкам:
// свисание = высота вставки минус высота фиксированной ячейки; в секции
// берём максимум и ставим в --tl-tab-band на .tl-squares (CSS ::after).
let tabBandPendingRaf = 0;
function updateTimelineTabBandPending() {
  if (tabBandPendingRaf) return;
  tabBandPendingRaf = requestAnimationFrame(() => {
    tabBandPendingRaf = 0;
    updateTimelineTabBand();
  });
}
function updateTimelineTabBand() {
  if (!timelineMode) return;
  const track = document.querySelector('.timeline-track');
  if (!track) return;
  const bySquares = new Map();
  track.querySelectorAll('.tl-squares').forEach((sq) => sq.style.removeProperty('--tl-tab-band'));
  track.querySelectorAll('.tl-cell.tl-tab-gp').forEach((cell) => {
    const ins = cell.querySelector ? cell.querySelector(':scope > .tab-insert') : null;
    if (!ins || !ins.offsetHeight || !cell.offsetHeight) return;
    const hang = ins.offsetHeight - cell.offsetHeight;
    if (!(hang > 0)) return;
    const squares = cell.closest ? cell.closest('.tl-squares') : null;
    if (!squares) return;
    if (hang > (bySquares.get(squares) || 0)) bySquares.set(squares, hang);
  });
  bySquares.forEach((hang, squares) => {
    squares.style.setProperty('--tl-tab-band', hang + 'px');
  });
}

"""
rep(
    "function tabTimelineGeometry(cell) {",
    helper + "function tabTimelineGeometry(cell) {",
    "band-helper",
)
rep(
    """function tabThumbStretchAfterPrint(el) {
  if (!el || !el.querySelector) return;""",
    """function tabThumbStretchAfterPrint(el) {
  if (!el || !el.querySelector) return;
  // 0.1015: миниатюра напечатана — пересчитать полосу свисания секции Ленты.
  if (typeof updateTimelineTabBandPending === 'function') updateTimelineTabBandPending();""",
    "band-hook-stretch",
)
rep(
    """  renderTimeline();
  updateTimelineZoomLabel();""",
    """  renderTimeline();
  // 0.1015: зум меняет свисание табов — полоса секции пересчитается
  // (повторно позовёт печать миниатюр через tabThumbStretchAfterPrint).
  if (typeof updateTimelineTabBandPending === 'function') updateTimelineTabBandPending();
  updateTimelineZoomLabel();""",
    "band-hook-zoom",
)

# ------------------------------------------------------------------ version
rep("· ver 0.1014</span>", "· ver 0.1015</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1014';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1014';",
        "const CACHE_NAME = 'struchord-v1015';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1015 (section band under hanging tabs)")
