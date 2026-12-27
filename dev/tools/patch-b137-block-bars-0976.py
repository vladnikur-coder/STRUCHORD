#!/usr/bin/env python3
# 0.976 · B-137: зазор у крайних черт таб-блоков + ховер/клик/перетаскивание
# по настоящим тактовым чертам alphaTab.
#
# 1) РЕПРИЗА/КРАЙНИЕ ЧЕРТЫ: между открывающей (синтетической у начала
#    ряда или кромкой viewBox) чертой и первой цифрой/паузой блока и
#    между последней цифрой/паузой и закрывающей чертой — зазор >= 16 px
#    на экране. Реализация: «резиновая лента» 0.971 расширена на оба
#    края для всех сеточных блоков (bp>0, не alignRight): сдвиг у кромки
#    считается из замера содержимого первой печати (tabThumbSvgContentEdges)
#    в экранных px (16 * vbW / svgCssW), ленты сходятся на нет к
#    внутренним тактовым чертам. Размер цифр и масштаб не меняются.
# 2) ХОВЕР ПО ТАКТАМ: tabBlockBarRangesForSquare больше не ищет
#    .tab-digits-svg/.tab-digits-barline и не делит по долям: границы —
#    настоящие тактовые черты .tab-thumb svg (tabThumbBarlineCenters:
#    rect ровно на высоту стана; клиентские центры — из bounding rect,
#    поэтому верны после зума/перепечати/resize). Крайние — края
#    карточки. Те же границы: tabSyncBlockBarSlots ставит слоты по
#    чертам (вызовы: tabThumbApply, tabThumbOnResize, дебаунс после
#    applySquareZoom), клик — через слоты/фолбэк на ranges,
#    перетаскивание — через ranges. Пропорциональный фолбэк остался
#    только когда картинки ещё нет.
# Только блоки (nat без cell, bp>0): ячейки в ряду с аккордами
# (alignRight), Лента и окно редактора не затрагиваются.
import io

HTML_PATH = 'STRUCHORD.html'
SW_PATH = 'sw.js'

src = io.open(HTML_PATH, encoding='utf-8').read()


def rep(old, new, name):
    global src
    n = src.count(old)
    assert n == 1, f'{name}: occurrences={n}'
    src = src.replace(old, new)
    print('ok', name)


