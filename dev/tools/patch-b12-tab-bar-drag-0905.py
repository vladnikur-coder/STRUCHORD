#!/usr/bin/env python3
"""
Patch 0.905 (B-12.31):
  - Multi-bar tab inserts stay visually monolithic in the grid.
  - Clicking a bar inside a multi-bar tab insert opens the editor for the whole
    insert with the cursor placed at the start of the clicked bar.
  - Long-pressing and dragging an individual bar inside a multi-bar tab insert
    grabs just that single bar (`kind: 'tab-bar'`), allowing it to be dropped
    into chord rows (`drop.kind === 'cell'`), between rows as a 1-bar tab row
    (`drop.kind === 'row'`), or onto bar boundaries of the same/another tab
    insert (`drop.kind === 'tab-bar'`). Single-bar tab rows and inline tab
    cells can also be dropped into tab inserts.
"""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML_PATH = ROOT / "STRUCHORD.html"

text = HTML_PATH.read_text(encoding="utf-8")


def replace_once(src: str, old: str, new: str, label: str) -> str:
    n = src.count(old)
    assert n == 1, f"{label}: expected 1 occurrence, got {n}"
    return src.replace(old, new, 1)


# 1. Version bump 0.904 -> 0.905
text = replace_once(
    text,
    '<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.904</span>',
    '<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.905</span>',
    "version header",
)

# 2. CSS for grabbed single-bar overlay inside monolithic tab card
text = replace_once(
    text,
    """.chord-wrapper.is-drag-source .chord-display,
.chord-wrapper.is-drag-source .degree-hint {
  color: var(--color-text-secondary);
}
/* Ряд-приёмник: рамка показывает, что бросок будет ВНУТРЬ ряда. */""",
    """.chord-wrapper.is-drag-source .chord-display,
.chord-wrapper.is-drag-source .degree-hint {
  color: var(--color-text-secondary);
}
/* 0.905: схваченный такт многотактовой вставки — подсвечивается/приглушается
   только он сам, остальная карточка остаётся цельной и неизменной. */
.tab-bar-drag-slice {
  position: absolute;
  top: 2px;
  bottom: 2px;
  border-radius: 6px;
  pointer-events: none;
  z-index: 4;
  transition: opacity 120ms ease, background 120ms ease, box-shadow 120ms ease;
}
.tab-bar-drag-slice.is-drag-pressed {
  background: rgba(var(--color-accent-rgb), 0.10);
  box-shadow: inset 0 0 0 1.5px var(--color-accent);
}
.tab-bar-drag-slice.is-drag-source {
  background: color-mix(in srgb, var(--color-background-secondary) 72%, transparent);
  box-shadow: inset 0 0 0 1.5px rgba(var(--color-accent-rgb), 0.55);
}
/* Ряд-приёмник: рамка показывает, что бросок будет ВНУТРЬ ряда. */""",
    "tab-bar-drag-slice CSS",
)

# 3. Click-to-bar + bar geometry & pure slice/extract/insert/move helpers
text = replace_once(
    text,
    """  const openCall = isCell
    ? `openTabInsertEditor(${sec.id},${sq.id},{ei:${ei}})`
    : `openTabInsertEditor(${sec.id},${sq.id})`;""",
    """  const openCall = isCell
    ? `openTabInsertEditor(${sec.id},${sq.id},{ei:${ei}})`
    : `tabOpenBlockAtClick(${sec.id},${sq.id},event)`;""",
    "renderTabInsertHtml openCall",
)

