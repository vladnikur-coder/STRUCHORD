#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""0.903 · B-12.12 · окно «Таб-вставка»: работающий авто-масштаб, линейка счёта
блока с номерами долей всегда, объединение подложек цифр, поля краёв блока.

Применяется ОДИН раз к STRUCHORD.html версии 0.902 (вручную HTML не править —
правило владельца). Каждая замена проверяется на единственность: при нуле или
двух вхождениях скрипт печатает «ПАТЧ НЕ ПРИМЕНЁН» и ничего не записывает.

Запуск из корня репозитория:
    python3 dev/tools/patch-b12-tab-editor-autofit-0903.py

Что меняет (решения владельца R8 от 2026-12-02 — dev/specs/tab-insert/approved-decisions.md, 0.903):
  1. Авто-масштаб: замер ПОСЛЕ раскладки (в Chromium на renderFinished
     scrollHeight == clientHeight, поэтому 0.897 вживую не шагал); старт с
     самой крупной ступени; «всё влезло» ищем до цифр 14 px, иначе откат на
     1.2 (16,8 px) + признак прокрутки; пересчёт по открытию/длине/размеру
     окна/кнопке «Авто», но не по правке ноты; стану 42 % высоты окна при ≥ 800 px.
  2. Линейка блока: номера долей всегда, строго по времени, 13 px; конфликт с
     «и/та» под нотой решает подпись (сдвиг ≤ 8 px и ≤ половины расстояния до
     соседней ноты, затем кегль ≥ 9 px), ничего не скрывается.
  3. Подложки цифр на одной линии с щелью < 6 px объединяются (блок и ячейка).
  4. Края блока: первая и последняя позиция не ближе ½ ширины цифры + 4 px от
     края стана; ось времени (ноты, засечки, номера, тактовые черты) — от этих полей.
"""
import sys

P = 'STRUCHORD.html'
with open(P, encoding='utf-8') as fh:
    src = fh.read()

if '· ver 0.902' not in src:
    print('ПАТЧ НЕ ПРИМЕНЁН: HTML не версии 0.902 (нет «· ver 0.902») — патч накладывается один раз на 0.902')
    sys.exit(1)
if 'tabAtFitAfterLayout' in src:
    print('ПАТЧ НЕ ПРИМЕНЁН: 0.903 уже в файле (есть tabAtFitAfterLayout)')
    sys.exit(1)


def rep(old, new, label):
    global src
    n = src.count(old)
    if n != 1:
        print(f'ПАТЧ НЕ ПРИМЕНЁН: «{label}» — вхождений {n}, нужно ровно 1')
        sys.exit(1)
    src = src.replace(old, new)


def rep_between(start_marker, end_marker, new, label):
    """Заменить участок от start_marker (включительно) до end_marker (исключительно)."""
    global src
    a = src.count(start_marker)
    b = src.count(end_marker)
    if a != 1 or b != 1:
        print(f'ПАТЧ НЕ ПРИМЕНЁН: «{label}» — маркеры start={a}, end={b}, нужно по 1')
        sys.exit(1)
    i = src.index(start_marker)
    j = src.index(end_marker)
    if not i < j:
        print(f'ПАТЧ НЕ ПРИМЕНЁН: «{label}» — конец раньше начала')
        sys.exit(1)
    src = src[:i] + new + src[j:]


# ---------------------------------------------------------------------------
# 1. CSS: стану 42 % высоты окна на экранах от 800 px (ниже — прежние 32vh/220 px)
# ---------------------------------------------------------------------------
rep(
    """  --tab-staff-min: clamp(13.75rem, 32vh, 34rem);
  --tab-status-slot: 2rem;
}
""",
    """  --tab-staff-min: clamp(13.75rem, 32vh, 34rem);
  --tab-status-slot: 2rem;
}
/* 0.903: на экранах от 800 px высоты стану отдаётся 42 % окна — 378 px на 900,
   336 px на 800: панели уплотнены в 0.875–0.897, место есть. Ниже 800 px
   (1366×680, планшет 768, ландшафт телефона) остаётся 32vh с минимумом 220 px. */
@media (min-height: 800px) {
  .tab-insert-editor { --tab-staff-min: clamp(13.75rem, 42vh, 34rem); }
}
/* 0.903: пока «Авто» перебирает масштабы (несколько перерисовок подряд), стан
   скрыт — размер host при этом сохраняется, замеры идут. Класс ставит и
   снимает tabAtFitSetVeil; защитный таймаут — 4 с. */
.tab-at-host.is-autofit-pending > svg,
.tab-at-host.is-autofit-pending .tab-at-cursor,
.tab-at-host.is-autofit-pending .tab-at-cursor-dot { visibility: hidden; }
""",
    'CSS --tab-staff-min 42vh',
)

# ---------------------------------------------------------------------------
# 2. Константы авто-масштаба и чистое правило шага
# ---------------------------------------------------------------------------
rep(
    """const TAB_AT_AUTO_SCALE_INDEX = 2; // 1.7 — крупный базовый масштаб стана
// 0.897: «Авто» больше не прибито к 1.7. Масштаб подбирается по замеру стана:
// самый крупный шаг списка, при котором вставка влезает в видимую область
// целиком — и по ширине, и по высоте. Цифра лада растёт вместе с масштабом:
// при 1.7 она занимает ≈23.8 px (замер владельца, Chromium 1280×900), то есть
// ≈14 px на единицу масштаба. Ниже 16 px цифры не опускаемся, пока стан
// высокий (≥250 px): мелкие цифры читаются хуже, чем прокрутка внутри стана.
const TAB_AT_DIGIT_PX_PER_SCALE = 14;
const TAB_AT_MIN_DIGIT_PX = 16;
const TAB_AT_TALL_STAFF_PX = 250;
""",
    """// 0.903: «Авто» стартует с САМОГО КРУПНОГО шага списка (2.1) и идёт вниз до
// первой ступени, при которой вся вставка видна целиком. До 0.903 старт был
// с 1.7, и вживую подбор не шагал вовсе — см. tabAtFitAfterLayout.
const TAB_AT_AUTO_SCALE_INDEX = 0;
// 0.897: «Авто» больше не прибито к 1.7. Масштаб подбирается по замеру стана:
// самый крупный шаг списка, при котором вставка влезает в видимую область
// целиком — и по ширине, и по высоте. Цифра лада растёт вместе с масштабом:
// при 1.7 она занимает ≈23.8 px (замер владельца, Chromium 1280×900), то есть
// ≈14 px на единицу масштаба. Ниже 16 px цифры не опускаемся, пока стан
// высокий (≥250 px): мелкие цифры читаются хуже, чем прокрутка внутри стана.
// 0.903 (решение владельца): правило безусловное — ради «всё влезло без
// прокрутки» цифры опускаются до 14 px (шаг 1.05 = 14,7 px; следующий 0.92 =
// 12,9 px уже мельче). Если и там вставка не помещается — откат на самый
// крупный шаг с цифрой ≥ 16 px (1.2 = 16,8 px) и явный признак прокрутки.
const TAB_AT_DIGIT_PX_PER_SCALE = 14;
const TAB_AT_MIN_DIGIT_PX = 16;
const TAB_AT_FIT_MIN_DIGIT_PX = 14;
""",
    'константы авто-масштаба',
)

rep(
    """// Самый мелкий шаг, на котором цифра лада ещё не мельче 16 px.
