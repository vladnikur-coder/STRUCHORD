#!/usr/bin/env python3
"""0.946 (B-137, разворот владельца на модель Guitar Pro «экран горизонтально»):
сетка — естественная раскладка alphaTab без перераспределения.

Решение владельца (видео GP + ответы на вопросы): ноты не двигаем —
дефолтная раскладка alphaTab; сетка вписывает картинку целиком (fit by
width, пропорции не искажаются); ключ TAB и размер по-прежнему срезаются
кадрированием; Лента — полоса с шаговым скроллом и без счёта под табами
(следующий шаг 0.947); окно редактора вставки не трогаем.

Этот шаг — только сетка (spec.nat): картинка без remap, линейка по
естественным якорям долей. Лента и редактор идут прежними путями
(remap сохранён за флагом отсутствия nat), поэтому ничего живого не
ломаем. tabThumbRulerMarks теперь тянет метки между соседними якорями
по времени; редакторский путь метку всё равно перезаписывает timeX.

Применять к 0.945 одним запуском. Версия: 0.945 -> 0.946, sw -> struchord-v946.
"""
import pathlib
import sys

HTML = pathlib.Path('STRUCHORD.html')
SW = pathlib.Path('sw.js')


def rep(text, old, new, label):
    n = text.count(old)
    if n != 1:
        print(f'FAIL {label}: найдено {n} (нужно 1)')
        sys.exit(1)
    print(f'ok {label}')
    return text.replace(old, new)


t = HTML.read_text(encoding='utf-8')

t = rep(t,
"""  const thumbSpec = notes.length ? encodeURIComponent(JSON.stringify(tabThumbSpecFrom(notes, beats, effTs, domain))) : '';""",
"""  // 0.946 (модель GP, решение владельца): сетке — естественная раскладка
  // alphaTab без перераспределения (spec.nat); Лента и окно редактора
  // пока идут прежними путями (полоса Ленты — следующий шаг).
  const thumbSpecObj = tabThumbSpecFrom(notes, beats, effTs, domain);
  if (!inTimeline && !editorEngine) thumbSpecObj.nat = 1;
  const thumbSpec = notes.length ? encodeURIComponent(JSON.stringify(thumbSpecObj)) : '';""",
'spec nat flag')

t = rep(t,
"""  // 0.940: перераспределение тактов по слотам карточки (см. tabThumbBarRemap).
  const barRemap = tabThumbBarRemap(anchors, offB, Number(spec && spec.b) || 0, spanB);""",
"""  // 0.940: перераспределение тактов по слотам карточки (см. tabThumbBarRemap).
  // 0.946: сетке (spec.nat) перераспределения больше нет — ноты стоят на
  // дефолтных местах alphaTab, карточка вписывает картинку целиком.
  const barRemap = spec && spec.nat ? null : tabThumbBarRemap(anchors, offB, Number(spec && spec.b) || 0, spanB);""",
'payload remap branch')

t = rep(t,
"""  // 0.940: те же слоты, что и у картинки (tabThumbBarRemap): «1» и засечки
  // встают на перенесённые тактовые черты, а не на исходные barX alphaTab.
  const barRemap = tabThumbBarRemap(anchors, off, totalBeats, span);""",
"""  // 0.940: те же слоты, что и у картинки (tabThumbBarRemap): «1» и засечки
  // встают на перенесённые тактовые черты, а не на исходные barX alphaTab.
  // 0.946: сетке (spec.nat) метки остаются на естественных якорях ниже.
  const barRemap = spec && spec.nat ? null : tabThumbBarRemap(anchors, off, totalBeats, span);""",
'ruler remap branch')

t = rep(t,
"""    const seg = barSegs.find((s2) => node >= s2.startBeat - 1e-9 && node < s2.endBeat - 1e-9) || null;
    let x = anchor.x0;
    if (seg && seg.endBeat > seg.startBeat) {
      const f = Math.min(1, Math.max(0, (node - seg.startBeat) / (seg.endBeat - seg.startBeat)));
      x = seg.x0 + f * (seg.x1 - seg.x0);
    }""",
"""    const seg = barSegs.find((s2) => node >= s2.startBeat - 1e-9 && node < s2.endBeat - 1e-9) || null;
    // 0.946 (модель GP): естественные места alphaTab — метка тянется между
    // якорями соседних долей по времени (доля — ровно на свою цифру).
    // Окно редактора прежний путь не меняет: там tabThumbRulerHtml метку
    // всё равно перезаписывает через timeX.
    let x = Number.isFinite(anchor.onX) ? anchor.onX : anchor.x0;
    {
      const ax0 = x;
      let nextA = null;
      for (const a of list) {
        if (a.start > node + 1e-9) { nextA = a; break; }
      }
      if (nextA && nextA.start > anchor.start) {
        const nx = Number.isFinite(nextA.onX) ? nextA.onX : nextA.x0;
        const f = Math.min(1, Math.max(0, (node - anchor.start) / (nextA.start - anchor.start)));
        x = ax0 + f * (nx - ax0);
      } else if (seg && seg.endBeat > anchor.start) {
        const f = Math.min(1, Math.max(0, (node - anchor.start) / (seg.endBeat - anchor.start)));
        x = ax0 + f * (seg.x1 - ax0);
      }
    }""",
'natural ruler marks')

t = rep(t, '· ver 0.945</span>', '· ver 0.946</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v945';", "const CACHE_NAME = 'struchord-v946';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.946 APPLIED')
