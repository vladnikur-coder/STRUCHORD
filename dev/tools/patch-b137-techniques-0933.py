#!/usr/bin/env python3
# 0.933 (B-137 п.2): техники у цифр — как в редакторе таб-вставки: над станом,
# с резервом воздуха в раскладке, дуги/слайды выше чернил цифр.
import pathlib, sys

fn = 'STRUCHORD.html'
p = pathlib.Path(fn)
s = p.read_text(encoding='utf-8')

def rep(old, new, label):
    global s
    n = s.count(old)
    if n != 1:
        print(f'FAIL {label}: anchor count={n}')
        sys.exit(1)
    s = s.replace(old, new)
    print(f'ok {label}')

# --- раскладка: нужен ли воздух над/под станом под техники ---
rep(
"  let font;\n"
"  let lineGap;\n"
"  let staffTop;\n"
"  let staffBottom;\n"
"  let rulerH = 0;",
"  // 0.933 (B-137 п.2): техникам крайних струн нужен воздух ВНЕ стана — как в\n"
"  // редакторе таб-вставки (фото владельца: bend/phrase над верхней линией).\n"
"  // Раньше слоты техник лежали между струнами и налазили на чернила цифр.\n"
"  let techAbove = false, techBelow = false;\n"
"  {\n"
"    const topString = strings - 1;\n"
"    groups.forEach((g) => g.digits.forEach((d) => {\n"
"      if (d.string === topString && (d.harmType || d.vibrato || d.accent || (Array.isArray(d.bend) && d.bend.length))) techAbove = true;\n"
"      if (d.string === 0 && d.pm) techBelow = true;\n"
"    }));\n"
"    if (typeof tabTechEdges === 'function') {\n"
"      try {\n"
"        (tabTechEdges(Array.isArray(notes) ? notes : []) || []).forEach((e) => {\n"
"          if (!e || e.key === 'slur' || !e.from) return;\n"
"          if (e.from.string === topString && (e.key === 'legato' || e.key === 'slide')) techAbove = true;\n"
"          if (e.from.string === 0 && e.key === 'tie') techBelow = true;\n"
"        });\n"
"      } catch (_) {}\n"
"    }\n"
"  }\n"
"  let font;\n"
"  let lineGap;\n"
"  let staffTop;\n"
"  let staffBottom;\n"
"  let rulerH = 0;",
'tech headroom flags')

# --- Лента: воздух сверху/снизу за счёт межструнного шага ---
rep(
"    const halfInk = (font * TAB_DIGITS_LENTA_INK) / 2;\n"
"    const avail = height - 2 * (halfInk + TAB_DIGITS_LENTA_AIR);",
"    const halfInk = (font * TAB_DIGITS_LENTA_INK) / 2;\n"
"    const techTopAir = techAbove ? font * 0.45 : 0;\n"
"    const techBotAir = techBelow ? font * 0.35 : 0;\n"
"    const avail = Math.max(3, height - 2 * (halfInk + TAB_DIGITS_LENTA_AIR) - techTopAir - techBotAir);",
'lenta tech air')

rep(
"    staffTop = TAB_DIGITS_LENTA_AIR + halfInk + topShift;",
"    staffTop = TAB_DIGITS_LENTA_AIR + halfInk + techTopAir + topShift;",
'lenta staffTop shift')

# --- Сетка: поля сверху/снизу вместо симметричного margin ---
rep(
"    const staffArea = Math.max(strings * 4, height - rulerH);\n"
"    const margin = font * 0.5 + 1;\n"
"    lineGap = Math.max(4, (staffArea - margin * 2) / Math.max(1, strings - 1));\n"
"    staffTop = margin + Math.max(0, (staffArea - margin * 2 - lineGap * (strings - 1)) / 2);",
"    const staffArea = Math.max(strings * 4, height - rulerH);\n"
"    const marginBase = font * 0.5 + 1;\n"
"    let marginTop = techAbove ? font * 1.0 + 2 : marginBase;\n"
"    let marginBot = techBelow ? font * 0.8 + 2 : marginBase;\n"
"    // 0.933: воздух техник не должен сплющивать стан — межструнный шаг не ниже ~0.52 кегля.\n"
"    const minGap = Math.max(6, font * 0.52);\n"
"    const extras = (marginTop - marginBase) + (marginBot - marginBase);\n"
"    const extrasRoom = Math.max(0, staffArea - minGap * Math.max(1, strings - 1) - marginBase * 2);\n"
"    if (extras > extrasRoom && extras > 0) {\n"
"      const k = extrasRoom / extras;\n"
"      marginTop = marginBase + (marginTop - marginBase) * k;\n"
"      marginBot = marginBase + (marginBot - marginBase) * k;\n"
"    }\n"
"    lineGap = Math.max(4, (staffArea - marginTop - marginBot) / Math.max(1, strings - 1));\n"
"    staffTop = marginTop + Math.max(0, (staffArea - marginTop - marginBot - lineGap * (strings - 1)) / 2);",
'grid tech margins')

