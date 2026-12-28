#!/usr/bin/env python3
"""0.964 (B-137, репорт владельца по снимку 15.15.28 и файлу
«User - Tab insert.json»): стан в узкой таб-ячейке мельче, чем в
соседних. В файле владельца ячейка №3 — фрагмент на 2 доли (span 2,
4 восьмые без паузы) против 4-дольных соседей; замер по снимку:
шаг линий стана 19.4 px против 23.8 у остальных.

Причина: renderWidth = ширина клетки + фикс. компенсация ~88px,
поэтому у узкой ячейки viewBox после кадрирования относительно
шире — meet вписывает картинку по ширине и масштабирует вниз.

Лечение (продолжение 0.963): fitAspect передаётся всем сеточным
таб-миниатюрам (spec.cell или rowL), а не только началу ряда:
расширение viewBox под аспект бокса работает в обе стороны —
положительный ext расширяет (как в 0.963), отрицательный сужает
viewBox до аспекта бокса и уводит правую черту на новый правый
край. Масштаб везде становится по высоте бокса: шаг стана и
цифры одинаковы во всех ячейках ряда. Блок в своём ряду получает
тот же механизм по своему боксу (масштаб блока владелец принял).
Лента и превью редактора: spec.ar не ставится — без изменений.

Применять к 0.963 одним запуском. Версия: 0.963 -> 0.964, sw -> struchord-v964.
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

# A. Аспект бокса — всем сеточным ячейкам, не только началу ряда.
t = rep(t,
"    if (rowL && el.clientHeight) spec.ar = +(measuredRaw / el.clientHeight).toFixed(3);",
"    if ((rowL || spec.cell) && el.clientHeight) spec.ar = +(measuredRaw / el.clientHeight).toFixed(3);",
'spec ar gate')

t = rep(t,
"spec.rowL ? Math.round((spec.ar || 0) * 100) : 0",
"spec.ar ? Math.round(spec.ar * 100) : 0",
'cache key ar gate')

# B. Пейлоад: fitAspect из spec.ar всегда, когда аспект задан.
t = rep(t,
"(spec && spec.rowL) ? (Number(spec.ar) || 0) : 0);",
"(Number(spec && spec.ar) || 0));",
'payload fitAspect gate')

# C. Расширение viewBox: гейт без leftBar + отрицательная ветка.
t = rep(t,
"      // letterbox справа — линии row-first карточки обрываются",
"      // letterbox справа — линии карточки обрываются",
'extension comment')

t = rep(t,
"      if (leftBar && fitAspect > 0 && !barRemap) {",
"      if (fitAspect > 0 && !barRemap) {",
'extension gate')

t = rep(t,
"""          if (songEnd && thick && thick.el) {
            const cx = parseFloat(thick.el.getAttribute('x'));
            if (Number.isFinite(cx)) thick.el.setAttribute('x', String(cx + ext));
          }
        }
      }""",
"""          if (songEnd && thick && thick.el) {
            const cx = parseFloat(thick.el.getAttribute('x'));
            if (Number.isFinite(cx)) thick.el.setAttribute('x', String(cx + ext));
          }
        } else if (ext < -2) {
          // 0.964: картинка шире бокса при масштабе по высоте (узкая
          // ячейка): сужаем viewBox до аспекта бокса — масштаб
          // выравнивается по ряду, правая черта уезжает на новый
          // правый край (в середине ряда — к обрезке оболочкой).
          viewBoxExtraW = ext;
          if (thin && thin.el) {
            const cx = parseFloat(thin.el.getAttribute('x'));
            if (Number.isFinite(cx)) thin.el.setAttribute('x', String(cx + ext));
          }
          if (songEnd && thick && thick.el) {
            const cx = parseFloat(thick.el.getAttribute('x'));
            if (Number.isFinite(cx)) thick.el.setAttribute('x', String(cx + ext));
          }
        }
      }""",
'negative ext crop')

t = rep(t, '· ver 0.963</span>', '· ver 0.964</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v963';", "const CACHE_NAME = 'struchord-v964';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.964 APPLIED')
