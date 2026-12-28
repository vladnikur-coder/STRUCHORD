#!/usr/bin/env python3
"""0.963 (B-137, запрос владельца по снимку 01.34.09 с копиями таба):
логика «систем» — визуальный ряд квадратов открывается и закрывается
чертой, внутри ряда стыки бесшовные.

По снимку владельца (6 таб-ячеек в Интро):
- 1-я (блок, начало песни): левый край — открывающая черта (зеркало
  финальной у последней), правый — одинарная (сейчас так и есть);
- 2-я (начало ряда): левый край — одинарная черта, как правый край
  первой; правый внутри ряда — без черты (сейчас верно);
- 3-я: оба края верны (внутри ряда);
- 4-я (конец ряда): левый верен, правый — одинарная, как у первой
  (сейчас черта обрезается overflow квадрата у края секции);
- 5-я и 6-я: верны (6-я в конце песни — финальная пара).

Лечение:
- tabThumbMarkRows(): в начале каждого скана миниатюр помечает
  .tab-row-first/.tab-row-last на таб-карточках крайних ячеек каждой
  визуальной строки сетки .square-inner (по фактической геометрии);
- скану: карточка начала ряда получает spec.rowL ('single', а в
  начале песни — 'open' по spec.start/tabInsertStartsSong);
  смена статуса ряда инвалидирует готовую картинку;
- tabThumbSvgForCell(leftBar): левая черта рисуется rect'ами у
  левого края viewBox (ширины — от живой пары финальной черты),
  картинка начала ряда выравнивается влево (xMinYMid);
- широкий бокс (зум/широкое окно) при meet по высоте даёт letterbox
  справа — линии row-first карточки обрывались посреди ячейки:
  viewBox расширяется точно под аспект бокса (spec.ar из скана),
  последние сегменты линий и правая черта уходят на новый правый
  край, масштаб не меняется;
- CSS краёв ряда (только сетка): слева padding-left 0 (черта у границы
  ячейки), справа у клеток margin-right 0 — иначе крайняя черта
  уезжает за overflow квадрата и обрезается (случай 4-й ячейки
  со снимка).
Лента и окно редактора разметкой не затрагиваются (нет .squares-list).

Применять к 0.962 одним запуском. Версия: 0.962 -> 0.963, sw -> struchord-v963.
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

# A. CSS краёв ряда.
t = rep(t,
".tab-insert--cell:not(.tab-insert--lenta) .tab-insert-body { margin-right: -0.125rem; }",
""".tab-insert--cell:not(.tab-insert--lenta) .tab-insert-body { margin-right: -0.125rem; }
/* 0.963: края визуального ряда — черта у границы, но без вылета за
   overflow секции (иначе у внешнего края черта обрезается). */