# 1) Чистые помощники: центры тактовых черт по геометрии + края содержимого.
rep("""// 0.971: «резиновая лента» левого края блока (см. tabThumbSvgForCell):""",
    """// 0.976: настоящие тактовые черты пейлоада alphaTab по геометрии rect:
// черта стана — вертикальный rect ровно на высоту стана (y=staffTop,
// h=staffSpan, обе кромки на границах стана); штили под этот критерий
// не попадают. Двойная черта (тонкий+толстый с зазором <= 7) — одна
// группа. Возвращает группы {left, right, center, idxs} по возрастанию x.
function tabThumbBarlineCenters(geoms) {
  const list = (Array.isArray(geoms) ? geoms : []).filter((g) => g && Number.isFinite(g.x) && Number.isFinite(g.y) && Number.isFinite(g.w) && Number.isFinite(g.h));
  const horiz = list.filter((g) => g.h > 0 && g.h <= 6 && g.w > g.h * 3);
  if (!horiz.length) return [];
  let staffRight = -Infinity;
  horiz.forEach((g) => { staffRight = Math.max(staffRight, g.x + g.w); });
  let staffTop = Infinity, staffBottom = -Infinity;
  horiz.forEach((g) => {
    if (Math.abs(g.x + g.w - staffRight) > 2) return;
    staffTop = Math.min(staffTop, g.y);
    staffBottom = Math.max(staffBottom, g.y + g.h);
  });
  const staffSpan = staffBottom - staffTop;
  if (!(staffSpan > 8) || !Number.isFinite(staffRight)) return [];
  const cand = [];
  list.forEach((g, idx) => {
    if (!(g.w > 0) || g.w > 8 || g.h < staffSpan * 0.9) return;
    if (Math.abs(g.y - staffTop) > 2 || Math.abs(g.y + g.h - staffBottom) > 2) return;
    cand.push({ x: g.x, w: g.w, idx });
  });
  cand.sort((a, b) => a.x - b.x);
  const groups = [];
  cand.forEach((c) => {
    const last = groups[groups.length - 1];
    if (last && c.x - last.right <= 7) {
      last.right = Math.max(last.right, c.x + c.w);
      last.idxs.push(c.idx);
    } else {
      groups.push({ left: c.x, right: c.x + c.w, idxs: [c.idx] });
    }
  });
  groups.forEach((gr) => { gr.center = (gr.left + gr.right) / 2; });
  return groups;
}

// 0.976: края нотного содержимого (цифры ладов и паузы) первой печати в
// единицах svg: {left, right, firstRight, lastLeft} или null, если
// замер недоступен (тогда зазор не трогаем). Служебные глифы (ключ,
// размер — SMuFL-коды, не ASCII-цифры) в содержимое не входят.
function tabThumbSvgContentEdges(svgEl) {
  if (!svgEl || !svgEl.querySelectorAll) return null;
  try {
    const sr = svgEl.getBoundingClientRect ? svgEl.getBoundingClientRect() : null;
    const vbAttr = String(svgEl.getAttribute('viewBox') || '').trim().split(/\\s+/).map(Number);
    const vbX = vbAttr.length >= 4 && Number.isFinite(vbAttr[0]) ? vbAttr[0] : 0;
    const vbW = vbAttr.length >= 4 && vbAttr[2] > 0 ? vbAttr[2] : (parseFloat(svgEl.getAttribute('width')) || 0);
    if (!sr || !(sr.width > 0) || !(vbW > 0)) return null;
    const scale = sr.width / vbW;
    const boxes = [];
    svgEl.querySelectorAll('text').forEach((t) => {
      const txt = String(t.textContent || '').trim();
      if (!txt) return;
      const code = txt.codePointAt(0);
      const isDigit = /^[0-9]/.test(txt) || (/^\\(/.test(txt) && /[0-9]/.test(txt));
      const isRest = code >= 0xe4e0 && code <= 0xe4ff;
      if (!isDigit && !isRest) return;
      const b = t.getBoundingClientRect ? t.getBoundingClientRect() : null;
      if (!b || !(b.width > 0)) return;
      boxes.push({ l: vbX + (b.left - sr.left) / scale, r: vbX + (b.right - sr.left) / scale });
    });
    if (!boxes.length) return null;
    boxes.sort((a, b) => a.l - b.l);
    const first = boxes[0];
    let last = boxes[0];
    boxes.forEach((b) => { if (b.r > last.r) last = b; });
    return { left: first.l, right: last.r, firstRight: first.r, lastLeft: last.l };
  } catch (_) { return null; }
}

// 0.971: «резиновая лента» левого края блока (см. tabThumbSvgForCell):""",
    'barline-and-content-helpers')

# 2) Лента: опциональный правый край (0.976) — обратная совместимость с 0.971.
rep("""function tabThumbBlockEdgeRemap(x0, a2, du) {
  if (!(du > 0.05) || !(a2 > x0 + 8)) return null;
  return {
    off: 0,
    ancestorTx: true,
    apply: (v) => (v <= x0 ? v + du : v >= a2 ? v : v + (du * (a2 - v)) / (a2 - x0)),
  };
}""",
    """function tabThumbBlockEdgeRemap(x0, a2, du, rStart, rEnd, rDu) {
  const leftOk = du > 0.05 && a2 > x0 + 8;
  const rightOk = rDu > 0.05 && rEnd > rStart + 8;
  if (!leftOk && !rightOk) return null;
  return {
    off: 0,
    ancestorTx: true,
    apply: (v) => {
      let s = v;
      if (leftOk) s += v <= x0 ? du : v >= a2 ? 0 : (du * (a2 - v)) / (a2 - x0);
      if (rightOk) s -= v <= rStart ? 0 : v >= rEnd ? rDu : (rDu * (v - rStart)) / (rEnd - rStart);
      return s;
    },
  };
}""",
    'edge-remap-right')

