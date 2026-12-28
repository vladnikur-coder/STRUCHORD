#!/usr/bin/env python3
"""0.945 (B-137, репорт владельца «в ленте ещё не сходится» + замер снимка
20.00.30): точки линейки Ленты — начало и конец каждого такта.

Замер по снимку: цифры идут по сетке (slotWidth-d)/8 внутри такта, а
подписи Ленты — по прямой между точками «1» соседних тактов с шагом
slotWidth/8: к последней восьмой тактов 1-3 счёт отставал от цифр на
~22 px снимка (~11 CSS px); последний такт сходился (там конечная точка
уже была — правый край картинки). В сетке мини-линейка считает timeX
напрямую, поэтому там сошлось.

Лечение: пейлоад отдаёт Ленте по две точки на такт — «1» (slotLeft+d) и
конец такта (slotLeft+slotWidth); дубли node на стыках интерполятор
renderRhythmTrack разбирает верно (слева — конец левого такта, ровно
на стыке — «1» следующего; нулевой сегмент отсекается существующим
guard). Построение точек вынесено в чистый tabThumbBarPoints (тест
проверяет интерполяцию против timeX); без отображения — прежние точки.

Применять к 0.944 одним запуском. Версия: 0.944 -> 0.945, sw -> struchord-v945.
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
"""  return { off: offN, segs, span: spanC, apply, timeX, dRatio, bars: barParams };
}""",
"""  return { off: offN, segs, span: spanC, apply, timeX, dRatio, bars: barParams };
}

// Точки линейки Ленты (dataset.tabBars клетки): «1» каждого такта и конец
// каждого такта — обе границы общей функции времени. renderRhythmTrack
// тянет между точками прямую: без конечной точки шаг сетки внутри такта
// был slotWidth/steps, а у цифр — (slotWidth-d)/steps, и к концу такта
// счёт расходился с цифрами на d (0.945; замер по снимку владельца:
// −22 px снимка на последней восьмой). Дубли start на стыке тактов:
// слева от стыка живёт конец левого такта, ровно на стыке — «1»
// следующего; интерполятор Ленты это разбирает верно. Без отображения
// (пустой таб) — прежние точки по тактам (0.938-0.940).
function tabThumbBarPoints(anchors, offB, spanB, barRemap) {
  const bars = [];
  const fracOf = (x) => Math.round(Math.min(1, Math.max(0, x / spanB)) * 1e6) / 1e6;
  if (barRemap && Array.isArray(barRemap.bars) && barRemap.bars.length
      && typeof barRemap.timeX === 'function' && spanB > 0) {
    for (const p of barRemap.bars) {
      bars.push({ start: p.startBeat, frac: fracOf(barRemap.timeX(p.startBeat)) });
      bars.push({ start: p.endBeat, frac: fracOf(p.slotLeft + p.slotWidth) });
    }
    return bars;
  }
  const seenBars = new Set();
  for (const a of (Array.isArray(anchors) ? anchors : [])) {
    if (!a || seenBars.has(a.bar)) continue;
    seenBars.add(a.bar);
    // 0.939: у первого такта позиция «1» — под первой цифрой (onX), как в сетке.
    let bx = seenBars.size === 1 && Number.isFinite(a.onX) ? a.onX
      : (Number.isFinite(a.barX) ? a.barX : a.x0);
    if (barRemap && typeof barRemap.apply === 'function') bx = offB + barRemap.apply(bx - offB);
    bars.push({ start: a.start, frac: fracOf(bx - offB) });
  }
  return bars;
}""",
'helper tabThumbBarPoints')

t = rep(t,
"""  // 0.938: позиции тактовых черт в обрезанной картинке — Лента ставит по
  // ним «1» и черту линейки ровно на черту стана.
  const bars = [];
  {
    const seenBars = new Set();
    for (const a of anchors) {
      if (seenBars.has(a.bar)) continue;
      seenBars.add(a.bar);
      // 0.939: у первого такта позиция «1» — под первой цифрой (onX), как в сетке.
      // 0.940: позиция едет через то же перераспределение, что и картинка, —
      // черта у линейки Ленты окажется ровно на черте стана в новом виде.
      let bx = seenBars.size === 1 && Number.isFinite(a.onX) ? a.onX
        : (Number.isFinite(a.barX) ? a.barX : a.x0);
      // 0.942: точка «1» — по общей функции времени (левый край слота + d),
      // как цифры на картинке; без отображения — прежняя позиция.
      if (barRemap && typeof barRemap.timeX === 'function') bx = offB + barRemap.timeX(a.start);
      else if (barRemap) bx = offB + barRemap.apply(bx - offB);
      bars.push({ start: a.start, frac: Math.round(Math.min(1, Math.max(0, (bx - offB) / spanB)) * 1e6) / 1e6 });
    }
  }""",
"""  // 0.938/0.945: точки линейки Ленты — «1» и конец каждого такта по общей
  // функции времени (tabThumbBarPoints); без конечной точки счёт Ленты
  // расходился с цифрами внутри такта.
  const bars = tabThumbBarPoints(anchors, offB, spanB, barRemap);""",
'payload bars via helper')

t = rep(t, '· ver 0.944</span>', '· ver 0.945</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v944';", "const CACHE_NAME = 'struchord-v945';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.945 APPLIED')
