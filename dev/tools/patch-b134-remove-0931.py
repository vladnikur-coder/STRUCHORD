#!/usr/bin/env python3
"""B-134.5 (0.931): remove the stem splitter from the app.

Owner's decision: cut the splitter out of STRUCHORD.html for now and
refine it on the separate prototype files (dev/stem-prototype,
dev/stem-prototype2 — untouched by this patch, parallel pipeline and
its mock test stay there). Removes exactly what 0.927-0.930 added:
stems CSS, drawer markup (both branches), binding, the whole stems
JS module, the api.stems entry, and the COOP/COEP wrap in sw.js.
Result must be byte-identical to 0.926 except the version label.
Apply once to 0.930: python3 dev/tools/patch-b134-remove-0931.py
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
APP = ROOT / ('STR' + 'UCHORD.html')
SW = ROOT / 'sw.js'

CSS_END = '  @media (max-width: 560px) { .bt-stems-row { grid-template-columns: 68px 1fr 40px 30px 30px 38px; gap: .35rem; } }'

def main():
    s = APP.read_text(encoding='utf-8')
    if 'btStems' not in s:
        print('splitter already absent; aborting'); sys.exit(1)

    def sub(old, new, label):
        nonlocal s
        assert s.count(old) == 1, (label, s.count(old))
        s = s.replace(old, new)
        print('patch:', label)

    # CSS block added after .bt-row + .bt-row rule
    start = s.index('\n  .bt-stems-models {')
    end = s.index(CSS_END, start) + len(CSS_END) + 1  # + trailing newline
    s = s[:start] + s[end:]
    print('patch: stems css removed')

    # loaded-branch drawer markup
    sub("`</div></section>`\n      +btStemsMarkup()\n      +`<section class=\"bt-block\" aria-label=\"Точки синхронизации\">",
        "`</div></section>`\n      +`<section class=\"bt-block\" aria-label=\"Точки синхронизации\">",
        'loaded drawer markup')

    # empty-branch drawer markup + binding
    sub("'+btStemsMarkup();drawer.querySelector('[data-bt-action=\"load\"]').onclick=chooseFile;bindBtStems(drawer);syncMixerUi();return;",
        "';drawer.querySelector('[data-bt-action=\"load\"]').onclick=chooseFile;syncMixerUi();return;",
        'empty drawer markup')

    # renderDrawer binding
    sub("drawer.querySelector('[data-bt-action=\"preview\"]').onclick=toggleAudioPreview;bindBtStems(drawer);",
        "drawer.querySelector('[data-bt-action=\"preview\"]').onclick=toggleAudioPreview;",
        'renderDrawer bind')

    # whole stems JS module (from its leading newline to the api line)
    m0 = s.index('\n  // B-134 (0.927) / STRB134STEMS')
    m1 = s.index('  const api={limit:LIMIT, stems:{', m0)
    s = s[:m0] + '\n' + s[m1:]
    print('patch: stems js module removed')

    # api entry
    api_old = 'stems:{state:btStemsState, player:btStemPlayer, run:runBtStems, buildPlayer:btStemsBuildPlayer, encodeWav:btStemsEncodeWav, itemGain:btStemsItemGain, getTimings: () => btStemsTimings, refresh:renderDrawer}, '
    sub(api_old, '', 'api stems entry')

    sub('· ver 0.930', '· ver 0.931', 'version bump')
    assert 'btStems' not in s and 'STRB134STEMS' not in s and 'bt-stems' not in s, 'splitter remnants left in html'
    APP.write_text(s, encoding='utf-8')
    print('html applied; new size', len(s.encode('utf-8')))

    t = SW.read_text(encoding='utf-8')
    def sub_sw(old, new, label):
        nonlocal t
        assert t.count(old) == 1, (label, t.count(old))
        t = t.replace(old, new)
        print('sw patch:', label)
    h0 = t.index('function withIsolationHeaders(response) {')
    h1 = t.index("self.addEventListener('fetch', (event) => {", h0)
    t = t[:h0] + t[h1:]
    print('sw patch: isolation helper removed')
    sub_sw("""      const initial = cached || networkFetch;
      // B-134.2 (0.928): COOP/COEP документу — иначе нет SharedArrayBuffer
      // и ONNX-WASM идёт в один поток. credentialless не требует CORP от
      // внешних ресурсов (CDN ORT и шрифты отдаются с CORS), credentials
      // при этом не отправляются. Работает после перезагрузки страницы:
      // документ, зарегистрировавший SW, ещё не изолирован.
      if (event.request.mode === 'navigate') {
        return initial.then((response) => withIsolationHeaders(response));
      }
      return initial;""",
           '      return cached || networkFetch;',
           'navigate wrap removed')
    sub_sw("const CACHE_NAME = 'struchord-v930';", "const CACHE_NAME = 'struchord-v931';", 'cache name')
    assert 'withIsolationHeaders' not in t and 'credentialless' not in t
    SW.write_text(t, encoding='utf-8')
    print('sw applied')

if __name__ == '__main__':
    main()
