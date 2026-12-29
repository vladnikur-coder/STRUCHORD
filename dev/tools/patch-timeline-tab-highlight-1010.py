#!/usr/bin/env python3
"""0.1010: подсветка такта таба — в тоне активной аккордовой ячейки.

Было: жёсткий rgba(255,235,130,0.42) для всех тем — слишком ярко,
закрашивает цифры, струны и штили. Стало (ориентиры владельца,
проверены в браузере): тон — переменная темы --color-accent-warm-rgb
(та же, что у .tl-cell.tl-active во всех цветовых схемах), сила и
blend по варианту темы: светлая rgba(...,0.13) + multiply, тёмная
rgba(...,0.17) + screen (html[data-theme='dark']). Под multiply тёмные
цифры/сетка стана в светлой теме не теряют контраст, под screen в
тёмной светлые глифы остаются светлыми. Размеры и положение подсветки
не изменены (JS по-прежнему ставит left/width/top/bottom).
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / "STRUCHORD.html"
SW = ROOT / "sw.js"

html = HTML.read_text(encoding="utf-8")


def rep(old, new, label):
    global html
    n = html.count(old)
    assert n == 1, f"{label}: count={n}"
    html = html.replace(old, new, 1)


rep(
    """.tl-tab-bar-highlight {
  /* 0.1009: над непрозрачной вставкой — подсветка поверх свисающего таба. */
  z-index: 2;
  left: 0;
  width: 0;
  background: rgba(255, 235, 130, 0.42);
}""",
    """.tl-tab-bar-highlight {
  /* 0.1009: над непрозрачной вставкой — подсветка поверх свисающего таба.
     0.1010: тот же тон и сила, что у активной аккордовой ячейки
     (.tl-cell.tl-active) — через переменную темы, а не фиксированным
     цветом: светлый вариант rgba(warm,.13) с multiply (ориентир
     rgba(255,190,60,.13)), тёмный — правилом ниже. Под multiply
     цифры/струны/штилы контраст не теряют. */
  z-index: 2;
  left: 0;
  width: 0;
  background: rgba(var(--color-accent-warm-rgb), 0.13);
  mix-blend-mode: multiply;
}
/* 0.1010: тёмный вариант темы — screen вместо multiply, чуть плотнее
   (ориентир rgba(255,178,62,.17)); тон — та же переменная темы. */
html[data-theme='dark'] .tl-tab-bar-highlight {
  background: rgba(var(--color-accent-warm-rgb), 0.17);
  mix-blend-mode: screen;
}""",
    "highlight-theme-color",
)

rep("· ver 0.1009</span>", "· ver 0.1010</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1009';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1009';",
        "const CACHE_NAME = 'struchord-v1010';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1010 (tab highlight uses theme warm accent)")
