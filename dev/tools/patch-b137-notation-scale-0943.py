#!/usr/bin/env python3
"""0.943 (B-137, поправка владельца к критерию 5): масштаб нотации
миниатюр 1 -> 1.26, чтобы цифры ладов были не меньше 12 px.

Замер по снимку владельца: высота глифа цифры в блоке — 9.5 CSS px
(одинаковая у всех цифр), до критерия «не меньше 12 px» не хватает
x1.26. Владелец выбрал масштаб нотации целиком (display.scale),
отдельной настройки кегля цифр в alphaTab 1.8.4 нет. Глифы при этом
не растягиваются: меняется только масштаб нотации, перераспределение
по-прежнему только сдвигает (0.940-0.942). Отдельной настройки кегля
цифр не вводим; налезания (двузначные шестнадцатые в самом широком
блоке идут шагом ~14.4 px при ширине цифры ~15.8 px) не прячем
уменьшением — случай виден владельцу по снимку.

Меняется только tabThumbApi (миниатюры сетки/Ленты): окно редактора
вставки живёт на tabAtApi со своим зумом и не тронуто; звук и формат
данных не меняются.

Применять к 0.942 одним запуском. Версия: 0.942 -> 0.943, sw -> struchord-v943.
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
"""    tabThumbApi.settings.display.scale = 1;""",
"""    // 0.943: масштаб нотации миниатюр 1.26 — цифры ладов не меньше 12 px
    // на экране (замер по снимку владельца: было 9.5 CSS px в блоке).
    // Глифы при перераспределении по-прежнему только сдвигаются.
    tabThumbApi.settings.display.scale = 1.26;""",
'thumb notation scale 1.26')

t = rep(t, '· ver 0.942</span>', '· ver 0.943</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v942';", "const CACHE_NAME = 'struchord-v943';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.943 APPLIED')
