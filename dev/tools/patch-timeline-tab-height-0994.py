#!/usr/bin/env python3
"""0.994: разрешить inline-таб-ячейкам Ленты (.tl-tab-gp) высоту auto,
как у таб-блоков (.tl-cell--tab-block), чтобы они не сжимались в 4.875rem."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / "STRUCHORD.html"
SW = ROOT / "sw.js"

html = HTML.read_text(encoding="utf-8")

old_css = """.tl-cell.tl-cell--tab.tl-cell--tab-block {
  height: auto;
  min-height: var(--tl-cell-height, 4.875rem);
}
.tl-cell--tab-block .tab-insert,
.tl-cell--tab-block .tab-insert-body,
.tl-cell--tab-block .tab-thumb,
.tl-cell--tab-block .tab-thumb svg {
  height: auto;
  min-height: 0;
}
.tl-cell--tab-block .tab-insert-body .tab-thumb {
  position: relative;
  inset: auto;
}"""

new_css = """/* 0.994: та же высота auto и для inline-таб-ячеек Ленты (.tl-tab-gp):
   иначе они зажимались в --tl-cell-height (4.875rem) и сжимались ниже блоков. */
.tl-cell.tl-cell--tab.tl-cell--tab-block,
.tl-cell.tl-cell--tab.tl-tab-gp {
  height: auto;
  min-height: var(--tl-cell-height, 4.875rem);
}
.tl-cell--tab-block .tab-insert,
.tl-cell--tab-block .tab-insert-body,
.tl-cell--tab-block .tab-thumb,
.tl-cell--tab-block .tab-thumb svg,
.tl-cell.tl-tab-gp .tab-insert,
.tl-cell.tl-tab-gp .tab-insert-body,
.tl-cell.tl-tab-gp .tab-thumb,
.tl-cell.tl-tab-gp .tab-thumb svg {
  height: auto;
  min-height: 0;
}
.tl-cell--tab-block .tab-insert-body .tab-thumb,
.tl-cell.tl-tab-gp .tab-insert-body .tab-thumb {
  position: relative;
  inset: auto;
}"""

assert html.count(old_css) == 1, f"old_css count={html.count(old_css)}"
html = html.replace(old_css, new_css, 1)

old_ver = "· ver 0.993</span>"
new_ver = "· ver 0.994</span>"
assert html.count(old_ver) == 1, f"old_ver count={html.count(old_ver)}"
html = html.replace(old_ver, new_ver, 1)

HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
old_sw = "const CACHE_NAME = 'struchord-v993';"
new_sw = "const CACHE_NAME = 'struchord-v994';"
assert sw.count(old_sw) == 1, f"old_sw count={sw.count(old_sw)}"
SW.write_text(sw.replace(old_sw, new_sw, 1), encoding="utf-8")

print("OK: patched STRUCHORD.html and sw.js to 0.994")
