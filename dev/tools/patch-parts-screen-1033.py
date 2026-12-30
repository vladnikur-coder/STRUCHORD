#!/usr/bin/env python3
"""0.1033: ликвидация экрана «Партии» (вариант A из dev/audits/b12-parts-system-audit.md).

Удаляет ТОЛЬКО экран: кнопку #btnPartsToggle, HTML #partsMode, CSS экрана и
298 экранных функций блока B-12 (гранях по скобкам; список — замыкание графа
вызовов: всё, до чего не дотягиваются живые корни вне блока). Модель
(songParts, импорт GP/MIDI, звук schedulePartsForEvent, экспортные хелперы
модели, accomp-ядро, капо) НЕ трогается. Внешние вызовы удалённого чинются
точечными заменами (подсветка и Esc экрана, setSongView без ветки 'parts').

Предохранители: каждый якорь уникален, диапазоны не пересекаются, после
патча проверяем отсутствие удалённых имён в коде и наличие ключевых функций.
Запуск — на чистом HEAD 0.1032 (повторно на пропатченном НЕ запускать).
"""
import re, sys

P = 'STRUCHORD.html'
src = open(P, encoding='utf-8').read()
lines = src.split('\n')
assert src.count('ver 0.1032') == 1, 'маркер версии 0.1032 не уникален — файл уже патчен?'

WIN = (77000, 87500)  # окно блока B-12 (1-based, только для поиска якорей)

def func_end(start):
    # start line index (1-based). Scan chars from there.
    i=start-1
    # find offset of line start
    pos=sum(len(lines[k])+1 for k in range(i))
    text=src
    n=len(text)
    # skip to first { 
    while pos<n and text[pos]!='{': pos+=1
    depth=0; stack=[]  # stack entries: 'tpl' or ('expr',depth_at_entry)
    mode='normal'
    last_sig=''  # last significant char
    last_word=''
    while pos<n:
        c=text[pos]
        if mode=='normal':
            if c=='/' and pos+1<n and text[pos+1]=='/': mode='lc'; pos+=2; continue
            if c=='/' and pos+1<n and text[pos+1]=='*': mode='bc'; pos+=2; continue
            if c=="'": mode='sq'; pos+=1; continue
            if c=='"': mode='dq'; pos+=1; continue
            if c=='`': mode='tpl'; stack.append('tpl'); pos+=1; continue
            if c=='/' and (last_sig in '(,=:[!&|?;{}+-*%<>^~' or last_word in ('return','typeof','case','in','of','new','delete','void','instanceof') or last_sig==''):
                # regex literal
                pos+=1; incl=False
                while pos<n:
                    ch=text[pos]
                    if ch=='\\': pos+=2; continue
                    if ch=='[': incl=True
                    elif ch==']': incl=False
                    elif ch=='/' and not incl: pos+=1; break
                    elif ch=='\n': break
                    pos+=1
                while pos<n and (text[pos].isalpha()): pos+=1
                last_sig='/'; last_word=''; continue
            if c=='{':
                depth+=1; last_sig='{'; last_word=''; pos+=1; continue
            if c=='}':
                depth-=1; last_sig='}'; last_word=''; pos+=1
                if stack and isinstance(stack[-1],tuple) and stack[-1][1]==depth+1:
                    stack.pop(); mode='tpl'; continue
                if depth==0 and not any(isinstance(s,tuple) for s in stack):
                    return text.count('\n',0,pos)+1
                continue
            if c.isalnum() or c in '_$':
                j=pos
                while j<n and (text[j].isalnum() or text[j] in '_$'): j+=1
                last_word=text[pos:j]; last_sig=text[j-1]; pos=j; continue
            if not c.isspace(): last_sig=c; last_word=''
            pos+=1; continue
        elif mode=='lc':
            if c=='\n': mode='normal'
            pos+=1; continue
        elif mode=='bc':
            if c=='*' and pos+1<n and text[pos+1]=='/': mode='normal'; pos+=2; continue
            pos+=1; continue
        elif mode=='sq':
            if c=='\\': pos+=2; continue
            if c=="'": mode='normal'; last_sig="'"; last_word=''
            pos+=1; continue
        elif mode=='dq':
            if c=='\\': pos+=2; continue
            if c=='"': mode='normal'; last_sig='"'; last_word=''
            pos+=1; continue
        elif mode=='tpl':
            if c=='\\': pos+=2; continue
            if c=='`':
                if stack and stack[-1]=='tpl': stack.pop()
                mode='normal'; last_sig='`'; last_word=''; pos+=1; continue
            if c=='$' and pos+1<n and text[pos+1]=='{':
                depth+=1; stack.append(('expr',depth)); mode='normal'; last_sig='{'; last_word=''; pos+=2; continue
            pos+=1; continue
    return None