# 3) SvgForCell: лента на оба края для всех сеточных блоков, зазор >= 16 px.
rep("""      // на 0.625rem влево (0.941), а сдвиг 0.966 двигал только
      // синтетическую открывающую черту. «Резиновая лента» от кромки
      // viewBox (только leftBar — ровно те карточки, где padding-left
      // срезан и резать есть что): полный сдвиг у кромки, ноль — к
      // концу первого такта; середина и правый край не двигаются.
      // Синтетическую черту на время ремапа снимаем (она уже стоит на
      // границе тела) и возвращаем с поправкой на расширение viewBox
      // из fitAspect выше — lx считался без него.
      if (blockPadPx > 0 && thumbWPx > 0 && !alignRight && !barRemap && (leftBar === 'single' || leftBar === 'open')) {
        const svgWR = parseFloat(svgEl.getAttribute('width')) || 0;
        const x0R = Math.max(0, Math.min(Number(offsetLeft) || 0, Math.max(0, svgWR - 24)));
        const vbWR = Math.max(1, svgWR - x0R + viewBoxExtraW);
        const svgCssWR = thumbWPx + blockPadPx * 2;
        const duR = (blockPadPx * vbWR) / svgCssWR;
        let a2R = staffRight;
        rects.forEach((r) => {
          const g = geom(r);
          if (!Number.isFinite(g.x) || !Number.isFinite(g.w) || !Number.isFinite(g.h)) return;
          if (g.w <= 0 || g.w > 10 || g.h < staffSpan * 0.9) return;
          if (g.x <= x0R + 24 || g.x >= staffRight - 24) return;
          a2R = Math.min(a2R, g.x);
        });
        a2R = Math.max(a2R, Math.min(staffRight, x0R + 0.3 * vbWR));
        const edgeRemap = tabThumbBlockEdgeRemap(x0R, a2R, duR);""",
    """      // на 0.625rem влево (0.941), а сдвиг 0.966 двигал только
      // синтетическую открывающую черту. «Резиновая лента» от кромки
      // viewBox: полный сдвиг у кромки, ноль — к концу первого такта.
      // 0.976: та же лента на оба края — зазор у крайних черт не меньше
      // 16 px на экране (открывающая черта ↔ первая цифра/пауза и
      // последняя цифра/пауза ↔ закрывающая): сдвиги первого/последнего
      // такта считаются по замеру содержимого первой печати в экранных
      // px при этой ширине карточки и гаснут к внутренним тактовым
      // чертам; размер цифр и масштаб не меняются. Падбокс-сдвиг 0.971 —
      // только карточкам начала ряда (leftBar), как раньше.
      // Синтетическую черту на время ремапа снимаем (она уже стоит на
      // границе тела) и возвращаем с поправкой на расширение viewBox
      // из fitAspect выше — lx считался без него.
      if (blockPadPx > 0 && thumbWPx > 0 && !alignRight && !barRemap) {
        const svgWR = parseFloat(svgEl.getAttribute('width')) || 0;
        const x0R = Math.max(0, Math.min(Number(offsetLeft) || 0, Math.max(0, svgWR - 24)));
        const vbWR = Math.max(1, svgWR - x0R + viewBoxExtraW);
        const svgCssWR = thumbWPx + blockPadPx * 2;
        const duPadUnit = svgCssWR > 0 ? (blockPadPx * vbWR) / svgCssWR : 0;
        const duPad = (leftBar === 'single' || leftBar === 'open') ? duPadUnit : 0;
        const dSynthR = svgCssWR > 0 ? (blockPadPx * viewBoxExtraW) / svgCssWR : 0;
        const barCentersR = tabThumbBarlineCenters(rects.map((r) => geom(r)));
        const internalR = barCentersR.filter((c) => c.center > x0R + 24 && c.center < staffRight - 24).map((c) => c.center);
        let a2R = internalR.length ? internalR[0] : Math.min(staffRight, x0R + 0.3 * vbWR);
        if (a2R < x0R + 80) a2R = Math.min(staffRight, x0R + 0.3 * vbWR);
        const aR = internalR.length ? internalR[internalR.length - 1] : Math.max(x0R + 80, x0R + 0.7 * vbWR);
        let signLeftR = staffRight + Math.max(0, viewBoxExtraW);
        if (thin && thin.el) {
          const tx = parseFloat(thin.el.getAttribute('x'));
          if (Number.isFinite(tx)) signLeftR = tx;
        }
        let endRR = signLeftR;
        if (thin && thin.el) endRR = Math.max(endRR, signLeftR + (parseFloat(thin.el.getAttribute('width')) || thin.g.w || 0));
        if (songEnd && thick && thick.el) {
          const txr = parseFloat(thick.el.getAttribute('x'));
          const twr = parseFloat(thick.el.getAttribute('width'));
          if (Number.isFinite(txr) && Number.isFinite(twr)) endRR = Math.max(endRR, txr + twr);
        }
        if (!(endRR > aR + 8)) endRR = Math.max(staffRight + Math.max(0, viewBoxExtraW), aR + 8);
        let duL = duPad;
        let duRr = 0;
        const edgesR = tabThumbSvgContentEdges(svgEl);
        if (edgesR && svgCssWR > 0) {
          const reqU = (17 * vbWR) / svgCssWR;
          let signRightR = x0R + duPadUnit;
          const synthNowR = Array.from(clone.querySelectorAll('rect.tab-open-bar'));
          if (synthNowR.length) {
            signRightR = Math.max(...synthNowR.map((r) => (parseFloat(r.getAttribute('x')) || 0) + (parseFloat(r.getAttribute('width')) || 0))) + dSynthR;
          }
          const taperL = (x) => (a2R > x0R + 8 ? Math.min(1, Math.max(0, (a2R - x) / (a2R - x0R))) : (x <= x0R ? 1 : 0));
          const gapL0 = edgesR.left - signRightR;
          const fL = taperL(edgesR.left);
          if (gapL0 < reqU && fL > 0.05) {
            let needL = (reqU - gapL0) / fL;
            const fFr = taperL(edgesR.firstRight);
            if (fFr > 0.05) {
              const maxL = (a2R - 6 - edgesR.firstRight) / fFr;
              if (Number.isFinite(maxL) && maxL > 0) needL = Math.min(needL, maxL);
            }
            if (needL > duL) duL = needL;
          }
          const leftShiftAt = (x) => (duL > 0.05 && a2R > x0R + 8 ? duL * taperL(x) : 0);
          const gapR0 = signLeftR - (edgesR.right + leftShiftAt(edgesR.right));
          const taperR = (x) => (endRR > aR + 8 ? Math.min(1, Math.max(0, (x - aR) / (endRR - aR))) : 0);
          const gR = taperR(edgesR.right);
          if (gapR0 < reqU && gR > 0.05) {
            let needR = (reqU - gapR0) / gR;
            const gLastL = taperR(edgesR.lastLeft);
            if (gLastL > 0.05) {
              const maxR = (edgesR.lastLeft + leftShiftAt(edgesR.lastLeft) - aR - 6) / gLastL;
              if (Number.isFinite(maxR) && maxR > 0) needR = Math.min(needR, maxR);
            }
            if (needR > 0) duRr = needR;
          }
        }
        const edgeRemap = tabThumbBlockEdgeRemap(x0R, a2R, duL, aR, endRR, duRr);""",
    'svgforcell-gap-remap')

