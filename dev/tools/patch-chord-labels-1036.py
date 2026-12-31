#!/usr/bin/env python3
"""0.1036: подписи аккордов над тактами в GP5-экспорте (как на скрине владельца).

Владелец: «нужно чтобы аккорд был подписан (как на скрине)» — в Guitar Pro
над тактами должны стоять имена аккордов («F#m», «E»). До 0.1036 GP5-экспорт
подписей не писал вообще: ни билдер модели, ни писатель их не знали.

Формат GP5 (по импортёру alphaTab, ia>=500, readBeat/readChord): заголовок
бита бит 0x02 — аккорд; далее запись: 17 служебных байт, имя (байт длины +
поле 21 байт), 4 служебных, firstFret i32, 7×i32 ладов по струнам, байт
числа барре + 5 байт, 26 служебных. Настоящие GP5-файлы хранят так в каждом
бите (аппликатура из аккорда, −1 = глухая струна).

Правки:
- Писатель (inert gp5WriterRuntime): writeBeat ставит бит 0x02 от первого
  источника с chordName и пишет запись writeBeatChord (cp1251 имя).
- Билдер_gpExportBuildModelGP5: окна событий-аккордов по секциям
  (partEventWindowUnits + ev.chord/ev.fingering подготовленной песни);
  нотам роллов (и pitch-нотам, показанным табом) внутри окна ставится
  chordName/chordFirstFret/chordFrets.
- Сплиттер: подпись снимается на продолжениях ноты через черту.
- Версия: ver 0.1036 + struchord-v1036.

Песни без аккордных событий (только табы) байты не меняют.
"""
HTML = 'STRUCHORD.html'
SW = 'sw.js'


def rep(text, old, new, label):
    c = text.count(old)
    assert c == 1, f'{label}: якорь найден {c} раз (нужен ровно 1)'
    return text.replace(old, new, 1)