text = replace_once(
    text,
    """// Мини-редактор работает с входным снимком/черновиком. Отмена и Escape""",
    """// 0.905: разбиение многотактового таб-блока на такты (для клика в такт
// и перетаскивания отдельного такта при монолитном виде всей карточки).
function tabBlockBars(beats, perBar) {
  const step = Math.max(1 / 16, Number(perBar) || 4);
  const total = Math.max(1 / 16, Number(beats) || step);
  const out = [];
  for (let start = 0, idx = 0; start < total - 1e-6; start += step, idx += 1) {
    const end = Math.min(total, Math.round((start + step) * 1e6) / 1e6);
    out.push({
      barIndex: idx,
      start: Math.round(start * 1e6) / 1e6,
      end,
      beats: Math.round((end - start) * 1e6) / 1e6,
    });
  }
  return out;
}

function tabBlockBarRangesForSquare(sq, ts, el) {
  if (!sq || sq.type !== 'tab') return [];
  const perBar = getGridUnitsPerBar(ts);
  const beats = getTabInsertBeats(sq, ts);
  const bars = tabBlockBars(beats, perBar);
  const card = el && el.classList && el.classList.contains('tab-insert')
    ? el
    : (el && el.querySelector ? el.querySelector('.tab-insert') : null);
  if (!card || !bars.length) return bars;
  const cardRect = card.getBoundingClientRect ? card.getBoundingClientRect() : null;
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
  }
  return bars.map((b, i) => ({
    ...b,
    x0: i === 0 ? leftEdge : splits[i - 1],
    x1: i === bars.length - 1 ? rightEdge : splits[i],
    cardLeft: leftEdge,
    cardRight: rightEdge,
  }));
}

function tabBlockBarAtRanges(bars, clientX) {
  if (!Array.isArray(bars) || !bars.length) return null;
  if (!Number.isFinite(clientX)) return bars[0];
  if (clientX <= bars[0].x0) return bars[0];
  for (let i = 0; i < bars.length; i += 1) {
    if (clientX <= bars[i].x1 + 1e-6) return bars[i];
  }
  return bars[bars.length - 1];
}

function tabBlockBarAtClientX(secId, sqId, card, clientX) {
  const sec = sections.find((s) => s && s.id === secId);
  const sq = sec && Array.isArray(sec.squares) ? sec.squares.find((q) => q && q.id === sqId && q.type === 'tab') : null;
  if (!sec || !sq) return null;
  const ts = sec.timeSig || globalTimeSig;
  const bars = tabBlockBarRangesForSquare(sq, ts, card);
  return tabBlockBarAtRanges(bars, clientX);
}

function tabOpenBlockAtClick(secId, sqId, ev) {
  const card = (ev && ev.currentTarget && ev.currentTarget.closest)
    ? ev.currentTarget.closest('.tab-insert')
    : (ev && ev.target && ev.target.closest ? ev.target.closest('.tab-insert') : null);
  const hit = (ev && Number.isFinite(ev.clientX))
    ? tabBlockBarAtClientX(secId, sqId, card, ev.clientX)
    : null;
  openTabInsertEditor(secId, sqId, hit ? { barIndex: hit.barIndex } : undefined);
}

function tabClampDurationToFit(note, maxDur, ts) {
  const denom = parseTimeSig(ts).denominator;
  const allowed = [1, 2, 4, 8, 16, 32, 64].map((d) => denom / d);
  const d0 = tabInsertNoteDuration(note);
  if (d0 <= maxDur + 1e-8) return note;
  const out = { ...note };
  delete out.dots;
  delete out.triplet;
  const best = allowed.find((d) => d <= maxDur + 1e-8);
  out.dur = best != null ? best : allowed[allowed.length - 1];
  return out;
}

function tabSliceBarNotes(rawNotes, barStart, barEnd, ts, domain) {
  const barLen = Math.max(1 / 16, Math.round((barEnd - barStart) * 1e6) / 1e6);
  const sliced = [];
  (Array.isArray(rawNotes) ? rawNotes : []).forEach((n) => {
    if (!n || typeof n !== 'object') return;
    const s = Number(n.start);
    if (!Number.isFinite(s) || s < barStart - 1e-6 || s >= barEnd - 1e-6) return;
    const localStart = Math.max(0, Math.round((s - barStart) * 1e9) / 1e9);
    const clamped = tabClampDurationToFit(n, barLen - localStart, ts);
    sliced.push({ ...clamped, start: localStart });
  });
  return tabInsertCleanNotes(sliced, barLen, ts, domain);
}

function tabExtractBarFromSquare(sq, barIndex, ts, domain) {
  if (!sq || sq.type !== 'tab') return null;
  const perBar = getGridUnitsPerBar(ts);
  const beats = getTabInsertBeats(sq, ts);
  const bars = tabBlockBars(beats, perBar);
  const target = bars[barIndex];
  if (!target || bars.length <= 1) return null;
  const barNotes = tabSliceBarNotes(sq.notes, target.start, target.end, ts, domain);
  const restBeats = Math.max(1 / 16, Math.round((beats - target.beats) * 1e6) / 1e6);
  const rest = [];
  (Array.isArray(sq.notes) ? sq.notes : []).forEach((n) => {
    if (!n || typeof n !== 'object') return;
    const s = Number(n.start);
    if (!Number.isFinite(s)) return;
    if (s < target.start - 1e-6) {
      rest.push(tabClampDurationToFit({ ...n }, target.start - s, ts));
    } else if (s >= target.end - 1e-6) {
      rest.push({ ...n, start: Math.max(0, Math.round((s - target.beats) * 1e9) / 1e9) });
    }
  });
  sq.beats = tabRowBeatsFor(restBeats, ts);
  sq.notes = tabInsertCleanNotes(rest, sq.beats, ts, domain);
  return { barBeats: target.beats, barNotes };
}

function tabInsertBarIntoSquare(sq, dstBarIndex, insBeats, insNotes, ts, domain) {
  if (!sq || sq.type !== 'tab') return false;
  const perBar = getGridUnitsPerBar(ts);
  const curBeats = getTabInsertBeats(sq, ts);
  const bars = tabBlockBars(curBeats, perBar);
  const idx = Math.max(0, Math.min(bars.length, dstBarIndex));
  const atBeat = idx < bars.length ? bars[idx].start : curBeats;
  const addBeats = Math.max(1 / 16, Math.round(insBeats * 1e6) / 1e6);
  const nextBeats = tabRowBeatsFor(Math.round((curBeats + addBeats) * 1e6) / 1e6, ts);
  const merged = [];
  (Array.isArray(sq.notes) ? sq.notes : []).forEach((n) => {
    if (!n || typeof n !== 'object') return;
    const s = Number(n.start);
    if (!Number.isFinite(s)) return;
    if (s < atBeat - 1e-6) merged.push({ ...n });
    else merged.push({ ...n, start: Math.round((s + addBeats) * 1e9) / 1e9 });
  });
  (Array.isArray(insNotes) ? insNotes : []).forEach((n) => {
    if (!n || typeof n !== 'object') return;
    const s = Number(n.start);
    if (!Number.isFinite(s)) return;
    merged.push({ ...n, start: Math.round((s + atBeat) * 1e9) / 1e9 });
  });
  sq.beats = nextBeats;
  sq.notes = tabInsertCleanNotes(merged, nextBeats, ts, domain);
  return true;
}

function tabMoveBarWithinSquare(sq, fromIdx, toIdx, ts, domain) {
  if (!sq || sq.type !== 'tab') return false;
  const perBar = getGridUnitsPerBar(ts);
  const curBeats = getTabInsertBeats(sq, ts);
  const bars = tabBlockBars(curBeats, perBar);
  if (fromIdx < 0 || fromIdx >= bars.length || bars.length <= 1) return false;
  const adj = toIdx > fromIdx ? toIdx - 1 : toIdx;
  const dstIdx = Math.max(0, Math.min(bars.length - 1, adj));
  if (dstIdx === fromIdx) return false;
  const chunks = bars.map((b) => ({
    beats: b.beats,
    notes: tabSliceBarNotes(sq.notes, b.start, b.end, ts, domain),
  }));
  const [moved] = chunks.splice(fromIdx, 1);
  chunks.splice(dstIdx, 0, moved);
  let offset = 0;
  const nextNotes = [];
  chunks.forEach((c) => {
    c.notes.forEach((n) => nextNotes.push({ ...n, start: Math.round((n.start + offset) * 1e9) / 1e9 }));
    offset = Math.round((offset + c.beats) * 1e9) / 1e9;
  });
  sq.notes = tabInsertCleanNotes(nextNotes, curBeats, ts, domain);
  return true;
}

// Мини-редактор работает с входным снимком/черновиком. Отмена и Escape""",
    "tabBlock helpers",
)

