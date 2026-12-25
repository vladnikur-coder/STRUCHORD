#!/usr/bin/env python3
"""0.940 (B-137, по снимку владельца с ховером): тактовые черты — на
границах тактовых слотов карточки.

Владелец навёл мышь на монолитный таб-блок: подсветка .tab-bar-slot
показала границу тактовой ячейки (слоты в карточке равны и идут по
долям), а тактовые черты стана alphaTab стоят там, где движок разложил
такты по густоте нот, — границы не совпадают. Владелец: «я хочу, чтобы
тактовые черты были на месте, где проходят границы ховера; двигай не
ховер, а тактовые черты».

Лечение: картинка миниатюры перераспределяется кусочно-линейно —
сегменты тактов (barX..barX) отображаются на слоты пропорционально
долям внутри того же общего пролёта обрезанной картинки. Глифы не
тянутся: тексты (цифры, техника) только сдвигаются по x, пути (линии
стана, черты, дуги, бенды) переписываются по точкам через ту же
функцию, поэтому дуги через тактовую черту сохраняют концы на нотах.
Мини-линейка сетки (tabThumbRulerHtml) и позиции черт пейлоада для
Ленты едут через то же отображение — «1», засечки и черты линейки
остаются ровно на черте стана в новом виде. Слоты ховера, клики по
тактам и окно редактора вставки (tabAt*) не трогаются; один такт —
перераспределения нет.

Применять к 0.939 одним запуском. Версия: 0.939 -> 0.940, sw -> struchord-v940.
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

HELPERS = r"""// 0.940: перераспределение тактов миниатюры по слотам карточки. alphaTab
// раскладывает такты по густоте нот (густой такт — шире), а карточка в
// сетке делится на равные тактовые слоты (те самые .tab-bar-slot, что
// подсвечиваются ховером), ячейки Ленты — по долям. Владелец: «тактовые
// черты должны быть на месте, где проходят границы ховера; двигай не
// ховер, а тактовые черты». Сегменты тактов (barX..barX) отображаются на
// слоты пропорционально долям внутри того же общего пролёта обрезанной
// картинки: общая ширина и крайние кромки не меняются, едут только
// внутренние границы. Один такт — перераспределять нечего (null).
function tabThumbBarRemap(anchors, off, totalBeats) {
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
        anyReal: false,
        x1: -Infinity,
      };
      byBar.set(a.bar, seg);
    }
    if (a.start < seg.startBeat) seg.startBeat = a.start;
    if (!a.placeholder) {
      seg.anyReal = true;
      if (a.x1 > seg.x1) seg.x1 = a.x1;
    }
  }
  const bars = [...byBar.values()].filter((s) => s.anyReal).sort((p, q) => p.startBeat - q.startBeat);
  if (bars.length < 2) return null;
  for (const b of bars) if (b.x1 > lastEnd) lastEnd = b.x1;
  const spanC = lastEnd - offN;
  const firstStart = bars[0].startBeat;
  const totalSpan = Number(totalBeats) - firstStart;
  if (!(spanC > 0) || !(totalSpan > 0) || !Number.isFinite(lastEnd)) return null;
  const segs = [];
  for (let i = 0; i < bars.length; i++) {
    const from = bars[i].barX - offN;
    const to = i + 1 < bars.length ? bars[i + 1].barX - offN : spanC;
    const tFrom = ((bars[i].startBeat - firstStart) / totalSpan) * spanC;
    const tTo = i + 1 < bars.length
      ? ((bars[i + 1].startBeat - firstStart) / totalSpan) * spanC
      : spanC;
    if (!(to > from) || !(tTo > tFrom)) return null;
    segs.push({ from, to, tFrom, tTo });
  }
  function apply(x) {
    if (!Number.isFinite(x)) return x;
    let s = segs[segs.length - 1];
    for (const sg of segs) {
      if (x < sg.to) { s = sg; break; }
    }
    return s.tFrom + ((x - s.from) / (s.to - s.from)) * (s.tTo - s.tFrom);
  }
  return { off: offN, segs, span: spanC, apply };
}

