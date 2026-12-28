#!/usr/bin/env python3
"""0.942 (B-137, уточнение владельца к критерию 2): одна функция
«время → x» для цифр, счёта и засечек.

Правило владельца: черта стана стоит на границе слота, а «1» и первая
цифра такта — правее на одном отступе d:
  x = левая граница слота + d + (доля в такте / долей в такте)
      * (ширина слота - d)
По ней ставятся цифры, счёт и засечки в сетке и в Ленте.

Замер до правки (снимок владельца после 0.940, 21 нота): отклонения
цифр от равномерной временной сетки внутри тактов — в среднем 13 px
снимка (~6 CSS px), максимум 24 px (~12 CSS px); цифры первых долей
стоят на ~24 px правее черты, а «1» — ровно на черте. Причина:
tabThumbBarRemap переносил только тактовые сегменты (аффинно), внутри
такта цифры оставались на местах раскладки alphaTab, а счёт шёл
равномерно по времени.

Лечение: отображение строится по контрольным точкам — тактовые черты
(barX) на границах слотов, якоря долей (onX) — на функцию времени;
между точками линейно. Отступ d — медиана по тактам (кроме первого,
где в inset входит обрезанная служебная зона) от «первая цифра − черта»
к ширине сегмента. Линейка сетки и позиции черт пейлоада для Ленты
считаются той же функцией времени (timeX), а не отображением меток.

Применять к 0.941 одним запуском. Версия: 0.941 -> 0.942, sw -> struchord-v942.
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

NEW_REMAP = r"""function tabThumbBarRemap(anchors, off, totalBeats, spanW) {
  const list = (Array.isArray(anchors) ? anchors : [])
    .filter((a) => a && a.dur > 1e-9 && Number.isFinite(a.x0) && Number.isFinite(a.x1))
    .slice()
    .sort((a, b) => a.start - b.start);
  if (!list.length || !(totalBeats > 0)) return null;
  const offN = Number(off) || 0;
  const byBar = new Map();
  let lastEnd = -Infinity;
  for (const a of list) {
    let seg = byBar.get(a.bar);
    if (!seg) {
      seg = {
        bar: a.bar,
        startBeat: a.start,
        barX: Number.isFinite(a.barX) ? a.barX : a.x0,
        firstOnX: Number.isFinite(a.onX) ? a.onX : a.x0,
        anyReal: false,
        x1: -Infinity,
      };
      byBar.set(a.bar, seg);
    }
    if (a.start < seg.startBeat) {
      seg.startBeat = a.start;
      seg.firstOnX = Number.isFinite(a.onX) ? a.onX : a.x0;
    }
    if (!a.placeholder) {
      seg.anyReal = true;
      if (a.x1 > seg.x1) seg.x1 = a.x1;
    }
  }
  const bars = [...byBar.values()].filter((s) => s.anyReal).sort((p, q) => p.startBeat - q.startBeat);
  if (bars.length < 2) return null;
  for (const b of bars) if (b.x1 > lastEnd) lastEnd = b.x1;
  const spanC = lastEnd - offN;
  // 0.941: целевые границы слотов — доли пролёта viewBox (spanW): слоты
  // карточки делят всю её ширину, а пролёт до конца последнего такта уже
  // (правый запас alphaTab), из-за чего ошибка росла к правому краю.
  const spanT = Number(spanW) > 0 ? Number(spanW) : spanC;
  const firstStart = bars[0].startBeat;
  const totalSpan = Number(totalBeats) - firstStart;
  if (!(spanC > 0) || !(spanT > 0) || !(totalSpan > 0) || !Number.isFinite(lastEnd)) return null;
  const segs = [];
  for (let i = 0; i < bars.length; i++) {
    const from = bars[i].barX - offN;
    const to = i + 1 < bars.length ? bars[i + 1].barX - offN : spanC;
    const tFrom = ((bars[i].startBeat - firstStart) / totalSpan) * spanT;
    const tTo = i + 1 < bars.length
      ? ((bars[i + 1].startBeat - firstStart) / totalSpan) * spanT
      : spanT;
    if (!(to > from) || !(tTo > tFrom)) return null;
    segs.push({ from, to, tFrom, tTo });
  }
  // 0.942: единая функция «время — позиция»: x = левый край слота + d +
  // доля_в_такте * (ширина_слота - d). Черта стана при этом остаётся на
  // левой границе слота, а «1» и первая цифра такта — на отступе d
  // правее неё. Отступ — доля слота: медиана по тактам, кроме первого
  // (там в inset входит обрезанная служебная зона ключа и размера).
  const ratios = [];
  for (let i = 1; i < bars.length; i++) {
    const segW = (i + 1 < bars.length ? bars[i + 1].barX : lastEnd) - bars[i].barX;
    const inset = bars[i].firstOnX - bars[i].barX;
    if (segW > 0 && inset >= 0) ratios.push(Math.min(0.5, inset / segW));
  }
  if (!ratios.length) {
    const segW0 = (bars.length > 1 ? bars[1].barX : lastEnd) - bars[0].barX;
    const inset0 = bars[0].firstOnX - bars[0].barX;
    if (segW0 > 0 && inset0 >= 0) ratios.push(Math.min(0.5, inset0 / segW0));
  }
  ratios.sort((a, b) => a - b);
  const dRatio = ratios.length
    ? (ratios.length % 2 ? ratios[(ratios.length - 1) / 2] : (ratios[ratios.length / 2 - 1] + ratios[ratios.length / 2]) / 2)
    : 0;
  const barParams = bars.map((b, i) => {
    const slotLeft = segs[i].tFrom;
    const slotWidth = segs[i].tTo - segs[i].tFrom;
    const endBeat = i + 1 < bars.length ? bars[i + 1].startBeat : Number(totalBeats);
    return { bar: b.bar, startBeat: b.startBeat, endBeat, slotLeft, slotWidth, d: dRatio * slotWidth };
  });
  const barByKey = new Map(barParams.map((p) => [p.bar, p]));
  function timeX(t) {
    if (!Number.isFinite(t)) return t;
    let p = barParams[barParams.length - 1];
    for (const bp of barParams) {
      if (t < bp.endBeat) { p = bp; break; }
    }
    const span = Math.max(1e-9, p.endBeat - p.startBeat);
    const frac = Math.min(1, Math.max(0, (t - p.startBeat) / span));
    return p.slotLeft + p.d + frac * (p.slotWidth - p.d);
  }
  // Контрольные точки отображения картинки: тактовые черты (barX) — на
  // границах слотов, якоря долей (onX) — на функцию времени; между
  // точками линейно. Цифры, техника и пути едут через те же точки.
  const pts = [];
  for (let i = 0; i < bars.length; i++) pts.push([bars[i].barX - offN, segs[i].tFrom]);
  for (const a of list) {
    if (!barByKey.has(a.bar)) continue;
    const ax = (Number.isFinite(a.onX) ? a.onX : a.x0) - offN;
    pts.push([ax, timeX(a.start)]);
  }
  pts.push([spanC, spanT]);
  pts.sort((p, q) => p[0] - q[0]);
  const ctrl = [];
  for (const pt of pts) {
    const prev = ctrl[ctrl.length - 1];
    if (prev && !(pt[0] > prev[0] && pt[1] >= prev[1])) continue;
    ctrl.push(pt);
  }
  if (ctrl.length < 2) return null;
  function apply(x) {
    if (!Number.isFinite(x)) return x;
    let i = ctrl.length - 2;
    if (x < ctrl[0][0]) i = 0;
    else {
      for (let k = 0; k + 1 < ctrl.length; k++) {
        if (x < ctrl[k + 1][0]) { i = k; break; }
      }
    }
    const p0 = ctrl[i], p1 = ctrl[i + 1];
    const y = p0[1] + ((x - p0[0]) / (p1[0] - p0[0])) * (p1[1] - p0[1]);
    // Дальше правого края пролёта не уезжаем (финальная черта за
    // последней долей): иначе её срежет краем viewBox.
    return y > spanT ? spanT : y;
  }
  return { off: offN, segs, span: spanC, apply, timeX, dRatio, bars: barParams };
}
"""

START = 'function tabThumbBarRemap(anchors, off, totalBeats, spanW) {'
END = '\n// Перепись x-координат'
assert t.count(START) == 1 and t.count(END) == 1, (t.count(START), t.count(END))
si, ei = t.index(START), t.index(END)
assert si < ei
t = t[:si] + NEW_REMAP + t[ei:]
print('ok remap unified time function')

# Пейлоад: точки «1» для Ленты — по функции времени.
t = rep(t,
"""      let bx = seenBars.size === 1 && Number.isFinite(a.onX) ? a.onX
        : (Number.isFinite(a.barX) ? a.barX : a.x0);
      if (barRemap) bx = offB + barRemap.apply(bx - offB);""",
"""      let bx = seenBars.size === 1 && Number.isFinite(a.onX) ? a.onX
        : (Number.isFinite(a.barX) ? a.barX : a.x0);
      // 0.942: точка «1» — по общей функции времени (левый край слота + d),
      // как цифры на картинке; без отображения — прежняя позиция.
      if (barRemap && typeof barRemap.timeX === 'function') bx = offB + barRemap.timeX(a.start);
      else if (barRemap) bx = offB + barRemap.apply(bx - offB);""",
'payload bars by timeX')

# Мини-линейка: метки — по функции времени узла.
t = rep(t,
"""    .map((m) => {
      if (barRemap) m.x = off + barRemap.apply(m.x - off);""",
"""    .map((m) => {
      // 0.942: счёт и засечки — по общей функции времени узла, ровно как
      // цифры на картинке (раньше метки ехали аффинно по такту и внутри
      // такта расходились с цифрами).
      if (barRemap && typeof barRemap.timeX === 'function') m.x = off + barRemap.timeX(m.node);
      else if (barRemap) m.x = off + barRemap.apply(m.x - off);""",
'ruler marks by timeX')

t = rep(t, '· ver 0.941</span>', '· ver 0.942</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v941';", "const CACHE_NAME = 'struchord-v942';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.942 APPLIED')
