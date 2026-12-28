#!/usr/bin/env python3
"""0.966 (B-137, репорт владельца по 0.964): открывающая черта первой
вставки (таб-блок) не видна. Причина (живой рендер): правило 0.941
для блоков растягивает svg на падбокс карточки — width:
calc(100% + 1.25rem), margin-left: -0.625rem. Левый край viewBox
уезжает на 0.625rem левее тела карточки, и черта там режется
overflow .square-inner (замер: rect открывающей пары на экране
на 11.5 px левее карточки). У ячеек растяжения нет — там черта
видна. Версия 0.965 (черта у края стана) не сработала: край стана
совпадает с краем viewBox, сдвиг нужен ровно на растяжение.

Лечение: блоку (alignRight=false, leftBar задан) черта сдвигается
вправо на 0.625rem в экранных px, пересчитанных в единицы viewBox
(масштаб растянутого svg = svgCssW/vbW). Скан считает spec.bp
(0.625rem в px; замер rem — в скане, не в конвейере миниатюры),
пейлоад передаёт blockPadPx и thumbWPx (ширина бокса).
Правая черта блока при этом на месте (уже проверялась пиксельно).

Применять к 0.965 одним запуском. Версия: 0.965 -> 0.966, sw -> struchord-v966.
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
"songEnd = false, alignRight = false, leftBar = '', fitAspect = 0) {",
"songEnd = false, alignRight = false, leftBar = '', fitAspect = 0, blockPadPx = 0, thumbWPx = 0) {",
'signature pad params')

t = rep(t,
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
"""        const lx0 = Math.max(0, Math.min(Number(offsetLeft) || 0, Math.max(0, (parseFloat(svgEl.getAttribute('width')) || 0) - 24)));
        // 0.965/0.966: блоку svg растянут на падбокс карточки (0.941:
        // width calc(100% + 1.25rem), margin-left -0.625rem) — край
        // viewBox на 0.625rem левее тела и черта там режется overflow
        // квадрата. Блоку (alignRight=false) сдвигаем черту вправо
        // ровно на этот отступ в единицах viewBox: на экране она у
        // границы тела карточки. Масштаб растянутого svg по ширине.
        let lx = lx0;
        if (!alignRight && blockPadPx > 0 && thumbWPx > 0) {
          const vbWNow = Math.max(1, (parseFloat(svgEl.getAttribute('width')) || 0) - lx0);
          const svgCssW = thumbWPx + blockPadPx * 2;
          lx = lx0 + (blockPadPx * vbWNow) / svgCssW;
        }""",
'block opening inset')

t = rep(t,
"    if ((rowL || spec.cell) && el.clientHeight) spec.ar = +(measuredRaw / el.clientHeight).toFixed(3);",
"""    if ((rowL || spec.cell) && el.clientHeight) spec.ar = +(measuredRaw / el.clientHeight).toFixed(3);
    // 0.966: блокам — отступ растяжения падбокса (0.625rem) в px для
    // сдвига открывающей черты в единицах viewBox (см. SvgForCell).
    if (!spec.cell) spec.bp = +(0.625 * ((typeof getComputedStyle === 'function' ? parseFloat(getComputedStyle(document.documentElement).fontSize) : 16) || 16)).toFixed(2);""",
'spec bp')

t = rep(t,
"const svg = tabThumbSvgForCell(svgEl, encodeURIComponent(JSON.stringify(outList)), offsetLeft, serviceRight, barRemap, firstBeatX0, !!(spec && spec.end), !!(spec && spec.cell), (spec && spec.rowL) || '', (Number(spec && spec.ar) || 0));",
"const svg = tabThumbSvgForCell(svgEl, encodeURIComponent(JSON.stringify(outList)), offsetLeft, serviceRight, barRemap, firstBeatX0, !!(spec && spec.end), !!(spec && spec.cell), (spec && spec.rowL) || '', (Number(spec && spec.ar) || 0), Number(spec && spec.bp) || 0, width);",
'payload pad params')

t = rep(t, '· ver 0.965</span>', '· ver 0.966</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v965';", "const CACHE_NAME = 'struchord-v966';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.966 APPLIED')
