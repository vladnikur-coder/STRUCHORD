#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""0.1031: GP5-экспорт боев — стрелки удара Shift+D/Shift+U (stroke).

Направление боя уже живёт у нот роллов (поле brush: 'down'/'up' из
guitarCellRoll/accompCellNotes), но gpExportBuildModelGP5 его не копировал,
а писатель GP5 ставит эффект бита (flags1 0x40, байты up/down) только если
у нот бита есть source.stroke/source.rasgueado. Правки:
  A) писатель: гейт эффектов бита — добавить source.stroke (иначе бит
     только со стрелкой молча терял эффект);
  B) писатель: кламп байта длительности стрелки 1..4 -> 1..6 (5=четверть,
     6=половинная по шкале alphaTab xa: 1,2->32-я, 3->16-я, 4->8-я).
     Существующие файлы не страдают: rasgueado билдер никогда не ставит,
     stroke до этой волны никто не ставил;
  C) билдер GP5 (таб-ветка): brush down/up (и D/U записанных нот) ->
     stroke=<байт по длительности шага>, strokeUp=<bool>;
  D) счётчик поддержанных пометок: brush-ноты считаются;
  E) подпись отчёта: стрелки удара в перечне поддержанных пометок;
  F) withTracks: для GP5 потеря «направление и разнос не перенесены»
     снимается (переносятся стрелкой); для MIDI остаётся как была;
  G) gpExportSplitModel: стрелка — только на первом фрагменте ноты,
     разрезанной по тактам (хвосты без stroke).
