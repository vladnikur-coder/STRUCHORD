#!/usr/bin/env python3
"""Панель клавиатуры · 0.919: ресайз за боковые края и углы не меняет плотность клавиш.

Прямой заказ владельца (дословно): «пусть ресайз за края не меняет плотность клавиш. сразу делай и переходи к следующим волнам».
Сразу, без R8 («сразу делай»), поверх принятого владельцем B-138 (`0.918`, коммит `f9c9a39`).

Новый контракт:
- `left`, `right` (и стрелки влево/вправо на ручках с горизонтальной осью) меняют ТОЛЬКО ширину окна панели
  (`--b39-resize-width` и `is-user-sized`), симметрично относительно центра в пределах `minWidth..maxWidth`
  (ширина окна браузера минус запас в центре). Они НЕ меняют `resizedWhiteWidth` (`whiteW`), не ставят
  `svg.style.width` и не ставят `preserveAspectRatio="none"`. Ширина белой клавиши на экране остаётся
  равной текущей плотности (`whiteW * rem / 16` — от щипка `0.918` или стандарта `28`); при сужении окна
  панели длинная клавиатура прокручивается горизонтально внутри `.b39-keys-body` (`overflow-x: auto`),
  а при расширении окна `svg` стоит по центру рамки (`margin-inline: auto`).
- `bottom` и вертикальная составляющая углов (`bottom-left`, `bottom-right` при `dy` и `ArrowUp`/`ArrowDown`)
  по-прежнему меняют высоту белой клавиши (`keyboardWhiteHeight`/`resizedWhiteHeight`, 48..260).
- Горячий путь: на `pointermove` только CSS-класс и `style.setProperty`/`svg.style.height`, без `innerHTML`
  и без пересоздания `<rect>`; один `renderPanel()` на `pointerup`/`finishResize` (при чистом ресайзе ширины
  окна `geomKey` прежний — стоящий `<svg>` переиспользуется без пересоздания узлов).
- Щипок `0.918` (плотность `14..90`, база `28`, не меняет рамку панели, первый палец играет) не тронут.
- Размер по-прежнему живёт только в сессии панели: песня (`StruChordTracks.exportForSave()`), `localStorage`
  и история Undo/Ctrl+Z не пишутся; после перезагрузки — дефолт.

Применяется ровно один раз поверх чистой `0.918`:
    python3 dev/tools/patch-b39-keys-resize-0919.py
`sw.js` (`struchord-v919`) и шапки `README.md`/`ROADMAP.md` синхронизируются отдельно по R7.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML_PATH = ROOT / 'STRUCHORD.html'


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise SystemExit(f'ПАТЧ НЕ ПРИМЕНЁН ({label}): ожидалось 1 вхождение якоря, найдено {count}')
    return text.replace(old, new, 1)


HANDLES_OLD = """    makeHandle('left', 'Изменить ширину клавиатуры слева', 'Потяните за край или используйте стрелки влево и вправо');
    makeHandle('right', 'Изменить ширину клавиатуры справа', 'Потяните за край или используйте стрелки влево и вправо');
    makeHandle('bottom', 'Изменить высоту клавиатуры', 'Потяните за край или используйте стрелки вверх и вниз');
    makeHandle('bottom-left', 'Изменить размер клавиатуры за левый нижний угол', 'Потяните за угол или используйте стрелки');
    makeHandle('bottom-right', 'Изменить размер клавиатуры за правый нижний угол', 'Потяните за угол или используйте стрелки');"""

HANDLES_NEW = """    makeHandle('left', 'Изменить ширину панели клавиатуры слева', 'Меняет ширину окна панели, клавиши не сжимаются и не растягиваются (плотность — щипком по клавишам)');
    makeHandle('right', 'Изменить ширину панели клавиатуры справа', 'Меняет ширину окна панели, клавиши не сжимаются и не растягиваются (плотность — щипком по клавишам)');
    makeHandle('bottom', 'Изменить высоту клавиатуры', 'Меняет высоту клавиш (ширина клавиш не меняется); стрелки вверх и вниз');
    makeHandle('bottom-left', 'Изменить ширину панели и высоту клавиш за левый нижний угол', 'В стороны — ширина окна панели (плотность клавиш прежняя), вверх и вниз — высота клавиш');
    makeHandle('bottom-right', 'Изменить ширину панели и высоту клавиш за правый нижний угол', 'В стороны — ширина окна панели (плотность клавиш прежняя), вверх и вниз — высота клавиш');"""


RESIZE_OLD = """  function beginResize(axis) {
    var svg = body && body.querySelector('svg'); if (!svg || !panel || panel.hidden) return null;
    var rect = panel.getBoundingClientRect(), svgRect = svg.getBoundingClientRect();
    var rem = parseFloat(HOST.getComputedStyle(doc.documentElement).fontSize) || 16;
    var center = (rect.left + rect.right) / 2;
    var maxWidth = Math.max(1, Math.min(HOST.innerWidth - rem, 2 * Math.min(center, HOST.innerWidth - center) - rem));
    return {axis:axis, svg:svg, rem:rem, startWidth:rect.width, svgWidth:svgRect.width, svgHeight:svgRect.height,
      startKeyWidth:resizedWhiteWidth === null ? 28 : resizedWhiteWidth,
      startKeyHeight:keyboardWhiteHeight, minWidth:Math.min(14 * rem, maxWidth), maxWidth:maxWidth,
      newKeyWidth:resizedWhiteWidth === null ? 28 : resizedWhiteWidth,
      newKeyHeight:keyboardWhiteHeight, changed:false};
  }
  function moveResize(state, dx, dy) {
    var clamp = function(v, min, max) { return Math.max(min, Math.min(max, v)); };
    var vertical = state.axis === 'bottom' || state.axis.indexOf('bottom-') === 0;
    var horizontal = state.axis !== 'bottom';
    if (dx !== 0) state.movedX = true; if (dy !== 0) state.movedY = true;
    if (vertical && state.movedY) {
      var h = Math.round(clamp(state.startKeyHeight + dy * 16 / state.rem, 48, 260) * 10) / 10;
      state.newKeyHeight = h; state.changed = state.changed || h !== state.startKeyHeight;
      // SVG масштабируется только во время жеста; после него текст и окружности
      // снова рисуются без искажений в новой геометрии клавиш.
      state.svg.setAttribute('preserveAspectRatio', 'none');
      state.svg.style.height = ((h + 16) / 16) + 'rem';
    }
    if (horizontal && state.movedX) {
      var edge = state.axis === 'right' || state.axis === 'bottom-right' ? dx : -dx;
      var targetWidth = clamp(state.startWidth + edge * 2, state.minWidth, state.maxWidth);
      var w = Math.round(clamp(state.startKeyWidth * (1 + (targetWidth - state.startWidth) / state.svgWidth), 14, 90) * 10) / 10;
      targetWidth = clamp(state.startWidth + (w / state.startKeyWidth - 1) * state.svgWidth, state.minWidth, state.maxWidth);
      state.newKeyWidth = w; state.changed = state.changed || w !== state.startKeyWidth || Math.abs(targetWidth - state.startWidth) > .5;
      panel.classList.add('is-user-sized');
      panel.style.setProperty('--b39-resize-width', (targetWidth / state.rem) + 'rem');
      state.svg.setAttribute('preserveAspectRatio', 'none');
      if (!vertical || !state.movedY) state.svg.style.height = (state.svgHeight / state.rem) + 'rem';
      state.svg.style.width = (state.svgWidth * w / state.startKeyWidth / state.rem) + 'rem';
    }
  }
  function finishResize() {
    var state = resizeDrag; if (!state) return;
    resizeDrag = null;
    if (state.changed) {
      if ((state.axis === 'bottom' || state.axis.indexOf('bottom-') === 0) && state.movedY) { resizedWhiteHeight = state.newKeyHeight; keyboardWhiteHeight = state.newKeyHeight; }
      if (state.axis !== 'bottom' && state.movedX) resizedWhiteWidth = state.newKeyWidth;
    }
    renderPanel();
  }"""

RESIZE_NEW = """  function beginResize(axis) {
    var svg = body && body.querySelector('svg'); if (!svg || !panel || panel.hidden) return null;
    var rect = panel.getBoundingClientRect();
    var rem = parseFloat(HOST.getComputedStyle(doc.documentElement).fontSize) || 16;
    var center = (rect.left + rect.right) / 2;
    var maxWidth = Math.max(1, Math.min(HOST.innerWidth - rem, 2 * Math.min(center, HOST.innerWidth - center) - rem));
    return {axis:axis, svg:svg, rem:rem, startWidth:rect.width,
      startKeyHeight:keyboardWhiteHeight, minWidth:Math.min(14 * rem, maxWidth), maxWidth:maxWidth,
      newKeyHeight:keyboardWhiteHeight, changed:false};
  }
  function moveResize(state, dx, dy) {
    var clamp = function(v, min, max) { return Math.max(min, Math.min(max, v)); };
    var vertical = state.axis === 'bottom' || state.axis.indexOf('bottom-') === 0;
    var horizontal = state.axis !== 'bottom';
    if (dx !== 0) state.movedX = true; if (dy !== 0) state.movedY = true;
    if (vertical && state.movedY) {
      var h = Math.round(clamp(state.startKeyHeight + dy * 16 / state.rem, 48, 260) * 10) / 10;
      state.newKeyHeight = h; state.changed = state.changed || h !== state.startKeyHeight;
      // Во время вертикального жеста меняется только высота стоящего <svg> (ширина клавиш не трогается);
      // после жеста текст и окружности перерисуются в новой высоте без искажений.
      state.svg.setAttribute('preserveAspectRatio', 'none');
      state.svg.style.height = ((h + 16) / 16) + 'rem';
    }
    if (horizontal && state.movedX) {
      // 0.919: боковые края и углы по горизонтали меняют только ширину окна панели (симметрично центру).
      // Плотность клавиш (`resizedWhiteWidth`/`whiteW`) и размеры самого <svg> не трогаем: клавиши держат
      // прежнюю ширину, а лишняя часть клавиатуры при сужении рамки прокручивается в `.b39-keys-body`.
      var edge = state.axis === 'right' || state.axis === 'bottom-right' ? dx : -dx;
      var targetWidth = clamp(state.startWidth + edge * 2, state.minWidth, state.maxWidth);
      panel.classList.add('is-user-sized');
      panel.style.setProperty('--b39-resize-width', (targetWidth / state.rem) + 'rem');
      state.changed = state.changed || Math.abs(targetWidth - state.startWidth) > .5;
    }
  }
  function finishResize() {
    var state = resizeDrag; if (!state) return;
    resizeDrag = null;
    if (state.changed && (state.axis === 'bottom' || state.axis.indexOf('bottom-') === 0) && state.movedY) {
      resizedWhiteHeight = state.newKeyHeight; keyboardWhiteHeight = state.newKeyHeight;
    }
    // Боковой ресайз окна не пишет `resizedWhiteWidth` — плотность клавиш меняется только щипком (0.918).
    renderPanel();
    if (state.movedY && state.axis !== 'left' && state.axis !== 'right') {
      // Если после возврата высоты <svg> остался тем же узлом, снимаем с него временный style высоты жеста.
      var curSvg = body && body.querySelector('svg.b39-keys-svg');
      if (curSvg && curSvg.style.height) { curSvg.style.height = ''; curSvg.removeAttribute('preserveAspectRatio'); }
    }
  }"""

PINCH_COMMENT_OLD = """  // Единицы, пределы (14..90) и базовое значение (28) — те же, что у боковой ручки ресайза (moveResize)."""
PINCH_COMMENT_NEW = """  // Пределы плотности щипка — ширина белой клавиши от 14 до 90 в единицах сетки панели (базовая — 28). С 0.919 ручки окна ширину клавиш не меняют."""

