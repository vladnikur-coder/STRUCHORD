#!/usr/bin/env python3
# 0.984 · B-137: штили одной ширины, концы балок по кромкам штилей.
#
# Дефект (виден в Safari, в Chromium — на узких печатях): штиль под
# первой нотой («3») примерно втрое тоньше остальных, балка выступает
# левее него. Причина НЕ в tabThumbStretch*: в Chromium во всех
# сценариях (чистая загрузка, пинч-зум туда/обратно, перепечать при
# зуме, ресайз, ui-масштаб) у штилей на покое transform=null, а группы
# снимка растяжения верны (черты — left/right, штили — mid со своим
# центром).
#
# Найденные механизмы (живые дампы Chromium, пробы 0984b-e):
# 1. tabThumbRemapSvgX при печати писал ширину rect'а как
#    FT(x+w)-FT(x). В taper-зонах краёв блока (0.976) и в тактовом
#    ремапе ячеек (0.940) производная F' < 1: штили у краёв сжимались
#    пропорционально F' (у первого такта многотактового блока в
#    Chromium уже 0.68-0.83 от остальных; в Safari при большем du —
#    до ~1/3). Балка (path) при этом не переписывалась вовсе:
#    tabThumbRemapPathD возвращает null на строчной 'z', путь целиком
#    сдвигался shiftEl по центру — в taper-зоне концы балки уезжали
#    от кромок штилей. Плюс часть балок alphaTab печатает с
#    собственным transform=translate(...) и локальными координатами.
# 2. Ресайз окна сбрасывал thumbRefH (опорную высоту первой печати):
#    высота тела в момент скана — от СТАРОЙ печати (height:auto),
#    spec.ar от неё заставлял viewBox перепечати сжиматься (ext<0) —
#    контент обрезался краем viewBox, штили за ним выпадали из
#    снимка растяжения. Проявляется в туре 1150->430->1150 (vb 85
#    вместо 167).
# 3. Снап концов балок при зуме (tabThumbStretchUpdateOne) сравнивал
#    локальные x балок с корневыми кромками — балки с translate не
#    матчились никогда и оставались на месте при зуме.
#
# Фикс:
# 1а. Вертикальные rect'ы (штилы и черты, h > 3w и h > 6) сдвигаются
#     по центру с сохранением ширины — как тексты. Щёпки линий стана
#     (h~1.5) по-прежнему по краям.
# 1б. Концы балок-полигонов при печати — ровно по новым кромкам
#     штилей: пары «исходная/новая кромка» вертикальных rect'ов,
#     снап эффективного x (локальный + свой translate + предки),
#     допуск 5 ед. viewBox, хвост z срезается и дописывается.
# 1в. Снимок растяжения: пути хранят ownTx (свой translate-only
#     сдвиг); UpdateOne сравнивает эффективные координаты при
#     прежнем строгом допуске 0.3 (снапнутые при печати концы
#     совпадают с кромками точно; страж про стрелку бенда в 0.36
#     от кромки не тронут). Щёпки линий стана (h<=6) из вертикалей
#     снимка исключены.
# 2.  thumbRefH при ресайзе не сбрасываем.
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


