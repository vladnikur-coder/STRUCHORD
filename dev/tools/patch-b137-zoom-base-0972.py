#!/usr/bin/env python3
"""0.972 (B-137): зум больше не перепечатывает таб-картинки.

Дефект 0.970: после отпускания пальцев картинка скачком менялась —
перепечать alphaTab после зума давала другие позиции нот, масштаб
и высоту блока, чем растянутая картинка посреди жеста.

Решение владельца: вид при любом масштабе = печать для 100% +
горизонтальное растяжение (tabThumbStretch*).

1. Перепечать по зуму убрана полностью (scheduleTabThumbZoomRescan
   и tabThumbZoomRescan со всеми вызовами удалены).
2. Сетка и блоки печатаются по БАЗОВОЙ ширине: скан делит живой
   замер на squareZoom (tabThumbGridBase; Лента и окно редактора
   гейтятся спеками nat/cell и печатаются по живой ширине как
   прежде). spec.ar и thumbRefH — тоже в базовых единицах; ключ
   кэша стабилен сквозь зум.
3. Растяжение после жеста не снимается: цикл tabThumbStretchLoop
   останавливается сам (жест окончен), атрибуты остаются.
   Снятие — только на 100% (applySquareZoom) и перед перепечаткой
   по ресайзу окна. ensure перезапускает остановленный цикл по
   тем же снимкам при новом жесте.
4. Новые картинки при масштабе не 100% растягиваются сразу в
   tabThumbStretchAfterPrint по факту зума (а не по флагу снимка):
   открытие в уже установленном зуме и правки/тема в зуме дают тот
   же вид без жеста (послепечаточный снимок по текущей геометрии —
   высота ряда от зума не зависит, grid-auto-rows фиксирована).
5. Resize/поворот экрана (tabThumbOnResize, дебаунс 250 мс):
   перепечатка только изменившихся по базовой ширине (>8 px),
   растяжение снимается и переснимается от новой базовой ширины.

Лента и окно редактора не затрагиваются (гейты по spec.nat/cell
и селектору .squares-list).

Применять к 0.971 одним запуском. Версия: 0.971 -> 0.972, sw -> struchord-v972.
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

# 1) markZooming: комментарий снимка + конец жеста без перепечатки.
t = rep(t,
"""  // 0.968: снимок геометрии картинок для растяжения по горизонтали
  // на время жеста — до включения content-visibility ниже (иначе
  // внеэкранные квадраты не измерить).""",
"""  // 0.968/0.972: снимок геометрии картинок для горизонтального
  // растяжения — до включения content-visibility ниже (иначе
  // внеэкранные квадраты не измерить).""",
'markZooming snapshot comment')

t = rep(t,
"""    // 0.967: жест окончен, content-visibility снята — миниатюры,
    // не измерившиеся во время жеста, получат перепечать теперь.
    if (typeof scheduleTabThumbZoomRescan === 'function') scheduleTabThumbZoomRescan();""",
"""    // 0.972: жест окончен — растяжение остаётся на месте (цикл
    // остановится сам в tabThumbStretchLoop), перепечатки нет.""",
'markZooming end no reprint')

# 2) scheduleTabThumbZoomRescan удалён целиком.
t = rep(t,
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
    try {
      // 0.968: жест ещё идёт (markZooming) — временное растяжение не
      // снимаем: перепечатанные по ходу картинки подхватит
      // tabThumbStretchAfterPrint. Снятие — когда жест окончен:
      // все временные стили/атрибуты уходят, прежний вид и
      // перепечать 0.967 дальше своим путём.
      const gestureLive = typeof isZoomingNow !== 'undefined' && isZoomingNow;
      if (!gestureLive && typeof teardownTabThumbZoomStretch === 'function') teardownTabThumbZoomStretch();
      tabThumbZoomRescan();
    } catch (_) {}
  }, 220);
}""",
"""// 0.972: зум больше НЕ перепечатывает таб-картинки (перепечать 0.967
// отменена): печать всегда по базовой (100%-й) ширине, масштаб —
// только горизонтальное растяжение tabThumbStretch*, которое после
// жеста остаётся на месте и снимается лишь на 100%.""",
'remove zoom rescan scheduler')

