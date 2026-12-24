#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""B-137, волна 1 (пп.1–4 ROADMAP | 40 |) — патч STRUCHORD.html и трёх тестов для 0.920.

Правки выполнены по решениям владельца на R8 (два раунда ask_user и явное «да» на
итоговом резюме final=true):
  п.1 — compact-тултип гитары 9rem (Wu=124, padLeft=17), укулеле 8rem (Wu=108,
        padLeft=21), сетка строго по центру карточки; подпись Nfr на compact 10px
        на x=padLeft-3, overflow:visible у compact <svg>. Остальные грифы прежние.
  п.2 — ★ в главном тултипе во время воспроизведения скрыта (CSS + starBtnAllowed).
  п.3 — наведение на пустую ячейку (пустой .chord-input) вне игры сразу прячет
        тултип (hideFingeringTooltip(false, true)), сохраняя хват прежней ячейки
        и не затирая lastTooltipWrapper.
  п.4 — капо песни / главной дорожки меняет только songCapo одной атомарной
        записью истории: аккорды, ручные хваты/пальцы/баррэ, ★, globalKey, sec.key
        и лады записанных нот НЕ переписываются. Звук поднимается через капо
        струн (songStringFreqs / activeCapoFactor). Пилюли тональности в шапке
        и на ленте показывают звучащую тональность (просто «E»), буквой из
        списка #rootKey. Неглавные дорожки не тронуты.

Тесты:
  • b12-capo-0886.js — ожидания главной переписаны на новую модель (проверки
    обновлены, не удалены); блоки неглавной дорожки и клавиш без изменений.
  • starred-fingering-0909-tooltip-browser.js — только числа 9rem/8rem (180px
    при 125%) и compact viewBox '0 5 124 175' (и комментарии к этим числам);
    все safety-проверки геометрии/★/11fr/закрепа/превью нетронуты.
  • b34-tooltip-zoom.js — группа (7) строки 41 ROADMAP: устаревший дословный
    счётчик имени переменной previewEl в блоке (4) заменён живой проверкой, что
    showFingeringTooltip для превью передаёт в positionPreviewTooltip главный
    тултип, превью и ячейку-якорь. Все проверки геометрии/зума нетронуты.