# Помощник стоит между снимком и zoomFactor: страж 0869 вырезает
# срез [snapshot..zoomFactor) в eval — определение должно быть
# внутри (подъём объявлений покрывает вызовы из снимка).
# tabThumbRemapSvgX выше по файлу обращается к нему через тот же
# подъём в блоке браузера.
rep("""function tabThumbStretchUpdateOne(rec) {""",
    """// 0.984: суммарный translate собственного transform элемента (только
// translate-сегменты). Нет transform — 0; есть нетранслейтовые
// команды — null (элемент не трогаем: его локальные координаты
// несопоставимы с корневыми без матрицы).
function tabThumbPathOwnTx(el) {
  if (!el || !el.getAttribute) return 0;
  const tr = el.getAttribute('transform');
  if (!tr) return 0;
  if (/scale|rotate|matrix|skew/i.test(tr)) return null;
  const segs = tr.match(/translate\\(\\s*(-?[\\d.]+)(?:[\\s,]+(-?[\\d.]+))?\\s*\\)/g) || [];
  const rest = tr.replace(/translate\\(\\s*(-?[\\d.]+)(?:[\\s,]+(-?[\\d.]+))?\\s*\\)/g, '').replace(/[\\s;]/g, '');
  if (!segs.length || rest) return null;
  let sum = 0;
  segs.forEach((sg) => {
    const mm = sg.match(/translate\\(\\s*(-?[\\d.]+)/);
    sum += mm ? (parseFloat(mm[1]) || 0) : 0;
  });
  return sum;
}

function tabThumbStretchUpdateOne(rec) {""",
    'own-tx-helper')

rep("""  clone.querySelectorAll('path, text, rect, line, circle, ellipse, polygon, polyline, use').forEach((el) => {""",
    """  // 0.984: пары «исходная кромка -> новая кромка» вертикальных
  // rect'ов — для снапа концов балок (ветка path ниже). Только
  // rect'ы без transform (их ветка тоже сдвигает по центру);
  // координаты глобальные — с тем же ancTx.
  const stemEdgePairs = [];
  clone.querySelectorAll('rect').forEach((el) => {
    try {
      if (el.closest && el.closest('defs')) return;
      if (el.getAttribute('transform')) return;
      const ex = parseFloat(el.getAttribute('x'));
      const ew = parseFloat(el.getAttribute('width'));
      const eh = parseFloat(el.getAttribute('height'));
      if (!Number.isFinite(ex) || !Number.isFinite(ew) || !Number.isFinite(eh)) return;
      if (!(ew > 0) || !(eh > 3 * ew) || !(eh > 6)) return;
      const Txr = ancTx(el);
      const FTr = Txr ? (v) => F(v + Txr) - Txr : F;
      const newL = FTr(ex + ew / 2) - ew / 2;
      stemEdgePairs.push({ o: Txr + ex, n: Txr + newL }, { o: Txr + ex + ew, n: Txr + newL + ew });
    } catch (_) {}
  });
  clone.querySelectorAll('path, text, rect, line, circle, ellipse, polygon, polyline, use').forEach((el) => {""",
    'stem-edge-pairs')

rep("""      if (tag === 'path') {
        const dAttr = el.getAttribute('d');
        const centerX = tabThumbPathCenterX(dAttr);
        if (hasT) { shiftEl(el, Number.isFinite(centerX) ? centerX : bboxCx(el)); return; }
        const nd = tabThumbRemapPathD(dAttr, FT);
        if (nd === null) shiftEl(el, Number.isFinite(centerX) ? centerX : bboxCx(el));
        else el.setAttribute('d', nd);""",
    """      if (tag === 'path') {
        const dAttr = el.getAttribute('d');
        const centerX = tabThumbPathCenterX(dAttr);
        // 0.984: балка-полигон — концы ровно по кромкам штилей.
        // Часть балок alphaTab печатает с собственным translate(...)
        // (координаты локальные), хвост z у remapPathD даёт null —
        // путь лишь сдвигался целиком по центру и в taper-зонах
        // концы уезжали от кромок. Снапим эффективные x (локальный
        // + свой translate + ancTx) к ближайшей паре кромок.
        const ownTxB = tabThumbPathOwnTx(el);
        const beamLike = !!dAttr && /z\\s*$/i.test(dAttr) && !/[CSTQA]/i.test(dAttr);
        if (beamLike && stemEdgePairs.length && ownTxB !== null) {
          const baseTx = Tx + ownTxB;
          const mapBeam = (v) => {
            const gv = v + baseTx;
            let bestD = Infinity;
            let bestN = null;
            for (let i = 0; i < stemEdgePairs.length; i++) {
              const dd = Math.abs(gv - stemEdgePairs[i].o);
              if (dd <= 5 && dd < bestD) { bestD = dd; bestN = stemEdgePairs[i].n; }
            }
            return bestN === null ? F(gv) - baseTx : bestN - baseTx;
          };
          const ndB = tabThumbRemapPathD(dAttr.replace(/\\s*z\\s*$/i, ''), mapBeam);
          if (ndB !== null) { el.setAttribute('d', ndB + ' Z'); return; }
        }
        if (hasT) { shiftEl(el, Number.isFinite(centerX) ? centerX : bboxCx(el)); return; }
        const nd = tabThumbRemapPathD(dAttr, FT);
        if (nd === null) shiftEl(el, Number.isFinite(centerX) ? centerX : bboxCx(el));
        else el.setAttribute('d', nd);""",
    'beam-end-snap-print')

