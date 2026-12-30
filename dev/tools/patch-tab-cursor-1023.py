#!/usr/bin/env python3
"""0.1023: подсветку звучащих цифр табов убрать полностью; в таб-ячейках
редактора (сетка, не окно вставки) — курсор как в Ленте (B-137 п.3).

Основание: владелец после 0.1022 — «подсветки нет, убирай её; пусть в
ячейках с табами в редакторе (не редактор табов) будет курсор». R8
владельца: уборка везде (сетка + Лента), движение «как в ленте» (плавно,
по аудио-часам), везде в сетке (ячейки и блоки), вид — черта с подсветкой
такта (line_bar).

Что меняется:
- Удалены scheduleTabDigitHighlight (0.923→0.1022), её вызов в
  playTabNotesAt, CSS-правила is-sounding у цифр (0.923/0.1021) и сброс
  цифр в clearActiveHighlight (exceptCard больше не нужен).
- Новый курсор редактора: scheduleEditorTabCursor (только сетка; в Ленте
  свой бегунок) ставит состояние на момент события таймерами
  schedulePlaybackVisualAt; rAF-цикл editorTabCursorStep двигает черту и
  полосу такта по аудио-часам, позиция — по точкам временной сетки
  карточки (центры групп цифр готовой картинки alphaTab, спаренные со
  стартами звучащих нот; паузы/связные продолжения точку не занимают),
  геометрия — общая с Лентой (tabTimelineGeometry/tabTimelineXAt).
  Событие не-таб гасит состояние в свой момент; остановка/пауза гасят
  спаны через clearActiveHighlight, цикл останавливается сам.
- Окно редактора вставки не тронуто: поиск карточки ограничен
  .section-card, спаны создаются лениво только там.

Версия парой: HTML «ver 0.1023» + sw.js struchord-v1023.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / "STRUCHORD.html"
SW = ROOT / "sw.js"

html = HTML.read_text(encoding="utf-8")
sw = SW.read_text(encoding="utf-8")


def rep(old, new, label):
    global html
    n = html.count(old)
    assert n == 1, f"{label}: count={n}"
    html = html.replace(old, new, 1)


# 1) CSS: правила подсветки цифр — прочь, вместо них стиль курсора редактора.
rep(
    "/* 0.923 (B-137 волна 2, шаг 3): звучащая цифра при игре — акцентным цветом,\n"
    "   класс ставит таймер schedulePlaybackVisualAt, стан не перерисовывается. */\n"
    ".tab-digits-digit.is-sounding { fill: var(--color-accent); font-weight: 700; }\n"
    "/* 0.1021 (ремонт B-137 п.3): звучащие цифры alphaTab-картинки сетки —\n"
    "   класс ставит таймер scheduleTabDigitHighlight, стан не перерисовывается. */\n"
    ".tab-insert .tab-thumb svg text.is-sounding { fill: var(--color-accent); }",
    "/* 0.1023 (B-137 п.3): курсор таб-карточки сетки при игре — тёплая черта\n"
    "   со шляпкой и лёгкая полоса такта под ней (как бегунок Ленты\n"
    "   .tl-tab-cursor); двигает rAF-цикл editorTabCursorStep. */\n"
    ".tab-editor-bar-highlight,\n"
    ".tab-editor-cursor {\n"
    "  position: absolute;\n"
    "  pointer-events: none;\n"
    "  opacity: 0;\n"
    "}\n"
    ".tab-editor-bar-highlight {\n"
    "  z-index: 2;\n"
    "  left: 0;\n"
    "  width: 0;\n"
    "  background: rgba(var(--color-accent-warm-rgb), 0.13);\n"
    "  mix-blend-mode: multiply;\n"
    "}\n"
    "html[data-theme='dark'] .tab-editor-bar-highlight {\n"
    "  background: rgba(var(--color-accent-warm-rgb), 0.17);\n"
    "  mix-blend-mode: screen;\n"
    "}\n"
    ".tab-editor-cursor {\n"
    "  z-index: 3;\n"
    "  left: 0;\n"
    "  width: 0.125rem;\n"
    "  margin-left: -0.0625rem;\n"
    "  background: var(--color-accent-warm);\n"
    "}\n"
    ".tab-editor-cursor::before {\n"
    "  content: '';\n"
    "  position: absolute;\n"
    "  top: 0;\n"
    "  left: -0.3125rem;\n"
    "  border-left: 0.375rem solid transparent;\n"
    "  border-right: 0.375rem solid transparent;\n"
    "  border-top: 0.5rem solid var(--color-accent-warm);\n"
    "  z-index: 7;\n"
    "}",
    "css is-sounding -> editor cursor",
)

# 2) clearActiveHighlight: сброс цифр — прочь; вместо него гаснут спаны курсора.
rep(
    "function clearActiveHighlight(exceptCard) {",
    "function clearActiveHighlight() {",
    "clearActiveHighlight signature",
)
rep(
    "  // 0.923 (B-137 волна 2, шаг 3): подсвеченные звучащие цифры гаснут здесь же —\n"
    "  // при смене события и при остановке игры (таймеры уже отменены поколением).\n"
    "  // 0.1021 (B-137 п.3): при смене события вызывающий передаёт новую карточку —\n"
    "  // её цифры не гасим: краска первой группы стоит на этот же момент и могла\n"
    "  // проиграть сбросу по порядку регистрации таймеров. Снятие по длительности\n"
    "  // каждой группы делают свои paint-выкл; остановка зовёт без исключения.\n"
    "  // 0.1022: исключение сравниваем и по ключу карточки (sec/square/ei): в Ленте\n"
    "  // краска стоит на карточке ленты, а смена события передаёт карточку редактора.\n"
    "  const exceptKey = exceptCard && exceptCard.dataset\n"
    "    ? [exceptCard.dataset.sec, exceptCard.dataset.square, exceptCard.dataset.ei] : null;\n"
    "  document.querySelectorAll('.tab-thumb svg text.is-sounding, .tab-digits-digit.is-sounding').forEach((el) => {\n"
    "    if (exceptCard && exceptCard.contains && exceptCard.contains(el)) return;\n"
    "    if (exceptKey) {\n"
    "      const owner = el.closest && el.closest('.tab-insert');\n"
    "      if (owner && owner.dataset.sec === exceptKey[0] && owner.dataset.square === exceptKey[1] && owner.dataset.ei === exceptKey[2]) return;\n"
    "    }\n"
    "    el.classList.remove('is-sounding');\n"
    "  });",
    "  // 0.1023: курсоры таб-карточек редактора гаснут при смене события и при\n"
    "  // остановке; цикл курсора в ближайшем кадре покажет курсор текущей ноты.\n"
    "  document.querySelectorAll('.tab-editor-cursor, .tab-editor-bar-highlight').forEach((el) => {\n"
    "    el.style.opacity = '0';\n"
    "  });",
    "clearActiveHighlight digit block",
)
rep("clearActiveHighlight(newWrapper);", "clearActiveHighlight();", "clearActiveHighlight callsite")

# 3) scheduleNextEvent: событие не таб — курсор предыдущей таб-ячейки гаснет.
rep(
    "  if (next.event.isTab && !btSoloBlocksMain) playTabNotesAt(next.square, evStart, bpm, ts, next.section, next.event, next.eventIndex, next.event.trackId != null ? next.event.trackId : ((next.square && next.square.trackId != null) ? next.square.trackId : null));",
    "  if (next.event.isTab && !btSoloBlocksMain) playTabNotesAt(next.square, evStart, bpm, ts, next.section, next.event, next.eventIndex, next.event.trackId != null ? next.event.trackId : ((next.square && next.square.trackId != null) ? next.square.trackId : null));\n"
    "  // 0.1023: событие не таб (или таб заблокирован дорожкой) — курсор редактора\n"
    "  // предыдущей таб-ячейки гаснет в момент этого события.\n"
    "  if (!next.event.isTab || btSoloBlocksMain) {\n"
    "    schedulePlaybackVisualAt(ctx, evStart, () => clearEditorTabCursorState());\n"
    "  }",
    "scheduleNextEvent cursor clear",
)

# 4) playTabNotesAt: вызов подсветки заменён на курсор редактора.
rep(
    "  // 0.923: подсветка звучащих цифр теми же моментами, что у звука выше.\n"
    "  scheduleTabDigitHighlight(ctx, section, sq, eventIdx, isInline, sounded, secondsPerUnit, evStart, notes);",
    "  // 0.1023: курсор таб-карточки сетки (в Ленте свой бегунок) — те же моменты.\n"
    "  scheduleEditorTabCursor(ctx, section, sq, eventIdx, sounded, secondsPerUnit, evStart, notes, totalBeats);",
    "playTabNotesAt call",
)

# 5) Тело: блок scheduleTabDigitHighlight заменён на курсор редактора.
NEW_FN = r"""// 0.1023 (B-137 п.3, решение владельца: подсветку цифр убрать полностью,
// в таб-ячейках редактора — курсор как в Ленте): плавная тёплая черта с
// подсветкой такта внутри таб-карточки сетки (.section-card .tab-insert:
// ячейки и блоки; окно редактора вставки сюда не попадает). Двигает её
// rAF-цикл по аудио-часам от момента события; позиция — по точкам
// временной сетки карточки: центры групп цифр готовой картинки, спаренные
// со стартами звучащих нот (паузы и связные продолжения точку не занимают).
// Геометрия — общая с Лентой (tabTimelineGeometry/tabTimelineXAt читают
// синтетическую _tabTimeline карточки). В режиме Ленты молчит: там бегунок.
let editorTabCursorActive = null;
let editorTabCursorPending = 0;
let editorTabCursorRaf = 0;

