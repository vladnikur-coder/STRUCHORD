#!/usr/bin/env python3
# 0.983 · B-137: ховер по тактам выдерживает смену масштаба интерфейса.
#
# Дефект: setUiScale меняет токен --ui-scale (rem-геометрия карточки и
# .tab-thumb svg) без window resize, а слоты .tab-bar-slot стоят в
# пикселях, выставленных tabSyncBlockBarSlots при старой геометрии.
#
# Решение: один общий ResizeObserver на все блоки — карточка и её
# .tab-thumb svg; в колбэке ближайший кадр (rAF) пересчитывает слоты
# тем же tabSyncBlockBarSlots. После перепечати картинки наблюдается
# новый svg, старый отключается; удалённые render карточки/svg
# отключаются из MutationObserver по removedNodes. Наблюдатель один,
# на render не накапливается.
#
# Заодно: поправка на рамку карточки в alphaTab-пути tabSyncBlockBarSlots
# (слот позиционируется от padding box, центр черты клиентский) — без
# неё граница подсветки уезжала вправо на толщину рамки: 1.25 px на
# ui 125% и 3 px на 300%, что не укладывалось в допуск 2 px на крайних
# масштабах.
import io

HTML_PATH = 'STRUCHORD.html'
SW_PATH = 'sw.js'

src = io.open(HTML_PATH, encoding='utf-8').read()


def rep(old, new, name):
    global src
    n = src.count(old)
    assert n == 1, f'{name}: occurrences={n}'
    src = src.replace(old, new)
    print('ok', name)


# 1. После перепечати картинки — явное наблюдение нового svg.
rep("""  // 0.976: слоты ховера блока — по настоящим тактовым чертам новой картинки.
  try { if (card && typeof tabSyncBlockBarSlots === 'function') tabSyncBlockBarSlots(card); } catch (_) {}""",
    """  // 0.976: слоты ховера блока — по настоящим тактовым чертам новой картинки.
  try { if (card && typeof tabSyncBlockBarSlots === 'function') tabSyncBlockBarSlots(card); } catch (_) {}
  // 0.983: наблюдатель слотов — на карточку и новый svg (старый отключается
  // внутри tabObserveBlockBarSlots при смене svg).
  try { if (card && typeof tabObserveBlockBarSlots === 'function') tabObserveBlockBarSlots(card); } catch (_) {}""",
    'apply-observe')