# 4. openTabInsertEditor & tabAtRender initialBarIndex cursor placement
text = replace_once(
    text,
    """    const isFirstMount = !tabAtMountedOnce;
    tabAtMountedOnce = true;
    if (isFirstMount && !editor.gpBars) tabAtSetCursor(0, tabAtCursor.string);""",
    """    const isFirstMount = !tabAtMountedOnce;
    tabAtMountedOnce = true;
    if (isFirstMount) {
      const initBar = Number.isInteger(editor.initialBarIndex)
        ? Math.max(0, Math.min(built.barCount - 1, editor.initialBarIndex))
        : 0;
      if (editor.gpBars) {
        tabGpSetPoint(editor, { bar: initBar, index: 0 }, tabAtCursor.string);
      } else {
        tabAtSetCursor(initBar * built.layout.unitsPerBar, tabAtCursor.string);
      }
    }""",
    "tabAtRender initialBarIndex",
)

text = replace_once(
    text,
    """    fresh: !!(options && options.fresh),
    creationHistoryIndex: options && options.fresh && window.historyDebugState ? window.historyDebugState().index : null,
    draft: JSON.parse(JSON.stringify(entrySnapshot)),
    source: isCell ? target.ev : target.sq,
  };
  editor.draft.notes = tabInsertCleanNotes(editor.draft.notes, editor.draft.beats, tabGpMeter(editor), editor.domain);
  editor.initialDraftJson = JSON.stringify({ beats: editor.draft.beats, notes: editor.draft.notes });
  tabInsertEditorState = editor;
  if(tabAtSupported()){try{tabGpImport(editor);}catch(err){editor.gpError=err.message;editor.gpBars=null;}}""",
    """    initialBarIndex: (options && Number.isInteger(options.barIndex) && options.barIndex >= 0) ? options.barIndex : null,
    fresh: !!(options && options.fresh),
    creationHistoryIndex: options && options.fresh && window.historyDebugState ? window.historyDebugState().index : null,
    draft: JSON.parse(JSON.stringify(entrySnapshot)),
    source: isCell ? target.ev : target.sq,
  };
  editor.draft.notes = tabInsertCleanNotes(editor.draft.notes, editor.draft.beats, tabGpMeter(editor), editor.domain);
  editor.initialDraftJson = JSON.stringify({ beats: editor.draft.beats, notes: editor.draft.notes });
  tabInsertEditorState = editor;
  if(tabAtSupported()){try{tabGpImport(editor);}catch(err){editor.gpError=err.message;editor.gpBars=null;}}
  if (Number.isInteger(editor.initialBarIndex)) {
    const maxBars = editor.gpBars
      ? editor.gpBars.length
      : Math.max(1, Math.ceil((editor.draft.beats - 1e-6) / unitsPerBar));
    const initBar = Math.max(0, Math.min(maxBars - 1, editor.initialBarIndex));
    if (editor.gpBars) editor.gpCursor = { bar: initBar, index: 0 };
    tabAtCursor = { start: initBar * unitsPerBar, string: tabAtCursor.string };
  } else {
    tabAtCursor = { start: 0, string: tabAtCursor.string };
  }""",
    "openTabInsertEditor initialBarIndex",
)

# 5. Drag pending press slice + clean up
text = replace_once(
    text,
    """function dragDropPending() {
  const p = dragPending;
  dragPending = null;
  if (!p) return;
  if (p.pressTimer) { clearTimeout(p.pressTimer); p.pressTimer = 0; }
  if (p.holdTimer) { clearTimeout(p.holdTimer); p.holdTimer = 0; }
  if (p.card && p.pressedClass) p.card.classList.remove(p.pressedClass);
}""",
    """function tabDragEnsureBarSlice(card, x0, x1) {
  if (!card || !card.appendChild) return null;
  let slice = card.querySelector(':scope > .tab-bar-drag-slice');
  if (!slice) {
    slice = document.createElement('div');
    slice.className = 'tab-bar-drag-slice';
    slice.setAttribute('aria-hidden', 'true');
    card.appendChild(slice);
  }
  const cr = card.getBoundingClientRect ? card.getBoundingClientRect() : null;
  if (cr && cr.width > 0 && Number.isFinite(x0) && Number.isFinite(x1) && x1 > x0) {
    const left = Math.max(1, Math.round(x0 - cr.left));
    const right = Math.min(Math.round(cr.width) - 1, Math.round(x1 - cr.left));
    slice.style.left = left + 'px';
    slice.style.width = Math.max(12, right - left) + 'px';
  }
  return slice;
}

function tabDragClearBarSlices(card) {
  if (card && card.querySelectorAll) {
    card.querySelectorAll(':scope > .tab-bar-drag-slice').forEach((el) => el.remove());
  }
  document.querySelectorAll('.tab-bar-drag-slice').forEach((el) => el.remove());
}

function dragDropPending() {
  const p = dragPending;
  dragPending = null;
  if (!p) return;
  if (p.pressTimer) { clearTimeout(p.pressTimer); p.pressTimer = 0; }
  if (p.holdTimer) { clearTimeout(p.holdTimer); p.holdTimer = 0; }
  if (p.kind === 'tab-bar') {
    tabDragClearBarSlices(p.card);
  } else if (p.card && p.pressedClass) {
    p.card.classList.remove(p.pressedClass);
  }
}""",
    "dragDropPending & tabDragEnsureBarSlice",
)

text = replace_once(
    text,
    """      pending.pressTimer = setTimeout(() => {
        pending.pressTimer = 0;
        if (dragPending === pending && pending.card && pending.pressedClass) {
          pending.card.classList.add(pending.pressedClass);
        }
      }, DRAG_PRESS_MS);""",
    """      pending.pressTimer = setTimeout(() => {
        pending.pressTimer = 0;
        if (dragPending === pending && pending.card && pending.pressedClass) {
          if (pending.kind === 'tab-bar') {
            const slice = tabDragEnsureBarSlice(pending.card, pending.barX0, pending.barX1);
            if (slice) slice.classList.add(pending.pressedClass);
          } else {
            pending.card.classList.add(pending.pressedClass);
          }
        }
      }, DRAG_PRESS_MS);""",
    "pressTimer tab-bar slice",
)