// Перепись x-координат абсолютного пути через функцию F: точки едут на
// новые места, дуги через границу тактов сохраняют концы на своих нотах.
// Относительные команды не разбираем — возвращаем null, и вызывающий
// сдвинет путь целиком.
function tabThumbRemapPathD(d, F) {
  if (typeof d !== 'string' || !d || typeof F !== 'function') return null;
  const tokens = d.match(/[MLHVCSQTAZmlhvcsqtaz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
  if (!tokens) return null;
  const fmt = (v) => String(Math.round(v * 100) / 100);
  const out = [];
  let cmd = '';
  let idx = 0;
  for (const tok of tokens) {
    if (/^[MLHVCSQTAZmlhvcsqtaz]$/.test(tok)) {
      if (tok !== tok.toUpperCase()) return null;
      cmd = tok;
      idx = 0;
      out.push(tok);
      continue;
    }
    const num = parseFloat(tok);
    if (!Number.isFinite(num) || !cmd || cmd === 'Z') return null;
    let isX = false;
    if (cmd === 'H') isX = true;
    else if (cmd === 'V') isX = false;
    else if (cmd === 'A') isX = (idx % 7 === 5);
    else isX = (idx % 2 === 0);
    out.push(isX ? fmt(F(num)) : tok);
    idx += 1;
  }
  return out.join(' ');
}

// 0.940: двигаем нарисованное через отображение тактов. Тексты (цифры
// ладов, техника) только сдвигаются по x — глиф не тянется; пути
// переписываются по точкам (линии стана, тактовые черты, дуги и бенды
// сохраняют форму и стыковку); элементы с transform и относительные
// пути сдвигаются целиком на величину своего центра.
function tabThumbRemapSvgX(clone, remap) {
  if (!clone || !clone.querySelectorAll || !remap || typeof remap.apply !== 'function') return;
  const off = Number(remap.off) || 0;
  const fmt = (v) => String(Math.round(v * 100) / 100);
  const F = (v) => off + remap.apply(v - off);
  const shiftEl = (el, cx) => {
    if (!Number.isFinite(cx)) return;
    const dx = F(cx) - cx;
    if (Math.abs(dx) < 0.01) return;
    const cur = el.getAttribute('transform') || '';
    el.setAttribute('transform', ('translate(' + fmt(dx) + ' 0) ' + cur).trim());
  };
  const bboxCx = (el) => {
    try {
      const b = el.getBBox();
      return b ? b.x + b.width / 2 : NaN;
    } catch (_) { return NaN; }
  };
  clone.querySelectorAll('path, text, rect, line, circle, ellipse, polygon, polyline, use').forEach((el) => {
    try {
      if (el.closest && el.closest('defs')) return;
      const tag = String(el.localName || el.tagName || '').toLowerCase();
      const hasT = !!el.getAttribute('transform');
      const num = (name) => parseFloat(el.getAttribute(name));
      if (tag === 'path') {
        if (hasT) { shiftEl(el, bboxCx(el)); return; }
        const nd = tabThumbRemapPathD(el.getAttribute('d'), F);
        if (nd === null) shiftEl(el, bboxCx(el));
        else el.setAttribute('d', nd);
      } else if (tag === 'text' || tag === 'use') {
        if (hasT) { shiftEl(el, num('x')); return; }
        const x = num('x');
        if (Number.isFinite(x)) el.setAttribute('x', fmt(F(x)));
      } else if (tag === 'rect') {
        if (hasT) { shiftEl(el, num('x')); return; }
        const x = num('x');
        const w = num('width');
        if (Number.isFinite(x)) {
          el.setAttribute('x', fmt(F(x)));
          if (Number.isFinite(w) && w >= 0) el.setAttribute('width', fmt(Math.max(0, F(x + w) - F(x))));
        }
      } else if (tag === 'line') {
        if (hasT) { shiftEl(el, bboxCx(el)); return; }
        const x1 = num('x1');
        const x2 = num('x2');
        if (Number.isFinite(x1)) el.setAttribute('x1', fmt(F(x1)));
        if (Number.isFinite(x2)) el.setAttribute('x2', fmt(F(x2)));
      } else if (tag === 'circle' || tag === 'ellipse') {
        if (hasT) { shiftEl(el, num('cx')); return; }
        const cx = num('cx');
        if (Number.isFinite(cx)) el.setAttribute('cx', fmt(F(cx)));
      } else if (tag === 'polygon' || tag === 'polyline') {
        if (hasT) { shiftEl(el, bboxCx(el)); return; }
        const pts = el.getAttribute('points');
        if (!pts) return;
        const nums = pts.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [];
        el.setAttribute('points', nums.map((tok, i) => (i % 2 === 0 ? fmt(F(parseFloat(tok))) : tok)).join(' '));
      }
    } catch (_) { /* один элемент не ломает картинку целиком */ }
  });
}

"""

# 1) Хелперы перед tabThumbSvgForCell + новый параметр barRemap.
t = rep(t,
"""function tabThumbSvgForCell(svgEl, outFretList = '', offsetLeft = 0, serviceRight = 0) {""",
HELPERS + """function tabThumbSvgForCell(svgEl, outFretList = '', offsetLeft = 0, serviceRight = 0, barRemap = null) {""",
'helpers + svgForCell signature')

# 2) Применение перераспределения к клону картинки.
t = rep(t,
"""  // Служебную подпись alphaTab в клетке не показываем.""",
"""  // 0.940: такты перераспределяются по слотам карточки — тактовые черты
  // встают на границы ховера (.tab-bar-slot), а не на места раскладки
  // alphaTab. Ховер и слоты остаются как есть.
  if (barRemap) tabThumbRemapSvgX(clone, barRemap);
  // Служебную подпись alphaTab в клетке не показываем.""",
'apply remap in svgForCell')

# 3) Пейлоад: отображение считается один раз и идёт в картинку.
t = rep(t,
"""  const svg = tabThumbSvgForCell(svgEl, encodeURIComponent(JSON.stringify(outList)), offsetLeft, serviceRight);""",
"""  const offB = Math.max(0, Math.min(Number(offsetLeft) || 0, Math.max(0, svgWidth - 24)));
  const spanB = Math.max(1, svgWidth - offB);
  // 0.940: перераспределение тактов по слотам карточки (см. tabThumbBarRemap).
  const barRemap = tabThumbBarRemap(anchors, offB, Number(spec && spec.b) || 0);
  const svg = tabThumbSvgForCell(svgEl, encodeURIComponent(JSON.stringify(outList)), offsetLeft, serviceRight, barRemap);""",
'payload builds remap')

# 4) Пейлоад: блок bars больше не объявляет offB/spanB заново.
t = rep(t,
"""  const bars = [];
  {
    const offB = Math.max(0, Math.min(Number(offsetLeft) || 0, Math.max(0, svgWidth - 24)));
    const spanB = Math.max(1, svgWidth - offB);""",
"""  const bars = [];
  {""",
'bars block reuse offB')

# 5) Пейлоад: позиции черт едут через то же отображение.
t = rep(t,
"""      // 0.939: у первого такта позиция «1» — под первой цифрой (onX), как в сетке.
      const bx = seenBars.size === 1 && Number.isFinite(a.onX) ? a.onX
        : (Number.isFinite(a.barX) ? a.barX : a.x0);""",
"""      // 0.939: у первого такта позиция «1» — под первой цифрой (onX), как в сетке.
      // 0.940: позиция едет через то же перераспределение, что и картинка, —
      // черта у линейки Ленты окажется ровно на черте стана в новом виде.
      let bx = seenBars.size === 1 && Number.isFinite(a.onX) ? a.onX
        : (Number.isFinite(a.barX) ? a.barX : a.x0);
      if (barRemap) bx = offB + barRemap.apply(bx - offB);""",
'bars fracs remapped')

# 6) Мини-линейка сетки: метки едут через то же отображение.
t = rep(t,
"""  const marks = tabThumbRulerMarks(anchors, totalBeats, steps, beatsPerBar)
    .map((m) => Object.assign(m, { frac: Math.min(1, Math.max(0, (m.x - off) / span)) }));""",
"""  // 0.940: те же слоты, что и у картинки (tabThumbBarRemap): «1» и засечки
  // встают на перенесённые тактовые черты, а не на исходные barX alphaTab.
  const barRemap = tabThumbBarRemap(anchors, off, totalBeats);
  const marks = tabThumbRulerMarks(anchors, totalBeats, steps, beatsPerBar)
    .map((m) => {
      if (barRemap) m.x = off + barRemap.apply(m.x - off);
      return Object.assign(m, { frac: Math.min(1, Math.max(0, (m.x - off) / span)) });
    });""",
'ruler marks remapped')

t = rep(t, '· ver 0.939</span>', '· ver 0.940</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v939';", "const CACHE_NAME = 'struchord-v940';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.940 APPLIED')