# --- разметка: дуги h/p над станом для верхней струны, выше чернил — для остальных ---
rep(
"    const midX = (x1 + x2) / 2;\n"
"    if (link.kind === 'h' || link.kind === 'p') {\n"
"      parts.push(`<path class=\"tab-digits-tech-line\" d=\"M ${tabDigitsNum(x1)} ${tabDigitsNum(y - L.lineGap * 0.3)} Q ${tabDigitsNum(midX)} ${tabDigitsNum(y - L.lineGap * 0.92)} ${tabDigitsNum(x2)} ${tabDigitsNum(y - L.lineGap * 0.3)}\"></path>`);\n"
"      parts.push(`<text class=\"tab-digits-tech-text\" x=\"${tabDigitsNum(midX)}\" y=\"${tabDigitsNum(y - L.lineGap * 0.82)}\" font-size=\"${tabDigitsNum(Math.max(7.5, a.digit.font * 0.62))}\" text-anchor=\"middle\" dominant-baseline=\"central\">${link.kind}</text>`)",

"    const midX = (x1 + x2) / 2;\n"
"    const fnt = a.digit.font || L.font;\n"
"    const clearUp = Math.max(L.lineGap * 0.34, fnt * 0.62);\n"
"    const onTop = a.digit.string === L.strings - 1;\n"
"    if (link.kind === 'h' || link.kind === 'p') {\n"
"      // 0.933: дуга — над чернилами; на верхней струне — над самим станом.\n"
"      const baseY = onTop ? L.staffTop - fnt * 0.14 : y - clearUp;\n"
"      const peakY = baseY - Math.max(L.lineGap * 0.42, fnt * 0.42);\n"
"      parts.push(`<path class=\"tab-digits-tech-line\" d=\"M ${tabDigitsNum(x1)} ${tabDigitsNum(baseY)} Q ${tabDigitsNum(midX)} ${tabDigitsNum(peakY)} ${tabDigitsNum(x2)} ${tabDigitsNum(baseY)}\"></path>`);\n"
"      parts.push(`<text class=\"tab-digits-tech-text\" x=\"${tabDigitsNum(midX)}\" y=\"${tabDigitsNum(peakY - fnt * 0.1)}\" font-size=\"${tabDigitsNum(Math.max(7.5, fnt * 0.62))}\" text-anchor=\"middle\" dominant-baseline=\"central\">${link.kind}</text>`)",
'hp arc above staff')

rep(
"      parts.push(`<path class=\"tab-digits-tech-line\" d=\"M ${tabDigitsNum(x1)} ${tabDigitsNum(y + L.lineGap * 0.3)} Q ${tabDigitsNum(midX)} ${tabDigitsNum(y + L.lineGap * 0.92)} ${tabDigitsNum(x2)} ${tabDigitsNum(y + L.lineGap * 0.3)}\"></path>`);",
"      const tieBase = y + Math.max(L.lineGap * 0.3, fnt * 0.58);\n"
"      const tiePeak = tieBase + Math.max(L.lineGap * 0.5, fnt * 0.5);\n"
"      parts.push(`<path class=\"tab-digits-tech-line\" d=\"M ${tabDigitsNum(x1)} ${tabDigitsNum(tieBase)} Q ${tabDigitsNum(midX)} ${tabDigitsNum(tiePeak)} ${tabDigitsNum(x2)} ${tabDigitsNum(tieBase)}\"></path>`);",
'tie arc clearance')

