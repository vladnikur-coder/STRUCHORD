#!/usr/bin/env python3
# 0.979 · B-137: непрозрачность длительностей 50% -> 20% (указание владельца).
#
# Меняется только значение opacity в tabThumbDimOneSvgDurations
# (стили rect, балки path, флаги-глифы текстом) и комментарии.
# Детект, гейты (безусловный вызов в миниатюрах и в renderFinished
# редактора) и геометрия — без изменений.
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


rep("""// 0.978: приглушение длительностей SVG пейлоада alphaTab (opacity 0.5).""",
    """// 0.978: приглушение длительностей SVG пейлоада alphaTab (opacity 0.2 с 0.979).""",
    'helper-comment')
rep("""      g.el.setAttribute('opacity', '0.5');""",
    """      g.el.setAttribute('opacity', '0.2');""",
    'stems-opacity')
rep("""      p.setAttribute('opacity', '0.5');""",
    """      p.setAttribute('opacity', '0.2');""",
    'beams-opacity')
rep("""      if (code >= 0xe240 && code <= 0xe24f) t.setAttribute('opacity', '0.5');""",
    """      if (code >= 0xe240 && code <= 0xe24f) t.setAttribute('opacity', '0.2');""",
    'flags-opacity')
rep("""      // 0.978: длительности приглушены (непрозрачность 50%) у всех""",
    """      // 0.978: длительности приглушены (непрозрачность 20% с 0.979) у всех""",
    'thumbs-comment')
rep("""<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.978</span>""",
    """<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.979</span>""",
    'version-html')

io.open(HTML_PATH, 'w', encoding='utf-8').write(src)
print('html written', len(src.encode('utf-8')))

sw = io.open(SW_PATH, encoding='utf-8').read()
assert sw.count("const CACHE_NAME = 'struchord-v978';") == 1, 'sw version occurrences'
sw = sw.replace("const CACHE_NAME = 'struchord-v978';", "const CACHE_NAME = 'struchord-v979';")
io.open(SW_PATH, 'w', encoding='utf-8').write(sw)
print('sw.js written')