def decl_end(s):
    """Конец объявления (1-based строка) по балансу скобок вне строк/комментариев."""
    depth = 0
    in_str = None
    in_block_comment = False
    for j in range(s - 1, len(lines)):
        t = lines[j]
        i = 0
        semi = False
        while i < len(t):
            c = t[i]
            if in_block_comment:
                if c == '*' and i + 1 < len(t) and t[i + 1] == '/':
                    in_block_comment = False; i += 2; continue
                i += 1; continue
            if in_str:
                if c == '\\':
                    i += 2; continue
                if c == in_str:
                    in_str = None
                i += 1; continue
            if c == '/' and i + 1 < len(t) and t[i + 1] == '/':
                break
            if c == '/' and i + 1 < len(t) and t[i + 1] == '*':
                in_block_comment = True; i += 2; continue
            if c in ('"', "'", '`'):
                in_str = c; i += 1; continue
            if c in '([{':
                depth += 1
            elif c in ')]}':
                depth -= 1
            elif c == ';' and depth == 0:
                semi = True
            i += 1
        if semi:
            return j + 1
    raise AssertionError(f'decl_end не найден для строки {s}')

def find_in_window(pred, label):
    hits = [i for i in range(WIN[0] - 1, WIN[1]) if pred(lines[i])]
    assert len(hits) == 1, f'{label}: найдено {len(hits)} (окно блока)'
    return hits[0] + 1  # 1-based

