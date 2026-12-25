#!/usr/bin/env python3
"""0.949 (B-137, решение владельца): из таб-ячеек сетки убираем свою
линейку счёта («та и та» и засечки), длительности возвращает alphaTab.

Сетка (spec.nat) получает флаг spec.dur: ритм печатается ShowWithBeams
(как в окне редактора, отдельным путём tabAt* не тронуто), разметка
линейки не строится, пейлоад отдаёт пустые ticks/subticks/counts.
Лента и превью редактора прежним путём (Hidden + линейка) до своих
шагов. CSS: у карточек без линейки нижний паддинг уменьшен; у блоков
тело растёт за картинкой с длительностями (:has(.tab-thumb)).
Ключ кэша миниатюр дополнен nat/dur — сетка и Лента с одними нотами
печатаются по-разному и не должны делить запись кэша.

Применять к 0.948 одним запуском. Версия: 0.948 -> 0.949, sw -> struchord-v949.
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
""".chord-wrapper--tab:hover .tab-insert--cell {
  background: color-mix(in srgb, var(--color-accent) 8%, var(--color-background-secondary));
}""",
""".chord-wrapper--tab:hover .tab-insert--cell {
  background: color-mix(in srgb, var(--color-accent) 8%, var(--color-background-secondary));
}
/* 0.949: сетка без своей линейки счёта — нижний паддинг под неё не нужен;
   у блоков картинка с длительностями выше стана, тело растёт за ней
   (до загрузки картинки высота прежняя — заглушка на месте). */
.tab-insert--noruler { padding-bottom: 0.4375rem; }
.tab-insert--noruler:not(.tab-insert--cell) .tab-insert-body:has(.tab-thumb) { height: auto; min-height: 0; }
.tab-insert--noruler:not(.tab-insert--cell) .tab-thumb { position: relative; inset: auto; }""",
'css noruler')

t = rep(t,
"""    // 0.937: обозначения длительностей в миниатюрах не рисуем — без
    // штилей, лучей, флажков, точек и триольных цифр. Ритм читается
    // расположением цифр по своим моментам и счётом «та и та» под
    // вставкой (в сетке — мини-линейка, в Ленте — общая). Ставим явно:
    // «мастерская» alphaTab одна на всех, а окно редактора вставки идёт
    // отдельным путём (tabAt*) — там ритм остаётся как был.
    tabThumbApi.settings.notation.rhythmMode = alphaTab.TabRhythmMode.Hidden;""",
"""    // 0.937/0.949: длительности в миниатюрах. Сетке (spec.dur, решение
    // владельца) ритм рисует сам alphaTab — штили, балки и флажки, как
    // в окне редактора; Лента и превью редактора пока без ритма, их
    // счёт читается линейкой. Ставим явно в обе стороны: «мастерская»
    // одна на всех, а окно редактора вставки идёт отдельным путём
    // (tabAt*) — там ритм остаётся как был и здесь не тронут.
    tabThumbApi.settings.notation.rhythmMode = spec && spec.dur
      ? alphaTab.TabRhythmMode.ShowWithBeams
      : alphaTab.TabRhythmMode.Hidden;""",
'rhythm gate by spec.dur')

t = rep(t,
"""  const ruler = tabThumbRulerHtml(built, spec, svgWidth, offsetLeft);""",
"""  // 0.949: сетке (spec.dur) своя линейка не нужна — ритм читается по
  // нотам; счёт и засечки остаются превью редактора (Ленте их рисует
  // общая линейка по точкам bars).
  const ruler = spec && spec.dur
    ? { ticks: '', subticks: '', counts: '' }
    : tabThumbRulerHtml(built, spec, svgWidth, offsetLeft);""",
'ruler gate by spec.dur')

t = rep(t,
"""    const key = [spec.th, spec.b, spec.t, spec.i || '', spec.g || '', width, JSON.stringify(spec.n)].join('|');""",
"""    // 0.949: nat/dur в ключе — сетка и Лента с одними нотами печатаются
    // по-разному (естественная раскладка, ритм) и не делят запись кэша.
    const key = [spec.th, spec.b, spec.t, spec.i || '', spec.g || '', width, spec.nat ? 1 : 0, spec.dur ? 1 : 0, JSON.stringify(spec.n)].join('|');""",
'cache key nat/dur')

t = rep(t,
"""  const thumbSpecObj = tabThumbSpecFrom(notes, beats, effTs, domain);
  if (!inTimeline && !editorEngine) thumbSpecObj.nat = 1;""",
"""  const thumbSpecObj = tabThumbSpecFrom(notes, beats, effTs, domain);
  if (!inTimeline && !editorEngine) { thumbSpecObj.nat = 1; thumbSpecObj.dur = 1; }""",
'spec dur flag')

t = rep(t,
"""  // линейка Ленты (renderRhythmTrack). В сетке и в окне редактора линейка
  // идёт вместе с alphaTab-картинкой по якорям нот (tabThumbRulerHtml).
  const tabRuler = !inTimeline && thumbSpec""",
"""  // линейка Ленты (renderRhythmTrack). В окне редактора линейка идёт
  // вместе с alphaTab-картинкой по якорям нот (tabThumbRulerHtml);
  // в сетке (spec.dur, 0.949) своей линейки нет — ритм у самих нот.
  const tabRuler = !inTimeline && thumbSpec && !thumbSpecObj.dur""",
'ruler markup gate')

t = rep(t,
"""  const cardClass = 'tab-insert' + (isCell ? ' tab-insert--cell' : '') +""",
"""  const cardClass = 'tab-insert' + (isCell ? ' tab-insert--cell' : '') +
    (thumbSpecObj.dur ? ' tab-insert--noruler' : '') +""",
'noruler card class')

t = rep(t, '· ver 0.948</span>', '· ver 0.949</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v948';", "const CACHE_NAME = 'struchord-v949';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.949 APPLIED')
