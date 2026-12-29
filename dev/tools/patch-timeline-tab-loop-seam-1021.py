#!/usr/bin/env python3
"""0.1021: шов зацикливания таба без двойной черты и разрыва стана.

Диагноз по скриншоту владельца 16.49 (0.1020): в месте, где таб
зацикливается (проход квадрата sqPass>0), виден дефект «]»: две
вертикальные черты с зазором и оборванные линии стана. Замер: слева
черта x221-223 (конец левого среза), справа x228-230 (начало правого
среза, поверх — граница квадрата .tl-square::before), линии стана
обрываются на x224..227. На обычных внутренних стыках (скриншот
16.47) — одна черта и непрерывный стан; двойная черта там же была
на правом краю кадра (x2243-2245 + x2250-2252) — тот же шов.

Причина: полоса Ленты рвётся на границах задания — проход повтора
(sqPass>0) начинает новую полосу (tabTimelineStripCanAppend +
breakBefore/breakAfter в meta). Левый срез — последний срез своей
полосы: alphaTab рисует там финальную пару LightHeavy; логика 0.957
убирает толстый штрих и двигает тонкий на его место, но после
аффинного ремапа полосы он остаётся ВНУТРИ среза, не на его кромке
(последний сегмент ремапа тянется до конца нот spanC, а не до конца
стана), а линии стана там же обрываются. Правый срез — первый срез
своей полосы: начальная черта alphaTab стоит ровно на его левой
кромке. Итог на стыке: финальная черта слева от границы + начальная
справа от неё + разрыв линий между ними.

Фикс (только полосе Ленты — аффинный ремап, не songEnd):
1. Сегменты линий стана, доходящие до правого края стана, удлиняются
   в исходных координатах до конца последнего сегмента ремапа
   (off+segs[last].to) — после ремапа они заканчиваются ровно на
   правой кромке последнего среза.
2. Тонкая финальная черта после ремапа ставится вплотную к правой
   кромке полосы (x = off+segs[last].tTo − ширина) — зеркально
   синтетической открывающей черте 0.1002 слева. На стыке она
   встаёт вплотную к начальной черте следующего среза: одна
   (чуть уширенная, как положено концу повтора) черта и непрерывный
   стан — как на внутренних стыках тактов.
Печатный путь ячеек по одной (barRemap=null), сетка и редактор —
без изменений; финальная черта конца песни (songEnd) не трогается.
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


rep(
    "  let staffShiftY = 0;",
    """  let staffShiftY = 0;
  // 0.1021: тонкая финальная черта полосы Ленты (ставит блок 0.957
  // ниже) — после аффинного ремапа её сдвинут ровно на правую кромку
  // полосы (см. блок после ремапа): на шве зацикливания (полоса
  // рвётся на проходе sqPass>0) иначе видны две черты с разрывом
  // стана между срезами (скриншот владельца 16.49).
  let stripFinalThinEl = null;""",
    "declare-strip-final",
)

rep(
    """      if (g.h <= 0 || g.h > 6 || g.w <= g.h * 3) return;
      horiz.push(g);""",
    """      if (g.h <= 0 || g.h > 6 || g.w <= g.h * 3) return;
      g.el = r;
      horiz.push(g);""",
    "horiz-el",
)

rep(
    """      if (!songEnd && thick) {
        thick.el.remove();
        // 0.960: тонкий rect двигаем на место толстого — одинарная
        // черта ровно по границе ячейки; линии стана заканчиваются
        // там же, подрезка не нужна.
        if (thin && Number.isFinite(thinRight)) {
          thin.el.setAttribute('x', String(thin.g.x + (thickRight - thinRight)));
        }
      }""",
    """      if (!songEnd && thick) {
        thick.el.remove();
        // 0.960: тонкий rect двигаем на место толстого — одинарная
        // черта ровно по границе ячейки; линии стана заканчиваются
        // там же, подрезка не нужна.
        if (thin && Number.isFinite(thinRight)) {
          thin.el.setAttribute('x', String(thin.g.x + (thickRight - thinRight)));
        }
        // 0.1021: полосе Ленты (аффинный ремап) тонкая черта и линии
        // стана у правого края нужны ровно на кромке последнего
        // среза: сегменты стана удлиняем до исходного конца
        // последнего сегмента ремапа (он уходит на spanT — правую
        // кромку), саму черту после ремапа ставит блок ниже. Без
        // этого на шве зацикливания (новая полоса на sqPass>0)
        // оставались две черты и разрыв стана (16.49 владельца).
        if (barRemap && barRemap.affine && Array.isArray(barRemap.segs) && barRemap.segs.length) {
          stripFinalThinEl = thin ? thin.el : null;
          const lastSegStrip = barRemap.segs[barRemap.segs.length - 1];
          const srcRightStrip = (Number(barRemap.off) || 0) + (Number(lastSegStrip.to) || 0);
          const dExtStrip = srcRightStrip - staffRight;
          if (dExtStrip > 0 && dExtStrip < 60) {
            horiz.forEach((g) => {
              if (!g.el || Math.abs(g.x + g.w - staffRight) > 2) return;
              if (g.y < staffTop - 1 || g.y + g.h > staffBottom + 1) return;
              g.el.setAttribute('width', String(g.w + dExtStrip));
            });
          }
        }
      }""",
    "strip-final-lines",
)

rep(
    "  // Служебную подпись alphaTab в клетке не показываем.",
    """  // 0.1021: финальная тонкая черта полосы — ровно на правую кромку
  // полосы (зеркально открывающей 0.1002 слева): после аффинного
  // ремапа она оставалась внутри последнего среза, и на шве
  // зацикливания стояла вторая черта рядом с начальной чертой
  // следующего среза. Вплотную к кромке обе половины стыка
  // читаются одной чертой, линии стана (удлинены выше) непрерывны.
  if (barRemap && barRemap.affine && stripFinalThinEl && Array.isArray(barRemap.segs) && barRemap.segs.length) {
    const lastSegFin = barRemap.segs[barRemap.segs.length - 1];
    const edgeFinX = (Number(barRemap.off) || 0) + (Number(lastSegFin.tTo) || 0);
    const fwFin = parseFloat(stripFinalThinEl.getAttribute('width')) || 0;
    const fxFin = parseFloat(stripFinalThinEl.getAttribute('x'));
    if (fwFin > 0 && Number.isFinite(fxFin)) {
      const nxFin = edgeFinX - fwFin;
      if (Math.abs(nxFin - fxFin) > 0.01) {
        stripFinalThinEl.setAttribute('x', String(Math.round(nxFin * 100) / 100));
      }
    }
  }
  // Служебную подпись alphaTab в клетке не показываем.""",
    "strip-final-edge",
)

rep("· ver 0.1020</span>", "· ver 0.1021</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1020';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1020';",
        "const CACHE_NAME = 'struchord-v1021';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1021 (loop seam single barline, continuous staff)")
