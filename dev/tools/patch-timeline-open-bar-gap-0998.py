#!/usr/bin/env python3
"""0.998: добавить зазор после открывающей двойной черты в начале песни
в Ленте (spec.feedEditor && spec.rowL === 'open'): serviceRight - 30 вместо -14.
Редактор и остальные табы не затрагиваются."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / "STRUCHORD.html"
SW = ROOT / "sw.js"

html = HTML.read_text(encoding="utf-8")

old_line = "if (Number.isFinite(serviceRight) && serviceRight > 14) offsetLeft = serviceRight - 14;"
new_line = (
    "const leftPad = (natural && spec && spec.rowL === 'open') ? 30 : 14;\n"
    "    if (Number.isFinite(serviceRight) && serviceRight > leftPad) offsetLeft = serviceRight - leftPad;"
)
count = html.count(old_line)
assert count == 3, f"expected 3 occurrences of old_line, got {count}"
html = html.replace(old_line, new_line)

old_ver = "· ver 0.997</span>"
new_ver = "· ver 0.998</span>"
assert html.count(old_ver) == 1, f"old_ver count={html.count(old_ver)}"
html = html.replace(old_ver, new_ver, 1)

HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
old_sw = "const CACHE_NAME = 'struchord-v997';"
new_sw = "const CACHE_NAME = 'struchord-v998';"
assert sw.count(old_sw) == 1, f"old_sw count={sw.count(old_sw)}"
SW.write_text(sw.replace(old_sw, new_sw, 1), encoding="utf-8")

print("OK: patched STRUCHORD.html and sw.js to 0.998")
