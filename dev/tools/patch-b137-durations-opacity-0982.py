#!/usr/bin/env python3
# 0.982 · B-137: непрозрачность длительностей 0.5 → 0.2 (указание владельца).
#
# Только значение opacity в tabThumbDimOneSvgDurations (стили rect,
# балки path, флаги/точка глифами) и комментарии. Якорь флагов/точек
# при зуме (0.981), детект и геометрия — без изменений.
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
    """// 0.978: приглушение длительностей SVG пейлоада alphaTab (opacity 0.2 с 0.982).""",
    'helper-comment')
rep("""      // 0.978: длительности приглушены (непрозрачность 50% с 0.981) у всех""",
    """      // 0.978: длительности приглушены (непрозрачность 20% с 0.982) у всех""",
    'thumbs-comment')
for name, old in [
    ('stems', "      g.el.setAttribute('opacity', '0.5');"),
    ('beams', "      p.setAttribute('opacity', '0.5');"),
    ('glyphs', "      if ((code >= 0xe240 && code <= 0xe24f) || code === 0xe1e7) t.setAttribute('opacity', '0.5');"),
]:
    rep(old, old.replace("'0.5'", "'0.2'"), 'opacity-' + name)

rep("""<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.981</span>""",
    """<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.982</span>""",
    'version-html')

io.open(HTML_PATH, 'w', encoding='utf-8').write(src)
print('html written', len(src.encode('utf-8')))

sw = io.open(SW_PATH, encoding='utf-8').read()
assert sw.count("const CACHE_NAME = 'struchord-v981';") == 1, 'sw version occurrences'
sw = sw.replace("const CACHE_NAME = 'struchord-v981';", "const CACHE_NAME = 'struchord-v982';")
io.open(SW_PATH, 'w', encoding='utf-8').write(sw)
print('sw.js written')