# 2. Инфраструктура наблюдателя — перед syncAllTabBlockBarSlots.
rep("""function syncAllTabBlockBarSlots() {""",
    """// 0.983: слоты ховера тактов (.tab-bar-slot) стоят в пикселях, а смена
// масштаба интерфейса (setUiScale, токен --ui-scale) меняет rem-геометрию
// карточки и svg БЕЗ window resize — старые пиксели слотов перестают
// совпадать с тактовыми чертами. Один общий ResizeObserver на все блоки:
// карточка и её .tab-thumb svg; в колбэке слоты пересчитываются тем же
// tabSyncBlockBarSlots в ближайшем кадре (rAF, один расчёт на карточку).
// После перепечати картинки наблюдается новый svg, старый отключается;
// удалённые карточки (render пересоздаёт сетку) отключаются в
// tabCleanupRemovedBarSlotObservers — наблюдатель один и на render не
// накапливается.
let tabBarSlotResizeObserver = null;
const tabBarSlotObserverStates = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;

function tabBarSlotObserverStateFor(card, create) {
  if (!card || !tabBarSlotObserverStates) return null;
  let st = tabBarSlotObserverStates.get(card);
  if (!st && create) {
    st = { cardObserved: false, svg: null, raf: 0, rafKind: '' };
    tabBarSlotObserverStates.set(card, st);
  }
  return st || null;
}

function tabBarSlotCancelScheduledSync(st) {
  if (!st || !st.raf) return;
  if (st.rafKind === 'timeout') { try { clearTimeout(st.raf); } catch (_) {} }
  else if (typeof cancelAnimationFrame === 'function') { try { cancelAnimationFrame(st.raf); } catch (_) {} }
  st.raf = 0;
  st.rafKind = '';
}

// Пересчёт слотов одной карточки — не чаще одного раза на кадр.
function tabScheduleBlockBarSlotSync(card) {
  if (!card || !card.isConnected) return;
  const st = tabBarSlotObserverStateFor(card, true);
  if (!st || st.raf) return;
  const run = () => {
    st.raf = 0;
    st.rafKind = '';
    if (card.isConnected) { try { tabSyncBlockBarSlots(card); } catch (_) {} }
  };
  if (typeof requestAnimationFrame === 'function') {
    st.rafKind = 'raf';
    st.raf = requestAnimationFrame(run);
  } else {
    st.rafKind = 'timeout';
    st.raf = setTimeout(run, 16);
  }
}

function tabEnsureBlockBarSlotObserver() {
  if (tabBarSlotResizeObserver) return tabBarSlotResizeObserver;
  if (typeof ResizeObserver !== 'function') return null;
  tabBarSlotResizeObserver = new ResizeObserver((entries) => {
    const cards = new Set();
    (entries || []).forEach((en) => {
      const t = en && en.target;
      if (!t) return;
      let card = null;
      try {
        card = (t.classList && t.classList.contains('tab-insert'))
          ? t
          : (t.closest ? t.closest('.tab-insert') : null);
      } catch (_) { card = null; }
      if (card) cards.add(card);
    });
    cards.forEach((card) => {
      // 0.983: во время жеста зума квадратов svg тянется каждый кадр —
      // слоты на этот момент уже пересчитает дебаунс applySquareZoom
      // (scheduleTabBlockBarSlotSync); здесь кадр не тратим.
      let zooming = false;
      try { zooming = typeof isZoomingNow !== 'undefined' && !!isZoomingNow; } catch (_) {}
      if (zooming) return;
      tabScheduleBlockBarSlotSync(card);
    });
  });
  return tabBarSlotResizeObserver;
}

// Наблюдать карточку блока и её текущую .tab-thumb svg: повторные вызовы
// ничего не меняют, у нового svg старый отключается.
function tabObserveBlockBarSlots(card) {
  if (!card || !card.querySelector || !card.isConnected) return;
  let slot = null;
  try { slot = card.querySelector(':scope > .tab-bar-slot'); } catch (_) {}
  if (!slot) return;
  const observer = tabEnsureBlockBarSlotObserver();
  if (!observer) return;
  const st = tabBarSlotObserverStateFor(card, true);
  if (!st) return;
  if (!st.cardObserved) {
    try { observer.observe(card); st.cardObserved = true; } catch (_) {}
  }
  let svg = null;
  try { svg = card.querySelector('.tab-thumb svg'); } catch (_) {}
  if (st.svg !== svg) {
    if (st.svg) { try { observer.unobserve(st.svg); } catch (_) {} }
    st.svg = svg || null;
    if (svg) { try { observer.observe(svg); } catch (_) {} }
  }
}

// Снятие наблюдения с удалённых узлов: render() пересоздаёт сетку
// (container.innerHTML=''), перепечать меняет svg внутри тела карточки.
// Вызывается из MutationObserver tabThumbInit по removedNodes. Узел,
// уже вернувшийся в документ (перенос перетаскиванием), не трогаем.
function tabCleanupRemovedBarSlotObservers(node) {
  if (!node || node.nodeType !== 1 || !tabBarSlotResizeObserver || !tabBarSlotObserverStates) return;
  const observer = tabBarSlotResizeObserver;
  try {
    const cards = [];
    if (node.classList && node.classList.contains('tab-insert')) cards.push(node);
    if (node.querySelectorAll) {
      node.querySelectorAll('.tab-insert').forEach((c) => cards.push(c));
    }
    cards.forEach((card) => {
      if (card.isConnected) return;
      const st = tabBarSlotObserverStates.get(card);
      if (!st) return;
      tabBarSlotCancelScheduledSync(st);
      if (st.cardObserved) { try { observer.unobserve(card); } catch (_) {} }
      if (st.svg) { try { observer.unobserve(st.svg); } catch (_) {} }
      tabBarSlotObserverStates.delete(card);
    });
    // svg мог уйти один, без карточки (перепечать): снять его наблюдение,
    // у живой карточки при этом не трогать актуальный svg.
    const svgs = [];
    if (node.tagName && String(node.tagName).toLowerCase() === 'svg') svgs.push(node);
    if (node.querySelectorAll) node.querySelectorAll('svg').forEach((s) => svgs.push(s));
    svgs.forEach((svg) => {
      if (svg.isConnected) return;
      let inThumb = false;
      try { inThumb = !!(svg.closest && svg.closest('.tab-thumb')); } catch (_) {}
      if (!inThumb) return;
      try { observer.unobserve(svg); } catch (_) {}
      let card = null;
      try { card = svg.closest ? svg.closest('.tab-insert') : null; } catch (_) {}
      const st = card ? tabBarSlotObserverStates.get(card) : null;
      if (st && st.svg === svg) st.svg = null;
    });
  } catch (_) {}
}

function syncAllTabBlockBarSlots() {""",
    'observer-infra')