function tabAtReadableScaleIndex() {
  for (let i = TAB_AT_SCALES.length - 1; i >= 0; i -= 1) {
    if (tabAtDigitPx(TAB_AT_SCALES[i]) >= TAB_AT_MIN_DIGIT_PX - 1e-9) return i;
  }
  return TAB_AT_SCALES.length - 1;
}
// Куда шагнуть авто-масштабу. Чистая функция без DOM: правило проверяется
// тестом, которому не нужна настоящая раскладка браузера.
function tabAtAutoFitStep(index, info) {
  const last = TAB_AT_SCALES.length - 1;
  const at = Math.max(0, Math.min(last, Math.round(Number(index) || 0)));
  const overflowX = !!(info && info.overflowX);
  const overflowY = !!(info && info.overflowY);
  if (!overflowX && !overflowY) return { index: at, stop: true, scroll: false };
  if (at >= last) return { index: at, stop: true, scroll: overflowY };
  const next = TAB_AT_SCALES[at + 1];
  const tall = Number((info && info.hostHeight) || 0) >= TAB_AT_TALL_STAFF_PX;
  // Цифры мельче 16 px допустимы только ради ширины: тогда стан
  // прокручивается по вертикали, и об этом говорит индикатор.
  if (tall && !overflowX && tabAtDigitPx(next) < TAB_AT_MIN_DIGIT_PX - 1e-9) {
    return { index: at, stop: true, scroll: true };
  }
  return { index: at + 1, stop: false, scroll: false };
}
""",
    """// Самый мелкий шаг, на котором цифра лада ещё не мельче порога (0.903: порог —
