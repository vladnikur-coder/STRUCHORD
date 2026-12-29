#!/usr/bin/env python3
"""0.1000 (шаг 1): соседние таб-ячейки Ленты печатаются одной полосой.

Одна печать alphaTab на подряд идущие табы (блоки и inline-ячейки),
нарезка по ячейкам срезом viewBox. Полоса рвётся на аккордовой ячейке,
границе секции/прохода, репризе (repeatOpen/repeatClose/repeat>1/pass),
вольте (sq.volta), джампе, смене размера (effTs) или темпа секции, а
также там, где тактовая сетка источника не ложится на такты Ленты
(не-aligned старт, неполный такт в середине, effUnits*ratio != такт
Ленты) — такие ячейки остаются в прежнем по-ячеечном пути.
Тактовые черты полосы ставятся тактовым ремапом ровно на границы
тактов Ленты; ноты внутри такта едут по той же функции времени.
Клик/подсветка/бегунок — по ячейкам, как раньше (локальный
_tabTimeline среза). Включается одним переключателем
TIMELINE_TAB_STRIP_ENABLED; false — прежний путь байт в байт.
Сетка и редактор не затронуты; линейки счёта под табами нет (как было).
Старый код не удаляется — шаг 2 только после приёмки владельца.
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


# ---------------------------------------------------------------- switch
rep(
    """let tabThumbObserver = null;
let tabThumbScanQueued = false;""",
    """let tabThumbObserver = null;
let tabThumbScanQueued = false;
// 0.1000 (шаг 1): единая полоса табов Ленты — ОДИН переключатель.
// true: подряд идущие таб-ячейки и блоки Ленты печатаются одной
// картинкой alphaTab и нарезаются по ячейкам (tabThumbStripCollect).
// false: прежний по-ячеечный путь, байт в байт. Старый путь пока не
// удалён: шаг 2 (снятие флагов) — только после приёмки владельца.
const TIMELINE_TAB_STRIP_ENABLED = true;""",
    "switch",
)

# ------------------------------------------------- strip timeline builder
rep(
    """      natural: true,
    },
  };
}""",
    """      natural: true,
    },
  };
}

