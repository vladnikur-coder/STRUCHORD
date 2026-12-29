#!/usr/bin/env python3
"""0.997: в tabThumbNaturalTimeline первый такт подсвечивается от левого края
ячейки (x0 = off) вместо сдвига под первую цифру. Курсор и редактор не тронуты."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / "STRUCHORD.html"
SW = ROOT / "sw.js"

html = HTML.read_text(encoding="utf-8")

old_bars = """  const bars = starts.map((bar, index) => {
    const next = starts[index + 1];
    return {
      start: bar.start * ratio,
      end: next ? next.start * ratio : visualBeats,
      x0: off + bar.frac * spanB,
      x1: next ? off + next.frac * spanB : off + spanB,
    };
  }).filter((bar) => bar.end > bar.start && bar.x1 >= bar.x0);"""

new_bars = """  const bars = starts.map((bar, index) => {
    const next = starts[index + 1];
    return {
      start: bar.start * ratio,
      end: next ? next.start * ratio : visualBeats,
      // 0.997: первый такт фрагмента Ленты подсвечивается от левого края ячейки,
      // а не от первой цифры; курсор (points) остаётся на точных нотах.
      x0: index === 0 ? off : off + bar.frac * spanB,
      x1: next ? off + next.frac * spanB : off + spanB,
    };
  }).filter((bar) => bar.end > bar.start && bar.x1 >= bar.x0);"""

assert html.count(old_bars) == 1, f"old_bars count={html.count(old_bars)}"
html = html.replace(old_bars, new_bars, 1)

old_ver = "· ver 0.996</span>"
new_ver = "· ver 0.997</span>"
assert html.count(old_ver) == 1, f"old_ver count={html.count(old_ver)}"
html = html.replace(old_ver, new_ver, 1)

HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
old_sw = "const CACHE_NAME = 'struchord-v996';"
new_sw = "const CACHE_NAME = 'struchord-v997';"
assert sw.count(old_sw) == 1, f"old_sw count={sw.count(old_sw)}"
SW.write_text(sw.replace(old_sw, new_sw, 1), encoding="utf-8")

print("OK: patched STRUCHORD.html and sw.js to 0.997")