"""
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))


def read(rel):
    with open(os.path.join(ROOT, rel), encoding='utf-8') as f:
        return f.read()


def write(rel, text):
    with open(os.path.join(ROOT, rel), 'w', encoding='utf-8') as f:
        f.write(text)


def sub_once(text, old, new, label):
    n = text.count(old)
    if n != 1:
        raise SystemExit(f'FAIL [{label}]: ожидалось ровно 1 вхождение old, найдено {n}')
    return text.replace(old, new, 1)


def replace_between(text, start_marker, end_marker, new_text, label):
    ns = text.count(start_marker)
    if ns != 1:
        raise SystemExit(f'FAIL [{label}]: start_marker найден {ns} раз (нужно 1)')
    i = text.index(start_marker)
    try:
        j = text.index(end_marker, i + len(start_marker))
    except ValueError:
        raise SystemExit(f'FAIL [{label}]: end_marker не найден после start_marker')
    if j <= i:
        raise SystemExit(f'FAIL [{label}]: end_marker стоит раньше start_marker')
    return text[:i] + new_text + text[j:]


# =====================================================================
# 1. STRUCHORD.html
# =====================================================================
html = read('STRUCHORD.html')

# --- п.2: CSS скрытия ★ в игре (рядом с правилом игры для #fingering-tooltip) ---
html = sub_once(
    html,
    "body.is-playing #fingering-tooltip button { pointer-events: auto; }\n",
    "body.is-playing #fingering-tooltip button { pointer-events: auto; }\n"
    "/* B-137 п.2 (0.920): во время воспроизведения звёздочка хвата в главном\n"
    "   тултипе скрыта — решение владельца. Кнопка в абсолютном слое вне потока,\n"
    "   поэтому сетка и ширина карточки от её скрытия не сдвигаются. */\n"
    "body.is-playing #fingering-tooltip .tooltip-star-btn { display: none; }\n",
    'css star hidden while playing',
)

# --- п.1: padLeft и width для compactTip в renderFingeringSVG ---
html = replace_between(
    html,
    '  // 0.909 (★ хвата): в главном тултипе (compactTip) колонка под Nfr слева',
    '  // B-42 v5 (0.160): opts — { scale }.',
    "  // 0.909 (★ хвата), пересмотрено в B-137 п.1 (0.920): в главном тултипе\n"
    "  // (compactTip) ширина окна по-прежнему НЕ зависит от наличия Nfr и от ★, но\n"
    "  // сама стала уже и отцентрированной — решение владельца.\n"
    "  // Боковые поля карточки — padding 0.625rem с каждой стороны (0.625*16 = 10\n"
    "  // единиц ширины SVG на поле, суммарно 20 единиц), поэтому width рисунка Wu\n"
    "  // подобран так, чтобы полная ширина карточки (Wu + 20)/16 rem была ровно:\n"
    "  //   гитара (fretWidth = 5*18 = 90): Wu = 124 → карточка 144/16 = 9rem,\n"
    "  //     padLeft = (124 − 90)/2 = 17 (струны x=17…107, правое поле 124−107=17,\n"
    "  //     центр сетки 62 = Wu/2 — строго по центру карточки и названия);\n"
    "  //   укулеле (fretWidth = 3*22 = 66): Wu = 108 → карточка 128/16 = 8rem,\n"
    "  //     padLeft = (108 − 66)/2 = 21 (струны x=21…87, правое поле 108−87=21,\n"
    "  //     центр сетки 54 = Wu/2).\n"
    "  // Остальные грифы (превью, закреп, лента, клавиши и прямой вызов без\n"
    "  // compactTip) сохраняют прежние padLeft/width буквально.\n"
    "  const compactTip = !!(opts && opts.compactTip);\n"
    "  const compactW = strings === 4 ? 108 : 124;\n"
    "  const padLeft = compactTip\n"
    "    ? (compactW - fretWidth) / 2\n"
    "    : (indicatorFret !== null ? 30 : 14);\n"
    "  const width = compactTip ? compactW : (padLeft + fretWidth + padRight);\n"
    "\n",
    'svg compact padLeft/width',
)

# <svg>: overflow:visible только у compactTip
html = sub_once(
    html,
    '  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${(width * scale).toFixed(4)}" height="${(viewHeight * scale).toFixed(4)}" style="width:${displayWidthRem}rem;height:${displayHeightRem}rem" viewBox="0 ${topTrim} ${width} ${viewHeight}">`;',
    '  // B-137 п.1: подпись «11fr» на compact стоит ближе к сетке, и её левый край\n'
    '  // заходит на боковое поле карточки (padding 0.625rem) влево от viewBox x=0 —\n'
    '  // поэтому у compact <svg> разрешён overflow:visible (фона у <svg> нет, поле\n'
    '  // закрашивает сама карточка .fingering-tooltip). Вне compact строка прежняя.\n'
    '  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${(width * scale).toFixed(4)}" height="${(viewHeight * scale).toFixed(4)}" style="width:${displayWidthRem}rem;height:${displayHeightRem}rem${compactTip ? \';overflow:visible\' : \'\'}" viewBox="0 ${topTrim} ${width} ${viewHeight}">`;',
    'svg compact overflow visible',
)

# Подпись Nfr на compact
html = replace_between(
    html,
    '  if (indicatorFret !== null) {\n    const indicatorY =',
    '  // Рисуем именно то баррэ',
    "  if (indicatorFret !== null) {\n"
    "    const indicatorY = padTop + (indicatorFret - gridStartFret + 0.5) * fretSpacing + 4;\n"
    "    // B-137 п.1: на узкой compact-карточке подпись Nfr (в т.ч. «11fr»)\n"
    "    // чуть компактнее и ближе к левой струне — вся внутри карточки и с\n"
    "    // зазором от линии грифа. Вне compact — прежние отступ 8 и размер 11.\n"
    "    const frGap = compactTip ? 3 : 8;\n"
    "    const frFont = compactTip ? 10 : 11;\n"
    "    svg += `<text x=\"${padLeft - frGap}\" y=\"${indicatorY}\" text-anchor=\"end\" font-size=\"${frFont}\" fill=\"var(--fingering-fret-number)\">${indicatorFret}fr</text>`;\n"
    "  }\n\n",
    'svg Nfr compact font/x',
)

# --- п.2: ★ не строится при воспроизведении ---
html = sub_once(
    html,
    "    const starBtnAllowed = !isPreview && !isKeysMode && activeGuitar &&\n"
    "      (activeGuitar.instrument === 'guitar' || activeGuitar.instrument === 'ukulele');",
    "    // B-137 п.2 (0.920): во время воспроизведения ★ в тултипе не показываем.\n"
    "    const starBtnAllowed = !isPreview && !isKeysMode && !playbackState.isPlaying && activeGuitar &&\n"
    "      (activeGuitar.instrument === 'guitar' || activeGuitar.instrument === 'ukulele');",
    'starBtnAllowed skip playing',
)

# --- п.3: пустая ячейка сразу скрывает тултип ---
html = sub_once(
    html,
    "    if (wrapper) {\n"
    "      if (tooltipTimeout) clearTimeout(tooltipTimeout);\n"
    "\n"
    "      // ------------------ НОВАЯ ПРОВЕРКА ------------------\n"
    "      const showFingering = document.getElementById('showFingering')?.checked;",
    "    if (wrapper) {\n"
    "      if (tooltipTimeout) clearTimeout(tooltipTimeout);\n"
    "\n"
    "      // B-137 п.3 (0.920): пустая ячейка (поле ввода аккорда пустое, даже если\n"
    "      // в ячейке свой рисунок боя или записанные ноты) сразу прячет тултип вне\n"
    "      // воспроизведения (в игре сюда не доходим — выше return по isPlaying).\n"
    "      // force=true обходит только защиту треугольника safeTri; защиты жеста\n"
    "      // перетаскивания закрепа (pinDragState) и полёта тултипа в док\n"
    "      // (tooltipFlyingToDock) внутри hideFingeringTooltip остаются и берегут\n"
    "      // эти жесты. Закреп #pinnedFingering и лента п.3 не трогает.\n"
    "      const cellInputForTip = wrapper.querySelector('.chord-input');\n"
    "      if (!cellInputForTip || !cellInputForTip.value.trim()) {\n"
    "        if (tooltipTimeout) {\n"
    "          clearTimeout(tooltipTimeout);\n"
    "          tooltipTimeout = null;\n"
    "        }\n"
    "        // Тихо сохраняем хват прежней непустой ячейки при уходе с неё — тот же\n"
    "        // пассивный блок, что при переходе на другую непустую ячейку (без\n"
    "        // отдельного шага истории). Запомненные хваты пользователя не теряются.\n"
    "        if (currentTooltipWrapper && currentTooltipWrapper !== wrapper && currentTooltipWrapper.isConnected) {\n"
    "          const oldCacheKey = tooltip.dataset.cacheKey;\n"
    "          const oldCurrentShape = tooltip.dataset.currentShape;\n"
    "          if (oldCacheKey && oldCurrentShape && !tooltip.dataset.b39OwnGuitar) {\n"
    "            window.__passiveFingeringAt = Date.now();\n"
    "            setPreferredFingering(oldCacheKey, oldCurrentShape);\n"
    "          }\n"
    "        }\n"
    "        currentTooltipWrapper = null;\n"
    "        hideFingeringTooltip(false, true);\n"
    "        // lastTooltipWrapper НЕ перезаписываем — на нём держится карандаш\n"
    "        // и закреп последнего настоящего хвата.\n"
    "        return;\n"
    "      }\n"
    "\n"
    "      // ------------------ НОВАЯ ПРОВЕРКА ------------------\n"
    "      const showFingering = document.getElementById('showFingering')?.checked;",
    'empty cell hides tooltip',
)

# --- п.4: удаляем переписывающие песню capoRespell и transposeSongNotation ---
html = replace_between(
    html,
    'function capoRespell(chord, key) {',
    '// Плашка «Капо» показывает значение активной дорожки.',
    '// B-137 п.4 (0.920): функция transposeSongNotation (переписывала имена\n'
    '// аккордов песни, сбрасывала хваты/пальцы/баррэ и preferred, сдвигала и\n'
    '// удаляла ноты ev.notes, переписывала globalKey/sec.key) удалена вместе с\n'
    '// её помощником capoRespell — капо песни/главной дорожки больше не\n'
    '// переписывает запись, а поднимает звук через строй струн (0.920).\n',
    'remove transposeSongNotation and capoRespell',
)

# Подсказка title плашки капо — честно про новую модель
html = sub_once(
    html,
    "  btn.title = value\n"
    "    ? `Каподастр на ${value} ладу: аккорды записаны так, как играются с капо — звук прежний. Нажмите, чтобы сменить лад или снять`\n"
    "    : 'Каподастра нет. Нажмите, чтобы выбрать лад';",
    "  // B-137 п.4 (0.920): подсказка честно описывает новую модель — запись и\n"
    "  // хваты прежние, звук поднят капо.\n"
    "  btn.title = value\n"
    "    ? `Каподастр на ${value} ладу: хваты и запись аккордов прежние, звук поднят на ${value} лад. Нажмите, чтобы сменить лад или снять`\n"
    "    : 'Каподастра нет. Нажмите, чтобы выбрать лад';",
    'capoPill title honest',
)

# afterCapoChange: общий хвост + тост главной (songOnly) или неглавной (прежний)
html = sub_once(
    html,
    "// Смена каподастра: переписать запись и поднять строй. Общий хвост для\n"
    "// главной дорожки (её значение — капо песни) и для остальных.\n"
    "function afterCapoChange(want) {",
    "// Смена каподастра: общий хвост синхронизации экрана. Для главной дорожки\n"
    "// (songOnly = true, 0.920) запись и globalKey НЕ переписаны — капо поднял\n"
    "// только звук и звучащую подпись пилюли; для неглавной ветки прежний тост.\n"
    "function afterCapoChange(want, songOnly) {",
    'afterCapoChange signature/comment',
)
html = sub_once(
    html,
    "  if (typeof scheduleWarmSongFingeringCache === 'function') scheduleWarmSongFingeringCache();\n"
    "  const tail = want === 1 ? '' : want < 5 ? 'а' : 'ов';",
    "  if (typeof scheduleWarmSongFingeringCache === 'function') scheduleWarmSongFingeringCache();\n"
    "  if (songOnly) {\n"
    "    showToast(want ? `Песня играет с каподастром ${want}` : 'Каподастр песни снят');\n"
    "    return;\n"
    "  }\n"
    "  const tail = want === 1 ? '' : want < 5 ? 'а' : 'ов';",
    'afterCapoChange toast branch',
)

# applySongCapoChange: только songCapo в одной транзакции
html = replace_between(
    html,
    '// Капо главной дорожки — это капо песни. Одна правка: переписать запись',
    'window.applySongCapoChange = applySongCapoChange;',
    "// Капо главной дорожки — это капо песни. 0.920 (B-137 п.4, решение владельца):\n"
    "// после изменения капо аккорды в ячейках НЕ меняются — меняется только\n"
    "// звучащая тональность и звук (капо поднимает строй струн activeCapoFactor).\n"
    "// Ручные хваты, пальцы, баррэ, ★, лады записанных нот, globalKey и sec.key\n"
    "// остаются прежними. Одна атомарная запись истории — один шаг Ctrl+Z\n"
    "// возвращает и капо, и прежний звук.\n"
    "function applySongCapoChange(want) {\n"
    "  const cur = capoNumber(songCapo);\n"
    "  if (want === cur) {\n"
    "    renderCapoPill();\n"
    "    if (typeof syncMetaPills === 'function') syncMetaPills();\n"
    "    return;\n"
    "  }\n"
    "  songStore.dispatch('capo/set', () => {\n"
    "    songCapo = want;\n"
    "  }, { quiet: true, history: 'atomic' });\n"
    "  afterCapoChange(want, true);\n"
    "}\n",
    'applySongCapoChange keep notation',
)

# Комментарии над setSongCapoFromUi / setActiveTrackCapo и вызов неглавного тоста
html = sub_once(
    html,
    "// Из интерфейса каподастр всегда значит одно: переписать запись.\n"
    "// Программный setSongCapo() остаётся прежним (0.631, «поднять звук») —\n"
    "// им пользуются сценарии экспорта и партий, где запись не переписывается.",
    "// Из интерфейса каподастр главной дорожки поднимает звук, не переписывая запись\n"
    "// (0.920, B-137 п.4). Программный setSongCapo() делает то же самое (0.631).",
    'setSongCapoFromUi comment',
)
html = sub_once(
    html,
    "  // Переписывать запись имеет смысл только у струнной главной дорожки: у\n"
    "  // клавиш каподастра нет, там остаётся прежнее «поднять звук» (0.631).",
    "  // На главной дорожке — песенный капо (0.920: без переписи записи);\n"
    "  // у клавиш каподастра нет — прежнее «поднять звук» (0.631).",
    'setSongCapoFromUi inner comment',
)
html = sub_once(
    html,
    "// Смена каподастра активной дорожки: переписать запись и поднять строй.",
    "// Смена каподастра активной дорожки: на главной — только капо песни и звук\n"
    "// (0.920), у неглавной струнной дорожки — прежняя модель 0.886.",
    'setActiveTrackCapo comment',
)

# Звучащая подпись пилюль тональности (шапка и лента), запись globalKey прежняя
html = replace_between(
    html,
    '// Гонит подписи пилюль из значений скрытых select.',
    '  const tsSel = document.getElementById(\'globalTimeSig\');',
    "// Гонит подписи пилюль из значений скрытых select. Дёшево (только текст),\n"
    "// зовётся из render() — поэтому транспонирование, авто-ключ, загрузка и\n"
    "// сброс отражаются без правок в их коде.\n"
    "//\n"
    "// B-137 п.4 (0.920): при включённом капо песни пилюля тональности в шапке и\n"
    "// на ленте называет ЗВУЧАЩИЙ ключ (записанный ключ + songCapo полутонов, просто\n"
    "// «E» — без добавок «капо N»). Внутренний globalKey, #rootKey.value и пункты\n"
    "// списка остаются записанными (при открытом списке подсвечен записанный C).\n"
    "// Букву подбираем строго из <option> самого селекта с тем же классом высоты\n"
    "// и тем же мажор/минор ладом — так буква гарантированно есть в списке\n"
    "// тональностей и подпись никогда не пустеет. При songCapo = 0 — прежняя\n"
    "// подпись metaKeyLabel (включая пункт «Автоматически»).\n"
    "function soundingKeyPillLabel(sel) {\n"
    "  if (!sel) return '';\n"
    "  const n = typeof capoNumber === 'function' ? capoNumber(songCapo) : 0;\n"
    "  if (!n) return metaKeyLabel(sel, sel.value);\n"
    "  const pcs = {\n"
    "    C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, Fb: 4, F: 5,\n"
    "    'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11,\n"
    "  };\n"
    "  const base = String(keyMode === 'auto'\n"
    "    ? (sel.value && sel.value !== 'auto' ? sel.value : (autoDetectedKey || globalKey))\n"
    "    : (sel.value && sel.value !== 'auto' ? sel.value : (globalKey || autoDetectedKey)) || '').trim();\n"
    "  const isMinor = /m$/i.test(base);\n"
    "  const root = base.replace(/m$/i, '');\n"
    "  if (Object.prototype.hasOwnProperty.call(pcs, root)) {\n"
    "    const wantPc = (pcs[root] + n) % 12;\n"
    "    for (let i = 0; i < sel.options.length; i++) {\n"
    "      const v = sel.options[i].value;\n"
    "      if (!v || v === 'auto') continue;\n"
    "      if ((/m$/i.test(v)) !== isMinor) continue;\n"
    "      const vRoot = v.replace(/m$/i, '');\n"
    "      if (Object.prototype.hasOwnProperty.call(pcs, vRoot) && pcs[vRoot] === wantPc) return v;\n"
    "    }\n"
    "  }\n"
    "  return metaKeyLabel(sel, sel.value);\n"
    "}\n"
    "\n"
    "function syncMetaPills() {\n"
    "  const keySel = document.getElementById('rootKey');\n"
    "  const keyName = document.getElementById('keyPillName');\n"
    "  if (keySel && keyName) keyName.textContent = soundingKeyPillLabel(keySel);\n",
    'soundingKeyPillLabel + syncMetaPills header',
)
html = sub_once(
    html,
    "  if (tlKeySel && tlKeyName) tlKeyName.textContent = metaKeyLabel(tlKeySel, tlKeySel.value);",
    "  if (tlKeySel && tlKeyName) tlKeyName.textContent = soundingKeyPillLabel(tlKeySel);",
    'syncMetaPills timeline label',
)

# =====================================================================
# 2. dev/tests/b12-capo-0886.js — проверки главной под новую модель 0.920
# =====================================================================
t_capo = read('dev/tests/b12-capo-0886.js')

t_capo = replace_between(
    t_capo,
    '// 0.886 · Каподастр — кнопка «Капо» рядом со «Строй».',
    "const fs = require('fs');",
    "// 0.886 / 0.920 · Каподастр — кнопка «Капо» рядом со «Строй».\n"
    "//\n"
    "// История 0.886: «при каподастре на 4 ладу аккорд G#m будет обозначаться как\n"
    "// Em» — тогда запись переписывалась вниз на N, а капо поднимал строй обратно.\n"
    "// 0.920 (B-137 п.4, явное решение владельца на R8) пересматривает модель для\n"
    "// капо ПЕСНИ / ГЛАВНОЙ дорожки:\n"
    "//   • после изменения капо аккорды в ячейках НЕ меняются — меняется только\n"
    "//     звучащая тональность на пилюлях (в шапке и на ленте, буквой «Cm» для G#m+4);\n"
    "//   • globalKey и sec.key записи остаются прежними, хваты/пальцы/баррэ, ★ и\n"
    "//     лады записанных нот не сбрасываются и не переписываются;\n"
    "//   • звук хвата поднимается капо-множителем струн ровно на 2^(N/12) (N\n"
    "//     полутонов), при капо 0 частоты возвращаются без переписи записи;\n"
    "//   • неглавные дорожки не тронуты («мы очень скоро уберем дорожки как концепцию…\n"
    "//     не тратим силы впустую»): у неглавной струнной дорожки капо по-прежнему своё\n"
    "//     и её собственная карта аккордов переписывается одна.\n"
    "//\n"
    "// Прогон держит пять вещей:\n"
    "//   1) СТАТИКА: плашка на месте рядом со строем, список 0…12 без окна,\n"
    "//      скрытие на клавишах, одна атомарная запись истории.\n"
    "//   2) МОДЕЛЬ (главная): имена G#m|C#m|D# и globalKey G#m прежние при капо 4;\n"
    "//      пилюля тональности показывает звучащий ключ (Cm); хваты/ноты целы.\n"
    "//   3) ЗВУК: тот же хват на поднятом строе звучит ровно в 2^(N/12) раз выше\n"
    "//      (подъём ровно на N полутонов, без двойного сдвига), на капо 0 возвращается.\n"
    "//   4) ДОРОЖКИ: у неглавной дорожки своё капо, она переписывается одна,\n"
    "//      главная не тронута, ступени считаются в «песенном» мире.\n"
    "//   5) ФАЙЛ И ИСТОРИЯ: поле `capo` дорожки пишется/читается, ноль — нет;\n"
    "//      Ctrl+Z/Ctrl+Y возвращают/ставят капо одним шагом, не трогая запись.\n"
    "//\n"
    "// Запуск: node dev/tests/b12-capo-0886.js\n"
    "\n",
    '0886 header comment',
)

t_capo = replace_between(
    t_capo,
    '  // Е. Двойного сдвига нет: звук считает капо, запись опускается на столько же.',
    "  assert(HTML.includes('getCellDegreeLabel(analysis, capoDegreeChord(chord), key)'),",
    "  // Е. Новая модель 0.920 (B-137 п.4): звук считает капо, запись главной НЕ переписывается.\n"
    "  assert(/const capo = (?:typeof activeCapoFactor === 'function' \\? )?activeCapoFactor\\(\\)/.test(HTML),\n"
    "    'аккомпанемент поднимается на капо активной дорожки');\n"
    "  assert(HTML.includes('function activeCapoFactor()') && HTML.includes('Math.pow(2, activeTrackCapo() / 12)'),\n"
    "    'множитель ровно 2^(N/12)');\n"
    "  assert(!/function songStringFreqs\\(\\)[\\s\\S]{0,400}songCapoFactor\\(\\)/.test(HTML),\n"
    "    'аккомпанемент берёт множитель активной дорожки (у главной он равен капо песни)');\n"
    "  assert(!HTML.includes('function transposeSongNotation('),\n"
    "    'переписывающей запись песни функции transposeSongNotation больше нет');\n"
    "  {\n"
    "    const i0 = HTML.indexOf('function applySongCapoChange(');\n"
    "    const i1 = HTML.indexOf('window.applySongCapoChange = applySongCapoChange;', i0);\n"
    "    const block = i0 > 0 && i1 > i0 ? HTML.slice(i0, i1) : '';\n"
    "    assert(block.includes('songCapo = want;'), 'капо главной меняет songCapo');\n"
    "    assert(!block.includes('transposeChord(') && !block.includes('ev.chord') && !block.includes('globalKey ='),\n"
    "      'капо главной не меняет ни ev.chord, ни globalKey');\n"
    "    assert(!block.includes('ev.fingering') && !block.includes('fingers') && !block.includes('ev.notes'),\n"
    "      'капо главной не сбрасывает ручные хваты/пальцы и не трогает ноты');\n"
    "    assert(!block.includes('T.setCapo('), 'и не вызывает Tracks.setCapo (главной хваты не чистятся)');\n"
    "  }\n"
    "\n"
    "  // Ж. Ступени по-прежнему считаются в «песенном» мире (у главной сдвиг 0).\n",
    '0886 static new capo model checks',
)

t_capo = replace_between(
    t_capo,
    '  // --- 2. Модель: запись переписана вниз, тональность тоже ------------------',
    '  // --- 6. Свой капо у неглавной дорожки ------------------------------------',
    "  // --- 2. Модель: запись главной прежняя, звучащая тональность на пилюле ----\n"
    "  const keyPillText = () => doc.getElementById('keyPillName').textContent;\n"
    "  const tlKeyPillText = () => doc.getElementById('tlKeyPillName').textContent;\n"
    "  {\n"
    "    assert.deepStrictEqual(chords(), ['G#m', 'C#m', 'D#', ''],\n"
    "      'капо 4 на главной НЕ переписывает аккорды: остаётся G#m, C#m, D#');\n"
    "    assert.strictEqual(key(), 'G#m', 'внутренний globalKey остаётся прежним (G#m)');\n"
    "    assert.strictEqual(w.eval('sections[0].key'), 'G#m', 'и тональность секции sec.key не меняется');\n"
    "    assert.strictEqual(w.eval(`document.getElementById('rootKey').value`), 'G#m',\n"
    "      'скрытый селектор #rootKey держит записанный ключ');\n"
    "    assert.strictEqual(w.eval('songCapo'), 4, 'у главной дорожки капо живёт в песне (songCapo = 4)');\n"
    "    const inputs = JSON.parse(w.eval(`JSON.stringify([...document.querySelectorAll('#sectionsContainer .chord-input')].map(i => i.value))`));\n"
    "    assert.deepStrictEqual(inputs.slice(0, 3), ['G#m', 'C#m', 'D#'], 'в клетках сетки стоят прежние имена');\n"
    "    assert.strictEqual(shapeOf(0), shapeBefore, 'хват первой ячейки не переподбирался под новое имя');\n"
    "    assert.strictEqual(keyPillText(), 'Cm', 'пилюля тональности в шапке показывает звучащий ключ: G#m + 4 п. = Cm');\n"
    "    assert.strictEqual(tlKeyPillText(), 'Cm', 'и пилюля тональности на ленте показывает тот же звучащий Cm');\n"
    "    ok('Модель 0.920: имена и globalKey в записи прежние, пилюля тональности звучащая');\n"
    "  }\n"
    "\n"
    "  // --- 3. Звук поднимается капо ровно на +4 полутона (при том же хвате) ------\n"
    "  {\n"
    "    const freqsAfter = freqsOf(0);\n"
    "    assert.strictEqual(freqsAfter.length, freqsBefore.length, 'на том же хвате звучат те же 6 струн');\n"
    "    freqsBefore.forEach((f, idx) => {\n"
    "      assert(Math.abs(freqsAfter[idx] - f * Math.pow(2, 4 / 12)) < 0.01,\n"
    "        `струна ${idx}: звук поднят ровно на 2^(4/12) (было ${f} Гц, стало ${freqsAfter[idx]} Гц)`);\n"
    "    });\n"
    "    const ratio = w.eval(`songStringFreqs()[0] / noteToFrequency(b39GuitarTuningNotes()[0])`);\n"
    "    assert(Math.abs(ratio - Math.pow(2, 4 / 12)) < 1e-6, 'строй поднят ровно на 2^(4/12) — без двойного сдвига');\n"
    "    ok('Звук: прежний хват на капо 4 звучит ровно на +4 полутона выше своего звука на капо 0');\n"
    "  }\n"
    "\n"
    "  // --- 4. История: один шаг на включение, один на выключение ---------------\n"
    "  {\n"
    "    w.eval('undoEdit()');\n"
    "    await sleep(200);\n"
    "    assert.deepStrictEqual(chords(), ['G#m', 'C#m', 'D#', ''], 'Ctrl+Z оставил запись прежней');\n"
    "    assert.strictEqual(key(), 'G#m', 'и globalKey');\n"
    "    assert.strictEqual(w.eval('songCapo'), 0, 'и вернул каподастр в 0 одним шагом');\n"
    "    assert.strictEqual(pillName(), 'без каподастра', 'плашка снова «без каподастра»');\n"
    "    assert.strictEqual(keyPillText(), 'G#m', 'подпись тональности вернулась к записанному G#m за 1 шаг');\n"
    "    assert.strictEqual(tlKeyPillText(), 'G#m', 'и на ленте тоже');\n"
    "    assert.deepStrictEqual(freqsOf(0), freqsBefore, 'и звук сразу вернулся к исходному');\n"
    "    w.eval('redoEdit()');\n"
    "    await sleep(200);\n"
    "    assert.strictEqual(w.eval('songCapo'), 4, 'Ctrl+Y вернул капо 4 одним шагом');\n"
    "    assert.deepStrictEqual(chords(), ['G#m', 'C#m', 'D#', ''], 'и запись при этом по-прежнему не переписана');\n"
    "    assert.strictEqual(key(), 'G#m', 'globalKey не изменился');\n"
    "    assert.strictEqual(keyPillText(), 'Cm', 'звучащая подпись снова Cm');\n"
    "    ok('История: включение и выключение капо — по одному шагу, запись не трогается');\n"
    "  }\n"
    "\n"
    "  // --- 5. Выключение капо и целость ручных хватов и ладов нот --------------\n"
    "  {\n"
    "    w.eval('setActiveTrackCapo(0)');\n"
    "    await sleep(200);\n"
    "    assert.deepStrictEqual(chords(), ['G#m', 'C#m', 'D#', ''], 'снятие капо оставило прежние имена');\n"
    "    assert.strictEqual(key(), 'G#m', 'и globalKey');\n"
    "    assert.strictEqual(pillName(), 'без каподастра', 'плашка снова «без каподастра»');\n"
    "    assert.deepStrictEqual(freqsOf(0), freqsBefore, 'и звук снова тот же');\n"
    "\n"
    "    // Ручной хват и записанные ноты ячейки: при капо 4 лады НЕ сдвигаются\n"
    "    // и ни одна нота НЕ удаляется (прежний transposeSongNotation убирал это).\n"
    "    w.eval(`\n"
    "      sections[0].squares[0].events[0].fingering = '4,6,6,4,4,4';\n"
    "      sections[0].squares[0].events[0].notes = [\n"
    "        { start: 0, dur: 0.5, string: 3, fret: 2 },\n"
    "        { start: 0.5, dur: 0.5, string: 2, fret: 3 }\n"
    "      ];\n"
    "      render();\n"
    "    `);\n"
    "    await sleep(120);\n"
    "    w.eval('setSongCapoFromUi(4)');\n"
    "    await sleep(200);\n"
    "    assert.strictEqual(w.eval('songCapo'), 4, 'селектор капо песни поставил songCapo = 4');\n"
    "    assert.deepStrictEqual(chords(), ['G#m', 'C#m', 'D#', ''], 'и тоже не переписал имена');\n"
    "    assert.strictEqual(w.eval('sections[0].squares[0].events[0].fingering'), '4,6,6,4,4,4',\n"
    "      'ручной хват ячейки сохранён на том же ладу формы');\n"
    "    assert.deepStrictEqual(\n"
    "      JSON.parse(w.eval(`JSON.stringify(sections[0].squares[0].events[0].notes.map(n => n.fret))`)),\n"
    "      [2, 3],\n"
    "      'лады ev.notes НЕ сдвинуты на −4 и ни одна нота не удалена');\n"
    "    w.eval('setSongCapoFromUi(0)');\n"
    "    await sleep(200);\n"
    "    assert.strictEqual(w.eval('songCapo'), 0, 'капо снят через UI');\n"
    "    assert.deepStrictEqual(freqsOf(0), freqsBefore, 'и после капо 4 → 0 звук первой формы вернулся');\n"
    "    ok('Выключение капо и ноты: лады неизменны, ничего не удалено, звук вернулся при 0');\n"
    "  }\n"
    "\n",
    '0886 live blocks 2-5 for new model',
)

# Блок 6 проверяет неглавную укулеле и `key()` = G#m, а перед ним в новом блоке 5
# мы оставили songCapo = 0, флажки fingering/notes на events[0]. В блоке 6
# chords() = ['G#m','C#m','D#',''] и key() = 'G#m' — совместимо. Однако в блоке 6
# тест добавляет укулеле и ставит ему капо 4 -> капо активной дорожки 4 не главный:
# pillName() покажет «каподастр на 4 ладу» — старый блок проверяет это как раньше.
# Единственное: у нас в блоке 5 на ev[0] оставлен fingering = shapeBefore и notes —
# сбросим ev.notes после проверки в конце блока 5? Лучше убрать notes в блоке 5,
# чтобы ячейка снова показывала имя G#m и ничего не влияло на блок 6:
t_capo = sub_once(
    t_capo,
    "    assert.deepStrictEqual(freqsOf(0), freqsBefore, 'и после капо 4 → 0 звук первой формы вернулся');\n",
    "    w.eval(`delete sections[0].squares[0].events[0].notes; render();`);\n"
    "    assert.deepStrictEqual(freqsOf(0), freqsBefore, 'и после капо 4 → 0 звук первой формы вернулся');\n",
    'clean notes after notes check',
)

# Блок 8: микшер/UI на главной ставит капо песни, но не переписывает запись
t_capo = replace_between(
    t_capo,
    '  // --- 8. Микшер и API: из интерфейса — то же значение, что и плашка -----',
    "  assert(!errors.length, 'по ходу прогона ошибок нет: '",
    "  // --- 8. Микшер и API: UI ставит капо песни (звук), запись не переписывает ---\n"
    "  {\n"
    "    const guitarId = w.eval(`window.StruChordTracks.state().tracks[0].id`);\n"
    "    w.eval(`window.StruChordTracks.setActive(${guitarId}); render(); resetHistory();`);\n"
    "    await sleep(200);\n"
    "    assert.deepStrictEqual(chords(), ['G#m', 'C#m', 'D#', ''], 'перед проверкой запись исходная');\n"
    "    w.eval('setSongCapoFromUi(2)');\n"
    "    await sleep(250);\n"
    "    assert.strictEqual(w.eval('songCapo'), 2, 'выбор в UI ставит капо песни');\n"
    "    assert.deepStrictEqual(chords(), ['G#m', 'C#m', 'D#', ''],\n"
    "      'и НЕ переписывает запись: G#m | C#m | D# остаются как были');\n"
    "    assert.strictEqual(key(), 'G#m', 'записанная тональность тоже на месте');\n"
    "    assert.strictEqual(doc.getElementById('keyPillName').textContent, 'Am',\n"
    "      'а пилюля показывает звучащую тональность: G#m + 2 п. = Am');\n"
    "    w.eval('undoEdit()');\n"
    "    await sleep(200);\n"
    "    assert.deepStrictEqual(chords(), ['G#m', 'C#m', 'D#', ''], 'одна отмена возвращает всё');\n"
    "    assert.strictEqual(w.eval('songCapo'), 0, 'и капо песни');\n"
    "    w.eval('setSongCapo(2)');\n"
    "    await sleep(250);\n"
    "    assert.deepStrictEqual(chords(), ['G#m', 'C#m', 'D#', ''],\n"
    "      'программный setSongCapo (0.631) тоже только поднимает звук');\n"
    "    assert(Math.abs(w.eval('songStringFreqs()[0] / noteToFrequency(b39GuitarTuningNotes()[0])') - Math.pow(2, 2 / 12)) < 1e-6,\n"
    "      'и его звук считается от капо песни');\n"
    "    w.eval('setSongCapo(0)');\n"
    "    await sleep(150);\n"
    "    ok('Микшер/UI и API: капо главной поднимает звук и не меняет запись');\n"
    "  }\n"
    "\n",
    '0886 block 8 UI capo keeps recording',
)

# =====================================================================
# 3. dev/tests/starred-fingering-0909-tooltip-browser.js — только числа ширины/viewBox
# =====================================================================
t_star = read('dev/tests/starred-fingering-0909-tooltip-browser.js')
star_subs = [
    ('ширина карточки НЕ скачет и равна 10rem (160 / 200 / 240 px)',
     'ширина карточки НЕ скачет и равна 9rem (144 / 180 / 216 px)', 'header 9rem'),
    ('★ присутствует, тултип компактный (viewBox 0 5 116 175), ширина карточки',
     '★ присутствует, тултип компактный (viewBox 0 5 108 175), ширина карточки', 'header uke vb'),
    ('всегда 8.5rem (136 / 170 / 204 px)',
     'всегда 8rem (128 / 160 / 192 px)', 'header 8rem'),
    ('const expW = 10 * remPx;', 'const expW = 9 * remPx;', 'guitar expW 9rem'),
    ('никакого скачка 180↔200', 'никакого скачка ширины от Nfr', 'text no jump'),
    ("assert.strictEqual(mAmVariants.tipW, 200, 'библиотечный Am тоже имеет ширину 200px при масштабе 125%');",
     "assert.strictEqual(mAmVariants.tipW, 180, 'библиотечный Am тоже имеет ширину 180px при масштабе 125%');",
     'Am tipW 180 at 125%'),
    ('const expW = 8.5 * remPx;', 'const expW = 8 * remPx;', 'uke expW 8rem'),
    ('// Самый жёсткий по ширине вариант имени — длинный слэш C#m7b5/G# на карточке шириной 8.5rem:',
     '// Самый жёсткий по ширине вариант имени — длинный слэш C#m7b5/G# на карточке шириной 8rem:', 'comment uke 8rem'),
    ('`[uke ${ut} ${pct}%] длинный слэш C#m7b5/G# на ширине 8.5rem`',
     '`[uke ${ut} ${pct}%] длинный слэш C#m7b5/G# на ширине 8rem`', 'label uke 8rem'),
    ("assert(pinnedOpenW.viewBox === '0 5 140 175', 'перед закрепом главный тултип показывает компактный гриф');",
     "assert(pinnedOpenW.viewBox === '0 5 124 175', 'перед закрепом главный тултип показывает компактный гриф');",
     'compact vb 0 5 124 175'),
    ("assert(m390.tipW === 200 && m390.star, 'на мобильных 390px главный тултип с ★ открыт со стандартной компактной шириной 200px');",
     "assert(m390.tipW === 180 && m390.star, 'на мобильных 390px главный тултип с ★ открыт со стандартной компактной шириной 180px');",
     '390px 180'),
    ('mf.tipW === 200, `на file:// главный тултип с ★ компактный (ширина ${mf.tipW}px)`',
     'mf.tipW === 180, `на file:// главный тултип с ★ компактный (ширина ${mf.tipW}px)`', 'file:// 180'),
]
for old, new, label in star_subs:
    t_star = sub_once(t_star, old, new, 'star ' + label)

# =====================================================================
# 4. dev/tests/b34-tooltip-zoom.js — живой блок (4) вместо счётчика имён
# =====================================================================
t_b34 = read('dev/tests/b34-tooltip-zoom.js')
t_b34 = replace_between(
    t_b34,
    '    // (4) Планировщик передает ячейку-якорь (статическая проверка вызовов).',
    '    de.getBoundingClientRect = origRect;\n  }\n\n  console.log(bad',
    "    // (4) Живая передача ячейки-якоря при показе превью (#preview-tooltip).\n"
    "    // Раньше здесь считалась дословная строка «positionPreviewTooltip(mainTooltip,\n"
    "    // previewEl, previewWrapper)» (3 раза) из старого планировщика превью. Сейчас\n"
    "    // превью рисует ветка isPreview внутри showFingeringTooltip, и positionPreviewTooltip\n"
    "    // вызывается с (mainTooltip, tooltipEl, wrapper) — где wrapper это и есть ячейка-якорь.\n"
    "    // По правилу | 41 | проверяем живое поведение: вызываем настоящий показ превью и\n"
    "    // смотрим, какие аргументы реально переданы в positionPreviewTooltip.\n"
    "    const prevProbe = w.eval(`(function () {\n"
    "      const wrap = document.querySelector('.chord-wrapper .chord-input') ? document.querySelector('.chord-wrapper') : null;\n"
    "      if (!wrap) return { hasWrap: false, log: [], disp: '' };\n"
    "      const input = wrap.querySelector('.chord-input');\n"
    "      const name = (input && input.value.trim()) || 'Am';\n"
    "      const prevTipEl = document.getElementById('preview-tooltip');\n"
    "      prevTipEl.style.display = 'none';\n"
    "      prevTipEl.style.opacity = '';\n"
    "      const orig = positionPreviewTooltip;\n"
    "      const log = [];\n"
    "      positionPreviewTooltip = function (m, p, anchor) {\n"
    "        log.push({\n"
    "          mainOk: !!(m && m.id === 'fingering-tooltip'),\n"
    "          prevOk: !!(p && p.id === 'preview-tooltip'),\n"
    "          anchorOk: !!(anchor && anchor === wrap && anchor.isConnected)\n"
    "        });\n"
    "        return orig.apply(this, arguments);\n"
    "      };\n"
    "      try {\n"
    "        showFingeringTooltip(name, wrap, true);\n"
    "      } finally {\n"
    "        positionPreviewTooltip = orig;\n"
    "      }\n"
    "      return { hasWrap: true, log: log, disp: prevTipEl.style.display };\n"
    "    })()`);\n"
    "    ok('ячейка для живого показа превью найдена', prevProbe.hasWrap, '');\n"
    "    ok('живой показ превью вызывает positionPreviewTooltip', prevProbe.log.length > 0, String(prevProbe.log.length));\n"
    "    ok('positionPreviewTooltip при показе превью получает главный тултип, превью и ячейку-якорь',\n"
    "       prevProbe.log.length > 0 && prevProbe.log.every((c) => c.mainOk && c.prevOk && c.anchorOk),\n"
    "       JSON.stringify(prevProbe.log));\n"
    "    ok('превью с ячейкой-якорем остаётся показанным, а не гаснет от нулевого ректа',\n"
    "       prevProbe.disp === 'block', prevProbe.disp);\n\n",
    'b34 live block (4)',
)

# Проверяем, что тестовые инварианты не разорваны правками
assert t_star.count('const expW = 9 * remPx;') == 1
assert t_star.count('const expW = 8 * remPx;') == 1
assert '8.5rem' not in t_star, 'в star-тесте остался 8.5rem'
assert '10rem (160' not in t_star, 'в star-тесте остался старый комментарий 10rem'
assert '10 * remPx' not in t_star and '8.5 * remPx' not in t_star

# Записываем всё одним пакетом только когда все замены прошли
write('STRUCHORD.html', html)
write('dev/tests/b12-capo-0886.js', t_capo)
write('dev/tests/starred-fingering-0909-tooltip-browser.js', t_star)
write('dev/tests/b34-tooltip-zoom.js', t_b34)
print('OK: STRUCHORD.html и 3 тестовых файла пропатчены (B-137 пп.1–4).')
