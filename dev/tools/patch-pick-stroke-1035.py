#!/usr/bin/env python3
"""0.1035: направление медиатора (⊓/∨) вместо стрелы-разноса в GP5-экспорте.

Владелец: добавленные в 0.1031 стрелы через аккорд (screenshot 1) — это
Ctrl+D/Ctrl+U в Guitar Pro; нужны знаки медиатора над станом (screenshot 2),
которые в Guitar Pro ставятся Shift+D/Shift+U.

GP5 умеет оба: встроенный писатель уже поддерживает pickStroke — flags2
бит 0x02 + i8 (enum alphaTab: Down=2, Up=1). Билдер_gpExportBuildModelGP5
перестаёт писать stroke/strokeUp (flags1 0x40, стрелы через стан) и пишет
pickStroke из brush нот боя; сплиттер gpExportSplitModel снимает pickStroke
на продолжениях ноты через тактовую черту; подпись в отчёте экспорта
приведена к новому знаку. Версия: ver 0.1035 + struchord-v1035.
"""
HTML = 'STRUCHORD.html'
SW = 'sw.js'


def rep(text, old, new, label):
    c = text.count(old)
    assert c == 1, f'{label}: якорь найден {c} раз (нужен ровно 1)'
    return text.replace(old, new, 1)


def main():
    html = open(HTML, encoding='utf-8').read()
    sw = open(SW, encoding='utf-8').read()

    # --- A. Билдер: stroke/strokeUp -> pickStroke ---
    html = rep(html,
        "              // Направление боя (D/U): стрелка удара GP5 над аккордом. Байт —\n"
        "              // длительность разноса по шагу боя (2=32-я, 3=16-я, 4=8-я,\n"
        "              // 5=четверть, 6=половинная); писатель клампит в 1..6.\n"
        "              ...(note.brush === 'down' || note.brush === 'D' || note.brush === 'up' || note.brush === 'U' ? {\n"
        "                stroke: Number(note.dur) >= 2 ? 6 : Number(note.dur) >= 1 ? 5\n"
        "                  : Number(note.dur) >= 0.5 ? 4 : Number(note.dur) >= 0.25 ? 3 : 2,\n"
        "                strokeUp: note.brush === 'up' || note.brush === 'U',\n"
        "              } : {}),",
        "              // Направление медиатора (D/U боя): знак ⊓/∨ над станом — это\n"
        "              // Shift+D/Shift+U в Guitar Pro, не стрела-разнос (Ctrl+D/U,\n"
        "              // flags1 0x40). GP5: flags2 бит 0x02 + i8 pickStroke\n"
        "              // (enum alphaTab PickStroke: Down=2, Up=1).\n"
        "              ...(note.brush === 'down' || note.brush === 'D' || note.brush === 'up' || note.brush === 'U' ? {\n"
        "                pickStroke: (note.brush === 'up' || note.brush === 'U') ? 1 : 2,\n"
        "              } : {}),",
        'A builder pickStroke')

    # --- B. Сплиттер: знак медиатора только на первом фрагменте ---
    html = rep(html,
        "if (tail) { delete fragment.stroke; delete fragment.strokeUp; } // стрелка удара — только на первом фрагменте",
        "if (tail) { delete fragment.stroke; delete fragment.strokeUp; delete fragment.pickStroke; } // знак медиатора/стрела — только на первом фрагменте",
        'B splitter')

    # --- C. Подпись принятого эффекта в отчёте ---
    html = rep(html,
        "tremolo bar, стрелки удара боя)'",
        "tremolo bar, знаки медиатора ⊓/∨)'",
        'C report label')

    # --- D. Версии ---
    html = rep(html, 'ver 0.1034', 'ver 0.1035', 'D html ver')
    sw = rep(sw, 'struchord-v1034', 'struchord-v1035', 'D sw ver')

    assert 'pickStroke: (note.brush' in html
    assert 'stroke: Number(note.dur)' not in html
    assert 'ver 0.1034' not in html and 'struchord-v1034' not in sw

    open(HTML, 'w', encoding='utf-8').write(html)
    open(SW, 'w', encoding='utf-8').write(sw)
    print('OK: pickStroke вместо stroke; версия 0.1035')


if __name__ == '__main__':
    main()
