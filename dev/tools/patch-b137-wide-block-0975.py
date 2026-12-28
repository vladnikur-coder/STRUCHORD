#!/usr/bin/env python3
# 0.975 · B-137: длинный таб-блок печатается сразу в вычисленную ширину.
#
# Дефект: у длинного блока (соло, 4 такта) ноты занимали ~70% ширины
# карточки, справа шёл пустой стан. Причина: tabThumbSvgForCell при
# fitAspect > 0 расширял viewBox (viewBoxExtraW) дальше напечатанной
# картинки — пустая зона справа становилась частью viewBox, и meet
# вписывал картинку целиком, сжимая ноты в левые ~70%.
#
# Решение владельца: печатать блок сразу в нужную ширину, чтобы
# alphaTab сам распределил ноты: ширина печати = зона обрезки слева
# (offsetLeft) + spec.ar * высота картинки, округлённая вверх до 8.
# Расширение viewBox после этого ~0 (отрицательный ext в пределах шага
# округления — штатный путь 0.964). Ширина вычисляется из первой
# печати (высота и обрезка — по ней), константой не подбирается;
# второй проход — только когда нужная ширина больше напечатанной
# больше чем на шаг округления (8). Только сеточным блокам
# (spec.nat без spec.cell) с заданным spec.ar: ячейка, Лента и окно
# редактора идут прежним путём. Вычисленная ширина (payload.rw)
# учитывается в ключе кэша миниатюр (TAB_THUMB_RW + суффикс '|rw<w>').
#
# Не меняется: размер цифр (scale 1.26), высота карточки (H тот же),
# растяжение при зуме (0.972: печать по базовой ширине, rw хранится
# под базовым ключом), Лента и окно редактора.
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


# 1) Реестр вычисленных ширин печати: базовый ключ -> rw (для ключа кэша).
rep("""const TAB_THUMB_CACHE = new Map();
const TAB_THUMB_QUEUE = [];""",
    """const TAB_THUMB_CACHE = new Map();
// 0.975: вычисленная ширина широкой печати блока по базовому ключу —
// входит в ключ кэша суффиксом '|rw<w>' (см. tabThumbScan/tabThumbFlush).
const TAB_THUMB_RW = new Map();
const TAB_THUMB_QUEUE = [];""",
    'rw-map-decl')

# 2) Чистая арифметика ширины широкой печати (перед пейлоадом).
rep("""async function tabThumbRenderPayload(spec, width) {""",
    """// 0.975: ширина широкой печати длинного блока: зона обрезки слева
// (offsetLeft по первой печати) плюс нужная ширина содержимого
// (spec.ar x высота картинки), округлённая вверх до 8. Возвращает 0,
// когда печатать шире не нужно: не сеточный блок (nat без cell), нет
// аспекта, или содержимому хватает напечатанного с запасом до шага
// округления. Ячейка, Лента и окно редактора сюда не попадают
// (nat там нет либо стоит cell) и идут прежним путём.
function tabThumbWidePrintWidth(spec, svgW, svgH, offsetLeft) {
  if (!spec || !spec.nat || spec.cell) return 0;
  const ar = Number(spec.ar) || 0;
  const w = Number(svgW) || 0;
  const h = Number(svgH) || 0;
  if (!(ar > 0) || !(w > 0) || !(h > 0)) return 0;
  const off = Math.max(0, Math.min(Number(offsetLeft) || 0, Math.max(0, w - 24)));
  const contentW = Math.max(1, w - off);
  const neededContentW = ar * h;
  if (neededContentW <= contentW + 8) return 0;
  return Math.ceil((off + neededContentW) / 8) * 8;
}

async function tabThumbRenderPayload(spec, width) {""",
    'wide-width-helper')

# 3) built/outList/svgEl/anchors становятся переназначаемыми: вторая
#    печать в ширину 0.975 заменяет их свежими после перепечатки.
rep("""  const built = tabAtBuildScore(alphaTab, { notes: spec.n, beats: spec.b }, { timeSig: spec.t },""",
    """  let built = tabAtBuildScore(alphaTab, { notes: spec.n, beats: spec.b }, { timeSig: spec.t },""",
    'built-let')