# 4) DOM-помощники перед tabBlockBarRangesForSquare + переписанные границы.
rep("""function tabBlockBarRangesForSquare(sq, ts, el) {""",
    """// 0.976: клиентские центры внутренних тактовых черт .tab-thumb svg
// блока. Центры — из bounding rect самих rect: после зума (растяжение
// 0.968/0.972), перепечати и resize они уже на экране. Крайние черты
// (открывающая у кромки и закрывающая у правого края) — не границы:
// крайние слоты идут до краёв карточки.
function tabThumbInternalBarlineClientCenters(svg) {
  if (!svg || !svg.querySelectorAll) return [];
  try {
    const rectEls = Array.from(svg.querySelectorAll('rect'));
    const geoms = rectEls.map((r) => ({
      x: parseFloat(r.getAttribute('x')), y: parseFloat(r.getAttribute('y')),
      w: parseFloat(r.getAttribute('width')), h: parseFloat(r.getAttribute('height')),
    }));
    const groups = tabThumbBarlineCenters(geoms);
    if (!groups.length) return [];
    let vbX = 0, vbW = 0, vbH = 0;
    const vbv = svg.viewBox && svg.viewBox.baseVal;
    if (vbv && Number.isFinite(vbv.x) && vbv.width > 0) { vbX = vbv.x; vbW = vbv.width; vbH = vbv.height || 0; }
    else {
      const p = String(svg.getAttribute('viewBox') || '').trim().split(/\\s+/).map(Number);
      if (p.length >= 4 && p[2] > 0) { vbX = p[0]; vbW = p[2]; vbH = p[3] || 0; }
    }
    const sr = svg.getBoundingClientRect ? svg.getBoundingClientRect() : null;
    const par = String(svg.getAttribute('preserveAspectRatio') || '');
    const out = [];
    groups.forEach((gr) => {
      if (vbW > 0 && !(gr.center > vbX + 24 && gr.center < vbX + vbW - 24)) return;
      let sum = 0, n = 0;
      gr.idxs.forEach((idx) => {
        const el = rectEls[idx];
        const b = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
        if (b && b.width > 0) { sum += b.x + b.width / 2; n += 1; }
      });
      let cx = null;
      if (n) cx = sum / n;
      else if (sr && vbW > 0 && sr.width > 0) {
        if (par.indexOf('none') >= 0) cx = sr.left + ((gr.center - vbX) / vbW) * sr.width;
        else {
          const s0 = vbH > 0 ? Math.min(sr.width / vbW, sr.height / vbH) : sr.width / vbW;
          const offX = par.indexOf('xMax') === 0 ? sr.width - vbW * s0 : par.indexOf('xMin') === 0 ? 0 : (sr.width - vbW * s0) / 2;
          cx = sr.left + offX + (gr.center - vbX) * s0;
        }
      }
      if (cx != null && Number.isFinite(cx)) out.push(cx);
    });
    out.sort((a, b) => a - b);
    return out;
  } catch (_) { return []; }
}

function syncAllTabBlockBarSlots() {
  try {
    document.querySelectorAll('.squares-list .tab-insert').forEach((c) => {
      try { tabSyncBlockBarSlots(c); } catch (_) {}
    });
  } catch (_) {}
}

let tabBarSlotSyncTimer = 0;
function scheduleTabBlockBarSlotSync() {
  if (tabBarSlotSyncTimer) clearTimeout(tabBarSlotSyncTimer);
  tabBarSlotSyncTimer = setTimeout(() => {
    tabBarSlotSyncTimer = 0;
    syncAllTabBlockBarSlots();
  }, 250);
}

function tabBlockBarRangesForSquare(sq, ts, el) {""",
    'dom-barline-helpers')