# 3. tabSyncBlockBarSlots: постановка карточки под наблюдение + поправка на рамку.
rep("""function tabSyncBlockBarSlots(card, layout) {
  if (!card || !card.querySelectorAll) return;
  const slots = card.querySelectorAll(':scope > .tab-bar-slot');
  if (!slots || !slots.length) return;""",
    """function tabSyncBlockBarSlots(card, layout) {
  if (!card || !card.querySelectorAll) return;
  const slots = card.querySelectorAll(':scope > .tab-bar-slot');
  if (!slots || !slots.length) return;
  // 0.983: карточка со слотами — под ResizeObserver (смена масштаба
  // интерфейса без window resize); вызов идемпотентен.
  try { tabObserveBlockBarSlots(card); } catch (_) {}""",
    'sync-observe')

rep("""    if (centers.length === slots.length - 1) {
      const splits = centers.map((x) => Math.round(x - cr.left));
      for (let i = 0; i < slots.length; i += 1) {
        const left = i === 0 ? 0 : splits[i - 1];
        const right = i === slots.length - 1 ? Math.round(cw) : splits[i];""",
    """    if (centers.length === slots.length - 1) {
      // 0.983: слот позиционируется от padding box карточки, а центр
      // черты — клиентский: без поправки на рамку граница подсветки
      // уезжала вправо на толщину рамки (1.25 px при ui 125%, 3 px при 300%).
      let borderL = 0, borderR = 0;
      try {
        const cs = getComputedStyle(card);
        borderL = parseFloat(cs.borderLeftWidth) || 0;
        borderR = parseFloat(cs.borderRightWidth) || 0;
      } catch (_) {}
      const splits = centers.map((x) => Math.round(x - cr.left - borderL));
      const innerRight = Math.max(1, Math.round(cw - borderL - borderR));
      for (let i = 0; i < slots.length; i += 1) {
        const left = i === 0 ? 0 : splits[i - 1];
        const right = i === slots.length - 1 ? innerRight : splits[i];""",
    'sync-border-fix')

# 4. MutationObserver: снятие наблюдения с удалённых узлов.
rep("""  tabThumbObserver = new MutationObserver((records) => {
    for (const rec of records) {
      if (!rec.addedNodes || !rec.addedNodes.length) continue;""",
    """  tabThumbObserver = new MutationObserver((records) => {
    for (const rec of records) {
      // 0.983: убранные узлы — снять наблюдение слотов с удалённых
      // карточек/svg (пересоздание сетки в render, перепечать картинки),
      // чтобы наблюдатель не держал мёртвые цели.
      if (rec.removedNodes && rec.removedNodes.length) {
        for (let i = 0; i < rec.removedNodes.length; i++) {
          try { tabCleanupRemovedBarSlotObservers(rec.removedNodes[i]); } catch (_) {}
        }
      }
      if (!rec.addedNodes || !rec.addedNodes.length) continue;""",
    'mutation-cleanup')

rep("""<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.982</span>""",
    """<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.983</span>""",
    'version-html')

io.open(HTML_PATH, 'w', encoding='utf-8').write(src)
print('html written', len(src.encode('utf-8')))

sw = io.open(SW_PATH, encoding='utf-8').read()
assert sw.count("const CACHE_NAME = 'struchord-v982';") == 1, 'sw version occurrences'
sw = sw.replace("const CACHE_NAME = 'struchord-v982';", "const CACHE_NAME = 'struchord-v983';")
io.open(SW_PATH, 'w', encoding='utf-8').write(sw)
print('sw.js written')
