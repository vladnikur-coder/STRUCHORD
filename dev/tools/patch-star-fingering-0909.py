#!/usr/bin/env python3
"""
0.909 · «★ хвата (итерация)» — доработка волны ★ поверх ветки arena/88a0f764-struchord.

Что делает патч (см. ROADMAP.md, строка «★ хвата (итерация)»):
1. Геометрия ГЛАВНОГО тултипа гитары/укулеле (#fingering-tooltip, не preview):
   - сокращает пустой просвет между названием аккорда и верхом аппликатуры:
     у компактного содержимого gap 0.125rem (вместо 0.25rem), margin-top у контейнера
     грифа 0 (вместо 0.5rem у #fingering-tooltip), плюс срезаются 5 юнитов пустого
     viewBox сверху (topTrim = 5 — поднимаются только пустые единицы над порожком,
     ✕ начинается у y≈12 юнитов, его текстовый бокс ~y≈6.2, кольцо ○ на cy=19 с r=4 —
     ничего из рисунка не обрезается и не сжимается).
     Итог при root 20px (--ui-scale: 125): высота карточки 282.5px -> 263.75px;
     расстояние от низа строки имени до кольца ○ падает с ~34px до ~15px.
   - ширина окна постоянная (не скачет 180 ↔ 200px на гитаре и 150 ↔ 170px на укулеле
     при появлении/исчезновении подписи Nfr): колонка padLeft = 30 юнитов под Nfr
     резервируется всегда, ширина сетки fretWidth (90 юнитов у гитары, 66 у укулеле)
     и масштаб юнита в пикселях не меняются — штатная ширина 0.908 с Nfr
     (200px у гитары / 170px у укулеле при scale 125) для любого хвата и любого ★.
   - кнопки ‹ › ✎ (`.tooltip-controls` с bottom: 0) и виджет ритма остаются на прежнем
     месте относительно нижней линии сетки (запас снизу viewBox не трогается).
2. ★ остаётся `position: absolute` вне потока (высоты не добавляет), размер кнопки
   прежний `1.375rem` (`27.5px` при scale 125), прижата к верхнему правому углу
   (`top: 0.1rem; right: 0.1rem`) — выше ✕/○ и справа от названия аккорда.
   Закреп, лента «Сейчас», превью (#preview-tooltip) и клавиши (.b39-keys-svg)
   получают renderFingeringSVG без compactTip — их SVG байт-в-байт как в 0.908.
3. Хранение ★:
   - song.starredFingerings остаётся в JSON песни при «Сохранить» и в экспорте
     .struchord (было в прототипе, поле пишется только при наличии ★).
   - Добавлен ключ localStorage 'starredFingerings' — черновик ★ текущей песни:
     * поставил/снял ★ на песне, открытой из библиотеки, без «Сохранить» → запись
       синхронно обновляется; когда ★ в песне 0 — ключ в LS удаляется вовсе;
     * перезагрузил страницу и заново открыл ТУ ЖЕ запись из библиотеки
       (window.loadSong(index)) → черновик применяется, если его fingerprint
       совпадает с отпечатком этой записи в библиотеке (библиотечный JSON при этом
       не менялся, несохранённые ★ именно черновика и восстанавливаются);
     * открыл ДРУГУЮ запись библиотеки → её ★ строго из её JSON, чужой черновик не
       применяется, LS-запись обновляется под открытую песню (или удаляется при 0 ★);
     * открыл НОВУЮ песню (startNewSongFromHome/clearAll) или песню ИЗ ФАЙЛА
       (.struchord JSON / замена при импорте GP/MIDI) → ★ строго из её JSON (у новой
       пустые), LS-черновик очищается и при открытии не применяется; черновики без
       отпечатка библиотеки никогда не применяются при loadSong;
     * отмена «Не сохранять» (restoreSavedSongOrClear) и сброс (clearAll) тоже
       очищают LS-черновик; Undo/Redo синхронизируют LS с восстановленной Map.
   - Приоритет хвата и мягкий сосед в setManualInputChord не меняются (подтверждено).
4. Версия STRUCHORD.html -> 0.909 и CACHE_NAME в sw.js -> 'struchord-v909'.

Запуск из корня репо: python3 dev/tools/patch-star-fingering-0909.py
"""
from pathlib import Path


