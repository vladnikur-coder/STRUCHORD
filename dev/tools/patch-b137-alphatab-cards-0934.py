#!/usr/bin/env python3
# 0.934 (B-137 п.2, решение владельца): ячейки, блоки и Лента — на alphaTab.
# Собственный цифровой стан из карточек убран; tabDigits* остаются библиотекой
# (планы/тесты), карточки рисует tabThumbScan, как в окне редактора вставки.
import pathlib, sys

fn = 'STRUCHORD.html'
p = pathlib.Path(fn)
s = p.read_text(encoding='utf-8')

def rep(old, new, label):
    global s
    n = s.count(old)
    if n != 1:
        print(f'FAIL {label}: anchor count={n}')
        sys.exit(1)
    s = s.replace(old, new)
    print(f'ok {label}')

rep(
"  // 0.881: свой стан рисуем везде, где рисует редактор песни, — в сетке\n"
"  // редактора и в клетке Ленты. alphaTab остался только в окне редактора\n"
"  // вставки: оно передаёт engine: 'alphatab' и ему нужны рёбра и ключ TAB.\n"
"  // Почему alphaTab не годится для Ленты — в CHANGELOG 0.881: он не даёт\n"
"  // независимо управлять расстоянием между линиями и кеглем цифр, а размер\n"
"  // его <svg> не совпадает с содержимым (замер владельца: viewBox 98 px при\n"
"  // содержимом 238 px), поэтому любая подгонка — угадывание.\n"
"  const inTimeline = !!(cellOpts && cellOpts.inTimeline);\n"
"  const useDigits = !(cellOpts && cellOpts.engine === 'alphatab');",
"  // 0.934 (B-137 п.2, решение владельца «переведи ячейки и ленту на alphaTab»):\n"
"  // ячейки, блоки и Лента рисуются alphaTab — тем же движком, что окно\n"
"  // редактора вставки. Собственный цифровой стан (0.877–0.933) из карточек\n"
"  // убран: техники у цифр в нём чисто не помещались ни в Ленте, ни в ячейках.\n"
"  // engine:'alphatab' окна редактора идёт тем же путём; отличие — заголовок.\n"
"  const inTimeline = !!(cellOpts && cellOpts.inTimeline);\n"
"  const editorEngine = !!(cellOpts && cellOpts.engine === 'alphatab');",
'decision alphatab')

rep(
"  const beatOffset = (cellOpts && Number(cellOpts.beatOffset)) || 0;\n"
"  // 0.878: раскладка считается от размера клетки. Здесь — натуральный\n"
"  // размер (шаг 24 px): он же первый кадр, а точную геометрию под\n"
"  // фактический прямоугольник рисует tabDigitsPaint после раскладки.\n"
"  const digitsLayout = inTimeline ? 'lenta' : (isCell ? 'cell' : 'block');\n"
"  const digits = useDigits ? tabDigitsLayout(notes, beats, effTs, domain, { beatOffset, layout: digitsLayout }) : null;\n"
"  const digitsSvg = digits ? tabDigitsSvgMarkup(digits) : '';\n"
"  const digitsCount = digits ? digits.positions.length : 0;\n"
"  const spanText = tabDigitsSpanText(beats, beatsPerBar, beatOffset, isCell);",
"  const beatOffset = (cellOpts && Number(cellOpts.beatOffset)) || 0;\n"
"  const spanText = tabDigitsSpanText(beats, beatsPerBar, beatOffset, isCell);",
'remove digits layout calc')

rep(
"  // 0.880: в клетке Ленты своей мини-линейки больше нет — счёт под вставкой\n"
"  // рисует общая линейка Ленты (renderRhythmTrack), и он стоит ровно под\n"
"  // нотами. 0.881: свой стан тоже не рисует мини-линейку; она осталась\n"
"  // только у alphaTab-картинки в окне редактора вставки.\n"
"  const tabRuler = !useDigits && thumbSpec",
"  // 0.934: в Ленте мини-линейки нет — счёт под вставкой рисует общая\n"
"  // линейка Ленты (renderRhythmTrack). В сетке и в окне редактора линейка\n"
"  // идёт вместе с alphaTab-картинкой по якорям нот (tabThumbRulerHtml).\n"
"  const tabRuler = !inTimeline && thumbSpec",
'ruler condition')

rep(
"  const titleText = (useDigits ? spanText + ', ' + count + ' ' + noteWord : durationText) + foreignNote;",
"  const titleText = (editorEngine ? durationText : spanText + ', ' + count + ' ' + noteWord) + foreignNote;",
'title spantext')