function editorTabCursorSpans(card) {
  if (!card || !card.querySelector) return null;
  let bar = card.querySelector('.tab-editor-bar-highlight');
  let cursor = card.querySelector('.tab-editor-cursor');
  if (!bar) {
    bar = document.createElement('span');
    bar.className = 'tab-editor-bar-highlight';
    card.appendChild(bar);
  }
  if (!cursor) {
    cursor = document.createElement('span');
    cursor.className = 'tab-editor-cursor';
    card.appendChild(cursor);
  }
  return { bar, cursor };
}

function editorTabCursorHide(card) {
  if (!card || !card.querySelectorAll) return;
  card.querySelectorAll('.tab-editor-cursor, .tab-editor-bar-highlight').forEach((el) => {
    el.style.opacity = '0';
  });
}

function clearEditorTabCursorState() {
  const st = editorTabCursorActive;
  editorTabCursorActive = null;
  if (st && st.card) editorTabCursorHide(st.card);
}

function editorTabCursorPoints(card, notes, totalBeats, perf) {
  // Точки временной сетки карточки по уже нарисованным цифрам. Кэшируются
  // на печати (svg): перепечатка создаёт новый svg — точки пересчитаются.
  const svg = card && card.querySelector ? card.querySelector('.tab-thumb svg') : null;
  if (!svg) return null;
  if (card._tabEditorCursorSvg === svg && card._tabTimeline
    && Array.isArray(card._tabTimeline.points) && card._tabTimeline.points.length) {
    return card._tabTimeline;
  }
  const vbParts = String(svg.getAttribute('viewBox') || '').trim().split(/\s+/).map(Number);
  if (vbParts.length !== 4 || !vbParts.every(Number.isFinite) || !(vbParts[2] > 0)) return null;
  const vb = { x: vbParts[0], y: vbParts[1], w: vbParts[2], h: vbParts[3] };
  const texts = [];
  svg.querySelectorAll('text').forEach((el) => {
    if (!tabThumbIsNoteText(el.textContent)) return;
    let cx = NaN;
    try {
      const box = el.getBBox && el.getBBox();
      if (box && box.width > 0) {
        const lx = box.x + box.width / 2;
        const ly = box.y + box.height / 2;
        let mtx = null;
        try { mtx = el.getCTM && el.getCTM(); } catch (_) {}
        // 0.1022: центр из getCTM отсчитывается от левого края viewBox —
        // прибавляем vb.x, чтобы точка была в координатах viewBox.
        if (mtx) cx = mtx.a * lx + mtx.c * ly + mtx.e + vb.x;
        else if (typeof tabThumbSvgPlacementCx === 'function') cx = tabThumbSvgPlacementCx(el, lx);
        else cx = lx;
      }
    } catch (_) {}
    if (!Number.isFinite(cx)) {
      const x = parseFloat(el.getAttribute && el.getAttribute('x'));
      if (Number.isFinite(x)) cx = x + vb.x + String(el.textContent || '').trim().length * 3;
    }
    if (Number.isFinite(cx)) texts.push(cx);
  });
  texts.sort((a, b) => a - b);
  const groups = [];
  texts.forEach((cx) => {
    const g = groups[groups.length - 1];
    if (g && cx - g.last <= 4) { g.sum += cx; g.n++; g.last = cx; }
    else groups.push({ sum: cx, n: 1, last: cx });
  });
  if (!groups.length) return null;
  const tieDests = new Set();
  (Array.isArray(perf) ? perf : []).forEach((ev) => {
    if (ev && Array.isArray(ev.segments)) {
      ev.segments.forEach((s, i) => { if (i > 0 && s && s.note) tieDests.add(s.note); });
    }
  });
  const seen = new Set();
  const starts = [];
  (Array.isArray(notes) ? notes : []).forEach((n) => {
    if (!n || n.pause || tieDests.has(n)) return;
    const st = Number(n.start);
    if (!Number.isFinite(st) || st < 0) return;
    const key = Math.round(st * 1e6);
    if (seen.has(key)) return;
    seen.add(key);
    starts.push(st);
  });
  starts.sort((a, b) => a - b);
  if (!starts.length) return null;
  const cxOf = (g) => g.sum / g.n;
  let points;
  if (groups.length === starts.length) {
    points = starts.map((st, i) => ({ start: st, x: cxOf(groups[i]) }));
  } else {
    // Число цифр не совпало со стартами нот — равномерные точки по стартам
    // между крайними цифрами (курсор всё равно едет по нотам).
    const x0 = cxOf(groups[0]);
    const x1 = cxOf(groups[groups.length - 1]);
    points = starts.map((st) => ({ start: st, x: totalBeats > 0 ? x0 + (x1 - x0) * (st / totalBeats) : x0 }));
  }
  if (points[0].start > 0) points.unshift({ start: 0, x: points[0].x });
  // 0.1023: конечная точка в конце вставки — как у курсора Ленты, черта
  // докатывается до черты такта, а не замирает на последней цифре.
  if (totalBeats > 0) {
    const lastP = points[points.length - 1];
    if (lastP.start < totalBeats - 1e-9) {
      const prevP = points[points.length - 2] || { start: 0, x: lastP.x };
      const slope = lastP.start > prevP.start ? (lastP.x - prevP.x) / (lastP.start - prevP.start) : 0;
      const endX = Math.max(vb.x, Math.min(vb.x + vb.w, lastP.x + slope * (totalBeats - lastP.start)));
      points.push({ start: totalBeats, x: endX });
    }
  }
  const meta = {
    viewBox: vb,
    bars: [{ start: 0, end: Math.max(1 / 16, Number(totalBeats) || 0), x0: vb.x, x1: vb.x + vb.w }],
    points,
    visualBeats: Math.max(1 / 16, Number(totalBeats) || 0),
    beatOffset: 0,
    natural: false,
    strip: false,
  };
  card._tabTimeline = meta;
  card._tabEditorCursorSvg = svg;
  return meta;
}

