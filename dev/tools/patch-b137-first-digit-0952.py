#!/usr/bin/env python3
"""0.952 (B-137, репорт владельца по снимку 0.951): первая цифра таба
не видна — остался штиль без цифры слева у первой доли.

Причина: фильтр текстов служебной зоны в tabThumbSvgForCell резал по
левому краю текста (x < serviceRight - 6), а x у alphaTab — левый край:
первая цифра «10» с центром на первой доле целиком уезжала под порог
и удалялась. Режем по центру глифа (x + ширина/2 < serviceRight - 6):
первая цифра с центром на доле сохраняется, ключ/размер левее — нет.

Применять к 0.951 одним запуском. Версия: 0.951 -> 0.952, sw -> struchord-v952.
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
"""    clone.querySelectorAll('text').forEach((tel) => {
      const x = parseFloat(tel.getAttribute('x'));
      if (Number.isFinite(x) && x < serviceRight - 6) tel.remove();
    });""",
"""    clone.querySelectorAll('text').forEach((tel) => {
      const x = parseFloat(tel.getAttribute('x'));
      if (!Number.isFinite(x)) return;
      // 0.952: режем по центру глифа, а не по левому краю: x у alphaTab —
      // левый край текста, и первая цифра «10» с центром на первой доле
      // целиком уезжала под порог −6 и удалялась (штиль без цифры).
      const tw = (tel.textContent || '').trim().length * 9;
      if (x + tw / 2 < serviceRight - 6) tel.remove();
    });""",
'service text filter by glyph center')

t = rep(t, '· ver 0.951</span>', '· ver 0.952</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v951';", "const CACHE_NAME = 'struchord-v952';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.952 APPLIED')
