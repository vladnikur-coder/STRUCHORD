#!/usr/bin/env python3
"""0.959 (B-137, репорт владельца после 0.958: «не изменилось»).

Диагноз по живому рендеру alphaTab (Chromium, тот же tabThumbSvgForCell
на фрагменте «Интро»): линии стана — rect-сегменты с разрывами у нот,
каждый последний сегмент заканчивается точно у правого края
(406.24 = правый край толстого штриха 400.57+5.67). Толстый штрих
удалялся, а подрезка сегментов — нет:

- 0.957/0.958 считали диапазон стана по «самым длинным» rect'ам.
  У владельца целые линии только верхние (ноты на нижних струнах) —
  диапазон получался по верхним трём линиям, нижние сегменты выпадали
  по y-фильтру. А в общем случае (ноты на всех струнах) «самая
  длинная» одна — span 1.47 < 8, и блок пропускался целиком.

Лечение: диапазон стана и правый край считаются от рядов линий,
доходящих до правого края (последний сегмент каждого ряда), подрезка
— по всем тонким горизонтальным rect'ам, заканчивающимся у толстого
штриха, без фильтра по диапазону.

Применять к 0.958 одним запуском. Версия: 0.958 -> 0.959, sw -> struchord-v959.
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
"""  // линии стана подрезаем до неё. Диапазон стана и правый край — от
  // самых длинных горизонтальных rect'ов (линий стана).""",
"""  // линии стана подрезаем до неё. Диапазон стана и правый край — от
  // рядов линий, доходящих до правого края (0.959).""",
'header comment')

t = rep(t,
"""    let staffW = 0;
    rects.forEach((r) => {
      const g = geom(r);
      if (Number.isFinite(g.w) && g.h > 0 && g.w > g.h * 10) staffW = Math.max(staffW, g.w);
    });
    let staffTop = Infinity, staffBottom = -Infinity;
    if (staffW > 0) rects.forEach((r) => {
      const g = geom(r);
      if (Number.isFinite(g.x) && Number.isFinite(g.y) && Number.isFinite(g.w) && Number.isFinite(g.h)
        && g.w >= staffW * 0.9 && g.h > 0 && g.h < g.w / 10) {
        staffTop = Math.min(staffTop, g.y);
        staffBottom = Math.max(staffBottom, g.y + g.h);
      }
    });
    // 0.958: правый край стана — по всем тонким горизонтальным rect'ам
    // в диапазоне стана: линии идут сегментами с разрывами у нот, и
    // последний сегмент может быть намного короче самой длинной линии.
    let staffRight = -Infinity;
    if (Number.isFinite(staffTop) && Number.isFinite(staffBottom)) rects.forEach((r) => {
      const g = geom(r);
      if (!Number.isFinite(g.x) || !Number.isFinite(g.y) || !Number.isFinite(g.w) || !Number.isFinite(g.h)) return;
      if (g.h <= 0 || g.h > 6 || g.w <= g.h * 3) return;
      if (g.y < staffTop - 2 || g.y + g.h > staffBottom + 2) return;
      staffRight = Math.max(staffRight, g.x + g.w);
    });""",
"""    // 0.959: диапазон стана — по рядам линий, доходящим до правого края.
    // Линии идут сегментами с разрывами у нот; последний сегмент каждого
    // ряда заканчивается у правого края системы (живой рендер). Порог
    // «самой длинной линии» 0.957/0.958 давал диапазон только по линиям
    // без нот или span одного ряда — сегменты нижних линий не подрезались.
    const horiz = [];
    rects.forEach((r) => {
      const g = geom(r);
      if (!Number.isFinite(g.x) || !Number.isFinite(g.y) || !Number.isFinite(g.w) || !Number.isFinite(g.h)) return;
      if (g.h <= 0 || g.h > 6 || g.w <= g.h * 3) return;
      horiz.push(g);
    });
    let staffRight = -Infinity;
    horiz.forEach((g) => { staffRight = Math.max(staffRight, g.x + g.w); });
    let staffTop = Infinity, staffBottom = -Infinity;
    horiz.forEach((g) => {
      if (Math.abs(g.x + g.w - staffRight) > 2) return;
      staffTop = Math.min(staffTop, g.y);
      staffBottom = Math.max(staffBottom, g.y + g.h);
    });""",
'staff rows range')

t = rep(t,
"""          rects.forEach((r) => {
            const g = geom(r);
            if (!Number.isFinite(g.x) || !Number.isFinite(g.y) || !Number.isFinite(g.w) || !Number.isFinite(g.h)) return;
            if (g.h <= 0 || g.h > 6 || g.w <= g.h * 3) return;
            if (g.y < staffTop - 2 || g.y + g.h > staffBottom + 2) return;
            if (Math.abs(g.x + g.w - thickRight) < 1.5) {
              r.setAttribute('width', String(Math.max(0, endX - g.x)));
            }
          });""",
"""          rects.forEach((r) => {
            const g = geom(r);
            if (!Number.isFinite(g.x) || !Number.isFinite(g.w) || !Number.isFinite(g.h)) return;
            if (g.h <= 0 || g.h > 6 || g.w <= g.h * 3) return;
            if (Math.abs(g.x + g.w - thickRight) < 1.5) {
              r.setAttribute('width', String(Math.max(0, endX - g.x)));
            }
          });""",
'trim without y filter')

t = rep(t, '· ver 0.958</span>', '· ver 0.959</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v958';", "const CACHE_NAME = 'struchord-v959';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.959 APPLIED')
