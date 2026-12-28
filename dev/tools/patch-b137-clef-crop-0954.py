#!/usr/bin/env python3
"""0.954 (B-137, репорт владельца по снимку 0.953): в узких ячейках
остался размер «4/4» (и буквы ключа у кромки), хотя служебную зону
мы срезаем везде. Кадрирование считалось от левого края первого бита
(firstX0 - 6), а в узкой клетке alphaTab сжимает систему — край бита
оказывается левее размера, и «4/4» попадал в картинку.

Лечение: левую кромку кадрирования считаем от центра первой ноты
(serviceRight - 14; запас 14 px — полуширина двухзначной цифры при
масштабе 1.26): размер и ключ оказываются левее кромки и в узкой
клетке, первая цифра сохраняется. Фолбэк на прежнюю логику сохранён.

Применять к 0.953 одним запуском. Версия: 0.953 -> 0.954, sw -> struchord-v954.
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
"""  const anchors = tabThumbBeatAnchors(built);
  let offsetLeft = 0;
  if (anchors.length) {
    let first = Infinity;
    for (const a of anchors) if (a.x0 < first) first = a.x0;
    if (Number.isFinite(first) && first > 8) offsetLeft = first - 6;
  }""",
"""  const anchors = tabThumbBeatAnchors(built);
  let offsetLeft = 0;
  let serviceRight = Infinity;
  if (anchors.length) {
    let first = Infinity;
    for (const a of anchors) {
      if (a.x0 < first) first = a.x0;
      const onX = Number.isFinite(a.onX) ? a.onX : a.x0;
      if (Number.isFinite(onX) && onX < serviceRight) serviceRight = onX;
    }
    // 0.954: кромку кадрирования считаем от центра первой ноты, а не от
    // левого края бита: в узкой клетке alphaTab сжимает систему, край
    // бита оказывается левее размера, и «4/4» оставался в картинке
    // (снимок владельца). Запас 14 px — полуширина двухзначной цифры.
    if (Number.isFinite(serviceRight) && serviceRight > 14) offsetLeft = serviceRight - 14;
    else if (Number.isFinite(first) && first > 8) offsetLeft = first - 6;
  }
  if (!Number.isFinite(serviceRight)) serviceRight = 0;""",
'crop offset from first note center')

t = rep(t,
"""  let serviceRight = Infinity;
  for (const a of anchors) {
    const onX = Number.isFinite(a.onX) ? a.onX : a.x0;
    if (Number.isFinite(onX) && onX < serviceRight) serviceRight = onX;
  }
  if (!Number.isFinite(serviceRight)) serviceRight = 0;
""",
"",
'remove duplicate serviceRight block')

t = rep(t, '· ver 0.953</span>', '· ver 0.954</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v953';", "const CACHE_NAME = 'struchord-v954';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.954 APPLIED')
