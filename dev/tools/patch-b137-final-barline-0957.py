#!/usr/bin/env python3
"""0.957 (B-137, запрос владельца): убрать закрывающую тактовую черту,
если табом не кончается вся песня.

Сейчас: alphaTab рисует финальную черту LightHeavy (тонкий + толстый
rect у правого края) в конце КАЖДОГО фрагмента — фрагмент для него
отдельная партитура. В середине песни каждая клетка выглядит
закрытой.

Лечение:
- tabInsertEndsSong(sec, sq, isCell, ei): таб кончается песней, если
  секция последняя в sections, квадрат последний в секции, а для
  ячейки событие последнее в квадрате;
- renderTabInsertHtml: thumbSpec.end = 1, если таб кончается песней
  или это превью окна редактора (там вид не трогаем);
- tabThumbSvgForCell(..., songEnd): без songEnd самый правый rect
  высоты стана у правого края (толстый штрих LightHeavy) удаляется —
  остаётся обычная одинарная черта; линии стана подрезаются до неё.
  Диапазон стана и правый край берутся от самых длинных
  горизонтальных rect'ов, а не от ширины svg;
- ключ кэша миниатюр дополнен spec.end.

Применять к 0.956 одним запуском. Версия: 0.956 -> 0.957, sw -> struchord-v957.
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

# 1. Сигнатура tabThumbSvgForCell: новый параметр songEnd.
t = rep(t,
"function tabThumbSvgForCell(svgEl, outFretList = '', offsetLeft = 0, serviceRight = 0, barRemap = null, firstBeatX0 = 0) {",
"function tabThumbSvgForCell(svgEl, outFretList = '', offsetLeft = 0, serviceRight = 0, barRemap = null, firstBeatX0 = 0, songEnd = false) {",
'signature')

# 2. Удаление финальной черты — после блока g.at, до перераспределения.
t = rep(t,
"""  // 0.940: такты перераспределяются по слотам карточки — тактовые черты""",
"""  // 0.957: закрывающая черта фрагмента. alphaTab рисует финальную
  // LightHeavy (тонкий + толстый rect у правого края) в конце каждого
  // фрагмента — для него фрагмент отдельная партитура. Если таб не
  // кончается песней, толстый штрих убираем: остаётся обычная черта,
  // линии стана подрезаем до неё. Диапазон стана и правый край — от
  // самых длинных горизонтальных rect'ов (линий стана).
  if (!songEnd) {
    const rects = Array.from(clone.querySelectorAll('rect'));
    const geom = (r) => ({
      x: parseFloat(r.getAttribute('x')),
      y: parseFloat(r.getAttribute('y')),
      w: parseFloat(r.getAttribute('width')),
      h: parseFloat(r.getAttribute('height')),
    });
    let staffW = 0;
    rects.forEach((r) => {
      const g = geom(r);
      if (Number.isFinite(g.w) && g.h > 0 && g.w > g.h * 10) staffW = Math.max(staffW, g.w);
    });
    let staffTop = Infinity, staffBottom = -Infinity, staffRight = -Infinity;
    if (staffW > 0) rects.forEach((r) => {
      const g = geom(r);
      if (Number.isFinite(g.x) && Number.isFinite(g.y) && Number.isFinite(g.w) && Number.isFinite(g.h)
        && g.w >= staffW * 0.9 && g.h > 0 && g.h < g.w / 10) {
        staffTop = Math.min(staffTop, g.y);
        staffBottom = Math.max(staffBottom, g.y + g.h);
        staffRight = Math.max(staffRight, g.x + g.w);
      }
    });
    const staffSpan = staffBottom - staffTop;
    if (Number.isFinite(staffSpan) && staffSpan > 8 && Number.isFinite(staffRight)) {
      let thick = null, thickRight = -Infinity, thin = null, thinRight = -Infinity;
      rects.forEach((r) => {
        if (r.getAttribute('transform') || r.getAttribute('stroke')) return;
        const g = geom(r);
        if (!Number.isFinite(g.x) || !Number.isFinite(g.w) || !Number.isFinite(g.h)) return;
        if (g.w <= 0 || g.w > 10 || g.h < staffSpan * 0.9) return;
        const right = g.x + g.w;
        if (right < staffRight - 14 || right > staffRight + 1.5) return;
        if (right > thickRight) { thin = thick; thinRight = thickRight; thick = { el: r, g }; thickRight = right; }
        else if (right > thinRight) { thin = { el: r, g }; thinRight = right; }
      });
      if (thick) {
        thick.el.remove();
        // Линии стана заканчивались у толстого штриха — подрезаем до
        // тонкого, чтобы обычная черта была кромкой стана.
        if (thin && Number.isFinite(thin.g.x + thin.g.w)) {
          const endX = thin.g.x + thin.g.w;
          rects.forEach((r) => {
            const g = geom(r);
            if (!Number.isFinite(g.x) || !Number.isFinite(g.w) || !Number.isFinite(g.h)) return;
            if (g.w >= staffW * 0.9 && g.h > 0 && g.h < g.w / 10 && Math.abs(g.x + g.w - thickRight) < 1.5) {
              r.setAttribute('width', String(Math.max(0, endX - g.x)));
            }
          });
        }
      }
    }
  }
  // 0.940: такты перераспределяются по слотам карточки — тактовые черты""",
