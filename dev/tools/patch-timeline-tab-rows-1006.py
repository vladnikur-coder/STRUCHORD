#!/usr/bin/env python3
"""0.1006: откат растяжения аккордов из 0.1005 (по макету владельца).

В 0.1005 аккордные ячейки стали тянуться на высоту строки — владелец
показал замером макета, что это не то: в его макете аккордный ряд
остаётся фиксированной компактной высоты, а обрезанный под флажки
таб-блок свисает ниже аккордов; ритм-полоса Ленты идёт уже под
таб-блоком (высота дорожки = самый высокий элемент строки). Обрезка
viewBox из 0.1005 остаётся как есть. Возвращаем .tl-cell фиксированную
высоту из --tl-cell-height (главное правило + три медиа-брейкпоинта).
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
    """  /* 0.1005: высота — минимум; клетка тянется на высоту строки квадрата
     (align-items: stretch), чтобы низ аккорда стоял на уровне низа
     обрезанного таб-блока (макет владельца). Имя центрирует flex клетки. */
  height: auto;
  min-height: var(--tl-cell-height, 4.875rem);""",
    """  /* 0.1006: аккордный ряд — снова фиксированная высота (откат растяжения
     0.1005 по макету владельца): таб-блок, обрезанный под флажки в 0.1005,
     может свисать ниже аккордов; ритм-полоса идёт под самым высоким
     элементом строки. */
  height: var(--tl-cell-height, 4.875rem);""",
    "css-cell-main-revert",
)
for var in ("3.75rem", "3rem", "2.75rem"):
    rep(
        f"""    --tl-cell-height: {var};
    height: auto;""",
        f"""    --tl-cell-height: {var};
    height: var(--tl-cell-height);""",
        f"css-cell-media-{var}",
    )

rep("· ver 0.1005</span>", "· ver 0.1006</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1005';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1005';",
        "const CACHE_NAME = 'struchord-v1006';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1006 (chord stretch reverted, crop kept)")
