#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""0.904 · B-12.30 · таб-блок в редакторе без подписи «31 н. · 4 такта».

Применяется ОДИН раз к STRUCHORD.html версии 0.903 (вручную HTML не править —
правило владельца). Каждая замена проверяется на единственность.

Запуск из корня репозитория:
    python3 dev/tools/patch-b12-tab-block-no-count-0904.py

Что меняет (замечание владельца «31н 4т инфа не нужна», 2026-12-03):
  1. У всех карточек с цифровым станом (useDigits: и ячейка ряда, и отдельный
     блок, и клетка Ленты) убрана строка заголовка .tab-insert-heading с
     подписью .tab-insert-count («31 н. · 4 такта»); полная справка остаётся в
     tooltip и aria-label.
  2. Убраны мёртвые CSS-правила .tab-insert--digits .tab-insert-heading и
     .tab-insert--digits .tab-insert-count.
  3. Версия приложения поднята с 0.903 до 0.904.
"""
import sys

P = 'STRUCHORD.html'
with open(P, encoding='utf-8') as fh:
    src = fh.read()

if '· ver 0.903' not in src:
    print('ПАТЧ НЕ ПРИМЕНЁН: HTML не версии 0.903 (нет «· ver 0.903»)')
    sys.exit(1)


def rep(old, new, label):
    global src
    n = src.count(old)
    if n != 1:
        print(f'ПАТЧ НЕ ПРИМЕНЁН: «{label}» — вхождений {n}, нужно ровно 1')
        sys.exit(1)
    src = src.replace(old, new)


rep(
    '<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.903</span>',
    '<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.904</span>',
    'версия в шапке'
)

rep(
""".tab-insert--digits .tab-insert-heading { align-items: flex-start; flex-wrap: wrap; gap: 0.125rem 0.375rem; }
/* Подпись больше не режется троеточием: короткая форма «4 н. · 2 доли»
   может лечь во вторую строку заголовка. */
.tab-insert--digits .tab-insert-count {
  white-space: normal;
  overflow: visible;
  text-overflow: clip;
  line-height: 1.15;
  text-align: right;
  margin-left: auto;
}
.tab-insert--digits.tab-insert--cell .tab-insert-count { font-size: 0.625rem; }
""",
    "/* 0.904: у цифровых карточек заголовка со счётом нот и тактов нет. */\n",
    'мёртвый CSS заголовка у цифровой карточки'
)

rep(
"""  const spanText = tabDigitsSpanText(beats, beatsPerBar, beatOffset, isCell);
  const shortText = count ? `${count} н. · ${lenLabel}` : 'нет нот';
""",
    """  const spanText = tabDigitsSpanText(beats, beatsPerBar, beatOffset, isCell);
""",
    'неиспользуемый shortText'
)

rep(
"""  // 0.878: в ячейке заголовок «TAB / 4 н. · 2 доли» убран — место в ряду
  // дорогое, а сведения живут в tooltip и aria-label. В отдельном блоке
  // «в начале секции» заголовок остаётся.
  // В Ленте заголовок не нужен никогда: клетка высотой с аккордовую.
  // 0.900: слова «TAB» в редакторе нет и в отдельном блоке (владелец,
  // скриншот 2026-12-02) — стан и так таб, а счёт нот и длина остаются.
  const heading = (useDigits && (isCell || inTimeline))
    ? ''
    : `<div class="tab-insert-heading">` +
      `<span class="tab-insert-count">${useDigits ? shortText : durationText}</span></div>`;""",
    """  // 0.878: в ячейке и в Ленте заголовок убран — место дорогое, а сведения
  // живут в tooltip и aria-label.
  // 0.900: слово «TAB» убрано и в отдельном блоке.
  // 0.904: подпись «31 н. · 4 такта» в отдельном блоке тоже убрана
  // (владелец: «31н 4т инфа не нужна») — такты видны на линейке счёта,
  // полная справка остаётся в tooltip и aria-label.
  const heading = useDigits
    ? ''
    : `<div class="tab-insert-heading">` +
      `<span class="tab-insert-count">${durationText}</span></div>`;""",
    'убрать .tab-insert-heading у всех цифровых карточек'
)

with open(P, 'w', encoding='utf-8') as fh:
    fh.write(src)

print('Патч 0.904 применён успешно.')