rep(
"    } else if (link.kind === 'slide') {\n"
"      const up = b.digit.fret >= a.digit.fret;\n"
"      const dy = L.lineGap * 0.22;\n"
"      parts.push(`<line class=\"tab-digits-tech-line tab-digits-tech-slide\" x1=\"${tabDigitsNum(x1)}\" y1=\"${tabDigitsNum(y + (up ? dy : -dy))}\" x2=\"${tabDigitsNum(x2)}\" y2=\"${tabDigitsNum(y + (up ? -dy : dy))}\"></line>`);",
"    } else if (link.kind === 'slide') {\n"
"      // 0.933: слайд едет НАД цифрами, а не сквозь них.\n"
"      const up = b.digit.fret >= a.digit.fret;\n"
"      const dy = Math.max(L.lineGap * 0.22, fnt * 0.3);\n"
"      const baseY = y - clearUp;\n"
"      const y1 = up ? baseY : baseY - dy;\n"
"      const y2 = up ? baseY - dy : baseY;\n"
"      parts.push(`<line class=\"tab-digits-tech-line tab-digits-tech-slide\" x1=\"${tabDigitsNum(x1)}\" y1=\"${tabDigitsNum(y1)}\" x2=\"${tabDigitsNum(x2)}\" y2=\"${tabDigitsNum(y2)}\"></line>`);",
'slide above digits')

# --- слоты техник цифры: верхняя струна — над станом, прочие — выше чернил ---
rep(
"      const aboveY = () => y - gap * (0.58 + slot++ * 0.42);",
"      const aboveY = () => {\n"
"        const slotOff = slot++;\n"
"        // 0.933 (B-137 п.2): верхняя струна — техники над станом стеком вверх;\n"
"        // остальные — межструнный слот, но не ниже верха чернил своей цифры.\n"
"        if (d.string === L.strings - 1) return L.staffTop - d.font * (0.55 + slotOff * 0.48);\n"
"        return y - Math.max(gap * 0.58, d.font * 0.62) - slotOff * Math.max(gap * 0.42, d.font * 0.52);\n"
"      };",
'aboveY slots')

rep(
"        // 0.922: кривая бенда на верхней струне не должна уходить выше стана.",
"        // 0.933: бенд идёт в резервный воздух над станом (как в редакторе);\n"
"        // ограничитель — только верх холста.",
'bend comment')

rep(
"        const cy = Math.min(y + gap * 0.62, h - 2);",
"        const cy = Math.min(y + (d.string === 0 ? Math.max(gap * 0.62, d.font * 0.6) : gap * 0.62), h - 2);",
'pm bottom clearance')

rep(
"        if (d.slide === 'in-below') { sx1 = x - hw - 5; sy1 = y + gap * 0.34; sx2 = x - hw - 1.5; sy2 = y - gap * 0.05; }\n"
"        else if (d.slide === 'in-above') { sx1 = x - hw - 5; sy1 = y - gap * 0.34; sx2 = x - hw - 1.5; sy2 = y + gap * 0.05; }\n"
"        else if (d.slide === 'out-up') { sx1 = x + hw + 1.5; sy1 = y + gap * 0.05; sx2 = x + hw + 5; sy2 = y - gap * 0.34; }\n"
"        else if (d.slide === 'out-down') { sx1 = x + hw + 1.5; sy1 = y - gap * 0.05; sx2 = x + hw + 5; sy2 = y + gap * 0.34; }",
"        const sd = Math.max(gap * 0.34, d.font * 0.32);\n"
"        if (d.slide === 'in-below') { sx1 = x - hw - 5; sy1 = y + sd; sx2 = x - hw - 1.5; sy2 = y - d.font * 0.06; }\n"
"        else if (d.slide === 'in-above') { sx1 = x - hw - 5; sy1 = y - sd; sx2 = x - hw - 1.5; sy2 = y + d.font * 0.06; }\n"
"        else if (d.slide === 'out-up') { sx1 = x + hw + 1.5; sy1 = y + d.font * 0.06; sx2 = x + hw + 5; sy2 = y - sd; }\n"
"        else if (d.slide === 'out-down') { sx1 = x + hw + 1.5; sy1 = y - d.font * 0.06; sx2 = x + hw + 5; sy2 = y + sd; }",
'slide ticks clearance')

# --- версия ---
assert s.count('· ver 0.932') == 1, 'ver marker anchor'
s = s.replace('· ver 0.932', '· ver 0.933')
print('ok version marker -> 0.933')
p.write_text(s, encoding='utf-8')

sw = pathlib.Path('sw.js')
t = sw.read_text(encoding='utf-8')
assert t.count('struchord-v932') == 1, 'sw cache anchor'
sw.write_text(t.replace('struchord-v932', 'struchord-v933'), encoding='utf-8')
print('ok sw.js cache -> v933')
print('PATCH 0.933 APPLIED')
