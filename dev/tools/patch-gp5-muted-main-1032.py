#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""0.1032: GP5-экспорт при замьюченной главной гитаре не теряет аккорды.

В «Зиме» главная дорожка одна и помечена mute (песня с бэкинг-треком).
isDefaultState() такую дорожку дефолтной не считает -> hasTracks() == true,
buildParts главную пропускает (muted), а синтезированная партия
«Песня (аккорды)» в gpExportPrepareSong добавлялась только при
!hasTracks() — в итоге в GP5 оставались одни таб-вставки.

Фикс: синтезированная партия добавляется также когда главная гитара
замьючена (buildParts её из экспорта выкинул). Соло-режим не трогаем:
при соло чужой дорожки главная по-прежнему выпадает из экспорта, как прежде.
Версии: HTML ver 0.1031 -> 0.1032, sw.js struchord-v1031 -> v1032.
Применять один раз к чистому 0.1031.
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

    html = rep(html,
        """    let parts = (songData.parts || []).slice();
    // B-39 STAGE6: главная дорожка уже экспортирована отдельной партией.
    if (Object.keys(rolls).length && !(window.StruChordExport && window.StruChordExport.hasTracks())) {""",
        """    let parts = (songData.parts || []).slice();
    // B-39 STAGE6: главная дорожка уже экспортирована отдельной партией —
    // кроме случая, когда buildParts её выкинул из экспорта: замьюченная
    // главная гитара (как в «Зиме» с бэкинг-треком) перестаёт быть
    // «дефолтной», hasTracks() становится true, и без этой ветки в GP5
    // оставались только таб-вставки. Соло чужой дорожки не трогаем.
    let mainChannelMissing = !(window.StruChordExport && window.StruChordExport.hasTracks());
    if (!mainChannelMissing && window.StruChordTracks && typeof window.StruChordTracks.state === 'function') {
      try {
        const stateNow = window.StruChordTracks.state();
        const mainTrack = (stateNow.tracks || []).find((t) => t.id === stateNow.mainTrackId);
        mainChannelMissing = !!mainTrack && mainTrack.instrument === 'guitar' && mainTrack.mute === true;
      } catch (e) { /* остаётся прежнее поведение */ }
    }
    if (Object.keys(rolls).length && mainChannelMissing) {""",
        "prepareSong muted main")

    html = rep(html, "ver 0.1031", "ver 0.1032", "html version")

    assert "mainChannelMissing" in html, "fix missing"
    assert "gpExportRunGP7" not in html and "StruchordGpifWriter" not in html, "GP6/GP7 export resurrected"

    open(HTML, "w", encoding="utf-8").write(html)

    sw = open(SW, encoding="utf-8").read()
    assert sw.count("struchord-v1031") == 1, "sw cache anchor"
    open(SW, "w", encoding="utf-8").write(sw.replace("struchord-v1031", "struchord-v1032", 1))
    print("patch-gp5-muted-main-1032 applied OK")


if __name__ == "__main__":
    main()