// 0.1000 (шаг 1, полоса Ленты): таймлайн полосы после тактового ремапа.
// Координаты x — в пространстве viewBox всей полосы (offB + слоты
// ремапа), start/end — в визуальных долях от начала полосы; нарезка
// по ячейкам — в tabThumbApplyStripSlice. Тактовые черты стоят на
// границах слотов ремапа (slotLeft), ноты едут по функции времени.
function tabThumbStripTimeline(anchors, offsetLeft, spanB, spec, svgEl, barRemap) {
  if (!barRemap || !Array.isArray(barRemap.bars) || !barRemap.bars.length || typeof barRemap.timeX !== 'function') return null;
  if (!spec || !Array.isArray(spec.stripItems) || !spec.stripItems.length) return null;
  const list = (Array.isArray(anchors) ? anchors : [])
    .filter((a) => a && Number.isFinite(a.start) && a.dur > 1e-9)
    .slice()
    .sort((a, b) => a.start - b.start);
  if (!list.length || !(spanB > 0)) return null;
  const off = Math.max(0, Number(offsetLeft) || 0);
  const sourceBeats = Math.max(1 / 16, Number(spec.b) || 1);
  const visualBeats = Math.max(1 / 16, Number(spec.visualBeats) || sourceBeats);
  const ratio = visualBeats / sourceBeats;
  const rawH = parseFloat(svgEl && svgEl.getAttribute && svgEl.getAttribute('height'))
    || (svgEl && svgEl.getBoundingClientRect ? svgEl.getBoundingClientRect().height : 0) || 100;
  const bars = barRemap.bars.map((bp) => ({
    start: bp.startBeat * ratio,
    end: bp.endBeat * ratio,
    x0: off + bp.slotLeft,
    x1: off + bp.slotLeft + bp.slotWidth,
  })).filter((b) => b.end > b.start && b.x1 >= b.x0);
  if (!bars.length) return null;
  const slotAt = (srcBeat) => {
    for (const bp of barRemap.bars) {
      if (srcBeat >= bp.startBeat - 1e-9 && srcBeat < bp.endBeat - 1e-9) {
        const span = Math.max(1e-9, bp.endBeat - bp.startBeat);
        const f = Math.min(1, Math.max(0, (srcBeat - bp.startBeat) / span));
        return bp.slotLeft + f * bp.slotWidth;
      }
    }
    const last = barRemap.bars[barRemap.bars.length - 1];
    return last.slotLeft + last.slotWidth;
  };
  const items = spec.stripItems.map((it) => {
    const s0 = slotAt(it.srcStart);
    const s1 = slotAt(it.srcStart + it.srcBeats);
    return {
      srcStart: it.srcStart, srcBeats: it.srcBeats,
      visStart: it.visStart, visBeats: it.visBeats,
      beatOffset: it.beatOffset || 0,
      slotLeft: s0,
      slotWidth: Math.max(1, s1 - s0),
    };
  });
  const points = list.map((a) => ({ start: a.start * ratio, x: off + barRemap.timeX(a.start) }));
  if (!points.length || points[0].start > 1e-7) points.unshift({ start: 0, x: off + barRemap.timeX(0) });
  points.push({ start: visualBeats, x: off + spanB });
  points.sort((a, b) => a.start - b.start || a.x - b.x);
  const uniquePoints = [];
  points.forEach((point) => {
    const prev = uniquePoints[uniquePoints.length - 1];
    if (prev && Math.abs(prev.start - point.start) < 1e-7) uniquePoints[uniquePoints.length - 1] = point;
    else uniquePoints.push(point);
  });
  const barsPayload = bars.map((bar) => ({
    start: bar.start,
    frac: Math.max(0, Math.min(1, (bar.x0 - off) / spanB)),
  }));
  barsPayload.push({ start: visualBeats, frac: 1 });
  return {
    bars: barsPayload,
    timeline: {
      viewBox: { x: off, y: 0, w: spanB, h: rawH },
      bars,
      points: uniquePoints,
      sourceBeats,
      visualBeats,
      beatOffset: Number(spec.beatOffset) || 0,
      natural: true,
      strip: true,
      items,
    },
  };
}""",
    "strip-timeline-builder",
)

# ------------------------------------------------------- payload: remap
rep(
    """  let barRemap = spec && spec.nat ? null : tabThumbBarRemap(anchors, offB, Number(spec && spec.b) || 0, spanB);
  if (natural) barRemap = null;""",
    """  let barRemap = spec && spec.nat ? null : tabThumbBarRemap(anchors, offB, Number(spec && spec.b) || 0, spanB);
  // 0.1000 (шаг 1): полосе Ленты тактовый ремап нужен — тактовые черты
  // встают на границы слотов полосы (= границы тактов Ленты), а не на
  // естественные места alphaTab. Одиночные natural-табы Ленты — как раньше.
  if (natural && !(spec && spec.strip)) barRemap = null;
  if (natural && spec && spec.strip && !barRemap) {
    barRemap = tabThumbBarRemap(anchors, offB, Number(spec.b) || 0, spanB);
  }""",
    "payload-remap",
)

rep(
    """  const horizontalData = visualHorizontal
    ? tabThumbHorizontalTimeline(built, anchors, svgEl, offsetLeft, spec, horizontalRemap)
    : natural ? tabThumbNaturalTimeline(anchors, offB, spanB, spec, svgEl) : null;""",
    """  const horizontalData = visualHorizontal
    ? tabThumbHorizontalTimeline(built, anchors, svgEl, offsetLeft, spec, horizontalRemap)
    : natural ? (spec && spec.strip
      ? tabThumbStripTimeline(anchors, offB, spanB, spec, svgEl, barRemap)
      : tabThumbNaturalTimeline(anchors, offB, spanB, spec, svgEl)) : null;""",
    "payload-horizontal-data",
)

rep(
    """  return { svg, ticks: ruler.ticks, subticks: ruler.subticks, counts: ruler.counts, bars: payloadBars, timeline: horizontalData && horizontalData.timeline, rw: widePrintW || 0 };""",
    """  return { svg, ticks: ruler.ticks, subticks: ruler.subticks, counts: ruler.counts, bars: payloadBars, timeline: horizontalData && horizontalData.timeline, rw: widePrintW || 0, strip: !!(spec && spec.strip && horizontalData && horizontalData.timeline && horizontalData.timeline.strip) };""",
    "payload-strip-flag",
)

# ------------------------------------------------------------ apply slice
rep(
    """function tabThumbApply(el, payload) {
  if (!el || !el.isConnected || !payload || !payload.svg) return;""",
    """// 0.1000 (шаг 1): одна напечатанная полоса Ленты нарезается по ячейкам:
// каждая ячейка получает свой срез того же SVG (viewBox сдвинут на её
// слот) и локальный _tabTimeline (такты/точки — в долях ячейки, x — в
// координатах viewBox полосы). Клик, подсветка и бегунок при этом
// работают по ячейкам, как раньше: геометрия клетки переводит x полосы
// через свой viewBox (tabTimelineGeometry).
function tabThumbApplyStripSlice(el, payload) {
  const tlCell = el && el.closest ? el.closest('.tl-cell--tab') : null;
  const slice = el && el._tabStripSlice ? el._tabStripSlice : null;
  const timeline = payload && payload.timeline ? payload.timeline : null;
  const item = timeline && Array.isArray(timeline.items) ? timeline.items[slice ? slice.index : -1] : null;
  if (!tlCell || !item || !payload.svg) {
    // Полоса не села на ячейку — не рисуем чужую картинку целиком:
    // помечаем срез неудавшимся, скан перепечатает ячейки по-старому.
    if (el && el.isConnected) {
      el.dataset.tabStripFail = '1';
      delete el.dataset.thumbDone;
      if (typeof tabThumbScheduleScan === 'function') tabThumbScheduleScan();
    }
    return;
  }
  const vbWSrc = Number(timeline.viewBox && timeline.viewBox.w) || 0;
  const vbH = Number(timeline.viewBox && timeline.viewBox.h) > 0 ? Number(timeline.viewBox.h) : 100;
  const vbX = Number(timeline.viewBox && timeline.viewBox.x) || 0;
  const sliceX = vbX + (Number(item.slotLeft) || 0);
  const sliceW = Math.max(1, Number(item.slotWidth) || 1);
  let svg = String(payload.svg);
  svg = svg.replace(/viewBox="[^"]*"/, `viewBox="${sliceX} 0 ${sliceW} ${vbH}"`);
  svg = svg.replace(/preserveAspectRatio="[^"]*"/, 'preserveAspectRatio="xMinYMid meet"');
  el.dataset.thumbDone = '1';
  delete el.dataset.thumbWait;
  el.dataset.thumbW = String(Math.round(el.clientWidth || tlCell.offsetWidth || sliceW));
  el.dataset.tabStripW = String(Math.round(Number(payload.w) || 0));
  el.innerHTML = `<div class="tab-thumb">${svg}</div>`;
  try { if (typeof tabThumbStretchAfterPrint === 'function') tabThumbStretchAfterPrint(el); } catch (_) {}
  const visStart = Number(item.visStart) || 0;
  const visBeats = Math.max(1 / 16, Number(item.visBeats) || 1);
  const visEnd = visStart + visBeats;
  const bars = [];
  (timeline.bars || []).forEach((bar) => {
    if (!bar || !(bar.end > visStart + 1e-9) || !(bar.start < visEnd - 1e-9)) return;
    const cs = Math.max(bar.start, visStart);
    const ce = Math.min(bar.end, visEnd);
    const span = Math.max(1e-9, bar.end - bar.start);
    const cx0 = bar.x0 + (bar.x1 - bar.x0) * ((cs - bar.start) / span);
    const cx1 = bar.x0 + (bar.x1 - bar.x0) * ((ce - bar.start) / span);
    bars.push({
      start: Math.round((cs - visStart) * 1e6) / 1e6,
      end: Math.round((ce - visStart) * 1e6) / 1e6,
      x0: Math.max(sliceX, Math.min(sliceX + sliceW, cx0)),
      x1: Math.max(sliceX, Math.min(sliceX + sliceW, cx1)),
    });
  });
  if (!bars.length) {
    bars.push({ start: 0, end: visBeats, x0: sliceX, x1: sliceX + sliceW });
  }
  const points = (timeline.points || [])
    .filter((p) => p && p.start >= visStart - 1e-7 && p.start < visEnd - 1e-7)
    .map((p) => ({ start: Math.round((p.start - visStart) * 1e6) / 1e6, x: p.x }));
  if (!points.length || points[0].start > 1e-7) {
    points.unshift({ start: 0, x: points.length ? points[0].x : sliceX });
  }
  const rightX = sliceX + sliceW;
  const lastPoint = points[points.length - 1];
  if (lastPoint && lastPoint.start > visBeats - 1e-7) lastPoint.x = rightX;
  else points.push({ start: visBeats, x: rightX });
  tlCell._tabTimeline = {
    viewBox: { x: sliceX, y: 0, w: sliceW, h: vbH },
    bars,
    points,
    sourceBeats: Number(item.srcBeats) || visBeats,
    visualBeats: visBeats,
    beatOffset: Number(item.beatOffset) || 0,
    natural: true,
    strip: true,
  };
  tlCell.dataset.tabVisualBeats = String(visBeats);
  tlCell.dataset.tabBeatOffset = String(Number(item.beatOffset) || 0);
  try {
    const tabBars = bars.map((b) => ({
      start: b.start,
      frac: Math.round(Math.max(0, Math.min(1, (b.x0 - sliceX) / sliceW)) * 1e6) / 1e6,
    }));
    tabBars.push({ start: visBeats, frac: 1 });
    tlCell.dataset.tabBars = JSON.stringify(tabBars);
  } catch (_) {}
  if (tlCell.classList.contains('tl-active') || tlCell === timelineTabCurrentCell) {
    try { tabTimelineSetCell(tlCell, 0, true); } catch (_) {}
  }
  tabThumbScheduleRhythm();
}

function tabThumbApply(el, payload) {
  if (!el || !el.isConnected || !payload || !payload.svg) return;
  // 0.1000 (шаг 1): срез полосы Ленты — отдельным путём (см. выше).
  if (payload.strip && payload.timeline && payload.timeline.strip && el._tabStripSlice) {
    tabThumbApplyStripSlice(el, payload);
    return;
  }""",
    "apply-strip",
)

# ------------------------------------------------------------------ flush
rep(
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
        }
        job.els.forEach((el) => tabThumbApply(el, payload));
      } else {
        job.els.forEach((el) => {
          if (!el || !el.isConnected) return;
          el.dataset.thumbDone = 'fail';
          el.classList.add('is-unavailable');
        });
      }""",
    """      if (payload && payload.svg && payload.strip && job.strip) {
        // 0.1000 (шаг 1): полоса Ленты — одна печать, срезы по ячейкам.
        payload.w = job.width;
        TAB_THUMB_CACHE.set(job.key, payload);
        (job.stripEls || []).forEach((el) => tabThumbApply(el, payload));
      } else if (job.strip) {
        // 0.1000: полоса не напечаталась (или пейлоад не полоса) — ячейки
        // уходят в прежний по-ячеечный путь (метка запрещает повторную
        // склейку в этом состоянии DOM), а не остаются с заглушкой.
        (job.stripEls || []).forEach((el) => {
          if (!el || !el.isConnected) return;
          el.dataset.tabStripFail = '1';
          delete el.dataset.thumbDone;
          delete el.dataset.tabStripW;
        });
        if (typeof tabThumbScheduleScan === 'function') tabThumbScheduleScan();
      } else if (payload && payload.svg) {
        payload.w = job.width;
        TAB_THUMB_CACHE.set(job.key, payload);
        // 0.975: вычисленная ширина широкой печати — часть ключа кэша:
        // каноническая запись под ключом с суффиксом '|rw<w>', реестр по
        // базовому ключу; базовая запись выше — алиас первому попаданию.
        const rwPrint = Math.round(Number(payload.rw) || 0);
        if (rwPrint > 0) {
          TAB_THUMB_CACHE.set(job.key + '|rw' + rwPrint, payload);
          if (typeof TAB_THUMB_RW !== 'undefined' && TAB_THUMB_RW) TAB_THUMB_RW.set(job.key, rwPrint);
        }
        job.els.forEach((el) => tabThumbApply(el, payload));
      } else {
        job.els.forEach((el) => {
          if (!el || !el.isConnected) return;
          el.dataset.thumbDone = 'fail';
          el.classList.add('is-unavailable');
        });
      }""",
    "flush-strip",
)

# ------------------------------------------------------- strip collection
rep(
    """function tabThumbScan(root) {""",
    """// 0.1000 (шаг 1): можно ли пристроить следующую таб-ячейку к идущей
// полосе. Полоса рвётся на границах из задания: аккордовая ячейка
// (прерывает проход в tabThumbStripCollect), секция/проход секции,
// реприза (sqPass>0, repeatOpen/Close, repeat>1), вольта (sq.volta),
// джамп, смена размера (effTs) и темпа секции. Дополнительно — там,
// где тактовая сетка источника не ложится на такты Ленты: старт
// полосы не на границе такта Ленты, неполный такт в середине полосы
// или такт источника не равен такту Ленты в визуальных долях.
function tabTimelineStripCanAppend(run, item) {
  const prev = run[run.length - 1];
  const a = prev.meta;
  const b = item.meta;
  if (!a || !b) return false;
  if (b.breakBefore || a.breakAfter) return false;
  if (a.secId !== b.secId || a.secPass !== b.secPass) return false;
  if (a.parentTs !== b.parentTs || a.effTs !== b.effTs) return false;
  if ((a.secBpm || null) !== (b.secBpm || null)) return false;
  if ((prev.spec.i || '') !== (item.spec.i || '') || (prev.spec.g || '') !== (item.spec.g || '')) return false;
  const ratioA = a.srcBeats > 0 ? a.visBeats / a.srcBeats : 0;
  const ratioB = b.srcBeats > 0 ? b.visBeats / b.srcBeats : 0;
  if (!(ratioA > 0) || Math.abs(ratioA - ratioB) > 1e-9) return false;
  if (Math.abs(b.effUnits * ratioB - b.parentUnits) > 1e-6) return false;
  if (!run[0].meta.aligned || !b.aligned) return false;
  const barsA = a.srcBeats / Math.max(1e-9, a.effUnits);
  if (Math.abs(barsA - Math.round(barsA)) > 1e-6) return false;
  return true;
}

// 0.1000 (шаг 1): одна полоса — одна задача печати на суммарную ширину
// ячеек; пейлоад потом нарезается по ячейкам в tabThumbApplyStripSlice.
// Тела ячеек помечаются в handled, чтобы по-ячеечный проход скана их
// пропустил. Ширина полосы изменилась (зум Ленты перестраивает ячейки,
// но на всякий случай) или срез ещё не готов — печатаем заново.
function tabThumbStripEnqueueRun(run, handled) {
  let totalW = 0;
  for (const it of run) {
    const w = it.cell.offsetWidth || 0;
    if (!(w > 0)) return false;
    totalW += w;
  }
  const allDone = run.every((it) => it.body.dataset.thumbDone === '1');
  const prevStripW = Number(run[0].body.dataset.tabStripW) || 0;
  run.forEach((it) => handled.add(it.body));
  if (allDone && Math.abs(prevStripW - totalW) < 1) return false;
  let cumSrc = 0;
  let cumVis = 0;
  const notes = [];
  const stripItems = [];
  run.forEach((it, index) => {
    const srcBeats = Math.max(1 / 16, Number(it.spec.b) || it.meta.srcBeats || 1);
    const visBeats = Math.max(1 / 16, Number(it.meta.visBeats) || srcBeats);
    (it.spec.n || []).forEach((n) => {
      notes.push({ ...n, start: Math.round(((Number(n.start) || 0) + cumSrc) * 1e9) / 1e9 });
    });
    stripItems.push({
      srcStart: cumSrc, srcBeats, visStart: cumVis, visBeats,
      beatOffset: it.meta.beatOffset || 0,
    });
    it.body._tabStripSlice = {
      index, visStart: cumVis, visBeats, beatOffset: it.meta.beatOffset || 0,
    };
    cumSrc = Math.round((cumSrc + srcBeats) * 1e9) / 1e9;
    cumVis = Math.round((cumVis + visBeats) * 1e9) / 1e9;
  });
  if (!notes.length) {
    run.forEach((it) => handled.delete(it.body));
    return false;
  }
  let used = 0;
  for (const n of notes) used = Math.max(used, (Number(n.start) || 0) + tabInsertNoteDuration(n));
  const first = run[0].spec;
  const spec = {
    n: notes,
    b: cumSrc,
    u: Math.round(used * 1e9) / 1e9,
    t: run[0].meta.effTs,
    th: first.th || document.documentElement.dataset.theme || 'light',
    nat: 1,
    dur: 1,
    feedEditor: 1,
    tapeHorizontal: 1,
    visualBeats: cumVis,
    beatOffset: Number(first.beatOffset) || 0,
    strip: 1,
    stripItems,
    bp: 0,
    rowL: first.rowL || '',
    feedH: Number(first.feedH) || 0,
  };
  if (first.i) {
    spec.i = first.i;
    if (typeof first.g !== 'undefined') spec.g = first.g;
  }
  if (run.some((it) => it.spec.end)) spec.end = 1;
  const widthVal = Math.round(totalW * 100) / 100;
  const key = [spec.th, spec.b, spec.t, spec.i || '', spec.g || '', widthVal, spec.feedH || 0, 1, 1, spec.visualBeats, spec.beatOffset, 1, 1, spec.end ? 1 : 0, 0, spec.rowL || '', 0, JSON.stringify(notes), 'strip'].join('|');
  const cached = TAB_THUMB_CACHE.get(key);
  if (cached && cached.strip) {
    cached.w = widthVal;
    run.forEach((it) => tabThumbApply(it.body, cached));
    return false;
  }
  let job = TAB_THUMB_PENDING.get(key);
  if (!job) {
    job = { key, spec, width: widthVal, els: [], stripEls: [], strip: true };
    TAB_THUMB_PENDING.set(key, job);
    TAB_THUMB_QUEUE.push(job);
  }
  run.forEach((it) => job.stripEls.push(it.body));
  return true;
}

// 0.1000 (шаг 1): собирает подряд идущие таб-ячейки Ленты в полосы по
// DOM-порядку трека. Любая не-таб-ячейка, пустой таб, ячейка без
// метаданных полосы или с меткой неудавшейся склейки рвут полосу;
// одиночные ячейки уходят в прежний по-ячеечный путь скана.
function tabThumbStripCollect(scope, handled) {
  let bumped = false;
  const track = document.getElementById('timelineTrack');
  if (!track) return false;
  if (scope && scope !== document && scope.contains && !scope.contains(track)) return false;
  let run = [];
  const flushRun = () => {
    if (run.length > 1) {
      try { if (tabThumbStripEnqueueRun(run, handled)) bumped = true; } catch (_) {}
    }
    run = [];
  };
  Array.from(track.querySelectorAll('.tl-cell')).forEach((cell) => {
    if (!cell.classList.contains('tl-cell--tab')) { flushRun(); return; }
    const body = cell.querySelector('[data-tab-thumb]');
    const meta = cell._tabStripMeta;
    if (!body || !meta || body.dataset.tabStripFail === '1' || cell.dataset.tabStripFail === '1') { flushRun(); return; }
    let spec = null;
    try { spec = JSON.parse(decodeURIComponent(body.dataset.tabThumb || '')); } catch (_) { spec = null; }
    if (!spec || !Array.isArray(spec.n) || !spec.n.length || !spec.feedEditor) { flushRun(); return; }
    const item = { cell, body, spec, meta };
    if (run.length && tabTimelineStripCanAppend(run, item)) run.push(item);
    else { flushRun(); run = [item]; }
  });
  flushRun();
  return bumped;
}

function tabThumbScan(root) {""",
    "strip-collect",
)

rep(
    """  let bumped = false;
  let thumbRetryWanted = false;
  list.forEach((el) => {""",
    """  let bumped = false;
  let thumbRetryWanted = false;
  // 0.1000 (шаг 1): полосы Ленты собираем до по-ячеечного прохода —
  // тела ячеек полосы помечены в stripHandled и ниже пропускаются.
  // Выключенный переключатель TIMELINE_TAB_STRIP_ENABLED — прежний путь.
  const stripHandled = new Set();
  if (TIMELINE_TAB_STRIP_ENABLED) {
    try { if (tabThumbStripCollect(scope, stripHandled)) bumped = true; } catch (_) {}
  }
  list.forEach((el) => {""",
    "scan-head",
)

rep(
    """    if (el.hasAttribute && el.hasAttribute('data-tab-digits')) return;""",
    """    if (el.hasAttribute && el.hasAttribute('data-tab-digits')) return;
    // 0.1000 (шаг 1): тело ячейки полосы печатается полосой, не по-ячеечно.
    if (stripHandled.has(el)) return;""",
    "scan-skip",
)

# ---------------------------------------------------------- timeline cells
rep(
    """function buildTimelineCell(sec, sq, ev, ei, parentTs, dist, secPass, sqPass, harmonyByEvent, displayTrack) {""",
    """function buildTimelineCell(sec, sq, ev, ei, parentTs, dist, secPass, sqPass, harmonyByEvent, displayTrack, stripMeta = null) {""",
    "cell-signature",
)

rep(
    """    cell.appendChild(tabBarHighlight);
    cell.appendChild(tabCursor);
    timelineCellByKey.set(timelineKey(sec.id, sq.id, ei, secPass, sqPass), cell);""",
    """    cell.appendChild(tabBarHighlight);
    cell.appendChild(tabCursor);
    // 0.1000 (шаг 1): метаданные полосы Ленты — по ним скан склеивает
    // подряд идущие таб-ячейки в одну печать (tabThumbStripCollect).
    // Без переключателя метаданные никем не читаются.
    if (stripMeta) cell._tabStripMeta = stripMeta;
    timelineCellByKey.set(timelineKey(sec.id, sq.id, ei, secPass, sqPass), cell);""",
    "cell-meta-store",
)

rep(
    """      const squaresEl = document.createElement('div');
      squaresEl.className = 'tl-squares';""",
    """      const squaresEl = document.createElement('div');
      squaresEl.className = 'tl-squares';
      // 0.1000 (шаг 1): визуальная позиция в секции (в долях родителя) —
      // по ней рендер решает, на границе ли такта Ленты стоит ячейка.
      let tlSecVisualCursor = 0;""",
    "sec-cursor",
)

rep(
    """          let offset = 0;
          getSquarePlaybackEvents(sq, parentTs).forEach((ev, ei) => {
            sqEl.appendChild(
              buildTimelineCell(
                sec,
                sq,
                ev,
                ei,
                parentTs,
                { offset, cols: ev.isTab ? ev.span : distribution.spans[ei] },
                secPass,
                sqPass,
                harmonyByEvent,
                displayTrack
              )
            );
            offset += getEventVisualSpanInParentUnits(ev, parentTs);
          });""",
    """          let offset = 0;
          getSquarePlaybackEvents(sq, parentTs).forEach((ev, ei) => {
            const evVisSpan = getEventVisualSpanInParentUnits(ev, parentTs);
            // 0.1000 (шаг 1): метаданные полосы для таб-ячеек. Границы
            // полосы: проход квадрата (sqPass>0), реприза
            // (repeatOpen/repeatClose, repeat>1 у квадрата), вольта и
            // джамп; смена размера/темпа и аккордовая ячейка рвут
            // полосу уже в скане (effTs/bpm в метаданных, аккорд —
            // не-таб-ячейка между табами).
            let tabStripMeta = null;
            if (ev.isTab) {
              const effTs = sq.type === 'tab' ? parentTs : getEventOwnTimeSig(ev, parentTs);
              const parentUnits = getGridUnitsPerBar(parentTs);
              const remUnits = ((tlSecVisualCursor % parentUnits) + parentUnits) % parentUnits;
              tabStripMeta = {
                secId: sec.id,
                secPass,
                sqId: sq.id,
                sqPass,
                ei,
                effTs,
                parentTs,
                parentUnits,
                effUnits: getGridUnitsPerBar(effTs),
                srcBeats: sq.type === 'tab' ? getTabInsertBeats(sq, parentTs) : Math.max(1 / 16, Number(ev.span) || 1),
                visBeats: evVisSpan,
                beatOffset: getSquareEventVisualOffsetUnits(sq, ei, parentTs),
                secVisStart: tlSecVisualCursor,
                aligned: remUnits < 1e-6 || parentUnits - remUnits < 1e-6,
                secBpm: sec.bpm || null,
                breakBefore: sqPass > 0 || !!sq.repeatOpen || sq.volta != null || !!sq.jump,
                breakAfter: (sq.repeat || 1) > 1 || !!sq.repeatClose || sq.volta != null || !!sq.jump,
              };
            }
            sqEl.appendChild(
              buildTimelineCell(
                sec,
                sq,
                ev,
                ei,
                parentTs,
                { offset, cols: ev.isTab ? ev.span : distribution.spans[ei] },
                secPass,
                sqPass,
                harmonyByEvent,
                displayTrack,
                tabStripMeta
              )
            );
            offset += evVisSpan;
            tlSecVisualCursor += evVisSpan;
          });""",
    "timeline-loop-meta",
)

# ------------------------------------------------------------------ version
rep("· ver 0.999</span>", "· ver 0.1000</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v999';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v999';",
        "const CACHE_NAME = 'struchord-v1000';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1000 (timeline tab strip, step 1)")
