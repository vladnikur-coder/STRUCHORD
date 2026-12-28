#!/usr/bin/env python3
"""0.971 (B-137): левый край широкого таб-блока — первая цифра
обрезается карточкой слева (снимок владельца 2026-12-26).

Причина: блоку svg растянут падбоксом на 0.625rem влево (0.941:
width calc(100% + 1.25rem), margin-left -0.625rem). У карточки
начала ряда padding-left: 0, поэтому кромка viewBox уходит на
0.625rem за левый бордер тела карточки и всё, что рисуется в
первых ~13 ед. viewBox (первая цифра — её центр на открывающей
черте), карточка режет overflow-ом. Сдвиг 0.966 спасал только
синтетическую открывающую черту (mkRect), а пейлоад — цифра,
штиль, настоящая черта — оставался у кромки: широкий блок:
цифра «0» на -4.6 px за бордером, узкий: на -3.5 px. Правый край
при этом в порядке — его не трогаем.

Фикс — «резиновая лента» только для карточек начала ряда
(leftBar задан, как у синтетической черты): полный сдвиг du
(ровно растяжение падбокса в ед. viewBox) у левого края,
линейно сходит на нет к концу первого такта (первой внутренней
черте пейлоада, не ближе 30% ширины viewBox). Элементы двигает
существующая tabThumbRemapSvgX — цифры остаются на штилях,
ширины глифов не меняются; середина после первого такта и
правый край — байт-в-байт как были. Не-карточки начала ряда
(середина ряда: падбокс компенсирует padding карточки, резать
нечего), ячейки, Лента и окно редактора не затрагиваются:
- tabThumbBlockEdgeRemap(x0, a2, du) — чистая функция ленты;
- синтетическую черту на время ремапа снимаем из клона
  (класс tab-open-bar) и возвращаем со старой поправкой на
  расширение viewBox из fitAspect (lx считался без него);
- spec.bp в скане теперь только блокам (nat без cell): раньше
  bp доставался и Ленте, и окну редактора — не использовался
  (leftBar пуст), теперь гейт честный.

Применять к 0.970 одним запуском. Версия: 0.970 -> 0.971, sw -> struchord-v971.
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

# 1) Чистая функция «резиновой ленты» левого края блока.
t = rep(t,
"""function tabThumbRemapSvgX(clone, remap) {""",
"""// 0.971: «резиновая лента» левого края блока (см. tabThumbSvgForCell):
// полный сдвиг du у левого края viewBox, линейно сходит на нет к a2.
function tabThumbBlockEdgeRemap(x0, a2, du) {
  if (!(du > 0.05) || !(a2 > x0 + 8)) return null;
  return {
    off: 0,
    apply: (v) => (v <= x0 ? v + du : v >= a2 ? v : v + (du * (a2 - v)) / (a2 - x0)),
  };
}

function tabThumbRemapSvgX(clone, remap) {""",
'block edge remap fn')

# 2) Синтетическую открывающую черту метим классом (на время ремапа
#    снимается из клона в SvgForCell; на ячейки class не влияет).
t = rep(t,
"""          r.setAttribute('fill', fill);
          clone.appendChild(r);""",
"""          r.setAttribute('fill', fill);
          r.setAttribute('class', 'tab-open-bar');
          clone.appendChild(r);""",
'synth bar class')

# 3) Лента в конце блока 0.957/0.963 (после fitAspect-расширения).
t = rep(t,
"""        }
      }
    }
  }
  // 0.940: такты перераспределяются по слотам карточки — тактовые черты""",
"""        }
      }
      // 0.971: карточке начала ряда первая цифра и прочие элементы у
      // левого края обрезаются телом карточки: svg растянут падбоксом
      // на 0.625rem влево (0.941), а сдвиг 0.966 двигал только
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
        const edgeRemap = tabThumbBlockEdgeRemap(x0R, a2R, duR);
        const synthR = Array.from(clone.querySelectorAll('rect.tab-open-bar'));
        synthR.forEach((r) => r.remove());
        if (edgeRemap) tabThumbRemapSvgX(clone, edgeRemap);
        if (synthR.length) {
          const dSynth = svgCssWR > 0 ? (blockPadPx * viewBoxExtraW) / svgCssWR : 0;
          synthR.forEach((r) => {
            const cx = parseFloat(r.getAttribute('x'));
            if (Number.isFinite(cx) && dSynth) r.setAttribute('x', String(cx + dSynth));
            clone.appendChild(r);
          });
        }
      }
    }
  }
  // 0.940: такты перераспределяются по слотам карточки — тактовые черты""",
'block edge remap apply')

# 4) spec.bp в скане — только блокам (nat без cell).
t = rep(t,
"""    // 0.966: блокам — отступ растяжения падбокса (0.625rem) в px для
    // сдвига открывающей черты в единицах viewBox (см. SvgForCell).
    if (!spec.cell) spec.bp = +(0.625 * ((typeof getComputedStyle === 'function' ? parseFloat(getComputedStyle(document.documentElement).fontSize) : 16) || 16)).toFixed(2);""",
"""    // 0.966/0.971: блокам (nat без cell) — отступ растяжения падбокса
    // (0.625rem) в px для сдвига левого края в единицах viewBox
    // (см. SvgForCell). Лента и окно редактора падбокс не растягивают.
    if (!spec.cell && spec.nat) spec.bp = +(0.625 * ((typeof getComputedStyle === 'function' ? parseFloat(getComputedStyle(document.documentElement).fontSize) : 16) || 16)).toFixed(2);""",
'scan bp gate')

t = rep(t, '· ver 0.970', '· ver 0.971', 'version marker')
HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, 'struchord-v970', 'struchord-v971', 'sw cache')
SW.write_text(s, encoding='utf-8')
print('done')
