# 0.973 · B-137: длинный таб-блок в сетке заполняет ширину карточки.
# 1) Последний такт блока равномерно раздвигается по своей коробке
#    (alphaTab отдаёт ему остаток системы, но доли внутри не двигает;
#    justifyLastSystem/stretchForce на частичном рендере миниатюры
#    геометрию не меняют — замерено живым Chromium).
# 2) Отступ первой ноты блока от левой черты — медиана отступов после
#    внутренних тактовых черт вместо фиксированных 14 px кадрирования.
# 3) Штили и балки блока приглушены до 50% (opacity); цифры, линии,
#    черты, лиги и техники — без изменений.
# Гейт всех трёх — только сеточные блоки (spec.nat без cell; в
# tabThumbSvgForCell: blockPadPx>0 — bp скан ставит лишь им):
# ячейки, Лента и окно редактора не тронуты. Печать по базовой
# ширине и растяжение при зуме (0.972) — без изменений.
import io, sys

HTML = 'STRUCHORD.html'
SW = 'sw.js'

def rep(src, old, new, tag):
    n = src.count(old)
    assert n == 1, f'{tag}: expected 1 occurrence, found {n}'
    return src.replace(old, new, 1)

html = io.open(HTML, encoding='utf-8').read()

# --- 1+2: отступ первой ноты блока по внутренним чертам ---
old_indent = """    if (Number.isFinite(serviceRight) && serviceRight > 14) offsetLeft = serviceRight - 14;
    else if (Number.isFinite(first) && first > 8) offsetLeft = first - 6;"""
new_indent = """    if (Number.isFinite(serviceRight) && serviceRight > 14) {
      // 0.973: блоку (nat без cell) кромку кадрирования ставим не
      // фиксированно в 14 px от первой ноты, а по отступу первой
      // ноты после внутренних тактовых черт (медиана тактов 2..n:
      // firstOn - barX) — первая нота у левой черты стоит как после
      // остальных черт. Ячейкам, Ленте и редактору — прежние 14 px.
      let marginL = 14;
      if (spec && spec.nat && !spec.cell) {
        const byBarL = new Map();
        anchors.forEach((a) => {
          if (!a || !Number.isFinite(a.onX) || !Number.isFinite(a.barX) || !Number.isFinite(a.bar)) return;
          const cur = byBarL.get(a.bar);
          if (!cur) byBarL.set(a.bar, { firstOn: a.onX, barX: a.barX });
          else if (a.onX < cur.firstOn) cur.firstOn = a.onX;
        });
        const indentsL = [];
        byBarL.forEach((v, b) => { if (b > 0) indentsL.push(v.firstOn - v.barX); });
        if (indentsL.length) {
          indentsL.sort((p, q) => p - q);
          marginL = Math.max(14, Math.min(48, indentsL[Math.floor(indentsL.length / 2)]));
        }
      }
      offsetLeft = serviceRight - marginL;
    } else if (Number.isFinite(first) && first > 8) offsetLeft = first - 6;"""
html = rep(html, old_indent, new_indent, 'indent')

# --- 3+4: раздвижение последнего такта и приглушение штилей/балок ---
old_tail = """        if (synthR.length) {
          const dSynth = svgCssWR > 0 ? (blockPadPx * viewBoxExtraW) / svgCssWR : 0;
          synthR.forEach((r) => {
            const cx = parseFloat(r.getAttribute('x'));
            if (Number.isFinite(cx) && dSynth) r.setAttribute('x', String(cx + dSynth));
            clone.appendChild(r);
          });
        }
      }
    }
  }"""