# 6. dragItemOf: support st.kind === 'tab-bar'
text = replace_once(
    text,
    """  if (st.kind === 'row') {
    const sq = (sec.squares || []).find((q) => q && q.id === st.sqId && q.type === 'tab');
    if (!sq) return null;
    return {
      kind: 'tab-row', sq,
      beats: Number(sq.beats) || getGridUnitsPerBar(sec.timeSig || globalTimeSig),
      notes: JSON.parse(JSON.stringify(sq.notes || [])),
    };
  }""",
    """  if (st.kind === 'row') {
    const sq = (sec.squares || []).find((q) => q && q.id === st.sqId && q.type === 'tab');
    if (!sq) return null;
    return {
      kind: 'tab-row', sq,
      beats: Number(sq.beats) || getGridUnitsPerBar(sec.timeSig || globalTimeSig),
      notes: JSON.parse(JSON.stringify(sq.notes || [])),
    };
  }
  if (st.kind === 'tab-bar') {
    const sq = (sec.squares || []).find((q) => q && q.id === st.sqId && q.type === 'tab');
    if (!sq) return null;
    const ts = sec.timeSig || globalTimeSig;
    const domain = tabInsertDomainFrom(sq);
    const bars = tabBlockBars(getTabInsertBeats(sq, ts), getGridUnitsPerBar(ts));
    const b = bars[st.barIndex];
    if (!b) return null;
    return {
      kind: 'tab-bar',
      sq,
      barIndex: b.barIndex,
      barStart: b.start,
      barEnd: b.end,
      beats: b.beats,
      notes: tabSliceBarNotes(sq.notes, b.start, b.end, ts, domain),
    };
  }""",
    "dragItemOf tab-bar",
)

# 7. dragTargetAt, dragDropTarget, dragClearCellLine, dragPlaceCellLine, dragRowBeatsForProbe, dragPaintTarget
text = replace_once(
    text,
    """  // 1) Внутрь ряда, между ячейками: у самого края ряда — не считаем, там
  //    честнее предложить отдельный такт.
  for (const row of rows) {
    if (row.el.classList.contains('square--tab')) continue;
    if (yLog < row.top + DRAG_ROW_EDGE_PX || yLog > row.bottom - DRAG_ROW_EDGE_PX) continue;
    if (x < row.r.left - 12 || x > row.r.right + 12) continue;
    const inline = dragInlineInsertIndex(row.el, x);
    if (inline) return Object.assign({}, best, { mode: 'cell', inline });
  }""",
    """  // 1) Внутрь ряда, между ячейками (или на границу такта внутри таб-блока):
  //    у самого края ряда — не считаем, там честнее предложить отдельный такт.
  for (const row of rows) {
    if (yLog < row.top + DRAG_ROW_EDGE_PX || yLog > row.bottom - DRAG_ROW_EDGE_PX) continue;
    if (x < row.r.left - 12 || x > row.r.right + 12) continue;
    if (row.el.classList.contains('square--tab')) {
      if (st.kind === 'chord') continue;
      const tabBar = dragTabBarInsertIndex(st, row.el, best.secId, x);
      if (tabBar) return Object.assign({}, best, { mode: 'tab-bar', tabBar });
      continue;
    }
    const inline = dragInlineInsertIndex(row.el, x);
    if (inline) return Object.assign({}, best, { mode: 'cell', inline });
  }""",
    "dragTargetAt tab-bar targeting",
)

text = replace_once(
    text,
    """// Точное место броска берём по уже показанной метке: что человек видит, то и
// получит.
function dragDropTarget(st) {
  if (st.cellTarget) {
    const t = st.cellTarget;
    let ei = t.ei;
    if (st.kind !== 'row' && st.secId === t.secId && st.sqId === t.sqId && st.ei < ei) ei -= 1;
    return { kind: 'cell', secId: t.secId, sqId: t.sqId, ei };
  }""",
    """function dragTabBarInsertIndex(st, rowEl, secId, x) {
  if (!st || st.kind === 'chord' || !rowEl) return null;
  const sqId = parseInt(rowEl.dataset.square, 10);
  if (!Number.isFinite(sqId)) return null;
  const dstSec = sections.find((s) => s && s.id === secId);
  const dstSq = dstSec && Array.isArray(dstSec.squares)
    ? dstSec.squares.find((q) => q && q.id === sqId && q.type === 'tab')
    : null;
  if (!dstSec || !dstSq) return null;
  const srcSec = sections.find((s) => s && s.id === st.secId);
  if (!srcSec) return null;
  const srcTs = srcSec.timeSig || globalTimeSig;
  const dstTs = dstSec.timeSig || globalTimeSig;
  let srcDomain = { instrument: 'guitar' };
  let draggedBeats = Number(st.beats) || getGridUnitsPerBar(srcTs);
  let srcMeter = srcTs;
  if (st.kind === 'cell') {
    const sSq = (srcSec.squares || []).find((q) => q && q.id === st.sqId);
    const ev = sSq && Array.isArray(sSq.events) ? sSq.events[st.ei] : null;
    if (!ev) return null;
    srcDomain = tabInsertDomainFrom(ev);
    srcMeter = ev.timeSig || srcTs;
    draggedBeats = Math.max(1 / 16, Number(ev.span) || 1);
  } else {
    const sSq = (srcSec.squares || []).find((q) => q && q.id === st.sqId && q.type === 'tab');
    if (!sSq) return null;
    srcDomain = tabInsertDomainFrom(sSq);
    draggedBeats = st.kind === 'tab-bar' ? (Number(st.barBeats) || getGridUnitsPerBar(srcTs)) : getTabInsertBeats(sSq, srcTs);
  }
  if (tabInsertDomainFrom(dstSq).instrument !== srcDomain.instrument) return null;
  if (srcMeter !== dstTs) {
    const conv = tabInsertConvertMeter({ beats: draggedBeats, notes: [] }, srcMeter, dstTs);
    if (!conv) return null;
    draggedBeats = conv.beats;
  }
  const perBar = getGridUnitsPerBar(dstTs);
  const barRatio = draggedBeats / Math.max(1 / 16, perBar);
  if (barRatio < 1 - 1e-6 || Math.abs(barRatio - Math.round(barRatio)) > 1e-6) return null;
  const bars = tabBlockBarRangesForSquare(dstSq, dstTs, rowEl);
  if (!bars.length) return null;
  const boundaries = [bars[0].x0];
  for (let i = 1; i < bars.length; i += 1) boundaries.push(bars[i].x0);
  boundaries.push(bars[bars.length - 1].x1);
  let bestIdx = 0;
  let bestDist = Infinity;
  boundaries.forEach((bx, idx) => {
    const d = Math.abs(x - bx);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = idx;
    }
  });
  return {
    inner: rowEl.querySelector('.square-inner') || rowEl,
    rowEl,
    x: boundaries[bestIdx],
    barIndex: bestIdx,
  };
}

// Точное место броска берём по уже показанной метке: что человек видит, то и
// получит.
function dragDropTarget(st) {
  if (st.tabBarTarget) {
    const t = st.tabBarTarget;
    return { kind: 'tab-bar', secId: t.secId, sqId: t.sqId, barIndex: t.barIndex };
  }
  if (st.cellTarget) {
    const t = st.cellTarget;
    let ei = t.ei;
    if (st.kind !== 'row' && st.secId === t.secId && st.sqId === t.sqId && st.ei < ei) ei -= 1;
    return { kind: 'cell', secId: t.secId, sqId: t.sqId, ei };
  }""",
    "dragTabBarInsertIndex & dragDropTarget",
)

