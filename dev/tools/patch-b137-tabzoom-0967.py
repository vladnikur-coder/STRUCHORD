#!/usr/bin/env python3
"""0.967 (B-137, репорт владельца по 0.966 + видео зума): при зуме
квадратов (.squares-list шире, высота ячеек прежняя) таб-картинки
сеточных ячеек не перепечатывались: скан миниатюр запускается
только по DOM-мутациям (MutationObserver childList) и по добавлению
узлов, а зум меняет ширину чистым CSS (inline width у .squares-list)
— окно не ресайзится, узлов не добавляется. Итог на видео (264%):
буквенные ячейки растянуты, а стан остался печатью 100%-й ширины,
прижат meet-вписыванием к одному краю (первая в ряду — влево,
прочие — вправо), пустота по другую сторону, балки у прижатых
вправо висят под нижней границей ячейки; отдельный блок при этом
честно рос в обе стороны (svg height:auto).

Лечение: зум — центральная точка applySquareZoom. После паузы
жеста (дебаунс 220 мс, не на каждом кадре щипка) снимаем метку
готовности у миниатюр внутри .squares-list, чья живая ширина
заметно ушла от ширины печати (thumbW), и запускаем обычный скан:
ключ кэша включает ширину и аспект бокса, alphaTab перепечатывает
стан на новую ширину — линии доходят до стыков, высота стана и
размер цифр прежние (перераскладка alphaTab, а не растяжение svg),
балки снова внутри. Второй запуск — в конце жеста зума
(markZooming, снятие is-zooming), когда content-visibility больше
не прячет внеэкранные квадраты от замера. Лента и превью редактора
в .squares-list не живут и зумом квадратов не затрагиваются.

Применять к 0.966 одним запуском. Версия: 0.966 -> 0.967, sw -> struchord-v967.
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
"function applySquareZoom(immediate) {",
"""// 0.967: зум квадратов меняет ширину ячеек без DOM-мутаций, поэтому
// скан миниатюр сам не запускается и таб-картинки остаются печатью
// стопроцентной ширины (прижаты к краю meet-вписывания, пустота по
// другую сторону, балки под нижней границей). После паузы жеста
// помечаем протухшие по ширине миниатюры сетки и пересканируем:
// alphaTab перепечатывает стан на новую ширину — высота и цифры
// прежние, края у стыков ячеек. Дебаунс — чтобы не печатать на
// каждом кадре щипка.
let tabThumbZoomTimer = 0;
function scheduleTabThumbZoomRescan() {
  if (typeof tabThumbZoomRescan !== 'function') return;
  if (tabThumbZoomTimer) clearTimeout(tabThumbZoomTimer);
  tabThumbZoomTimer = setTimeout(() => {
    tabThumbZoomTimer = 0;
    try { tabThumbZoomRescan(); } catch (_) {}
  }, 220);
}
function applySquareZoom(immediate) {""",
'scheduleTabThumbZoomRescan definition')

t = rep(t,
"""  // Помечаем пересчёт — флаг, чтение ленивое, на жесте это бесплатно.
  if (typeof invalidateChordWrapperRects === 'function') invalidateChordWrapperRects();""",
"""  // Помечаем пересчёт — флаг, чтение ленивое, на жесте это бесплатно.
  if (typeof invalidateChordWrapperRects === 'function') invalidateChordWrapperRects();
  // 0.967: миниатюры сетки перепечатаются под новую ширину после паузы.
  if (typeof scheduleTabThumbZoomRescan === 'function') scheduleTabThumbZoomRescan();""",
'applySquareZoom hook')

t = rep(t,
"""  zoomingOffTimer = setTimeout(() => {
    zoomingOffTimer = 0;
    isZoomingNow = false;
    document.body.classList.remove('is-zooming');
  }, 600);""",
"""  zoomingOffTimer = setTimeout(() => {
    zoomingOffTimer = 0;
    isZoomingNow = false;
    document.body.classList.remove('is-zooming');
    // 0.967: жест окончен, content-visibility снята — миниатюры,
    // не измерившиеся во время жеста, получат перепечать теперь.
    if (typeof scheduleTabThumbZoomRescan === 'function') scheduleTabThumbZoomRescan();
  }, 600);""",
'markZooming end hook')

t = rep(t,
"function tabThumbScan(root) {",
"""// 0.967: протухание миниатюр сетки после зума квадратов. Снимаем
// метку готовности у тех, чья живая ширина заметно ушла от ширины
// печати (thumbW): скан перепечатает их под новую ширину (ключ
// кэша включает ширину и аспект бокса). Лента и превью редактора
// не в .squares-list и зумом квадратов не затрагиваются.
function tabThumbZoomRescan() {
  if (typeof document === 'undefined' || !document.querySelectorAll) return;
  document.querySelectorAll('.squares-list [data-tab-thumb][data-thumb-done="1"]').forEach((el) => {
    const printedW = Number(el.dataset.thumbW) || 0;
    const measured = el.clientWidth || (el.parentElement && el.parentElement.clientWidth) || 0;
    if (printedW > 0 && measured > 0 && Math.abs(measured - printedW) > Math.max(16, printedW * 0.06)) {
      delete el.dataset.thumbDone;
      delete el.dataset.thumbW;
    }
  });
  if (typeof tabThumbScheduleScan === 'function') tabThumbScheduleScan();
}
function tabThumbScan(root) {""",
'tabThumbZoomRescan definition')

t = rep(t,
"    if ((rowL || spec.cell) && el.clientHeight) spec.ar = +(measuredRaw / el.clientHeight).toFixed(3);",
"""    if ((rowL || spec.cell) && el.clientHeight) {
      // 0.967: блоку высота тела — производное от самой картинки
      // (height:auto): живая высота в момент зума уже растянута
      // старой печатью, и аспект от неё фиксирует растянутую
      // высоту как норму (неподвижная точка fitAspect). Для
      // не-ячейки берём высоту первой печати (до неё высоту задаёт
      // карточка) и помним её на элементе: при зуме высота и цифры
      // прежние, при возврате на 100% — исходный аспект и кэш.
      let refH = el.clientHeight;
      if (!spec.cell) {
        const storedRefH = Number(el.dataset.thumbRefH) || 0;
        if (storedRefH > 0) refH = storedRefH;
        else el.dataset.thumbRefH = String(Math.round(refH));
      }
      spec.ar = +(measuredRaw / refH).toFixed(3);
    }""",
'block refH for fitAspect')

t = rep(t, '· ver 0.966', '· ver 0.967', 'version marker')
HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, 'struchord-v966', 'struchord-v967', 'sw cache')
SW.write_text(s, encoding='utf-8')
print('done')