rep("""  const outList = built.gpOutFrets || [];
  const svgEl = tabThumbBigSvg(tabThumbHost);""",
    """  let outList = built.gpOutFrets || [];
  let svgEl = tabThumbBigSvg(tabThumbHost);""",
    'outlist-svgel-let')
rep("""  const anchors = tabThumbBeatAnchors(built);
  let offsetLeft = 0;""",
    """  let anchors = tabThumbBeatAnchors(built);
  let offsetLeft = 0;""",
    'anchors-let')

# 4) Вторая печать: после первой (offsetLeft уже посчитан по ней),
#    до кадрирования/расширения viewBox в tabThumbSvgForCell.
rep("""    if (Number.isFinite(serviceRight) && serviceRight > 14) offsetLeft = serviceRight - 14;
    else if (Number.isFinite(first) && first > 8) offsetLeft = first - 6;
  }
  if (!Number.isFinite(serviceRight)) serviceRight = 0;""",
    """    if (Number.isFinite(serviceRight) && serviceRight > 14) offsetLeft = serviceRight - 14;
    else if (Number.isFinite(first) && first > 8) offsetLeft = first - 6;
  }
  // 0.975: длинный блок недозаполняет ширину — перепечатываем сразу в
  // вычисленную ширину (tabThumbWidePrintWidth по первой печати), чтобы
  // alphaTab сам распределил ноты, а расширение viewBox в
  // tabThumbSvgForCell стало ~0. Якоря/обрезку после перепечатки
  // считаем заново по свежей картинке; при неудаче остаёмся на первой.
  let widePrintW = 0;
  {
    const svgW0 = parseFloat(svgEl.getAttribute('width')) || renderWidth;
    const svgH0 = parseFloat(svgEl.getAttribute('height')) || svgEl.getBoundingClientRect().height || 0;
    const wideW = tabThumbWidePrintWidth(spec, svgW0, svgH0, offsetLeft);
    if (wideW > svgW0) {
      try {
        tabThumbEnsureApi(wideW);
        const builtWide = tabAtBuildScore(alphaTab, { notes: spec.n, beats: spec.b }, { timeSig: spec.t },
          { tailPlaceholder: true, domain: tabInsertDomainFrom({ tabInstrument: spec.i, tabTuning: spec.g }) });
        tabThumbMarkOutFrets(alphaTab, builtWide);
        if (tabThumbHost) tabThumbHost.querySelectorAll('svg').forEach((el) => el.remove());
        await new Promise((resolve) => {
          tabThumbResolve = resolve;
          tabThumbApi.load(builtWide.score);
          setTimeout(() => {
            if (tabThumbResolve === resolve) {
              tabThumbResolve = null;
              resolve();
            }
          }, 8000);
        });
        const svgElWide = tabThumbBigSvg(tabThumbHost);
        if (svgElWide) {
          svgEl = svgElWide;
          built = builtWide;
          outList = built.gpOutFrets || [];
          tabThumbDropTailPlaceholders(svgEl, built);
          anchors = tabThumbBeatAnchors(built);
          offsetLeft = 0;
          serviceRight = Infinity;
          firstBeatX0 = 0;
          if (anchors.length) {
            let first = Infinity;
            for (const a of anchors) {
              if (a.x0 < first) first = a.x0;
              const onX = Number.isFinite(a.onX) ? a.onX : a.x0;
              if (Number.isFinite(onX) && onX < serviceRight) serviceRight = onX;
            }
            firstBeatX0 = Number.isFinite(first) ? first : 0;
            if (Number.isFinite(serviceRight) && serviceRight > 14) offsetLeft = serviceRight - 14;
            else if (Number.isFinite(first) && first > 8) offsetLeft = first - 6;
          }
          widePrintW = wideW;
        }
      } catch (_) {
        widePrintW = 0;
      }
    }
  }
  if (!Number.isFinite(serviceRight)) serviceRight = 0;""",
    'second-print-wide')