Версии: HTML ver 0.1030 -> 0.1031, sw.js struchord-v1030 -> v1031.
Применять один раз к чистому 0.1030 (каждый якорь — ровно одно вхождение).
"""
import sys

HTML = "STRUCHORD.html"
SW = "sw.js"


def rep(text, old, new, label):
    n = text.count(old)
    assert n == 1, f"{label}: якорь встретился {n} раз (нужен 1)"
    return text.replace(old, new, 1)


def main():
    html = open(HTML, encoding="utf-8").read()

    # A) Гейт эффектов бита в писателе GP5: stroke открывает блок эффектов.
    html = rep(html,
        """    const effects = beat.notes.some((note) => note.source
      && (note.source.staccato || note.source.tenuto || note.source.slap || note.source.rasgueado
        || note.source.vibrato || note.source.fadeIn || note.source.pickStroke || note.source.tremoloBar));""",
        """    const effects = beat.notes.some((note) => note.source
      && (note.source.staccato || note.source.tenuto || note.source.slap || note.source.rasgueado || note.source.stroke
        || note.source.vibrato || note.source.fadeIn || note.source.pickStroke || note.source.tremoloBar));""",
        "A writer gate")

    # B) Диапазон байта длительности стрелки: 1..6.
    html = rep(html,
        "      const stroke = clamp(Math.round(Number(value('stroke') || value('rasgueado') || 3)), 1, 4);",
        "      const stroke = clamp(Math.round(Number(value('stroke') || value('rasgueado') || 3)), 1, 6);",
        "B writer clamp")

    # C) Билдер GP5: brush -> stroke/strokeUp на нотах таб-ветки.
    html = rep(html,
        """              harm: note.harm && note.harm.type !== 'feedback' ? note.harm : null,
              dead: note.dead === true,
            });""",
        """              harm: note.harm && note.harm.type !== 'feedback' ? note.harm : null,
              dead: note.dead === true,
              // Направление боя (D/U): стрелка удара GP5 над аккордом. Байт —
              // длительность разноса по шагу боя (2=32-я, 3=16-я, 4=8-я,
              // 5=четверть, 6=половинная); писатель клампит в 1..6.
              ...(note.brush === 'down' || note.brush === 'D' || note.brush === 'up' || note.brush === 'U' ? {
                stroke: Number(note.dur) >= 2 ? 6 : Number(note.dur) >= 1 ? 5
                  : Number(note.dur) >= 0.5 ? 4 : Number(note.dur) >= 0.25 ? 3 : 2,
                strokeUp: note.brush === 'up' || note.brush === 'U',
              } : {}),
            });""",
        "C builder stroke")

    # D) Brush-ноты — поддержанные пометки GP5.
    html = rep(html,
        """            if (note.letRing || note.pm || note.staccato || Number(note.accent) === 1 || note.ghost
              || note.vibrato || note.slide || note.legato || note.trill || note.tremolo
              || note.bend || (note.harm && note.harm.type !== 'feedback') || note.dead
              || note.fade === 'in' || note.tremBar) effectNotes++;""",
        """            if (note.letRing || note.pm || note.staccato || Number(note.accent) === 1 || note.ghost
              || note.vibrato || note.slide || note.legato || note.trill || note.tremolo
              || note.bend || (note.harm && note.harm.type !== 'feedback') || note.dead
              || note.fade === 'in' || note.tremBar
              || note.brush === 'down' || note.brush === 'up' || note.brush === 'D' || note.brush === 'U') effectNotes++;""",
        "D effectNotes")

    # E) Подпись перечня поддержанных пометок.
    html = rep(html,
        "'Поддержанные пометки GP5 (let ring, palm mute, staccato, обычный акцент, ghost, vibrato, slide, legato, trill, tremolo, bend, harmonic type, dead note, fade-in, tremolo bar)'",
        "'Поддержанные пометки GP5 (let ring, palm mute, staccato, обычный акцент, ghost, vibrato, slide, legato, trill, tremolo, bend, harmonic type, dead note, fade-in, tremolo bar, стрелки удара боя)'",
        "E gain label")

    # F) Потеря направления боя: в GP5 перенесена стрелкой, в MIDI — как прежде.
    html = rep(html,
        """        if (stats.guitarBrush && typeof gpExportLoss === 'function') {
          gpExportLoss(report,'Гитара: направление и разнос струн удара не перенесены; ноты записаны одновременно',stats.guitarBrush);
        }""",
        """        if (stats.guitarBrush && typeof gpExportLoss === 'function' && !opts.gp5) {
          // В GP5 направление и разнос уезжают стрелкой удара (stroke) с
          // длительностью шага боя — Guitar Pro сам разнесёт струны при игре.
          gpExportLoss(report,'Гитара: направление и разнос струн удара не перенесены; ноты записаны одновременно',stats.guitarBrush);
        }""",
        "F withTracks loss")

    # G) Разрезанная по тактам нота: стрелка только на первом фрагменте.
    html = rep(html,
        """          notes.push({ ...note, bar, start: start * factor, dur: dur * factor,
            tieDestination: tail || note.tieDestination === true, tieOrigin: remaining > dur + 1e-7 || note.tieOrigin === true });""",
        """          const fragment = { ...note, bar, start: start * factor, dur: dur * factor,
            tieDestination: tail || note.tieDestination === true, tieOrigin: remaining > dur + 1e-7 || note.tieOrigin === true };
          if (tail) { delete fragment.stroke; delete fragment.strokeUp; } // стрелка удара — только на первом фрагменте
          notes.push(fragment);""",
        "G split fragment")

    # H) Версии.
    html = rep(html, "ver 0.1030", "ver 0.1031", "H html version")

    # Предохранители: ключевые узлы на месте, удалённое в 0.1030 не вернулось.
    assert "note.source.stroke" in html, "gate fix missing"
    assert "1, 6)" in html, "clamp fix missing"
    assert "strokeUp: note.brush === 'up'" in html, "builder stroke missing"
    assert "delete fragment.stroke" in html, "fragment strip missing"
    assert "gpExportRunGP7" not in html and "StruchordGpifWriter" not in html, "GP6/GP7 export resurrected"

    open(HTML, "w", encoding="utf-8").write(html)

    sw = open(SW, encoding="utf-8").read()
    assert sw.count("struchord-v1030") == 1, "sw cache anchor"
    open(SW, "w", encoding="utf-8").write(sw.replace("struchord-v1030", "struchord-v1031", 1))
    print("patch-gp5-stroke-1031 applied OK")


if __name__ == "__main__":
    main()
