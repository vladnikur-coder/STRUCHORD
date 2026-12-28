#!/usr/bin/env python3
"""0.968 (B-137, видео владельца зума 0.967): во время жеста зума
таб-картинки не должны выглядеть сломанными до финальной
перепечатки. Схема (портрет владельца):

- в начале жеста, до изменения ширины, по каждой картинке
  .squares-list .tab-thumb svg запоминаем высоту в px и отступы
  крайних черт от краёв svg в px;
- фиксируем высоту, ставим preserveAspectRatio="none";
- на каждом шаге sx = ширина svg / viewBox.width,
  sy = зафиксированная высота / viewBox.height, k = sy / sx;
- текст (цифры, паузы): CSS scaleX(k) вокруг центра
  (transform-box: fill-box);
- вертикальные rect'ы (высота > 3 ширин, внутри viewBox):
  transform translate(to 0) scale(k 1) translate(-from 0);
  двойная крайняя черта — одна группа с общими from/to по
  сохранённым отступам; средние — якорь в центре;
- горизонтали (линии стана, балки) растягиваются как есть.

Подключение — из applySquareZoom (все способы зума одним путём)
и из markZooming до включения content-visibility. Окончание
жеста (дебаунс scheduleTabThumbZoomRescan при
неактивном isZoomingNow) снимает все временные стили/атрибуты и
возвращает исходный preserveAspectRatio; затем прежняя
перепечать 0.967. Если картинка перепечаталась посреди жеста,
tabThumbStretchAfterPrint применяет шаги к новой. Вид после
жеста, Лента, окно редактора и формат данных не меняются.

Применять к 0.967 одним запуском. Версия: 0.967 -> 0.968, sw -> struchord-v968.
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
"""function markZooming() {
  // Класс переключает content-visibility у всех .square, а это полный""",
"""function markZooming() {
  // 0.968: снимок геометрии картинок для растяжения по горизонтали
  // на время жеста — до включения content-visibility ниже (иначе
  // внеэкранные квадраты не измерить).
  if (typeof ensureTabThumbZoomStretch === 'function') ensureTabThumbZoomStretch();
  // Класс переключает content-visibility у всех .square, а это полный""",
'markZooming snapshot hook')

t = rep(t,
"""  const zoomPercent = (100 * squareZoom).toFixed(3) + '%';
  document.querySelectorAll('.squares-list').forEach((el) => {""",
"""  const zoomPercent = (100 * squareZoom).toFixed(3) + '%';
  // 0.968: до изменения ширины — снимок картинок для горизонтального
  // растяжения на время жеста (все пути зума идут через эту функцию).
  if (typeof ensureTabThumbZoomStretch === 'function') ensureTabThumbZoomStretch();
  document.querySelectorAll('.squares-list').forEach((el) => {""",
'applySquareZoom snapshot hook')

t = rep(t,
"    try { tabThumbZoomRescan(); } catch (_) {}",
"""    try {
      // 0.968: жест ещё идёт (markZooming) — временное растяжение не
      // снимаем: перепечатанные по ходу картинки подхватит
      // tabThumbStretchAfterPrint. Снятие — когда жест окончен:
      // все временные стили/атрибуты уходят, прежний вид и
      // перепечать 0.967 дальше своим путём.
      const gestureLive = typeof isZoomingNow !== 'undefined' && isZoomingNow;
      if (!gestureLive && typeof teardownTabThumbZoomStretch === 'function') teardownTabThumbZoomStretch();
      tabThumbZoomRescan();
    } catch (_) {}""",
'teardown in rescan timer')

