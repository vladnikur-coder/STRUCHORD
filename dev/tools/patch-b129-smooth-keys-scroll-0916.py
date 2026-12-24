#!/usr/bin/env python3
"""B-129 · 0.916: плавная прокрутка окна панели клавиатуры .b39-keys-body.

Что меняется в STRUCHORD.html (только модуль клавиатурной панели и пара версии R7):
- при смене контекста `track.id + '|' + lastCellKey` и переполнении окна .b39-keys-body
  окно плавно скользит к прежней цели (hand = notes.slice(1) при >1 ноте, медиана хвата)
  вместо мгновенного скачка: ~320 мс на кривой cubic-bezier(0.25, 1, 0.5, 1), при перехвате
  на лету — одна rAF-анимация с текущей видимой позиции, длительность 120..320 мс по остатку
  расстояния и монотонная мягкая посадка без отскока назад;
- при смене хвата/аккорда в той же геометрии <rect data-midi> не пересоздаются и не
  переставляются (точечно меняется только атрибут fill и маркеры инсета/корня/пальцев внутри
  стоящего <svg>), поэтому не мигает схема, живые `.b39-key-sounding` и ховер;
- ручной скролл (колесо/тачпад wheel, touchstart, захват полосы вне клавиш) останавливает
  авто-анимацию до следующей смены контекста; стрелки ‹ › и правка в той же ячейке окно не двигают;
- открытие панели, смена размера/диапазона клавиатуры, высоты при ресайзе и режима «Пальцы»
  перестраивают SVG один раз (или не перестраивают при открытии без смены геометрии) и ставят
  окно сразу в целевую позицию без пролёта; `prefers-reduced-motion` — мгновенная установка.

Запуск из корня репозитория:
    python3 dev/tools/patch-b129-smooth-keys-scroll-0916.py
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML_PATH = ROOT / 'STRUCHORD.html'


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise AssertionError(f'{label}: ожидалось ровно 1 вхождение, найдено {count}')
    return text.replace(old, new, 1)


HELPERS_AND_PANEL_RENDER_OLD = """  function renderPanel() {"""
HELPERS_AND_PANEL_RENDER_NEW = r"""  // 0.916 (B-129): плавная прокрутка окна .b39-keys-body без пересоздания клавиш.
  function cancelKeysScrollAnim() {
    if (keysScrollAnim) {
      if (keysScrollAnim.raf && typeof HOST.cancelAnimationFrame === 'function') HOST.cancelAnimationFrame(keysScrollAnim.raf);
      keysScrollAnim = null;
    }
  }

  function stopKeysScrollManual() {
    cancelKeysScrollAnim();
    keysManualHold = true;
  }

  function keysReducedMotion() {
    try {
      return !!(typeof HOST.matchMedia === 'function' && HOST.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { return false; }
  }

  // Точная кривая cubic-bezier(0.25, 1, 0.5, 1): мягкий старт и шелковистая посадка (из стоячего ~320 мс).
  function keysEaseSilky(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    var lo = 0, hi = 1;
    for (var it = 0; it < 18; it++) {
      var s = (lo + hi) * 0.5, u = 1 - s;
      var x = 0.75 * u * u * s + 1.5 * u * s * s + s * s * s;
      if (x < t) lo = s; else hi = s;
    }
    var m = (lo + hi) * 0.5, v = 1 - m;
    return 3 * v * v * m + 3 * v * m * m + m * m * m;
  }

  // Монотонный перехват с сохранением текущей скорости m0 (0..3 доли средней) и нулевой скоростью в цели.
  function keysHermite(t, m0) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return m0 * (t * t * t - 2 * t * t + t) + (-2 * t * t * t + 3 * t * t);
  }

  // Прежняя цель позиционирования: рука без первой (самой низкой) ноты, медиана хвата в центре окна.
  function keysFocusTarget(range, notes, resWidth, whiteW) {
    if (!body || !(body.scrollWidth > body.clientWidth)) return null;
    var hand = notes.length > 1 ? notes.slice(1) : notes;
    var focus = hand.length ? hand[Math.floor(hand.length / 2)] : range.low;
    var layout = keyLayout(range.low, range.high, whiteW, keyboardWhiteHeight);
    var focusKey = null;
    for (var i = 0; i < layout.keys.length; i++) {
      if (layout.keys[i].midi === focus) { focusKey = layout.keys[i]; break; }
    }
    if (!focusKey) return null;
    var maxScroll = Math.max(0, body.scrollWidth - body.clientWidth);
    var raw = Math.max(0, focusKey.x * body.scrollWidth / resWidth - body.clientWidth / 2);
    return Math.min(maxScroll, raw);
  }

  function startKeysScrollTo(target) {
    if (target === null || target === undefined || !body) return;
    if (keysManualHold) { cancelKeysScrollAnim(); return; }
    if (keysReducedMotion() || typeof HOST.requestAnimationFrame !== 'function') {
      cancelKeysScrollAnim();
      body.scrollLeft = target;
      return;
    }
    var from = body.scrollLeft;
    var prev = keysScrollAnim;
    var prevVel = prev ? prev.vel : 0;
    var retake = !!(prev && prev.raf);
    if (Math.abs(target - from) < 1) {
      cancelKeysScrollAnim();
      body.scrollLeft = target;
      return;
    }
    cancelKeysScrollAnim();
    var dist = Math.abs(target - from), dir = target >= from ? 1 : -1;
    var dur = retake ? 120 + 200 * Math.min(1, dist / Math.max(1, body.clientWidth)) : 320;
    var m0 = 0;
    if (retake && dist > 0 && prevVel * dir > 0) {
      m0 = Math.max(0, Math.min(3, (prevVel * dir) / (dist / dur)));
    }
    var now = (HOST.performance && typeof HOST.performance.now === 'function') ? HOST.performance.now() : Date.now();
    var anim = { raf: 0, from: from, to: target, dur: dur, start: now, lastLeft: from, lastT: now, vel: retake ? prevVel : 0 };
    keysScrollAnim = anim;
    var step = function(ts) {
      if (keysScrollAnim !== anim || !body) return;
      var tnow = (typeof ts === 'number' && ts > 0) ? ts : (HOST.performance && typeof HOST.performance.now === 'function' ? HOST.performance.now() : Date.now());
      if (tnow < anim.lastT) tnow = anim.lastT;
      var t = (tnow - anim.start) / anim.dur;
      if (t >= 1) {
        keysScrollAnim = null;
        body.scrollLeft = target;
        return;
      }
      var s = t <= 0 ? 0 : t;
      var pos = anim.from + (target - anim.from) * (retake ? keysHermite(s, m0) : keysEaseSilky(s));
      body.scrollLeft = pos;
      var realLeft = body.scrollLeft;
      var dt = tnow - anim.lastT;
      if (dt > 0) anim.vel = (realLeft - anim.lastLeft) / dt;
      anim.lastLeft = realLeft; anim.lastT = tnow;
      anim.raf = HOST.requestAnimationFrame(step);
    };
    anim.raf = HOST.requestAnimationFrame(step);
  }

  // Точечное обновление стоящего <svg>: <rect> и подписи октав не трогаем (сохраняются DOM-узлы,
  // ховер, фокус, tabindex и b39-key-sounding), переносим только каёмки/кружок корня/пальцы в том
  // же порядке, что и у полной отрисовки keyboardSVG. Разметку маркеров берём из самого keyboardSVG,
  // поэтому координаты идентичны полной перерисовке и не могут разойтись.
  function updateKeysSvgMarks(svg, res, chord) {
    if (typeof doc.createElement !== 'function') return false;
    var tpl = doc.createElement('template');
    tpl.innerHTML = res.svg;
    var srcSvg = tpl.content ? tpl.content.firstElementChild : tpl.firstElementChild;
    if (!srcSvg || !srcSvg.children) return false;
    var label = chord ? srcSvg.getAttribute('aria-label') : 'Клавиатура без выбранного аккорда';
    if (label && svg.getAttribute('aria-label') !== label) svg.setAttribute('aria-label', label);
    if (svg.hasAttribute && svg.hasAttribute('preserveAspectRatio')) svg.removeAttribute('preserveAspectRatio');
    if (svg.style.height) svg.style.height = '';
    var wStr = (res.width / 16) + 'rem';
    if (svg.style.width !== wStr) svg.style.width = wStr;
    var old = svg.querySelectorAll('.b39-key-inset, circle, .b39-key-finger');
    for (var i = 0; i < old.length; i++) { if (old[i].parentNode) old[i].parentNode.removeChild(old[i]); }
    var rectMap = {};
    var rects = svg.querySelectorAll('rect[data-midi]');
    for (var r = 0; r < rects.length; r++) rectMap[rects[r].getAttribute('data-midi')] = rects[r];
    var nodes = Array.prototype.slice.call(srcSvg.children);
    var lastRect = null;
    for (var k = 0; k < nodes.length; k++) {
      var nd = nodes[k];
      var tag = nd.tagName.toLowerCase();
      if (tag === 'rect') {
        lastRect = rectMap[nd.getAttribute('data-midi')] || null;
        if (lastRect) {
          var fval = nd.getAttribute('fill');
          if (lastRect.getAttribute('fill') !== fval) lastRect.setAttribute('fill', fval);
        }
      } else if (lastRect && nd.getAttribute('class') === 'b39-key-inset') {
        svg.insertBefore(nd, lastRect.nextSibling);
      } else if (tag === 'circle' || nd.getAttribute('class') === 'b39-key-finger') {
        svg.appendChild(nd);
      }
    }
    return true;
  }

  function renderPanel() {"""


def main() -> None:
    html = HTML_PATH.read_text(encoding='utf-8')
    orig = html

    # 1. Состояние модуля панели (сессия, без записи в песню/localStorage).
    old_vars = "  var lastChord = null, lastTrackId = null, lastCellKey = null, lastVisibleContext = null, contextEl = null, bassEl = null, settingsContext = null;"
    new_vars = old_vars + "\n  // 0.916 (B-129)\n  var keysScrollAnim = null, keysManualHold = false, keysRenderedGeom = null, keysForceInstantScroll = false;"
    html = replace_once(html, old_vars, new_vars, 'vars')

    # 2. Слушатели ручного скролла и prefers-reduced-motion в buildDom.
    old_dom = """    });
    foot = el('div', 'b39-keys-foot', ''); head.insertBefore(foot, nav);"""
    new_dom = """    });
    // 0.916 (B-129): ручной скролл прерывает авто-анимацию до следующей смены ячейки; клик по клавише (rect) — нет.
    body.addEventListener('wheel', function() { stopKeysScrollManual(); }, { passive: true });
    body.addEventListener('touchstart', function() { stopKeysScrollManual(); }, { passive: true });
    body.addEventListener('pointerdown', function(e) {
      if (e.button !== 0) return;
      var t = e.target;
      if (t && t.closest && t.closest('rect[data-midi]')) return;
      stopKeysScrollManual();
    }, { passive: true });
    try {
      if (typeof HOST.matchMedia === 'function') {
        var rmMq = HOST.matchMedia('(prefers-reduced-motion: reduce)');
        var onRm = function() { if (rmMq.matches) cancelKeysScrollAnim(); };
        if (rmMq.addEventListener) rmMq.addEventListener('change', onRm);
        else if (rmMq.addListener) rmMq.addListener(onRm);
      }
    } catch (e) {}
    foot = el('div', 'b39-keys-foot', ''); head.insertBefore(foot, nav);"""
    html = replace_once(html, old_dom, new_dom, 'buildDom manual scroll listeners')

    # 3. Открытие закрытой панели — сразу на цель; закрытие гасит активную анимацию.
    old_open = """  function openPanel() {
    if (!panel) return;
    if (HUB) HUB.opened('keys');
    panel.hidden = false; btn.setAttribute('aria-pressed', 'true'); renderPanel(); syncStickyOffset();
    if (typeof HOST.updatePinnedShift === 'function') HOST.updatePinnedShift();
  }
  function closePanel() {
    if (!panel) return;
    cancelNoteInput(); restoreHover(); panel.hidden = true; btn.setAttribute('aria-pressed', 'false');"""
    new_open = """  function openPanel() {
    if (!panel) return;
    if (HUB) HUB.opened('keys');
    var wasHidden = panel.hidden;
    panel.hidden = false; btn.setAttribute('aria-pressed', 'true');
    if (wasHidden) { keysManualHold = false; keysForceInstantScroll = true; }
    renderPanel(); syncStickyOffset();
    if (typeof HOST.updatePinnedShift === 'function') HOST.updatePinnedShift();
  }
  function closePanel() {
    if (!panel) return;
    cancelKeysScrollAnim();
    cancelNoteInput(); restoreHover(); panel.hidden = true; btn.setAttribute('aria-pressed', 'false');"""
    html = replace_once(html, old_open, new_open, 'openPanel/closePanel')

    # 4. Хелперы скролла/точечного обновления перед renderPanel.
    html = replace_once(html, HELPERS_AND_PANEL_RENDER_OLD, HELPERS_AND_PANEL_RENDER_NEW, 'helpers before renderPanel')

    # 5. Флаг мгновенной посадки при открытии в начале renderPanel.
    old_rp_head = """  function renderPanel() {
    if (!panel || panel.hidden || resizeDrag) return;
    var T = tracks(), F = formula();"""
    new_rp_head = """  function renderPanel() {
    if (!panel || panel.hidden || resizeDrag) return;
    var forceInstant = keysForceInstantScroll; keysForceInstantScroll = false;
    var T = tracks(), F = formula();"""
    html = replace_once(html, old_rp_head, new_rp_head, 'renderPanel head')

    # 6. Гитарная ветка: чистим состояние SVG/скролла, lastVisibleContext не трогаем (как раньше).
    old_guitar = "      panel.classList.remove('has-keyboard'); titleEl.textContent = 'Клавиатура'; contextEl.textContent = ''; bassEl.textContent = ''; lastChord = null; lastTrackId = null;"
    new_guitar = "      cancelKeysScrollAnim(); keysRenderedGeom = null;\n" + old_guitar
    html = replace_once(html, old_guitar, new_guitar, 'guitar branch')

    # 7. Сам блок отрисовки и прокрутки (заменяем innerHTML-скачок на точечный слой + плавный твин).
    old_render_block = """    var res = keyboardSVG(range.low, range.high, notes, {
      whiteW: whiteW, whiteH: keyboardWhiteHeight, showFingers: noteDraft ? false : fingersVisible,
      rootPc: !noteDraft && f ? f.rootPc : undefined, labelSpace: 16, labelFont: 11, fingerFont: 11, showFingerWarning: false, interactive: true
    });
    // При смене диапазона подгоняем рамку, но не изменяем масштаб клавиш.
    // Для длинной клавиатуры рамка ограничена окном, остальное прокручивается.
    var rangeKey = range.low + '|' + range.high;
    if (renderedRange !== null && renderedRange !== rangeKey && panel.classList.contains('is-user-sized')) {
      panel.style.setProperty('--b39-resize-width', 'max(14rem, calc(' + (res.width / 16) + 'rem + 1.425rem))');
    }
    renderedRange = rangeKey;
    titleEl.textContent = noteDraft ? 'Ввод аккорда' : chord || 'Клавиатура';
    var oldScroll = body.scrollLeft;
    body.innerHTML = res.svg;
    if (HOST.StruChordAudio && HOST.StruChordAudio.refreshKeyHighlights) HOST.StruChordAudio.refreshKeyHighlights();
    var svg = body.querySelector('svg'); if (svg) { svg.style.width = (res.width / 16) + 'rem'; if (!chord) svg.setAttribute('aria-label', 'Клавиатура без выбранного аккорда'); }
    var visibleContext = active.track.id + '|' + lastCellKey;
    if (lastVisibleContext !== visibleContext && body.scrollWidth > body.clientWidth) {
      var hand = notes.length > 1 ? notes.slice(1) : notes;
      var focus = hand.length ? hand[Math.floor(hand.length / 2)] : range.low;
      var layout = keyLayout(range.low, range.high, whiteW, keyboardWhiteHeight);
      var focusKey = layout.keys.find(function(k) { return k.midi === focus; });
      if (focusKey) body.scrollLeft = Math.max(0, focusKey.x * body.scrollWidth / res.width - body.clientWidth / 2);
    }
    else if (lastVisibleContext === visibleContext) body.scrollLeft = oldScroll;
    lastVisibleContext = visibleContext;"""
    new_render_block = """    var showFingersRender = noteDraft ? false : fingersVisible;
    var res = keyboardSVG(range.low, range.high, notes, {
      whiteW: whiteW, whiteH: keyboardWhiteHeight, showFingers: showFingersRender,
      rootPc: !noteDraft && f ? f.rootPc : undefined, labelSpace: 16, labelFont: 11, fingerFont: 11, showFingerWarning: false, interactive: true
    });
    // При смене диапазона подгоняем рамку, но не изменяем масштаб клавиш.
    // Для длинной клавиатуры рамка ограничена окном, остальное прокручивается.
    var rangeKey = range.low + '|' + range.high;
    if (renderedRange !== null && renderedRange !== rangeKey && panel.classList.contains('is-user-sized')) {
      panel.style.setProperty('--b39-resize-width', 'max(14rem, calc(' + (res.width / 16) + 'rem + 1.425rem))');
    }
    renderedRange = rangeKey;
    titleEl.textContent = noteDraft ? 'Ввод аккорда' : chord || 'Клавиатура';
    // 0.916 (B-129): в той же геометрии клавиши (<rect>) остаются теми же узлами — точечно обновляются
    // только заливка и маркеры. Полная перестройка SVG — один раз при смене диапазона/масштаба/«Пальцев»
    // или возврате с гитарной плашки; в обоих «грубых» случаях окно сразу встаёт на цель без пролёта.
    var geomKey = rangeKey + '|' + whiteW + '|' + keyboardWhiteHeight + '|' + (showFingersRender ? '1' : '0');
    var curSvg = body.firstElementChild;
    var reuseSvg = geomKey === keysRenderedGeom && curSvg && body.children.length === 1 &&
      curSvg.tagName.toLowerCase() === 'svg' && curSvg.getAttribute('class') === 'b39-keys-svg' &&
      curSvg.querySelectorAll('rect[data-midi]').length === (range.high - range.low + 1);
    if (!reuseSvg) {
      cancelKeysScrollAnim();
      body.innerHTML = res.svg;
      keysRenderedGeom = geomKey;
      var svgFull = body.querySelector('svg');
      if (svgFull) {
        svgFull.style.width = (res.width / 16) + 'rem';
        svgFull.setAttribute('aria-label', chord ? (showFingersRender ? 'Клавиши аккорда. 1–5 — аппликатура' : 'Клавиши аккорда') : 'Клавиатура без выбранного аккорда');
      }
    } else {
      updateKeysSvgMarks(curSvg, res, chord);
    }
    if (HOST.StruChordAudio && HOST.StruChordAudio.refreshKeyHighlights) HOST.StruChordAudio.refreshKeyHighlights();
    var visibleContext = active.track.id + '|' + lastCellKey;
    var contextChanged = lastVisibleContext !== visibleContext;
    if (contextChanged) keysManualHold = false;
    var target = keysFocusTarget(range, notes, res.width, whiteW);
    if (!reuseSvg || forceInstant) {
      cancelKeysScrollAnim();
      if (target !== null) body.scrollLeft = target;
    } else if (target === null) {
      cancelKeysScrollAnim();
    } else if (contextChanged && !keysManualHold) {
      startKeysScrollTo(target);
    }
    lastVisibleContext = visibleContext;"""
    html = replace_once(html, old_render_block, new_render_block, 'renderPanel svg and scroll')

    # 8. Версия в шапке приложения (пара с sw.js вне этого скрипта, по правилу R7).
    old_ver = 'title="Открыть панель разработчика">· ver 0.915</span>'
    new_ver = 'title="Открыть панель разработчика">· ver 0.916</span>'
    html = replace_once(html, old_ver, new_ver, 'version ver')

    if html != orig:
        HTML_PATH.write_text(html, encoding='utf-8')
    print(f'B-129 patch applied OK: {len(orig)} -> {len(html)} chars')


if __name__ == '__main__':
    main()
