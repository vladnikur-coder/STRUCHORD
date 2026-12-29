#!/usr/bin/env python3
"""0.1016: у табов Ленты серого фона нет вообще (перед макетом владельца).

Решение владельца: «убери вообще серый фон для табов, а потом я пришлю
макет из фотошопа». Снимаем всё серое, связанное с таб-ячейками Ленты:
- полоса секций из 0.1015 целиком (CSS ::after .tl-squares, JS
  updateTimelineTabBand и его хуки из печати миниатюр и зума);
- фон самой таб-ячейки: .tl-cell.tl-tab-gp — background: transparent
  (был var(--tl-cell-bg) из .tl-cell), и фоновые угловые колпачки
  (.tl-edge-cap) внутри таб-ячеек — тоже прозрачны.
Вставка таба уже прозрачна (0.1014). Стан, высота ряда, свисание,
clip-path, подсветка/курсRAM и полоса ритма не изменены; сетка и
редактор не тронуты. Финальный вид — по макету владельца следующим шагом.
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


# ------------------------------------------------------------- remove band CSS
rep(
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
    """.tl-squares {
  display: flex;
  align-items: stretch;
  flex: 1 1 auto;
}""",
    "band-css-remove",
)

# ------------------------------------------------------ transparent tab cells
rep(
    """.tl-cell.tl-cell--tab.tl-tab-gp .tab-insert {
  position: absolute;""",
    """/* 0.1016: у табов Ленты серого фона нет вообще (решение владельца перед
   макетом): ячейка прозрачна поверх подложки сцены, угловые колпачки
   внутри таб-ячейки тоже без фона. */
.tl-cell.tl-cell--tab.tl-tab-gp {
  background: transparent;
}
.tl-cell.tl-tab-gp .tl-edge-cap {
  background: transparent;
}
.tl-cell.tl-cell--tab.tl-tab-gp .tab-insert {
  position: absolute;""",
    "tab-transparent",
)

# ----------------------------------------------------------------- remove JS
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
rep(helper, "", "band-helper-remove")
rep(
    """  // 0.1015: миниатюра напечатана — пересчитать полосу свисания секции Ленты.
  if (typeof updateTimelineTabBandPending === 'function') updateTimelineTabBandPending();
""",
    "",
    "band-hook-stretch-remove",
)
rep(
    """  // 0.1015: зум меняет свисание табов — полоса секции пересчитается
  // (повторно позовёт печать миниатюр через tabThumbStretchAfterPrint).
  if (typeof updateTimelineTabBandPending === 'function') updateTimelineTabBandPending();
""",
    "",
    "band-hook-zoom-remove",
)

# ------------------------------------------------------------------ version
rep("· ver 0.1015</span>", "· ver 0.1016</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1015';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1015';",
        "const CACHE_NAME = 'struchord-v1016';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1016 (no gray bg for timeline tabs at all)")