def replace_once(text: str, old: str, new: str, label: str) -> str:
    n = text.count(old)
    if n != 1:
        raise SystemExit(f"Патч остановлен ({label}): ожидалось 1 совпадение, найдено {n}")
    return text.replace(old, new, 1)


def main() -> None:
    root = Path(__file__).resolve().parents[2]
    html_path = root / "STRUCHORD.html"
    sw_path = root / "sw.js"

    s = html_path.read_text(encoding="utf-8")

    # 1. Видимая версия в шапке.
    s = replace_once(
        s,
        '<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.908</span>',
        '<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.909</span>',
        "html version",
    )

    # 2. CSS: компактный просвет между именем и аппликатурой только для класса
    # .is-compact-fret-tip на .fingering-content внутри #fingering-tooltip.
    s = replace_once(
        s,
        ".fingering-content {\n"
        "  display: flex;\n"
        "  flex-direction: column;\n"
        "  align-items: center;\n"
        "  gap: 0.25rem;\n"
        "}",
        ".fingering-content {\n"
        "  display: flex;\n"
        "  flex-direction: column;\n"
        "  align-items: center;\n"
        "  gap: 0.25rem;\n"
        "}\n"
        "/* 0.909 (★ хвата): убран лишний воздух между названием и верхом аппликатуры\n"
        "   только в главном тултипе гитары/укулеле (класс ставит showFingeringTooltip).\n"
        "   Превью (#preview-tooltip), закреп, лента и клавиши (.b39-keys-svg) класс не получают. */\n"
        "#fingering-tooltip .fingering-content.is-compact-fret-tip {\n"
        "  gap: 0.125rem;\n"
        "}\n"
        "#fingering-tooltip .fingering-content.is-compact-fret-tip .fingering-svg-container {\n"
        "  margin-top: 0;\n"
        "}",
        "css compact tooltip",
    )

    # 3. CSS: ★ к верхнему правому углу, размер 1.375rem прежний, слой абсолютный.
    s = replace_once(
        s,
        "#fingering-tooltip .tooltip-star-btn {\n"
        "  position: absolute;\n"
        "  top: 0.25rem;\n"
        "  right: 0.3125rem;",
        "#fingering-tooltip .tooltip-star-btn {\n"
        "  position: absolute;\n"
        "  top: 0.1rem;\n"
        "  right: 0.1rem;",
        "css star corner",
    )

    # 4. renderFingeringSVG: опция opts.compactTip (по умолчанию false -> прежний вывод).
    s = replace_once(
        s,
        "  const padLeft = indicatorFret !== null ? 30 : 14;\n"
        "  const width = padLeft + fretWidth + padRight;",
        "  // 0.909 (★ хвата): в главном тултипе (compactTip) колонка под Nfr слева\n"
        "  // резервируется всегда (padLeft = 30), чтобы ширина окна не зависела от наличия\n"
        "  // подписи Nfr, а ширина самой сетки (fretWidth) оставалась штатной и не сжималась.\n"
        "  const compactTip = !!(opts && opts.compactTip);\n"
        "  const padLeft = compactTip || indicatorFret !== null ? 30 : 14;\n"
        "  const width = padLeft + fretWidth + padRight;",
        "svg padLeft compact",
    )
    s = replace_once(
        s,
        '  const displayWidthRem = ((width * scale) / 16).toFixed(4);\n'
        '  const displayHeightRem = ((height * scale) / 16).toFixed(4);\n'
        '  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${(width * scale).toFixed(4)}" height="${(height * scale).toFixed(4)}" style="width:${displayWidthRem}rem;height:${displayHeightRem}rem" viewBox="0 0 ${width} ${height}">`;',
        "  // У компактного тултипа срезаем 5 пустых юнитов viewBox сверху: ✕ и ○ лежат\n"
        "  // заметно ниже (центр на y=19, видимый верх ✕ ~y=12), а CSS-высота и высота\n"
        "  // viewBox уменьшены на одну и ту же величину -> масштаб в px и ширина в 1:1.\n"
        "  const topTrim = compactTip ? 5 : 0;\n"
        "  const viewHeight = height - topTrim;\n"
        "  const displayWidthRem = ((width * scale) / 16).toFixed(4);\n"
        "  const displayHeightRem = ((viewHeight * scale) / 16).toFixed(4);\n"
        '  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${(width * scale).toFixed(4)}" height="${(viewHeight * scale).toFixed(4)}" style="width:${displayWidthRem}rem;height:${displayHeightRem}rem" viewBox="0 ${topTrim} ${width} ${viewHeight}">`;',
        "svg viewBox trim",
    )

    # 5. showFingeringTooltip: ставим/снимаем класс и передаём compactTip только
    # для главного не-клавишного тултипа.
    s = replace_once(
        s,
        "  const renderContent = (shape, shownBarreOff, shownFingers) => {\n"
        "    const content = tooltipEl.querySelector('.fingering-content');\n"
        "    if (!content) return;",
        "  const renderContent = (shape, shownBarreOff, shownFingers) => {\n"
        "    const content = tooltipEl.querySelector('.fingering-content');\n"
        "    if (!content) return;\n"
        "    content.classList.remove('is-compact-fret-tip');",
        "renderContent remove class",
    )
    s = replace_once(
        s,
        "    const svg = renderFingeringSVG(shape, 30, { barreOff: barreOffForShape, customFingers: fingersForShape, chord: chordName, cellKey: b39CellKey }) || '';",
        "    const compactFretTip = !isPreview && !isKeysMode &&\n"
        "      (!activeGuitar || activeGuitar.instrument === 'guitar' || activeGuitar.instrument === 'ukulele');\n"
        "    const svg = renderFingeringSVG(shape, 30, { barreOff: barreOffForShape, customFingers: fingersForShape, chord: chordName, cellKey: b39CellKey, compactTip: compactFretTip }) || '';",
        "tooltip renderFingeringSVG opts",
    )
    s = replace_once(
        s,
        "    content.innerHTML = html;\n\n    // Анимация шагов",
        "    content.innerHTML = html;\n"
        "    content.classList.toggle('is-compact-fret-tip', compactFretTip);\n\n"
        "    // Анимация шагов",
        "renderContent toggle class",
    )

    # 6. Клик по ★: сразу синхронизируем LS-черновик (не дожидаясь таймеров истории).
    s = replace_once(
        s,
        "        }, { history: 'atomic', quiet: true });\n"
        "        updateStarTooltipButton(starBtnEl, starredTooltipActive(tipTrackId, starChordForTip, cleanStarShape, cleanBarre));",
        "        }, { history: 'atomic', quiet: true });\n"
        "        if (typeof window.syncStarredDraftToLocalStorage === 'function') window.syncStarredDraftToLocalStorage();\n"
        "        updateStarTooltipButton(starBtnEl, starredTooltipActive(tipTrackId, starChordForTip, cleanStarShape, cleanBarre));",
        "star click ls sync",
    )

    # 7. Сброс песни (clearAll, сюда же ведёт startNewSongFromHome): чистим LS-черновик.
    s = replace_once(
        s,
        "    if (typeof window.clearLibrarySongOrigin === 'function') window.clearLibrarySongOrigin();",
        "    if (typeof window.clearLibrarySongOrigin === 'function') window.clearLibrarySongOrigin();\n"
        "    if (typeof window.clearStarredDraftToLocalStorage === 'function') window.clearStarredDraftToLocalStorage();",
        "clearAll ls clear",
    )

    # 8. Черновик в localStorage: хелперы внутри большого IIFE хранилища песен,
    # где доступны listSongs, librarySongOrigin, librarySongFingerprint,
    # findLibrarySongOriginIndex и санитайзеры SONG_LIMITS/cloneSafeShape/... .
    s = replace_once(
        s,
        "  // ---------- ЗАГРУЗКА ИЗ LOCALSTORAGE ----------\n"
        "  window.loadSong = function (index) {",
        "  // ---------- ЧЕРНОВИК ★ В LOCALSTORAGE (0.909) ----------\n"
        "  // JSON песни хранит сохранённые ★ (song.starredFingerings при «Сохранить» и\n"
        "  // в .struchord). Ключ localStorage 'starredFingerings' — отдельный черновик ★\n"
        "  // текущей песни. Черновик с отпечатком записи библиотеки применяется только при\n"
        "  // открытии ИМЕННО той записи из библиотеки (проверка по fingerprint = строке\n"
        "  // JSON записи в библиотеке, поэтому работает и после перезагрузки страницы).\n"
        "  // В песне 0 ★ -> ключа в localStorage нет вовсе.\n"
        "  const STARRED_DRAFT_LS_KEY = 'starredFingerings';\n"
        "\n"
        "  function clearStarredDraftToLocalStorage() {\n"
        "    try { localStorage.removeItem(STARRED_DRAFT_LS_KEY); } catch (e) {}\n"
        "  }\n"
        "\n"
        "  function cleanStarredDraftItems(rawItems) {\n"
        "    const out = [];\n"
        "    if (!Array.isArray(rawItems)) return out;\n"
        "    const seen = new Set();\n"
        "    rawItems.slice(0, 2000).forEach((entry) => {\n"
        "      if (!Array.isArray(entry) || typeof entry[0] !== 'string' || !entry[0]) return;\n"
        "      const key = entry[0].slice(0, SONG_LIMITS.MAX_TEXT);\n"
        "      if (seen.has(key)) return;\n"
        "      const isUkeStar = key.indexOf('@uke:') !== -1;\n"
        "      const rawV = entry[1];\n"
        "      const isObjV = !!(rawV && typeof rawV === 'object' && !Array.isArray(rawV));\n"
        "      const rawShape = isObjV ? rawV.shape : (Array.isArray(rawV) ? rawV : null);\n"
        "      const safeSh = cloneSafeShape(rawShape, isUkeStar);\n"
        "      if (!safeSh) return;\n"
        "      const item = { shape: safeSh };\n"
        "      const bo = asSafeBarreOff(isObjV ? rawV.barreOff : null);\n"
        "      const fg = asSafeFingers(isObjV ? rawV.fingers : null, isUkeStar ? 4 : 6);\n"
        "      if (bo) item.bo === undefined && (item.barreOff = bo);\n"
        "      if (fg) item.fingers = fg;\n"
        "      seen.add(key);\n"
        "      out.push([key, item]);\n"
        "    });\n"
        "    return out;\n"
        "  }\n"
        "\n"
        "  function syncStarredDraftToLocalStorage() {\n"
        "    try {\n"
        "      if (starredFingerings.size === 0) {\n"
        "        localStorage.removeItem(STARRED_DRAFT_LS_KEY);\n"
        "        return;\n"
        "      }\n"
        "      const items = [];\n"
        "      starredFingerings.forEach((v, k) => {\n"
        "        if (typeof k !== 'string' || !k || !v || !Array.isArray(v.shape)) return;\n"
        "        const item = { shape: v.shape.slice() };\n"
        "        if (v.barreOff && v.barreOff.length) item.barreOff = v.barreOff.slice();\n"
        "        if (v.fingers && v.fingers.length) item.fingers = v.fingers.slice();\n"
        "        items.push([k, item]);\n"
        "      });\n"
        "      if (!items.length) {\n"
        "        localStorage.removeItem(STARRED_DRAFT_LS_KEY);\n"
        "        return;\n"
        "      }\n"
        "      // fingerprint есть только у песни, открытой из библиотеки (librarySongOrigin\n"
        "      // не пуст и запись ещё совпадает с источником в библиотеке). Черновик с\n"
        "      // fingerprint: null никогда не применяется при loadSong — только хранит\n"
        "      // текущие ★ новой/файловой песни, пока в ней не обнулились.\n"
        "      let fingerprint = null;\n"
        "      if (librarySongOrigin) {\n"
        "        const list = listSongs();\n"
        "        const idx = findLibrarySongOriginIndex(list);\n"
        "        if (idx >= 0) fingerprint = librarySongFingerprint(list[idx]);\n"
        "      }\n"
        "      localStorage.setItem(STARRED_DRAFT_LS_KEY, JSON.stringify({ fingerprint, items }));\n"
        "    } catch (e) {}\n"
        "  }\n"
        "\n"
        "  function applyStarredDraftForLibrarySong(song) {\n"
        "    let draft = null;\n"
        "    try {\n"
        "      const raw = localStorage.getItem(STARRED_DRAFT_LS_KEY);\n"
        "      if (raw) draft = JSON.parse(raw);\n"
        "    } catch (e) {\n"
        "      draft = null;\n"
        "      clearStarredDraftToLocalStorage();\n"
        "    }\n"
        "    const fp = librarySongFingerprint(song);\n"
        "    // Чужой черновик (другой fingerprint или fingerprint: null) НЕ применяем:\n"
        "    // starredFingerings уже заполнен строго из song.starredFingerings в loadSongFromObject.\n"
        "    const items = draft && typeof draft.fingerprint === 'string' && draft.fingerprint &&\n"
        "      fp !== null && draft.fingerprint === fp && Array.isArray(draft.items)\n"
        "      ? cleanStarredDraftItems(draft.items)\n"
        "      : null;\n"
        "    if (items) {\n"
        "      starredFingerings.clear();\n"
        "      for (const pair of items) starredFingerings.set(pair[0], pair[1]);\n"
        "    }\n"
        "    // LS-запись остаётся под текущую открытую из библиотеки песню (или исчезает при 0 ★).\n"
        "    syncStarredDraftToLocalStorage();\n"
        "  }\n"
        "\n"
        "  window.syncStarredDraftToLocalStorage = syncStarredDraftToLocalStorage;\n"
        "  window.clearStarredDraftToLocalStorage = clearStarredDraftToLocalStorage;\n"
        "\n"
        "  // ---------- ЗАГРУЗКА ИЗ LOCALSTORAGE ----------\n"
        "  window.loadSong = function (index) {",
        "draft helpers",
    )

    # Уберём лишнюю сложность в строке barreOff (оставим каноническую простую форму).
    s = replace_once(
        s,
        "      if (bo) item.bo === undefined && (item.barreOff = bo);",
        "      if (bo) item.barreOff = bo;",
        "draft barreOff tidy",
    )

    # 9. window.loadSong — применение черновика при открытии песни из библиотеки.
    s = replace_once(
        s,
        "    if (loadSongFromObject(song, done)) {\n"
        "      rememberLibrarySongOrigin(song, index);\n"
        "      showEditorScreen();\n"
        "      done(song);",
        "    if (loadSongFromObject(song, done)) {\n"
        "      rememberLibrarySongOrigin(song, index);\n"
        "      applyStarredDraftForLibrarySong(song);\n"
        "      showEditorScreen();\n"
        "      done(song);",
        "loadSong apply draft",
    )

    # 10. «Не сохранять» (restoreSavedSongOrClear) — черновик отброшен вместе с правками.
    s = replace_once(
        s,
        "      if (!loadSongFromObject(snapshot)) return false;\n"
        "      markSongSaved();",
        "      if (!loadSongFromObject(snapshot)) return false;\n"
        "      clearStarredDraftToLocalStorage();\n"
        "      markSongSaved();",
        "discard restore ls clear",
    )

    # 11. Сохранение в библиотеку: после записи обновляем отпечаток LS-черновика под
    # новую сохранённую запись (или удаляем ключ, если ★ 0).
    s = replace_once(
        s,
        "      rememberLibrarySongOrigin(storedSongData, savedIndex);\n"
        "      markSongSaved();",
        "      rememberLibrarySongOrigin(storedSongData, savedIndex);\n"
        "      syncStarredDraftToLocalStorage();\n"
        "      markSongSaved();",
        "save library ls sync",
    )

    # 12. Импорт из файла: MIDI, GP и .struchord/JSON — ★ строго из файла, LS чистим.
    s = replace_once(
        s,
        "      if (!song.parts.length) throw new Error('Ни одна выбранная дорожка MIDI не дала нот.');\n"
        "      if (!loadSongFromObject(song)) throw new Error('Приложение не приняло импортированную песню.');\n"
        "      clearLibrarySongOrigin();",
        "      if (!song.parts.length) throw new Error('Ни одна выбранная дорожка MIDI не дала нот.');\n"
        "      if (!loadSongFromObject(song)) throw new Error('Приложение не приняло импортированную песню.');\n"
        "      clearLibrarySongOrigin();\n"
        "      clearStarredDraftToLocalStorage();",
        "midi import ls clear",
    )
    s = replace_once(
        s,
        "      if (!song.sections.length) throw new Error('В файле нет тактов, которые можно поместить в песню.');\n"
        "      if (!loadSongFromObject(song)) throw new Error('Приложение не приняло импортированную песню.');\n"
        "      clearLibrarySongOrigin();",
        "      if (!song.sections.length) throw new Error('В файле нет тактов, которые можно поместить в песню.');\n"
        "      if (!loadSongFromObject(song)) throw new Error('Приложение не приняло импортированную песню.');\n"
        "      clearLibrarySongOrigin();\n"
        "      clearStarredDraftToLocalStorage();",
        "gp import ls clear",
    )
    s = replace_once(
        s,
        "    if (loadSongFromObject(data, done)) {\n"
        "      clearLibrarySongOrigin();\n"
        "      showEditorScreen();",
        "    if (loadSongFromObject(data, done)) {\n"
        "      clearLibrarySongOrigin();\n"
        "      clearStarredDraftToLocalStorage();\n"
        "      showEditorScreen();",
        "json file import ls clear",
    )

    # 13. Undo/Redo — синхронизируем LS-черновик с восстановленной Map.
    s = replace_once(
        s,
        "    historyRestoring = true;\n"
        "    try {\n"
        "      return loadSongFromObject(data);\n"
        "    } finally {",
        "    historyRestoring = true;\n"
        "    try {\n"
        "      const ok = loadSongFromObject(data);\n"
        "      if (ok) syncStarredDraftToLocalStorage();\n"
        "      return ok;\n"
        "    } finally {",
        "undo redo ls sync",
    )

    # Все замены HTML прошли проверку count == 1 — пишем файл целиком один раз.
    html_path.write_text(s, encoding="utf-8")

    sw = sw_path.read_text(encoding="utf-8")
    sw = replace_once(
        sw,
        "const CACHE_NAME = 'struchord-v908';",
        "const CACHE_NAME = 'struchord-v909';",
        "sw.js CACHE_NAME",
    )
    sw_path.write_text(sw, encoding="utf-8")
    print("0.909: STRUCHORD.html и sw.js пропатчены успешно.")


if __name__ == "__main__":
    main()
