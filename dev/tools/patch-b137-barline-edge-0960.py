#!/usr/bin/env python3
"""0.960 (B-137, запрос владельца после подтверждения 0.959): крайняя
тактовая черта — ровно по границе ячейки.

Сейчас (0.959): толстый штрих убран, линии подрезаны до одинарной
черты — перед чертой у границы ячейки ~10 px рендера пустоты.
Требование: черта по границе ячейки; на конце квадрата — как сейчас
(одинарная), на конце всей песни — как в 0.956 (финальная пара).

Лечение: вместо подрезки линий тонкий rect двигается на место
толстого (x += thickRight - thinRight) — линии стана уже
заканчиваются у правого края, черта встаёт ровно по границе.
Случай конца песни (songEnd) не трогаем: пара остаётся как в 0.956.

Применять к 0.959 одним запуском. Версия: 0.959 -> 0.960, sw -> struchord-v960.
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
"""  // кончается песней, толстый штрих убираем: остаётся обычная черта,
  // линии стана подрезаем до неё. Диапазон стана и правый край — от
  // рядов линий, доходящих до правого края (0.959).""",
"""  // кончается песней, толстый штрих убираем, а тонкий двигаем на его
  // место: одинарная черта ровно по границе ячейки (0.960). Диапазон
  // стана и правый край — от рядов линий, доходящих до правого края.""",
'header comment')

t = rep(t,
"""      if (thick) {
        thick.el.remove();
        // Линии стана заканчивались у толстого штриха — подрезаем до
        // тонкого, чтобы обычная черта была кромкой стана.
        if (thin && Number.isFinite(thin.g.x + thin.g.w)) {
          const endX = thin.g.x + thin.g.w;
          rects.forEach((r) => {
            const g = geom(r);
            if (!Number.isFinite(g.x) || !Number.isFinite(g.w) || !Number.isFinite(g.h)) return;
            if (g.h <= 0 || g.h > 6 || g.w <= g.h * 3) return;
            if (Math.abs(g.x + g.w - thickRight) < 1.5) {
              r.setAttribute('width', String(Math.max(0, endX - g.x)));
            }
          });
        }
      }""",
"""      if (thick) {
        thick.el.remove();
        // 0.960: тонкий rect двигаем на место толстого — одинарная
        // черта ровно по границе ячейки; линии стана заканчиваются
        // там же, подрезка не нужна.
        if (thin && Number.isFinite(thinRight)) {
          thin.el.setAttribute('x', String(thin.g.x + (thickRight - thinRight)));
        }
      }""",
'shift thin to edge')

t = rep(t, '· ver 0.959</span>', '· ver 0.960</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v959';", "const CACHE_NAME = 'struchord-v960';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.960 APPLIED')
