#!/usr/bin/env python3
"""0.1024: курсор редактора в таб-ячейках — точность по цифрам и по тактам.

Жалоба владельца после 0.1023: «курсор расходится с цифрами, и чем дальше
по вставке, тем сильнее». Причины в коде:
- центры цифр считались через getCTM/getBBox: CTM даёт пиксели окна
  (с учётом масштаба и сдвига viewBox), а точки хранились в единицах
  viewBox — при масштабе картинки ≠1 ошибка росла по ходу вставки;
- при зуме сетки картинка растягивается с preserveAspectRatio="none"
  (tabThumbStretch), а tabTimelineGeometry считала общий (meet) scale —
  та же растущая ошибка;
- полоса курсора покрывала всю вставку одной полосой.

Правки (Ленту, звук и раскладку табов не трогаем):
1. editorTabCursorPoints: центр цифры — по экранным прямоугольникам
   текста и svg с пересчётом в единицы viewBox; getCTM/getBBox не
   используем (запасной путь по x-атрибуту — только когда прямоугольников
   нет, например скрытая карточка/jsdom).
2. tabTimelineGeometry: при preserveAspectRatio === 'none' независимые
   шкалы по осям без offX/offY. Ветки meet не касаются: у Ленты PAR
   всегда meet — поведение Ленты прежнее.
3. Полоса курсора — по текущему такту: meta.bars карточки строятся из
   настоящих тактовых черт печати (payload.bars, сохраняются на карточку
   в tabThumbApply), границы от черты до черты в единицах viewBox.

Версия парой: HTML «ver 0.1024» + sw.js struchord-v1024.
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


# 1) tabTimelineGeometry: ветка preserveAspectRatio="none".
rep(
    "  const mapX = (x) => baseX + offX + (x - parts[0]) * scale;\n"
    "  const mapY = (y) => baseY + offY + (y - parts[1]) * scale;",
    "  // 0.1024: при preserveAspectRatio=\"none\" (растяжение сетки под зум,\n"
    "  // tabThumbStretch) картинка тянется по осям независимо — общий scale\n"
    "  // из meet уводил курсор от цифр тем сильнее, чем дальше по вставке.\n"
    "  // Ветки meet не касаются: у Ленты PAR всегда meet.\n"
    "  const parNone = String(par).trim() === 'none';\n"
    "  const mapX = (x) => parNone\n"
    "    ? baseX + (x - parts[0]) * (cw / parts[2])\n"
    "    : baseX + offX + (x - parts[0]) * scale;\n"
    "  const mapY = (y) => parNone\n"
    "    ? baseY + (y - parts[1]) * (ch / parts[3])\n"
    "    : baseY + offY + (y - parts[1]) * scale;",
    "geometry PAR none",
)

# 2) tabThumbApply: тактовые черты печати — на карточку сетки.
rep(
    "  if (tlCell && payload.timeline) {\n"
    "    tlCell._tabTimeline = payload.timeline;\n"
    "    tlCell.dataset.tabVisualBeats = String(payload.timeline.visualBeats || '');\n"
    "    tlCell.dataset.tabBeatOffset = String(payload.timeline.beatOffset || 0);\n"
    "  }",
    "  if (tlCell && payload.timeline) {\n"
    "    tlCell._tabTimeline = payload.timeline;\n"
    "    tlCell.dataset.tabVisualBeats = String(payload.timeline.visualBeats || '');\n"
    "    tlCell.dataset.tabBeatOffset = String(payload.timeline.beatOffset || 0);\n"
    "  }\n"
    "  // 0.1024: тактовые черты картинки ({start, frac} пейлоада) — карточке\n"
    "  // сетки: курсор редактора подсвечивает текущий такт от черты до черты.\n"
    "  if (card && Array.isArray(payload.bars) && payload.bars.length) {\n"
    "    card._tabEditorBars = payload.bars;\n"
    "  }",
    "apply store editor bars",
)

# 3) editorTabCursorPoints: центры по экранным прямоугольникам.
rep(
    "  if (card._tabEditorCursorSvg === svg && card._tabTimeline\n"
    "    && Array.isArray(card._tabTimeline.points) && card._tabTimeline.points.length) {\n"
    "    return card._tabTimeline;\n"
    "  }",
    "  if (card._tabEditorCursorSvg === svg && card._tabTimeline\n"
    "    && Array.isArray(card._tabTimeline.points) && card._tabTimeline.points.length\n"
    "    && (!card._tabEditorBars || card._tabTimeline._editorBarsRef === card._tabEditorBars)) {\n"
    "    return card._tabTimeline;\n"
    "  }",
    "points cache bars ref",
)
rep(
    "  const texts = [];\n"
    "  svg.querySelectorAll('text').forEach((el) => {\n"
    "    if (!tabThumbIsNoteText(el.textContent)) return;\n"
    "    let cx = NaN;\n"
    "    try {\n"
    "      const box = el.getBBox && el.getBBox();\n"
    "      if (box && box.width > 0) {\n"
    "        const lx = box.x + box.width / 2;\n"
    "        const ly = box.y + box.height / 2;\n"
    "        let mtx = null;\n"
    "        try { mtx = el.getCTM && el.getCTM(); } catch (_) {}\n"
    "        // 0.1022: центр из getCTM отсчитывается от левого края viewBox —\n"
    "        // прибавляем vb.x, чтобы точка была в координатах viewBox.\n"
    "        if (mtx) cx = mtx.a * lx + mtx.c * ly + mtx.e + vb.x;\n"
    "        else if (typeof tabThumbSvgPlacementCx === 'function') cx = tabThumbSvgPlacementCx(el, lx);\n"
    "        else cx = lx;\n"
    "      }\n"
    "    } catch (_) {}",
    "  const texts = [];\n"
    "  // 0.1024: центр цифры — по экранным прямоугольникам текста и картинки,\n"
    "  // пересчитанный в единицы viewBox: одинаково во всех браузерах и при\n"
    "  // любом растяжении. getCTM/getBBox не используем — их шкала расходилась\n"
    "  // с геометрией курсора тем сильнее, чем дальше по вставке.\n"
    "  let svgRect = null;\n"
    "  try { svgRect = svg.getBoundingClientRect ? svg.getBoundingClientRect() : null; } catch (_) {}\n"
    "  svg.querySelectorAll('text').forEach((el) => {\n"
    "    if (!tabThumbIsNoteText(el.textContent)) return;\n"
    "    let cx = NaN;\n"
    "    try {\n"
    "      const r = el.getBoundingClientRect && el.getBoundingClientRect();\n"
    "      if (r && svgRect && svgRect.width > 0 && r.width > 0) {\n"
    "        cx = vb.x + ((r.left + r.width / 2 - svgRect.left) / svgRect.width) * vb.w;\n"
    "      }\n"
    "    } catch (_) {}",
    "points rect centers",
)

# 4) meta.bars: настоящие тактовые черты из payload.bars карточки.
rep(
    "  const meta = {\n"
    "    viewBox: vb,\n"
    "    bars: [{ start: 0, end: Math.max(1 / 16, Number(totalBeats) || 0), x0: vb.x, x1: vb.x + vb.w }],\n"
    "    points,\n"
    "    visualBeats: Math.max(1 / 16, Number(totalBeats) || 0),\n"
    "    beatOffset: 0,\n"
    "    natural: false,\n"
    "    strip: false,\n"
    "  };",
    "  // 0.1024: полоса курсора — по текущему такту. Границы — настоящие\n"
    "  // тактовые черты печати: payload.bars ({start в долях вставки,\n"
    "  // frac по spanB картинки}) → x в единицах viewBox; соседние черты\n"
    "  // (ремap пейлоада даёт концы тактов) схлопываются в границы.\n"
    "  const clampBeat = (v) => Math.max(0, Math.min(totalBeats, v));\n"
    "  const clampX = (v) => Math.max(vb.x, Math.min(vb.x + vb.w, v));\n"
    "  const bounds = new Map();\n"
    "  (Array.isArray(card._tabEditorBars) ? card._tabEditorBars : []).forEach((b) => {\n"
    "    if (!b || !Number.isFinite(b.start) || !Number.isFinite(b.frac)) return;\n"
    "    const st = Math.round(Number(b.start) * 1e6) / 1e6;\n"
    "    if (st < -1e-9 || st > totalBeats + 1e-9 || bounds.has(st)) return;\n"
    "    bounds.set(st, vb.x + Math.max(0, Math.min(1, Number(b.frac))) * vb.w);\n"
    "  });\n"
    "  let bars = [];\n"
    "  if (bounds.size) {\n"
    "    const starts = [...bounds.keys()].sort((a, b) => a - b);\n"
    "    if (starts[0] > 0) {\n"
    "      bars.push({ start: 0, end: clampBeat(starts[0]), x0: vb.x, x1: clampX(bounds.get(starts[0])) });\n"
    "    }\n"
    "    starts.forEach((st, i) => {\n"
    "      const endBeat = i + 1 < starts.length ? starts[i + 1] : totalBeats;\n"
    "      const endX = i + 1 < starts.length ? bounds.get(starts[i + 1]) : vb.x + vb.w;\n"
    "      bars.push({ start: clampBeat(st), end: clampBeat(endBeat), x0: clampX(bounds.get(st)), x1: clampX(endX) });\n"
    "    });\n"
    "    bars = bars.filter((b) => b.end > b.start);\n"
    "  }\n"
    "  if (!bars.length) {\n"
    "    bars = [{ start: 0, end: Math.max(1 / 16, Number(totalBeats) || 0), x0: vb.x, x1: vb.x + vb.w }];\n"
    "  }\n"
    "  const meta = {\n"
    "    viewBox: vb,\n"
    "    bars,\n"
    "    points,\n"
    "    visualBeats: Math.max(1 / 16, Number(totalBeats) || 0),\n"
    "    beatOffset: 0,\n"
    "    natural: false,\n"
    "    strip: false,\n"
    "    _editorBarsRef: card._tabEditorBars || null,\n"
    "  };",
    "meta bars per takt",
)

# 5) Версия парой.
rep("· ver 0.1023</span>", "· ver 0.1024</span>", "html version")
assert sw.count("'struchord-v1023'") == 1, "sw cache count"
sw = sw.replace("'struchord-v1023'", "'struchord-v1024'", 1)

HTML.write_text(html, encoding="utf-8")
SW.write_text(sw, encoding="utf-8")
print("patch-tab-cursor-1024: OK", HTML.stat().st_size, SW.stat().st_size)