rep("""  const cardRect = card.getBoundingClientRect ? card.getBoundingClientRect() : null;
  const svg = card.querySelector('.tab-digits-svg');
  const svgRect = svg && svg.getBoundingClientRect ? svg.getBoundingClientRect() : null;
  const refRect = (svgRect && svgRect.width > 0) ? svgRect : cardRect;
  if (!refRect || !(refRect.width > 0)) {
    return bars.map((b) => ({ ...b, x0: 0, x1: 0, cardLeft: 0, cardRight: 0 }));
  }
  const leftEdge = cardRect && cardRect.width > 0 ? cardRect.left : refRect.left;
  const rightEdge = cardRect && cardRect.width > 0 ? cardRect.right : refRect.right;
  let splits = null;
  if (svg && svgRect && svgRect.width > 0 && bars.length > 1) {
    const vb = (svg.getAttribute('viewBox') || '').trim().split(/\\s+/).map(Number);
    const vbW = vb.length >= 3 && vb[2] > 0 ? vb[2] : refRect.width;
    const lines = [...svg.querySelectorAll('.tab-digits-barline')]
      .map((ln) => Number(ln.getAttribute('x1')))
      .filter((x) => Number.isFinite(x))
      .sort((a, b) => a - b);
    if (lines.length === bars.length - 1) {
      const scaleX = svgRect.width / vbW;
      splits = lines.map((x) => svgRect.left + x * scaleX);
    }
  }
  if (!splits) {
    splits = [];
    for (let i = 0; i < bars.length - 1; i += 1) {
      splits.push(refRect.left + (bars[i].end / beats) * refRect.width);
    }
  }""",
    """  const cardRect = card.getBoundingClientRect ? card.getBoundingClientRect() : null;
  if (!cardRect || !(cardRect.width > 0)) {
    return bars.map((b) => ({ ...b, x0: 0, x1: 0, cardLeft: 0, cardRight: 0 }));
  }
  const leftEdge = cardRect.left;
  const rightEdge = cardRect.right;
  // 0.976: границы — настоящие тактовые черты alphaTab в .tab-thumb svg
  // в клиентских координатах на момент вызова (зум, перепечать и resize
  // уже в геометрии rect); крайние такты — до краёв карточки.
  // Пропорционально долям делим только когда картинки ещё нет.
  let splits = null;
  if (bars.length > 1) {
    const thumbSvg = card.querySelector ? card.querySelector('.tab-thumb svg') : null;
    if (thumbSvg) {
      const centers = tabThumbInternalBarlineClientCenters(thumbSvg)
        .filter((x) => x > leftEdge + 3 && x < rightEdge - 3);
      if (centers.length === bars.length - 1) splits = centers;
    }
  }
  if (!splits) {
    splits = [];
    for (let i = 0; i < bars.length - 1; i += 1) {
      splits.push(leftEdge + (bars[i].end / beats) * cardRect.width);
    }
  }""",
    'ranges-real-barlines')