.tab-insert.tab-row-first:not(.tab-insert--lenta) { padding-left: 0; }
.tab-insert--cell.tab-row-last:not(.tab-insert--lenta) .tab-insert-body { margin-right: 0; }""",
'row edge css')

# B. Сигнатура tabThumbSvgForCell: leftBar.
t = rep(t,
"function tabThumbSvgForCell(svgEl, outFretList = '', offsetLeft = 0, serviceRight = 0, barRemap = null, firstBeatX0 = 0, songEnd = false, alignRight = false) {",
"function tabThumbSvgForCell(svgEl, outFretList = '', offsetLeft = 0, serviceRight = 0, barRemap = null, firstBeatX0 = 0, songEnd = false, alignRight = false, leftBar = '') {",
'signature leftBar')

# C. Диапазон стана считаем всегда (нужен и левой черте).
t = rep(t,
"""  if (!songEnd) {
    const rects = Array.from(clone.querySelectorAll('rect'));""",
"""  {
    const rects = Array.from(clone.querySelectorAll('rect'));""",
'always compute staff')

# D. Удаление правой черты — только без songEnd.
t = rep(t,
"""      if (thick) {
        thick.el.remove();""",
"""      if (!songEnd && thick) {
        thick.el.remove();""",
'right barline only mid-song')

# E. Левая черта перед закрытием блока стана.
t = rep(t,
"""        if (thin && Number.isFinite(thinRight)) {
          thin.el.setAttribute('x', String(thin.g.x + (thickRight - thinRight)));
        }
      }
    }
  }""",
"""        if (thin && Number.isFinite(thinRight)) {
          thin.el.setAttribute('x', String(thin.g.x + (thickRight - thinRight)));
        }
      }
      // 0.963: левая черта начала ряда у левого края viewBox — линии
      // стана там обрываются кадрированием, черта заподлицо. Ширины
      // штрихов — от живой пары финальной черты (фолбэк: замер живого
      // рендера — тонкий 1.81, толстый 5.67, зазор 4.54). Открывающая
      // (leftBar 'open') — зеркало финальной: толстый, затем тонкий.
      if ((leftBar === 'single' || leftBar === 'open') && Number.isFinite(staffTop) && Number.isFinite(staffBottom)) {
        const thinW = thin && thin.g.w > 0 ? thin.g.w : 1.81;
        const thickW = thick && thick.g.w > 0 ? thick.g.w : 5.67;
        const sep = thick && thin ? Math.max(0, thick.g.x - (thin.g.x + thin.g.w)) : 4.54;
        const fill = (thick && thick.el.getAttribute('fill')) || (thin && thin.el.getAttribute('fill')) || '#000000';
        const lx = Math.max(0, Math.min(Number(offsetLeft) || 0, Math.max(0, (parseFloat(svgEl.getAttribute('width')) || 0) - 24)));
        const mkRect = (x, wdt) => {
          const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
          r.setAttribute('x', String(x));
          r.setAttribute('y', String(staffTop));
          r.setAttribute('width', String(wdt));
          r.setAttribute('height', String(staffBottom - staffTop));
          r.setAttribute('fill', fill);
          clone.appendChild(r);
        };
        if (leftBar === 'open') { mkRect(lx, thickW); mkRect(lx + thickW + sep, thinW); }
        else mkRect(lx, thinW);
      }
    }
  }""",
'left barline drawing')

# F. Выравнивание: началу ряда — влево.
t = rep(t,
"""  // 0.961: сеточной ячейке картинка прижимается к правому краю бокса —
  // крайняя черта ровно по границе ячейки без letterbox-поля справа.
  clone.setAttribute('preserveAspectRatio', alignRight ? 'xMaxYMid meet' : 'xMidYMid meet');""",
"""  // 0.961: сеточной ячейке картинка прижимается к правому краю бокса —
  // крайняя черта ровно по границе ячейки без letterbox-поля справа.
  // 0.963: началу ряда — к левому краю (левая черта у границы ячейки).
  clone.setAttribute('preserveAspectRatio', leftBar ? 'xMinYMid meet' : alignRight ? 'xMaxYMid meet' : 'xMidYMid meet');""",
'par left align')

# G. Пейлоад: leftBar из spec.rowL.
t = rep(t,
"const svg = tabThumbSvgForCell(svgEl, encodeURIComponent(JSON.stringify(outList)), offsetLeft, serviceRight, barRemap, firstBeatX0, !!(spec && spec.end), !!(spec && spec.cell));",
"const svg = tabThumbSvgForCell(svgEl, encodeURIComponent(JSON.stringify(outList)), offsetLeft, serviceRight, barRemap, firstBeatX0, !!(spec && spec.end), !!(spec && spec.cell), (spec && spec.rowL) || '');",
'payload leftBar')

# H. Разметка рядов + вызов в скане.
t = rep(t,
"function tabThumbScan(root) {",
"""// 0.963: помечаем крайние таб-карточки каждого визуального ряда сетки.
// Ряд — строка сетки .square-inner внутри .squares-list: её левый край
// открывается чертой, правый закрывается, внутри ряда стыки бесшовные.
// Крайняя карточка ряда — таб-карточка КРАЙНЕЙ ячейки строки (блок —
// сама ячейка, клетка — .tab-insert внутри .chord-wrapper); если
// крайняя ячейка аккордная, ряд табом не открывается/не закрывается.
// Разметка — по фактической геометрии в момент скана: метки сначала
// снимаются, чтобы перекомпоновка ряда не оставила висячих краёв.
function tabThumbMarkRows() {
  document.querySelectorAll('.squares-list .tab-insert').forEach((card) => {
    card.classList.remove('tab-row-first', 'tab-row-last');
  });
  document.querySelectorAll('.squares-list .square-inner').forEach((inner) => {
    const cells = Array.from(inner.children).filter((el) =>
      el.classList && (el.classList.contains('chord-wrapper') || el.classList.contains('tab-insert')));
    const rows = [];
    cells.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (!rect.width && !rect.height) return;
      let row = rows.find((r) => Math.abs(r.top - rect.top) <= 4);
      if (!row) { row = { top: rect.top, items: [] }; rows.push(row); }
      row.items.push({ el, left: rect.left });
    });
    const cardOf = (cell) =>
      cell.classList.contains('tab-insert') ? cell : cell.querySelector('.tab-insert');
    rows.forEach((row) => {
      row.items.sort((a, b) => a.left - b.left);
      const firstCard = cardOf(row.items[0].el);
      const lastCard = cardOf(row.items[row.items.length - 1].el);
      if (firstCard) firstCard.classList.add('tab-row-first');
      if (lastCard) lastCard.classList.add('tab-row-last');
    });
  });
}
function tabThumbScan(root) {""",
'mark rows helper')

t = rep(t,
"""  const list = scope.querySelectorAll('[data-tab-thumb]');
  if (!list.length) return;""",
"""  const list = scope.querySelectorAll('[data-tab-thumb]');
  if (!list.length) return;
  // 0.963: разметка рядов — до обработки карточек (см. tabThumbMarkRows).
  if (typeof tabThumbMarkRows === 'function') { try { tabThumbMarkRows(); } catch (_) {} }""",
'scan marks rows')

# I. Статус ряда в цикле скана: инвалидация и spec.rowL.
t = rep(t,
"""    if (el.hasAttribute && el.hasAttribute('data-tab-digits')) return;
    const measuredRaw = el.clientWidth || (el.parentElement && el.parentElement.clientWidth) || 0;
    if (el.dataset.thumbDone) {""",
"""    if (el.hasAttribute && el.hasAttribute('data-tab-digits')) return;
    const measuredRaw = el.clientWidth || (el.parentElement && el.parentElement.clientWidth) || 0;
    // 0.963: карточка начала ряда получает левую черту (в начале песни —
    // открывающую). Сменился статус ряда — снимем метку готовности:
    // картинка перепечатается с rowL в ключе кэша.
    const rowCard = el.closest ? el.closest('.tab-insert') : null;
    const rowL = rowCard && rowCard.classList.contains('tab-row-first')
      ? (rowCard.dataset && rowCard.dataset.tabStart ? 'open' : 'single') : '';
    if ((el.dataset.tabRowL || '') !== rowL) {
      el.dataset.tabRowL = rowL;
      if (el.dataset.thumbDone === '1') { delete el.dataset.thumbDone; delete el.dataset.thumbW; }
    }
    if (el.dataset.thumbDone) {""",
'rowL invalidation')

t = rep(t,
"""    if (!spec || !Array.isArray(spec.n) || !spec.n.length) {
      el.dataset.thumbDone = 'bad';
      return;
    }""",
"""    if (!spec || !Array.isArray(spec.n) || !spec.n.length) {
      el.dataset.thumbDone = 'bad';
      return;
    }
    if (rowL) spec.rowL = rowL;""",
'spec rowL')

t = rep(t,
"const key = [spec.th, spec.b, spec.t, spec.i || '', spec.g || '', width, spec.nat ? 1 : 0, spec.dur ? 1 : 0, spec.end ? 1 : 0, spec.cell ? 1 : 0, JSON.stringify(spec.n)].join('|');",
"const key = [spec.th, spec.b, spec.t, spec.i || '', spec.g || '', width, spec.nat ? 1 : 0, spec.dur ? 1 : 0, spec.end ? 1 : 0, spec.cell ? 1 : 0, spec.rowL || '', JSON.stringify(spec.n)].join('|');",
'cache key rowL')

# J. Хелпер начала песни + spec.start + атрибут карточки.
t = rep(t,
"function renderTabInsertHtml(sec, sq, parentTs, interactive = true, cellOpts = null) {",
"""// 0.963: таб в начале песни — первая секция, первый квадрат, а для
// ячейки — первое событие: её ряд открывается вводимой чертой.
function tabInsertStartsSong(sec, sq, isCell, ei) {
  try {
    const secs = typeof sections !== 'undefined' && Array.isArray(sections) ? sections : null;
    if (!secs || !secs.length || !sec || !sq) return false;
    const firstSec = secs[0];
    if (firstSec !== sec && firstSec.id !== sec.id) return false;
    const sqs = Array.isArray(firstSec.squares) ? firstSec.squares : [];
    if (!sqs.length) return false;
    const firstSq = sqs[0];
    if (firstSq !== sq && firstSq.id !== sq.id) return false;
    if (isCell) return ei === 0;
    return true;
  } catch (_) { return false; }
}

function renderTabInsertHtml(sec, sq, parentTs, interactive = true, cellOpts = null) {""",
'starts song helper')

t = rep(t,
"  if (editorEngine || tabInsertEndsSong(sec, sq, isCell, ei)) thumbSpecObj.end = 1;",
"""  if (editorEngine || tabInsertEndsSong(sec, sq, isCell, ei)) thumbSpecObj.end = 1;
  if (tabInsertStartsSong(sec, sq, isCell, ei)) thumbSpecObj.start = 1;""",
'spec start flag')

t = rep(t,
"""  return `<div class="${cardClass}" data-sec="${sec.id}" data-square="${sq.id}" data-ei="${ei}"` +""",
"""  return `<div class="${cardClass}" data-sec="${sec.id}" data-square="${sq.id}" data-ei="${ei}"${thumbSpecObj.start ? ' data-tab-start="1"' : ''}` +""",
'card data-tab-start')

# K. Расширение viewBox под аспект бокса для row-first карточек.
t = rep(t,
"songEnd = false, alignRight = false, leftBar = '') {",
"songEnd = false, alignRight = false, leftBar = '', fitAspect = 0) {",
'signature fitAspect')

t = rep(t,
"  // 0.957: закрывающая черта фрагмента. alphaTab рисует финальную",
"""  // 0.963: доп. ширина viewBox при расширении под аспект бокса (см. ниже).
  let viewBoxExtraW = 0;
  // 0.957: закрывающая черта фрагмента. alphaTab рисует финальную""",
'viewBoxExtraW decl')

t = rep(t,
"""        if (leftBar === 'open') { mkRect(lx, thickW); mkRect(lx + thickW + sep, thinW); }
        else mkRect(lx, thinW);
      }
    }
  }
""",
"""        if (leftBar === 'open') { mkRect(lx, thickW); mkRect(lx + thickW + sep, thinW); }
        else mkRect(lx, thinW);
      }
      // 0.963: широкий бокс (зум/широкое окно) при meet по высоте даёт
      // letterbox справа — линии row-first карточки обрываются
      // посреди ячейки, стык с соседом рвётся. Расширяем viewBox точно
      // под аспект бокса: масштаб картинки не меняется, последние
      // сегменты линий стана и правая черта уходят на новый правый
      // край — левая черта у левого края, линии доходят до стыка.
      if (leftBar && fitAspect > 0 && !barRemap) {
        const svgWExt = parseFloat(svgEl.getAttribute('width')) || 0;
        const svgHExt = parseFloat(svgEl.getAttribute('height')) || 0;
        const x0Ext = Math.max(0, Math.min(Number(offsetLeft) || 0, Math.max(0, svgWExt - 24)));
        const ext = fitAspect * svgHExt - Math.max(1, svgWExt - x0Ext);
        if (ext > 2) {
          viewBoxExtraW = ext;
          rects.forEach((r) => {
            const g = geom(r);
            if (!Number.isFinite(g.x) || !Number.isFinite(g.w) || !Number.isFinite(g.h)) return;
            if (g.h <= 0 || g.h > 6) return;
            if (g.y < staffTop - 1 || g.y + g.h > staffBottom + 1) return;
            if (Math.abs(g.x + g.w - staffRight) > 2) return;
            r.setAttribute('width', String(g.w + ext));
          });
          if (thin && thin.el) {
            const cx = parseFloat(thin.el.getAttribute('x'));
            if (Number.isFinite(cx)) thin.el.setAttribute('x', String(cx + ext));
          }
          if (songEnd && thick && thick.el) {
            const cx = parseFloat(thick.el.getAttribute('x'));
            if (Number.isFinite(cx)) thick.el.setAttribute('x', String(cx + ext));
          }
        }
      }
    }
  }
""",
'aspect extension')

t = rep(t,
"clone.setAttribute('viewBox', `${x0} 0 ${Math.max(1, w - x0)} ${h}`);",
"clone.setAttribute('viewBox', `${x0} 0 ${Math.max(1, w - x0 + viewBoxExtraW)} ${h}`);",
'viewBox extra width')

# L. Аспект бокса в спецификации скана + ключ кэша.
t = rep(t,
"    if (rowL) spec.rowL = rowL;",
"""    if (rowL) spec.rowL = rowL;
    if (rowL && el.clientHeight) spec.ar = +(measuredRaw / el.clientHeight).toFixed(3);""",
'spec ar')

t = rep(t,
"spec.rowL || '', JSON.stringify(spec.n)",
"spec.rowL || '', spec.rowL ? Math.round((spec.ar || 0) * 100) : 0, JSON.stringify(spec.n)",
'cache key ar')

# M. Пейлоад: fitAspect из spec.ar.
t = rep(t,
"const svg = tabThumbSvgForCell(svgEl, encodeURIComponent(JSON.stringify(outList)), offsetLeft, serviceRight, barRemap, firstBeatX0, !!(spec && spec.end), !!(spec && spec.cell), (spec && spec.rowL) || '');",
"const svg = tabThumbSvgForCell(svgEl, encodeURIComponent(JSON.stringify(outList)), offsetLeft, serviceRight, barRemap, firstBeatX0, !!(spec && spec.end), !!(spec && spec.cell), (spec && spec.rowL) || '', (spec && spec.rowL) ? (Number(spec.ar) || 0) : 0);",
'payload fitAspect')

t = rep(t, '· ver 0.962</span>', '· ver 0.963</span>', 'version marker')

HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, "const CACHE_NAME = 'struchord-v962';", "const CACHE_NAME = 'struchord-v963';", 'sw cache')
SW.write_text(s, encoding='utf-8')

print('PATCH 0.963 APPLIED')
