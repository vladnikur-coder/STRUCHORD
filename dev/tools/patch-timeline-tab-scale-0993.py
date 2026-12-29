#!/usr/bin/env python3
"""0.993: убрать раздувание renderWidth у таб-ячеек Ленты (feedEditor)
и починить порядок clearTimelineTabPlayback() в tabTimelineSetCell."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / "STRUCHORD.html"
SW = ROOT / "sw.js"

html = HTML.read_text(encoding="utf-8")

# 1. renderWidth для natural (feedEditor) в Ленте без +88..160 px
old_rw = "  const renderWidth = Math.round(width) + Math.min(160, Math.max(88, Math.round(width * 0.15)));"
new_rw = (
    "  // 0.993: в натуральном режиме Ленты (feedEditor) не добавляем фиксированный запас\n"
    "  // +88..160 px к ширине печати: на 1-тактовых ячейках он сжимал высоту стана.\n"
    "  const renderWidth = natural\n"
    "    ? Math.max(120, Math.round(width))\n"
    "    : Math.round(width) + Math.min(160, Math.max(88, Math.round(width * 0.15)));"
)
assert html.count(old_rw) == 1, f"old_rw count={html.count(old_rw)}"
html = html.replace(old_rw, new_rw, 1)

# 2. В tabTimelineSetCell сбрасывать прошлую таб-ячейку ДО установки нового playheadEl.style.left
old_tl = """  const playheadEl = document.getElementById('timelinePlayhead');
  const stageEl = document.getElementById('timelineStage');
  if (playheadEl && stageEl) {
    if (visible) {
      const cellRect = cell.getBoundingClientRect();
      const stageRect = stageEl.getBoundingClientRect();
      playheadEl.style.left = (cellRect.left - stageRect.left + tabCursorX) + 'px';
    } else {
      playheadEl.style.left = '';
    }
  }
  if (timelineTabCurrentCell && timelineTabCurrentCell !== cell) clearTimelineTabPlayback();"""

new_tl = """  // 0.993: сбрасываем предыдущую таб-ячейку до записи новой позиции playhead,
  // иначе clearTimelineTabPlayback() стирает style.left на первом кадре перехода.
  if (timelineTabCurrentCell && timelineTabCurrentCell !== cell) clearTimelineTabPlayback();
  const playheadEl = document.getElementById('timelinePlayhead');
  const stageEl = document.getElementById('timelineStage');
  if (playheadEl && stageEl) {
    if (visible) {
      const cellRect = cell.getBoundingClientRect();
      const stageRect = stageEl.getBoundingClientRect();
      playheadEl.style.left = (cellRect.left - stageRect.left + tabCursorX) + 'px';
    } else {
      playheadEl.style.left = '';
    }
  }"""
assert html.count(old_tl) == 1, f"old_tl count={html.count(old_tl)}"
html = html.replace(old_tl, new_tl, 1)

# 3. Версия 0.992 -> 0.993
old_ver = "· ver 0.992</span>"
new_ver = "· ver 0.993</span>"
assert html.count(old_ver) == 1, f"old_ver count={html.count(old_ver)}"
html = html.replace(old_ver, new_ver, 1)

HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
old_sw = "const CACHE_NAME = 'struchord-v992';"
new_sw = "const CACHE_NAME = 'struchord-v993';"
assert sw.count(old_sw) == 1, f"old_sw count={sw.count(old_sw)}"
SW.write_text(sw.replace(old_sw, new_sw, 1), encoding="utf-8")

print("OK: patched STRUCHORD.html and sw.js to 0.993")
