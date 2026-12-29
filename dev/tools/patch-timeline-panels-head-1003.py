#!/usr/bin/env python3
"""0.1003: Лента — панели не зависят от подвижного курсора, на паузе курсор по метке.

Баг владельца (Safari, повторяется в Chromium: прокрутить ленту внутри
табов и Ctrl+колесо / пинч по табам): пропадает список разделов,
аппликатура уезжает к левому краю, курсор исчезает.

Причина: tabTimelineSetCell двигает #timelinePlayhead по нотам
(умный курсор таб-ячеек), а positionTimelinePanels брала положение
этого же элемента для --tl-head-x. На паузе после зума/ручной
прокрутки прежнее инлайн-положение курсора оставалось в старых
пикселях и могло оказаться за краем; панели ехали следом, поле
навигации схлопывалось до is-cramped.

1. positionTimelinePanels: --tl-head-x считается от постоянной метки
   на четверти ширины (getTimelineHeadOffset; плюс статичный сдвиг
   вьюпорта относительно области заголовка) — подвижный курсор в
   расчёте не участвует.
2. onTimelineManualScroll (пауза: ручная прокрутка и зум в паузе идут
   через него): курсор пересчитывается по ячейке, что сейчас под
   меткой (found из findTimelineCellAtPlayhead), — для таб-ячейки
   tabTimelineSetCell с долей позиции метки внутри ячейки, для
   аккордовой clearTimelineTabPlayback (курсор возвращается на
   постоянную CSS-метку). Во время игры функция по-прежнему выходит
   сразу — умный курсор движения не тронут.

Раскладку табов и сам зум не меняем; линейки счёта нет.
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


# ------------------------------------------------- panels: constant mark
rep(
    """function positionTimelinePanels() {
  const area = document.getElementById('tlHeadArea');
  const head = document.getElementById('timelinePlayhead');
  const now = document.getElementById('tlPanelNow');
  if (!area || !head || !now) return;
  const areaRect = area.getBoundingClientRect();
  const headRect = head.getBoundingClientRect();
  if (!headRect.width && !headRect.height) return;
  const x = headRect.left + headRect.width / 2 - areaRect.left;
  area.style.setProperty('--tl-head-x', x.toFixed(1) + 'px');""",
    """function positionTimelinePanels() {
  const area = document.getElementById('tlHeadArea');
  const now = document.getElementById('tlPanelNow');
  if (!area || !now) return;
  const areaRect = area.getBoundingClientRect();
  // 0.1003: метка постоянная — четверть ширины просмотра
  // (getTimelineHeadOffset), а НЕ подвижный #timelinePlayhead: на
  // таб-ячейках курсор ходит по нотам, а после зума/прокрутки на паузе
  // его прежнее положение могло остаться за краем экрана — панели
  // уезжали следом, а список разделов получал is-cramped. Сдвиг
  // вьюпорта относительно области заголовка статичен и курсора не
  // касается.
  const vp = document.getElementById('timelineViewport');
  const vpLeft = vp ? vp.getBoundingClientRect().left - areaRect.left : 0;
  const x = vpLeft + getTimelineHeadOffset();
  area.style.setProperty('--tl-head-x', x.toFixed(1) + 'px');""",
    "panels-constant-mark",
)

# ------------------------------------------- pause cursor by head-mark cell
rep(
    """  found.cell.classList.add('tl-active');
  timelineActiveCell = found.cell;""",
    """  found.cell.classList.add('tl-active');
  timelineActiveCell = found.cell;
  // 0.1003: на паузе (ручная прокрутка и зум в паузе идут через эту
  // функцию) курсор ставим по ячейке, что сейчас под постоянной
  // меткой, а не оставляем прежнее положение #timelinePlayhead в
  // старых пикселях — оно могло остаться за краем экрана. Во время
  // игры функция выходит в самом начале, умный курсор движения цел.
  const vpHead = document.getElementById('timelineViewport');
  if (vpHead) {
    const posInContent = vpHead.scrollLeft + getTimelineHeadOffset() - timelineShiftApplied;
    if (found.cell.classList.contains('tl-tab-gp')) {
      const cellLeft = cellContentLeft(found.cell) - timelineShiftApplied;
      const frac = Math.max(0, Math.min(1,
        (posInContent - cellLeft) / Math.max(1, found.cell.offsetWidth || 1)));
      tabTimelineSetCell(found.cell, frac, true);
    } else {
      clearTimelineTabPlayback();
    }
  }""",
    "pause-cursor-recompute",
)

# ------------------------------------------------------------------ version
rep("· ver 0.1002</span>", "· ver 0.1003</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1002';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1002';",
        "const CACHE_NAME = 'struchord-v1003';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1003 (panels use constant head mark; paused cursor follows mark cell)")
