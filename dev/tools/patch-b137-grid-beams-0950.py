#!/usr/bin/env python3
"""0.950 (B-137, репорт владельца по снимкам 0.949): в сетке восьмые не
объединяются — каждая идёт с флажком на длинном штиле, эталон владельца
(третьё фото) — балки парами под станом, как в GP.

Причина в таб-рендерере alphaTab: drawBeamHelperAsFlags при
ShowWithBeams возвращает true всегда — каждая группа долей рисуется
флажками; балки (группы >1 доли) даёт ShowWithBars, в него же
Automatic резолвится на таб-стане без обычной нотации. Масштаб 1.26
и цифры не трогаем: балки вместо флажков сами компактнее по высоте.

Применять к 0.949 одним запуском. Версия: 0.949 -> 0.950, sw -> struchord-v950.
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
"""    // 0.937/0.949: длительности в миниатюрах. Сетке (spec.dur, решение
    // владельца) ритм рисует сам alphaTab — штили, балки и флажки, как
    // в окне редактора; Лента и превью редактора пока без ритма, их
    // счёт читается линейкой. Ставим явно в обе стороны: «мастерская»
    // одна на всех, а окно редактора вставки идёт отдельным путём
    // (tabAt*) — там ритм остаётся как был и здесь не тронут.
    tabThumbApi.settings.notation.rhythmMode = spec && spec.dur
      ? alphaTab.TabRhythmMode.ShowWithBeams
      : alphaTab.TabRhythmMode.Hidden;""",
"""    // 0.937/0.949/0.950: длительности в миниатюрах. Сетке (spec.dur)
    // ритм рисует alphaTab; в таб-стане это ShowWithBars — восьмые
    // объединяются балками под станом, как в GP (ShowWithBeams там
    // рисует флажок на каждой доле, Automatic на таб-стане без
    // обычной нотации резолвится в те же балки). Лента и превью
    // редактора пока без ритма, их счёт читается линейкой. Ставим
    // явно в обе стороны: «мастерская» одна на всех, окно редактора
    // идёт отдельным путём (tabAt*) и здесь не тронуто.
    tabThumbApi.settings.notation.rhythmMode = spec && spec.dur
      ? alphaTab.TabRhythmMode.ShowWithBars
      : alphaTab.TabRhythmMode.Hidden;""",
'grid rhythm ShowWithBars')

t = rep(t, '· ver 0.949</span>', '· ver 0.950</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v949';", "const CACHE_NAME = 'struchord-v950';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.950 APPLIED')
