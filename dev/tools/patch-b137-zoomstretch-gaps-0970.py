#!/usr/bin/env python3
"""0.970 (B-137, доработка растяжения 0.968): посреди жеста зума
разрывы струн вокруг цифр растягивались вместе с картинкой, а
концы балок не сходились со штилями. Остальное не меняется.

1. Горизонтальные rect (ширина > 3 высот) в снимке группируются
   по y и сортируются по x (исходные x/width). На каждом шаге,
   всегда от исходных: для разрыва между соседними отрезками
   m — середина, half — полуширина; конец левого = m - half*k,
   начало правого = m + half*k; ширина не меньше 0.
2. Балки (path): конец, совпадающий с краем штиля (mid-rect,
   допуск 0.3 ед. viewBox), переносится на center ∓ (width/2)*k
   этого штиля — через tabThumbRemapPathD: хвостовой z срезается
   перед вызовом, " Z" добавляется после; null от переписи в d
   не пишется. Только замкнутые пути-полигоны (M/L/H/V): лиги и
   бенды не трогаются (у лиги может быть хвостовой z, но путь с
   кривыми C/S/T/Q/A пропускается целиком).
В teardown возвращаются исходные x, width и d.

Применять к 0.969 одним запуском. Версия: 0.969 -> 0.970, sw -> struchord-v970.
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
"""    tall.push({ el: r, x: g.x, right: g.x + g.w, center, h: g.h, origTransform: r.getAttribute('transform') });""",
"""    tall.push({ el: r, x: g.x, right: g.x + g.w, center, h: g.h, w: g.w, origTransform: r.getAttribute('transform') });""",
'tall stores width')

t = rep(t,
"""  const rec = {
    svg, vbX: vb.x, vbW, vbH, heightPx: ch, sy: ch / vbH,""",
"""  // 0.970: горизонтальные отрезки струн по строкам (y) — разрывы
  // вокруг цифр пересчитываются в UpdateOne от исходных x/width.
  const hGroupMap = new Map();
  Array.from(svg.querySelectorAll('rect')).forEach((r) => {
    const g = {
      x: parseFloat(r.getAttribute('x')), y: parseFloat(r.getAttribute('y')),
      w: parseFloat(r.getAttribute('width')), h: parseFloat(r.getAttribute('height')),
    };
    if (!Number.isFinite(g.x) || !Number.isFinite(g.y) || !Number.isFinite(g.w) || !Number.isFinite(g.h)) return;
    if (!(g.h > 0) || !(g.w > 3 * g.h)) return;
    const key = String(Math.round(g.y * 10000) / 10000);
    if (!hGroupMap.has(key)) hGroupMap.set(key, []);
    hGroupMap.get(key).push({
      el: r, x0: g.x, w0: g.w, right0: g.x + g.w,
      origX: r.getAttribute('x'), origW: r.getAttribute('width'),
    });
  });
  const hGroups = Array.from(hGroupMap.values());
  hGroups.forEach((segs) => segs.sort((a, b) => a.x0 - b.x0));
  // 0.970: пути (балки) — концы на краях штилей двигает UpdateOne;
  // лиги/бенды не трогаем (у них нет хвостового z — см. UpdateOne).
  const paths = Array.from(svg.querySelectorAll('path')).map((el) => ({ el, origD: el.getAttribute('d') }));
  const rec = {
    svg, vbX: vb.x, vbW, vbH, heightPx: ch, sy: ch / vbH,""",
'horizontal groups and paths in snapshot')

t = rep(t,
"""      center: tt.center,
    })),
    leftInsetPx, rightInsetPx, texts, lastK: null,""",
"""      center: tt.center, w: tt.w,
    })),
    leftInsetPx, rightInsetPx, texts, hGroups, paths, lastK: null,""",
'rec stores w/hGroups/paths')

t = rep(t,
"""  rec.rects.forEach((r) => {
    const to = r.side === 'left' ? leftTo : r.side === 'right' ? rightTo : r.center;
    r.el.setAttribute('transform', 'translate(' + fmt(to) + ' 0) scale(' + fmt(k) + ' 1) translate(' + fmt(-r.from) + ' 0)');
  });
  return true;""",
"""  rec.rects.forEach((r) => {
    const to = r.side === 'left' ? leftTo : r.side === 'right' ? rightTo : r.center;
    r.el.setAttribute('transform', 'translate(' + fmt(to) + ' 0) scale(' + fmt(k) + ' 1) translate(' + fmt(-r.from) + ' 0)');
  });
  // 0.970: разрывы струн вокруг цифр — всегда от исходных
  // отрезков: середина разрыва неподвижна, полуширина — на k.
  rec.hGroups.forEach((segs) => {
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      let nl = s.x0, nr = s.right0;
      if (i > 0) {
        const p = segs[i - 1];
        const gap = s.x0 - p.right0;
        if (gap > 0) nl = (p.right0 + s.x0) / 2 + (gap / 2) * k;
      }
      if (i < segs.length - 1) {
        const n = segs[i + 1];
        const gap = n.x0 - s.right0;
        if (gap > 0) nr = (s.right0 + n.x0) / 2 - (gap / 2) * k;
      }
      s.el.setAttribute('x', fmt(nl));
      s.el.setAttribute('width', fmt(Math.max(0, nr - nl)));
    }
  });
  // 0.970: концы балок на краях штилей — к рендерной кромке штиля
  // (центр ∓ (width/2)*k). Только замкнутые пути (балки; z в
  // конце): лиги/бенды без хвостового z не трогаем. Хвостовой z
  // срезаем перед переписью и добавляем Z после; null не пишем.
  if (rec.paths.length && typeof tabThumbRemapPathD === 'function') {
    const edges = [];
    rec.rects.forEach((r) => {
      if (r.side !== 'mid') return;
      const hw = (r.w || 0) / 2;
      edges.push({ x: r.center - hw, nx: r.center - hw * k });
      edges.push({ x: r.center + hw, nx: r.center + hw * k });
    });
    if (edges.length) {
      const mapX = (x) => {
        for (let i = 0; i < edges.length; i++) {
          if (Math.abs(x - edges[i].x) <= 0.3) return edges[i].nx;
        }
        return x;
      };
      rec.paths.forEach((p) => {
        if (!p.origD || !/z\\s*$/i.test(p.origD)) return;
        const stripped = p.origD.replace(/\\s*z\\s*$/i, '');
        let nd = null;
        try { nd = tabThumbRemapPathD(stripped, mapX); } catch (_) {}
        if (nd !== null && nd !== undefined) p.el.setAttribute('d', nd + ' Z');
      });
    }
  }
  return true;""",
'update gaps and beam ends')

t = rep(t,
"""      rec.paths.forEach((p) => {
        if (!p.origD || !/z\\s*$/i.test(p.origD)) return;""",
"""      rec.paths.forEach((p) => {
        if (!p.origD || !/z\\s*$/i.test(p.origD)) return;
        // Только балки-полигоны: пути с кривыми/дугами (лиги)
        // не трогаем вовсе, даже если замкнуты хвостовым z.
        if (/[CSTQA]/i.test(p.origD)) return;""",
'curve paths untouched')

t = rep(t,
"""    rec.rects.forEach((r) => {
      if (r.origTransform === null) r.el.removeAttribute('transform');
      else r.el.setAttribute('transform', r.origTransform);
    });
  });""",
"""    rec.rects.forEach((r) => {
      if (r.origTransform === null) r.el.removeAttribute('transform');
      else r.el.setAttribute('transform', r.origTransform);
    });
    // 0.970: исходные x/width отрезков струн и d путей.
    rec.hGroups.forEach((segs) => {
      segs.forEach((s) => {
        if (s.origX === null) s.el.removeAttribute('x'); else s.el.setAttribute('x', s.origX);
        if (s.origW === null) s.el.removeAttribute('width'); else s.el.setAttribute('width', s.origW);
      });
    });
    rec.paths.forEach((p) => {
      if (p.origD === null) p.el.removeAttribute('d'); else p.el.setAttribute('d', p.origD);
    });
  });""",
'teardown restores segments and paths')

t = rep(t, '· ver 0.969', '· ver 0.970', 'version marker')
HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, 'struchord-v969', 'struchord-v970', 'sw cache')
SW.write_text(s, encoding='utf-8')
print('done')
