#!/usr/bin/env python3
"""0.1014: свисающий таб без фона ячейки (вариант 1 владельца).

По обсуждению скачка на стыке аккорд–таб: серый прямоугольник фона
свисающей части (0.1009) визуально выступает ниже ряда аккордов
ступенькой. Пробуем по очереди с владельцем: сначала вариант 1 —
свисающей части таба свой фон не даём (вставка прозрачна, как до
0.1009): стан продолжается вниз на фоне полосы ритма, серого выступа
нет. Размер стана, высота ряда, clip-path, подсветка/курсRAM над табом
и полоса ритма (0.1002) не изменены.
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
    """/* 0.1009: свисающая часть таба — на фоне ячейки и поверх полосы ритма:
   вставка непрозрачна цветом ячейки (внутри ячейки тот же цвет — шва
   нет), стэкинг ячейки (z-index 1) держит её над полосой без z-index.
   Полоса при этом как в 0.1002: таб свисает в зону стрелок и не доходит
   до линии счёта. */
.tl-cell.tl-tab-gp .tab-insert--lenta {
  background: var(--tl-cell-bg);
}""",
    """/* 0.1014: свисающая часть таба — БЕЗ фона ячейки (вариант 1 по
   обсуждению скачка на стыке аккорд–таб): вставка прозрачна, стан
   продолжается вниз на фоне полосы ритма — серой ступеньки ниже ряда
   нет. Фон ячейки из 0.1009 снят; сам стан, высота ряда, clip-path
   и слои подсветки/курсора поверх таба не изменены. */""",
    "hang-bg-remove",
)

rep("· ver 0.1013</span>", "· ver 0.1014</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1013';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1013';",
        "const CACHE_NAME = 'struchord-v1014';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1014 (hanging tab transparent, no cell bg step)")
