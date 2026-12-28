#!/usr/bin/env python3
"""0.988: Таб-ячейки в Ленте как в редакторе (nat=1, dur=1) + без счёта под таб-клетками."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / 'STRUCHORD.html'

text = HTML.read_text(encoding='utf-8')

# 1. Включаем nat=1 и dur=1 для таб-ячеек в Ленте (как у блоков и ячеек редактора).
old_in_timeline = """  if (inTimeline) {
    thumbSpecObj.tapeHorizontal = 1;
    thumbSpecObj.visualBeats = isCell ? getEventVisualSpanInParentUnits(ev, parentTs) : beats;
    thumbSpecObj.beatOffset = beatOffset;
    if (!isCell) {
      thumbSpecObj.feedEditor = 1;
      thumbSpecObj.nat = 1;
      thumbSpecObj.dur = 1;
      thumbSpecObj.rowL = tabInsertStartsSong(sec, sq, isCell, ei) ? 'open' : 'single';
    }
  }"""

new_in_timeline = """  if (inTimeline) {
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

assert text.count(old_in_timeline) == 1, 'anchor 1 (inTimeline) not unique'
text = text.replace(old_in_timeline, new_in_timeline, 1)

# 2. Скрываем счёт «та и та» и деления под таб-клетками в Ленте.
old_rhythm_tab = """    const ev = getSquarePlaybackEvents(sq, parentTs)[ei];
    if (!ev) return;

    const beats = getEventVisualSpanInParentUnits(ev, parentTs);"""

new_rhythm_tab = """    const ev = getSquarePlaybackEvents(sq, parentTs)[ei];
    if (!ev) return;
    // 0.988: под таб-клетками длительности видны на самом стане —
    // счёт «та и та» и деления линейки здесь не рисуем.
    if (ev.isTab) return;

    const beats = getEventVisualSpanInParentUnits(ev, parentTs);"""

assert text.count(old_rhythm_tab) == 1, 'anchor 2 (renderRhythmTrack ev.isTab) not unique'
text = text.replace(old_rhythm_tab, new_rhythm_tab, 1)

# 3. Версия 0.987 -> 0.988
old_ver = '· ver 0.987</span>'
new_ver = '· ver 0.988</span>'
assert text.count(old_ver) == 1, 'anchor 3 (version) not unique'
text = text.replace(old_ver, new_ver, 1)

HTML.write_text(text, encoding='utf-8')
print('OK: patched STRUCHORD.html to 0.988')
