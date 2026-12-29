#!/usr/bin/env python3
"""0.1004: пинч в ленте недоступен (решение владельца).

Щипок трекпада браузер шлёт как wheel с ctrlKey, Safari дополнительно —
gesturestart/gesturechange; сенсорный щипок на самой ленте и так
заблокирован touch-action: pan-x pan-y у вьюпорта. Теперь жест над
лентой (стейдж и область заголовка) просто глотается preventDefault:
не меняется ни масштаб ленты, ни масштаб страницы. Масштаб ленты
остаётся кнопками «+»/«−» и ползунком в шапке режима.

Ctrl+колесо мыши над лентой неотличимо от пинча трекпада (то же
событие), поэтому оно тоже больше не зумит ленту — только глотается.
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


# ------------------------------------------------------------ stage CSS
rep(
    """.timeline-stage {
  position: relative;""",
    """.timeline-stage {
  position: relative;
  /* 0.1004: сенсорный щипок по сцене ленту/страницу не зумит (пинч в
     ленте недоступен); у вьюпорта тот же touch-action уже был. */
  touch-action: pan-x pan-y;""",
    "stage-touch-action",
)

# ------------------------------------------------------ wheel + gestures
rep(
    """// Ctrl/⌘ + колесо — то же сочетание, что масштабирует квадраты в
// редакторе. Щипок на трекпаде браузер шлёт как wheel с ctrlKey,
// поэтому жест работает и там.
function attachTimelineWheelZoom() {
  if (window.__tlWheelReady) return;
  window.__tlWheelReady = true;
  document.addEventListener(
    'wheel',
    (e) => {
      if (!timelineMode) return;
      if (!e.ctrlKey && !e.metaKey) return;
      const stage = e.target.closest && e.target.closest('.timeline-stage');
      if (!stage) return;
      e.preventDefault();
      // Шаг пропорционален дельте: у трекпада поток мелких событий, и
      // фиксированный множитель давал бы рывки (та же причина, что в
      // жесте зума редактора).
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
      const dy = e.deltaY * unit;
      setTimelineZoom(timelineZoom * Math.exp(-dy / 400));
    },
    { passive: false }
  );
}""",
    """// 0.1004: пинч в ленте недоступен (решение владельца). Щипок трекпада
// браузер шлёт как wheel с ctrlKey, Safari дополнительно —
// gesturestart/gesturechange. Жест над лентой (стейдж и область
// заголовка) просто глотается preventDefault: не меняется ни масштаб
// ленты, ни масштаб страницы. Ctrl+колесо мыши неотличимо от пинча
// трекпада (то же событие), поэтому ленту оно тоже больше не зумит;
// масштаб ленты — кнопками «+»/«−» в шапке режима.
function attachTimelineWheelZoom() {
  if (window.__tlWheelReady) return;
  window.__tlWheelReady = true;
  const overTimeline = (target) => !!(target && target.closest &&
    (target.closest('.timeline-stage') || target.closest('.tl-timeline-head-area')));
  document.addEventListener(
    'wheel',
    (e) => {
      if (!timelineMode) return;
      if (!e.ctrlKey && !e.metaKey) return;
      if (!overTimeline(e.target)) return;
      e.preventDefault();
    },
    { passive: false }
  );
  // Safari (десктоп и iOS): щипок приходит gesture-событиями, а не
  // колесом, — глушим их в том же объёме, что и ctrl+колесо выше.
  const blockGesture = (e) => {
    if (!timelineMode) return;
    if (e.target && !overTimeline(e.target)) return;
    e.preventDefault();
  };
  document.addEventListener('gesturestart', blockGesture, { passive: false });
  document.addEventListener('gesturechange', blockGesture, { passive: false });
}""",
    "wheel-gesture-block",
)

# ------------------------------------------------------------------ version
rep("· ver 0.1003</span>", "· ver 0.1004</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1003';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1003';",
        "const CACHE_NAME = 'struchord-v1004';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1004 (pinch unavailable in timeline)")
