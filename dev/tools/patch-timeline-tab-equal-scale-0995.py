#!/usr/bin/env python3
"""0.995: в Ленте (natural / feedEditor) компенсировать обрезаемую зону
offsetLeft точной перепечатью на width + offsetLeft, чтобы viewBoxWidth == width
и масштаб стана (1.26) совпадал у 1-тактовых ячеек и 4-тактовых блоков.
Редактор не затрагивается."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / "STRUCHORD.html"
SW = ROOT / "sw.js"

html = HTML.read_text(encoding="utf-8")

# Вставляем точную перепечать сразу после вычисления offsetLeft в tabThumbRenderPayload
old_block = """  if (!Number.isFinite(serviceRight)) serviceRight = 0;
  const svgWidth = parseFloat(svgEl.getAttribute('width')) || width;"""

new_block = """  // 0.995: для табов Ленты (feedEditor) после замера служебной зоны offsetLeft
  // перепечатываем на width + offsetLeft, чтобы после кадрирования viewBoxWidth
  // совпадал с шириной ячейки (масштаб 1:1 для 1-тактовых ячеек и блоков).
  if (natural && Number.isFinite(offsetLeft) && offsetLeft > 4) {
    const exactRenderW = Math.max(120, Math.round(width + offsetLeft));
    if (Math.abs(exactRenderW - renderWidth) > 4) {
      try {
        tabThumbEnsureApi(exactRenderW);
        const builtExact = tabAtBuildScore(alphaTab, { notes: spec.n, beats: spec.b }, { timeSig: spec.t },
          { tailPlaceholder: true, domain: tabInsertDomainFrom({ tabInstrument: spec.i, tabTuning: spec.g }) });
        tabThumbMarkOutFrets(alphaTab, builtExact);
        if (tabThumbHost) tabThumbHost.querySelectorAll('svg').forEach((el) => el.remove());
        await new Promise((resolve) => {
          tabThumbResolve = resolve;
          tabThumbApi.load(builtExact.score);
          setTimeout(() => {
            if (tabThumbResolve === resolve) {
              tabThumbResolve = null;
              resolve();
            }
          }, 8000);
        });
        const svgElExact = tabThumbBigSvg(tabThumbHost);
        if (svgElExact) {
          svgEl = svgElExact;
          built = builtExact;
          outList = built.gpOutFrets || [];
          tabThumbDropTailPlaceholders(svgEl, built);
          anchors = tabThumbBeatAnchors(built);
          offsetLeft = 0;
          serviceRight = Infinity;
          firstBeatX0 = 0;
          if (anchors.length) {
            let first = Infinity;
            for (const a of anchors) {
              if (a.x0 < first) first = a.x0;
              const onX = Number.isFinite(a.onX) ? a.onX : a.x0;
              if (Number.isFinite(onX) && onX < serviceRight) serviceRight = onX;
            }
            firstBeatX0 = Number.isFinite(first) ? first : 0;
            if (Number.isFinite(serviceRight) && serviceRight > 14) offsetLeft = serviceRight - 14;
            else if (Number.isFinite(first) && first > 8) offsetLeft = first - 6;
          }
        }
      } catch (_) {}
    }
  }
  if (!Number.isFinite(serviceRight)) serviceRight = 0;
  const svgWidth = parseFloat(svgEl.getAttribute('width')) || width;"""

assert html.count(old_block) == 1, f"old_block count={html.count(old_block)}"
html = html.replace(old_block, new_block, 1)

old_ver = "· ver 0.994</span>"
new_ver = "· ver 0.995</span>"
assert html.count(old_ver) == 1, f"old_ver count={html.count(old_ver)}"
html = html.replace(old_ver, new_ver, 1)

HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
old_sw = "const CACHE_NAME = 'struchord-v994';"
new_sw = "const CACHE_NAME = 'struchord-v995';"
assert sw.count(old_sw) == 1, f"old_sw count={sw.count(old_sw)}"
SW.write_text(sw.replace(old_sw, new_sw, 1), encoding="utf-8")

print("OK: patched STRUCHORD.html and sw.js to 0.995")
