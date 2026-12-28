#!/usr/bin/env python3
"""0.937 (B-137, запрос владельца): без обозначений длительностей.

1) Миниатюры alphaTab (сетка + Лента) печатаются с rhythmMode=Hidden:
   без штилей, лучей, флажков, точек и триольных цифр (проверено по
   вшитому UMD 1.8.4: paintBeams/paintTuplets и точки гейтятся Hidden).
   Ритм читается расположением цифр по своим моментам и счётом под
   вставкой. Окно редактора вставки отдельным путём (tabAt*) ритм цел.

2) Счёт «та и та» в сетке — на фиксированных местах: tabThumbRulerMarks
   ставит узлы по равномерной временной сетке от первой доли до конца
   последней, а не по сжатым якорям alphaTab (в Ленте счёт и так на
   фиксированной линейной сетке renderRhythmTrack — там без изменений).

Применять к 0.936 одним запуском. Версия: 0.936 -> 0.937, sw -> struchord-v937.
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

# 1) Ритм в миниатюрах выключен.
t = rep(t,
"""    // 0.881: в Ленте alphaTab больше не рисует (там свой стан), поэтому
    // картинка всегда с рёбрами — прежний вид окна редактора вставки.
    // Ставим явно: «мастерская» alphaTab одна на всех.
    tabThumbApi.settings.notation.rhythmMode = alphaTab.TabRhythmMode.ShowWithBeams;""",
"""    // 0.937: обозначения длительностей в миниатюрах не рисуем — без
    // штилей, лучей, флажков, точек и триольных цифр. Ритм читается
    // расположением цифр по своим моментам и счётом «та и та» под
    // вставкой (в сетке — мини-линейка, в Ленте — общая). Ставим явно:
    // «мастерская» alphaTab одна на всех, а окно редактора вставки идёт
    // отдельным путём (tabAt*) — там ритм остаётся как был.
    tabThumbApi.settings.notation.rhythmMode = alphaTab.TabRhythmMode.Hidden;""",
'rhythm hidden')

# 2) Счёт — по фиксированной временной сетке между крайними якорями.
t = rep(t,
"""  const steps = Math.max(1, Math.round(stepsPerBeat || 1));
  const step = 1 / steps;
  const barBeats = Math.max(1, Math.round(beatsPerBar || 4));""",
"""  const steps = Math.max(1, Math.round(stepsPerBeat || 1));
  const step = 1 / steps;
  const barBeats = Math.max(1, Math.round(beatsPerBar || 4));
  // 0.937: фиксированная временная сетка счёта — от начала первой доли до
  // конца последней (якоря alphaTab движок местами поджимает, и «та и та»
  // слипались не на своих местах).
  const listX0 = list[0].x0;
  const listX1 = list[list.length - 1].x1;""",
'ruler fixed span')

t = rep(t,
"""    const frac = Math.min(1, Math.max(0, (node - anchor.start) / anchor.dur));
    const x = anchor.x0 + frac * (anchor.x1 - anchor.x0);""",
"""    const x = listX0 + (node / totalBeats) * (listX1 - listX0);""",
'ruler fixed positions')

t = rep(t, '· ver 0.936</span>', '· ver 0.937</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v936';", "const CACHE_NAME = 'struchord-v937';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.937 APPLIED')
