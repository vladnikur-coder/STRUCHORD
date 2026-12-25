#!/usr/bin/env python3
"""0.947 (B-137, репорт владельца: на первом входе в песню таб-картинка
сжимается и раздувается ~x3, после перезагрузки — норма): гонка ширины
печати миниатюр.

Причина (замер по двум снимкам владельца: шаг линий стана 94 px против
32 px — ровно x3): tabThumbScan мерил ширину клетки в момент постановки
в очередь; на входе в песню раскладки ещё нет (clientWidth 0), срабатывал
запасной 320, alphaTab клал 4 такта в ~408 px (ноты поверх друг друга),
а картинка потом вписывалась в карточку целиком — глифы раздувались.
До 0.946 перераспределение по слотам это маскировало. Готовая картинка
помечалась data-thumb-done и больше не перепечатывалась — лечилось
только перезагрузкой.

Лечение: не печатать по запасной ширине (клетка без раскладки ждёт
следующего скана); ширина печати пишется в payload.w и на элемент
(data-thumbW); скан находит готовые элементы, чья живая ширина сильно
расходится с шириной печати, и печатает их заново.

Применять к 0.946 одним запуском. Версия: 0.946 -> 0.947, sw -> struchord-v947.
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
"""  el.dataset.thumbDone = '1';""",
"""  el.dataset.thumbDone = '1';
  el.dataset.thumbW = String(payload.w || '');""",
'apply stores printed width')

t = rep(t,
"""      if (payload && payload.svg) {
        TAB_THUMB_CACHE.set(job.key, payload);""",
"""      if (payload && payload.svg) {
        payload.w = job.width;
        TAB_THUMB_CACHE.set(job.key, payload);""",
'flush stamps payload width')

t = rep(t,
"""function tabThumbScan(root) {
  const scope = root && root.querySelectorAll ? root : document;
  const list = scope.querySelectorAll('[data-tab-thumb]:not([data-thumb-done])');
  if (!list.length) return;
  let bumped = false;
  list.forEach((el) => {
    // 0.877: карточка «Только цифры» рисует свой стан; задание alphaTab
    // лежит в ней только как состав нот (его читают переносы и тесты).
    if (el.hasAttribute && el.hasAttribute('data-tab-digits')) return;
    let spec = null;
    try {
      spec = JSON.parse(decodeURIComponent(el.dataset.tabThumb));
    } catch (_) {
      el.dataset.thumbDone = 'bad';
      return;
    }
    if (!spec || !Array.isArray(spec.n) || !spec.n.length) {
      el.dataset.thumbDone = 'bad';
      return;
    }
    const measured = el.clientWidth || (el.parentElement && el.parentElement.clientWidth) || 320;
    const width = Math.max(120, Math.round(measured / 8) * 8);""",
"""function tabThumbScan(root) {
  const scope = root && root.querySelectorAll ? root : document;
  const list = scope.querySelectorAll('[data-tab-thumb]');
  if (!list.length) return;
  let bumped = false;
  list.forEach((el) => {
    // 0.877: карточка «Только цифры» рисует свой стан; задание alphaTab
    // лежит в ней только как состав нот (его читают переносы и тесты).
    if (el.hasAttribute && el.hasAttribute('data-tab-digits')) return;
    const measuredRaw = el.clientWidth || (el.parentElement && el.parentElement.clientWidth) || 0;
    if (el.dataset.thumbDone) {
      // 0.947: картинка могла быть напечатана по неверной ширине (первый
      // вход в песню — клетка ещё без раскладки, печаталась по запасу):
      // живая ширина сильно расходится с шириной печати — снимем метку
      // и напечатаем заново ниже. Прочие готовые («bad»/«fail») не трогаем.
      const printedW = Number(el.dataset.thumbW) || 0;
      const stale = el.dataset.thumbDone === '1' && printedW > 0 && measuredRaw >= 120
        && Math.abs(measuredRaw - printedW) > Math.max(32, printedW * 0.35);
      if (!stale) return;
      delete el.dataset.thumbDone;
      delete el.dataset.thumbW;
    }
    let spec = null;
    try {
      spec = JSON.parse(decodeURIComponent(el.dataset.tabThumb));
    } catch (_) {
      el.dataset.thumbDone = 'bad';
      return;
    }
    if (!spec || !Array.isArray(spec.n) || !spec.n.length) {
      el.dataset.thumbDone = 'bad';
      return;
    }
    // 0.947: клетка ещё без раскладки (вход в песню, скрытый экран):
    // по запасной ширине не печатаем — следующий скан подберёт с живой.
    if (!(measuredRaw >= 120)) return;
    const measured = measuredRaw;
    const width = Math.max(120, Math.round(measured / 8) * 8);""",
'scan defer + stale revisit')

t = rep(t, '· ver 0.946</span>', '· ver 0.947</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v946';", "const CACHE_NAME = 'struchord-v947';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.947 APPLIED')