# 3) applySquareZoom: снимок только при зуме; на 100% — снятие.
t = rep(t,
"""  // 0.968: до изменения ширины — снимок картинок для горизонтального
  // растяжения на время жеста (все пути зума идут через эту функцию).
  if (typeof ensureTabThumbZoomStretch === 'function') ensureTabThumbZoomStretch();""",
"""  // 0.968/0.972: до изменения ширины — снимок картинок для
  // горизонтального растяжения (все пути зума идут через эту
  // функцию). На 100% растяжение снимаем после записи ширины.
  if (squareZoom > 1.001 && typeof ensureTabThumbZoomStretch === 'function') ensureTabThumbZoomStretch();""",
'applySquareZoom ensure gate')

t = rep(t,
"""  // 0.967: миниатюры сетки перепечатаются под новую ширину после паузы.
  if (typeof scheduleTabThumbZoomRescan === 'function') scheduleTabThumbZoomRescan();""",
"""  // 0.972: на 100% растяжение больше не нужно — снимаем (картинка
  // уже базовая печать, перепечатывать нечего).
  if (squareZoom <= 1.001 && typeof teardownTabThumbZoomStretch === 'function') teardownTabThumbZoomStretch();""",
'applySquareZoom teardown at 100%')

# 4) Цикл растяжения: остановка без снятия после жеста.
t = rep(t,
"""function tabThumbStretchLoop() {
  tabThumbStretchRAF = 0;
  if (!tabThumbStretchActive) return;
  tabThumbStretchRecords = tabThumbStretchRecords.filter((rec) => tabThumbStretchUpdateOne(rec));
  if (tabThumbStretchActive && typeof requestAnimationFrame === 'function') {
    tabThumbStretchRAF = requestAnimationFrame(tabThumbStretchLoop);
  }
}""",
"""function tabThumbStretchLoop() {
  tabThumbStretchRAF = 0;
  if (!tabThumbStretchActive) return;
  tabThumbStretchRecords = tabThumbStretchRecords.filter((rec) => tabThumbStretchUpdateOne(rec));
  // 0.972: жест идёт — цикл продолжается; жест окончен — цикл
  // останавливаем, растяжение НЕ снимаем: вид при этом масштабе —
  // базовая печать плюс это растяжение. Снятие — только на 100%
  // (applySquareZoom) и перед перепечаткой по ресайзу окна.
  const gesturing = typeof isZoomingNow !== 'undefined' && isZoomingNow;
  if (gesturing && typeof requestAnimationFrame === 'function') {
    tabThumbStretchRAF = requestAnimationFrame(tabThumbStretchLoop);
    return;
  }
  if (tabThumbZoomFactor() <= 1.001 && typeof teardownTabThumbZoomStretch === 'function') teardownTabThumbZoomStretch();
}""",
'stretch loop settles')

# 5) ensure: перезапуск остановленного цикла по готовым снимкам.
t = rep(t,
"""function ensureTabThumbZoomStretch() {
  if (tabThumbStretchActive) return;
  if (typeof document === 'undefined' || !document.querySelectorAll) return;
  const svgs = document.querySelectorAll('.squares-list .tab-thumb svg');
  if (!svgs.length) return;
  const recs = [];
  Array.from(svgs).forEach((svg) => {
    let rec = null;
    try { rec = tabThumbStretchSnapshot(svg); } catch (_) {}
    if (rec) recs.push(rec);
  });
  if (!recs.length) return;
  tabThumbStretchRecords = recs;
  tabThumbStretchActive = true;
  recs.forEach((rec) => { try { tabThumbStretchUpdateOne(rec); } catch (_) {} });
  if (typeof requestAnimationFrame === 'function') tabThumbStretchRAF = requestAnimationFrame(tabThumbStretchLoop);
}""",
"""function ensureTabThumbZoomStretch() {
  if (!tabThumbStretchActive) {
    if (typeof document === 'undefined' || !document.querySelectorAll) return;
    const svgs = document.querySelectorAll('.squares-list .tab-thumb svg');
    if (!svgs.length) return;
    const recs = [];
    Array.from(svgs).forEach((svg) => {
      let rec = null;
      try { rec = tabThumbStretchSnapshot(svg); } catch (_) {}
      if (rec) recs.push(rec);
    });
    if (!recs.length) return;
    tabThumbStretchRecords = recs;
    tabThumbStretchActive = true;
    recs.forEach((rec) => { try { tabThumbStretchUpdateOne(rec); } catch (_) {} });
  }
  // 0.972: растяжение осевшее (цикл остановлен после жеста) —
  // новый жест/зум просто перезапускает цикл по тем же снимкам.
  if (!tabThumbStretchRAF && typeof requestAnimationFrame === 'function') tabThumbStretchRAF = requestAnimationFrame(tabThumbStretchLoop);
}""",
'ensure restarts settled loop')

