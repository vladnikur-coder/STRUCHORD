#!/usr/bin/env python3
"""0.1034: одна дорожка при экспорте — табы и аккорды вместе, как в Ленте.

Требование владельца: в песне при экспорте одна дорожка, в ней — и табы,
и аккорды (как в Ленте). До 0.1034 GP5 и MIDI писали таб-вставки отдельной
дорожкой («Табы» / «Таб-вставки»), а в MIDI при замьюченной главной гитаре
аккомпанемент терялся entirely (в GP5 это чинилось в 0.1032).

Правки (каждый якорь уникален, запись файлов — только после всех assert):
- GP5 (хвост gpExportBuildModelGP5): таб-партии вливаются в единственную
  совместимую струнную дорожку модели (тот же инструмент, viewMode 'tab',
  равные строй и капо). Нет такой — отдельная дорожка «Табы», как прежде.
  Дубли по (bar,start,voice,string) отбрасываются.
- MIDI (midiExportBuild): канал «Песня» синтезируется также при замьюченной
  главной гитаре (паритет с GP5 0.1032); гитарные/укулельные таб-вставки
  вливаются в единственную совместимую дорожку (partTracks), отдельная
  дорожка при этом не создаётся.
- Комментарий у gpExportBuildTabParts приведён к новому поведению.
- Версия: ver 0.1034 + struchord-v1034.

Песни без таб-вставок: ни одна ветка не срабатывает — байты прежние.
"""
import sys

HTML = 'STRUCHORD.html'
SW = 'sw.js'


def rep(text, old, new, label):
    c = text.count(old)
    assert c == 1, f'{label}: якорь найден {c} раз (нужен ровно 1)'
    return text.replace(old, new, 1)


