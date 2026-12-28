#!/usr/bin/env python3
"""0.938 (B-137, запрос владельца): тактовые черты ровно на «1».

1) Якоря долей несут barX — левую кромку такта (boundsLookup
   BarBounds.visualBounds.x), т.е. саму тактовую черту стана.
2) tabThumbRulerMarks: внутри такта счёт идёт равномерной временной
   сеткой, а стыки тактов стоят на реальных чертах (barX): «1» ровно на
   черте, «та и та» между чертами равномерно (0.937 глобальная сетка
   черты не учитывала).
3) Пейлоад миниатюры отдаёт позиции черт (bars: startBeat + frac в
   обрезанной картинке); tabThumbApply кладёт их в клетку Ленты
   (dataset.tabBars) и просит перерисовать линейку.
4) renderRhythmTrack для таб-клетки с этими данными ставит «1», черту
   линейки и счёт по кусочно-линейной сетке между чертами стана с учётом
   letterbox-масштаба картинки в клетке. Без данных — прежняя линейная
   сетка (fallback, аккордовые клетки не тронуты).

Применять к 0.937 одним запуском. Версия: 0.937 -> 0.938, sw -> struchord-v938.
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

# 1) Якоря: левая кромка такта.
t = rep(t,
"""            onX: Number.isFinite(bb.onNotesX) ? bb.onNotesX : vb.x,
            bar: info.bar,""",
"""            onX: Number.isFinite(bb.onNotesX) ? bb.onNotesX : vb.x,
            // 0.938: левая кромка такта (сама черта) — счёт ставится ровно на «1».
            barX: barBounds && barBounds.visualBounds && Number.isFinite(barBounds.visualBounds.x)
              ? barBounds.visualBounds.x
              : vb.x,
            bar: info.bar,""",
'anchors barX')

# 2) Marks: кусочно-линейно между тактовыми чертами.
t = rep(t,
"""  // 0.937: фиксированная временная сетка счёта — от начала первой доли до
  // конца последней (якоря alphaTab движок местами поджимает, и «та и та»
  // слипались не на своих местах).
  const listX0 = list[0].x0;
  const listX1 = list[list.length - 1].x1;""",
"""  // 0.938: внутри такта счёт идёт равномерной временной сеткой, а стыки
  // тактов стоят на реальных тактовых чертах стана (barX): «1» ровно на
  // черте, «та и та» между чертами — равномерно и не слипаются там, где
  // движок поджал ноты (0.937 смотрела сетку глобально и черты теряла).
  const barSegs = [];
  {
    const byBar = new Map();
    for (const a of list) {
      let seg = byBar.get(a.bar);
      if (!seg) {
        seg = {
          bar: a.bar,
          startBeat: a.start,
          x0: Number.isFinite(a.barX) ? a.barX : a.x0,
          x1: a.x1,
          endBeat: totalBeats,
        };
        byBar.set(a.bar, seg);
        barSegs.push(seg);
      }
      if (a.x1 > seg.x1) seg.x1 = a.x1;
    }
    barSegs.sort((p, q) => p.startBeat - q.startBeat);
    for (let i = 0; i + 1 < barSegs.length; i++) {
      barSegs[i].x1 = barSegs[i + 1].x0;
      barSegs[i].endBeat = barSegs[i + 1].startBeat;
    }
  }""",
'marks bar segments')

t = rep(t,
"""    if (!anchor || bars.get(anchor.bar)) continue;
    const x = listX0 + (node / totalBeats) * (listX1 - listX0);""",
"""    if (!anchor || bars.get(anchor.bar)) continue;
    const seg = barSegs.find((s2) => node >= s2.startBeat - 1e-9 && node < s2.endBeat - 1e-9) || null;
    let x = anchor.x0;
    if (seg && seg.endBeat > seg.startBeat) {
      const f = Math.min(1, Math.max(0, (node - seg.startBeat) / (seg.endBeat - seg.startBeat)));
      x = seg.x0 + f * (seg.x1 - seg.x0);
    }""",
'marks piecewise x')

# 3) Пейлоад: позиции тактовых черт для Ленты.
t = rep(t,
"""  return { svg, ticks: ruler.ticks, subticks: ruler.subticks, counts: ruler.counts };""",
"""  // 0.938: позиции тактовых черт в обрезанной картинке — Лента ставит по
  // ним «1» и черту линейки ровно на черту стана.
  const bars = [];
  {
    const offB = Math.max(0, Math.min(Number(offsetLeft) || 0, Math.max(0, svgWidth - 24)));
    const spanB = Math.max(1, svgWidth - offB);
    const seenBars = new Set();
    for (const a of anchors) {
      if (seenBars.has(a.bar)) continue;
      seenBars.add(a.bar);
      const bx = Number.isFinite(a.barX) ? a.barX : a.x0;
      bars.push({ start: a.start, frac: Math.round(Math.min(1, Math.max(0, (bx - offB) / spanB)) * 1e6) / 1e6 });
    }
  }
  return { svg, ticks: ruler.ticks, subticks: ruler.subticks, counts: ruler.counts, bars };""",
'payload bars')

# 4) Apply: клетке Ленты — dataset + перерисовка линейки; планировщик рядом со сканером.
t = rep(t,
"""  const counts = root.querySelector('[data-tab-counts]');
  if (counts) counts.innerHTML = payload.counts || '';
}""",
"""  const counts = root.querySelector('[data-tab-counts]');
  if (counts) counts.innerHTML = payload.counts || '';
  // 0.938: клетке Ленты отдаём позиции тактовых черт — общая линейка
  // переставит «1» и свою черту ровно на черту стана.
  const tlCell = el.closest ? el.closest('.tl-cell--tab') : null;
  if (tlCell && Array.isArray(payload.bars) && payload.bars.length) {
    try { tlCell.dataset.tabBars = JSON.stringify(payload.bars); } catch (_) {}
    tabThumbScheduleRhythm();
  }
}""",
'apply stores bars')

t = rep(t,
"""    // 0.877: ширина «цифрового» стана зависит от замера сетки — считаем
    // сразу после того, как карточки попали в документ.
    try { tabDigitsFit(document); } catch (_) {}
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
  else setTimeout(run, 16);
}""",
"""    // 0.877: ширина «цифрового» стана зависит от замера сетки — считаем
    // сразу после того, как карточки попали в документ.
    try { tabDigitsFit(document); } catch (_) {}
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
  else setTimeout(run, 16);
}

