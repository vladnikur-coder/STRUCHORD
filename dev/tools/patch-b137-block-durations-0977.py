#!/usr/bin/env python3
# 0.977 · B-137: длительности таб-блоков приглушены (непрозрачность 50%).
#
# В `tabThumbSvgForCell` после ремапа 0.976 (внутри обработки стана,
# staffTop/staffBottom уже посчитаны) сеточным блокам (blockPadPx>0 без
# alignRight — тот же гейт, что у ленты 0.971/0.976) ставится
# opacity=0.5 на элементы длительностей пейлоада alphaTab:
# - штили: тонкие вертикальные rect (w<=3.5, h>=12), кроме тактовых
#   черт (ровно от верха стана до низа) и синтетики 0.963;
# - балки и флаги: path целиком под нижней линией стана (minY по
#   координатам d плюс собственный translate по Y; у балок он есть).
# Геометрия не меняется — только атрибут opacity; цифры, линии стана,
# тактовые черты, точки и лига (slur над станом) — прежние. Ячейка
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


rep("""        if (synthR.length) {
          const dSynth = svgCssWR > 0 ? (blockPadPx * viewBoxExtraW) / svgCssWR : 0;
          synthR.forEach((r) => {
            const cx = parseFloat(r.getAttribute('x'));
            if (Number.isFinite(cx) && dSynth) r.setAttribute('x', String(cx + dSynth));
            clone.appendChild(r);
          });
        }
      }
    }
  }""",
    """        if (synthR.length) {
          const dSynth = svgCssWR > 0 ? (blockPadPx * viewBoxExtraW) / svgCssWR : 0;
          synthR.forEach((r) => {
            const cx = parseFloat(r.getAttribute('x'));
            if (Number.isFinite(cx) && dSynth) r.setAttribute('x', String(cx + dSynth));
            clone.appendChild(r);
          });
        }
      }
      // 0.977: длительности сеточного блока приглушены (непрозрачность
      // 50%): штили — тонкие вертикальные rect (тактические черты не
      // трогаем: те ровно на высоту стана от его верха; синтетику
      // 0.963 — тоже), балки и флаги — path целиком под нижней линией
      // стана (у балок собственный translate — учитываем сдвиг по Y).
      // Только блокам (bp>0 без alignRight): ячейка, Лента и редактор
      // идут прежним путём. Геометрия не меняется — только атрибут
      // opacity, ремапы 0.971/0.976 и кэш картинок не страдают.
      if (blockPadPx > 0 && !alignRight) {
        rects.forEach((r) => {
          const clsR = r.getAttribute && r.getAttribute('class') ? r.getAttribute('class') : '';
          if (clsR.indexOf('tab-open-bar') >= 0) return;
          const g = geom(r);
          if (!Number.isFinite(g.x) || !Number.isFinite(g.y) || !Number.isFinite(g.w) || !Number.isFinite(g.h)) return;
          if (g.w <= 0 || g.w > 3.5 || g.h < 12) return;
          if (Math.abs(g.y - staffTop) <= 2 && Math.abs(g.y + g.h - staffBottom) <= 2) return;
          r.setAttribute('opacity', '0.5');
        });
        clone.querySelectorAll('path').forEach((p) => {
          const d = p.getAttribute && p.getAttribute('d') ? p.getAttribute('d') : '';
          if (!d) return;
          let tyD = 0;
          const trm = (p.getAttribute('transform') || '').match(/translate\\(\\s*(-?[\\d.]+)(?:[\\s,]+(-?[\\d.]+))?/);
          if (trm) tyD = parseFloat(trm[2] || '0') || 0;
          const nums = d.match(/-?\\d*\\.?\\d+(?:e[-+]?\\d+)?/gi) || [];
          let minY = Infinity;
          for (let i = 1; i + 1 <= nums.length; i += 2) {
            const yv = parseFloat(nums[i]) + tyD;
            if (Number.isFinite(yv) && yv < minY) minY = yv;
          }
          if (Number.isFinite(minY) && minY > staffBottom + 2) p.setAttribute('opacity', '0.5');
        });
      }
    }
  }""",
    'dim-durations')

rep("""<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.976</span>""",
    """<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.977</span>""",
    'version-html')

io.open(HTML_PATH, 'w', encoding='utf-8').write(src)
print('html written', len(src.encode('utf-8')))

sw = io.open(SW_PATH, encoding='utf-8').read()
assert sw.count("const CACHE_NAME = 'struchord-v976';") == 1, 'sw version occurrences'
sw = sw.replace("const CACHE_NAME = 'struchord-v976';", "const CACHE_NAME = 'struchord-v977';")
io.open(SW_PATH, 'w', encoding='utf-8').write(sw)
print('sw.js written')
