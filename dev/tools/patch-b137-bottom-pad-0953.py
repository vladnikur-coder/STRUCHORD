#!/usr/bin/env python3
"""0.953 (B-137, репорт владельца по снимку 0.952): штиль последней
ноты (половинная) выглядит обрезанным по нижней кромке картинки —
все штили и балки кончаются точно на кромке (замер по снимку: все
концы штилей на одной глубине = низ SVG), потому что миниатюры
печатаются с нулевыми systemPaddingBottom/lastSystemPaddingBottom.

Лечение: сетке (spec.dur) нижний запас системы 12 вместо 0 — штили/
балки заканчиваются внутри картинки с белым запасом. Масштаб стана
не меняется (картинки вписываются по ширине), блок-карточка выше
на ~12 px в рендер-масштабе. Лента и превью редактора — прежние нули.

Применять к 0.952 одним запуском. Версия: 0.952 -> 0.953, sw -> struchord-v953.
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
"""    tabThumbApi.settings.display.systemPaddingBottom = 0;
    tabThumbApi.settings.display.lastSystemPaddingBottom = 0;""",
"""    // 0.953: сетке нижний запас системы 12 — штили и балки заканчиваются
    // внутри картинки с белым запасом, а не точно по её нижней кромке
    // (штиль половинной последней ноты выглядел обрезанным). Лента и
    // превью редактора — прежние нули.
    const thumbBottomPad = spec && spec.dur ? 12 : 0;
    tabThumbApi.settings.display.systemPaddingBottom = thumbBottomPad;
    tabThumbApi.settings.display.lastSystemPaddingBottom = thumbBottomPad;""",
'bottom pad for dur specs')

t = rep(t, '· ver 0.952</span>', '· ver 0.953</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v952';", "const CACHE_NAME = 'struchord-v953';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.953 APPLIED')
