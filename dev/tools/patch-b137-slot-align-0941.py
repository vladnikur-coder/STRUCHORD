#!/usr/bin/env python3
"""0.941 (B-137, по снимку владельца после 0.940): точное попадание черт
на границы слотов + дуга связки не остаётся на месте.

На снимке владельца (ховер третьего такта): нота «9» третьего такта
стоит слева от границы ховера, черты на 18/54/90 px (масштаб снимка)
левее границ слотов, а дуга связки 12->(12) осталась в четвёртом такте
над нотами 10-9. Причины:
1) целевые границы считались по пролёту «до конца последнего такта»,
   а картинка вписывается уже, чем падбокс карточки (поля + letterbox
   preserveAspectRatio) — ошибка росла к правому краю;
2) относительный путь дуги сдвигался по getBBox() отцепленного клона
   (пуст без документа) и не сдвинулся вовсе, пока ноты уехали.

Лечение: границы слотов считаются долями пролёта viewBox (spanW);
блок-картинка в сетке (не ячейка, не Лента) занимает всю ширину
падбокса карточки — поля компенсируются отрицательными отступами,
высоту задаёт сам viewBox, letterbox исчезает, и черта ложится ровно
на границу слота. Центр пути для сдвига целиком считается по точкам
самого пути (tabThumbPathXs), placement элемента — с его transform.

Применять к 0.940 одним запуском. Версия: 0.940 -> 0.941, sw -> struchord-v941.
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

# 1) CSS: блок-картинка в сетке — во всю ширину падбокса карточки.
t = rep(t,
"""
.tab-insert-body .tab-thumb svg { width: 100%; height: 100%; display: block; }
""",
"""
.tab-insert-body .tab-thumb svg { width: 100%; height: 100%; display: block; }
/* 0.941: многотактный блок в сетке — картинка во всю ширину падбокса
   карточки (поля 0.625rem слева/справа компенсируются сдвигами), без
   letterbox: иначе «вписанная» картинка уже слотов ховера (.tab-bar-slot
   стоят в падбоксе), и тактовые черты не попадают на их границы.
   Высоту задаёт сам viewBox; ячейки и Лента остаются на meet. */