text = replace_once(
    text,
    """function dragClearCellLine(st) {
  if (st.cellGap) { st.cellGap.style.display = 'none'; }
  if (st.cellRow && st.cellRow !== st.gapRow) st.cellRow.classList.remove('is-drag-cell-target');
  st.cellRow = null;
  st.cellTarget = null;
}""",
    """function dragClearCellLine(st) {
  if (st.cellGap) { st.cellGap.style.display = 'none'; }
  if (st.cellRow && st.cellRow !== st.gapRow) st.cellRow.classList.remove('is-drag-cell-target');
  st.cellRow = null;
  st.cellTarget = null;
  st.tabBarTarget = null;
}""",
    "dragClearCellLine",
)

text = replace_once(
    text,
    """function dragPlaceCellLine(st, target) {
  dragClearRowGap(st);
  const line = st.cellGap || (st.cellGap = dragCellGapEl());
  if (st.cellRow && st.cellRow !== target.inline.rowEl) st.cellRow.classList.remove('is-drag-cell-target');
  st.cellRow = target.inline.rowEl;
  st.cellRow.classList.add('is-drag-cell-target');
  st.cellTarget = {
    secId: target.secId,
    sqId: parseInt(target.inline.rowEl.dataset.square, 10),
    ei: target.inline.ei,
  };
  const innerRect = target.inline.inner.getBoundingClientRect();
  line.style.display = 'block';
  line.style.left = Math.round(target.inline.x) + 'px';
  line.style.top = Math.round(innerRect.top) + 'px';
  line.style.height = Math.round(innerRect.height) + 'px';
}""",
    """function dragPlaceCellLine(st, target) {
  dragClearRowGap(st);
  const line = st.cellGap || (st.cellGap = dragCellGapEl());
  const box = target.mode === 'tab-bar' ? target.tabBar : target.inline;
  if (st.cellRow && st.cellRow !== box.rowEl) st.cellRow.classList.remove('is-drag-cell-target');
  st.cellRow = box.rowEl;
  st.cellRow.classList.add('is-drag-cell-target');
  const sqId = parseInt(box.rowEl.dataset.square, 10);
  if (target.mode === 'tab-bar') {
    st.cellTarget = null;
    st.tabBarTarget = { secId: target.secId, sqId, barIndex: box.barIndex };
  } else {
    st.tabBarTarget = null;
    st.cellTarget = { secId: target.secId, sqId, ei: box.ei };
  }
  const innerRect = box.inner.getBoundingClientRect();
  line.style.display = 'block';
  line.style.left = Math.round(box.x) + 'px';
  line.style.top = Math.round(innerRect.top) + 'px';
  line.style.height = Math.round(innerRect.height) + 'px';
}""",
    "dragPlaceCellLine",
)

text = replace_once(
    text,
    """function dragRowBeatsForProbe(st, sec) {
  const srcSec = sections.find((s) => s.id === st.secId);
  if (!srcSec || !sec) return null;
  if (st.kind !== 'cell') return null;
  const sq = srcSec.squares.find((q) => q && q.id === st.sqId);
  const ev = sq && Array.isArray(sq.events) ? sq.events[st.ei] : null;
  let beats = Math.max(1 / 16, Number(ev && ev.span) || 1);
  const srcTs = srcSec.timeSig || globalTimeSig;
  const dstTs = sec.timeSig || globalTimeSig;
  // 0.895: у таб-ячейки может быть свой размер — переводим от него, как в
  // dragMoveCommit, иначе открытое место под грузом примеряет не тот размер.
  const srcMeter = (ev && ev.timeSig) ? ev.timeSig : srcTs;
  if (srcMeter !== dstTs && typeof tabInsertConvertMeter === 'function') {
    const conv = tabInsertConvertMeter({ beats, notes: [] }, srcMeter, dstTs);
    if (conv) beats = conv.beats;
  }
  // 0.895: ту же длину, что запишет dragMoveCommit, — иначе открытое пустое
  // место примеряет чужой размер и прыгает под грузом.
  return tabRowBeatsFor(beats, dstTs);
}""",
    """function dragRowBeatsForProbe(st, sec) {
  const srcSec = sections.find((s) => s.id === st.secId);
  if (!srcSec || !sec) return null;
  if (st.kind !== 'cell' && st.kind !== 'tab-bar') return null;
  const srcTs = srcSec.timeSig || globalTimeSig;
  const dstTs = sec.timeSig || globalTimeSig;
  const sq = srcSec.squares.find((q) => q && q.id === st.sqId);
  const ev = st.kind === 'cell' && sq && Array.isArray(sq.events) ? sq.events[st.ei] : null;
  let beats = st.kind === 'tab-bar'
    ? Math.max(1 / 16, Number(st.barBeats) || getGridUnitsPerBar(srcTs))
    : Math.max(1 / 16, Number(ev && ev.span) || 1);
  // 0.895: у таб-ячейки может быть свой размер — переводим от него, как в
  // dragMoveCommit, иначе открытое место под грузом примеряет не тот размер.
  const srcMeter = (ev && ev.timeSig) ? ev.timeSig : srcTs;
  if (srcMeter !== dstTs && typeof tabInsertConvertMeter === 'function') {
    const conv = tabInsertConvertMeter({ beats, notes: [] }, srcMeter, dstTs);
    if (conv) beats = conv.beats;
  }
  // 0.895: ту же длину, что запишет dragMoveCommit, — иначе открытое пустое
  // место примеряет чужой размер и прыгает под грузом.
  return tabRowBeatsFor(beats, dstTs);
}""",
    "dragRowBeatsForProbe",
)