DELETE_FNS = ['accompAtChordMarks', 'accompCellAt', 'accompCommitCell', 'accompInputFret', 'accompMoveCursorNote', 'accompNotesMatchComputed', 'accompWorkNotes', 'addPartTrack', 'adoptPartsInputFromCursor', 'applyFirstPaletteMatch', 'applyPaletteCommand', 'applyPartCapo', 'applyPartStrings', 'applyPartsHarm', 'applyPartsInputToCursorNote', 'beginPartsDrag', 'bindPartsAtFollowUi', 'bindPartsPaletteSearch', 'buildPartContinuousScore', 'buildPartNotationScore', 'buildPartStaffScoreSvg', 'buildPartSystem', 'buildPartTabScoreSvg', 'buildPartTabSvg', 'buildPartsAlphaScore', 'buildPartsCursorRect', 'buildPartsScoreCursor', 'clearPartsNoteRange', 'clearPartsPlaybackHighlight', 'clonePartTrack', 'closePartTuningDialog', 'closePartsBendEditor', 'closePartsCapoDialog', 'closePartsEq', 'closePartsHarmEditor', 'closePartsSoundEditor', 'commitPartsBend', 'copyAllPartsNotes', 'copyPartsBars', 'copyPartsNotes', 'createPartFromEmptyState', 'deletePartNote', 'deletePartsBarsNotes', 'deletePartsNotes', 'drawPartsBendGrid', 'enableFirstPartTrack', 'ensurePartsBendHandlers', 'ensurePartsCapoHandlers', 'ensurePartsCapoInTuning', 'ensurePartsGlobalView', 'ensurePartsHarmHandlers', 'ensurePartsInspectors', 'ensurePartsPalette', 'ensurePartsPaletteFont', 'ensurePartsSoundHandlers', 'ensurePartsTrackBar', 'ensurePartsTuningHandlers', 'extendPartsNoteRange', 'filterPartsPalette', 'gvChannelRow', 'gvCloseMenu', 'gvDeleteBar', 'gvInsertBar', 'gvInsertSectionAfter', 'gvOpenChordsAt', 'gvOpenMenu', 'gvSelectBars', 'gvSetCursorAt', 'gvSetCursorSilent', 'gvShiftRolls', 'gvSplitSection', 'handlePartsKeydown', 'indexAfterRemoval', 'inputPartDrumPitch', 'inputPartFret', 'inputPartPitchFromFret', 'inputPartPitchNote', 'inputPartStaffNote', 'inputPartStaffStringDigit', 'insertPartBeat', 'instRoleLine', 'isPartChannel', 'mixChannelIds', 'mixChannelLabel', 'mixChannelModel', 'mixChannelValue', 'mixWriteValue', 'movePartTrack', 'movePartsCursorBarStart', 'movePartsCursorEdge', 'movePartsCursorLastBar', 'movePartsCursorSection', 'movePartsCursorStep', 'movePartsCursorString', 'movePartsCursorSystem', 'movePartsPendingPitchDiatonic', 'movePartsPendingPitchSemitone', 'moveSelectedPartNote', 'nextPartId', 'onPartScorePointerDown', 'onPartTabPointerDown', 'onPartsBendDblClick', 'onPartsBendPointerDown', 'onPartsBendPointerMove', 'onPartsBendPointerUp', 'openPartTuningDialog', 'openPartsBendEditor', 'openPartsEq', 'openPartsHarmEditor', 'openPartsTuning', 'partActiveNoteAt', 'partApplyToneToNote', 'partAutoFingeringPosition', 'partBaseStringCount', 'partChipWidth', 'partCursorGrid', 'partCursorNote', 'partCursorState', 'partCursorStepUnits', 'partEnsureActiveRoll', 'partEnsurePitchRoll', 'partEnsureRoll', 'partFretPitch', 'partInputUnits', 'partMarkLayout', 'partNaturalHarmNote', 'partNotationKey', 'partNotationSystemLayout', 'partNotationViewLabel', 'partNoteAt', 'partNoteChoices', 'partNoteLine', 'partNoteMarks', 'partNotePaths', 'partNoteTone', 'partPalmMuteSpans', 'partPitchChipLabel', 'partPitchInputLine', 'partPitchLabel', 'partRoundUnits', 'partSameTone', 'partScoreAvailableWidth', 'partScoreBarFromCell', 'partScoreBars', 'partScoreBendValueAt', 'partScoreChordEvents', 'partScoreClefForNote', 'partScoreDecorationWidth', 'partScoreDiatonicStep', 'partScoreDrawBend', 'partScoreDrawClef', 'partScoreDrawKeySignature', 'partScoreDrawLedger', 'partScoreDrawLyrics', 'partScoreDrawRepeatAndVolta', 'partScoreDrawRest', 'partScoreDrawRests', 'partScoreDrawStaffEffects', 'partScoreDrawStaffLines', 'partScoreDrawTimeSignature', 'partScoreKeySigSpelling', 'partScoreKeySignature', 'partScoreLyricsForSection', 'partScoreLyricsInBar', 'partScoreLyricsLayout', 'partScoreMeasureContentWidth', 'partScoreNotationFor', 'partScoreNotePitch', 'partScoreNotesInBar', 'partScorePitchAtStaffY', 'partScorePointerPoint', 'partScoreRestPieces', 'partScoreSingleClef', 'partScoreSpelling', 'partScoreSpellingLabel', 'partScoreStaffGeometry', 'partScoreStaffY', 'partScoreSvg', 'partScoreSvgText', 'partScoreUnitAtPoint', 'partScoreUsesGrandStaff', 'partScoreXAt', 'partSelectedVoice', 'partSelectionNote', 'partSoundMarks', 'partStringsMatchPreset', 'partStructureLayout', 'partSystemIndex', 'partSystems', 'partTabLineGap', 'partTuningName', 'partUnplayableNotes', 'partValueLabel', 'partVisibleList', 'partVoiceColorHex', 'partsApplyAutomation', 'partsApplyBarSymbol', 'partsAtDuration', 'partsAtKeyFifths', 'partsAtPlaceCursorBox', 'partsAtPlaybackCursor', 'partsAtScrollHostTo', 'partsBendNote', 'partsBendOpen', 'partsBendPointFromEvent', 'partsCursorBlock', 'partsCursorSegment', 'partsCursorSquare', 'partsGoToPrompt', 'partsGvBarHasNotes', 'partsGvBars', 'partsGvCursorBar', 'partsGvPlaybackCursor', 'partsHarmNote', 'partsHarmOpen', 'partsInputEnabled', 'partsInsertLyricAtCursor', 'partsNoteFromScoreTarget', 'partsPasteClonesInto', 'partsPlayFromStart', 'partsRangeNotes', 'partsRealCursorNote', 'partsSnapOnset', 'partsSoundAdd', 'partsSoundClear', 'partsSoundOpen', 'partsSoundPlace', 'partsSoundPointPosition', 'partsSoundPointsSorted', 'partsSoundRemove', 'partsSoundSection', 'partsSoundSectionLabel', 'pastePartsBars', 'pastePartsNotes', 'pitchModeDefaultLine', 'placePartsCursorAtNewSection', 'positionPartsAtCursor', 'previewPartNote', 'previewPartPitchNote', 'prunePartNotes', 'ptGvSectionColor', 'reassignPartNoteVoice', 'removePartTrack', 'renamePartTrack', 'renderPartTuningDialog', 'renderPartsAlphaTab', 'renderPartsCapoDialog', 'renderPartsGlobalView', 'renderPartsMixer', 'renderPartsScreen', 'renderPartsSounds', 'renderPartsTracks', 'schedulePartsAlphaRender', 'scrollPartsCursorIntoView', 'selectAdjacentPartTrack', 'selectAllPartsNotes', 'selectAllPartsTrack', 'selectPartTrack', 'selectPartsAtInfo', 'selectPartsNote', 'setPartCapoRequest', 'setPartInstrument', 'setPartNotationFlag', 'setPartNotationFlags', 'setPartNotationView', 'setPartTuning', 'setPartVisible', 'setPartsCursorString', 'setPartsDuration', 'setPartsDynamics', 'setPartsEditMode', 'setPartsInspectorContext', 'setPartsNoteRange', 'setPartsScoreEngine', 'setPartsVoice', 'specialPastePartsNotes', 'stepPartsDuration', 'syncPartsCursorDom', 'syncPartsEditModeUi', 'syncPartsEmptyState', 'syncPartsEngineUi', 'syncPartsInspectors', 'syncPartsInstrumentView', 'syncPartsPalette', 'syncPartsPlaybackHighlight', 'syncPartsSelectionDom', 'syncPartsTrackBar', 'tiePartNote', 'togglePartAccent', 'togglePartRepeatAtCursor', 'togglePartTone', 'togglePartsDots', 'togglePartsMode', 'togglePartsPaletteSearch', 'togglePartsTriplet', 'updatePartsHarmLabel']
DELETE_GLOBALS = ['PART_TAB_STRING_GAP', 'PART_TAB_TOP_PAD', 'PART_TAB_MARK_ROW', 'PART_TAB_MARK_GAP', 'PART_BEND_W', 'PART_BEND_H', 'PART_BEND_TOP', 'PART_BEND_BOTTOM', 'partsBendTarget', 'partsBendDrag', 'PART_HARM_LABELS', 'partsHarmTarget', 'partsSoundTarget', 'partsCapoPending', 'PART_TAB_STRINGS', 'PART_NOTE_NAMES', 'PART_NOTE_MIN_OCTAVE', 'PART_NOTE_MAX_OCTAVE', 'partsSelection', 'partsNoteRange', 'partsClipboard', 'partsTrackSel', 'partsMultivoice', 'partsStaffFocus', 'partsDragState', 'partsPlayingSectionId', 'partsPlayingSquareId', 'partsPlayingSectionPass', 'partsPlayingSquarePass', 'partsPlayingEventIndex', 'partsPlayingPlaybackKey', 'partsPlayingElements', 'partsPlayingPassBadges', 'PART_VOICE_COLORS', 'mixerEqOpen', 'partsBarSel', 'partsBarClipboard', 'partsInspectorContext', 'gvEqChannel', 'partsGvPlayingBar', 'gvDrag', 'PT_GV_SECTION_COLORS', 'gvMenuEl', 'partsGvBound', 'partsCapoMovedToTuning', 'partsScoreResizeTimer', 'partsScoreEngine', 'partsAtApi', 'partsAtBarsLite', 'partsAtFollow', 'partsAtPlaying', 'partsAtProgrammaticScroll', 'partsAtRenderTimer', 'partsAtBeatMap', 'partsAtBeatByKey', 'PART_SCORE_UNIT_PX', 'PART_SCORE_MIN_CONTENT_PX', 'PART_SCORE_LABEL_PX', 'PART_SCORE_ROW_GAP_PX', 'PART_SCORE_EPSILON', 'PART_SCORE_SVG_NS', 'PART_SCORE_LETTERS', 'PART_SCORE_NATURAL_PC', 'PART_SCORE_SHARP_NAMES', 'PART_SCORE_FLAT_NAMES', 'PART_SCORE_SHARP_ORDER', 'PART_SCORE_FLAT_ORDER', 'PART_SCORE_KEY_COUNTS', 'PART_DEFAULT_DUR_INDEX', 'PART_POS_EPS', 'PART_CURSOR_DEFAULT_STRING', 'PART_MICRO_GRID_QUARTERS', 'partInput', 'partDigitWindowMs', 'partsVoice', 'partsPaletteFontTried', 'PART_DYNAMICS_VELOCITY', 'partsInspectorsBound', 'partsPanelsInit', 'partsTrackBarBound', 'partsInstrumentViewOpen', 'partsTuningDraft', 'partsTuningBound', 'partsMode', 'partLastDigit']