# 6) AfterPrint: растягивать по факту зума, а не флага снимка.
t = rep(t,
"""function tabThumbStretchAfterPrint(el) {
  if (!tabThumbStretchActive || !el || !el.querySelector) return;
  const svg = el.querySelector('.tab-thumb svg');
  if (!svg || (svg.closest && !svg.closest('.squares-list'))) return;
  const rec = tabThumbStretchSnapshot(svg);
  if (!rec) return;
  tabThumbStretchRecords.push(rec);
  tabThumbStretchUpdateOne(rec);
}""",
"""function tabThumbStretchAfterPrint(el) {
  if (!el || !el.querySelector) return;
  // 0.972: картинка печатается по базовой ширине; при масштабе не
  // 100% растягиваем её сразу — в том числе когда снимка жеста ещё
  // не было (открытие в уже установленном зуме, правка, тема).
  if (tabThumbZoomFactor() <= 1.001) return;
  const svg = el.querySelector('.tab-thumb svg');
  if (!svg || (svg.closest && !svg.closest('.squares-list'))) return;
  const rec = tabThumbStretchSnapshot(svg);
  if (!rec) return;
  tabThumbStretchRecords = tabThumbStretchRecords.filter((r) => r.svg && r.svg.isConnected);
  tabThumbStretchRecords.push(rec);
  tabThumbStretchActive = true;
  tabThumbStretchUpdateOne(rec);
}""",
'after print stretches at zoom')

# 7) tabThumbZoomRescan заменён на базовую ширину + resize-обработчик.
t = rep(t,
"""function tabThumbZoomRescan() {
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
}""",
"""function tabThumbZoomFactor() {
  return (typeof squareZoom === 'number' && squareZoom > 0) ? squareZoom : 1;
}
// 0.972: сетка и блоки печатаются по БАЗОВОЙ (100%-й) ширине — вид
// при любом масштабе = эта печать + горизонтальное растяжение
// (tabThumbStretch*), перепечатки по зуму больше нет. Лента и окно
// редактора масштаба квадратов не имеют: живой замер как есть.
function tabThumbGridBase(spec, measuredRaw) {
  if (!spec || !(spec.cell || spec.nat)) return measuredRaw;
  const z = tabThumbZoomFactor();
  return z > 1.001 ? measuredRaw / z : measuredRaw;
}
let tabThumbResizeTimer = 0;
function tabThumbOnResize() {
  // 0.972: окно изменилось (в т.ч. поворот экрана) — базовая ширина
  // ячеек другая: снимки растяжения и метки печати протухли.
  // Помечаем изменившиеся по базовой ширине миниатюры на перепечать,
  // снимаем растяжение и пересканируем; новые картинки при зуме
  // растянутся в tabThumbStretchAfterPrint, уцелевшие — снимем заново.
  if (tabThumbResizeTimer) clearTimeout(tabThumbResizeTimer);
  tabThumbResizeTimer = setTimeout(() => {
    tabThumbResizeTimer = 0;
    try {
      const zF = tabThumbZoomFactor();
      let anyCleared = false;
      if (typeof document !== 'undefined' && document.querySelectorAll) {
        document.querySelectorAll('.squares-list [data-tab-thumb][data-thumb-done="1"]').forEach((el) => {
          let spec = null;
          try { spec = JSON.parse(decodeURIComponent(el.dataset.tabThumb)); } catch (_) {}
          if (!spec || !(spec.cell || spec.nat)) return;
          const base = (el.clientWidth || 0) / (zF > 1.001 ? zF : 1);
          const printedW = Number(el.dataset.thumbW) || 0;
          if (printedW > 0 && base > 0 && Math.abs(base - printedW) > 8) {
            delete el.dataset.thumbDone;
            delete el.dataset.thumbW;
            delete el.dataset.thumbRefH;
            anyCleared = true;
          }
        });
      }
      if (anyCleared && tabThumbStretchActive && typeof teardownTabThumbZoomStretch === 'function') teardownTabThumbZoomStretch();
      if (typeof tabThumbScheduleScan === 'function') tabThumbScheduleScan();
      if (anyCleared && zF > 1.001 && typeof ensureTabThumbZoomStretch === 'function') ensureTabThumbZoomStretch();
    } catch (_) {}
  }, 250);
}
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('resize', tabThumbOnResize);
  window.addEventListener('orientationchange', tabThumbOnResize);
}""",
'base width helpers + resize')