// параметр; 16 px — откат «Авто», 14 px — предел поиска «всё влезло»).
function tabAtScaleIndexForDigitPx(minPx) {
  for (let i = TAB_AT_SCALES.length - 1; i >= 0; i -= 1) {
    if (tabAtDigitPx(TAB_AT_SCALES[i]) >= minPx - 1e-9) return i;
  }
  return TAB_AT_SCALES.length - 1;
}
// Самый мелкий шаг, на котором цифра лада ещё не мельче 16 px (1.2 = 16,8 px).
function tabAtReadableScaleIndex() {
  return tabAtScaleIndexForDigitPx(TAB_AT_MIN_DIGIT_PX);
}
// Куда шагнуть авто-масштабу. Чистая функция без DOM: правило проверяется
// тестом, которому не нужна настоящая раскладка браузера.
// 0.903 (решение владельца): по высоте шагаем вниз, пока не влезло, но не
// мельче 14 px (TAB_AT_FIT_MIN_DIGIT_PX); не влезло и там — откат на шаг с
// цифрой ≥ 16 px (он крупнее) и явная прокрутка. По ширине (0.897) — шагаем
// до конца списка: ширина одного такта важнее. Высота стана больше не влияет.
function tabAtAutoFitStep(index, info) {
  const last = TAB_AT_SCALES.length - 1;
  const at = Math.max(0, Math.min(last, Math.round(Number(index) || 0)));
  const overflowX = !!(info && info.overflowX);
  const overflowY = !!(info && info.overflowY);
  if (!overflowX && !overflowY) return { index: at, stop: true, scroll: false };
  if (overflowX) {
    if (at >= last) return { index: at, stop: true, scroll: true };
    return { index: at + 1, stop: false, scroll: false };
  }
  if (at < tabAtScaleIndexForDigitPx(TAB_AT_FIT_MIN_DIGIT_PX)) {
    return { index: at + 1, stop: false, scroll: false };
  }
  // Не влезло и при ≤ 14 px: откат на самый крупный шаг с цифрой ≥ 16 px.
  // Если мы уже мельче него (ручной зум, смена длины) — тот же откат.
  const fallback = tabAtScaleIndexForDigitPx(TAB_AT_MIN_DIGIT_PX);
  return { index: Math.min(at, fallback), stop: true, scroll: true };
}
""",
    'правило шага авто-масштаба',
)

# ---------------------------------------------------------------------------
# 3. tabAtZoom: «Авто» запрашивает пересчёт
# ---------------------------------------------------------------------------
rep(
    """  if (mode === 'auto') {
    editor.manualZoom = false;
    // 0.897: «Авто» — это не фиксированные 1.7, а самый крупный шаг,
    // при котором вставка влезает целиком; подбор идёт после рендера.
    tabAtScaleIndex = TAB_AT_AUTO_SCALE_INDEX;
  } else {
""",
    """  if (mode === 'auto') {
    editor.manualZoom = false;
    // 0.897: «Авто» — это не фиксированные 1.7, а самый крупный шаг,
    // при котором вставка влезает целиком; подбор идёт после рендера.
    // 0.903: старт — с самого крупного шага списка, и подбор запрошен явно.
    tabAtScaleIndex = TAB_AT_AUTO_SCALE_INDEX;
    tabAtFitRequest();
  } else {
""",
    'tabAtZoom auto',
)

# ---------------------------------------------------------------------------
# 4. tabAtRender: смена длины — по долям; первый показ — запрос подбора и наблюдатель
# ---------------------------------------------------------------------------
rep(
    """    // 0.897: длина вставки изменилась — «Авто» пересчитывается с самого
    // крупного шага, иначе стан остался бы мелким после сокращения.
    const prevBars = tabAtState ? tabAtState.barCount : null;
    if (prevBars != null && prevBars !== built.barCount && !editor.manualZoom) {
      tabAtScaleIndex = TAB_AT_AUTO_SCALE_INDEX;
      HOST_SCALE_HINT = TAB_AT_SCALES[tabAtScaleIndex] / 1.15;
      if (tabAtApi && tabAtApi.settings) tabAtApi.settings.display.scale = TAB_AT_SCALES[tabAtScaleIndex];
    }
""",
    """    // 0.897: длина вставки изменилась — «Авто» пересчитывается с самого
    // крупного шага, иначе стан остался бы мелким после сокращения.
    // 0.903: длина меряется ДЛЯМИМИ черновика (неполный такт меняет длину, не
    // меняя числа тактов), и пересчёт запрашивается явно: правка отдельной
    // ноты масштаб не трогает — стан не «прыгает» (решение владельца).
    const prevBeats = tabAtState ? tabAtState.draftBeats : null;
    if (prevBeats != null && prevBeats !== editor.draft.beats && !editor.manualZoom) {
      tabAtScaleIndex = TAB_AT_AUTO_SCALE_INDEX;
      HOST_SCALE_HINT = TAB_AT_SCALES[tabAtScaleIndex] / 1.15;
      if (tabAtApi && tabAtApi.settings) tabAtApi.settings.display.scale = TAB_AT_SCALES[tabAtScaleIndex];
      tabAtFitRequest();
    }
""",
    'tabAtRender длина',
)

rep(
    """      tabAtHostEl = host;
      tabAtApi = new alphaTab.AlphaTabApi(host, settings);
""",
    """      tabAtHostEl = host;
      tabAtApi = new alphaTab.AlphaTabApi(host, settings);
      // 0.903: открытие окна — первый запрос «Авто»; смена размера стана — тоже.
      tabAtFitRequest();
      tabAtWatchHost(host);
""",
    'tabAtRender создание API',
)

rep(
    """      beats: built.layout.totalSpan || editor.draft.beats,
      ts: tabGpMeter(editor),
""",
    """      beats: built.layout.totalSpan || editor.draft.beats,
      draftBeats: editor.draft.beats,
      ts: tabGpMeter(editor),
""",
    'tabAtState draftBeats',
)

rep(
    """        tabTechConsolidateHarmonics(host);
        if (!editor.manualZoom) tabAtAutoFit();
        tabAtSyncScrollHint();
        tabAtSyncZoomUi(editor);
        tabAtPlaceCursor();
        tabAtTidyStaffGlyphs(host);
        // Ключ и размер выравниваются по getBBox: к моменту renderFinished
        // раскладка SVG может быть ещё не посчитана, поэтому повторяем кадром
        // позже. Повтор безопасен: ключ уже скрыт, размер уже в рост цифры.
        if (typeof window !== 'undefined' && window.requestAnimationFrame) {
          window.requestAnimationFrame(() => { if (tabAtHostEl === host) tabAtTidyStaffGlyphs(host); });
        }
        tabAtSyncScrollHint();
        if(editor.gpBars)tabGpDecorate(editor);
""",
    """        tabTechConsolidateHarmonics(host);
        // 0.903: и подбор масштаба, и признак прокрутки меряют ВЫСОТУ
        // содержимого, а в момент renderFinished браузер её ещё не разложил
        // (замер в Chromium 1280×900: scrollHeight == clientHeight == 288 при
        // содержимом 836 px — поэтому «Авто» 0.897 вживую не шагал ни разу,
        // а признак прокрутки оставался скрытым). Оба ждут кадры после
        // раскладки — tabAtFitSchedule → tabAtFitAfterLayout.
        tabAtSyncZoomUi(editor);
        tabAtPlaceCursor();
        tabAtTidyStaffGlyphs(host);
        // Ключ и размер выравниваются по getBBox: к моменту renderFinished
        // раскладка SVG может быть ещё не посчитана, поэтому повторяем кадром
        // позже. Повтор безопасен: ключ уже скрыт, размер уже в рост цифры.
        if (typeof window !== 'undefined' && window.requestAnimationFrame) {
          window.requestAnimationFrame(() => {
            if (tabAtHostEl !== host) return;
            tabAtTidyStaffGlyphs(host);
            tabAtFitSchedule();
          });
        } else {
          tabAtFitSchedule();
        }
        if(editor.gpBars)tabGpDecorate(editor);
""",
    'renderFinished',
)

# ---------------------------------------------------------------------------
# 5. tabAtAutoFit: подбор только по запросу; отложенный замер; ResizeObserver
# ---------------------------------------------------------------------------
rep(
    """// Авто-масштаб: шагаем вниз не больше одного шага за рендер (рендер
// асинхронный), пока содержимое не влезет целиком. Как только влезло —
// останавливаемся: масштаб крупнее подобранного не нужен.
function tabAtAutoFit() {
  const host = tabAtHostEl, editor = tabInsertEditorState;
  if (!host || !tabAtApi || !tabAtApi.settings || host.hidden) return false;
  if (editor && editor.manualZoom) {
    tabAtSyncScrollHint();
    return false;
  }
  const info = tabAtOverflowInfo();
  const step = tabAtAutoFitStep(tabAtScaleIndex, info);
  if (step.stop) {
    tabAtSyncScrollHint();
    return false;
  }
  tabAtApplyScaleIndex(step.index);
  tabAtSyncScrollHint();
  return true;
}
""",
    """// Авто-масштаб: шагаем вниз не больше одного шага за рендер (рендер
// асинхронный), пока содержимое не влезет целиком. Как только влезло —
// останавливаемся: масштаб крупнее подобранного не нужен.
// 0.903: масштаб меняется только по ЗАПРОСУ (tabAtFitRequest) — открытие
// окна, смена длины вставки, смена размера стана, кнопка «Авто». Правка ноты
// рендерит стан снова, но масштаб не трогает: обновляется лишь признак
// прокрутки, стан не «прыгает» (решение владельца).
function tabAtAutoFit() {
  const host = tabAtHostEl, editor = tabInsertEditorState;
  if (!host || !tabAtApi || !tabAtApi.settings || host.hidden) return false;
  if (editor && editor.manualZoom) {
    tabAtSyncScrollHint();
    return false;
  }
  if (!tabAtFitPending) {
    tabAtSyncScrollHint();
    return false;
  }
  const info = tabAtOverflowInfo();
  const step = tabAtAutoFitStep(tabAtScaleIndex, info);
  if (step.stop) {
    tabAtFitPending = false;
    // 0.903: «стоп» может вернуть ДРУГОЙ шаг — откат с ≤14 px на шаг с
    // цифрой ≥ 16 px (правило владельца); применяем его, как и обычный шаг.
    if (step.index !== tabAtScaleIndex) {
      tabAtApplyScaleIndex(step.index);
      // Перерисовка снова придёт в renderFinished → tabAtFitSchedule, но
      // запрос уже снят: там только обновится признак прокрутки и курсор.
    }
    tabAtFitSetVeil(false);
    tabAtSyncScrollHint();
    return false;
  }
  tabAtFitSetVeil(true);
  tabAtApplyScaleIndex(step.index);
  tabAtSyncScrollHint();
  return true;
}

// 0.903: отложенный замер. На renderFinished содержимое стана ещё не разложено
// (в Chromium scrollHeight == clientHeight), поэтому подбор и признак
// прокрутки ждут два кадра и наличие самого <svg>. Стан без размеров (окно
// скрыто) — пробуем позже, но не вечно.
let tabAtFitPending = false;
let tabAtFitFrame = 0;
let tabAtFitTries = 0;
// 0.903: пока идёт цепочка подборов (до 7 перерисовок по ≈70 мс), стан
// скрыт классом is-autofit-pending — иначе владелец видит, как стан
// «прыгает» по масштабам. Защитный таймаут снимает класс, если цепочка
// оборвалась (ошибка рендера, закрытие окна).
let tabAtFitVeilTimer = 0;
function tabAtFitSetVeil(on) {
  const host = tabAtHostEl;
  if (host) host.classList.toggle('is-autofit-pending', !!on);
  if (tabAtFitVeilTimer) { clearTimeout(tabAtFitVeilTimer); tabAtFitVeilTimer = 0; }
  if (on && typeof setTimeout === 'function') {
    tabAtFitVeilTimer = setTimeout(() => {
      tabAtFitVeilTimer = 0;
      if (tabAtHostEl) tabAtHostEl.classList.remove('is-autofit-pending');
    }, 4000);
  }
}
function tabAtFitRequest() {
  tabAtFitPending = true;
}
function tabAtFitSchedule() {
  const raf = typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
    ? window.requestAnimationFrame.bind(window) : null;
  if (!raf) { tabAtFitAfterLayout(); return; }
  if (tabAtFitFrame && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(tabAtFitFrame);
  tabAtFitFrame = raf(() => {
    tabAtFitFrame = raf(() => { tabAtFitFrame = 0; tabAtFitAfterLayout(); });
  });
}
function tabAtFitAfterLayout() {
  const host = tabAtHostEl;
  if (!host || host.hidden || !tabAtApi) return;
  if (!(host.clientHeight > 0) || !(host.clientWidth > 0) || !host.querySelector('svg')) {
    tabAtFitTries += 1;
    if (tabAtFitTries < 40) tabAtFitSchedule();
    return;
  }
  tabAtFitTries = 0;
  if (!tabAtFitPending) tabAtFitSetVeil(false);
  tabAtAutoFit();
  // Курсор и текущий такт видны после пересчёта (0.875 → 0.903: сам вызов
  // читает scrollHeight, поэтому тоже после раскладки).
  tabAtPlaceCursor();
}
// 0.903: размер стана изменился (окно редактора или окно браузера) — «Авто»
// пересчитывается с самого крупного шага. В ручном режиме не вмешивается.
let tabAtHostObserver = null;
let tabAtHostObserved = null;
let tabAtHostSize = '';
function tabAtWatchHost(host) {
  if (tabAtHostObserved === host && tabAtHostObserver) return;
  if (tabAtHostObserver) { try { tabAtHostObserver.disconnect(); } catch (_) {} }
  tabAtHostObserver = null;
  tabAtHostObserved = null;
  tabAtHostSize = '';
  if (!host || typeof ResizeObserver !== 'function') return;
  const observer = new ResizeObserver(() => {
    const el = tabAtHostEl;
    if (!el || el !== host) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    const key = w + 'x' + h;
    if (key === tabAtHostSize) return;
    // Стан без размеров (окно ещё скрыто) — не запоминаем: следующее
    // сообщение с настоящими размерами считается первым.
    if (key === '0x0') return;
    const prev = tabAtHostSize;
    const first = !prev;
    const [pw, ph] = prev ? prev.split('x').map(Number) : [0, 0];
    tabAtHostSize = key;
    // Первое сообщение — первичная раскладка: подбор уже запрошен открытием.
    if (first) return;
    // Шум полосы прокрутки: когда содержимое стана перестаёт помещаться,
    // появляется вертикальная полоса и клиентская ширина падает на её
    // ширину (15–17 px); высота при этом та же. Это не смена размера окна —
    // перезапускать подбор нельзя, иначе он ходил бы по кругу.
    if (h === ph && Math.abs(w - pw) < 24) return;
    const editor = tabInsertEditorState;
    if (!editor || editor.manualZoom || !tabAtApi) return;
    tabAtFitRequest();
    if (tabAtScaleIndex !== TAB_AT_AUTO_SCALE_INDEX) {
      // Перерисовка придёт в renderFinished → tabAtFitSchedule само; явно
      // планировать нельзя — замер поспешил бы и счёл старую раскладку.
      tabAtApplyScaleIndex(TAB_AT_AUTO_SCALE_INDEX);
    } else {
      // Масштаб уже стартовый: перерисовки может не быть (изменилась только
      // высота) — меряем сами, после раскладки.
      tabAtFitSchedule();
    }
  });
  observer.observe(host);
  tabAtHostObserver = observer;
  tabAtHostObserved = host;
}
""",
    'tabAtAutoFit + отложенный замер',
)

# ---------------------------------------------------------------------------
# 6a. Открытие окна: старт «Авто» — самый крупный шаг на любом устройстве
# ---------------------------------------------------------------------------
rep(
    """  tabAtScaleIndex = (typeof window !== 'undefined' && window.innerWidth >= 769 && window.innerWidth <= 1025) ? 1
    : (typeof window !== 'undefined' && window.innerWidth <= 480) ? 3 : 2;
""",
    """  // 0.903: «Авто» стартует с самого крупного шага на любом устройстве и
  // идёт вниз до первой ступени, где вставка влезает (раньше старт зависел от
  // ширины окна: планшет 1.9, телефон 1.35, десктоп 1.7 — и подбор вживую не
  // шагал, см. tabAtFitAfterLayout). В ручном режиме индекс выставит кнопки.
  tabAtScaleIndex = TAB_AT_AUTO_SCALE_INDEX;
""",
    'открытие: стартовый индекс',
)

# ---------------------------------------------------------------------------
# 6b. Ручной зум: вуаль снята, запрос «Авто» отменён
# ---------------------------------------------------------------------------
rep(
    """  } else {
    editor.manualZoom = true;
    const step = Number(mode) > 0 ? -1 : 1;
""",
    """  } else {
    editor.manualZoom = true;
    tabAtFitPending = false;
    tabAtFitSetVeil(false);
    const step = Number(mode) > 0 ? -1 : 1;
""",
    'ручной зум',
)

# ---------------------------------------------------------------------------
# 6. Закрытие окна: индекс масштаба — константой, наблюдатель снят
# ---------------------------------------------------------------------------
rep(
    """    tabAtApi = null;
    tabAtHostEl = null;
    tabAtState = null;
    tabAtScaleIndex = 2;
    tabAtMountedOnce = false;
""",
    """    tabAtApi = null;
    tabAtHostEl = null;
    tabAtState = null;
    // 0.903: стартовый шаг «Авто» — константа (2.1), наблюдатель размера снят.
    tabAtScaleIndex = TAB_AT_AUTO_SCALE_INDEX;
    tabAtFitPending = false;
    tabAtFitSetVeil(false);
    tabAtWatchHost(null);
    tabAtMountedOnce = false;
""",
    'закрытие редактора',
)

# ---------------------------------------------------------------------------
# 7. Константы блока: щель подложек, поля краёв, правила линейки
# ---------------------------------------------------------------------------
rep(
    """// Подписи счёта не ближе этого друг к другу: приглушённый номер доли не
// ставится, если он налезает на номер соседней ноты (решение владельца).
const TAB_DIGITS_LABEL_MIN_GAP = 14;
""",
    """// 0.894: подписи счёта не ближе 14 px друг к другу — приглушённый номер доли
// не ставился, если он налезал на номер соседней ноты. 0.903 (решение
// владельца): номера долей не скрываются никогда; конфликт с «и/та» под нотой
// решают сдвиг подписи и её кегль — см. tabDigitsRulerPlace.
// 0.903: подложки цифр на одной линии струны с щелью меньше этого
// объединяются в одну плашку — иначе между цифрами остаётся «точка» обрывка.
const TAB_DIGITS_HALO_MIN_GAP = 6;
// 0.903: первая и последняя позиция блока — не ближе ½ ширины цифры + этот
// воздух к краю стана (рамка блока и точки репризы «|:»/»:|»).
const TAB_DIGITS_BLOCK_EDGE_AIR = 4;
// 0.903: «и/та» под нотой сдвигается от номера доли не больше чем на столько
// и не больше половины расстояния до ближайшей соседней ноты.
const TAB_DIGITS_LABEL_SHIFT_MAX = 8;
// 0.903: если сдвига не хватило — кегль ТОЛЬКО этой подписи, не ниже этого.
const TAB_DIGITS_LABEL_FONT_MIN = 9;
// Зазор между чернилами соседних подписей линейки (номер доли ↔ «и/та»), при
// котором они не считаются пересекающимися: 3 px — «та 3» читаются раздельно.
const TAB_DIGITS_LABEL_CLEAR = 3;
// Ширина знака линейки счёта (моноширинный шрифт): оценка чернил без браузера.
const TAB_DIGITS_LABEL_ADVANCE = 0.62;
""",
    'константы блока 0.903',
)

# ---------------------------------------------------------------------------
# 8. tabDigitsBlockPlace: поля краёв от ширины крайних цифр + помощники 0.903
# ---------------------------------------------------------------------------
rep_between(
    "// 0.894: координаты нот в БЛОКЕ редактора. Владелец: «в блоке ноты стоят на",
    "// Чистая раскладка стана: ноты → нотовые позиции, позиции → координаты.",
    """// 0.894: координаты нот в БЛОКЕ редактора. Владелец: «в блоке ноты стоят на
// равных расстояниях, поэтому ритм не виден — расставь их по времени, как в
// Ленте».
//
// Идеальный x = левое поле + (start / длина вставки) × ширина полосы. Дальше
// два ограничения:
//   • между центрами соседних позиций не меньше minGap = max(18 px, ширины
//     самой широкой цифры пары + 4 px) — иначе «12» налезает на соседа;
//   • если цепочка вылезает за правое поле, блок можно расширить до
//     needWidth (в разметке это minWidth квадрата, не шире ряда), а если и
//     ряда не хватило — интервалы сжимаются пропорционально, но НЕ ниже
//     minGap: цифры не налезают даже на самой узкой ручной ширине.
//
// 0.903 (решение владельца): края блока. Первая и последняя позиция (и аккорд
// из двух цифр) не прилипают к рамке и точкам репризы: центр не ближе
// половины ширины цифры + TAB_DIGITS_BLOCK_EDGE_AIR от края стана. Поля
// растут от обычного padX только наружу, а ось времени (идеальные x, засечки,
// номера долей, тактовые черты) считается от НИХ же — пропорции между нотами
// не меняются. Возвращаются padLeft/padRight, чтобы раскладка считала ось
// времени теми же полями.
//
// Функция чистая: только числа (доли и ширины цифр). Поэтому её и проверяет
// тест — jsdom не считает раскладку.
// opts: { starts: number[], halfW: number[], beats, padX, width }
function tabDigitsBlockPlace(opts) {
  const o = opts || {};
  const starts = Array.isArray(o.starts) ? o.starts : [];
  const halfW = Array.isArray(o.halfW) ? o.halfW : [];
  const padX = Math.max(0, Number(o.padX) || 0);
  const spanBeats = Math.max(1e-6, Number(o.beats) || 0);
  const n = starts.length;
  if (!n) return { xs: [], gaps: [], needWidth: 0, compressed: false, padLeft: padX, padRight: padX };
  const half = (i) => Math.max(0, Number(halfW[i]) || 0);
  const padLeft = Math.max(padX, half(0) + TAB_DIGITS_BLOCK_EDGE_AIR);
  const padRight = Math.max(padX, half(n - 1) + TAB_DIGITS_BLOCK_EDGE_AIR);
  // Зазор между позициями i и i+1 — по САМОЙ ШИРОКОЙ цифре пары.
  const gapAt = (i) => Math.max(
    TAB_DIGITS_STEP_MIN,
    Math.max(half(i), half(i + 1)) * 2 + TAB_DIGITS_BLOCK_INK_EXTRA,
  );
  // Позиции по времени с проходом слева направо: x_i = max(идеальный, x_{i-1} + minGap).
  const chain = (width) => {
    const inner = Math.max(1, width - padLeft - padRight);
    const xs = [];
    for (let i = 0; i < n; i += 1) {
      const ideal = padLeft + (Math.max(0, Number(starts[i]) || 0) / spanBeats) * inner;
      // Первая цифра целиком внутри: её чернила не должны лезть за поле.
      const lo = i === 0 ? padLeft : xs[i - 1] + gapAt(i - 1);
      xs.push(Math.max(ideal, lo));
    }
    const hi = width - padRight;
    return { xs, hi };
  };
  const fits = (width) => {
    const c = chain(width);
    return c.xs[n - 1] <= c.hi + 1e-6;
  };
  // needWidth — минимальная ширина, при которой цепочка влезает без сжатия.
  // Нижняя граница — оба поля плюс плотная упаковка всех minGap; выше она
  // монотонна (время растёт медленнее ширины), поэтому годится бисекция.
  let gapsSum = 0;
  for (let i = 0; i < n - 1; i += 1) gapsSum += gapAt(i);
  const wLo = padLeft + padRight + gapsSum + 0.01;
  const wHi = Math.max(wLo * 2, wLo + 1024);
  let needWidth = wHi;
  if (fits(wLo)) {
    needWidth = wLo;
  } else if (fits(wHi)) {
    let lo = wLo;
    let hi = wHi;
    for (let k = 0; k < 48 && hi - lo > 0.5; k += 1) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    needWidth = hi;
  }
  const width = Math.max(1, Number(o.width) || 0);
  const c = chain(width);
  let xs = c.xs;
  const gapsOf = (arr) => {
    const list = [];
    for (let i = 0; i < arr.length - 1; i += 1) list.push(arr[i + 1] - arr[i]);
    return list;
  };
  let gaps = gapsOf(xs);
  let compressed = false;
  const over = xs[n - 1] - c.hi;
  if (over > 1e-6) {
    // Сжатие: убираем «запас» (то, что выше minGap) пропорционально. Если
    // запаса нет вовсе — интервалы остаются на minGap, цифры не налезают,
    // а край блока просто обрезает хвост (ручная ширина уже не влезает).
    compressed = true;
    let room = 0;
    for (let i = 0; i < n - 1; i += 1) room += Math.max(0, gaps[i] - gapAt(i));
    const k = room > 1e-6 ? Math.min(1, over / room) : 0;
    const next = [xs[0]];
    for (let i = 0; i < n - 1; i += 1) {
      const g = Math.max(gapAt(i), gaps[i] - (gaps[i] - gapAt(i)) * k);
      next.push(next[i] + g);
    }
    xs = next;
    gaps = gapsOf(xs);
  }
  // 0.903: needWidth округляется ВВЕРХ до целого пикселя — раскладка сама
  // округляет ширину блока до целого (Math.round), а на ровно needWidth цепочка
  // обязана влезать без сжатия (округление до 0,1 вниз оставляло долг в сотые).
  return { xs, gaps, needWidth: Math.ceil(needWidth - 1e-9), compressed, padLeft, padRight };
}

// 0.903: подложки цифр (плашки под цифрами, закрывающие линию струны) с учётом
// объединения: на одной линии струны плашки с щелью меньше TAB_DIGITS_HALO_MIN_GAP
// сливаются в одну, иначе между двумя цифрами остаётся «точка» обрывка струна
// (владелец: пары «1·3» и «0·1» в «Дожди-Пистолеты»). Правило общее для блока
// и ячейки ряда; Лента не тронута — у неё подложка по чернилам цифры (0.883).
// Чистая функция от раскладки: возвращаются прямоугольники {x0, x1, y, h}.
function tabDigitsHaloRects(L) {
  if (!L) return [];
  const isLenta = L.layout === 'lenta';
  const rects = [];
  L.positions.forEach((p) => {
    p.digits.forEach((d) => {
      const size = Math.min(L.haloH, d.font * 1.12);
      const hw = isLenta ? Math.max(6, (d.w || L.haloW) + 2) : L.haloW;
      rects.push({ x0: p.x - hw / 2, x1: p.x + hw / 2, y: d.y, h: size, merged: 0 });
    });
  });
  if (isLenta) return rects;
  const byLine = new Map();
  rects.forEach((r) => {
    const key = r.y.toFixed(3);
    if (!byLine.has(key)) byLine.set(key, []);
    byLine.get(key).push(r);
  });
  const out = [];
  byLine.forEach((list) => {
    list.sort((a, b) => a.x0 - b.x0 || a.x1 - b.x1);
    let cur = null;
    list.forEach((r) => {
      if (cur && r.x0 - cur.x1 < TAB_DIGITS_HALO_MIN_GAP) {
        cur.x1 = Math.max(cur.x1, r.x1);
        cur.h = Math.max(cur.h, r.h);
        cur.merged += 1;
      } else {
        if (cur) out.push(cur);
        cur = { ...r };
      }
    });
    if (cur) out.push(cur);
  });
  return out;
}

// 0.903: линейка счёта блока — номера долей всегда, строго по времени и в
// полном кегле (решение владельца; в Ленте номера тоже стоят по времени).
// Конфликт номера доли с «и/та» под нотой решает ПОДПИСЬ:
//   1) сдвиг от номера доли — не больше TAB_DIGITS_LABEL_SHIFT_MAX и не больше
//      половины расстояния до ближайшей соседней ноты (подпись остаётся ближе
//      к своей ноте, чем к соседней);
//   2) если и после сдвига чернила пересекаются — кегль только этой подписи,
//      не ниже TAB_DIGITS_LABEL_FONT_MIN;
//   3) ничего не скрывается: ни номера долей, ни подписи нот.
// Номера долей друг с другом (очень длинная вставка в узком блоке: 8 тактов
// на 909 px — 27,8 px на долю) — тоже без скрытия: сжимается кегль пары
// (и «свободного» номера, и номера под нотой) до того же минимума.
// Чистая функция: ширина чернил — оценка «число знаков × advance × кегль»
// (шрифт линейки моноширинный), поэтому проверяется без браузера.
// Вход: { marks: [{x, text}], notes: [{x, noteX, text, beat, font, room}],
//        beatFont, countFont }. Выход: { marks: [{x, text, font}],
//        notes: [{x, noteX, text, beat, font, shift}] }.
function tabDigitsRulerPlace(opts) {
  const o = opts || {};
  const beatFont = Number(o.beatFont) || 13;
  const countFont = Number(o.countFont) || 12;
  const marks = (o.marks || []).map((m) => ({ x: Number(m.x), text: String(m.text), font: Number(m.font) || beatFont }));
  const notes = (o.notes || []).map((l) => ({
    x: Number(l.x), noteX: Number(l.noteX == null ? l.x : l.noteX), text: String(l.text),
    beat: !!l.beat, font: Number(l.font) || (l.beat ? beatFont : countFont), shift: 0,
    room: Number.isFinite(Number(l.room)) && Number(l.room) > 0 ? Number(l.room) : Infinity,
  }));
  const half = (text, font) => (String(text || '').length * TAB_DIGITS_LABEL_ADVANCE * font) / 2;
  const hit = (a, b) => Math.abs(a.x - b.x) < half(a.text, a.font) + half(b.text, b.font) + TAB_DIGITS_LABEL_CLEAR;
  // Номера долей друг с другом: и «свободные» номера (marks), и номера под
  // нотами (они не сдвигаются — стоят под своей нотой). Пара сжимает кегль.
  const sorted = marks.concat(notes.filter((l) => l.beat)).sort((a, b) => a.x - b.x);
  for (let i = 1; i < sorted.length; i += 1) {
    const a = sorted[i - 1];
    const b = sorted[i];
    const d = b.x - a.x;
    const need = half(a.text, a.font) + half(b.text, b.font) + TAB_DIGITS_LABEL_CLEAR;
    if (d >= need) continue;
    const k = Math.max(0, d - TAB_DIGITS_LABEL_CLEAR) / Math.max(1e-6, need - TAB_DIGITS_LABEL_CLEAR);
    a.font = Math.max(TAB_DIGITS_LABEL_FONT_MIN, Math.min(a.font, a.font * k));
    b.font = Math.max(TAB_DIGITS_LABEL_FONT_MIN, Math.min(b.font, b.font * k));
  }
  notes.forEach((l) => {
    if (l.beat) return; // номер доли под своей нотой — не сдвигаем и не уменьшаем
    let conflicts = marks.filter((m) => hit(m, l));
    if (!conflicts.length) return;
    const nearest = conflicts.reduce((best, m) => (Math.abs(m.x - l.x) < Math.abs(best.x - l.x) ? m : best), conflicts[0]);
    const dir = l.x >= nearest.x ? 1 : -1;
    let need = 0;
    conflicts.forEach((m) => {
      need = Math.max(need, half(m.text, m.font) + half(l.text, l.font) + TAB_DIGITS_LABEL_CLEAR - Math.abs(m.x - l.x));
    });
    const shift = Math.max(0, Math.min(TAB_DIGITS_LABEL_SHIFT_MAX, l.room / 2, need));
    l.x += dir * shift;
    l.shift = dir * shift;
    conflicts = marks.filter((m) => hit(m, l));
    if (!conflicts.length) return;
    let font = l.font;
    conflicts.forEach((m) => {
      const d = Math.abs(m.x - l.x);
      const roomHalf = d - TAB_DIGITS_LABEL_CLEAR - half(m.text, m.font);
      font = Math.min(font, roomHalf / Math.max(1e-6, String(l.text).length * TAB_DIGITS_LABEL_ADVANCE));
    });
    l.font = Math.max(TAB_DIGITS_LABEL_FONT_MIN, font);
  });
  return { marks, notes };
}

""",
    'tabDigitsBlockPlace + помощники',
)

# ---------------------------------------------------------------------------
# 9. Раскладка: поля краёв блока → ось времени
# ---------------------------------------------------------------------------
rep(
    """  let blockPlace = null;
  if (!isLenta && !isCell) {
    const inkHalf = groups.map((g) => {
""",
    """  let blockPlace = null;
  // 0.903: поля оси времени. У блока их считает tabDigitsBlockPlace (от ширины
  // крайних цифр), у клетки и Ленты — прежние padX.
  let padLeft = padX;
  let padRight = padX;
  if (!isLenta && !isCell) {
    const inkHalf = groups.map((g) => {
""",
    'раскладка: начало блока',
)

rep(
    """    blockPlace = tabDigitsBlockPlace({
      starts: groups.map((g) => Number(g.start) || 0),
      beats: spanBeats,
      halfW: inkHalf,
      padX,
      width,
    });
  }
""",
    """    blockPlace = tabDigitsBlockPlace({
      starts: groups.map((g) => Number(g.start) || 0),
      beats: spanBeats,
      halfW: inkHalf,
      padX,
      width,
    });
    padLeft = blockPlace.padLeft;
    padRight = blockPlace.padRight;
  }
  // 0.903: ось времени (идеальные x, засечки, номера долей, тактовые черты) —
  // между padLeft и padRight; пропорции между нотами от поля не зависят.
  const boxWTime = Math.max(1, width - padLeft - padRight);
""",
    'раскладка: конец блока',
)

# ---------------------------------------------------------------------------
# 10. Раскладка: подписи с кеглем
# ---------------------------------------------------------------------------
rep(
    """  const labels = isLenta ? [] : positions
    .filter((p) => p.label && (p.labelBeat || labelStep >= labelRoom))
    .map((p) => ({ x: p.x, text: p.label, beat: p.labelBeat }));
""",
    """  let labels = isLenta ? [] : positions
    .filter((p) => p.label && (p.labelBeat || labelStep >= labelRoom))
    .map((p) => ({ x: p.x, text: p.label, beat: p.labelBeat }));
""",
    'раскладка: подписи',
)

# ---------------------------------------------------------------------------
# 11. Раскладка: тактовая черта блока — от padLeft/boxWTime
# ---------------------------------------------------------------------------
rep(
    """    if (blockPlace) {
      const xsB = blockPlace.xs;
      const xTime = padX + (b / spanBeats) * boxW;
""",
    """    if (blockPlace) {
      const xsB = blockPlace.xs;
      // 0.903: та же ось времени, что у нот, — от padLeft через boxWTime.
      const xTime = padLeft + (b / spanBeats) * boxWTime;
""",
    'раскладка: тактовая черта',
)

# ---------------------------------------------------------------------------
# 12. Раскладка: линейка блока — номера долей всегда + разводка конфликтов
# ---------------------------------------------------------------------------
rep(
    """  // Ячейка ряда и Лента не меняются: у них своя линейка.
  const beatTicks = [];
  const ghostLabels = [];
  if (blockPlace) {
    const beatsTotal = Math.max(1, Math.round(spanBeats));
    const barOffsetInt = Math.round(beatOffset);
    const tickTop = rulerTop + 1;
    for (let b = 0; b <= beatsTotal; b += 1) {
      beatTicks.push({
        x: clampNumberValue(padX + (b / spanBeats) * boxW, 0.75, width - 0.75),
        top: tickTop,
        h: (b + barOffsetInt) % perBar === 0 ? TAB_DIGITS_TICK_H * 1.5 : TAB_DIGITS_TICK_H,
        bar: (b + barOffsetInt) % perBar === 0,
      });
    }
    const taken = labels.map((l) => l.x);
    for (let b = 0; b < beatsTotal; b += 1) {
      if (positions.some((p) => Math.abs((Number(p.start) || 0) - b) < 1e-6)) continue;
      const x = padX + (b / spanBeats) * boxW;
      if (!(x > 1 && x < width - 1)) continue;
      if (taken.some((tx) => Math.abs(tx - x) < TAB_DIGITS_LABEL_MIN_GAP)) continue;
      const text = typeof countLabelFor === 'function'
        ? countLabelFor(b + beatOffset, 0, stepsPerBeat, perBar)
        : '';
      if (!text) continue;
      taken.push(x);
      ghostLabels.push({ x, text });
    }
  }
""",
    """  // Ячейка ряда и Лента не меняются: у них своя линейка.
  // 0.903 (решение владельца): номер доли без ноты ставится ВСЕГДА — строго по
  // времени и полноразмерным кеглем (раньше он пропадал, если стоял ближе
  // 14 px к подписи ноты: в «Дожди-Пистолеты» такт 1 читался «1 и 2 и та и 4»
  // без «3»). Конфликт с «и/та» под нотой разводит tabDigitsRulerPlace:
  // сдвиг подписи ≤ 8 px и ≤ половины расстояния до соседней ноты, затем кегль
  // только подписи (≥ 9 px); ничего не скрывается.
  const beatTicks = [];
  const ghostLabels = [];
  if (blockPlace) {
    const beatsTotal = Math.max(1, Math.round(spanBeats));
    const barOffsetInt = Math.round(beatOffset);
    const tickTop = rulerTop + 1;
    for (let b = 0; b <= beatsTotal; b += 1) {
      beatTicks.push({
        x: clampNumberValue(padLeft + (b / spanBeats) * boxWTime, 0.75, width - 0.75),
        top: tickTop,
        h: (b + barOffsetInt) % perBar === 0 ? TAB_DIGITS_TICK_H * 1.5 : TAB_DIGITS_TICK_H,
        bar: (b + barOffsetInt) % perBar === 0,
      });
    }
    const marks = [];
    for (let b = 0; b < beatsTotal; b += 1) {
      if (positions.some((p) => Math.abs((Number(p.start) || 0) - b) < 1e-6)) continue;
      const x = padLeft + (b / spanBeats) * boxWTime;
      if (!(x > 1 && x < width - 1)) continue;
      const text = typeof countLabelFor === 'function'
        ? countLabelFor(b + beatOffset, 0, stepsPerBeat, perBar)
        : '';
      if (!text) continue;
      marks.push({ x, text, font: beatFont });
    }
    // Подписи нот (index — номер позиции, чтобы вернуть результат на место).
    const noteInputs = positions.map((p, i) => ({
      index: i, x: p.x, noteX: p.x, text: p.label, beat: p.labelBeat,
      font: p.labelBeat ? beatFont : countFont, room: rooms[i],
    })).filter((l) => l.text);
    const settled = tabDigitsRulerPlace({
      marks,
      notes: noteInputs.map(({ index, ...rest }) => rest),
      beatFont,
      countFont,
    });
    ghostLabels.push(...settled.marks);
    noteInputs.forEach((src, k) => {
      const l = settled.notes[k];
      if (!l) return;
      const p = positions[src.index];
      p.labelX = l.x;
      p.labelFont = l.font;
    });
    labels = positions
      .filter((p) => p.label && (p.labelBeat || labelStep >= labelRoom))
      .map((p) => ({
        x: p.labelX == null ? p.x : p.labelX,
        text: p.label,
        beat: p.labelBeat,
        font: p.labelFont || (p.labelBeat ? beatFont : countFont),
      }));
  }
""",
    'раскладка: линейка блока',
)

# ---------------------------------------------------------------------------
# 13. Раскладка: возврат padLeft/padRight
# ---------------------------------------------------------------------------
rep(
    """    width,
    height,
    padX,
    padY,
    step,
    firstX,
""",
    """    width,
    height,
    padX,
    // 0.903: поля оси времени (у блока — от ширины крайних цифр, иначе = padX).
    padLeft,
    padRight,
    padY,
    step,
    firstX,
""",
    'раскладка: возврат полей',
)

# ---------------------------------------------------------------------------
# 14. Разметка: подложки — объединённые прямоугольники
# ---------------------------------------------------------------------------
rep(
    """  L.positions.forEach((p) => {
    p.digits.forEach((d) => {
      const size = Math.min(L.haloH, d.font * 1.12);
      const hw = isLentaSvg ? Math.max(6, (d.w || L.haloW) + 2) : L.haloW;
      const hx = p.x - hw / 2;
      parts.push(`<rect class="tab-digits-halo" x="${tabDigitsNum(hx)}" y="${tabDigitsNum(d.y - size / 2)}" width="${tabDigitsNum(hw)}" height="${tabDigitsNum(size)}" rx="${tabDigitsNum(L.haloRx)}"></rect>`);
    });
  });
""",
    """  // 0.903: подложки — через tabDigitsHaloRects: на одной линии струны плашки
  // с щелью < 6 px слиты в одну, чтобы между близкими цифрами («1·3», «0·1»)
  // не оставалось точки-обрывка струны. Лента — прежние плашки по чернилам.
  tabDigitsHaloRects(L).forEach((r) => {
    parts.push(`<rect class="tab-digits-halo" x="${tabDigitsNum(r.x0)}" y="${tabDigitsNum(r.y - r.h / 2)}" width="${tabDigitsNum(r.x1 - r.x0)}" height="${tabDigitsNum(r.h)}" rx="${tabDigitsNum(L.haloRx)}"></rect>`);
  });
""",
    'разметка: подложки',
)

# ---------------------------------------------------------------------------
# 15. Разметка: подписи — x/кегль после разводки, номера долей — полный кегль
# ---------------------------------------------------------------------------
rep(
    """  L.positions.forEach((p) => {
    if (!p.label) return;
    const size = p.labelBeat ? L.beatFont : L.countFont;
    parts.push(`<text class="tab-digits-count${p.labelBeat ? ' is-beat' : ''}" x="${tabDigitsNum(p.x)}" y="${tabDigitsNum(L.rulerBaseline)}" font-size="${tabDigitsNum(size)}" text-anchor="middle">${p.label}</text>`);
  });
  // 0.894: номера долей там, где нот нет, — приглушённые и мельче номера
  // под нотой, чтобы счёт под нотой оставался главным.
  (L.ghostLabels || []).forEach((g) => {
    parts.push(`<text class="tab-digits-count is-dim" x="${tabDigitsNum(g.x)}" y="${tabDigitsNum(L.rulerBaseline)}" font-size="${tabDigitsNum(L.countFont)}" text-anchor="middle">${g.text}</text>`);
  });
""",
    """  L.positions.forEach((p) => {
    if (!p.label) return;
    // 0.903: после разводки подпись может быть сдвинута (labelX) и уменьшена
    // (labelFont) — см. tabDigitsRulerPlace; по умолчанию — как раньше.
    const size = p.labelFont || (p.labelBeat ? L.beatFont : L.countFont);
    const lx = p.labelX == null ? p.x : p.labelX;
    parts.push(`<text class="tab-digits-count${p.labelBeat ? ' is-beat' : ''}" x="${tabDigitsNum(lx)}" y="${tabDigitsNum(L.rulerBaseline)}" font-size="${tabDigitsNum(size)}" text-anchor="middle">${p.label}</text>`);
  });
  // 0.894: номера долей там, где нот нет, — приглушённые и мельче номера
  // под нотой, чтобы счёт под нотой оставался главным.
  // 0.903 (решение владельца): кегль — полный, как у номера под нотой (13 px);
  // приглушённым остаётся только цвет.
  (L.ghostLabels || []).forEach((g) => {
    parts.push(`<text class="tab-digits-count is-dim" x="${tabDigitsNum(g.x)}" y="${tabDigitsNum(L.rulerBaseline)}" font-size="${tabDigitsNum(g.font || L.beatFont)}" text-anchor="middle">${g.text}</text>`);
  });
""",
    'разметка: подписи',
)

# ---------------------------------------------------------------------------
# 16. Версия
# ---------------------------------------------------------------------------
rep('· ver 0.902', '· ver 0.903', 'версия в шапке')

with open(P, 'w', encoding='utf-8') as fh:
    fh.write(src)
print('ПАТЧ 0.903 ПРИМЕНЁН: STRUCHORD.html')
