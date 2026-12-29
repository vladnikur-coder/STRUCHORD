#!/usr/bin/env python3
"""0.999: убрать лишнюю разделительную линию .tl-cell между соседними
таб-ячейками в Ленте (.tl-cell--tab:has(+ .tl-cell--tab)).
Стыки с аккордовыми ячейками, сетка и редактор не затрагиваются."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / "STRUCHORD.html"
SW = ROOT / "sw.js"

html = HTML.read_text(encoding="utf-8")

old_css = """.tl-cell.tl-cell--tab {
  overflow: visible;
}"""

new_css = """.tl-cell.tl-cell--tab {
  overflow: visible;
}
/* 0.999: между двумя соседними таб-ячейками убираем разделительную линию
   ячейки, чтобы на стыке оставалась только одна тактовая черта стана.
   Стыки с аккордовыми ячейками (таб -> аккорд) не затрагиваются. */
.tl-cell.tl-cell--tab:has(+ .tl-cell--tab) {
  border-right: 0;
}"""

assert html.count(old_css) == 1, f"old_css count={html.count(old_css)}"
html = html.replace(old_css, new_css, 1)

old_ver = "· ver 0.998</span>"
new_ver = "· ver 0.999</span>"
assert html.count(old_ver) == 1, f"old_ver count={html.count(old_ver)}"
html = html.replace(old_ver, new_ver, 1)

HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
old_sw = "const CACHE_NAME = 'struchord-v998';"
new_sw = "const CACHE_NAME = 'struchord-v999';"
assert sw.count(old_sw) == 1, f"old_sw count={sw.count(old_sw)}"
SW.write_text(sw.replace(old_sw, new_sw, 1), encoding="utf-8")

print("OK: patched STRUCHORD.html and sw.js to 0.999")
