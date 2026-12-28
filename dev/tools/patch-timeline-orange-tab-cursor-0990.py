#!/usr/bin/env python3
"""0.990: Курсор по табам плывёт по точным нотам, но в том же оранжевом виде со шляпкой, что и общий playhead."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / 'STRUCHORD.html'

text = HTML.read_text(encoding='utf-8')

# 1. Восстанавливаем скрытие общего .timeline-playhead на таб-клетке, чтобы не было двух оранжевых курсоров одновременно.
old_css_hide = """/* 0.989: курсор Ленты единый на аккордах и табах — не прячем
   общий .timeline-playhead при переходе на таб-клетку. */"""

new_css_hide = """/* 0.990: на таб-клетке тот же оранжевый курсор плывёт по точным нотам (.tl-tab-cursor),
   поэтому общий .timeline-playhead на время таба скрываем без дубля. */
body.is-timeline.is-tab-cell-active .timeline-playhead {
  opacity: 0;
}"""

assert text.count(old_css_hide) == 1, 'anchor 1 (is-tab-cell-active CSS) not unique'
text = text.replace(old_css_hide, new_css_hide, 1)

# 2. Перекрашиваем .tl-tab-cursor в цвет и форму .timeline-playhead (оранжевая линия + треугольная шляпка).
old_tab_cursor_css = """.tl-tab-cursor {
  z-index: 2;
  left: 0;
  width: 0.125rem;
  margin-left: -0.0625rem;
  background: #35b6e8;
  box-shadow: 0 0 0 0.0625rem rgba(255, 255, 255, 0.35);
}"""

new_tab_cursor_css = """/* 0.990: тот же вид, что и .timeline-playhead (тёплый акцент + шляпка). */
.tl-tab-cursor {
  z-index: 2;
  left: 0;
  width: 0.125rem;
  margin-left: -0.0625rem;
  background: var(--color-accent-warm);
}
.tl-tab-cursor::before {
  content: '';
  position: absolute;
  top: 0;
  left: -0.3125rem;
  border-left: 0.375rem solid transparent;
  border-right: 0.375rem solid transparent;
  border-top: 0.5rem solid var(--color-accent-warm);
  z-index: 7;
}"""

assert text.count(old_tab_cursor_css) == 1, 'anchor 2 (.tl-tab-cursor CSS) not unique'
text = text.replace(old_tab_cursor_css, new_tab_cursor_css, 1)

# 3. Включаем показ .tl-tab-cursor в tabTimelineSetCell (движение по точным позициям нот).
old_cursor_js = """  cursor.style.left = Math.max(0, Math.min(geometry.width, tabTimelineXAt(geometry, beat))) + 'px';
  // 0.989: курсор остаётся единым (.timeline-playhead), голубой дубль не показываем.
  cursor.style.opacity = '0';"""

new_cursor_js = """  cursor.style.left = Math.max(0, Math.min(geometry.width, tabTimelineXAt(geometry, beat))) + 'px';
  // 0.990: показываем оранжевый курсор на точной позиции ноты таба.
  cursor.style.opacity = visible ? '1' : '0';"""

assert text.count(old_cursor_js) == 1, 'anchor 3 (tl-tab-cursor JS) not unique'
text = text.replace(old_cursor_js, new_cursor_js, 1)

# 4. Версия 0.989 -> 0.990
old_ver = '· ver 0.989</span>'
new_ver = '· ver 0.990</span>'
assert text.count(old_ver) == 1, 'anchor 4 (version) not unique'
text = text.replace(old_ver, new_ver, 1)

HTML.write_text(text, encoding='utf-8')
print('OK: patched STRUCHORD.html to 0.990')
