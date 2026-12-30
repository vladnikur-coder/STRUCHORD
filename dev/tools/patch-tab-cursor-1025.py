#!/usr/bin/env python3
"""0.1025: курсор редактора на цепочках связок через тактовую черту.

Причина (песня «Зима»): цепочка tie 2->3->4 через черту такта печатается
alphaTab последней нотой-назначением В СКОБКАХ — «(7)» на тактовой
черте. editorTabCursorPoints считал такую группу стартом звучания:
groups = starts + 1, пара «группы==старты» не сходилась, курсор уходил
в равномерный запасной ход и расходился с цифрами тем сильнее, чем
дальше по вставке (repro14 E: 22.97 px при критерии <=3 px).

Фикс внутри editorTabCursorPoints (Лента, звук, раскладка — не тронуты):
- у каждой цифры запоминается скобочность («(7)»);
- группа из одних скобочных цифр — не старт звучания, а якорь
  временной сетки на своей ноте-назначении (старты на тактовых
  чертах из payload.bars); старты звучания садятся на обычные
  группы по порядку;
- смешанная группа (аккорд на черте: обычная + скобочная цифра) —
  обычная: старт звучания уже есть в ней.

Версия парой: HTML «ver 0.1025» + sw.js struchord-v1025.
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
    "    if (Number.isFinite(cx)) texts.push(cx);",
    "    if (Number.isFinite(cx)) texts.push({ cx, paren: /^\\(.*\\)$/.test(String(el.textContent || '').trim()) });",
    'paren flag on digit texts',
)

rep(
    "  texts.sort((a, b) => a - b);\n"
    "  const groups = [];\n"
    "  texts.forEach((cx) => {\n"
    "    const g = groups[groups.length - 1];\n"
    "    if (g && cx - g.last <= 4) { g.sum += cx; g.n++; g.last = cx; }\n"
    "    else groups.push({ sum: cx, n: 1, last: cx });\n"
    "  });",
    "  texts.sort((a, b) => a.cx - b.cx);\n"
    "  const groups = [];\n"
    "  texts.forEach((t) => {\n"
    "    const g = groups[groups.length - 1];\n"
    "    if (g && t.cx - g.last <= 4) { g.sum += t.cx; g.n++; g.last = t.cx; g.plain = g.plain || !t.paren; }\n"
    "    else groups.push({ sum: t.cx, n: 1, last: t.cx, plain: !t.paren });\n"
    "  });",
    'groups track plain (non-paren) digits',
)

rep(
    "  const cxOf = (g) => g.sum / g.n;\n"
    "  let points;\n"
    "  if (groups.length === starts.length) {\n"
    "    points = starts.map((st, i) => ({ start: st, x: cxOf(groups[i]) }));\n"
    "  } else {",
    "  const cxOf = (g) => g.sum / g.n;\n"
    "  let points;\n"
    "  // 0.1025: цепочка связок через тактовую черту печатается последней\n"
    "  // нотой-назначением в скобках — «(7)». Группа из одних скобочных\n"
    "  // цифр — не старт звучания (он уже исключён по tieDests), а якорь\n"
    "  // временной сетки на своей ноте-назначении. Раньше такая группа\n"
    "  // ломала пару «группы==старты», курсор уходил в равномерный ход\n"
    "  // и расходился с цифрами по ходу вставки (песня «Зима»).\n"
    "  const plainGroups = groups.filter((g) => g.plain);\n"
    "  const parenGroups = groups.filter((g) => !g.plain);\n"
    "  if (plainGroups.length === starts.length) {\n"
    "    points = starts.map((st, i) => ({ start: st, x: cxOf(plainGroups[i]) }));\n"
    "    if (parenGroups.length) {\n"
    "      const destStarts = [...new Set([...tieDests].map((n) => Number(n.start)).filter((v) => Number.isFinite(v) && v >= 0))].sort((a, b) => a - b);\n"
    "      const barStarts = new Set((Array.isArray(card._tabEditorBars) ? card._tabEditorBars : []).map((b) => (b && Number.isFinite(Number(b.start)) ? Math.round(Number(b.start) * 1e6) : NaN)));\n"
    "      const locked = destStarts.length === parenGroups.length\n"
    "        ? destStarts\n"
    "        : destStarts.filter((st) => barStarts.has(Math.round(st * 1e6)));\n"
    "      if (locked.length === parenGroups.length) {\n"
    "        locked.forEach((st, i) => {\n"
    "          if (!points.some((p) => Math.abs(p.start - st) < 1e-9)) points.push({ start: st, x: cxOf(parenGroups[i]) });\n"
    "        });\n"
    "        points.sort((a, b) => a.start - b.start);\n"
    "      }\n"
    "    }\n"
    "  } else if (groups.length === starts.length) {\n"
    "    points = starts.map((st, i) => ({ start: st, x: cxOf(groups[i]) }));\n"
    "  } else {",
    'paren groups are anchors, sounding starts map to plain groups',
)

rep("· ver 0.1024</span>", "· ver 0.1025</span>", "html version")

assert sw.count("'struchord-v1024'") == 1, 'sw version'
sw = sw.replace("'struchord-v1024'", "'struchord-v1025'", 1)
print('ok: sw version')

HTML.write_text(html, encoding='utf-8')
SW.write_text(sw, encoding='utf-8')
print("patch-tab-cursor-1025: OK", HTML.stat().st_size, SW.stat().st_size)