rep("""      } else if (tag === 'rect') {
        if (hasT) { shiftEl(el, num('x') + (Number.isFinite(num('width')) ? num('width') : 0) / 2); return; }
        const x = num('x');
        const w = num('width');
        if (Number.isFinite(x)) {
          el.setAttribute('x', fmt(FT(x)));
          if (Number.isFinite(w) && w >= 0) el.setAttribute('width', fmt(Math.max(0, FT(x + w) - FT(x))));
        }
      }""",
    """      } else if (tag === 'rect') {
        if (hasT) { shiftEl(el, num('x') + (Number.isFinite(num('width')) ? num('width') : 0) / 2); return; }
        const x = num('x');
        const w = num('width');
        const hRect = num('height');
        if (Number.isFinite(x)) {
          // 0.984: вертикальные rect'ы (штилы и тактовые черты,
          // h > 3w и h > 6) НЕ сжимаем производной ремапа. Ширина
          // FT(x+w)-FT(x) в taper-зонах краёв блока (0.976) делала
          // штили у краёв тоньше прочих (в Safari — до ~3 раз).
          // Сдвигаем по центру, ширину сохраняем — как тексты.
          // Концы балок при этом снапятся на новые кромки (ветка
          // path выше), иначе балка выступала бы за штиль.
          if (Number.isFinite(w) && w >= 0 && Number.isFinite(hRect) && hRect > 3 * w && hRect > 6) {
            el.setAttribute('x', fmt(FT(x + w / 2) - w / 2));
          } else {
            el.setAttribute('x', fmt(FT(x)));
            if (Number.isFinite(w) && w >= 0) el.setAttribute('width', fmt(Math.max(0, FT(x + w) - FT(x))));
          }
        }
      }""",
    'rect-tall-center-shift')

rep("""    if (!(g.w > 0) || !(g.h > 3 * g.w)) return;
    const center = g.x + g.w / 2;""",
    """    // 0.984: щепки линий стана (h~1.5 при w~0.1 в сжатых taper-
    // зонах) — не вертикали: иначе они попадали в mid и тянули
    // transform'ы и кромки балок.
    if (!(g.w > 0) || !(g.h > 3 * g.w) || !(g.h > 6)) return;
    const center = g.x + g.w / 2;""",
    'snapshot-tall-guard-h6')

rep("""  const paths = Array.from(svg.querySelectorAll('path')).map((el) => ({ el, origD: el.getAttribute('d') }));""",
    """  // 0.984: ownTx — собственный translate-only сдвиг пути (балки
    // alphaTab частично локальны): UpdateOne сравнивает с кромками
    // штилей эффективные координаты.
  const paths = Array.from(svg.querySelectorAll('path')).map((el) => ({ el, origD: el.getAttribute('d'), ownTx: tabThumbPathOwnTx(el) }));""",
    'snapshot-paths-owntx')