text = replace_once(
    text,
    """  if (target && target.mode === 'cell') {
    document.querySelectorAll('.section-card.is-drag-drop-target')
      .forEach((el) => { if (el !== target.card) el.classList.remove('is-drag-drop-target'); });
    target.card.classList.add('is-drag-drop-target');
    dragPlaceCellLine(st, target);
  } else {""",
    """  if (target && (target.mode === 'cell' || target.mode === 'tab-bar')) {
    document.querySelectorAll('.section-card.is-drag-drop-target')
      .forEach((el) => { if (el !== target.card) el.classList.remove('is-drag-drop-target'); });
    target.card.classList.add('is-drag-drop-target');
    dragPlaceCellLine(st, target);
  } else {""",
    "dragPaintTarget",
)

# 8. dragSourceEl, dragRestoreSource, beginDrag
text = replace_once(
    text,
    """function dragSourceEl(st) {
  if (st.srcEl && st.srcEl.isConnected) return st.srcEl;
  const sel = st.kind === 'row'
    ? '.square--tab[data-square="' + st.sqId + '"]'
    : '.chord-wrapper[data-square="' + st.sqId + '"][data-ei="' + st.ei + '"]';
  st.srcEl = document.querySelector(sel);
  return st.srcEl;
}

function dragRestoreSource(st) {
  dragUnlockPageHeight(st);
  st.cellTakenInner = null;
  st.cellTakenTpl = null;
  const els = [st.srcEl, st.card].filter(Boolean);""",
    """function dragSourceEl(st) {
  if (st.kind === 'tab-bar') {
    const card = (st.card && st.card.isConnected)
      ? st.card
      : document.querySelector('.square--tab[data-square="' + st.sqId + '"] .tab-insert, .square--tab[data-square="' + st.sqId + '"]');
    if (!card) return null;
    st.card = card;
    st.srcEl = tabDragEnsureBarSlice(card, st.barX0, st.barX1);
    return st.srcEl;
  }
  if (st.srcEl && st.srcEl.isConnected) return st.srcEl;
  const sel = st.kind === 'row'
    ? '.square--tab[data-square="' + st.sqId + '"]'
    : '.chord-wrapper[data-square="' + st.sqId + '"][data-ei="' + st.ei + '"]';
  st.srcEl = document.querySelector(sel);
  return st.srcEl;
}

function dragRestoreSource(st) {
  dragUnlockPageHeight(st);
  st.cellTakenInner = null;
  st.cellTakenTpl = null;
  if (st.kind === 'tab-bar') tabDragClearBarSlices(st.card);
  const els = [st.srcEl, st.card].filter(Boolean);""",
    "dragSourceEl & dragRestoreSource",
)

text = replace_once(
    text,
    """  const item = sec ? dragItemOf(pending, sec) : null;
  if (!item) { dragMove = null; pending.card.classList.remove('is-drag-pressed'); return; }
  // Наведение «забыто»: после жеста мышью в прежней ячейке его не будет.
  currentTooltipWrapper = null;
  const rect = pending.card.getBoundingClientRect();
  const rowEl = pending.card.closest('.square');
  const rowRect = rowEl ? rowEl.getBoundingClientRect() : rect;
  const chip = dragChipEl();
  fillDragChip(chip, pending.kind, { chord: item.chord, beats: item.beats, notes: item.notes,
    ts: sec.timeSig || globalTimeSig, hint: pending.kind === 'chord' ? 'перетащи в другой такт' : '' });
  chip.style.display = 'flex';
  chip.style.transition = 'none';
  chip.style.opacity = '0';
  const chipW = chip.offsetWidth || (pending.kind === 'chord' ? 140 : 200);
  const chipH = chip.offsetHeight || (pending.kind === 'chord' ? 52 : 74);
  const st = {
    phase: 'active',
    kind: pending.kind,
    secId: pending.secId, sqId: pending.sqId, ei: pending.kind === 'row' ? null : pending.ei,
    sec, card: pending.card, srcEl: pending.card, rowEl,
    chord: item.chord || '', beats: item.beats, notes: item.notes || [],
    pointerId: pending.pointerId, touch: pending.touch,
    chip, chipW, chipH,
    dx: Math.max(16, Math.min(pending.startX - rect.left, chipW - 16)),
    dy: Math.max(16, Math.min(pending.startY - rect.top, chipH - 16)),
    curX: pending.startX, curY: pending.startY,
    tgtX: pending.startX, tgtY: pending.startY,
    lastX: pending.startX, lastY: pending.startY,
    cardH: rect.height || 64, rowH: rowRect.height || 0,
    gap: null, gapRow: null, cellGap: null, cellRow: null, cellTarget: null, target: null,""",
    """  const item = sec ? dragItemOf(pending, sec) : null;
  if (!item) {
    dragMove = null;
    if (pending.kind === 'tab-bar') tabDragClearBarSlices(pending.card);
    else pending.card.classList.remove('is-drag-pressed');
    return;
  }
  // Наведение «забыто»: после жеста мышью в прежней ячейке его не будет.
  currentTooltipWrapper = null;
  const cardRect = pending.card.getBoundingClientRect();
  const rect = (pending.kind === 'tab-bar' && Number.isFinite(pending.barX0) && Number.isFinite(pending.barX1) && pending.barX1 > pending.barX0)
    ? { left: pending.barX0, right: pending.barX1, top: cardRect.top, bottom: cardRect.bottom, width: pending.barX1 - pending.barX0, height: cardRect.height }
    : cardRect;
  const rowEl = pending.rowEl || pending.card.closest('.square');
  const rowRect = rowEl ? rowEl.getBoundingClientRect() : rect;
  const chip = dragChipEl();
  fillDragChip(chip, pending.kind, { chord: item.chord, beats: item.beats, notes: item.notes,
    ts: sec.timeSig || globalTimeSig, hint: pending.kind === 'chord' ? 'перетащи в другой такт' : '' });
  chip.style.display = 'flex';
  chip.style.transition = 'none';
  chip.style.opacity = '0';
  const chipW = chip.offsetWidth || (pending.kind === 'chord' ? 140 : 200);
  const chipH = chip.offsetHeight || (pending.kind === 'chord' ? 52 : 74);
  const st = {
    phase: 'active',
    kind: pending.kind,
    secId: pending.secId, sqId: pending.sqId,
    ei: (pending.kind === 'row' || pending.kind === 'tab-bar') ? null : pending.ei,
    barIndex: pending.kind === 'tab-bar' ? pending.barIndex : null,
    barStart: pending.kind === 'tab-bar' ? pending.barStart : null,
    barEnd: pending.kind === 'tab-bar' ? pending.barEnd : null,
    barBeats: pending.kind === 'tab-bar' ? pending.barBeats : null,
    barX0: pending.kind === 'tab-bar' ? pending.barX0 : null,
    barX1: pending.kind === 'tab-bar' ? pending.barX1 : null,
    sec, card: pending.card, srcEl: pending.kind === 'tab-bar' ? null : pending.card, rowEl,
    chord: item.chord || '', beats: item.beats, notes: item.notes || [],
    pointerId: pending.pointerId, touch: pending.touch,
    chip, chipW, chipH,
    dx: Math.max(16, Math.min(pending.startX - rect.left, chipW - 16)),
    dy: Math.max(16, Math.min(pending.startY - rect.top, chipH - 16)),
    curX: pending.startX, curY: pending.startY,
    tgtX: pending.startX, tgtY: pending.startY,
    lastX: pending.startX, lastY: pending.startY,
    cardH: rect.height || 64, rowH: rowRect.height || 0,
    gap: null, gapRow: null, cellGap: null, cellRow: null, cellTarget: null, tabBarTarget: null, target: null,""",
    "beginDrag tab-bar",
)