def main():
    html = open(HTML, encoding='utf-8').read()
    sw = open(SW, encoding='utf-8').read()
    before = html.count('\n') + 1

    # --- A. Комментарий у gpExportBuildTabParts ---
    html = rep(html,
        "  // Гитара — прежняя отдельная дорожка «Табы» (6 струн, строй песни, капо);",
        "  // Гитара — дорожка «Табы» (6 струн, строй песни, капо): с 0.1034 при сборке\n"
        "  // модели она вливается в единственную совместимую дорожку, если такая есть;",
        'A tabparts comment')

    # --- B. GP5: слияние таб-партий в единственную совместимую дорожку ---
    html = rep(html,
        "    // Таб-вставки B-12.12 — отдельные дорожки по домену (0.871)\n"
        "    for (const tabPartGp5 of gpExportBuildTabParts(songData, plans, report, true)) model.parts.push(tabPartGp5);",
        "    // Таб-вставки B-12.12 — по домену (0.871). С 0.1034 — одна дорожка, как в\n"
        "    // Ленте: таб-ноты вливаются в единственную совместимую струнную дорожку\n"
        "    // (тот же инструмент, вид «таб», равные строй и капо); если такой нет —\n"
        "    // отдельная дорожка «Табы», как прежде.\n"
        "    const gp5TuningEq = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length > 0\n"
        "      && a.length === b.length && a.every((v, i) => v === b[i]);\n"
        "    for (const tabPartGp5 of gpExportBuildTabParts(songData, plans, report, true)) {\n"
        "      const hosts = model.parts.filter((p) => p.instrument === tabPartGp5.instrument && p.viewMode === 'tab'\n"
        "        && Number(p.capo || 0) === Number(tabPartGp5.capo || 0) && gp5TuningEq(p.tuning, tabPartGp5.tuning));\n"
        "      if (hosts.length !== 1) { model.parts.push(tabPartGp5); continue; }\n"
        "      const host = hosts[0];\n"
        "      const seen = new Set(host.notes.map((n) => n.bar + '|' + n.start + '|' + n.voice + '|' + n.string));\n"
        "      for (const n of tabPartGp5.notes) {\n"
        "        const key = n.bar + '|' + n.start + '|' + n.voice + '|' + n.string;\n"
        "        if (seen.has(key)) continue;\n"
        "        seen.add(key);\n"
        "        host.notes.push(n);\n"
        "      }\n"
        "      host.notes.sort((a, b) => a.bar - b.bar || a.start - b.start || a.voice - b.voice || a.string - b.string);\n"
        "      gpExportGain(report, `Таб-вставки влиты в дорожку «${host.name}» (одна дорожка, как в Ленте)`, Math.max(1, tabPartGp5.notes.length));\n"
        "    }",
        'B gp5 merge')

    # --- C. MIDI: синтезированный «Песня»-канал при замьюченной главной гитаре ---
    html = rep(html,
        "    const songTrack = !solo && audible(songData.mix) && !(window.StruChordExport && window.StruChordExport.hasTracks())",
        "    // 0.1034: замьюченная главная гитара — как в GP5 (0.1032): аккорды не теряются.\n"
        "    let mutedMainGuitar = false;\n"
        "    try {\n"
        "      const stNow = window.StruChordTracks && window.StruChordTracks.state();\n"
        "      const mtNow = stNow && (stNow.tracks || []).find((t) => t.id === stNow.mainTrackId);\n"
        "      mutedMainGuitar = !!mtNow && mtNow.instrument === 'guitar' && mtNow.mute === true;\n"
        "    } catch (e) { /* прежнее поведение */ }\n"
        "    const songTrack = !solo && audible(songData.mix) && (!(window.StruChordExport && window.StruChordExport.hasTracks()) || mutedMainGuitar)",
        'C midi muted songtrack')

    # --- D. MIDI: слияние таб-дорожек в единственную совместимую partTrack ---
    html = rep(html,
        "    if (tracks.filter(t => t.instrument !== 'drums').length > 15) {",
        "    // 0.1034: одна дорожка, как в Ленте, — таб-вставки вливаются в единственную\n"
        "    // совместимую дорожку (тот же струнный инструмент, равные строй и капо).\n"
        "    const tuningEq = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length > 0\n"
        "      && a.length === b.length && a.every((v, i) => v === b[i]);\n"
        "    let tabHost = null;\n"
        "    if (tabTrack) {\n"
        "      const cands = partTracks.filter((t) => t.instrument === 'guitar' && t.capo === tabTrack.capo && tuningEq(t.tuning, tabTrack.tuning));\n"
        "      if (cands.length === 1) tabHost = cands[0];\n"
        "      if (tabHost) tracks.splice(tracks.indexOf(tabTrack), 1);\n"
        "    }\n"
        "    const ukeTabHosts = new Map();\n"
        "    for (const [tuning, ukeTrack] of ukeTabTracks) {\n"
        "      const cands = partTracks.filter((t) => t.instrument === 'ukulele' && t.capo === ukeTrack.capo && tuningEq(t.tuning, ukeTrack.tuning));\n"
        "      if (cands.length === 1) { ukeTabHosts.set(tuning, cands[0]); tracks.splice(tracks.indexOf(ukeTrack), 1); }\n"
        "    }\n"
        "    if (tracks.filter(t => t.instrument !== 'drums').length > 15) {",
        'D midi merge')

    # --- E. MIDI: маршрутизация таб-нот в хозяев ---
    html = rep(html,
        "        ? (tabDomain.instrument==='ukulele' ? (ukeTabTracks.get(tabDomain.tuning) || null) : (songTrack || tabTrack))",
        "        ? (tabDomain.instrument==='ukulele' ? (ukeTabHosts.get(tabDomain.tuning) || (ukeTabTracks.get(tabDomain.tuning) || null)) : (songTrack || tabHost || tabTrack))",
        'E midi legacyTrack')

    # --- F. Версии ---
    html = rep(html, 'ver 0.1033', 'ver 0.1034', 'F html ver')
    sw = rep(sw, 'struchord-v1033', 'struchord-v1034', 'F sw ver')

    # Предохранители: ключевые маркеры на месте, старых версий не осталось.
    assert 'model.parts.push(tabPartGp5); continue' in html
    assert 'ukeTabHosts.get(tabDomain.tuning)' in html
    assert 'mutedMainGuitar' in html
    assert 'ver 0.1033' not in html and 'struchord-v1033' not in sw

    open(HTML, 'w', encoding='utf-8').write(html)
    open(SW, 'w', encoding='utf-8').write(sw)
    after = html.count('\n') + 1
    print(f'OK: строк было {before}, стало {after}; байт было {len(open(HTML, encoding="utf-8").read())}')


if __name__ == '__main__':
    main()
