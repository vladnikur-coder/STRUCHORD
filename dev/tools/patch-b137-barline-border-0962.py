#!/usr/bin/env python3
"""0.962 (B-137, репорт владельца по снимку 00.36.27 со стрелками):
черта всё ещё не по границе ячейки — между чертой и бежевой границей
клетки ~9 px: правое поле карточки ячейки 0.375rem и межклеточный
зазор сетки 0.125rem.

Лечение (только CSS сеточных ячеек, не Лента): у .tab-insert--cell
padding-right в 0, а тело картинки вытягивается margin-right
-0.125rem в межклеточный зазор — правый край картинки (= крайняя
черта, 0.961) совпадает с границей ячейки. Все величины в rem —
при зуме интерфейса пропорция сохраняется. Блоки, Лента и окно
редактора не тронуты.

Применять к 0.961 одним запуском. Версия: 0.961 -> 0.962, sw -> struchord-v962.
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
"  padding: 0.3125rem 0.375rem 1.375rem;",
"  /* 0.962: правого поля нет — крайняя черта проходит по границе ячейки. */\n  padding: 0.3125rem 0 1.375rem;",
'cell padding right zero')

t = rep(t,
".tab-insert-body { position: relative; height: 5.5rem; flex: 1 1 auto; min-height: 4.75rem; }",
""".tab-insert-body { position: relative; height: 5.5rem; flex: 1 1 auto; min-height: 4.75rem; }
/* 0.962: тело сеточной ячейки вытянуто в межклеточный зазор (0.125rem) —
   правый край картинки (= крайняя черта) ровно по границе ячейки.
   Лента (tab-insert--lenta) исключена: там линейка по долям картинки. */
.tab-insert--cell:not(.tab-insert--lenta) .tab-insert-body { margin-right: -0.125rem; }""",
'body margin into gap')

t = rep(t, '· ver 0.961</span>', '· ver 0.962</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v961';", "const CACHE_NAME = 'struchord-v962';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.962 APPLIED')
