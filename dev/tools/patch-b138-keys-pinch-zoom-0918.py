#!/usr/bin/env python3
"""B-138 · 0.918: щипок по клавиатуре масштабирует плотность клавиш по горизонтали (как на ячейках).

Подтверждённое владельцем на R8 резюме (явное final=yes):
- все каналы щипка, как на ячейках (`attachPinchZoom` + wheel с ctrlKey/metaKey):
  родные `gesturestart`/`gesturechange`/`gestureend` Safari, ручной расчёт двух касаний `touch*` для
  Chrome/Android/тач-ноутбуков (с защитой от двойного срабатывания через `keysGesturePinchActive`) и
  щипок на трекпаде Mac / Ctrl+⌘+колесо мыши (делиту `wheel` только с `ctrlKey` или `metaKey`);
- меняется плотность клавиш внутри окна `.b39-keys-body` (`whiteW` / `resizedWhiteWidth` в `renderPanel`),
  а внешняя рамка панели (`--b39-resize-width`, размеры, позиция и `is-user-sized` панели) НЕ меняется.
  Диапазон клавиатуры дорожки (`25/37/49/61/76/88`) и высота белой клавиши (`keyboardWhiteHeight`) не трогаются;
- пределы плотности — ровно как у боковой ручки ресайза (`moveResize`): `whiteW` от `14` до `90`, базовый `28`,
  округление итогового значения до `0.1`;
- сброс — «просто щипком»: без новых кнопок, бейджей процентов или двойных тапов в UI;
- плотность общая для окна панели и всех размеров клавиатуры (одна переменная `resizedWhiteWidth`), живёт до
  перезагрузки вкладки (ровно как существующий `resizedWhiteWidth` от ручек). В файл песни, `localStorage`
  и историю Undo/Ctrl+Z не пишется.

Сохранены все решения из `0.916` и `0.917` (`B-129`, умная камера с безопасной зоной 72%):
- игра нот одним пальцем/кликом/Enter: обычный `pointerdown` играет как раньше; второй одновременный палец
  в мультитаче (`isPrimary === false`) и нажатия в середине активного щипка лишних нот не заигрывают,
  движение пальцев в щипке нот не играет (ноты играются только на `pointerdown`, `playPanelKey` и `noteDraft` не тронуты);
- прокрутка клавиатуры одним пальцем вбок остаётся: на `.b39-keys-body` добавлен только `touch-action: pan-x pan-y`
  (тот же приём и то же значение, что у `.squares-viewport` на ячейках: браузер не зумит всю страницу щипком
  по клавиатуре, а однопальцевая прокрутка и инерция работают). `wheel` БЕЗ `ctrlKey`/`metaKey` не перехватывается
  и не вызывает `preventDefault` — клавиатура по-прежнему листается колесом;
- жест ячеек (`.squares-viewport`) не перехватывается: все наши обработчики работают строго при цели внутри
  `.b39-keys-body` (`keysPinchBodyOf`), щипок на ячейках масштабирует ячейки, а клавиатуру не трогает;
- якорь: точка клавиатуры под серединой пальцев (для touch) или под курсором (для wheel) остаётся на месте
  через пересчёт `body.scrollLeft` по живому `getBoundingClientRect()` стоящего `<svg>` с клампом в
  `[0, maxScroll]` (учитывает `margin-inline: auto` на узкой клавиатуре);
- на время движения стоящий `<svg>` меняет только `style.width` (`preserveAspectRatio="none"` и фиксированный
  `style.height` — приём `moveResize` боковой ручки), `<rect>` в кадрах НЕ пересоздаются (`0` мутаций DOM-разметки).
  Когда пользователь поднял только один из двух пальцев, оставшийся палец продолжает спокойно панорамировать
  стоящий `<svg>` без подмены под ним DOM. Когда отпущены все пальцы (или через ~180 мс паузы в потоке `wheel` —
  дебаунс как на ячейках), ширина фиксируется в `resizedWhiteWidth` и делается ОДИН `renderPanel()` с честной
  геометрией `<rect>` и круглыми кружками/шрифтами (`reuseSvg` без подмены DOM корректно сбрасывает наши временные
  `style`/`preserveAspectRatio`), после чего окно возвращается к точке, которую держали в конце жеста;
- `renderPanel` пропускает внешние вызовы во время активного щипка (`keysPinch` рядом с `resizeDrag` в `if` на входе).
  Камера `0.917` во время щипка остановлена (`stopKeysScrollManual`), после щипка держит положение до следующей
  смены ячейки; на новой ячейке снова работает умная камера `0.917`, уже с новой плотностью клавиш.

HTML патчится строго один раз поверх чистого HEAD (`0.917`, коммит `2e9ea86`). Запуск из корня репозитория:
    python3 dev/tools/patch-b138-keys-pinch-zoom-0918.py
`sw.js` (`struchord-v918`) и шапки `README.md`/`ROADMAP.md` — по R7 отдельно от HTML.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML_PATH = ROOT / 'STRUCHORD.html'


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise AssertionError(f'{label}: ожидалось ровно 1 вхождение, найдено {count}')
    return text.replace(old, new, 1)


CSS_BODY_OLD = '.b39-keys-body { min-width: 0; max-width: 100%; overflow-x: auto; overflow-y: hidden; overscroll-behavior-x: contain; }'
CSS_BODY_NEW = '.b39-keys-body { min-width: 0; max-width: 100%; overflow-x: auto; overflow-y: hidden; overscroll-behavior-x: contain; touch-action: pan-x pan-y; }'

STATE_VAR_OLD = '  var keysScrollAnim = null, keysManualHold = false, keysRenderedGeom = null, keysForceInstantScroll = false;'
STATE_VAR_NEW = """  var keysScrollAnim = null, keysManualHold = false, keysRenderedGeom = null, keysForceInstantScroll = false;
  // 0.918 (B-138): состояние щипка по клавиатуре (как resizedWhiteWidth — только интерфейс сессии панели).
  var keysPinch = null, keysGesturePinchActive = false;"""

POINTER_PLAY_OLD = "    body.addEventListener('pointerdown', function(e) { if (e.button === 0) playPanelKey(e.target); });"
POINTER_PLAY_NEW = "    body.addEventListener('pointerdown', function(e) { if (e.button === 0 && !(e.pointerType === 'touch' && !e.isPrimary) && !keysPinch) playPanelKey(e.target); });   // 0.918: 1 палец играет как раньше; 2-й палец щипка и движение в жесте — нет"

BUILD_CALL_OLD = '    installResizeHandles();'
BUILD_CALL_NEW = """    installResizeHandles();
    installKeysPinchZoom();"""

RENDER_GUARD_OLD = '  function renderPanel() {\n    if (!panel || panel.hidden || resizeDrag) return;'
RENDER_GUARD_NEW = '  function renderPanel() {\n    if (!panel || panel.hidden || resizeDrag || keysPinch) return;   // 0.918: во время щипка живёт стоящий <svg>, один чистый пересчёт на отпускании'

CLOSE_PANEL_OLD = '  function closePanel() {\n    if (!panel) return;\n    cancelKeysScrollAnim();'
CLOSE_PANEL_NEW = '  function closePanel() {\n    if (!panel) return;\n    finishKeysPinch();\n    cancelKeysScrollAnim();'

FINISH_RESIZE_OLD = """  function finishResize() {
    var state = resizeDrag; if (!state) return;
    resizeDrag = null;
    if (state.changed) {
      if ((state.axis === 'bottom' || state.axis.indexOf('bottom-') === 0) && state.movedY) { resizedWhiteHeight = state.newKeyHeight; keyboardWhiteHeight = state.newKeyHeight; }
      if (state.axis !== 'bottom' && state.movedX) resizedWhiteWidth = state.newKeyWidth;
    }
    renderPanel();
  }"""

FINISH_RESIZE_NEW = FINISH_RESIZE_OLD + """

  // ---------- 0.918 (B-138): щипок по клавиатуре — плотность клавиш по горизонтали как на ячейках ----------
  // Единицы, пределы (14..90) и базовое значение (28) — те же, что у боковой ручки ресайза (moveResize).
  // Диапазон 25..88 клавиш, высота клавиш и внешняя рамка панели (`--b39-resize-width`) щипком не меняются.
  function keysPinchBaseWhiteW() { return resizedWhiteWidth === null ? 28 : resizedWhiteWidth; }
  function keysPinchBodyOf(target) {
    if (!target || !body || !panel || panel.hidden || !body.isConnected) return null;
    var b = (typeof target.closest === 'function') ? target.closest('.b39-keys-body') : null;
    if (b !== body || !body.querySelector('svg.b39-keys-svg')) return null;
    return body;
  }
  function keysPinchTouchesDist(t) {
    return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  }
  function applyKeysPinchAnchor(u, screenX) {
    if (!body) return;
    var maxScroll = Math.max(0, body.scrollWidth - body.clientWidth);
    if (!(maxScroll > 0)) { body.scrollLeft = 0; return; }
    var svg = body.querySelector('svg.b39-keys-svg');
    if (!svg) return;
    var r = svg.getBoundingClientRect();
    if (!(r.width > 0)) return;
    var curScreenX = r.left + u * r.width;
    body.scrollLeft = Math.max(0, Math.min(maxScroll, body.scrollLeft + (curScreenX - screenX)));
  }
  function applyKeysPinchWidthAt(nextWhiteW, u, screenX) {
    var st = keysPinch;
    if (!st || !body || !st.svg || !st.svg.isConnected || !(st.baseWhiteW > 0) || !(st.baseSvgCssW > 0)) return;
    var nextW = Math.max(14, Math.min(90, Number(nextWhiteW)));
    if (!isFinite(nextW)) return;
    st.w = nextW;
    st.keepU = u; st.keepScreenX = screenX;
    st.touched = true;
    // На время жеста — только ширина стоящего <svg> (приём moveResize ручки); DOM <rect> не пересоздаётся.
    st.svg.setAttribute('preserveAspectRatio', 'none');
    st.svg.style.width = (st.baseSvgCssW * (nextW / st.baseWhiteW)) + 'px';
    applyKeysPinchAnchor(st.keepU, st.keepScreenX);
  }
  function beginKeysPinch(mode, anchorX, startDist) {
    if (keysPinch && keysPinch.mode !== mode && mode === 'wheel') finishKeysPinch();
    if (!body || !panel || panel.hidden) return false;
    var svg = body.querySelector('svg.b39-keys-svg');
    if (!svg) return false;
    if (!keysPinch) {
      var r0 = svg.getBoundingClientRect();
      if (!(r0.width > 0) || !(r0.height > 0)) return false;
      var w0 = keysPinchBaseWhiteW();
      keysPinch = {
        mode: mode, svg: svg, w: w0, baseWhiteW: w0, baseSvgCssW: r0.width, baseSvgCssH: r0.height,
        startDist: startDist || 0, startW: w0, gStartW: w0,
        keepU: 0.5, keepScreenX: anchorX || (svg.getBoundingClientRect().left + r0.width / 2),
        touched: false, commitTimer: 0,
        savedStyleCss: svg.getAttribute('style') || '',
        hadPare: svg.hasAttribute('preserveAspectRatio'), savedPare: svg.getAttribute('preserveAspectRatio')
      };
      svg.style.height = keysPinch.baseSvgCssH + 'px';
    }
    var st = keysPinch;
    st.mode = mode;
    var r = svg.getBoundingClientRect();
    var ux = anchorX;
    if (!(typeof ux === 'number' && isFinite(ux)) || !ux) ux = st.keepScreenX;
    st.keepScreenX = ux;
    st.keepU = r.width > 0 ? Math.max(0, Math.min(1, (ux - r.left) / r.width)) : st.keepU;
    if (mode === 'touch') { st.startDist = startDist || 0; st.startW = st.w; }
    if (mode === 'gesture') { st.gStartW = st.w; }
    return true;
  }
  function finishKeysPinch() {
    var st = keysPinch;
    if (!st) return;
    keysPinch = null;   // как finishResize: снимаем флаг жеста до вызова renderPanel()
    if (st.commitTimer) { HOST.clearTimeout(st.commitTimer); st.commitTimer = 0; }
    if (!st.touched) return;
    resizedWhiteWidth = Math.round(Math.max(14, Math.min(90, st.w)) * 10) / 10;
    if (!body || !panel || panel.hidden || !body.querySelector('svg.b39-keys-svg')) return;
    renderPanel();
    // Если geomKey не изменился (вернулись к тому же rounded whiteW), renderPanel переиспользует <svg> —
    // убираем с него временное растяжение жеста. Если пересоздал — у нового <svg> стили уже чистые.
    if (st.svg && body.contains(st.svg)) {
      if (st.savedStyleCss) st.svg.setAttribute('style', st.savedStyleCss); else st.svg.removeAttribute('style');
      if (st.hadPare) st.svg.setAttribute('preserveAspectRatio', st.savedPare); else st.svg.removeAttribute('preserveAspectRatio');
    }
    // renderPanel на новом whiteW мог поставить свой scrollLeft к хвату — сразу возвращаем точку якоря.
    cancelKeysScrollAnim();
    if (body.scrollWidth > body.clientWidth) {
      var svg2 = body.querySelector('svg.b39-keys-svg');
      if (svg2) {
        var maxS = Math.max(0, body.scrollWidth - body.clientWidth);
        var r2 = svg2.getBoundingClientRect();
        var curScreenX = r2.left + st.keepU * r2.width;
        body.scrollLeft = Math.max(0, Math.min(maxS, body.scrollLeft + (curScreenX - st.keepScreenX)));
      }
    } else {
      body.scrollLeft = 0;
    }
  }
  function installKeysPinchZoom() {
    // --- путь 1: родные события Safari gesture* (только над окном клавиатуры) ---
    doc.addEventListener('gesturestart', function (e) {
      var b = keysPinchBodyOf(e.target);
      if (!b) return;
      e.preventDefault();
      stopKeysScrollManual();
      keysGesturePinchActive = true;
      var r = b.getBoundingClientRect();
      var gx = (typeof e.clientX === 'number' && isFinite(e.clientX) && e.clientX) ? e.clientX : (r.left + b.clientWidth / 2);
      beginKeysPinch('gesture', gx, 0);
    });
    doc.addEventListener('gesturechange', function (e) {
      if (!keysGesturePinchActive || !keysPinch || keysPinch.mode !== 'gesture') return;
      if (e.cancelable) e.preventDefault();
      var s = (typeof e.scale === 'number' && isFinite(e.scale) && e.scale > 0) ? e.scale : 1;
      applyKeysPinchWidthAt(keysPinch.gStartW * s, keysPinch.keepU, keysPinch.keepScreenX);
    });
    function endSafariGesture() {
      keysGesturePinchActive = false;
      if (keysPinch && keysPinch.mode === 'gesture') finishKeysPinch();
    }
    doc.addEventListener('gestureend', endSafariGesture);
    doc.addEventListener('gesturecancel', endSafariGesture);

    // --- путь 2: два касания пальцами (Chrome/Android/тач-ноутбуки/iPadOS-Chrome) ---
    doc.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 2 || keysGesturePinchActive) return;
      if (!keysPinchBodyOf(e.target) && !(keysPinch && keysPinchBodyOf(e.touches[0].target))) return;
      var d = keysPinchTouchesDist(e.touches);
      if (!(d > 8)) return;
      stopKeysScrollManual();
      var midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      beginKeysPinch('touch', midX, d);
    }, { passive: true });
    doc.addEventListener('touchmove', function (e) {
      if (!keysPinch || keysPinch.mode !== 'touch' || e.touches.length !== 2) return;
      if (!(keysPinch.startDist > 8)) return;
      if (e.cancelable) e.preventDefault();   // щипок идёт в плотность клавиш, не в зум страницы/нативный жест
      var d = keysPinchTouchesDist(e.touches);
      applyKeysPinchWidthAt(keysPinch.startW * (d / keysPinch.startDist), keysPinch.keepU, keysPinch.keepScreenX);
    }, { passive: false });
    function endTouchPinch(e) {
      if (!keysPinch || keysPinch.mode !== 'touch') return;
      // Пока на экране остался хотя бы 1 палец, стоящий <svg> остаётся тем же узлом (он продолжает его листать!).
      // Один чистый пересчёт — когда отпущены все пальцы.
      if (!e.touches || e.touches.length === 0) finishKeysPinch();
    }
    doc.addEventListener('touchend', endTouchPinch, { passive: true });
    doc.addEventListener('touchcancel', endTouchPinch, { passive: true });

    // --- путь 3: щипок на трекпаде (wheel с ctrlKey) и Ctrl/⌘ + колесо мыши над клавиатурой ---
    body.addEventListener('wheel', function (e) {
      if (!e.ctrlKey && !e.metaKey) return;
      var b = keysPinchBodyOf(e.target);
      if (!b) return;
      e.preventDefault();   // браузер не зумит страницу, обычный wheel без модификаторов сюда не попадает
      stopKeysScrollManual();
      var dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 40;
      else if (e.deltaMode === 2) dy *= 800;
      dy = Math.max(-120, Math.min(120, dy));
      var factor = Math.exp((-dy / 120) * Math.log(1.12));
      if (!keysPinch || keysPinch.mode !== 'wheel') {
        if (!beginKeysPinch('wheel', e.clientX, 0)) return;
      }
      var rNow = keysPinch.svg.getBoundingClientRect();
      var uCur = rNow.width > 0 ? Math.max(0, Math.min(1, (e.clientX - rNow.left) / rNow.width)) : keysPinch.keepU;
      applyKeysPinchWidthAt(keysPinch.w * factor, uCur, e.clientX);
      var st = keysPinch;
      if (st.commitTimer) HOST.clearTimeout(st.commitTimer);
      st.commitTimer = HOST.setTimeout(function () {
        st.commitTimer = 0;
        if (keysPinch === st) finishKeysPinch();
      }, 180);
    }, { passive: false });
  }"""


def main() -> None:
    orig = HTML_PATH.read_text(encoding='utf-8')
    html = orig
    html = replace_once(html, CSS_BODY_OLD, CSS_BODY_NEW, 'CSS touch-action pan-x pan-y on .b39-keys-body')
    html = replace_once(html, STATE_VAR_OLD, STATE_VAR_NEW, 'pinch state vars')
    html = replace_once(html, POINTER_PLAY_OLD, POINTER_PLAY_NEW, 'pointerdown touch note guard')
    html = replace_once(html, BUILD_CALL_OLD, BUILD_CALL_NEW, 'buildDom installKeysPinchZoom call')
    html = replace_once(html, RENDER_GUARD_OLD, RENDER_GUARD_NEW, 'renderPanel resizeDrag/keysPinch guard')
    html = replace_once(html, CLOSE_PANEL_OLD, CLOSE_PANEL_NEW, 'closePanel finishKeysPinch')
    html = replace_once(html, FINISH_RESIZE_OLD, FINISH_RESIZE_NEW, 'keys pinch functions after finishResize')
    old_ver = 'title="Открыть панель разработчика">· ver 0.917</span>'
    new_ver = 'title="Открыть панель разработчика">· ver 0.918</span>'
    html = replace_once(html, old_ver, new_ver, 'version ver 0.918')
    if html != orig:
        HTML_PATH.write_text(html, encoding='utf-8')
    print(f'B-138 keys-pinch 0.918 patch applied OK: {len(orig)} -> {len(html)} chars')


if __name__ == '__main__':
    main()
