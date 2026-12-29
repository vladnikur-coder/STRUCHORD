#!/usr/bin/env python3
"""0.1013: плашка-подсказка таба — не в ячейках (уточнение владельца).

Владелец уточнил «я имею ввиду в ячейках»: снятие атрибута title с
карточки .tab-insert относится к ячейкам сетки (isCell), а не к окну
редактора. Условие titleAttr: (inTimeline || isCell) ? '' : title=...
— в Ленте и в ячейках сетки нативный tooltip при наведении не
появляется (aria-label сохранён); окну редактора возвращён прежний
title (откат редакторской части 0.1012). Отдельные таб-блоки сетки
(!isCell) — title как прежде.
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
    """  // 0.1011: в Ленте нативный tooltip по наведению не показываем (решение
  // владельца) — та же справка остаётся в aria-label без плашки.
  // 0.1012: то же в превью окна редактора вставки («в редакторе тоже»).
  const titleAttr = (inTimeline || editorEngine) ? '' : `title="${titleText}"`;""",
    """  // 0.1011: в Ленте нативный tooltip по наведению не показываем (решение
  // владельца) — та же справка остаётся в aria-label без плашки.
  // 0.1013: уточнение владельца — имелось в виду в ЯЧЕЙКАХ (isCell, сетка):
  // там title тоже снят; превью редактора (0.1012) возвращено как было.
  const titleAttr = (inTimeline || isCell) ? '' : `title="${titleText}"`;""",
    "title-attr-cells",
)

rep("· ver 0.1012</span>", "· ver 0.1013</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1012';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1012';",
        "const CACHE_NAME = 'struchord-v1013';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1013 (no tab hover tooltip in cells; editor restored)")
