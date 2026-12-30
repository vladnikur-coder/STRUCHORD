#!/usr/bin/env python3
"""0.1027: курсор редактора в паузах — по глифам пауз, как у Ленты.

Жалоба владельца на тестовой песне: если первый такт таба начинается
с паузы, курсор сразу встаёт на первую цифру и ждёт. Причина: в
editorTabCursorPoints при points[0].start > 0 добавлялась точка
{start: 0, x: первая цифра} — вся пауза черта стояла на цифре.
В Ленте такого нет: пейлоад печати строит точки по позициям битов
alphaTab, включая паузы (точка паузы — на её глифе).

Фикс внутри editorTabCursorPoints (геометрия/звук/Лента — без
изменений):
- глифы пауз печати (одиночный SMuFL-символ U+E000..U+F8FF в
  текстовом элементе) собираются центрами прямоугольников тем же
  приёмом, что цифры;
- паузы модели (pause-ноты, разрезанные по тактовым чертам
  payload.bars — печать режет паузу через черту) садятся на глифы
  по порядку, ТОЛЬКО при равном числе; иначе якоря не ставятся;
- нулевая доля без глифа (gap без pause-ноты) — экстраполяция назад
  от первых двух точек, зажатая между тактовой чертой начала и
  первой цифрой: черта едет, а не стоит.

Версия парой: HTML «ver 0.1027» + sw.js struchord-v1027.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / 'STRUCHORD.html'
SW = ROOT / 'sw.js'

html = HTML.read_text(encoding='utf-8')
sw = SW.read_text(encoding='utf-8')


def rep(old, new, label):
    global html
    n = html.count(old)
    assert n == 1, f'{label}: expected 1 occurrence, found {n}'
    html = html.replace(old, new, 1)
    print('ok:', label)


rep(
    "  const vb = { x: vbParts[0], y: vbParts[1], w: vbParts[2], h: vbParts[3] };\n"
    "  const texts = [];",
    "  const vb = { x: vbParts[0], y: vbParts[1], w: vbParts[2], h: vbParts[3] };\n"
    "  const texts = [];\n"
    "  const restGlyphs = [];",
    'rest glyphs collection declared',
)

rep(
    "  svg.querySelectorAll('text').forEach((el) => {\n"
    "    if (!tabThumbIsNoteText(el.textContent)) return;",
    "  svg.querySelectorAll('text').forEach((el) => {\n"
    "    // 0.1027: глиф паузы (SMuFL, одиночный символ U+E000..U+F8FF) —\n"
    "    // якорь сетки на своей паузе, как точка Ленты. Без него курсор\n"
    "    // в паузе в начале вставки стоял на первой цифре и «ждал».\n"
    "    const rawText = String(el.textContent || '').trim();\n"
    "    const isRestGlyph = rawText.length === 1 && rawText.codePointAt(0) >= 0xE000 && rawText.codePointAt(0) <= 0xF8FF;\n"
    "    if (!isRestGlyph && !tabThumbIsNoteText(el.textContent)) return;",
    'rest glyph detection in text scan',
)

rep(
    "    if (Number.isFinite(cx)) texts.push({ cx, paren: /^\\(.*\\)$/.test(String(el.textContent || '').trim()) });",
    "    if (Number.isFinite(cx)) {\n"
    "      if (isRestGlyph) restGlyphs.push(cx);\n"
    "      else texts.push({ cx, paren: /^\\(.*\\)$/.test(rawText) });\n"
    "    }",
    'rest glyph centers collected',
)

rep(
    "  if (points[0].start > 0) points.unshift({ start: 0, x: points[0].x });",
    "  // 0.1027: паузы — якоря по глифам печати (как точки Ленты).\n"
    "  // Глифы садятся на паузы модели по порядку; пауза через тактовую\n"
    "  // черту печать режет на две — ожидаемые старты режутся по чертам\n"
    "  // payload.bars. При несовпадении числа глифов и пауз якоря не\n"
    "  // ставим: лучше прежний ход, чем чужие точки.\n"
    "  if (restGlyphs.length) {\n"
    "    const barlineBeats = [...new Set((Array.isArray(card._tabEditorBars) ? card._tabEditorBars : [])\n"
    "      .map((b) => (b && Number.isFinite(Number(b.start)) ? Number(b.start) : NaN))\n"
    "      .filter((v) => Number.isFinite(v) && v > 0))].sort((a, b) => a - b);\n"
    "    const engraved = [];\n"
    "    (Array.isArray(notes) ? notes : []).forEach((n) => {\n"
    "      if (!n || !n.pause) return;\n"
    "      const st = Number(n.start);\n"
    "      const du = Number(n.dur);\n"
    "      if (!Number.isFinite(st) || st < 0) return;\n"
    "      engraved.push(st);\n"
    "      barlineBeats.forEach((b) => { if (b > st && b < st + (Number.isFinite(du) && du > 0 ? du : 1)) engraved.push(b); });\n"
    "    });\n"
    "    engraved.sort((a, b) => a - b);\n"
    "    if (engraved.length === restGlyphs.length) {\n"
    "      const glyphXs = [...restGlyphs].sort((a, b) => a - b);\n"
    "      engraved.forEach((st, i) => {\n"
    "        if (!points.some((p) => Math.abs(p.start - st) < 1e-9)) points.push({ start: st, x: glyphXs[i] });\n"
    "      });\n"
    "      points.sort((a, b) => a.start - b.start);\n"
    "    }\n"
    "  }\n"
    "  if (points[0].start > 0) {\n"
    "    // 0.1027: нулевая доля без глифа паузы (gap без pause-ноты) —\n"
    "    // экстраполяция назад от первых точек, зажатая между тактовой\n"
    "    // чертой начала и первой цифрой: черта едет, а не стоит на цифре.\n"
    "    const p0 = points[0];\n"
    "    const p1 = points[1];\n"
    "    const slope0 = p1 && p1.start > p0.start ? (p1.x - p0.x) / (p1.start - p0.start) : 0;\n"
    "    let startX = p0.x - slope0 * p0.start;\n"
    "    const bar0 = (Array.isArray(card._tabEditorBars) ? card._tabEditorBars : []).find((b) => b && Number(b.start) === 0 && Number.isFinite(Number(b.frac)));\n"
    "    const minX = bar0 ? vb.x + Math.max(0, Math.min(1, Number(bar0.frac))) * vb.w : vb.x;\n"
    "    startX = Math.max(minX, Math.min(p0.x, startX));\n"
    "    points.unshift({ start: 0, x: startX });\n"
    "  }",
    'pause anchors + beat-0 extrapolation',
)

rep("· ver 0.1026</span>", "· ver 0.1027</span>", "html version")

assert sw.count("'struchord-v1026'") == 1, 'sw version'
sw = sw.replace("'struchord-v1026'", "'struchord-v1027'", 1)
print('ok: sw version')

HTML.write_text(html, encoding='utf-8')
SW.write_text(sw, encoding='utf-8')
print("patch-tab-cursor-1027: OK", HTML.stat().st_size, SW.stat().st_size)
