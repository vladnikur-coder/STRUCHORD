#!/usr/bin/env python3
"""0.939 (B-137, по снимку владельца): первый такт и крайние подписи.

На снимке монолитного таб-блока (4 такта): первая «1» срезана левым
краем карточки, следующая дробь у края теряется, подписи первого такта
стоят заметно левее цифр (начинаются в обрезанной служебной зоне), а
последняя дробь упирается в правый край. Причина: сегмент первого такта
якорился на barX (кромку такта), которая у первого такта лежит в
обрезанной зоне ключа/размера слева от кадра (минус ~70 px от первой
цифры), и вся разметка первого такта уезжала влево за край.

Лечение: у первого такта «1» якорится на onX первой доли (где стоит
первая цифра) — и в мини-линейке сетки (tabThumbRulerMarks), и в
позициях черт пейлоада для Ленты; у остальных тактов barX без изменений
(черта ровно на «1»). Крайние подписи мини-линейки вжимаются на 12 px
от кромок контейнера, чтобы скругление карточки их не срезало.

Применять к 0.938 одним запуском. Версия: 0.938 -> 0.939, sw -> struchord-v939.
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

# 1) Сегмент первого такта: x0 от первой цифры (onX), не от кромки в обрезанной зоне.
t = rep(t,
"""          x0: Number.isFinite(a.barX) ? a.barX : a.x0,""",
"""          // 0.939: у первого такта «1» — под первой цифрой (onX): его barX
          // лежит в обрезанной служебной зоне слева от кадра, и подпись
          // уезжала за край карточки вместе со сдвигом всего такта.
          x0: byBar.size === 0
            ? (Number.isFinite(a.onX) ? a.onX : a.x0)
            : (Number.isFinite(a.barX) ? a.barX : a.x0),""",
'first seg onX')

# 2) Пейлоад: у первого такта frac тоже от первой цифры.
t = rep(t,
"""      const bx = Number.isFinite(a.barX) ? a.barX : a.x0;""",
"""      // 0.939: у первого такта позиция «1» — под первой цифрой (onX), как в сетке.
      const bx = seenBars.size === 1 && Number.isFinite(a.onX) ? a.onX
        : (Number.isFinite(a.barX) ? a.barX : a.x0);""",
'payload first bar onX')

# 3) Мини-линейка: крайние подписи не режутся скруглением карточки.
t = rep(t,
"""      const cls = 'chord-count' + (m.isBeat ? ' is-beat' : '') +
        (m.label === '1' ? ' is-downbeat' : '') + (m.x - off < 10 ? ' is-edge' : '');
      return `<span class="${cls}" style="left:${(m.frac * 100).toFixed(4)}%">${m.label}</span>`;""",
"""      const cls = 'chord-count' + (m.isBeat ? ' is-beat' : '') +
        (m.label === '1' ? ' is-downbeat' : '') + (m.x - off < 10 ? ' is-edge' : '');
      // 0.939: крайние подписи вжимаем на 12 px от кромок — иначе скругление
      // карточки срезает первую «1» и последнюю дробь.
      const pxC = Math.min(Math.max(m.x - off, 12), Math.max(12, span - 12));
      return `<span class="${cls}" style="left:${((pxC / span) * 100).toFixed(4)}%">${m.label}</span>`;""",
'edge labels inset')

t = rep(t, '· ver 0.938</span>', '· ver 0.939</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v938';", "const CACHE_NAME = 'struchord-v939';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.939 APPLIED')