# 5) Слоты: по настоящим чертам .tab-thumb svg (старый digits-путь — фолбэк).
rep("""function tabSyncBlockBarSlots(card, layout) {
  if (!card || !card.querySelectorAll) return;
  const slots = card.querySelectorAll(':scope > .tab-bar-slot');
  if (!slots || !slots.length) return;
  const cr = card.getBoundingClientRect ? card.getBoundingClientRect() : null;
  const cw = cr && cr.width > 0 ? cr.width : card.clientWidth;
  if (!(cw > 0)) return;
  const body = card.querySelector('.tab-insert-body');""",
    """function tabSyncBlockBarSlots(card, layout) {
  if (!card || !card.querySelectorAll) return;
  const slots = card.querySelectorAll(':scope > .tab-bar-slot');
  if (!slots || !slots.length) return;
  const cr = card.getBoundingClientRect ? card.getBoundingClientRect() : null;
  const cw = cr && cr.width > 0 ? cr.width : card.clientWidth;
  if (!(cw > 0)) return;
  // 0.976: сеточному блоку слоты подсветки — от настоящих тактовых черт
  // .tab-thumb svg до краёв карточки (те же границы, что у клика и
  // перетаскивания в tabBlockBarRangesForSquare).
  const thumbSvg = card.querySelector ? card.querySelector('.tab-thumb svg') : null;
  if (thumbSvg && cr && cr.width > 0 && slots.length > 1) {
    const centers = tabThumbInternalBarlineClientCenters(thumbSvg)
      .filter((x) => x > cr.left + 3 && x < cr.right - 3);
    if (centers.length === slots.length - 1) {
      const splits = centers.map((x) => Math.round(x - cr.left));
      for (let i = 0; i < slots.length; i += 1) {
        const left = i === 0 ? 0 : splits[i - 1];
        const right = i === slots.length - 1 ? Math.round(cw) : splits[i];
        slots[i].style.left = left + 'px';
        slots[i].style.width = Math.max(1, right - left) + 'px';
      }
      return;
    }
  }
  const body = card.querySelector('.tab-insert-body');""",
    'slots-real-barlines')

