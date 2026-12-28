#!/usr/bin/env python3
"""0.961 (B-137, репорт владельца по снимку 23.53.12 после 0.960):
крайняя черта НЕ по границе ячейки — между чертой и границей белая
полоса (в средней клетке ~25 CSS px).

Диагноз (живой Chromium): в сеточных ячейках тело карточки —
фиксированный бокс (высота строки квадрата), картинка вписывается
meet'ом по центру. Когда пропорции бокса шире картинки, остаётся
letterbox с полями по бокам — черта не доходит до границы ячейки
(замер: 19 px в клетке 212x120; в широкой карточке 1.15 px).

Лечение: сеточным ячейкам (spec.cell) — preserveAspectRatio
xMaxYMid meet: картинка прижимается к правому краю бокса, черта
ровно по границе ячейки. Линии стана слева уходят за левую кромку
viewBox (overflow visible) и обрезаются overflow:hidden квадрата —
как сейчас. Лента (линейка по долям картинки), блоки и превью
редактора не тронуты.

Применять к 0.960 одним запуском. Версия: 0.960 -> 0.961, sw -> struchord-v961.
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
"function tabThumbSvgForCell(svgEl, outFretList = '', offsetLeft = 0, serviceRight = 0, barRemap = null, firstBeatX0 = 0, songEnd = false) {",
"function tabThumbSvgForCell(svgEl, outFretList = '', offsetLeft = 0, serviceRight = 0, barRemap = null, firstBeatX0 = 0, songEnd = false, alignRight = false) {",
'signature')

t = rep(t,
"  clone.setAttribute('preserveAspectRatio', 'xMidYMid meet');",
"""  // 0.961: сеточной ячейке картинка прижимается к правому краю бокса —
  // крайняя черта ровно по границе ячейки без letterbox-поля справа.
  clone.setAttribute('preserveAspectRatio', alignRight ? 'xMaxYMid meet' : 'xMidYMid meet');""",
'align right')

t = rep(t,
"const svg = tabThumbSvgForCell(svgEl, encodeURIComponent(JSON.stringify(outList)), offsetLeft, serviceRight, barRemap, firstBeatX0, !!(spec && spec.end));",
"const svg = tabThumbSvgForCell(svgEl, encodeURIComponent(JSON.stringify(outList)), offsetLeft, serviceRight, barRemap, firstBeatX0, !!(spec && spec.end), !!(spec && spec.cell));",
'payload alignRight')

t = rep(t,
"const key = [spec.th, spec.b, spec.t, spec.i || '', spec.g || '', width, spec.nat ? 1 : 0, spec.dur ? 1 : 0, spec.end ? 1 : 0, JSON.stringify(spec.n)].join('|');",
"const key = [spec.th, spec.b, spec.t, spec.i || '', spec.g || '', width, spec.nat ? 1 : 0, spec.dur ? 1 : 0, spec.end ? 1 : 0, spec.cell ? 1 : 0, JSON.stringify(spec.n)].join('|');",
'cache key cell')

t = rep(t,
"""  const thumbSpecObj = tabThumbSpecFrom(notes, beats, effTs, domain);
  if (!inTimeline && !editorEngine) { thumbSpecObj.nat = 1; thumbSpecObj.dur = 1; }""",
"""  const thumbSpecObj = tabThumbSpecFrom(notes, beats, effTs, domain);
  if (!inTimeline && !editorEngine) { thumbSpecObj.nat = 1; thumbSpecObj.dur = 1; }
  // 0.961: только сеточной ячейке — картинка к правому краю (черта по
  // границе ячейки). Ленте нужна прежняя центровка (линейка по долям).
  if (isCell && !inTimeline && !editorEngine) thumbSpecObj.cell = 1;""",
'spec cell flag')

t = rep(t, '· ver 0.960</span>', '· ver 0.961</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v960';", "const CACHE_NAME = 'struchord-v961';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.961 APPLIED')
