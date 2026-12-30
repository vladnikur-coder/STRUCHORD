#!/usr/bin/env python3
"""0.1026: курсор редактора — позиционный, как бегунок Ленты (песня «Зима»).

Причина отсутствия курсора на «Зиме»: в файле песни главная дорожка
сохранена в mute (песня под backing-трек), поэтому
StruChordBackingTrack.mainTrackAllowed() == false и
scheduleNextEvent вообще не вызывал playTabNotesAt для таб-события
(btSoloBlocksMain). Курсор редактора жил в конце звукового пути
playTabNotesAt — событие не доходило, курсора не было. Бегунок Ленты
при этом работал: он позиционный и от звука не зависит.

Фикс (Ленту, звук и раскладку не трогаем):
- планирование курсора вынесено из playTabNotesAt в
  scheduleTabEventEditorCursor, вызываемый из scheduleNextEvent для
  КАЖДОГО таб-события — звучит оно или заглушено микшером. Звук
  по-прежнему гейтится btSoloBlocksMain в playTabNotesAt.
- clearEditorTabCursorState по старту события — только для не-таб
  событий (раньше также для заглушённых таб-событий: теперь им
  положен позиционный курсор, гасить нечего).
- Точки временной сетки прежние (rect-центры 0.1024 + скобочные
  якоря 0.1025): пейлоад печати для карточек сетки timeline не
  строит (timeline=null, он только для клеток Ленты) — на реальной
  «Зиме» сетка из картинки верна (24 точки с якорем на 12-й доле).

Версия парой: HTML «ver 0.1026» + sw.js struchord-v1026.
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


HELPER = (
    "function scheduleTabEventEditorCursor(ctx, sq, evStart, bpm, ts, section, inlineEv, eventIdx) {\n"
    "  // 0.1026: курсор таб-карточки сетки — позиционный, как бегунок Ленты:\n"
    "  // планируется для каждого таб-события независимо от звука. Раньше он\n"
    "  // жил в конце playTabNotesAt, и когда микшер/backing-соло глушили\n"
    "  // главную дорожку (btSoloBlocksMain), событие не вызывало\n"
    "  // playTabNotesAt вовсе — курсора на песне не было (напр. «Зима» с\n"
    "  // mute главной дорожки в файле). Звук по-прежнему гейтится в\n"
    "  // scheduleNextEvent; здесь — только визуал по тем же моментам.\n"
    "  if (!ctx || !sq || !section) return;\n"
    "  const parentTs = section.timeSig || ts || globalTimeSig;\n"
    "  const secondsPerUnit = getGridUnitDurationSeconds(bpm, parentTs);\n"
    "  const isInline = isInlineTabEvent(inlineEv) && sq.type !== 'tab';\n"
    "  const totalBeats = isInline ? Math.max(1 / 16, Number(inlineEv.span) || 1) : getTabInsertBeats(sq, parentTs);\n"
    "  const rawNotes = isInline ? (inlineEv.tabNotes || []) : sq.notes;\n"
    "  const domain = tabInsertDomainFrom(isInline ? inlineEv : sq);\n"
    "  const notes = tabInsertCleanNotes(rawNotes, totalBeats, parentTs, domain);\n"
    "  const perf = tabTechPerformance(notes, totalBeats);\n"
    "  scheduleEditorTabCursor(ctx, section, sq, eventIdx, perf, secondsPerUnit, evStart, notes, totalBeats);\n"
    "}\n"
    "\n"
)

OPENER = "function playTabNotesAt(sq, evStart, bpm, ts, section, inlineEv, eventIdx, trackId) {"
rep(OPENER, HELPER + OPENER, 'scheduleTabEventEditorCursor helper before playTabNotesAt')

rep(
    "  // 0.1023: курсор таб-карточки сетки (в Ленте свой бегунок) — те же моменты.\n"
    "  scheduleEditorTabCursor(ctx, section, sq, eventIdx, sounded, secondsPerUnit, evStart, notes, totalBeats);",
    "  // 0.1026: курсор таб-карточки сетки планирует scheduleNextEvent\n"
    "  // через scheduleTabEventEditorCursor — позиционно, как бегунок\n"
    "  // Ленты, в т.ч. когда событие заглушено микшером и сюда не доходит.",
    'cursor scheduling leaves sound path',
)

rep(
    "  if (next.event.isTab && !btSoloBlocksMain) playTabNotesAt(next.square, evStart, bpm, ts, next.section, next.event, next.eventIndex, next.event.trackId != null ? next.event.trackId : ((next.square && next.square.trackId != null) ? next.square.trackId : null));\n"
    "  // 0.1023: событие не таб (или таб заблокирован дорожкой) — курсор редактора\n"
    "  // предыдущей таб-ячейки гаснет в момент этого события.\n"
    "  if (!next.event.isTab || btSoloBlocksMain) {\n"
    "    schedulePlaybackVisualAt(ctx, evStart, () => clearEditorTabCursorState());\n"
    "  }",
    "  if (next.event.isTab && !btSoloBlocksMain) playTabNotesAt(next.square, evStart, bpm, ts, next.section, next.event, next.eventIndex, next.event.trackId != null ? next.event.trackId : ((next.square && next.square.trackId != null) ? next.square.trackId : null));\n"
    "  // 0.1026: курсор редактора идёт по позиции события, а не по звуку:\n"
    "  // заглушенное микшером таб-событие тоже получает курсор (как бегунок\n"
    "  // Ленты), звук при этом по-прежнему гейтится btSoloBlocksMain выше.\n"
    "  if (next.event.isTab) scheduleTabEventEditorCursor(ctx, next.square, evStart, bpm, ts, next.section, next.event, next.eventIndex);\n"
    "  // 0.1023: событие не таб — курсор редактора предыдущей таб-ячейки\n"
    "  // гаснет в момент этого события.\n"
    "  if (!next.event.isTab) {\n"
    "    schedulePlaybackVisualAt(ctx, evStart, () => clearEditorTabCursorState());\n"
    "  }",
    'positional cursor scheduling in scheduleNextEvent',
)

rep("· ver 0.1025</span>", "· ver 0.1026</span>", "html version")

assert sw.count("'struchord-v1025'") == 1, 'sw version'
sw = sw.replace("'struchord-v1025'", "'struchord-v1026'", 1)
print('ok: sw version')

HTML.write_text(html, encoding='utf-8')
SW.write_text(sw, encoding='utf-8')
print("patch-tab-cursor-1026: OK", HTML.stat().st_size, SW.stat().st_size)
