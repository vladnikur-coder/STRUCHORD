#!/usr/bin/env python3
"""0.1005: компактная высота таб-миниатюр Ленты (макет владельца).

viewBox печати alphaTab включает резерв под нотами: таб-клетки Ленты
росли на пустое место под флажками длительностей, а аккордные ячейки
фиксированной высоты отрывались от низа таб-блоков. По макету владельца:
блок табов заканчивается сразу под флажками (флажки целиком), соседние
аккорды тянутся на ту же высоту. Только миниатюры Ленты (natural):
сетка и редактор не тронуты.

- tabThumbTimelineCropH: низ содержимого печати по атрибутам (rect'ы
  стана/штилей/балок, тексты цифр и флажков с учётом translate предков;
  флажок SMuFL свисает под базой глифа), getBBox — запасной путь.
  Ремапы Ленты только по X, поэтому Y-низ исходной печати валиден и
  после аффинной подгонки полосы.
- tabThumbSvgForCell принимает cropH и ставит обрезанную высоту viewBox;
  вызывающий (tabThumbRenderPayload) считает её только для natural и
  ту же высоту пишет в timeline.viewBox.h полосы/natural-блока, чтобы
  срезы полосы делили один crop, а курсорная геометрия сходилась с DOM.
- CSS: аккордная .tl-cell — height:auto + min-height из --tl-cell-height
  (главное правило и три медиа), ячейки тянутся через align-items:stretch
  квадратов на высоту строки; имя аккорда центрируется flex'ом клетки.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / "STRUCHORD.html"
SW = ROOT / "sw.js"

html = HTML.read_text(encoding="utf-8")


def rep(old, new, label, count=1):
    global html
    n = html.count(old)
    assert n == count, f"{label}: count={n}, expected {count}"
    html = html.replace(old, new, count)


# ------------------------------------------------------------- crop helper
helper = """// 0.1005: обрезанная высота viewBox миниатюр Ленты — низ содержимого
// печати (флажки целиком) без резерва под нотами. Считаем по атрибутам:
// rect'ы стана/штилей/балок и тексты цифр/флажков с translate предков
// (флажок SMuFL свисает заметно ниже своей базы); фон во весь viewBox
// не в счёт. getBBox — только если атрибуты ничего не дали.
function tabThumbTimelineCropH(svgEl, rawH) {
  if (!svgEl || !(rawH > 0)) return 0;
  const rawW = parseFloat(svgEl.getAttribute && svgEl.getAttribute('width')) || 0;
  const ancTy = (el) => {
    let ty = 0, node = el;
    while (node && node.getAttribute) {
      const m = (node.getAttribute('transform') || '').match(/translate\\(\\s*([-\\d.]+)(?:[\\s,]+([-\\d.]+))?\\s*\\)/);
      if (m) ty += Number(m[2] || 0) || 0;
      node = node.parentNode;
    }
    return ty;
  };
  const fontSize = (el) => {
    let node = el;
    while (node && node.getAttribute) {
      const fs = parseFloat(node.getAttribute('font-size'));
      if (Number.isFinite(fs) && fs > 0) return fs;
      node = node.parentNode;
    }
    return 0;
  };
  let bottom = 0;
  try {
    const all = svgEl.querySelectorAll ? svgEl.querySelectorAll('*') : [];
    for (const el of all) {
      const tag = (el.tagName || '').toLowerCase();
      if (tag === 'rect') {
        const y = parseFloat(el.getAttribute('y')), hh = parseFloat(el.getAttribute('height'));
        const wEl = parseFloat(el.getAttribute('width'));
        if (!Number.isFinite(y) || !Number.isFinite(hh)) continue;
        if (hh >= rawH * 0.98 && (!rawW || wEl >= rawW * 0.98)) continue;
        bottom = Math.max(bottom, ancTy(el) + y + hh);
      } else if (tag === 'line') {
        const ty = ancTy(el);
        const y1 = parseFloat(el.getAttribute('y1')), y2 = parseFloat(el.getAttribute('y2'));
        if (Number.isFinite(y1)) bottom = Math.max(bottom, ty + y1);
        if (Number.isFinite(y2)) bottom = Math.max(bottom, ty + y2);
      } else if (tag === 'text') {
        const y = parseFloat(el.getAttribute('y'));
        if (!Number.isFinite(y)) continue;
        const code = el.textContent ? el.textContent.charCodeAt(0) : 0;
        const isFlag = code >= 0xE240 && code <= 0xE24F;
        bottom = Math.max(bottom, ancTy(el) + y + fontSize(el) * (isFlag ? 0.9 : 0.3));
      }
    }
  } catch (_) {}
  if (!(bottom > 0)) {
    try {
      const bb = svgEl.getBBox ? svgEl.getBBox() : null;
      if (bb && Number.isFinite(bb.y) && Number.isFinite(bb.height) && bb.height > 0) bottom = bb.y + bb.height;
    } catch (_) {}
  }
  if (!(bottom > 0) || bottom >= rawH - 1) return 0;
  const cropped = bottom + Math.max(3, rawH * 0.03);
  if (cropped >= rawH - 1 || cropped < rawH * 0.35) return 0;
  return cropped;
}

