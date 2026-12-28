#!/usr/bin/env python3
"""0.989: Единый оранжевый курсор Ленты на табах (не прятать playhead, не показывать голубой tl-tab-cursor)."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / 'STRUCHORD.html'

text = HTML.read_text(encoding='utf-8')

# 1. Не скрываем общий .timeline-playhead на таб-клетках.
old_css = """/* В таб-фрагменте свою голубую вертикаль показывает курсор GP; общая
   оранжевая метка аккордовой Ленты не должна дублировать его. */
body.is-timeline.is-tab-cell-active .timeline-playhead {
  opacity: 0;
}"""

new_css = """/* 0.989: курсор Ленты единый на аккордах и табах — не прячем
   общий .timeline-playhead при переходе на таб-клетку. */"""

assert text.count(old_css) == 1, 'anchor 1 (is-tab-cell-active CSS) not unique'
text = text.replace(old_css, new_css, 1)

# 2. Не показываем отдельный голубой .tl-tab-cursor поверх таб-клетки.
old_cursor = """  cursor.style.left = Math.max(0, Math.min(geometry.width, tabTimelineXAt(geometry, beat))) + 'px';
  cursor.style.opacity = visible ? '1' : '0';"""

new_cursor = """  cursor.style.left = Math.max(0, Math.min(geometry.width, tabTimelineXAt(geometry, beat))) + 'px';
  // 0.989: курсор остаётся единым (.timeline-playhead), голубой дубль не показываем.
  cursor.style.opacity = '0';"""

assert text.count(old_cursor) == 1, 'anchor 2 (tl-tab-cursor opacity) not unique'
text = text.replace(old_cursor, new_cursor, 1)

# 3. Версия 0.988 -> 0.989
old_ver = '· ver 0.988</span>'
new_ver = '· ver 0.989</span>'
assert text.count(old_ver) == 1, 'anchor 3 (version) not unique'
text = text.replace(old_ver, new_ver, 1)

HTML.write_text(text, encoding='utf-8')
print('OK: patched STRUCHORD.html to 0.989')