# 8) tabThumbApply: комментарий про растяжение новой печати.
t = rep(t,
"""  // 0.968: перепечаталась посреди жеста зума — растяжение по
  // горизонтали применяется к новой картинке.""",
"""  // 0.968/0.972: картинка напечатана по базовой ширине — при
  // масштабе не 100% растяжение по горизонтали применяется сразу.""",
'apply comment')

# 9) Скан: спека раньше протухания; сравнение по базовой ширине.
t = rep(t,
"""    if (el.dataset.thumbDone) {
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
    }""",
"""    let spec = null;
    try {
      spec = JSON.parse(decodeURIComponent(el.dataset.tabThumb));
    } catch (_) {
      if (!el.dataset.thumbDone) el.dataset.thumbDone = 'bad';
      return;
    }
    if (!spec || !Array.isArray(spec.n) || !spec.n.length) {
      if (!el.dataset.thumbDone) el.dataset.thumbDone = 'bad';
      return;
    }
    if (el.dataset.thumbDone) {
      // 0.947: картинка могла быть напечатана по неверной ширине (первый
      // вход в песню — клетка ещё без раскладки, печаталась по запасу):
      // живая ширина сильно расходится с шириной печати — снимем метку
      // и напечатаем заново ниже. Прочие готовые («bad»/«fail») не трогаем.
      // 0.972: сравниваем БАЗОВЫЕ ширины — зум сам по себе протуханием
      // не считается и перепечатки не вызывает.
      const printedW = Number(el.dataset.thumbW) || 0;
      const baseMeas = tabThumbGridBase(spec, measuredRaw);
      const stale = el.dataset.thumbDone === '1' && printedW > 0 && baseMeas >= 120
        && Math.abs(baseMeas - printedW) > Math.max(32, printedW * 0.35);
      if (!stale) return;
      delete el.dataset.thumbDone;
      delete el.dataset.thumbW;
    }""",
'scan stale by base width')

# 10) Скан: аспект и высота первой печати — в базовых единицах.
t = rep(t,
"""      // прежние, при возврате на 100% — исходный аспект и кэш.
      let refH = el.clientHeight;
      if (!spec.cell) {
        const storedRefH = Number(el.dataset.thumbRefH) || 0;
        if (storedRefH > 0) refH = storedRefH;
        else el.dataset.thumbRefH = String(Math.round(refH));
      }
      spec.ar = +(measuredRaw / refH).toFixed(3);""",
"""      // прежние, при возврате на 100% — исходный аспект и кэш.
      // 0.972: замер и высота — в базовых (100%-х) единицах: при
      // не-100% масштабе живые ширина/высота больше ровно на него.
      const zDiv = tabThumbZoomFactor() > 1.001 ? tabThumbZoomFactor() : 1;
      let refH = el.clientHeight / zDiv;
      if (!spec.cell) {
        const storedRefH = Number(el.dataset.thumbRefH) || 0;
        if (storedRefH > 0) refH = storedRefH;
        else el.dataset.thumbRefH = String(Math.round(refH));
      }
      spec.ar = +(measuredRaw / zDiv / refH).toFixed(3);""",
'scan aspect by base')

# 11) Скан: ширина печати — базовая для сетки/блоков.
t = rep(t,
"""    delete el.dataset.thumbWait;
    const measured = measuredRaw;
    const width = Math.max(120, Math.round(measured / 8) * 8);""",
"""    delete el.dataset.thumbWait;
    // 0.972: сетка/блоки печатаются по базовой ширине (100%);
    // Лента и окно редактора — по живой (гейт в tabThumbGridBase).
    const measured = tabThumbGridBase(spec, measuredRaw);
    const width = Math.max(120, Math.round(measured / 8) * 8);""",
'scan print width by base')

t = rep(t, '· ver 0.971', '· ver 0.972', 'version marker')
HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, 'struchord-v971', 'struchord-v972', 'sw cache')
SW.write_text(s, encoding='utf-8')
print('done')
