#!/usr/bin/env python3
# 0.980 · B-137: точка прибавления — тоже длительность (20%).
#
# На снимке владельца у соло под станом осталась полностью чёрная
# точка пунктирной ноты на фоне приглушённого на 20% ритма: точка
# прибавления в пейлоаде alphaTab — текстовый SMuFL-глиф U+E1E7, и
# правило флагов (U+E240-U+E24F) её не захватывало. Расширяем правило:
# глиф U+E1E7 приглушается так же, как флаги. Больше ничего не меняется.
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


rep("""    // Флаги в редакторе (ShowWithBeams) — SMuFL-глифы U+E240–U+E24F.
    svgRoot.querySelectorAll('text').forEach((t) => {
      const code = (String(t.textContent || '').trim()).codePointAt(0);
      if (code >= 0xe240 && code <= 0xe24f) t.setAttribute('opacity', '0.2');
    });""",
    """    // Флаги (ShowWithBeams) — SMuFL-глифы U+E240–U+E24F; точка
    // прибавления пунктирной ноты — U+E1E7 (0.980: на снимке владельца
    // она оставалась полной чёрной кляксой на фоне приглушённого ритма).
    svgRoot.querySelectorAll('text').forEach((t) => {
      const code = (String(t.textContent || '').trim()).codePointAt(0);
      if ((code >= 0xe240 && code <= 0xe24f) || code === 0xe1e7) t.setAttribute('opacity', '0.2');
    });""",
    'dim-aug-dot')
rep("""<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.979</span>""",
    """<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.980</span>""",
    'version-html')

io.open(HTML_PATH, 'w', encoding='utf-8').write(src)
print('html written', len(src.encode('utf-8')))

sw = io.open(SW_PATH, encoding='utf-8').read()
assert sw.count("const CACHE_NAME = 'struchord-v979';") == 1, 'sw version occurrences'
sw = sw.replace("const CACHE_NAME = 'struchord-v979';", "const CACHE_NAME = 'struchord-v980';")
io.open(SW_PATH, 'w', encoding='utf-8').write(sw)
print('sw.js written')