function scheduleEditorTabCursor(ctx, section, sq, eventIdx, perf, unit, evStart, notes, totalBeats) {
  if (!ctx || !section || !sq) return;
  if (typeof timelineMode !== 'undefined' && timelineMode) return;
  if (typeof schedulePlaybackVisualAt !== 'function') return;
  const ei = Number.isInteger(eventIdx) ? eventIdx : 0;
  const card = document.querySelector(`.section-card .tab-insert[data-sec="${section.id}"][data-square="${sq.id}"][data-ei="${ei}"]`);
  if (!card || !card.isConnected) return;
  const spans = editorTabCursorSpans(card);
  if (!spans) return;
  const beats = Math.max(1 / 16, Number(totalBeats) || 1);
  const st = {
    card, bar: spans.bar, cursor: spans.cursor, ctx,
    evStart: Number(evStart) || 0,
    unit: Number(unit) > 0 ? Number(unit) : 0.5,
    totalBeats: beats, notes, perf,
  };
  editorTabCursorPending++;
  schedulePlaybackVisualAt(ctx, evStart, () => {
    editorTabCursorPending = Math.max(0, editorTabCursorPending - 1);
    if (editorTabCursorActive && editorTabCursorActive.card !== card) editorTabCursorHide(editorTabCursorActive.card);
    editorTabCursorActive = st;
    editorTabCursorPoints(card, notes, beats, perf);
    startEditorTabCursorLoop();
  });
}