ranges = []  # (start, end, label), 1-based включительно

# --- 1. Экранные функции блока ---
for name in DELETE_FNS:
    s0 = find_in_window(lambda l, n=name: re.match(r'function ' + re.escape(n) + r'\s*\(', l) is not None, 'fn ' + name)
    e = func_end(s0)
    assert e and e >= s0, f'fn {name}: не нашёлся конец'
    s = s0
    j = s0 - 2  # строка перед def (0-based индекс s0-2)
    while j >= 0:
        t = lines[j].strip()
        if t.startswith('//'):
            s = j + 1; j -= 1; continue
        if t.endswith('*/'):
            k = j
            while k >= 0 and '/*' not in lines[k]:
                s = k + 1; k -= 1
            if k >= 0:
                s = k + 1; j = k - 1; continue
            break
        break
    ranges.append((s, e, 'fn:' + name))

# --- 2. Глобалы экрана ---
for name in DELETE_GLOBALS:
    s0 = find_in_window(lambda l, n=name: re.match(r'(?:let|const|var) ' + re.escape(n) + r'\b', l) is not None, 'global ' + name)
    ranges.append((s0, decl_end(s0), 'global:' + name))

# --- 3. Верхнеуровневые операторы экрана: resize-слушатель и engine-try ---
s = find_in_window(lambda l: l.startswith('let partsScoreResizeTimer'), 'resize decl')
e = None
for j in range(s, WIN[1]):
    if lines[j - 1].strip() == '});' and lines[j - 1].startswith('}'):
        e = j; break