def main():
    html = open(HTML, encoding='utf-8').read()
    sw = open(SW, encoding='utf-8').read()

    # --- A. Писатель: заголовок бита + вызов записи аккорда ---
    html = rep(html,
        "    writer.u8((duration.dots ? 0x01 : 0) | (effects ? 0x08 : 0) | (hasTuplet ? 0x20 : 0) | (change ? 0x10 : 0));\n"
        "    writer.i8(duration.code);\n"
        "    if (hasTuplet) writer.i32(duration.tuplet);\n"
        "    if (effects) writeBeatEffects(writer, beat);",
        "    const chordSource = beat.notes.map((note) => note.source || {}).find((source) => typeof source.chordName === 'string' && source.chordName);\n"
        "    writer.u8((duration.dots ? 0x01 : 0) | (chordSource ? 0x02 : 0) | (effects ? 0x08 : 0) | (hasTuplet ? 0x20 : 0) | (change ? 0x10 : 0));\n"
        "    writer.i8(duration.code);\n"
        "    if (hasTuplet) writer.i32(duration.tuplet);\n"
        "    if (chordSource) writeBeatChord(writer, chordSource);\n"
        "    if (effects) writeBeatEffects(writer, beat);",
        'A writer header')

    # --- B. Писатель: функция записи аккорда после writeBeatEffects ---
    html = rep(html,
        "    if (flags2 & 0x02) writer.i8(Number(value('pickStroke')) || 0);\n  }",
        "    if (flags2 & 0x02) writer.i8(Number(value('pickStroke')) || 0);\n  }\n\n"
        "  // Подпись аккорда над битом (GP5, заголовок бита 0x02): 17 служебных байт,\n"
        "  // имя (байт длины + поле 21 байт в cp1251), 4 служебных, firstFret i32,\n"
        "  // семь i32 ладов по струнам, байт числа барре + 5 байт, 26 служебных.\n"
        "  // Раскладка — как читает импортёр alphaTab (GP5, ia>=500).\n"
        "  function writeBeatChord(writer, source) {\n"
        "    for (let i = 0; i < 17; i++) writer.u8(0);\n"
        "    const nameBytes = cp1251Encode(String(source.chordName || '')).bytes.slice(0, 21);\n"
        "    writer.u8(nameBytes.length);\n"
        "    for (let i = 0; i < 21; i++) writer.u8(nameBytes[i] || 0);\n"
        "    for (let i = 0; i < 4; i++) writer.u8(0);\n"
        "    writer.i32(Number(source.chordFirstFret) || 0);\n"
        "    const frets = Array.isArray(source.chordFrets) ? source.chordFrets : [];\n"
        "    for (let i = 0; i < 7; i++) writer.i32(Number.isFinite(frets[i]) ? frets[i] : -1);\n"
        "    writer.u8(0);\n"
        "    for (let i = 0; i < 5; i++) writer.u8(0);\n"
        "    for (let i = 0; i < 26; i++) writer.u8(0);\n"
        "  }",
        'B writer writeBeatChord')

    # --- C. Билдер: окна аккордов перед циклом партий ---
    html = rep(html,
        "\n    };\n\n    parts.forEach((part, partIndex) => {",
        "\n    };\n\n"
        "    // Подписи аккордов (0.1036): окна событий с именами по секциям подготовленной\n"
        "    // песни. Нотам роллов внутри окна ставится имя и аппликатура события.\n"
        "    const chordWindows = new Map();\n"
        "    for (const plan of plans) {\n"
        "      const sec = plan.section;\n"
        "      const wins = [];\n"
        "      (sec.squares || []).forEach((sq) => {\n"
        "        (sq.events || []).forEach((ev, ei) => {\n"
        "          const name = ev && typeof ev.chord === 'string' ? ev.chord.trim() : '';\n"
        "          if (!name) return;\n"
        "          const ew = partEventWindowUnits(sec, sq, ei);\n"
        "          if (!ew) return;\n"
        "          let frets = null, firstFret = 0;\n"
        "          if (typeof ev.fingering === 'string' && ev.fingering.trim()) {\n"
        "            frets = ev.fingering.split(',').map((p) => {\n"
        "              const v = String(p == null ? '' : p).trim().toLowerCase();\n"
        "              const num = Number(v);\n"
        "              return v === 'x' || !Number.isFinite(num) ? -1 : Math.round(num);\n"
        "            });\n"
        "            const positives = frets.filter((f) => f > 0);\n"
        "            firstFret = positives.length ? Math.min.apply(null, positives) : 0;\n"
        "          }\n"
        "          wins.push({ start: ew.start, end: ew.end, name, frets, firstFret });\n"
        "        });\n"
        "      });\n"
        "      chordWindows.set(String(sec.id), wins);\n"
        "    }\n"
        "    const chordAt = (secId, start) => {\n"
        "      const wins = chordWindows.get(String(secId));\n"
        "      if (!wins) return null;\n"
        "      for (const w of wins) if (start >= w.start - 1e-9 && start < w.end - 1e-9) return w;\n"
        "      return null;\n"
        "    };\n"
        "    // Подпись — один раз на окно события (первая нота ячейки), как в редакторе GP.\n"
        "    const chordOnce = (used, secId, start) => {\n"
        "      const w = chordAt(secId, start);\n"
        "      if (!w) return null;\n"
        "      const key = String(secId) + '|' + w.start + '|' + w.name;\n"
        "      if (used.has(key)) return null;\n"
        "      used.add(key);\n"
        "      return w;\n"
        "    };\n\n"
        "    parts.forEach((part, partIndex) => {",
        'C builder windows')

    # --- D0. Билдер: набор использованных окон на партию ---
    html = rep(html,
        "      const probe = { ...part, instrument, strings: exportPart.tuning || null };",
        "      const probe = { ...part, instrument, strings: exportPart.tuning || null };\n"
        "      const chordUsed = new Set();",
        'D0 chordUsed')

    # --- D. Билдер: подпись нотам роллов ---
    html = rep(html,
        "            exportPart.notes.push({\n"
        "              bar: placed.bar,\n"
        "              voice: Math.max(1, Math.min(4, Number(note.voice) || 1)),",
        "            const cw = chordOnce(chordUsed, plan.section.id, Number(note.start));\n"
        "            exportPart.notes.push({\n"
        "              bar: placed.bar,\n"
        "              voice: Math.max(1, Math.min(4, Number(note.voice) || 1)),\n"
        "              ...(cw ? { chordName: cw.name, chordFirstFret: cw.firstFret, ...(cw.frets ? { chordFrets: cw.frets.slice() } : {}) } : {}),",
        'D rolls chord')

    # --- E. Билдер: подпись pitch-нотам, показанным табом ---
    html = rep(html,
        "              exportPart.notes.push({\n"
        "                bar: placed.bar,\n"
        "                voice: Math.max(1, Math.min(4, Number(note.voice) || 1)),\n"
        "                start: placed.start,\n"
        "                dur: placed.dur,\n"
        "                string: positions[0].line,\n"
        "                fret: positions[0].fret,\n"
        "              });",
        "              const cw = chordOnce(chordUsed, plan.section.id, Number(note.start));\n"
        "              exportPart.notes.push({\n"
        "                bar: placed.bar,\n"
        "                voice: Math.max(1, Math.min(4, Number(note.voice) || 1)),\n"
        "                start: placed.start,\n"
        "                dur: placed.dur,\n"
        "                string: positions[0].line,\n"
        "                fret: positions[0].fret,\n"
        "                ...(cw ? { chordName: cw.name, chordFirstFret: cw.firstFret, ...(cw.frets ? { chordFrets: cw.frets.slice() } : {}) } : {}),\n"
        "              });",
        'E pitch chord')

    # --- F. Сплиттер: подпись только на первом фрагменте ---
    html = rep(html,
        "if (tail) { delete fragment.stroke; delete fragment.strokeUp; delete fragment.pickStroke; } // знак медиатора/стрела — только на первом фрагменте",
        "if (tail) { delete fragment.stroke; delete fragment.strokeUp; delete fragment.pickStroke; delete fragment.chordName; delete fragment.chordFirstFret; delete fragment.chordFrets; } // знак медиатора/стрела/подпись аккорда — только на первом фрагменте",
        'F splitter')

    # --- G. Версии ---
    html = rep(html, 'ver 0.1035', 'ver 0.1036', 'G html ver')
    sw = rep(sw, 'struchord-v1035', 'struchord-v1036', 'G sw ver')

    assert html.count('writeBeatChord') == 2
    assert 'chordWindows' in html and 'cw.frets.slice()' in html
    assert 'ver 0.1035' not in html and 'struchord-v1035' not in sw

    open(HTML, 'w', encoding='utf-8').write(html)
    open(SW, 'w', encoding='utf-8').write(sw)
    print('OK: подписи аккордов в GP5; версия 0.1036')


if __name__ == '__main__':
    main()