'final barline removal')

# 3. Пейлоад передаёт spec.end.
t = rep(t,
"const svg = tabThumbSvgForCell(svgEl, encodeURIComponent(JSON.stringify(outList)), offsetLeft, serviceRight, barRemap, firstBeatX0);",
"const svg = tabThumbSvgForCell(svgEl, encodeURIComponent(JSON.stringify(outList)), offsetLeft, serviceRight, barRemap, firstBeatX0, !!(spec && spec.end));",
'payload songEnd')

# 4. Ключ кэша: end входит в ключ.
t = rep(t,
"const key = [spec.th, spec.b, spec.t, spec.i || '', spec.g || '', width, spec.nat ? 1 : 0, spec.dur ? 1 : 0, JSON.stringify(spec.n)].join('|');",
"const key = [spec.th, spec.b, spec.t, spec.i || '', spec.g || '', width, spec.nat ? 1 : 0, spec.dur ? 1 : 0, spec.end ? 1 : 0, JSON.stringify(spec.n)].join('|');",
'cache key end')

# 5. Хелпер «таб кончается песней» перед renderTabInsertHtml.
t = rep(t,
"function renderTabInsertHtml(sec, sq, parentTs, interactive = true, cellOpts = null) {",
"""// 0.957: таб кончается песней — последняя секция, последний квадрат
// в ней, а для ячейки — последнее событие квадрата. По этому признаку
// миниатюра сохраняет закрывающую тактовую черту alphaTab; иначе
// финальная черта рисуется в конце каждого фрагмента.
function tabInsertEndsSong(sec, sq, isCell, ei) {
  try {
    const secs = typeof sections !== 'undefined' && Array.isArray(sections) ? sections : null;
    if (!secs || !secs.length || !sec || !sq) return false;
    const lastSec = secs[secs.length - 1];
    if (lastSec !== sec && lastSec.id !== sec.id) return false;
    const sqs = Array.isArray(lastSec.squares) ? lastSec.squares : [];
    if (!sqs.length) return false;
    const lastSq = sqs[sqs.length - 1];
    if (lastSq !== sq && lastSq.id !== sq.id) return false;
    if (isCell) {
      const evs = Array.isArray(sq.events) ? sq.events : [];
      return ei === evs.length - 1;
    }
    return true;
  } catch (_) { return false; }
}

function renderTabInsertHtml(sec, sq, parentTs, interactive = true, cellOpts = null) {""",
'tabInsertEndsSong helper')

# 6. В renderTabInsertHtml: end=1 для конца песни и превью редактора.
t = rep(t,
"""  const thumbSpecObj = tabThumbSpecFrom(notes, beats, effTs, domain);
  if (!inTimeline && !editorEngine) { thumbSpecObj.nat = 1; thumbSpecObj.dur = 1; }""",
"""  const thumbSpecObj = tabThumbSpecFrom(notes, beats, effTs, domain);
  if (!inTimeline && !editorEngine) { thumbSpecObj.nat = 1; thumbSpecObj.dur = 1; }
  // 0.957: закрывающая черта — только если таб кончается песней; в
  // превью окна редактора вид alphaTab не трогаем.
  if (editorEngine || tabInsertEndsSong(sec, sq, isCell, ei)) thumbSpecObj.end = 1;""",
'spec end flag')

t = rep(t, '· ver 0.956</span>', '· ver 0.957</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v956';", "const CACHE_NAME = 'struchord-v957';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.957 APPLIED')
