#!/usr/bin/env python3
# Схема «до / после» для отчёта по 0.899. Это НЕ скриншот браузера
# (chromium в песочнице не запускается): стан нарисован по геометрии, которую
# считает сам редактор (`tabDigitsLayout`, раскладка блока 1100×96, 6 струн),
# а ноты взяты из присланной песни «Звери — Дожди-Пистолеты» (интро, 4 такта).
#
# ДО 0.899: кегль аккорда поджимался «под один промежуток между струнами» —
# первый удар интро (лад 3 на струне B и лад 0 на струне D, через струну)
# рисовался вдвое мельче: 9,74 px против 17,09 px у одиночных нот.
# ПОСЛЕ 0.899: кегль считается по фактическому зазору между струнами аккорда,
# и весь стан читается одним размером.
from PIL import Image, ImageDraw, ImageFont

F = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
f11 = ImageFont.truetype(F, 11)
f12 = ImageFont.truetype(F, 12)
fb13 = ImageFont.truetype(FB, 13)
fb15 = ImageFont.truetype(FB, 15)
fb20 = ImageFont.truetype(FB, 20)
fb22 = ImageFont.truetype(FB, 22)

# Ноты интро «Дожди-Пистолеты»: (доля, струна 0=низкая, лад)
NOTES = [
    (0, 4, 3), (0, 2, 0), (0.5, 3, 2), (1, 4, 3), (1.5, 4, 1), (1.75, 4, 3),
    (2.5, 3, 2), (3, 4, 3), (3.5, 4, 1),
    (4, 2, 3), (4.5, 3, 2), (5, 4, 1), (5.5, 4, 0), (5.75, 4, 1),
    (6.5, 3, 2), (7, 4, 3), (7.5, 4, 1),
    (8, 1, 0), (8.5, 2, 2), (9, 4, 1), (9.5, 4, 0), (9.75, 4, 1),
    (10.5, 3, 2), (11, 4, 1), (11.5, 4, 0),
    (12, 0, 3), (12.5, 2, 0), (13, 4, 0), (13.5, 3, 2), (13.75, 4, 0),
    (14.5, 4, 1),
]
BEATS = 16
BAR = 4

THEMES = {
    "light": dict(bg=(246, 245, 242), card=(255, 255, 255), ink=(32, 32, 30), ink2=(98, 96, 92),
                  line=(168, 166, 160), bar=(206, 203, 197), ruler=(140, 137, 132),
                  bad=(168, 62, 62), badbg=(252, 236, 236), bade=(226, 190, 190),
                  acc=(46, 112, 84), accbg=(232, 243, 236), acced=(178, 214, 192)),
    "dark": dict(bg=(23, 24, 26), card=(31, 33, 36), ink=(232, 230, 225), ink2=(152, 150, 145),
                 line=(116, 120, 126), bar=(74, 78, 84), ruler=(150, 148, 143),
                 bad=(226, 138, 138), badbg=(62, 40, 40), bade=(108, 66, 66),
                 acc=(126, 196, 158), accbg=(38, 60, 48), acced=(70, 108, 86)),
}

# Геометрия из tabDigitsLayout (layout 'block', 1100×96, 6 струн).
STAFF_W, STAFF_H = 1100, 96
PAD_X = 8
FONT = 17.088
FONT_CHORD_BEFORE = round(FONT * (10.5824 * 0.92) / FONT, 3)  # 0.92 промежутка — прежнее правило
MARGIN = FONT * 0.5 + 1
RULER_H = max(12, min(18, STAFF_H * 0.25))
STAFF_AREA = max(6 * 4, STAFF_H - RULER_H)
LINE_GAP = max(4, (STAFF_AREA - MARGIN * 2) / 5)
STAFF_TOP = MARGIN + max(0, (STAFF_AREA - MARGIN * 2 - LINE_GAP * 5) / 2)