# 9. dragDropSame, dragToastText, dragMoveCommitTabBar, dragMoveCommit, dragMatch
text = replace_once(
    text,
    """function dragDropSame(st, drop) {
  if (!drop) return true;
  if (drop.kind === 'cell') {
    if (drop.secId !== st.secId || drop.sqId !== st.sqId) return false;
    if (st.kind === 'row') return false;
    return drop.ei === st.ei;
  }
  return dragSameRowOrder(st, drop);
}

// Подпись после броска: говорит, что получилось на самом деле.
function dragToastText(st, item, drop, chordAfter) {
  if (item.kind === 'chord') {
    if (drop.kind === 'row') return '«' + item.chord + '» вынесен в отдельный такт';
    return chordAfter
      ? '«' + item.chord + '» встал перед «' + chordAfter + '»'
      : '«' + item.chord + '» переехал на новое место';
  }
  if (drop.kind === 'cell') {
    const sameRow = st.kind === 'cell' && drop.secId === st.secId && drop.sqId === st.sqId;
    return sameRow ? 'Таб-ячейка переставлена' : 'Таб-вставка стала ячейкой ряда';
  }
  return 'Таб-вставка перемещена';
}""",
    """function dragDropSame(st, drop) {
  if (!drop) return true;
  if (drop.kind === 'tab-bar') {
    if (st.kind !== 'tab-bar' || drop.secId !== st.secId || drop.sqId !== st.sqId) return false;
    return drop.barIndex === st.barIndex || drop.barIndex === st.barIndex + 1;
  }
  if (drop.kind === 'cell') {
    if (drop.secId !== st.secId || drop.sqId !== st.sqId) return false;
    if (st.kind === 'row' || st.kind === 'tab-bar') return false;
    return drop.ei === st.ei;
  }
  return dragSameRowOrder(st, drop);
}

// Подпись после броска: говорит, что получилось на самом деле.
function dragToastText(st, item, drop, chordAfter) {
  if (item.kind === 'chord') {
    if (drop.kind === 'row') return '«' + item.chord + '» вынесен в отдельный такт';
    return chordAfter
      ? '«' + item.chord + '» встал перед «' + chordAfter + '»'
      : '«' + item.chord + '» переехал на новое место';
  }
  if (drop.kind === 'tab-bar') {
    const sameSq = st.kind === 'tab-bar' && drop.secId === st.secId && drop.sqId === st.sqId;
    return sameSq ? 'Такт таба переставлен' : 'Такт добавлен во вставку';
  }
  if (drop.kind === 'cell') {
    if (st.kind === 'tab-bar') return 'Такт таба перенесён в ряд';
    const sameRow = st.kind === 'cell' && drop.secId === st.secId && drop.sqId === st.sqId;
    return sameRow ? 'Таб-ячейка переставлена' : 'Таб-вставка стала ячейкой ряда';
  }
  if (st.kind === 'tab-bar') return 'Такт таба вынесен отдельной строкой';
  return 'Таб-вставка перемещена';
}

// Вынесено перед dragMoveCommit, чтобы у самого dragMoveCommit оставались
// ровно две штатные ветки записи (cell и row).
function dragMoveCommitTabBar(srcSec, dstSec, st, drop, item) {
  const destSq = (dstSec.squares || []).find((q) => q && q.id === drop.sqId && q.type === 'tab');
  if (!destSq) return false;
  const srcTs = srcSec.timeSig || globalTimeSig;
  const dstTs = dstSec.timeSig || globalTimeSig;
  const srcDomain = tabInsertDomainFrom(item.sq || item.ev);
  const dstDomain = tabInsertDomainFrom(destSq);
  if (srcDomain.instrument !== dstDomain.instrument) {
    showToast('Нельзя объединить табы разных инструментов');
    return false;
  }
  let beats = item.beats;
  let notes = item.notes || [];
  const srcMeter = (item.ev && item.ev.timeSig) ? item.ev.timeSig : srcTs;
  if (srcMeter !== dstTs) {
    const conv = tabInsertConvertMeter({ beats, notes }, srcMeter, dstTs);
    if (!conv) {
      showToast('Нельзя перенести: таб не помещается в размер этой секции');
      return false;
    }
    beats = conv.beats;
    notes = conv.notes;
  }
  const sameSq = st.kind === 'tab-bar' && st.secId === drop.secId && st.sqId === drop.sqId;
  let landed = false;
  songStore.dispatch('drag/move', () => {
    if (sameSq) {
      landed = tabMoveBarWithinSquare(destSq, st.barIndex, drop.barIndex, dstTs, dstDomain);
    } else {
      if (item.kind === 'tab-bar') {
        tabExtractBarFromSquare(item.sq, st.barIndex, srcTs, srcDomain);
      } else if (item.kind === 'tab-row') {
        srcSec.squares = srcSec.squares.filter((q) => q && q.id !== st.sqId);
      } else if (item.kind === 'tab-cell') {
        tabDetachInlineCell(srcSec, item.sq, st.ei);
      } else {
        return;
      }
      landed = tabInsertBarIntoSquare(destSq, drop.barIndex, beats, notes, dstTs, dstDomain);
    }
    if (landed) st.landedId = destSq.id;
  }, { quiet: true, history: 'atomic' });
  if (!landed) return false;
  let full = false;
  if (!rerenderSectionSquaresDom(srcSec)) full = true;
  if (dstSec !== srcSec && !rerenderSectionSquaresDom(dstSec)) full = true;
  if (full) requestRender();
  if (typeof renderSongMap === 'function') renderSongMap();
  showToast(dragToastText(st, item, drop, ''));
  return true;
}""",
    "dragDropSame, dragToastText, dragMoveCommitTabBar",
)

