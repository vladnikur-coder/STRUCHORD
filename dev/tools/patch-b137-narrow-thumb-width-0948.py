#!/usr/bin/env python3
"""0.948 (B-137, репорт владельца: узкие таб-ячейки левого столбца сетки
зависли на заглушке «TAB · 4 ноты»): порог откладывания печати 0.947
был 120 px, а живое тело узкой клетки — ~102 px (клетка ~114 CSS px на
снимке владельца), поэтому печать откладывалась навсегда.

Лечение: откладываем только нулевую ширину (нет раскладки — гонка входа
в песню из 0.947); любая положительная ширина печатается, минимум 120 px
(прежнее поведение). Для нулевой ширины скан сам повторяется через 300 мс
(показ экрана сменой класса MutationObserver не ловит), с потолком 60
попыток на элемент (счётчик data-thumb-wait).

Применять к 0.947 одним запуском. Версия: 0.947 -> 0.948, sw -> struchord-v948.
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
"""  el.dataset.thumbDone = '1';
  el.dataset.thumbW = String(payload.w || '');""",
"""  el.dataset.thumbDone = '1';
  delete el.dataset.thumbWait;
  el.dataset.thumbW = String(payload.w || '');""",
'apply clears wait counter')

t = rep(t,
"""  const list = scope.querySelectorAll('[data-tab-thumb]');
  if (!list.length) return;
  let bumped = false;""",
"""  const list = scope.querySelectorAll('[data-tab-thumb]');
  if (!list.length) return;
  let bumped = false;
  let thumbRetryWanted = false;""",
'scan retry flag')

t = rep(t,
"""    // 0.947: клетка ещё без раскладки (вход в песню, скрытый экран):
    // по запасной ширине не печатаем — следующий скан подберёт с живой.
    if (!(measuredRaw >= 120)) return;
    const measured = measuredRaw;""",
"""    // 0.947/0.948: клетка ещё без раскладки (вход в песню, скрытый экран)
    // по запасу не печатается. Откладываем только нулевую ширину: узкая
    // живая клетка (~100 px, снимок владельца) печатается от 120 px —
    // порог 120 из 0.947 оставлял её на заглушке навсегда.
    if (!(measuredRaw > 0)) {
      const waits = (Number(el.dataset.thumbWait) || 0) + 1;
      el.dataset.thumbWait = String(waits);
      if (waits <= 60) thumbRetryWanted = true;
      return;
    }
    delete el.dataset.thumbWait;
    const measured = measuredRaw;""",
'defer only zero width + wait counter')

t = rep(t,
"""  if (bumped) tabThumbFlush();
}

function tabThumbScheduleScan() {""",
"""  if (bumped) tabThumbFlush();
  // 0.948: нулевая ширина — экран ещё не разложен; показ сменой класса
  // MutationObserver не видит, поэтому повторяем скан сами (потолок —
  // счётчик thumbWait на элементе).
  if (thumbRetryWanted && typeof setTimeout === 'function' && typeof document !== 'undefined') {
    setTimeout(() => { try { tabThumbScan(scope); } catch (_) {} }, 300);
  }
}

function tabThumbScheduleScan() {""",
'scan self-retry')

t = rep(t, '· ver 0.947</span>', '· ver 0.948</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v947';", "const CACHE_NAME = 'struchord-v948';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.948 APPLIED')
