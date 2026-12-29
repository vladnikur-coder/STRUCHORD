#!/usr/bin/env python3
"""0.1017: макет владельца (15.58) — за табом Ленты нет фона вообще.

Макет замерен попиксельно и сверен с кодом: подложка дорожки
#eceae4 ≈ --tl-track-bg светлой схемы; линии стана #4a4a5a =
--color-text-secondary; цифры #1e1e2f = --color-text-primary; черта
границы секции #2c3e66 = --color-accent; белая ячейка аккорда =
--tl-cell-bg; флажки висят ниже ряда на фоне дорожки и не достают до
боя/счёта. Всё это уже даёт 0.1016 (прозрачная таб-ячейка). Единственный
оставшийся источник чужого фона за цифрой таба Ленты — подложка
цифрового стана: --tab-digit-halo была --tl-cell-bg (белые плашки в
светлой теме, серые в тёмной — на подложке дорожки их видно). По макету:
за цифрой тот же фон дорожки. Перекрашиваем подложку Ленты и обводку
тех-знаков (h/p, бенды) в --tl-track-bg. Основной стан Ленты (alphaTab)
фона не рисует: по тёмному скриншоту владельца за цифрами сразу фон
ячейки (0.1015), плашек нет — там менять нечего. Сетка и редактор не
тронуты: у них своя подложка (--color-background-secondary и мix-ы).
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


# --------------------------------------------------------- digit halo: track bg
rep(
    "  --tab-digit-halo: var(--tl-cell-bg, var(--color-background-secondary));",
    """  /* 0.1017 (макет владельца): подложка цифры в Ленте — фон дорожки
     (--tl-track-bg), а не ячейки: за станом серого/белого фона нет
     вообще, цифра маскирует линию струны своим же фоном сцены. */
  --tab-digit-halo: var(--tl-track-bg, var(--color-background-secondary));""",
    "halo-track",
)

# ------------------------------------------- tech-sign stroke in lenta: track bg
rep(
    """.tab-insert--lenta .tab-digits-digit {
  font-family: Arial, Helvetica, sans-serif;
  font-weight: 400;
}""",
    """.tab-insert--lenta .tab-digits-digit {
  font-family: Arial, Helvetica, sans-serif;
  font-weight: 400;
}
/* 0.1017: обводка тех-знаков (h/p, бенды, акценты) в Ленте — тоже фон
   дорожки, а не --color-background-secondary: иначе вокруг знака
   остаётся светлая/серняя плашка на подложке (макет: фона нет). */
.tab-insert--lenta .tab-digits-tech-text {
  stroke: var(--tl-track-bg, var(--color-background-secondary));
}""",
    "tech-stroke-track",
)

# ------------------------------------------------------------ stale 0.881 bullet
rep(
    """   • карточка прозрачна и без рамки — цвет даёт сама клетка Ленты;
   • подложка под цифрой того же цвета, что фон клетки, иначе цифра тонула
     бы в белой плашке на цветной клетке;""",
    """   • карточка прозрачна и без рамки — цвет даёт подложка дорожки Ленты
     (0.1016: фон таб-ячейки снят; 0.1017: подложка цифры — фон дорожки);
   • подложка под цифрой того же цвета, что фон дорожки, иначе цифра
     тонула бы в белой плашке на подложке;""",
    "comment-0881",
)

# ------------------------------------------------------------------ version
rep("· ver 0.1016</span>", "· ver 0.1017</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1016';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1016';",
        "const CACHE_NAME = 'struchord-v1017';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1017 (lenta digit halo + tech stroke = track bg, per owner mock)")
