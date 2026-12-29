#!/usr/bin/env python3
"""0.1011: в Ленте нативный tooltip таба по наведению не появляется.

Решение владельца: «пусть при наведении мыши на табы не появляется эта
плашка» («Таб занимает 4 такта, 23 ноты»). Плашка — нативный title
карточки .tab-insert (titleText в renderTabInsertHtml). В Ленте
(inTimeline) атрибут title больше не ставится; aria-label с той же
справкой остаётся (доступность, без визуальной плашки). В сетке и
окне редактора title не изменён.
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
    """  const titleText = (editorEngine ? durationText : spanText + ', ' + count + ' ' + noteWord) + foreignNote;""",
    """  const titleText = (editorEngine ? durationText : spanText + ', ' + count + ' ' + noteWord) + foreignNote;
  // 0.1011: в Ленте нативный tooltip по наведению не показываем (решение
  // владельца) — та же справка остаётся в aria-label без плашки.
  const titleAttr = inTimeline ? '' : `title="${titleText}"`;""",
    "title-attr-const",
)
rep(
    """    (canEdit ? `onclick="if(typeof isResizing==='undefined'||!isResizing){event.stopPropagation();${openCall}}" ` : '') + `title="${titleText}">` +""",
    """    (canEdit ? `onclick="if(typeof isResizing==='undefined'||!isResizing){event.stopPropagation();${openCall}}" ` : '') + `${titleAttr}>` +""",
    "title-attr-use",
)

rep("· ver 0.1010</span>", "· ver 0.1011</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1010';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1010';",
        "const CACHE_NAME = 'struchord-v1011';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1011 (no tab hover tooltip in timeline)")
