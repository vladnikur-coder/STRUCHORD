#!/usr/bin/env python3
"""0.936 (B-137, запрос владельца): убрать размер из Ленты.

В сетке размер («4/4») уже не виден — его отрезает кадрирование viewBox.
В Ленте владелец размер видит на стане таб-клетки. Конвейер миниатюр
общий, поэтому убираем глифы служебной зоны из самой SVG-картинки — по
построению, независимо от кадрирования: тексты левее первой доли
(onNotesX из boundsLookup, минус запас 6 px на полуширину цифры) —
это ключ TAB и размер; цифры ладов стоят на своих долях (alphaTab
центрирует их на onNotesX) и не трогаются. В сетке срезаемые тексты и
так за пределами viewBox — визуально ничего не меняется; окно редактора
вставки (отдельный путь tabAt*) не тронуто.

Применять к 0.935 одним запуском. Версия: 0.935 -> 0.936, sw -> struchord-v936.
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

# 1) Якоря долей несут ещё и onNotesX — где реально стоят ноты доли.
t = rep(t,
"""          out.push({
            start: info.start,
            dur,
            x0: vb.x,
            x1: vb.x + vb.w,""",
"""          out.push({
            start: info.start,
            dur,
            x0: vb.x,
            x1: vb.x + vb.w,
            // 0.936: onNotesX — где стоят ноты доли (правее глифов ключа и
            // размера); по нему режем служебную зону из картинки.
            onX: Number.isFinite(bb.onNotesX) ? bb.onNotesX : vb.x,""",
'anchors onX')

# 2) Кадрирование: срезаем тексты служебной зоны из клона SVG.
t = rep(t,
"""function tabThumbSvgForCell(svgEl, outFretList = '', offsetLeft = 0) {
  if (!svgEl) return '';
  const clone = svgEl.cloneNode(true);""",
"""function tabThumbSvgForCell(svgEl, outFretList = '', offsetLeft = 0, serviceRight = 0) {
  if (!svgEl) return '';
  const clone = svgEl.cloneNode(true);
  // 0.936: глифы служебной зоны (ключ TAB и размер) убираем из картинки по
  // факту, а не только кадрированием: в Ленте владелец видел размер на
  // стане. Режем тексты левее первой доли (serviceRight = её onNotesX,
  // минус запас на полуширину цифры): цифры ладов alphaTab центрирует на
  // своих долях и они правее границы.
  if (Number.isFinite(serviceRight) && serviceRight > 0) {
    clone.querySelectorAll('text').forEach((tel) => {
      const x = parseFloat(tel.getAttribute('x'));
      if (Number.isFinite(x) && x < serviceRight - 6) tel.remove();
    });
  }""",
'svg strip service glyphs')

# 3) Пейлоад: считаем правую границу служебной зоны и передаём дальше.
t = rep(t,
"""  const svgWidth = parseFloat(svgEl.getAttribute('width')) || width;
  const svg = tabThumbSvgForCell(svgEl, encodeURIComponent(JSON.stringify(outList)), offsetLeft);""",
"""  const svgWidth = parseFloat(svgEl.getAttribute('width')) || width;
  let serviceRight = Infinity;
  for (const a of anchors) {
    const onX = Number.isFinite(a.onX) ? a.onX : a.x0;
    if (Number.isFinite(onX) && onX < serviceRight) serviceRight = onX;
  }
  if (!Number.isFinite(serviceRight)) serviceRight = 0;
  const svg = tabThumbSvgForCell(svgEl, encodeURIComponent(JSON.stringify(outList)), offsetLeft, serviceRight);""",
'payload serviceRight')

t = rep(t, '· ver 0.935</span>', '· ver 0.936</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v935';", "const CACHE_NAME = 'struchord-v936';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.936 APPLIED')
