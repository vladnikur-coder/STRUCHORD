#!/usr/bin/env python3
"""0.955 (B-137, репорт владельца по снимку 0.954): в узких ячейках
«4/4» всё ещё виден — кромка от центра ноты не помогла, потому что
первый якорь там — пауза в начале такта, и минимум onX берётся от неё.

Лечение по существу: ключ и размер alphaTab рисует патчами-глифами
в группе первого бита, целиком левее его visualBounds.x. В
tabThumbSvgForCell удаляем патчи, целиком лежащие левее первого бита
(firstBeatX0): размер/ключ уходят в любой ширине клетки, а пауза и
ноты первого бита (правее кромки) не трогаются. Относительные команды
и дуги не разбираем — такие патчи не трогаем.

Применять к 0.954 одним запуском. Версия: 0.954 -> 0.955, sw -> struchord-v955.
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
"""function tabThumbSvgForCell(svgEl, outFretList = '', offsetLeft = 0, serviceRight = 0, barRemap = null) {""",
"""function tabThumbSvgForCell(svgEl, outFretList = '', offsetLeft = 0, serviceRight = 0, barRemap = null, firstBeatX0 = 0) {""",
'signature firstBeatX0')

t = rep(t,
"""      if (x + tw / 2 < serviceRight - 6) tel.remove();
    });
  }""",
"""      if (x + tw / 2 < serviceRight - 6) tel.remove();
    });
  }
  // 0.955: глифы ключа и размера — патчи первого бита целиком левее его
  // visualBounds.x; в узкой клетке кромка viewBox их не срезает (система
  // сжата, первый якорь — пауза). Удаляем патчи целиком левее первого
  // бита; пауза и ноты первого бита правее кромки и не трогаются.
  // Относительные команды и дуги не разбираем — такие патчи оставляем.
  if (Number.isFinite(firstBeatX0) && firstBeatX0 > 0) {
    clone.querySelectorAll('path').forEach((pel) => {
      const d = pel.getAttribute('d') || '';
      if (!d || /[AHVahvmlcqst]/.test(d)) return;
      const nums = d.match(/-?\\d*\\.?\\d+(?:e[-+]?\\d+)?/gi);
      if (!nums || !nums.length) return;
      let maxX = -Infinity;
      for (let k = 0; k < nums.length; k += 2) {
        const v = parseFloat(nums[k]);
        if (v > maxX) maxX = v;
      }
      if (maxX < firstBeatX0 - 1) pel.remove();
    });
  }""",
'remove service glyph paths')

t = rep(t,
"""  const anchors = tabThumbBeatAnchors(built);
  let offsetLeft = 0;
  let serviceRight = Infinity;
  if (anchors.length) {
    let first = Infinity;
    for (const a of anchors) {
      if (a.x0 < first) first = a.x0;
      const onX = Number.isFinite(a.onX) ? a.onX : a.x0;
      if (Number.isFinite(onX) && onX < serviceRight) serviceRight = onX;
    }""",
"""  const anchors = tabThumbBeatAnchors(built);
  let offsetLeft = 0;
  let serviceRight = Infinity;
  let firstBeatX0 = 0;
  if (anchors.length) {
    let first = Infinity;
    for (const a of anchors) {
      if (a.x0 < first) first = a.x0;
      const onX = Number.isFinite(a.onX) ? a.onX : a.x0;
      if (Number.isFinite(onX) && onX < serviceRight) serviceRight = onX;
    }
    firstBeatX0 = Number.isFinite(first) ? first : 0;""",
'payload firstBeatX0')

t = rep(t,
"""  const svg = tabThumbSvgForCell(svgEl, encodeURIComponent(JSON.stringify(outList)), offsetLeft, serviceRight, barRemap);""",
"""  const svg = tabThumbSvgForCell(svgEl, encodeURIComponent(JSON.stringify(outList)), offsetLeft, serviceRight, barRemap, firstBeatX0);""",
'call passes firstBeatX0')

t = rep(t, '· ver 0.954</span>', '· ver 0.955</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v954';", "const CACHE_NAME = 'struchord-v955';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.955 APPLIED')
