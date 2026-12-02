#!/usr/bin/env python3
# Схема «до / после» для отчёта по 0.898. Это НЕ скриншот браузера
# (chromium в песочнице не запускается): рисунок собран по фактическим
# замерам теста dev/tests/b12-tab-cell-move-rhythm-0898.js — какой рисунок
# звучит у каждой ячейки ряда до правки и после неё.
#
# Сцена: ряд `C D_DU | G _UDU | F (—) | E DU_U`, в него вставлена таб-ячейка
# между C и G, затем таб-ячейку перетащили в конец этого же ряда.
#
# ДО 0.897: у G вместо своего `_U` звучит `DU`, на таб-ячейке висит чужое окно
# `_UDU` (окно уехавшей ячейки), у E осталось своё `DU`.
# ПОСЛЕ 0.898: у каждой ячейки свой рисунок, на таб-ячейке окна нет — играет
# фасад секции `DUDU`.
from PIL import Image, ImageDraw, ImageFont

F = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
f10 = ImageFont.truetype(F, 10)
f11 = ImageFont.truetype(F, 11)
f12 = ImageFont.truetype(F, 12)
f13 = ImageFont.truetype(F, 13)
fb13 = ImageFont.truetype(FB, 13)
fb14 = ImageFont.truetype(FB, 14)
fb15 = ImageFont.truetype(FB, 15)
fb17 = ImageFont.truetype(FB, 17)
fb22 = ImageFont.truetype(FB, 22)

THEMES = {
    "light": dict(
        bg=(246, 245, 242), card=(255, 255, 255), ink=(32, 32, 30), ink2=(98, 96, 92),
        line=(206, 203, 197), cell=(250, 249, 247), chip=(238, 236, 231),
        acc=(46, 112, 84), accbg=(232, 243, 236), acced=(178, 214, 192),
        bad=(168, 62, 62), badbg=(252, 236, 236), baded=(226, 190, 190),
        tab=(226, 232, 240), tabed=(186, 199, 217),
    ),
    "dark": dict(
        bg=(23, 24, 26), card=(31, 33, 36), ink=(232, 230, 225), ink2=(152, 150, 145),
        line=(58, 61, 65), cell=(38, 40, 44), chip=(48, 51, 56),
        acc=(126, 196, 158), accbg=(38, 60, 48), acced=(70, 108, 86),
        bad=(226, 138, 138), badbg=(62, 40, 40), baded=(108, 66, 66),
        tab=(44, 52, 64), tabed=(70, 88, 112),
    ),
}

# (подпись ячейки, что звучит, статус) — статус: ok / bad / tab / tabok
BEFORE = [
    ("C", "D_", "ok"),
    ("G", "DU", "bad"),          # потерял своё окно _U
    ("F", "DU", "ok"),
    ("E", "DU", "ok"),
    ("TAB", "_UDU", "bad"),      # чужое окно уехавшей ячейки
]
AFTER = [
    ("C", "D_", "ok"),
    ("G", "_U", "ok"),
    ("F", "DU", "ok"),
    ("E", "DU", "ok"),
    ("TAB", "— · DUDU", "tabok"),  # окна нет, играет фасад секции
]


def panel(d, T, x, y, w, title, title_color, rows, note):
    card_h = 232
    d.rounded_rectangle([x, y, x + w, y + card_h], 14, fill=T["card"], outline=T["line"])
    d.text((x + 22, y + 16), title, font=fb17, fill=title_color)
    d.text((x + 22, y + 42), "порядок ряда: C · G · F · E · таб-вставка", font=f11, fill=T["ink2"])

    cx, cy, cw, ch, gap = x + 22, y + 68, 132, 92, 14
    for i, (label, sound, status) in enumerate(rows):
        bx = cx + i * (cw + gap)
        if status == "bad":
            fill, edge, fg = T["badbg"], T["baded"], T["bad"]
        elif status == "tabok":
            fill, edge, fg = T["accbg"], T["acced"], T["acc"]
        elif label == "TAB":
            fill, edge, fg = T["tab"], T["tabed"], T["ink"]
        else:
            fill, edge, fg = T["cell"], T["line"], T["ink"]
        d.rounded_rectangle([bx, cy, bx + cw, cy + ch], 10, fill=fill, outline=edge, width=2)
        d.text((bx + 12, cy + 10), label, font=fb15, fill=fg if status != "ok" else T["ink"])
        d.text((bx + 12, cy + 36), sound, font=(fb14 if len(sound) > 5 else fb22),
               fill=fg if status != "ok" else T["ink"])
        mark = {"ok": "своё окно", "bad": "чужое / нет", "tabok": "окна нет"}[status]
        d.text((bx + 12, cy + 68), mark, font=f10, fill=fg if status != "ok" else T["ink2"])
    d.text((x + 22, y + 176), note, font=f12, fill=T["ink2"])
    return card_h


def legend(d, T, x, y):
    items = [
        (T["cell"], T["line"], "ячейка играет свой рисунок"),
        (T["badbg"], T["baded"], "рисунок потерян / чужой"),
        (T["accbg"], T["acced"], "на таб-ячейке окна нет — фасад секции"),
    ]
    for i, (fill, edge, text) in enumerate(items):
        bx = x + i * 300
        d.rounded_rectangle([bx, y, bx + 16, y + 16], 4, fill=fill, outline=edge, width=2)
        d.text((bx + 24, y + 2), text, font=f11, fill=T["ink2"])


def build(theme, path):
    T = THEMES[theme]
    W, H = 1120, 730
    img = Image.new("RGB", (W, H), T["bg"])
    d = ImageDraw.Draw(img)

    d.text((36, 28), "STRUCHORD 0.898 · перенос таб-вставки внутри ряда", font=fb22, fill=T["ink"])
    d.text((36, 60), "Схема по замерам теста, не скриншот браузера", font=f11, fill=T["ink2"])

    h1 = panel(d, T, 36, 92, W - 72, "ДО 0.897 — соседи теряют ритм", T["bad"], BEFORE,
               "Окна ритма лежат по номеру события. Перестановка внутри ряда номеров не переносила:\n"
               "у G вместо своего «_U» звучит «DU», на таб-ячейку попало окно уехавшей ячейки.")
    h2 = panel(d, T, 36, 92 + h1 + 24, W - 72, "ПОСЛЕ 0.898 — у каждой ячейки свой рисунок", T["acc"], AFTER,
               "Окна переезжают вместе с событиями: якорь сдвигается на столько же, на сколько съехала ячейка,\n"
               "а на таб-ячейке окна не остаётся — она снова играет фасад секции.")
    legend(d, T, 36, 92 + h1 + 24 + h2 + 24)
    img.save(path)
    print(path)


build("light", "dev/tmp/preview898_light_before_after.png")
build("dark", "dev/tmp/preview898_dark_before_after.png")