// 0.938: картинка клетки Ленты пришла позже линейки — перерисовать счёт по
// тактовым чертам стана (один раз на кадр, не на каждую клетку).
let tabThumbRhythmQueued = false;
function tabThumbScheduleRhythm() {
  if (tabThumbRhythmQueued) return;
  tabThumbRhythmQueued = true;
  const run = () => {
    tabThumbRhythmQueued = false;
    try { if (typeof renderRhythmTrack === 'function') renderRhythmTrack(); } catch (_) {}
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
  else setTimeout(run, 16);
}""",
'schedule rhythm')

# 5) renderRhythmTrack: высота клетки в захвате и кусочно-линейный x для таб-клеток.
t = rep(t,
"""    cells.push({ key, cell, left: cellContentLeft(cell), width: cell.offsetWidth });""",
"""    cells.push({ key, cell, left: cellContentLeft(cell), width: cell.offsetWidth, height: cell.offsetHeight });""",
'rhythm capture height')

t = rep(t,
"""  cells.forEach(({ key, left, width }) => {""",
"""  cells.forEach(({ key, cell, left, width, height }) => {""",
'rhythm destructure')

t = rep(t,
"""    const barOffset = getSquareEventVisualOffsetUnits(sq, ei, parentTs);""",
"""    const barOffset = getSquareEventVisualOffsetUnits(sq, ei, parentTs);

    // 0.938: у таб-клетки с картинкой alphaTab счёт ставим по реальным
    // тактовым чертам стана (позиции приехали в пейлоаде миниатюры и лежат
    // в dataset клетки): «1» и черта линейки — ровно на черте стана,
    // внутри такта — равномерная сетка. Нет данных — прежняя линейная сетка.
    let tabBarPts = null;
    if (ev.isTab && cell && cell.dataset && cell.dataset.tabBars) {
      try {
        const svgEl = cell.querySelector('.tab-thumb svg');
        const vbParts = svgEl && svgEl.getAttribute('viewBox')
          ? svgEl.getAttribute('viewBox').trim().split(/\\s+/).map(Number)
          : null;
        const barsData = JSON.parse(cell.dataset.tabBars);
        if (vbParts && vbParts.length === 4 && vbParts.every(Number.isFinite) && vbParts[2] > 0 && vbParts[3] > 0
            && Array.isArray(barsData) && barsData.length && height > 0) {
          const scale = Math.min(width / vbParts[2], height / vbParts[3]);
          const offX = (width - vbParts[2] * scale) / 2;
          tabBarPts = barsData
            .filter((b) => b && Number.isFinite(b.start) && Number.isFinite(b.frac))
            .map((b) => ({ node: b.start, x: left + offX + b.frac * vbParts[2] * scale }));
          tabBarPts.push({ node: beats, x: left + offX + vbParts[2] * scale });
          if (tabBarPts.length < 2) tabBarPts = null;
        }
      } catch (_) { tabBarPts = null; }
    }""",
'rhythm tab bar pts')

t = rep(t,
"""      const x = left + (beatPos / beats) * width;""",
"""      let x = left + (beatPos / beats) * width;
      if (tabBarPts) {
        let pi = tabBarPts.length - 2;
        while (pi > 0 && beatPos < tabBarPts[pi].node - 1e-9) pi -= 1;
        const p0 = tabBarPts[pi];
        const p1 = tabBarPts[pi + 1];
        if (p0 && p1 && p1.node > p0.node) {
          const f2 = Math.min(1, Math.max(0, (beatPos - p0.node) / (p1.node - p0.node)));
          x = p0.x + f2 * (p1.x - p0.x);
        }
      }""",
'rhythm piecewise x')

t = rep(t, '· ver 0.937</span>', '· ver 0.938</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v937';", "const CACHE_NAME = 'struchord-v938';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.938 APPLIED')