assert e, 'resize: не нашёлся конец'
ranges.append((s, e, 'resize-listener'))
s = find_in_window(lambda l: "localStorage.getItem('struchord_parts_engine')" in l and 'try' in l, 'engine try')
ranges.append((s, s, 'engine-try'))

# --- 4. HTML: кнопка транспорта и div экрана ---
def find_line(pred, label):
    hits = [i + 1 for i, l in enumerate(lines) if pred(l)]
    assert len(hits) == 1, f'{label}: {len(hits)}'
    return hits[0]

s = find_line(lambda l: '<!-- B-12.1: вход в окно' in l, 'html btn comment')
lbl = find_line(lambda l: '<span id="partsToggleLabel"' in l, 'html btn label')
e = next(i for i in range(lbl, lbl + 6) if lines[i - 1].strip() == '</button>')
ranges.append((s, e, 'html:btnPartsToggle'))
assert 'btnPartsToggle' in '\n'.join(lines[s - 1:e])

s = find_line(lambda l: '<div class="parts-mode" id="partsMode"' in l, 'html partsMode div')
depth = 0; e = None
for j in range(s, s + 900):
    depth += len(re.findall(r'<div\b', lines[j - 1])) - lines[j - 1].count('</div>')
    if j > s and depth == 0:
        e = j; break
