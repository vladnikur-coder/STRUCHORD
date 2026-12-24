#!/usr/bin/env python3
"""B-129 (итерация по отзыву владельца) · 0.917: умная камера с безопасной зоной для окна клавиатуры.

Основание — отзыв владельца после просмотра 0.916 (дословно):
«мне в целом нравится, но камера много двигается без надобности и иногда оставляет крайние ноты
у самого края клавиатуры, что ещё немного сдвинешь и потеряется из виду».

Что меняется в STRUCHORD.html (только цель окна и пара версии R7):
- окно .b39-keys-body больше НЕ ставит медиану хвата без баса в центр окна при каждой смене ячейки;
- считаются реальные границы всех нот хвата, которые нарисованы и подсвечены (массив notes после
  stripBass — тот самый, что ушёл в keyboardSVG), с учётом реального rect[data-midi] в стоящем
  <svg> (x и width для белых и чёрных клавиш) и текущего масштаба body.scrollWidth / resWidth;
- комфортная зона — центральные 72% ширины окна (по 14% ширины окна запаса от левого и правого краёв,
  округлённо в целые пиксели): окно стоит (keysFocusTarget возвращает null), пока ВСЕ ноты хвата
  целиком внутри этой зоны;
- если хват (шириной в пределах комфортной зоны) вылезает за левую или правую границу зоны, новая
  цель — минимальный сдвиг scrollLeft, возвращающий весь хват в комфортную зону (при упоре в 0/maxScroll
  на крайних клавишах диапазона клампится в [0, maxScroll]);
- если сам хват шире комфортной зоны (очень разъехавшаяся раскладка), окно мягко ставит его середину
  по центру окна — равные поля слева и справа, без края у кромки;
- в renderPanel: на мгновенных случаях (!reuseSvg или forceInstant — открытие панели, 25↔88, финиш
  ресайза, «Пальцы») окно мгновенно встаёт в вычисленную позицию, а если хват уже в комфортной зоне —
  не делает лишнего сдвига; при обычной смене visibleContext (и !keysManualHold) цель едет плавно
  (startKeysScrollTo прежний), а если хват новой ячейки уже в комфортной зоне — отменяет только
  оставшийся перелёт к старому хвату и стоит; при повторном render() в той же ячейке и при ручном
  удержании keysManualHold позиция и стоящий DOM не трогаются. Механика плавности/перехвата, точечного
  обновления <rect>, удержания wheel/touchstart до следующей ячейки и prefers-reduced-motion прежняя.

Патч накладывается один раз на чистый 0.916 (HEAD STRUCHORD.html) из корня репозитория:
    python3 dev/tools/patch-b129-smart-camera-0917.py
sw.js правится вручную парой к HTML по правилу R7 (struchord-v916 -> struchord-v917), как и шапки
README.md / ROADMAP.md через `node dev/tools/check-versions.js --fix`.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML_PATH = ROOT / 'STRUCHORD.html'


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise AssertionError(f'{label}: ожидалось ровно 1 вхождение, найдено {count}')
    return text.replace(old, new, 1)


FOCUS_TARGET_OLD = """  // Прежняя цель позиционирования: рука без первой (самой низкой) ноты, медиана хвата в центре окна.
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
  }"""

FOCUS_TARGET_NEW = """  // 0.917: цель позиционирования окна — безопасная зона для всех нот хвата, а не одна медиана в центре.
  function keysFocusTarget(range, notes, resWidth, whiteW) {
    // 0.917 (уточнение владельца после просмотра 0.916): «камера много двигается без надобности
    // и иногда оставляет крайние ноты у самого края клавиатуры». Окно больше не центрирует одну
    // ноту при каждой смене ячейки: оно стоит (null), пока все ноты хвата лежат в комфортной зоне —
    // центральных 72% ширины окна (по 14% запаса от левого и правого краёв).
    if (!body || !(body.scrollWidth > body.clientWidth)) return null;
    if (!notes || !notes.length || !(resWidth > 0)) return null;
    var curSvg = body.querySelector('svg.b39-keys-svg') || body.firstElementChild;
    if (!curSvg || curSvg.tagName.toLowerCase() !== 'svg') return null;
    var scale = body.scrollWidth / resWidth;
    var minLeft = Infinity, maxRight = -Infinity;
    for (var i = 0; i < notes.length; i++) {
      var m = notes[i];
      if (m < range.low || m > range.high) continue;
      var r = curSvg.querySelector('rect[data-midi="' + m + '"]');
      if (!r) continue;
      var x = parseFloat(r.getAttribute('x')), w = parseFloat(r.getAttribute('width'));
      if (isNaN(x)) continue;
      if (isNaN(w) || !(w > 0)) w = whiteW || 28;
      if (x * scale < minLeft) minLeft = x * scale;
      if ((x + w) * scale > maxRight) maxRight = (x + w) * scale;
    }
    if (!isFinite(minLeft) || !isFinite(maxRight)) return null;
    var W = body.clientWidth, maxScroll = Math.max(0, body.scrollWidth - W);
    var pad = Math.round(W * 0.14), next;
    if (maxRight - minLeft <= W - 2 * pad) {
      if (minLeft >= body.scrollLeft + pad && maxRight <= body.scrollLeft + W - pad) return null;
      next = (maxRight > body.scrollLeft + W - pad) ? (maxRight - W + pad) : (minLeft - pad);
    } else {
      next = (minLeft + maxRight) / 2 - W / 2;
    }
    next = Math.max(0, Math.min(maxScroll, next));
    if (Math.abs(next - body.scrollLeft) < 1) return null;
    return next;
  }"""

RENDER_SCROLL_OLD = """    var target = keysFocusTarget(range, notes, res.width, whiteW);
    if (!reuseSvg || forceInstant) {
      cancelKeysScrollAnim();
      if (target !== null) body.scrollLeft = target;
    } else if (target === null) {
      cancelKeysScrollAnim();
    } else if (contextChanged && !keysManualHold) {
      startKeysScrollTo(target);
    }"""

RENDER_SCROLL_NEW = """    var target = keysFocusTarget(range, notes, res.width, whiteW);
    if (!reuseSvg || forceInstant) {
      cancelKeysScrollAnim();
      if (target !== null) body.scrollLeft = target;
    } else if (!(body.scrollWidth > body.clientWidth)) {
      cancelKeysScrollAnim();
    } else if (contextChanged && !keysManualHold) {
      // 0.917: хват уже в комфортной зоне — гасим только старый перелёт к прошлой ячейке и стоим здесь.
      if (target !== null) startKeysScrollTo(target);
      else cancelKeysScrollAnim();
    }"""


def main() -> None:
    orig = HTML_PATH.read_text(encoding='utf-8')
    html = orig
    html = replace_once(html, FOCUS_TARGET_OLD, FOCUS_TARGET_NEW, 'keysFocusTarget smart camera')
    html = replace_once(html, RENDER_SCROLL_OLD, RENDER_SCROLL_NEW, 'renderPanel scroll branches')
    old_ver = 'title="Открыть панель разработчика">· ver 0.916</span>'
    new_ver = 'title="Открыть панель разработчика">· ver 0.917</span>'
    html = replace_once(html, old_ver, new_ver, 'version ver 0.917')
    if html != orig:
        HTML_PATH.write_text(html, encoding='utf-8')
    print(f'B-129 smart-camera 0.917 patch applied OK: {len(orig)} -> {len(html)} chars')


if __name__ == '__main__':
    main()