"""
rep(
    "function tabThumbSvgForCell(",
    helper + "function tabThumbSvgForCell(",
    "crop-helper",
)

# --------------------------------------------------- tabThumbSvgForCell param
rep(
    "fitAspect = 0, blockPadPx = 0, thumbWPx = 0) {",
    "fitAspect = 0, blockPadPx = 0, thumbWPx = 0, cropH = 0) {",
    "svgforcell-sig",
)
rep(
    """  clone.setAttribute('viewBox', `${x0} 0 ${Math.max(1, w - x0 + viewBoxExtraW)} ${h}`);""",
    """  // 0.1005: миниатюрам Ленты высота viewBox обрезана под низ содержимого.
  const hCrop = (Number(cropH) > 0 && Number(cropH) < h) ? Number(cropH) : h;
  clone.setAttribute('viewBox', `${x0} 0 ${Math.max(1, w - x0 + viewBoxExtraW)} ${hCrop}`);""",
    "svgforcell-viewbox",
)

# ---------------------------------------------------------- payload caller
rep(
    """  const offB = Math.max(0, Math.min(Number(offsetLeft) || 0, Math.max(0, svgWidth - 24)));
  const spanB = Math.max(1, svgWidth - offB);""",
    """  const offB = Math.max(0, Math.min(Number(offsetLeft) || 0, Math.max(0, svgWidth - 24)));
  const spanB = Math.max(1, svgWidth - offB);
  // 0.1005: только миниатюрам Ленты (natural) — обрезка viewBox под низ
  // содержимого; сетке и горизонтальному пути высота не меняется.
  const cropH = natural ? tabThumbTimelineCropH(svgEl, parseFloat(svgEl.getAttribute('height')) || 0) : 0;""",
    "payload-croph",
)
rep(
    "(Number(spec && spec.ar) || 0), Number(spec && spec.bp) || 0, width);",
    "(Number(spec && spec.ar) || 0), Number(spec && spec.bp) || 0, width, cropH);",
    "payload-call",
)
rep(
    """  const bars = tabThumbBarPoints(anchors, offB, spanB, barRemap);""",
    """  // 0.1005: та же обрезанная высота в метаданные Ленты — срезы полосы
  // делят один crop, геометрия курсора сходится с обрезанным viewBox DOM.
  if (cropH > 0 && horizontalData && horizontalData.timeline && horizontalData.timeline.viewBox) horizontalData.timeline.viewBox.h = cropH;
  const bars = tabThumbBarPoints(anchors, offB, spanB, barRemap);""",
    "payload-timeline-h",
)

# -------------------------------------------------------------------- CSS
rep(
    """  --tl-cell-height: 4.875rem;
  height: var(--tl-cell-height, 4.875rem);""",
    """  --tl-cell-height: 4.875rem;
  /* 0.1005: высота — минимум; клетка тянется на высоту строки квадрата
     (align-items: stretch), чтобы низ аккорда стоял на уровне низа
     обрезанного таб-блока (макет владельца). Имя центрирует flex клетки. */
  height: auto;
  min-height: var(--tl-cell-height, 4.875rem);""",
    "css-cell-main",
)
rep(
    """    height: var(--tl-cell-height);""",
    """    height: auto;""",
    "css-cell-media",
    count=3,
)

# ------------------------------------------------------------------ version
rep("· ver 0.1004</span>", "· ver 0.1005</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1004';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1004';",
        "const CACHE_NAME = 'struchord-v1005';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1005 (timeline tab crop + stretch)")