assert e, 'html div: не нашёлся конец'
ranges.append((s, e, 'html:partsMode'))
assert 'ptCreatePart' in '\n'.join(lines[s - 1:e])

# --- 5. CSS экрана (точные диапазоны по аудиту; острова сохраняемых правил — вне диапазонов) ---
for (s, e) in [(12201, 12229), (12230, 12231), (12235, 12315), (12317, 12317),
               (12319, 12326), (12403, 13533), (13547, 13716), (13952, 13956)]:
    ranges.append((s, e, 'css'))
assert 'B-12.1 «ПАРТИИ»' in lines[12200], lines[12200][:80]
assert lines[13715].strip() == '}', lines[13715]
assert 'B-136' in lines[13951], lines[13951][:80]
assert lines[12401].strip() == '}', lines[12401]         # конец сохраняемого острова section-range
assert lines[13545].strip() == '}', lines[13545]         # конец сохраняемого .sound-mark
assert lines[12231].strip().startswith('.add-section-label'), lines[12231]  # сохраняемое правило

# --- 6. Шапка блока: заменить на новую (модель без экрана) ---
hdr = (77143, 77159)
assert 'B-12.1' in lines[77143] and lines[77158].strip().endswith('*/'), (lines[77143][:60], lines[77158][:60])
NEW_HEADER = [
    '/* ============================================================================',
    '   B-12 «ПАРТИИ» — МОДЕЛЬ (экран удалён в 0.1033)',
    '   ============================================================================',
    '   Экранное окно партий удалено целиком: с 0.912 оно было недостижимо из',
    '   интерфейса (кнопки скрыты). Здесь осталась только модель: хелперы',
    '   объекта партии (rolls/pitchRolls по секциям), санитайзеры приёмов,',
    '   звук партий при обычном воспроизведении и accomp-ядро «Песни».',
    '   Импорт GP/MIDI по-прежнему создаёт партии; они звучат и экспортируются',
    '   (GP5/MIDI), но увидеть/отредактировать их негде — как и до удаления.',
    '   ========================================================================== */',
]

# --- сортируем, режем пересечения (resize перекрывает свой global) ---
ranges.sort()
resolved = []
for s, e, label in ranges:
    if resolved and s <= resolved[-1][1]:
        print('MERGE:', label, '->', resolved[-1][2])
        ps, pe, pl = resolved[-1]
        resolved[-1] = (ps, max(pe, e), pl + '+' + label)
        continue
    resolved.append((s, e, label))