.tab-insert:not(.tab-insert--cell):not(.tab-insert--lenta) .tab-thumb svg {
  width: calc(100% + 1.25rem);
  height: auto;
  margin-left: -0.625rem;
}
""",
'css block full padbox width')

# 2) tabThumbBarRemap: целевой пролёт — viewBox (spanW), не конец тактов.
t = rep(t,
"""function tabThumbBarRemap(anchors, off, totalBeats) {""",
"""function tabThumbBarRemap(anchors, off, totalBeats, spanW) {""",
'remap signature spanW')

t = rep(t,
"""  const spanC = lastEnd - offN;
  const firstStart = bars[0].startBeat;
  const totalSpan = Number(totalBeats) - firstStart;
  if (!(spanC > 0) || !(totalSpan > 0) || !Number.isFinite(lastEnd)) return null;""",
"""  const spanC = lastEnd - offN;
  // 0.941: целевые границы слотов — доли пролёта viewBox (spanW): слоты
  // карточки делят всю её ширину, а пролёт до конца последнего такта уже
  // (правый запас alphaTab), из-за чего ошибка росла к правому краю.
  const spanT = Number(spanW) > 0 ? Number(spanW) : spanC;
  const firstStart = bars[0].startBeat;
  const totalSpan = Number(totalBeats) - firstStart;
  if (!(spanC > 0) || !(spanT > 0) || !(totalSpan > 0) || !Number.isFinite(lastEnd)) return null;""",
'remap spanT')

t = rep(t,
"""    const tFrom = ((bars[i].startBeat - firstStart) / totalSpan) * spanC;
    const tTo = i + 1 < bars.length
      ? ((bars[i + 1].startBeat - firstStart) / totalSpan) * spanC
      : spanC;""",
"""    const tFrom = ((bars[i].startBeat - firstStart) / totalSpan) * spanT;
    const tTo = i + 1 < bars.length
      ? ((bars[i + 1].startBeat - firstStart) / totalSpan) * spanT
      : spanT;""",
'remap targets spanT')

t = rep(t,
"""    return s.tFrom + ((x - s.from) / (s.to - s.from)) * (s.tTo - s.tFrom);""",
"""    const y = s.tFrom + ((x - s.from) / (s.to - s.from)) * (s.tTo - s.tFrom);
    // Дальше правого края пролёта не уезжаем (финальная черта за
    // последней долей): иначе её срежет краем viewBox.
    return y > spanT ? spanT : y;""",
'remap clamp right edge')

# 3) Вызывающие передают ширину viewBox.
t = rep(t,
"""  const barRemap = tabThumbBarRemap(anchors, offB, Number(spec && spec.b) || 0);""",
"""  const barRemap = tabThumbBarRemap(anchors, offB, Number(spec && spec.b) || 0, spanB);""",
'payload passes spanB')

t = rep(t,
"""  const barRemap = tabThumbBarRemap(anchors, off, totalBeats);""",
"""  const barRemap = tabThumbBarRemap(anchors, off, totalBeats, span);""",
'ruler passes span')

# 4) Центр пути по точкам + placement с transform (дуга не уезжает).
HELPERS = r"""// 0.941: центр пути по его точкам. getBBox() у отцепленного клона пуст
// (нет документа) — из-за этого относительный путь дуги связки не
// сдвигался вовсе, пока ноты уезжали по своим сегментам. Относительные
// команды разбираются накоплением текущей точки; точки кривых тоже
// идут в охват — для сдвига целиком этого достаточно.
function tabThumbPathXs(d) {
  if (typeof d !== 'string' || !d) return null;
  const tokens = d.match(/[MLHVCSQTAZmlhvcsqtaz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
  if (!tokens) return null;
  const xs = [];
  let cmd = '';
  let rel = false;
  let idx = 0;
  let cx = 0, cy = 0, sx = 0, sy = 0, px = 0;
  // Относительные пары кривой считаются от начала сегмента, а не цепочкой:
  // базу обновляем только на границах сегментов.
  let baseX = 0, baseY = 0;
  for (const tok of tokens) {
    if (/^[MLHVCSQTAZmlhvcsqtaz]$/.test(tok)) {
      cmd = tok.toUpperCase();
      rel = tok !== tok.toUpperCase();
      idx = 0;
      baseX = cx; baseY = cy;
      if (cmd === 'Z') { cx = sx; cy = sy; baseX = cx; baseY = cy; }
      continue;
    }
    const num = parseFloat(tok);
    if (!Number.isFinite(num) || !cmd) return null;
    if (cmd === 'H') {
      cx = rel ? baseX + num : num;
      xs.push(cx);
      baseX = cx;
    } else if (cmd === 'V') {
      cy = rel ? baseY + num : num;
      baseY = cy;
    } else if (cmd === 'A') {
      if (idx % 7 === 5) px = rel ? baseX + num : num;
      else if (idx % 7 === 6) {
        cy = rel ? baseY + num : num;
        cx = px;
        xs.push(cx);
        baseX = cx; baseY = cy;
      }
    } else if (cmd === 'M' || cmd === 'L' || cmd === 'T' || cmd === 'C' || cmd === 'S' || cmd === 'Q') {
      if (idx % 2 === 0) px = rel ? baseX + num : num;
      else {
        const y = rel ? baseY + num : num;
        xs.push(px);
        const segEnd = cmd === 'C' ? (idx % 6 === 5) : (cmd === 'S' || cmd === 'Q') ? (idx % 4 === 3) : true;
        if (segEnd) {
          cx = px; cy = y;
          baseX = cx; baseY = cy;
        }
        if (cmd === 'M' && idx === 1) { sx = px; sy = y; cx = px; cy = y; baseX = cx; baseY = cy; }
      }
    } else return null;
    idx += 1;
  }
  return xs.length ? xs : null;
}

function tabThumbPathCenterX(d) {
  const xs = tabThumbPathXs(d);
  if (!xs || !xs.length) return NaN;
  let mn = Infinity, mx = -Infinity;
  for (const x of xs) { if (x < mn) mn = x; if (x > mx) mx = x; }
  return (mn + mx) / 2;
}

// Куда локальная координата элемента попадает на картинке: его
// собственный transform (translate/scale) поверх локальных координат.
function tabThumbSvgPlacementCx(el, localCx) {
  if (!Number.isFinite(localCx)) return NaN;
  let tx = 0, kx = 1;
  try {
    const t = (el && el.getAttribute && el.getAttribute('transform')) || '';
    const mt = t.match(/translate\(([^)]*)\)/);
    if (mt) {
      const p = mt[1].trim().split(/[\s,]+/).map(Number);
      if (Number.isFinite(p[0])) tx = p[0];
    }
    const ms = t.match(/scale\(([^)]*)\)/);
    if (ms) {
      const p = ms[1].trim().split(/[\s,]+/).map(Number);
      if (Number.isFinite(p[0]) && p[0] !== 0) kx = p[0];
    }
  } catch (_) { /* без transform */ }
  return tx + kx * localCx;
}

"""
t = rep(t,
"""// 0.940: двигаем нарисованное через отображение тактов. Тексты (цифры""",
HELPERS + """// 0.940: двигаем нарисованное через отображение тактов. Тексты (цифры""",
'path center helpers')

t = rep(t,
"""  const shiftEl = (el, cx) => {
    if (!Number.isFinite(cx)) return;
    const dx = F(cx) - cx;""",
"""  const shiftEl = (el, localCx) => {
    const cx = tabThumbSvgPlacementCx(el, localCx);
    if (!Number.isFinite(cx)) return;
    const dx = F(cx) - cx;""",
'shiftEl placement-aware')

t = rep(t,
"""      if (tag === 'path') {
        if (hasT) { shiftEl(el, bboxCx(el)); return; }
        const nd = tabThumbRemapPathD(el.getAttribute('d'), F);
        if (nd === null) shiftEl(el, bboxCx(el));
        else el.setAttribute('d', nd);""",
"""      if (tag === 'path') {
        const dAttr = el.getAttribute('d');
        const centerX = tabThumbPathCenterX(dAttr);
        if (hasT) { shiftEl(el, Number.isFinite(centerX) ? centerX : bboxCx(el)); return; }
        const nd = tabThumbRemapPathD(dAttr, F);
        if (nd === null) shiftEl(el, Number.isFinite(centerX) ? centerX : bboxCx(el));
        else el.setAttribute('d', nd);""",
'path branch center by points')

t = rep(t,
"""      } else if (tag === 'rect') {
        if (hasT) { shiftEl(el, num('x')); return; }""",
"""      } else if (tag === 'rect') {
        if (hasT) { shiftEl(el, num('x') + (Number.isFinite(num('width')) ? num('width') : 0) / 2); return; }""",
'rect hasT center')

t = rep(t, '· ver 0.940</span>', '· ver 0.941</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v940';", "const CACHE_NAME = 'struchord-v941';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.941 APPLIED')