text = replace_once(
    text,
    """  const item = dragItemOf(st, srcSec);
  if (!item) return false;
  const isChord = item.kind === 'chord';""",
    """  const item = dragItemOf(st, srcSec);
  if (!item) return false;
  const isChord = item.kind === 'chord';
  if (drop.kind === 'tab-bar') {
    if (isChord) return false;
    return dragMoveCommitTabBar(srcSec, dstSec, st, drop, item);
  }
  const itemDomain = !isChord ? tabInsertDomainFrom(item.sq || item.ev) : null;""",
    "dragMoveCommit tab-bar dispatch",
)

text = replace_once(
    text,
    """  const takeSource = () => {
    if (item.kind === 'tab-row') {
      srcSec.squares = srcSec.squares.filter((q) => q && q.id !== st.sqId);
      squaresChanged = true;
      return;
    }
    if (item.kind === 'tab-cell') {
      tabDetachInlineCell(srcSec, item.sq, st.ei);
      return;
    }""",
    """  const takeSource = () => {
    if (item.kind === 'tab-row') {
      srcSec.squares = srcSec.squares.filter((q) => q && q.id !== st.sqId);
      squaresChanged = true;
      return;
    }
    if (item.kind === 'tab-bar') {
      tabExtractBarFromSquare(item.sq, st.barIndex, srcTs, itemDomain);
      squaresChanged = true;
      return;
    }
    if (item.kind === 'tab-cell') {
      tabDetachInlineCell(srcSec, item.sq, st.ei);
      return;
    }""",
    "takeSource tab-bar",
)

text = replace_once(
    text,
    """        takeSource();
        tabCommitInlineInsertion(destSq, 'before', drop.ei, cellBeats,
          tabInsertCleanNotes(notes, cellBeats, dstTs), dstTs);
        cellMoveSyncOwnBeats(srcSec === dstSec ? destSq : destSq, dstSec);""",
    """        takeSource();
        tabCommitInlineInsertion(destSq, 'before', drop.ei, cellBeats,
          tabInsertCleanNotes(notes, cellBeats, dstTs, itemDomain), dstTs, itemDomain);
        cellMoveSyncOwnBeats(destSq, dstSec);""",
    "dragMoveCommit cell domain",
)

text = replace_once(
    text,
    """      } else {
        target = {
          id: nextId++,
          type: 'tab',
          repeat: 1,
          beats: rowBeats,
          notes: tabInsertCleanNotes(notes, rowBeats, dstTs),
          events: [],
          customBeats: null,
        };
      }""",
    """      } else {
        target = {
          id: nextId++,
          type: 'tab',
          repeat: 1,
          beats: rowBeats,
          notes: tabInsertCleanNotes(notes, rowBeats, dstTs, itemDomain),
          ...tabInsertDomainPatch(itemDomain),
          events: [],
          customBeats: null,
        };
      }""",
    "dragMoveCommit row domain",
)

text = replace_once(
    text,
    """  let kind = 'chord';
  let ei = null;
  if (rowCard) {
    kind = 'row';
  } else {
    ei = Number.parseInt(card.dataset.ei, 10);
    if (!Number.isFinite(ei)) return null;
    if (card.classList.contains('chord-wrapper--tab')) {
      kind = 'cell';
    } else {
      const A = cellMoveResolve({ secId, sqId, ei });
      if (!A || !cellMoveDisplayedChord(A)) return null;   // пустая ячейка — цель, не груз
    }
  }
  return {
    kind, ei: kind === 'row' ? null : ei,
    card, secId, sqId,
    pressedClass: 'is-drag-pressed',
  };""",
    """  let kind = 'chord';
  let ei = null;
  if (rowCard) {
    const sec = sections.find((s) => s && s.id === secId);
    const sq = sec && Array.isArray(sec.squares) ? sec.squares.find((q) => q && q.id === sqId && q.type === 'tab') : null;
    const ts = (sec && sec.timeSig) || globalTimeSig;
    const bars = sq ? tabBlockBarRangesForSquare(sq, ts, rowCard) : [];
    if (bars.length > 1) {
      const hit = tabBlockBarAtRanges(bars, e && Number.isFinite(e.clientX) ? e.clientX : NaN);
      if (hit) {
        return {
          kind: 'tab-bar',
          ei: null,
          barIndex: hit.barIndex,
          barStart: hit.start,
          barEnd: hit.end,
          barBeats: hit.beats,
          barX0: hit.x0,
          barX1: hit.x1,
          card: rowCard.querySelector('.tab-insert') || rowCard,
          rowEl: rowCard,
          secId,
          sqId,
          pressedClass: 'is-drag-pressed',
        };
      }
    }
    kind = 'row';
  } else {
    ei = Number.parseInt(card.dataset.ei, 10);
    if (!Number.isFinite(ei)) return null;
    if (card.classList.contains('chord-wrapper--tab')) {
      kind = 'cell';
    } else {
      const A = cellMoveResolve({ secId, sqId, ei });
      if (!A || !cellMoveDisplayedChord(A)) return null;   // пустая ячейка — цель, не груз
    }
  }
  return {
    kind, ei: kind === 'row' ? null : ei,
    card, secId, sqId,
    pressedClass: 'is-drag-pressed',
  };""",
    "dragMatch tab-bar",
)

HTML_PATH.write_text(text, encoding="utf-8")
print("Patched STRUCHORD.html to 0.905 successfully.")
