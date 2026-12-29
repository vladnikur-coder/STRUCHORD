#!/usr/bin/env python3
"""0.996: единый путь геометрии подсветки для всех табов Ленты (.tl-tab-gp)
без разделения на tl-cell--tab-block и inline-ячейки. Редактор не затрагивается."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / "STRUCHORD.html"
SW = ROOT / "sw.js"

html = HTML.read_text(encoding="utf-8")

old_geo = "  const naturalBlock = cell.classList.contains('tl-cell--tab-block');"
new_geo = (
    "  // 0.996: единый путь для всех табов Ленты (.tl-tab-gp) — и блоков, и\n"
    "  // inline-ячеек: точный svg.getBoundingClientRect() без расхождения подсветки.\n"
    "  const naturalBlock = cell.classList.contains('tl-tab-gp');"
)
assert html.count(old_geo) == 1, f"old_geo count={html.count(old_geo)}"
html = html.replace(old_geo, new_geo, 1)

old_ver = "· ver 0.995</span>"
new_ver = "· ver 0.996</span>"
assert html.count(old_ver) == 1, f"old_ver count={html.count(old_ver)}"
html = html.replace(old_ver, new_ver, 1)

HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
old_sw = "const CACHE_NAME = 'struchord-v995';"
new_sw = "const CACHE_NAME = 'struchord-v996';"
assert sw.count(old_sw) == 1, f"old_sw count={sw.count(old_sw)}"
SW.write_text(sw.replace(old_sw, new_sw, 1), encoding="utf-8")

print("OK: patched STRUCHORD.html and sw.js to 0.996")