assert not any(s <= hdr[1] and e >= hdr[0] for s, e, _ in resolved), 'шапка пересекается с диапазонами'

ops = [(s, e, None, label) for s, e, label in resolved]
ops.append((hdr[0], hdr[1], NEW_HEADER, 'header'))
ops.sort(key=lambda x: -x[0])
for s, e, repl, label in ops:
    if repl is None:
        del lines[s - 1:e]
    else:
        lines[s - 1:e] = repl
text = '\n'.join(lines)

# --- 7. Точечные замены внешних вызовов и прочего ---
REPL = [
    ("  if (svg && !partsMode) return;",
     "  if (svg) return;"),
    ("""  // B-12.1: лента и окно партий — два экрана одной песни, активен один.
  if (next && typeof partsMode !== 'undefined' && partsMode) togglePartsMode(false);
""",
     ""),
    ("""  // B-12.2 (итерация 0.622): добавление секции доступно и из окна партий —
  // курсор сразу встаёт в её начало (в редакторе вызов ничего не делает).
  placePartsCursorAtNewSection();
""",
     ""),
    ("""  // B-12.2 (итерация 0.622): как и обычная секция — курсор партий уходит
  // в новую (в редакторе вызов ничего не делает).
  placePartsCursorAtNewSection();
""",
     ""),
    ("""  // B-12.1: партии звучат вместе с песней тем же гитарным тембром. Ноты
  // привязаны к рулону СЕКЦИИ, а не к аккорду, поэтому играют и на
  // «пустых» ячейках; подсветка секции — только когда открыто окно партий.
  if (typeof schedulePartsForEvent === 'function') {
    schedulePartsForEvent(ctx, next.section, next.square, next.eventIndex, evStart, dur);
    schedulePlaybackVisualAt(ctx, evStart, () => {
      if (playbackState.isPlaying) syncPartsPlaybackHighlight(next.section.id, tlPass.secPass, next.square.id, tlPass.sqPass, next.eventIndex);
    });
  }""",
     """  // B-12: партии звучат вместе с песней тем же гитарным тембром. Ноты
  // привязаны к рулону СЕКЦИИ, а не к аккорду, поэтому играют и на
  // «пустых» ячейках.
  if (typeof schedulePartsForEvent === 'function') {
    schedulePartsForEvent(ctx, next.section, next.square, next.eventIndex, evStart, dur);
  }"""),
    ("""  // B-12.1: игра кончилась — играющая секция в окне партий гаснет.
  if (typeof clearPartsPlaybackHighlight === 'function') clearPartsPlaybackHighlight();
""",
     ""),
    ("""  // B-12.1: окно партий пересобирается из той же модели (загрузка песни,
  // смена имени, правки структуры) — но только когда оно открыто.
  if (partsMode) renderPartsScreen();
""",
     ""),
    ("    if (partsMode) renderPartsScreen();\n",
     ""),
    ("""  // B-12.2: в окне партий клавиши принадлежат вводу нот (цифры, =/−,
  // точка, триоль, стрелки, Backspace, Insert, R) — перехватываем их
  // ДО общей логики, иначе стрелка или цифра ушли бы редактору.
  if (handlePartsKeydown(e)) return;
  // B-12.1: Esc в окне партий возвращает в редактор (как кнопка
  // «Редактор»); в редакторе Esc по-прежнему закрывает колесо.
  if (e.key === 'Escape' && partsMode) {
    // Незакрытая вторая цифра лада умирает вместе с окном: нота под
    // курсором остаётся тем, чем её записали.
    partLastDigit = null;
    togglePartsMode(false);
    return;
  }
""",
     ""),
    ("  return partsMode ? 'parts' : (typeof timelineMode !== 'undefined' && timelineMode) ? 'timeline' : 'editor';",
     "  return (typeof timelineMode !== 'undefined' && timelineMode) ? 'timeline' : 'editor';"),
    ("""function setSongView(view) {
  if (view === 'parts') {
    if (typeof timelineMode !== 'undefined' && timelineMode) toggleTimelineMode(false);
    if (!partsMode) togglePartsMode(true);
  } else if (view === 'timeline') {
    if (partsMode) togglePartsMode(false);
    if (!timelineMode) toggleTimelineMode(true);
  } else {
    if (partsMode) togglePartsMode(false);
    if (typeof timelineMode !== 'undefined' && timelineMode) toggleTimelineMode(false);
  }
  syncSongViewSwitch();
}""",
     """function setSongView(view) {
  if (view === 'timeline') {
    if (!timelineMode) toggleTimelineMode(true);
  } else {
    if (typeof timelineMode !== 'undefined' && timelineMode) toggleTimelineMode(false);
  }
  syncSongViewSwitch();
}"""),
    ("""  const lt = document.getElementById('btnPartsToggle');
  if (lt) lt.classList.toggle('is-active', cur === 'parts');
""",
     ""),
    (".pt-views button.is-active, .mode-toggle-btn.is-active {",
     ".mode-toggle-btn.is-active {"),
    ("""  .transport-bar:not(.is-mobile-expanded) #btnModeToggle,
  .transport-bar:not(.is-mobile-expanded) #btnPartsToggle {""",
     """  .transport-bar:not(.is-mobile-expanded) #btnModeToggle {"""),
    ("ver 0.1032", "ver 0.1033"),
]
for old, new in REPL:
    c = text.count(old)
    assert c == 1, f'замена: найдено {c}: {old[:70]!r}'
    text = text.replace(old, new, 1)

