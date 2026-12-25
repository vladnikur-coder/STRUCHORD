#!/usr/bin/env python3
"""0.958 (B-137, снимок владельца 23.28.35 после 0.957): линии стана
торчат за оставшуюся одинарную черту.

Причина: в 0.957 подрезка линий требовала ширину >= 0.9 от самой
длинной горизонтальной линии. alphaTab рисует линии стана сегментами
с разрывами (collectSpaces: мультиресты, у таб-стана — места нот),
поэтому последний сегмент линии с нотами короткий и под порог не
попадал — торчал за черту, а линия без нот (один rect на всю ширину)
подрезалась. На снимке видно и то, и другое.

Лечение: правый край стана и подрезка считаются по всем тонким
горизонтальным rect'ам внутри диапазона стана (h <= 6, w > 3h),
без порога по ширине: подрезается любой сегмент, заканчивающийся у
толстого штриха финальной черты.

Применять к 0.957 одним запуском. Версия: 0.957 -> 0.958, sw -> struchord-v958.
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

# 1. Правый край стана — по всем тонким горизонтальным сегментам.
t = rep(t,
"""    let staffTop = Infinity, staffBottom = -Infinity, staffRight = -Infinity;
    if (staffW > 0) rects.forEach((r) => {
      const g = geom(r);
      if (Number.isFinite(g.x) && Number.isFinite(g.y) && Number.isFinite(g.w) && Number.isFinite(g.h)
        && g.w >= staffW * 0.9 && g.h > 0 && g.h < g.w / 10) {
        staffTop = Math.min(staffTop, g.y);
        staffBottom = Math.max(staffBottom, g.y + g.h);
        staffRight = Math.max(staffRight, g.x + g.w);
      }
    });""",
"""    let staffTop = Infinity, staffBottom = -Infinity;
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
'staffRight from segments')

# 2. Подрезка — по сегментам без порога ширины.
t = rep(t,
"""          rects.forEach((r) => {
            const g = geom(r);
            if (!Number.isFinite(g.x) || !Number.isFinite(g.w) || !Number.isFinite(g.h)) return;
            if (g.w >= staffW * 0.9 && g.h > 0 && g.h < g.w / 10 && Math.abs(g.x + g.w - thickRight) < 1.5) {
              r.setAttribute('width', String(Math.max(0, endX - g.x)));
            }
          });""",
"""          rects.forEach((r) => {
            const g = geom(r);
            if (!Number.isFinite(g.x) || !Number.isFinite(g.y) || !Number.isFinite(g.w) || !Number.isFinite(g.h)) return;
            if (g.h <= 0 || g.h > 6 || g.w <= g.h * 3) return;
            if (g.y < staffTop - 2 || g.y + g.h > staffBottom + 2) return;
            if (Math.abs(g.x + g.w - thickRight) < 1.5) {
              r.setAttribute('width', String(Math.max(0, endX - g.x)));
            }
          });""",
'trim segments')

t = rep(t, '· ver 0.957</span>', '· ver 0.958</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v957';", "const CACHE_NAME = 'struchord-v958';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.958 APPLIED')