rep(
"  const cardClass = 'tab-insert' + (isCell ? ' tab-insert--cell' : '') +\n"
"    (domain.instrument === 'ukulele' ? ' tab-insert--uke' : '') +\n"
"    (foreignInsert ? ' is-foreign' : '') +\n"
"    (useDigits ? (inTimeline ? ' tab-insert--lenta' : ' tab-insert--digits') : '');\n"
"  const bodyClass = 'tab-insert-body' + (useDigits ? ' tab-insert-body--digits' : '');\n"
"  const bodyInner = useDigits\n"
"    ? (digitsSvg || '<span class=\"tab-insert-empty\">Нет нот</span>')\n"
"    : (thumbSpec\n"
"      ? '<span class=\"tab-thumb-wait\">TAB · ' + count + ' ' + noteWord + '</span>'\n"
"      : '<span class=\"tab-insert-empty\">Нет нот</span>');",
"  // 0.934: класс Ленты сохранён — на нём висят размер и overflow карточки\n"
"  // в таймлайне; сеточные карточки — базовые (с паддингом под линейку).\n"
"  const cardClass = 'tab-insert' + (isCell ? ' tab-insert--cell' : '') +\n"
"    (domain.instrument === 'ukulele' ? ' tab-insert--uke' : '') +\n"
"    (foreignInsert ? ' is-foreign' : '') +\n"
"    (inTimeline ? ' tab-insert--lenta' : '');\n"
"  const bodyClass = 'tab-insert-body';\n"
"  const bodyInner = thumbSpec\n"
"    ? '<span class=\"tab-thumb-wait\">TAB · ' + count + ' ' + noteWord + '</span>'\n"
"    : '<span class=\"tab-insert-empty\">Нет нот</span>';",
'card classes alphatab')

rep(
"  // Состав нот остаётся в data-tab-thumb у обеих карточек: по нему меряют\n"
"  // переносы и тесты. Рисует ли alphaTab — решает класс карточки.",
"  // Состав нот — в data-tab-thumb: по нему меряют переносы и тесты,\n"
"  // а картинку по нему рисует alphaTab (tabThumbScan).",
'thumb comment')

rep(
"  const heading = useDigits\n"
"    ? ''\n"
"    : `<div class=\"tab-insert-heading\">` +\n"
"      `<span class=\"tab-insert-count\">${durationText}</span></div>`;",
"  // 0.934: подпись со счётом нот — только в окне редактора вставки; в сетке\n"
"  // и Ленте её нет (решения 0.878/0.904), сведения — в tooltip/aria-label.\n"
"  const heading = editorEngine\n"
"    ? `<div class=\"tab-insert-heading\">` +\n"
"      `<span class=\"tab-insert-count\">${durationText}</span></div>`\n"
"    : '';",
'heading editor only')

rep(
"  return `<div class=\"${cardClass}\" data-sec=\"${sec.id}\" data-square=\"${sq.id}\" data-ei=\"${ei}\"` +\n"
"    (useDigits\n"
"      ? ` data-tab-positions=\"${digitsCount}\" data-tab-layout=\"${digitsLayout}\" data-tab-beat-offset=\"${beatOffset}\" aria-label=\"${titleText}\"`\n"
"      : '') + ' ' +",
"  return `<div class=\"${cardClass}\" data-sec=\"${sec.id}\" data-square=\"${sq.id}\" data-ei=\"${ei}\"` +\n"
"    ` aria-label=\"${titleText}\"` + ' ' +",
'card attrs')

rep(
"${outFret ? ' data-tab-out-fret=\"1\"' : ''}${useDigits ? ' data-tab-digits=\"1\"' : ''}",
"${outFret ? ' data-tab-out-fret=\"1\"' : ''}",
'body digits attr removed')

# --- версия ---
assert s.count('· ver 0.933') == 1, 'ver marker anchor'
s = s.replace('· ver 0.933', '· ver 0.934')
print('ok version marker -> 0.934')
p.write_text(s, encoding='utf-8')

sw = pathlib.Path('sw.js')
t = sw.read_text(encoding='utf-8')
assert t.count('struchord-v933') == 1, 'sw cache anchor'
sw.write_text(t.replace('struchord-v933', 'struchord-v934'), encoding='utf-8')
print('ok sw.js cache -> v934')
print('PATCH 0.934 APPLIED')