new_tail = """        if (synthR.length) {
          const dSynth = svgCssWR > 0 ? (blockPadPx * viewBoxExtraW) / svgCssWR : 0;
          synthR.forEach((r) => {
            const cx = parseFloat(r.getAttribute('x'));
            if (Number.isFinite(cx) && dSynth) r.setAttribute('x', String(cx + dSynth));
            clone.appendChild(r);
          });
        }
      }
      // 0.973: длинному блоку ноты заполняют всю ширину карточки.
      // alphaTab отдаёт последнему такту остаток системы, но его
      // доли внутри такта не раздвигает (justifyLastSystem и
      // stretchForce на частичном рендере миниатюры геометрию не
      // меняют — замерено), поэтому справа оставался пустой стан.
      // Последний такт равномерно раздвигается по своей коробке
      // [правая кромка предыдущей черты .. новый правый край]
      // существующим ремапом координат: глифы только сдвигаются,
      // ширина цифр прежняя; финальная черта и продлённые линии
      // расширения viewBox уже стоят на новом крае (зона тождества
      // от staffRight). Работает лишь при расширении viewBox
      // (viewBoxExtraW>2 — случай пустого стана); при сужении —
      // прежнее поведение. Только блоки сетки (bp задан сканом
      // лишь им): ячейки (alignRight), Лента и редактор (bp=0)
      // не тронуты. Печать по базовой ширине (0.972) — прежняя,
      // раздвижение — часть самой печати.
      if (blockPadPx > 0 && thumbWPx > 0 && !alignRight && !barRemap && viewBoxExtraW > 2) {
        const svgWL = parseFloat(svgEl.getAttribute('width')) || 0;
        const x0L = Math.max(0, Math.min(Number(offsetLeft) || 0, Math.max(0, svgWL - 24)));
        let originL = x0L;
        rects.forEach((r) => {
          const g = geom(r);
          if (!Number.isFinite(g.x) || !Number.isFinite(g.w) || !Number.isFinite(g.h)) return;
          if (g.w <= 0 || g.w > 10 || g.h < staffSpan * 0.9) return;
          if (g.x <= x0L + 24 || g.x + g.w >= staffRight - 24) return;
          if (g.x + g.w > originL) originL = g.x + g.w;
        });
        const targetRightL = staffRight + viewBoxExtraW;
        if (staffRight - originL > 10 && targetRightL > staffRight + 2) {
          const kL = (targetRightL - originL) / (staffRight - originL);
          if (kL > 1.01) {
            const synthL = Array.from(clone.querySelectorAll('rect.tab-open-bar'));
            synthL.forEach((r) => r.remove());
            tabThumbRemapSvgX(clone, {
              ancestorTx: true,
              apply: (x) => (x <= originL || x >= staffRight ? x : originL + (x - originL) * kL),
            });
            synthL.forEach((r) => clone.appendChild(r));
          }
        }
      }
      // 0.973: штили и балки блока приглушены до 50% — цифры, линии
      // стана, тактовые черты, лиги и техники остаются яркими.
      // Штиль — tall-rect ниже высоты черты (0.9 от максимума в
      // пейлоаде, как в снимке растяжения); балка — замкнутый
      // полигон M/L/H/V без кривых (тот же guard, что в stretch:
      // лиги/бенды с C не трогаем). Только блоки сетки (гейт bp):
      // ячейки, Лента и редактор без изменений.
      if (blockPadPx > 0 && !alignRight && !barRemap) {
        let maxTallHL = 0;
        const tallL = [];
        rects.forEach((r) => {
          const g = geom(r);
          if (!Number.isFinite(g.x) || !Number.isFinite(g.w) || !Number.isFinite(g.h)) return;
          if (!(g.h > 3 * g.w) || !(g.w > 0)) return;
          tallL.push({ r, h: g.h });
          if (g.h > maxTallHL) maxTallHL = g.h;
        });
        tallL.forEach(({ r, h }) => {
          if (h < 0.9 * maxTallHL && !(r.getAttribute('class') || '').includes('tab-open-bar')) r.setAttribute('opacity', '0.5');
        });
        clone.querySelectorAll('path').forEach((p) => {
          const d = p.getAttribute('d') || '';
          if (/z\\s*$/i.test(d) && !/[CSTQA]/i.test(d)) p.setAttribute('opacity', '0.5');
        });
      }
    }
  }"""
html = rep(html, old_tail, new_tail, 'spread+dim')

# --- версия ---
html = rep(html, '· ver 0.972', '· ver 0.973', 'version html')
io.open(HTML, 'w', encoding='utf-8').write(html)

sw = io.open(SW, encoding='utf-8').read()
sw = rep(sw, 'struchord-v972', 'struchord-v973', 'version sw')
io.open(SW, 'w', encoding='utf-8').write(sw)
print('patched ok')