STRETCH = """// 0.968: растяжение таб-картинок сетки только по горизонтали на
// время жеста зума. Картинка — готовый SVG под определённую
// ширину; при зуме меняется только ширина svg, а перепечать идёт
// лишь после паузы (0.967). До неё: высота зафиксирована,
// preserveAspectRatio="none" (горизонтали тянутся сами), текст
// компенсируется scaleX(k) вокруг центра, вертикальные rect'ы —
// трансформом scale(k) вокруг якоря (крайние черты держат
// сохранённый отступ в px, средние и штили — свой центр):
// толщина черт и размер цифр на экране не меняются.
let tabThumbStretchActive = false;
let tabThumbStretchRecords = [];
let tabThumbStretchRAF = 0;
function tabThumbStretchSnapshot(svg) {
  if (!svg || !svg.viewBox || !svg.viewBox.baseVal) return null;
  const vb = svg.viewBox.baseVal;
  const vbW = vb.width, vbH = vb.height;
  if (!(vbW > 0) || !(vbH > 0)) return null;
  const cw = svg.clientWidth || 0;
  const ch = svg.clientHeight || 0;
  if (!(cw > 0) || !(ch > 0)) return null;
  // Отступы в px при текущем meet-вписывании — из геометрии
  // viewBox и выравнивания, без чтения раскладки по элементам.
  const s0 = Math.min(cw / vbW, ch / vbH);
  const par = svg.getAttribute('preserveAspectRatio') || '';
  const alignX = par.indexOf('xMax') === 0 ? 1 : par.indexOf('xMin') === 0 ? 0 : 0.5;
  const offX = alignX * (cw - vbW * s0);
  const tall = [];
  Array.from(svg.querySelectorAll('rect')).forEach((r) => {
    const g = {
      x: parseFloat(r.getAttribute('x')), y: parseFloat(r.getAttribute('y')),
      w: parseFloat(r.getAttribute('width')), h: parseFloat(r.getAttribute('height')),
    };
    if (!Number.isFinite(g.x) || !Number.isFinite(g.y) || !Number.isFinite(g.w) || !Number.isFinite(g.h)) return;
    if (!(g.w > 0) || !(g.h > 3 * g.w)) return;
    const center = g.x + g.w / 2;
    // Rect за пределами viewBox не учитываем (служебная зона слева).
    if (center < vb.x || center > vb.x + vbW) return;
    tall.push({ el: r, x: g.x, right: g.x + g.w, center, origTransform: r.getAttribute('transform') });
  });
  tall.sort((a, b) => a.x - b.x);
  // Крайние группы: двойная черта (толстая + тонкая) — одна группа
  // с общими from/to; зазор внутри пары — единицы viewBox.
  let leftGroup = [], rightGroup = [];
  if (tall.length) {
    leftGroup = [tall[0]];
    for (let i = 1; i < tall.length; i++) {
      const prev = leftGroup[leftGroup.length - 1];
      if (tall[i].x - prev.right <= 7) leftGroup.push(tall[i]); else break;
    }
    rightGroup = [tall[tall.length - 1]];
    for (let i = tall.length - 2; i >= 0; i--) {
      const next = rightGroup[0];
      if (next.x - tall[i].right <= 7) rightGroup.unshift(tall[i]); else break;
    }
    // Осталась одна группа на всю картинку — краями её не считаем.
    if (leftGroup.length === tall.length && rightGroup.length === tall.length) { leftGroup = []; rightGroup = []; }
  }
  const leftSet = new Set(leftGroup);
  const rightSet = new Set(rightGroup);
  const leftInsetPx = leftGroup.length ? offX + (leftGroup[0].x - vb.x) * s0 : 0;
  const rightEdgeX = rightGroup.length ? rightGroup[rightGroup.length - 1].right : 0;
  const rightInsetPx = rightGroup.length ? cw - (offX + (rightEdgeX - vb.x) * s0) : 0;
  const texts = Array.from(svg.querySelectorAll('text')).map((el) => ({ el }));
  const rec = {
    svg, vbX: vb.x, vbW, vbH, heightPx: ch, sy: ch / vbH,
    origPAR: svg.getAttribute('preserveAspectRatio'),
    origHeight: svg.style ? svg.style.height : '',
    rects: tall.map((tt) => ({
      el: tt.el, origTransform: tt.origTransform,
      side: leftSet.has(tt) ? 'left' : rightSet.has(tt) ? 'right' : 'mid',
      from: leftSet.has(tt) ? leftGroup[0].x : rightSet.has(tt) ? rightEdgeX : tt.center,
      center: tt.center,
    })),
    leftInsetPx, rightInsetPx, texts, lastK: null,
  };
  if (svg.style) svg.style.height = ch + 'px';
  svg.setAttribute('preserveAspectRatio', 'none');
  texts.forEach((tx) => {
    if (!tx.el.style) return;
    tx.el.style.transformBox = 'fill-box';
    tx.el.style.transformOrigin = 'center';
  });
  return rec;
}
function tabThumbStretchUpdateOne(rec) {
  const svg = rec.svg;
  if (!svg.isConnected) return false;
  const cw = svg.clientWidth || 0;
  if (!(cw > 0)) return true;
  const sx = cw / rec.vbW;
  if (!(sx > 0)) return true;
  const k = rec.sy / sx;
  if (rec.lastK !== null && Math.abs(k - rec.lastK) < 0.0005) return true;
  rec.lastK = k;
  const fmt = (v) => String(Math.round(v * 10000) / 10000);
  rec.texts.forEach((tx) => { if (tx.el.style) tx.el.style.transform = 'scaleX(' + fmt(k) + ')'; });
  const leftTo = rec.vbX + rec.leftInsetPx / sx;
  const rightTo = rec.vbX + rec.vbW - rec.rightInsetPx / sx;
  rec.rects.forEach((r) => {
    const to = r.side === 'left' ? leftTo : r.side === 'right' ? rightTo : r.center;
    r.el.setAttribute('transform', 'translate(' + fmt(to) + ' 0) scale(' + fmt(k) + ' 1) translate(' + fmt(-r.from) + ' 0)');
  });
  return true;
}
function tabThumbStretchLoop() {
  tabThumbStretchRAF = 0;
  if (!tabThumbStretchActive) return;
  tabThumbStretchRecords = tabThumbStretchRecords.filter((rec) => tabThumbStretchUpdateOne(rec));
  if (tabThumbStretchActive && typeof requestAnimationFrame === 'function') {
    tabThumbStretchRAF = requestAnimationFrame(tabThumbStretchLoop);
  }
}
function ensureTabThumbZoomStretch() {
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
}
function teardownTabThumbZoomStretch() {
  if (tabThumbStretchRAF && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(tabThumbStretchRAF);
  tabThumbStretchRAF = 0;
  tabThumbStretchRecords.forEach((rec) => {
    const svg = rec.svg;
    if (svg) {
      if (svg.style) svg.style.height = rec.origHeight || '';
      if (rec.origPAR === null) svg.removeAttribute('preserveAspectRatio');
      else svg.setAttribute('preserveAspectRatio', rec.origPAR);
    }
    rec.texts.forEach((tx) => {
      if (!tx.el.style) return;
      tx.el.style.transform = '';
      tx.el.style.transformOrigin = '';
      tx.el.style.transformBox = '';
    });
    rec.rects.forEach((r) => {
      if (r.origTransform === null) r.el.removeAttribute('transform');
      else r.el.setAttribute('transform', r.origTransform);
    });
  });
  tabThumbStretchRecords = [];
  tabThumbStretchActive = false;
}
// 0.968: картинка перепечаталась посреди жеста — применить
// растяжение к новой с её текущей геометрии.
function tabThumbStretchAfterPrint(el) {
  if (!tabThumbStretchActive || !el || !el.querySelector) return;
  const svg = el.querySelector('.tab-thumb svg');
  if (!svg || (svg.closest && !svg.closest('.squares-list'))) return;
  const rec = tabThumbStretchSnapshot(svg);
  if (!rec) return;
  tabThumbStretchRecords.push(rec);
  tabThumbStretchUpdateOne(rec);
}
function tabThumbZoomRescan() {"""

t = rep(t, "function tabThumbZoomRescan() {", STRETCH, 'stretch functions')

t = rep(t,
'el.innerHTML = `<div class="tab-thumb">${payload.svg}</div>`;',
"""el.innerHTML = `<div class="tab-thumb">${payload.svg}</div>`;
  // 0.968: перепечаталась посреди жеста зума — растяжение по
  // горизонтали применяется к новой картинке.
  try { if (typeof tabThumbStretchAfterPrint === 'function') tabThumbStretchAfterPrint(el); } catch (_) {}""",
'tabThumbApply afterPrint hook')

t = rep(t, '· ver 0.967', '· ver 0.968', 'version marker')
HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, 'struchord-v967', 'struchord-v968', 'sw cache')
SW.write_text(s, encoding='utf-8')
print('done')