# --- 8. Предохранители результата (код, без комментариев) ---
def code_lines(t):
    out = []
    in_bc = False
    for l in t.split('\n'):
        s = l.strip()
        if in_bc:
            if '*/' in s: in_bc = False
            continue
        if s.startswith('/*'):
            if '*/' not in s[2:]: in_bc = True
            continue
        if s.startswith('//') or s.startswith('*'):
            continue
        out.append(l)
    return out

code = '\n'.join(code_lines(text))
for bad in ['togglePartsMode', 'renderPartsScreen', 'handlePartsKeydown',
            'syncPartsPlaybackHighlight', 'placePartsCursorAtNewSection',
            'btnPartsToggle', 'partsToggleLabel', 'partsScoreEngine',
            'clearPartsPlaybackHighlight']:
    assert not re.search(r'\b' + bad + r'\b', code), f'осталась ссылка: {bad}'
assert not re.search(r'\bpartsMode\b', code), 'остался partsMode в коде'
for gone in DELETE_FNS:
    hits = [l for l in code.split('\n') if re.search(r'\b' + re.escape(gone) + r'\b', l)]
    assert not hits, f'удалённая функция ещё упоминается: {gone}: {hits[:2]}'
for gone in DELETE_GLOBALS:
    hits = [l for l in code.split('\n') if re.search(r'\b' + re.escape(gone) + r'\b', l)]
    assert not hits, f'удалённая переменная ещё упоминается: {gone}: {hits[:2]}'
for need in ['function schedulePartsForEvent(', 'let songParts = []',
             'function partNoteSound(', 'function accompSectionRoll(',
             'function setSongCapo(', 'function partsEnsureAlphaTab(',
             'function gpExportBuildModelGP5(', 'function partEventWindowUnits(']:
    assert code.count(need) == 1, f'ключевая функция потеряна/задублирована: {need} x{code.count(need)}'
assert 'ver 0.1033' in text

open(P, 'w', encoding='utf-8').write(text)

sw = open('sw.js', encoding='utf-8').read()
assert sw.count('struchord-v1032') == 1
open('sw.js', 'w', encoding='utf-8').write(sw.replace('struchord-v1032', 'struchord-v1033', 1))

print(f'OK: диапазонов удаления {len(resolved)}, строк было {len(src.splitlines())}, стало {len(text.splitlines())}')
print(f'байт было {len(src.encode())}, стало {len(text.encode())}')
