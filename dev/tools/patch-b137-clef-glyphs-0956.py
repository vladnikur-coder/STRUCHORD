#!/usr/bin/env python3
"""0.956 (B-137, репорт владельца по снимку 0.955): «изменений пока нет» —
«4/4» в узких ячейках остался.

Причина: все музыкальные глифы alphaTab в SVG — <text> внутри
<g transform="translate(x y)" class="at"> (SvgCanvas.fillMusicFontSymbol),
а не патчи и не тексты с атрибутом x. Фильтр текстов по x их не видел,
удаление патчей 0.955 было мимо. Ключ и размер — глифы первого бита
левее его visualBounds.x.

Лечение: в tabThumbSvgForCell удаляем группы глифов g.at, чей translate-x
левее первого бита (firstBeatX0 - 1). Пауза и ноты первого бита —
их глифы правее кромки и не трогаются. Блок удаления патчей 0.955
заменён этим (патчей-глифов в SVG alphaTab нет).

Применять к 0.955 одним запуском. Версия: 0.955 -> 0.956, sw -> struchord-v956.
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
"""  // 0.955: глифы ключа и размера — патчи первого бита целиком левее его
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
"""  // 0.955/0.956: глифы ключа и размера — группы g.at первого бита левее
  // его visualBounds.x (в SVG alphaTab музыкальные глифы — <text> в
  // <g transform="translate(x y)" class="at">, патчей нет). В узкой
  // клетке кромка viewBox их не срезает (система сжата, первый якорь —
  // пауза). Удаляем группы глифов левее первого бита; пауза и ноты
  // первого бита правее кромки и не трогаются.
  if (Number.isFinite(firstBeatX0) && firstBeatX0 > 0) {
    clone.querySelectorAll('g.at').forEach((gel) => {
      const m = (gel.getAttribute('transform') || '').match(/translate\\(\\s*(-?[\\d.]+)/);
      if (!m) return;
      const gx = parseFloat(m[1]);
      if (Number.isFinite(gx) && gx < firstBeatX0 - 1) gel.remove();
    });
  }""",
'glyph group removal left of first beat')

t = rep(t, '· ver 0.955</span>', '· ver 0.956</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v955';", "const CACHE_NAME = 'struchord-v956';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.956 APPLIED')
