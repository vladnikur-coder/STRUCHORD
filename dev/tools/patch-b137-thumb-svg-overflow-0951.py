#!/usr/bin/env python3
"""0.951 (B-137, репорт владельца по снимку 0.950): балки чуть-чуть
обрезаны снизу. Нужно исправить, не меняя размер ячейки и масштаб стана.

Причина: миниатюры печатаются с systemPaddingBottom=0, балки сидят у
нижней кромки viewBox, и viewport SVG их чуть-чуть срезает. Лечение
безlayout-изменений: overflow:visible у картинки — выступающие части
балок дорисовываются в уже существующий нижний паддинг карточки
(0.4375rem у --noruler), размер ячейки и масштаб стана не меняются.

Применять к 0.950 одним запуском. Версия: 0.950 -> 0.951, sw -> struchord-v951.
"""
import pathlib
import sys

HTML = pathlib.Path('STRUCHORD.html')
SW = pathlib.Path('sw.js')


def rep(text, old, new, label):
    n = text.count(old)
    if n != 1:
        print(f'FAIL {label}: найдено {n} (нужно 1)')
        sys.exit(1)
    print(f'ok {label}')
    return text.replace(old, new)


t = HTML.read_text(encoding='utf-8')

t = rep(t,
""".tab-insert-body .tab-thumb { position: absolute; inset: 0; display: block; pointer-events: none; }
.tab-insert-body .tab-thumb svg { width: 100%; height: 100%; display: block; }""",
""".tab-insert-body .tab-thumb { position: absolute; inset: 0; display: block; pointer-events: none; }
/* 0.951: балки у нижней кромки viewBox не режем — svg дорисовывает их
   в существующий нижний паддинг карточки; размер ячейки и масштаб
   стана не меняются. */
.tab-insert-body .tab-thumb svg { width: 100%; height: 100%; display: block; overflow: visible; }""",
'svg overflow visible')

t = rep(t, '· ver 0.950</span>', '· ver 0.951</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v950';", "const CACHE_NAME = 'struchord-v951';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.951 APPLIED')
