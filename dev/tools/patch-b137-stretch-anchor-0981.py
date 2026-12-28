#!/usr/bin/env python3
# 0.981 · B-137: якорь флагов/точек при зуме + непрозрачность 0.5.
#
# 1) Зум-растяжение (tabThumbStretch*): каждый текст масштабируется
#    вокруг центра своего bbox. У флажка (SMuFL U+E240-U+E24F) центр
#    далеко от штиля, у точки прибавления (U+E1E7) якорный x глифа не
#    совпадает с центром: при k<1 (зум >100%) глиф уезжает от штиля
#    (соло: зазор −1 px при 100% → +10 px при 250% → +18 px при 400%;
#    точка 12 → 30 → 48 px от штиля). Фикс по указанию владельца: для
#    флагов и точек опорная точка — центр ближайшего штиля слева, в
#    пространстве родителя текста (translate предков учитывается:
#    глифы лежат в g.at с translate). Цифры и паузы — прежний центр
#    своего bbox. Расстояние штиль↔глиф в px тогда не меняется с
#    масштабом (глифы при зуме не растут — компенсация k).
# 2) Непрозрачность длительностей 0.2 → 0.5 (стили, балки, флаги, точки).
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


# 1) Снимок: якорь флагов/точек на ближайший штиль слева.
rep("""  const texts = Array.from(svg.querySelectorAll('text')).map((el) => {
    const origTransform = el.getAttribute ? el.getAttribute('transform') : null;
    let cx = NaN;
    try {
      const bb = el.getBBox();
      cx = bb.x + bb.width / 2;
      if (origTransform && el.transform && el.transform.baseVal && el.transform.baseVal.consolidate) {
        const cons = el.transform.baseVal.consolidate();
        const m = cons && cons.matrix;
        if (m) cx = m.a * cx + m.c * (bb.y + bb.height / 2) + m.e;
      }
    } catch (_) {}
    return { el, cx, origTransform };
  });""",
    """  const texts = Array.from(svg.querySelectorAll('text')).map((el) => {
    const origTransform = el.getAttribute ? el.getAttribute('transform') : null;
    let cx = NaN;
    let anchor = NaN;
    try {
      const bb = el.getBBox();
      cx = bb.x + bb.width / 2;
      let lx = bb.x;
      if (origTransform && el.transform && el.transform.baseVal && el.transform.baseVal.consolidate) {
        const cons = el.transform.baseVal.consolidate();
        const m = cons && cons.matrix;
        if (m) {
          cx = m.a * cx + m.c * (bb.y + bb.height / 2) + m.e;
          lx = m.a * lx + m.c * bb.y + m.e;
        }
      }
      // 0.981: флажок и точка прибавления при зуме якорятся не на свой
      // центр (он далеко от штиля — глиф отрывался/уезжал при k<1), а на
      // центр ближайшего штиля слева. Координаты штилей — корневые,
      // глиф — в пространстве родителя (g.at с translate): перевод через
      // суммарный translate предков. Не-translate предок — прежний путь.
      const codeT = (String(el.textContent || '').trim()).codePointAt(0);
      const isFlagDot = (codeT >= 0xe240 && codeT <= 0xe24f) || codeT === 0xe1e7;
      if (isFlagDot && Number.isFinite(cx) && Number.isFinite(lx)) {
        let ancTx = 0;
        let ancOk = true;
        let node = el.parentElement;
        while (node && node !== svg) {
          const tr = node.getAttribute ? node.getAttribute('transform') : null;
          if (tr) {
            const segs = tr.match(/translate\\(\\s*(-?[\\d.]+)(?:[\\s,]+(-?[\\d.]+))?\\s*\\)/g) || [];
            const rest = tr.replace(/translate\\(\\s*(-?[\\d.]+)(?:[\\s,]+(-?[\\d.]+))?\\s*\\)/g, '').replace(/[\\s;]/g, '');
            if (!segs.length || rest) { ancOk = false; break; }
            segs.forEach((sg) => {
              const mm2 = sg.match(/translate\\(\\s*(-?[\\d.]+)/);
              ancTx += mm2 ? (parseFloat(mm2[1]) || 0) : 0;
            });
          }
          node = node.parentElement;
        }
        if (ancOk) {
          const glyphLeftRoot = ancTx + lx;
          let best = null;
          tall.forEach((tt) => {
            if (tt.center <= glyphLeftRoot + 2 && (!best || tt.center > best.center)) best = tt;
          });
          if (best) anchor = best.center - ancTx;
        }
      }
    } catch (_) {}
    return { el, cx, anchor, origTransform };
  });""",
    'stretch-anchor-snapshot')

# 2) UpdateOne: якорь вместо центра для флагов/точек.
rep("""  rec.texts.forEach((tx) => {
    if (!tx.el.setAttribute || !Number.isFinite(tx.cx)) return;
    const mine = 'translate(' + fmt(tx.cx) + ' 0) scale(' + fmt(k) + ' 1) translate(' + fmt(-tx.cx) + ' 0)';
    tx.el.setAttribute('transform', tx.origTransform ? mine + ' ' + tx.origTransform : mine);
  });""",
    """  rec.texts.forEach((tx) => {
    if (!tx.el.setAttribute || !Number.isFinite(tx.cx)) return;
    // 0.981: флажок/точка — вокруг якоря на штиле (см. снимок), цифры
    // и паузы — как прежде, вокруг своего центра.
    const axT = Number.isFinite(tx.anchor) ? tx.anchor : tx.cx;
    const mine = 'translate(' + fmt(axT) + ' 0) scale(' + fmt(k) + ' 1) translate(' + fmt(-axT) + ' 0)';
    tx.el.setAttribute('transform', tx.origTransform ? mine + ' ' + tx.origTransform : mine);
  });""",
    'stretch-anchor-update')

# 3) Непрозрачность длительностей 0.2 → 0.5.
rep("""// 0.978: приглушение длительностей SVG пейлоада alphaTab (opacity 0.2 с 0.979).""",
    """// 0.978: приглушение длительностей SVG пейлоада alphaTab (opacity 0.5).""",
    'opacity-comment-helper')
rep("""      // 0.978: длительности приглушены (непрозрачность 20% с 0.979) у всех""",
    """      // 0.978: длительности приглушены (непрозрачность 50% с 0.981) у всех""",
    'opacity-comment-thumbs')
for name, old in [
    ('stems', "      g.el.setAttribute('opacity', '0.2');"),
    ('beams', "      p.setAttribute('opacity', '0.2');"),
    ('glyphs', "      if ((code >= 0xe240 && code <= 0xe24f) || code === 0xe1e7) t.setAttribute('opacity', '0.2');"),
]:
    rep(old, old.replace("'0.2'", "'0.5'"), 'opacity-' + name)

rep("""<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.980</span>""",
    """<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.981</span>""",
    'version-html')

io.open(HTML_PATH, 'w', encoding='utf-8').write(src)
print('html written', len(src.encode('utf-8')))

sw = io.open(SW_PATH, encoding='utf-8').read()
assert sw.count("const CACHE_NAME = 'struchord-v980';") == 1, 'sw version occurrences'
sw = sw.replace("const CACHE_NAME = 'struchord-v980';", "const CACHE_NAME = 'struchord-v981';")
io.open(SW_PATH, 'w', encoding='utf-8').write(sw)
print('sw.js written')
