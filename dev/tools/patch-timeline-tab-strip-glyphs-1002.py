#!/usr/bin/env python3
"""0.1002: полоса Ленты — точки/флажки едут со штилем, открывающая черта у края.

Замечания владельца по 0.1001 («Звери - Дожди-Пистолеты»), расстановку нот,
стыки и курсор не менять:

1. Точки удлинения (U+E1E7) и флажки (U+E240..U+E24F) при подгонке тактов
   полосы не сдвигались: это text внутри <g transform="translate(...)">
   без x у самого текста, а ancTx в tabThumbRemapSvgX включён только у
   ancestorTx-ремапа краёв блока. Полосе (remap.affine) каждый такой глиф
   сдвигается ровно на сдвиг своего штиля (ближайший вертикальный rect
   слева), с учётом translate группы; расстояние «штиль — глиф» после
   подгонки равно напечатанному.
2. В начале Интро перед открывающей (репризной) чертой — пустой участок
   стана и лишняя черта: синтетическая черта ставилась до аффинного
   ремапа у offsetLeft и уезжала внутрь первого такта, а естественная
   черта alphaTab вставала на границу слота. После ремапа синтетические
   rect.tab-open-bar полосы ставятся ровно на левую границу первого
   слота; до первой ноты остаётся место (натуральный зазор первого
   такта после подгонки, не меньше прежнего leftPad).

Только полоса (гейт remap.affine): одиночные табы («Зима»), сетка и
редактор не затронуты. Линейки счёта нет; курсор и стыки не меняются.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / "STRUCHORD.html"
SW = ROOT / "sw.js"

html = HTML.read_text(encoding="utf-8")


def rep(old, new, label):
    global html
    n = html.count(old)
    assert n == 1, f"{label}: count={n}"
    html = html.replace(old, new, 1)


# ---------------------------------------------- stems + ancestor translate
rep(
    """  clone.querySelectorAll('path, text, rect, line, circle, ellipse, polygon, polyline, use').forEach((el) => {""",
    """  // 0.1002: полосе Ленты (remap.affine) — центры штилей до сдвига для
  // точек/флажков ниже и сумма translate предков без гейта ancestorTx.
  const affineStems = [];
  if (remap.affine) {
    clone.querySelectorAll('rect').forEach((el) => {
      try {
        if (el.closest && el.closest('defs')) return;
        if (el.getAttribute('transform')) return;
        if ((el.getAttribute('class') || '').indexOf('tab-open-bar') >= 0) return;
        const ex = parseFloat(el.getAttribute('x'));
        const ew = parseFloat(el.getAttribute('width'));
        const eh = parseFloat(el.getAttribute('height'));
        if (!Number.isFinite(ex) || !Number.isFinite(ew) || !Number.isFinite(eh)) return;
        if (!(ew > 0) || !(eh > 3 * ew) || !(eh > 6)) return;
        affineStems.push(ex + ew / 2);
      } catch (_) {}
    });
    affineStems.sort((a, b) => a - b);
  }
  const ancTxAll = (el) => {
    if (!remap.affine) return 0;
    let tx = 0;
    let n = el.parentNode;
    while (n && n !== clone) {
      const t = n.getAttribute ? n.getAttribute('transform') : '';
      if (t) {
        if (/scale|rotate|matrix|skew/.test(t)) return 0;
        const m = t.match(/translate\\(\\s*(-?[\\d.]+)/);
        if (m) tx += parseFloat(m[1]);
      }
      n = n.parentNode;
    }
    return tx;
  };
  clone.querySelectorAll('path, text, rect, line, circle, ellipse, polygon, polyline, use').forEach((el) => {""",
    "affine-stems",
)

# --------------------------------------------------- flag/dot text branch
rep(
    """      } else if (tag === 'text' || tag === 'use') {
        const metric = tag === 'text' && remap.centerText && el.__tabTextMetric;""",
    """      } else if (tag === 'text' || tag === 'use') {
        // 0.1002: полосе Ленты точки удлинения (U+E1E7) и флажки
        // (U+E240-U+E24F) сдвигаются ровно на сдвиг своего штиля —
        // ближайшего вертикального rect слева (с учётом translate
        // группы): без этого ветка ниже их не видела (у текста нет x,
        // а ancTx работает только у ancestorTx-ремапов).
        if (remap.affine && tag === 'text' && affineStems.length) {
          const codeP = String(el.textContent || '').trim().codePointAt(0);
          const isDotOrFlag = codeP === 0xe1e7 || (codeP >= 0xe240 && codeP <= 0xe24f);
          if (isDotOrFlag) {
            const gx = ancTxAll(el) + tabThumbSvgPlacementCx(el, Number.isFinite(num('x')) ? num('x') : 0);
            if (Number.isFinite(gx)) {
              let stemCx = null;
              for (const sc of affineStems) {
                if (sc <= gx + 2 && (stemCx === null || sc > stemCx)) stemCx = sc;
              }
              if (stemCx === null) {
                let bestD = Infinity;
                for (const sc of affineStems) {
                  const dd = Math.abs(sc - gx);
                  if (dd < bestD) { bestD = dd; stemCx = sc; }
                }
              }
              if (stemCx !== null) {
                const dxStem = F(stemCx) - stemCx;
                if (Math.abs(dxStem) >= 0.01) {
                  const curT = el.getAttribute('transform') || '';
                  el.setAttribute('transform', ('translate(' + fmt(dxStem) + ' 0) ' + curT).trim());
                }
                return;
              }
            }
          }
        }
        const metric = tag === 'text' && remap.centerText && el.__tabTextMetric;""",
    "flag-dot-branch",
)

# --------------------------------------------- synthetic bar at slot edge
rep(
    """  if (barRemap) tabThumbRemapSvgX(clone, barRemap);""",
    """  if (barRemap) tabThumbRemapSvgX(clone, barRemap);
  // 0.1002: полосе Ленты синтетическая открывающая черта (реприза
  // начала песни / одинарная начала полосы) ставится ровно на левую
  // границу первого слота: до ремапа она стоит у offsetLeft и аффинная
  // подгонка увозила её внутрь такта (пустой стан и лишняя черта рядом
  // с естественной чертой alphaTab на границе слота). Естественная
  // черта ложится туда же и перекрывается синтетической.
  if (barRemap && barRemap.affine && (leftBar === 'single' || leftBar === 'open')
      && Array.isArray(barRemap.segs) && barRemap.segs.length) {
    const synthBars = Array.from(clone.querySelectorAll('rect.tab-open-bar'));
    if (synthBars.length) {
      const targetX = (Number(barRemap.off) || 0) + (Number(barRemap.segs[0].tFrom) || 0);
      let minX = Infinity;
      synthBars.forEach((r) => {
        const rx = parseFloat(r.getAttribute('x'));
        if (Number.isFinite(rx) && rx < minX) minX = rx;
      });
      if (Number.isFinite(minX)) {
        const dxBar = targetX - minX;
        if (Math.abs(dxBar) > 0.01) {
          synthBars.forEach((r) => {
            const rx = parseFloat(r.getAttribute('x'));
            if (Number.isFinite(rx)) r.setAttribute('x', String(rx + dxBar));
          });
        }
      }
    }
  }""",
    "synthetic-bar-edge",
)

# ------------------------------------------------------------------ version
rep("· ver 0.1001</span>", "· ver 0.1002</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1001';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1001';",
        "const CACHE_NAME = 'struchord-v1002';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1002 (strip dots/flags follow stems, opening bar at slot edge)")
