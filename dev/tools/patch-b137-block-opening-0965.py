#!/usr/bin/env python3
"""0.965 (B-137, репорт владельца по 0.964): открывающая черта первой
вставки (таб-блок) не видна. Диагноз по живому рендеру и снимку
владельца 15.15.28: правило 0.941 для блоков растягивает svg на
падбокс карточки (width: calc(100% + 1.25rem), margin-left:
-0.625rem) — левый край viewBox уезжает на ~12.5 px за границу
карточки и режется overflow .square-inner. У ячеек растяжения нет,
поэтому черта начала ряда у них видна.

Лечение: блоку (alignRight=false, leftBar задан) левую черту рисуем
у левого края стана — минимального x сегментов линий (horiz уже
считается в блоке): на экране это у самой границы карточки, линии
начинаются от черты. Ячейкам — прежняя позиция у края viewBox
(линии там обрезаны кадрированием, черта заподлицо с границей).
Гард: не левее viewBox (Math.max со старым clamp).

Применять к 0.964 одним запуском. Версия: 0.964 -> 0.965, sw -> struchord-v965.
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
"""        const lx = Math.max(0, Math.min(Number(offsetLeft) || 0, Math.max(0, (parseFloat(svgEl.getAttribute('width')) || 0) - 24)));""",
"""        const lx0 = Math.max(0, Math.min(Number(offsetLeft) || 0, Math.max(0, (parseFloat(svgEl.getAttribute('width')) || 0) - 24)));
        // 0.965: блоку svg растянут на падбокс карточки (0.941:
        // width calc(100% + 1.25rem), margin-left -0.625rem) — край
        // viewBox за границей карточки и черта там режется overflow
        // квадрата. Блоку (alignRight=false) черту ставим у левого
        // края стана: на экране это вплотную к границе карточки.
        let lx = lx0;
        if (!alignRight) {
          let staffLeft = Infinity;
          horiz.forEach((g) => { staffLeft = Math.min(staffLeft, g.x); });
          if (Number.isFinite(staffLeft)) lx = Math.max(lx0, Math.min(staffLeft, Math.max(0, (parseFloat(svgEl.getAttribute('width')) || 0) - 24)));
        }""",
'block opening at staff left')

t = rep(t, '· ver 0.964</span>', '· ver 0.965</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v964';", "const CACHE_NAME = 'struchord-v965';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.965 APPLIED')
