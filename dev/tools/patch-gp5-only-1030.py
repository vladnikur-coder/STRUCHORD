#!/usr/bin/env python3
"""0.1030 — экспорт в Guitar Pro: только GP5.

Жалоба владельца: «Все форматы кроме gp5 не открываются в настоящей
программе. Давай оставим только gp5, остальные форматы можно удалить,
чтобы не плодить неиспользуемый код. Только не сломай работающий
экспорт в gp5».

Удаляется (только наш экспортный код; GP5-писатель, импорт GP3–GP8,
MIDI и .struchord не трогаются):
- кнопки GP6 (.gpx) и GP7 (.gp) в диалоге «Экспорт песни» и их обработчики;
- gpExportRun (GP6) + window.gpExportBytes/exportGuitarPro;
- GP7-блок: buildGp7Export/gpExportRunGP7 + window.gpExportBytesGP7/
  gpExportGp7Bytes/exportGuitarPro7;
- gpExportBuildModel (модель GPIF для GP6/GP7), gpExportContainerFiles
  (BCFZ-контейнер GP6), gpExportEnsureWriter, gpExportPlanSections
  и gpExportPrepareStructure (только их вызывающие);
- GP_EXPORT_MISC_XML, gpExportLastBytes;
- inert-блок gpifWriterRuntime (писатель score.gpif) целиком.

Остаётся нетронутым: gpExportRunGP5/exportGuitarPro5/gpExportBytesGP5,
gpExportBuildModelGP5, gpExportEnsureGp5Writer, блок gp5WriterRuntime,
общие gpExportPrepareSong/gpExportSplitModel/gpExportBuildTabParts/
gpExportPlace, BCFZ-кодек (нужен импорту .gpx), MIDI и .struchord.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / 'STRUCHORD.html'
SW = ROOT / 'sw.js'

lines = HTML.read_text(encoding='utf-8').split('\n')


def find(sub, start=0):
    hits = [i for i in range(start, len(lines)) if sub in lines[i]]
    assert hits, f'marker not found: {sub!r}'
    return hits


def find1(sub, start=0):
    hits = find(sub, start)
    assert len(hits) == 1, f'marker not unique ({len(hits)}): {sub!r} -> {hits[:5]}'
    return hits[0]


ranges = []  # (start_idx, end_idx_exclusive, label)


def range_before(start_sub, end_sub, label):
    s = find1(start_sub)
    e = find1(end_sub, s + 1)
    assert s < e, label
    ranges.append((s, e, label))


range_before('  function gpExportEnsureWriter() {', '  function gpExportLoss(', 'gpExportEnsureWriter')
range_before('  function gpExportPlanSections(songData, report) {', '  function gpExportPlace(', 'gpExportPlanSections')
range_before('  function gpExportPrepareStructure(songData, parts, report) {', '  function gpExportSplitModel(', 'gpExportPrepareStructure')
range_before('  function gpExportBuildModel(songData, report) {', '  function gp5PlanSections(', 'gpExportBuildModel')
range_before('  function gpExportContainerFiles(model, writer, report) {', '  function gpExportEnsureGp5Writer() {', 'gpExportContainerFiles')
range_before('  function gpExportRun(songData) {', '  function gpExportRunGP5(songData) {', 'gpExportRunGP6')
range_before('  // Публичная точка сборки файла: отчёт плюс сами байты контейнера.',
             '  // ---------- Экспорт Guitar Pro 7 (.gp): ZIP STORE + Content/score.gpif (0.912) ----------',
             'gp6 window hooks')
range_before('  // ---------- Экспорт Guitar Pro 7 (.gp): ZIP STORE + Content/score.gpif (0.912) ----------',
             '// ---------- E4: Standard MIDI File format 1, локальный писатель ----------',
             'GP7 block')

# inert gpifWriterRuntime: от его <script> до первой закрывающей </script>.
s = find1('<script id="gpifWriterRuntime"')
e = next(i for i in range(s + 1, len(lines)) if '</script>' in lines[i])
ranges.append((s, e + 1, 'gpifWriterRuntime block'))

# Диалог форматов: кнопки GP6/GP7 (по одной строке) — ищем после открытия диалога.
dlg = find1('function gpExportShowFormatDialog()')
for sub in ["Guitar Pro 6 (.gpx)'", "Guitar Pro 7 (.gp)',"]:
    hits = [i for i in range(dlg, dlg + 60) if sub in lines[i] and 'gpExportFormatButton' in lines[i]]
    assert len(hits) == 1, f'dialog button {sub}: {hits}'
    ranges.append((hits[0], hits[0] + 1, 'dialog button ' + sub))

# Обработчики кнопок GP6/GP7 в диалоге (по 4 строки).
for sel, call in [('#gpExportGpBtn', 'window.exportGuitarPro();'), ('#gpExportGp7Btn', 'window.exportGuitarPro7();')]:
    hits = [i for i in range(dlg, dlg + 60) if sel in lines[i] and 'onclick' in lines[i]]
    assert len(hits) == 1, f'dialog onclick {sel}: {hits}'
    s = hits[0]
    assert call in lines[s + 2], f'{sel} call line mismatch: {lines[s + 2]!r}'
    ranges.append((s, s + 4, 'dialog onclick ' + sel))

# GP5-функции не должны попадать ни в один диапазон.
gp5i = find1('  function gpExportRunGP5(songData) {')
gp5b = find1('  function gpExportBuildModelGP5(songData, report) {')
gp5p = find1('  function gp5PlanSections(songData, report, model) {')
for (s, e, label) in ranges:
    assert not (s <= gp5i < e), f'GP5 runner inside deletion range: {label}'
    assert not (s <= gp5b < e), f'GP5 builder inside deletion range: {label}'
    assert not (s <= gp5p < e), f'GP5 helper gp5PlanSections inside deletion range: {label}'

for (s, e, label) in sorted(ranges, reverse=True):
    del lines[s:e]
    print(f'deleted {label}: lines {s + 1}..{e} ({e - s})')

text = '\n'.join(lines)


def rep(old, new, label):
    global text
    found = text.count(old)
    assert found == 1, f'{label}: expected 1 occurrence, found {found}'
    text = text.replace(old, new, 1)


rep(
    "  // ---------- ЭКСПОРТ В GUITAR PRO 6 (.gpx) — B-12.9.8 ----------\n"
    "  // Формат: BCFS/BCFZ-контейнер с score.gpif (см. dev/gpif-writer.js и\n"
    "  // dev/gpx-bcfz-runtime.js). Гитары и бас уезжают таб-дорожками, остальные\n"
    "  // партии — дорожками с абсолютной высотой нот, ударные — пер-дорожками.\n"
    "  // Всё, чего GPIF/GP6 не умеет, честно попадает в отчёт о потерях.\n"
    "  const GP_EXPORT_MAX_TRACKS = 32;\n"
    "  const GP_EXPORT_MISC_XML = '<?xml version=\"1.0\" encoding=\"UTF-8\"?>\\n<MISC>\\n\\t<TracksView>\\n\\t\\t<PreferredTrackCount>%COUNT%</PreferredTrackCount>\\n\\t</TracksView>\\n</MISC>\\n';\n"
    "\n"
    "  let gpExportLastBytes = null;\n",
    "  // ---------- ЭКСПОРТ В GUITAR PRO 5 (.gp5) — B-12.9.8 ----------\n"
    "  // Формат: настоящий бинарный .gp5 (встроенный писатель gp5WriterRuntime).\n"
    "  // Гитары и бас уезжают таб-дорожками, остальные партии — дорожками с\n"
    "  // абсолютной высотой нот, ударные — пер-дорожками. Всё, чего GP5 не\n"
    "  // умеет, честно попадает в отчёт о потерях.\n"
    "  // 0.1030: GP6 (.gpx) и GP7 (.gp) убраны — Guitar Pro их не открывает;\n"
    "  // экспорт в GP оставлен только в GP5.\n"
    "  const GP_EXPORT_MAX_TRACKS = 32;\n",
    'section header GP5 only',
)

rep(
    "//  2. GPX/GPIF: дорожка с instrument 'keys' и pitchRolls. Встроенный\n"
    "//     GPIF-писатель видит не-таб-партию и пишет НАСТОЯЩИЙ НОТНЫЙ СТАН:\n"
    "//     <Octave>/<Tone> с абсолютными высотами, GM-программа 0 (фортепиано).\n"
    "//  3. GP5: бинарный писатель заточен под струны, поэтому для него та же",
    "//  2. GP5: бинарный писатель заточен под струны, поэтому для него та же",
    'STAGE6 comment renumber',
)

rep("· ver 0.1029</span>", "· ver 0.1030</span>", 'html version')

sw = SW.read_text(encoding='utf-8')
assert sw.count("'struchord-v1029'") == 1, 'sw version'
sw = sw.replace("'struchord-v1029'", "'struchord-v1030'", 1)

HTML.write_text(text, encoding='utf-8')
SW.write_text(sw, encoding='utf-8')
print('patch-gp5-only-1030: OK', HTML.stat().st_size, SW.stat().st_size)
