#!/usr/bin/env python3
"""0.992: Включаем feedEditor=1 и для таб-ячеек Ленты, чтобы они не сжимались в HorizontalScreen."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / 'STRUCHORD.html'

text = HTML.read_text(encoding='utf-8')

old_in_timeline = """  if (inTimeline) {
    thumbSpecObj.tapeHorizontal = 1;
    thumbSpecObj.visualBeats = isCell ? getEventVisualSpanInParentUnits(ev, parentTs) : beats;
    thumbSpecObj.beatOffset = beatOffset;
    // 0.988: таб-ячейки в Ленте рисуются как в редакторе — естественная
    // раскладка alphaTab с видимыми приглушёнными длительностями.
    thumbSpecObj.nat = 1;
    thumbSpecObj.dur = 1;
    if (!isCell) {
      thumbSpecObj.feedEditor = 1;
      thumbSpecObj.rowL = tabInsertStartsSong(sec, sq, isCell, ei) ? 'open' : 'single';
    }
  }"""

new_in_timeline = """  if (inTimeline) {
    thumbSpecObj.tapeHorizontal = 1;
    thumbSpecObj.visualBeats = isCell ? getEventVisualSpanInParentUnits(ev, parentTs) : beats;
    thumbSpecObj.beatOffset = beatOffset;
    // 0.988/0.992: таб-ячейки и блоки в Ленте рисуются как в редакторе —
    // естественная раскладка alphaTab (Page + stretchForce=2) и видимые
    // приглушённые длительности. Без feedEditor=1 ячейки оставались в
    // HorizontalScreen (stretchForce=0) и сжимались к левому краю.
    thumbSpecObj.nat = 1;
    thumbSpecObj.dur = 1;
    thumbSpecObj.feedEditor = 1;
    if (!isCell) {
      thumbSpecObj.rowL = tabInsertStartsSong(sec, sq, isCell, ei) ? 'open' : 'single';
    }
  }"""

assert text.count(old_in_timeline) == 1, 'anchor 1 (inTimeline feedEditor) not unique'
text = text.replace(old_in_timeline, new_in_timeline, 1)

# Версия 0.991 -> 0.992
old_ver = '· ver 0.991</span>'
new_ver = '· ver 0.992</span>'
assert text.count(old_ver) == 1, 'anchor 2 (version) not unique'
text = text.replace(old_ver, new_ver, 1)

HTML.write_text(text, encoding='utf-8')
print('OK: patched STRUCHORD.html to 0.992')