VER_OLD = 'title="Открыть панель разработчика">· ver 0.918</span>'
VER_NEW = 'title="Открыть панель разработчика">· ver 0.919</span>'


def main() -> None:
    orig = HTML_PATH.read_text(encoding='utf-8')
    html = orig
    html = replace_once(html, HANDLES_OLD, HANDLES_NEW, 'handle labels and hints (window width, not density)')
    html = replace_once(html, RESIZE_OLD, RESIZE_NEW, 'beginResize/moveResize/finishResize block')
    html = replace_once(html, PINCH_COMMENT_OLD, PINCH_COMMENT_NEW, 'pinch density comment without handle link')
    html = replace_once(html, VER_OLD, VER_NEW, 'version ver 0.919')
    for fn_name in ('beginResize', 'moveResize', 'finishResize'):
        total = html.count('function ' + fn_name + '(')
        if total != 1:
            raise SystemExit(f'ПАТЧ НЕ ПРИМЕНЁН: дубль функции {fn_name} (найдено {total})')
    if 'resizedWhiteWidth = state.newKeyWidth' in html or 'newKeyWidth' in html:
        raise SystemExit('ПАТЧ НЕ ПРИМЕНЁН: остались обращения к newKeyWidth')
    if html != orig:
        HTML_PATH.write_text(html, encoding='utf-8')
    print(f'keys-resize 0.919 patch applied OK: {len(orig)} -> {len(html)} chars')


if __name__ == '__main__':
    main()