# 6) Синк слотов: после перепечати (apply), после зума (дебаунс), после resize.
rep("""  // Линейка — сосед картинки внутри карточки, а не её часть: картинка
  // перерисовывается целиком, линейка обновляется рядом.
  const card = el.closest ? el.closest('.tab-insert') : null;
  const root = card || el.parentElement || el;""",
    """  // Линейка — сосед картинки внутри карточки, а не её часть: картинка
  // перерисовывается целиком, линейка обновляется рядом.
  const card = el.closest ? el.closest('.tab-insert') : null;
  // 0.976: слоты ховера блока — по настоящим тактовым чертам новой картинки.
  try { if (card && typeof tabSyncBlockBarSlots === 'function') tabSyncBlockBarSlots(card); } catch (_) {}
  const root = card || el.parentElement || el;""",
    'apply-sync-slots')
rep("""  if (squareZoom <= 1.001 && typeof teardownTabThumbZoomStretch === 'function') teardownTabThumbZoomStretch();""",
    """  if (squareZoom <= 1.001 && typeof teardownTabThumbZoomStretch === 'function') teardownTabThumbZoomStretch();
  // 0.976: слоты подсветки тактов пересчитаются дебаунсом после жеста —
  // на настоящие черты в новом масштабе (и обратно на 100%).
  if (typeof scheduleTabBlockBarSlotSync === 'function') scheduleTabBlockBarSlotSync();""",
    'zoom-sync-slots')
rep("""      if (anyCleared && tabThumbStretchActive && typeof teardownTabThumbZoomStretch === 'function') teardownTabThumbZoomStretch();
      if (typeof tabThumbScheduleScan === 'function') tabThumbScheduleScan();
      if (anyCleared && zF > 1.001 && typeof ensureTabThumbZoomStretch === 'function') ensureTabThumbZoomStretch();""",
    """      if (anyCleared && tabThumbStretchActive && typeof teardownTabThumbZoomStretch === 'function') teardownTabThumbZoomStretch();
      if (typeof tabThumbScheduleScan === 'function') tabThumbScheduleScan();
      if (anyCleared && zF > 1.001 && typeof ensureTabThumbZoomStretch === 'function') ensureTabThumbZoomStretch();
      // 0.976: уцелевшие без перепечати блоки — слоты по чертам новой ширины.
      if (typeof syncAllTabBlockBarSlots === 'function') syncAllTabBlockBarSlots();""",
    'resize-sync-slots')

# 7) Версия 0.976.
rep("""<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.975</span>""",
    """<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.976</span>""",
    'version-html')

io.open(HTML_PATH, 'w', encoding='utf-8').write(src)
print('html written', len(src.encode('utf-8')))

sw = io.open(SW_PATH, encoding='utf-8').read()
assert sw.count("const CACHE_NAME = 'struchord-v975';") == 1, 'sw version occurrences'
sw = sw.replace("const CACHE_NAME = 'struchord-v975';", "const CACHE_NAME = 'struchord-v976';")
io.open(SW_PATH, 'w', encoding='utf-8').write(sw)
print('sw.js written')