def draw_staff(d, T, x, y, S, chord_font, chord_bad):
    w, h = STAFF_W * S, STAFF_H * S
    d.rounded_rectangle([x, y, x + w, y + h], 6, fill=T["card"], outline=T["line"])
    y0 = y + STAFF_TOP * S
    gap = LINE_GAP * S
    # линии струн
    for i in range(6):
        ly = y0 + i * gap
        d.line([x + 0.75 * S, ly, x + w - 0.75 * S, ly], fill=T["line"], width=1)
    # тактовые черты
    for b in range(1, BAR):
        bx = x + (PAD_X + (b * BEAT_PX())) * S
        d.line([bx, y0, bx, y0 + 5 * gap], fill=T["bar"], width=1)
    # цифры
    for (start, string, fret) in NOTES:
        is_chord = (start == 0 and string in (4, 2))
        size = chord_font if is_chord else FONT
        px = x + (PAD_X + (start / BEATS) * (STAFF_W - 2 * PAD_X)) * S
        py = y0 + (5 - string) * gap
        f = ImageFont.truetype(FB, max(6, int(size * S)))
        txt = str(fret)
        bb = d.textbbox((0, 0), txt, font=f)
        tw, th = bb[2] - bb[0], bb[3] - bb[1]
        # подложка под цифрой — как у стана
        hw = max(6 * S, tw + 4 * S)
        d.rounded_rectangle([px - hw / 2, py - th / 2 - 1.5 * S, px + hw / 2, py + th / 2 + 1.5 * S],
                            2, fill=T["card"])
        d.text((px - tw / 2 - bb[0], py - th / 2 - bb[1]), txt, font=f, fill=T["ink"])
        if is_chord and chord_bad:
            d.rounded_rectangle([px - hw / 2 - 2, py - th / 2 - 4, px + hw / 2 + 2, py + th / 2 + 4],
                                3, outline=T["bade"], width=2)
    # линейка счёта: «1 и 2 и та 3 и 4 и» по восьмым
    labels = [(0, "1", True), (0.5, "и", False), (1, "2", True), (1.5, "и", False),
              (2, "3", True), (2.5, "и", False), (3, "4", True), (3.5, "и", False)]
    f_label = ImageFont.truetype(FB, max(6, int(11 * S)))
    f_label_big = ImageFont.truetype(FB, max(6, int(12.5 * S)))
    base = y + min(STAFF_H - 4, STAFF_AREA + (STAFF_H - STAFF_AREA) * 0.74) * S
    for b in range(BAR):
        for (off, text, is_beat) in labels:
            px = x + (PAD_X + ((b * BAR + off) / BEATS) * (STAFF_W - 2 * PAD_X)) * S
            f = f_label_big if is_beat else f_label
            bb = d.textbbox((0, 0), text, font=f)
            d.text((px - (bb[2] - bb[0]) / 2 - bb[0], base - (bb[3] - bb[1])), text, font=f,
                   fill=T["ink"] if is_beat else T["ruler"])


def BEAT_PX():
    return (STAFF_W - 2 * PAD_X) / BEATS


def build(theme, path):
    T = THEMES[theme]
    W, H = 1240, 640
    img = Image.new("RGB", (W, H), T["bg"])
    d = ImageDraw.Draw(img)
    S = 1.0

    d.text((36, 26), "STRUCHORD 0.899 · аккорд в цифровом стане", font=fb22, fill=T["ink"])
    d.text((36, 56), "«Звери — Дожди-Пистолеты», интро: лад 3 на струне B + лад 0 на струне D — ноты через струну",
           font=f11, fill=T["ink2"])

    # ДО
    d.rounded_rectangle([36, 92, W - 36, 92 + 232], 14, fill=T["badbg"], outline=T["bade"])
    d.text((58, 108), "ДО 0.899 — аккорд вдвое мельче", font=fb15, fill=T["bad"])
    d.text((58, 132), "кегль поджимался «под один промежуток между струнами», хотя цифры разнесены", font=f11, fill=T["ink2"])
    draw_staff(d, T, 58, 152, S, FONT_CHORD_BEFORE, True)
    d.text((58, 268), f"первый удар: {FONT_CHORD_BEFORE:.2f} px   ·   остальные ноты: {FONT:.2f} px", font=fb13, fill=T["bad"])

    # ПОСЛЕ
    d.rounded_rectangle([36, 344, W - 36, 344 + 232], 14, fill=T["accbg"], outline=T["acced"])
    d.text((58, 360), "ПОСЛЕ 0.899 — весь стан одним кеглем", font=fb15, fill=T["acc"])
    d.text((58, 384), "кегль считается по фактическому зазору между струнами аккорда", font=f11, fill=T["ink2"])
    draw_staff(d, T, 58, 404, S, FONT, False)
    d.text((58, 520), f"первый удар: {FONT:.2f} px   ·   соседние струны по-прежнему поджимаются (не налезают)", font=fb13, fill=T["acc"])

    d.text((36, 600), "Схема по геометрии tabDigitsLayout, не скриншот браузера", font=f12, fill=T["ink2"])
    img.save(path)
    print(path, img.size)


build("light", "dev/tmp/preview899_light_before_after.png")
build("dark", "dev/tmp/preview899_dark_before_after.png")