function startEditorTabCursorLoop() {
  if (editorTabCursorRaf || typeof requestAnimationFrame !== 'function') return;
  editorTabCursorRaf = requestAnimationFrame(editorTabCursorStep);
}

function editorTabCursorStep() {
  editorTabCursorRaf = 0;
  if (!playbackState.isPlaying) { editorTabCursorActive = null; return; }
  const st = editorTabCursorActive;
  if (st && st.card && st.card.isConnected) {
    if (st.bar && !st.bar.isConnected) {
      const sp = editorTabCursorSpans(st.card);
      if (sp) { st.bar = sp.bar; st.cursor = sp.cursor; }
    }
    if (!st.card._tabTimeline || !Array.isArray(st.card._tabTimeline.points) || !st.card._tabTimeline.points.length) {
      editorTabCursorPoints(st.card, st.notes, st.totalBeats, st.perf);
    }
    const geo = typeof tabTimelineGeometry === 'function' ? tabTimelineGeometry(st.card) : null;
    if (geo && st.bar && st.cursor && st.bar.isConnected && st.cursor.isConnected) {
      const beat = Math.max(0, Math.min(st.totalBeats, (visualAudioContextTime(st.ctx) - st.evStart) / st.unit));
      const bar = geo.bars.find((b) => beat >= b.start - 1e-7 && beat < b.end - 1e-7) || geo.bars[geo.bars.length - 1];
      if (bar) {
        const left = Math.max(0, Math.min(geo.width, bar.left));
        const right = Math.max(left, Math.min(geo.width, bar.right));
        st.bar.style.left = left + 'px';
        st.bar.style.width = Math.max(0, right - left) + 'px';
        st.bar.style.top = Math.max(0, bar.top) + 'px';
        st.bar.style.bottom = (geo.height - bar.bottom) + 'px';
        st.bar.style.opacity = '1';
        const cx = Math.max(0, Math.min(geo.width, tabTimelineXAt(geo, beat)));
        st.cursor.style.left = cx + 'px';
        st.cursor.style.top = Math.max(0, bar.top) + 'px';
        st.cursor.style.bottom = (geo.height - bar.bottom) + 'px';
        st.cursor.style.opacity = '1';
      }
    }
    editorTabCursorRaf = requestAnimationFrame(editorTabCursorStep);
    return;
  }
  if (editorTabCursorPending > 0) editorTabCursorRaf = requestAnimationFrame(editorTabCursorStep);
}
"""
fn_start = "// 0.923 (B-137 волна 2, шаг 3): подсвечивать звучащие цифры только сменой\n"
fn_end = "\nfunction playTabNotesAt("
assert html.count(fn_start) == 1 and html.count(fn_end) == 1, "cursor block markers"
i0, i1 = html.index(fn_start), html.index(fn_end)
assert i0 < i1
html = html[:i0] + NEW_FN + html[i1:]

# 6) Версия парой.
rep("· ver 0.1022</span>", "· ver 0.1023</span>", "html version")
assert sw.count("'struchord-v1022'") == 1, "sw cache count"
sw = sw.replace("'struchord-v1022'", "'struchord-v1023'", 1)

HTML.write_text(html, encoding="utf-8")
SW.write_text(sw, encoding="utf-8")
print("patch-tab-cursor-1023: OK", HTML.stat().st_size, SW.stat().st_size)