rep("""      const mapX = (x) => {
        for (let i = 0; i < edges.length; i++) {
          if (Math.abs(x - edges[i].x) <= 0.3) return edges[i].nx;
        }
        return x;
      };""",
    """      // 0.984: допуск прежний (0.3) — снапнутые при печати концы
      // балок совпадают с кромками точно; шире — нельзя (стрелка
      // бенда в 0.36 от кромки не должна двигаться, см. страж).
      const mapX = (x) => {
        for (let i = 0; i < edges.length; i++) {
          if (Math.abs(x - edges[i].x) <= 0.3) return edges[i].nx;
        }
        return x;
      };""",
    'stretch-mapx-comment')

rep("""      rec.paths.forEach((p) => {
        if (!p.origD || !/z\\s*$/i.test(p.origD)) return;
        // Только балки-полигоны: пути с кривыми/дугами (лиги)
        // не трогаем вовсе, даже если замкнуты хвостовым z.
        if (/[CSTQA]/i.test(p.origD)) return;
        const stripped = p.origD.replace(/\\s*z\\s*$/i, '');
        let nd = null;
        try { nd = tabThumbRemapPathD(stripped, mapX); } catch (_) {}
        if (nd !== null && nd !== undefined) p.el.setAttribute('d', nd + ' Z');
      });""",
    """      rec.paths.forEach((p) => {
        if (!p.origD || !/z\\s*$/i.test(p.origD)) return;
        // Только балки-полигоны: пути с кривыми/дугами (лиги)
        // не трогаем вовсе, даже если замкнуты хвостовым z.
        if (/[CSTQA]/i.test(p.origD)) return;
        // 0.984: балки с собственным translate — d локальный,
        // кромки корневые: матчим эффективную координату и пишем
        // обратно локальную. Нетранслейтовый transform (null) —
        // путь не трогаем. ownTx нет (ручные записи) — как раньше.
        if (p.ownTx === null) return;
        const txP = p.ownTx || 0;
        const mapXP = txP ? (x) => {
          const e = x + txP;
          for (let i = 0; i < edges.length; i++) {
            if (Math.abs(e - edges[i].x) <= 0.3) return edges[i].nx - txP;
          }
          return x;
        } : mapX;
        const stripped = p.origD.replace(/\\s*z\\s*$/i, '');
        let nd = null;
        try { nd = tabThumbRemapPathD(stripped, mapXP); } catch (_) {}
        if (nd !== null && nd !== undefined) p.el.setAttribute('d', nd + ' Z');
      });""",
    'stretch-beam-tx-aware')

rep("""          if (printedW > 0 && base > 0 && Math.abs(base - printedW) > 8) {
            delete el.dataset.thumbDone;
            delete el.dataset.thumbW;
            delete el.dataset.thumbRefH;
            anyCleared = true;
          }""",
    """          if (printedW > 0 && base > 0 && Math.abs(base - printedW) > 8) {
            delete el.dataset.thumbDone;
            delete el.dataset.thumbW;
            // 0.984: thumbRefH НЕ сбрасываем: высота тела в момент скана —
            // от старой печати (height:auto), и аспект ar от неё уезжал
            // (viewBox перепечати сжимался, контент обрезался краем).
            // Опорная высота первой печати стабильна на всех ширинах.
            anyCleared = true;
          }""",
    'keep-thumbRefH-on-resize')

rep("""<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.983</span>""",
    """<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.984</span>""",
    'version-html')

io.open(HTML_PATH, 'w', encoding='utf-8').write(src)
print('html written', len(src.encode('utf-8')))

sw = io.open(SW_PATH, encoding='utf-8').read()
assert sw.count("const CACHE_NAME = 'struchord-v983';") == 1, 'sw version occurrences'
sw = sw.replace("const CACHE_NAME = 'struchord-v983';", "const CACHE_NAME = 'struchord-v984';")
io.open(SW_PATH, 'w', encoding='utf-8').write(sw)
print('sw.js written')
