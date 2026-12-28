#!/usr/bin/env python3
"""0.991: Один и тот же #timelinePlayhead (полная высота и размер как на аккордах) двигается по точным нотам таба."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / 'STRUCHORD.html'

text = HTML.read_text(encoding='utf-8')

# 1. Не скрываем общий .timeline-playhead на таб-клетке — именно он и плывёт по нотам таба.
old_css = """/* 0.990: на таб-клетке тот же оранжевый курсор плывёт по точным нотам (.tl-tab-cursor),
   поэтому общий .timeline-playhead на время таба скрываем без дубля. */
body.is-timeline.is-tab-cell-active .timeline-playhead {
  opacity: 0;
}"""

new_css = """/* 0.991: на таб-клетке двигаем сам общий .timeline-playhead (высота и размер как на аккордах). */"""

assert text.count(old_css) == 1, 'anchor 1 (is-tab-cell-active CSS) not unique'
text = text.replace(old_css, new_css, 1)

# 2. В clearTimelineTabPlayback возвращаем #timelinePlayhead в штатную позицию CSS (left: '').
old_clear = """  timelineTabCurrentCell = null;
  document.body.classList.remove('is-tab-cell-active');
}"""

new_clear = """  const playheadEl = document.getElementById('timelinePlayhead');
  if (playheadEl) playheadEl.style.left = '';
  timelineTabCurrentCell = null;
  document.body.classList.remove('is-tab-cell-active');
}"""

assert text.count(old_clear) == 1, 'anchor 2 (clearTimelineTabPlayback) not unique'
text = text.replace(old_clear, new_clear, 1)

# 3. В tabTimelineSetCell ставим сам #timelinePlayhead на точную экранную позицию ноты таба, а маленький .tl-tab-cursor прячем.
old_move = """  cursor.style.left = Math.max(0, Math.min(geometry.width, tabTimelineXAt(geometry, beat))) + 'px';
  // 0.990: показываем оранжевый курсор на точной позиции ноты таба.
  cursor.style.opacity = visible ? '1' : '0';"""

new_move = """  const tabCursorX = Math.max(0, Math.min(geometry.width, tabTimelineXAt(geometry, beat)));
  cursor.style.left = tabCursorX + 'px';
  cursor.style.opacity = '0';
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

assert text.count(old_move) == 1, 'anchor 3 (tabTimelineSetCell) not unique'
text = text.replace(old_move, new_move, 1)

# 4. Версия 0.990 -> 0.991
old_ver = '· ver 0.990</span>'
new_ver = '· ver 0.991</span>'
assert text.count(old_ver) == 1, 'anchor 4 (version) not unique'
text = text.replace(old_ver, new_ver, 1)

HTML.write_text(text, encoding='utf-8')
print('OK: patched STRUCHORD.html to 0.991')