# 5) Пейлоад отдаёт вычисленную ширину (её учтёт ключ кэша во flush).
rep("""  return { svg, ticks: ruler.ticks, subticks: ruler.subticks, counts: ruler.counts, bars };""",
    """  return { svg, ticks: ruler.ticks, subticks: ruler.subticks, counts: ruler.counts, bars, rw: widePrintW || 0 };""",
    'payload-rw')

# 6) Flush: широкая печать кладётся в кэш и под ключом с rw, и под
#    базовым (алиас для элементов без известного rw); реестр TAB_THUMB_RW.
rep("""      if (payload && payload.svg) {
        payload.w = job.width;
        TAB_THUMB_CACHE.set(job.key, payload);""",
    """      if (payload && payload.svg) {
        payload.w = job.width;
        TAB_THUMB_CACHE.set(job.key, payload);
        // 0.975: вычисленная ширина широкой печати — часть ключа кэша:
        // каноническая запись под ключом с суффиксом '|rw<w>', реестр по
        // базовому ключу; базовая запись выше — алиас первому попаданию.
        const rwPrint = Math.round(Number(payload.rw) || 0);
        if (rwPrint > 0) {
          TAB_THUMB_CACHE.set(job.key + '|rw' + rwPrint, payload);
          if (typeof TAB_THUMB_RW !== 'undefined' && TAB_THUMB_RW) TAB_THUMB_RW.set(job.key, rwPrint);
        }""",
    'flush-cache-rw')

# 7) Скан: базовый ключ + известный rw из реестра -> ключ с суффиксом;
#    задание очереди — по базовому ключу, rw едет в job.
rep("""    const key = [spec.th, spec.b, spec.t, spec.i || '', spec.g || '', width, spec.nat ? 1 : 0, spec.dur ? 1 : 0, spec.end ? 1 : 0, spec.cell ? 1 : 0, spec.rowL || '', spec.ar ? Math.round(spec.ar * 100) : 0, JSON.stringify(spec.n)].join('|');
    const cached = TAB_THUMB_CACHE.get(key);""",
    """    const baseKey = [spec.th, spec.b, spec.t, spec.i || '', spec.g || '', width, spec.nat ? 1 : 0, spec.dur ? 1 : 0, spec.end ? 1 : 0, spec.cell ? 1 : 0, spec.rowL || '', spec.ar ? Math.round(spec.ar * 100) : 0, JSON.stringify(spec.n)].join('|');
    // 0.975: вычисленная ширина широкой печати — часть ключа кэша.
    const rwKnown = (typeof TAB_THUMB_RW !== 'undefined' && TAB_THUMB_RW && typeof TAB_THUMB_RW.get === 'function') ? (TAB_THUMB_RW.get(baseKey) || 0) : 0;
    const key = rwKnown ? baseKey + '|rw' + rwKnown : baseKey;
    const cached = TAB_THUMB_CACHE.get(key) || (rwKnown ? TAB_THUMB_CACHE.get(baseKey) : null);""",
    'scan-cache-key-rw')
rep("""    let job = TAB_THUMB_PENDING.get(key);
    if (!job) {
      job = { key, spec, width, els: [] };
      TAB_THUMB_PENDING.set(key, job);""",
    """    let job = TAB_THUMB_PENDING.get(baseKey);
    if (!job) {
      job = { key: baseKey, spec, width, els: [], rw: rwKnown };
      TAB_THUMB_PENDING.set(baseKey, job);""",
    'scan-job-rw')

# 8) Версия 0.975.
rep("""<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.974</span>""",
    """<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.975</span>""",
    'version-html')

io.open(HTML_PATH, 'w', encoding='utf-8').write(src)
print('html written', len(src.encode('utf-8')))

sw = io.open(SW_PATH, encoding='utf-8').read()
assert sw.count("const CACHE_NAME = 'struchord-v974';") == 1, 'sw version occurrences'
sw = sw.replace("const CACHE_NAME = 'struchord-v974';", "const CACHE_NAME = 'struchord-v975';")
io.open(SW_PATH, 'w', encoding='utf-8').write(sw)
print('sw.js written')
