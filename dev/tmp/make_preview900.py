#!/usr/bin/env python3
# Схема «до / после» для отчёта по 0.900. Это НЕ скриншот браузера
# (chromium в песочнице не запускается): стан нарисован по геометрии,
# снятой с присланного скриншота окна редактора (726×882):
#   - шесть линий стана с шагом 44,5 px, цифры лада 35 px высотой;
#   - знак размера «4/4» — SMuFL-глифы Bravura; в 0.897 их ужимали до 62%
#     кегля, и на скриншоте они вышли 17–19 px, вдвое мельче цифр лада;
#   - «TAB» — тоже глиф Bravura; во второй системе он остался в полный кегль
#     (45×24 и 41×30), потому что проход брал только первую <svg>.
#
# ДО 0.900: мелкий «4/4» рядом с крупными цифрами + огромный «TAB» во второй
# системе. ПОСЛЕ 0.900: «TAB» нет совсем, «4/4» в рост цифр лада.
from PIL import Image, ImageDraw, ImageFont

F = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
f13 = ImageFont.truetype(F, 13)
fb13 = ImageFont.truetype(FB, 13)
fb15 = ImageFont.truetype(FB, 15)
fb22 = ImageFont.truetype(FB, 22)
fb34 = ImageFont.truetype(FB, 34)

BG = (246, 245, 242)
CARD = (255, 255, 255)
BORDER = (220, 218, 214)
INK = (32, 32, 30)
INK2 = (98, 96, 92)
LINE = (168, 166, 160)
BAD = (168, 62, 62)
GOOD = (36, 110, 66)
W = 1080


def staff(d, x0, y0, width=470, lines=6, step=14):
    for i in range(lines):
        y = y0 + i * step
        d.line([(x0, y), (x0 + width, y)], fill=LINE, width=1)


def panel(d, y0, title, bad, caption):
    d.text((24, y0), title, font=fb13, fill=BAD if bad else GOOD)
    top = y0 + 24
    d.rounded_rectangle([24, top, 24 + 520, top + 200], radius=10, fill=CARD, outline=BORDER)
    d.text((36, top + 8), "Такт 1 · Доля 1 и · 6-я струна · 1/8", font=f13, fill=INK2)
    staff(d, 40, top + 62, width=488)
    d.text((36, top + 176), caption, font=f13, fill=BAD if bad else GOOD)
    return top + 62


im = Image.new("RGB", (W, 620), BG)
d = ImageDraw.Draw(im)
d.text((24, 18), "0.900 · окно таб-вставки: цифры одного роста, «TAB» убран", font=fb15, fill=INK)
d.text((24, 44), "Схема по геометрии скриншота владельца 2026-12-02 (не снимок браузера)", font=f13, fill=INK2)

# ---- «до»: ключ TAB, мелкий 4/4, крупные цифры лада
y = panel(d, 78, "ДО 0.900", True,
          "мелкие «4/4» рядом с цифрами лада 35 px — они и «выбиваются»")
# ключ TAB в 62% кегля
d.text((92, y + 8), "T", font=fb13, fill=INK)
d.text((96, y + 24), "A", font=fb13, fill=INK)
d.text((90, y + 40), "B", font=fb13, fill=INK)
# знак размера в 62% — вдвое мельче цифр лада
d.text((132, y + 4), "4", font=fb13, fill=BAD)
d.text((132, y + 46), "4", font=fb13, fill=BAD)
# цифры лада 35 px
d.text((196, y - 14), "2", font=fb34, fill=INK)
d.text((300, y + 30), "0", font=fb34, fill=INK)
d.text((452, y - 14), "2", font=fb34, fill=INK)

# ---- «после»: ключа нет, 4/4 в рост цифр лада
y = panel(d, 320, "ПОСЛЕ 0.900", False,
          "«TAB» нет совсем, знак размера подогнан по замеру к высоте цифр лада")
d.text((132, y - 14), "4", font=fb34, fill=INK2)
d.text((132, y + 30), "4", font=fb34, fill=INK2)
d.text((196, y - 14), "2", font=fb34, fill=INK)
d.text((300, y + 30), "0", font=fb34, fill=INK)
d.text((452, y - 14), "2", font=fb34, fill=INK)

d.text((24, 556), "Во второй системе стана «TAB» был нарисован в полный кегль (45×24 и 41×30):", font=f13, fill=INK2)
d.text((24, 576), "проход по глифам брал только первую <svg>. В 0.900 ключ скрыт во всех системах.", font=f13, fill=INK2)

im.save("dev/tmp/preview900_light_before_after.png")
print("dev/tmp/preview900_light_before_after.png")
