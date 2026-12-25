#!/usr/bin/env python3
"""0.944 (B-137, по репорту владельца «в ленте ещё не сходится»): единая
функция времени — и для одного такта.

Диагностика: многотактные блоки в сетке сошлись (0.940-0.942), а в Ленте
нет. Клетка Ленты с табом на один такт — самый частый случай — шла без
перераспределения: tabThumbBarRemap возвращал null при bars.length < 2,
цифры оставались на местах раскладки alphaTab, а счёт Ленты шёл линейно
от onX к правому краю — внутри такта цифры и подписи расходились (тот же
дефект, что 0.942 чинил для многотактных). Геометрия клетки Ленты нулевая
(поля убраны в 0.883), letterbox в renderRhythmTrack считается верно —
дело было именно в одноклассных тактах без timeX.

Лечение: tabThumbBarRemap работает и для одного такта: контрольные точки
— черта такта (barX) на левой границе, якоря долей на функцию времени
(d — inset единственного такта), конец на правом крае. Пустой такт
(все доли placeholder) по-прежнему без отображения. Мини-линейка сетки
и точки «1» Ленты для одноклассного таба идут той же timeX.

Применять к 0.943 одним запуском. Версия: 0.943 -> 0.944, sw -> struchord-v944.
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
"""// внутренние границы. Один такт — перераспределять нечего (null).""",
"""// внутренние границы. Один такт перераспределяется по той же функции
// времени (0.944): без этого цифры одноклеточного таба в Ленте
// расходились со счётом внутри такта.""",
'header comment one bar')

t = rep(t,
"""  if (bars.length < 2) return null;""",
"""  if (bars.length < 1) return null;""",
'one bar remap enabled')

t = rep(t, '· ver 0.943</span>', '· ver 0.944</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v943';", "const CACHE_NAME = 'struchord-v944';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.944 APPLIED')
