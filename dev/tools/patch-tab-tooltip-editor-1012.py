#!/usr/bin/env python3
"""0.1012: плашка-подсказка таба убрана также в окне редактора вставки.

Продолжение 0.1011: владелец — «в редакторе тоже». Условие отсутствия
атрибута title на карточке .tab-insert расширено с Ленты (inTimeline)
на превью окна редактора (editorEngine): там titleAttr = '' и нативный
tooltip при наведении не появляется; aria-label сохранён. В сетке
(не Лента и не редактор) title не изменён.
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
  const titleAttr = inTimeline ? '' : `title="${titleText}"`;""",
    """  // 0.1011: в Ленте нативный tooltip по наведению не показываем (решение
  // владельца) — та же справка остаётся в aria-label без плашки.
  // 0.1012: то же в превью окна редактора вставки («в редакторе тоже»).
  const titleAttr = (inTimeline || editorEngine) ? '' : `title="${titleText}"`;""",
    "title-attr-editor",
)

rep("· ver 0.1011</span>", "· ver 0.1012</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1011';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1011';",
        "const CACHE_NAME = 'struchord-v1012';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1012 (no tab hover tooltip in editor either)")
