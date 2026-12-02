#!/usr/bin/env python3
# Схема «до / после» для отчёта по 0.901. НЕ скриншот браузера:
# геометрия снята с присланного снимка окна таб-вставки (21:15): шесть линий
# стана с шагом 44,2 px, цифры лада 20 px, знак размера «4/4» — 8 px.
# ДО: крохотные «4/4» рядом с крупными цифрами лада.
# ПОСЛЕ: «4/4» доведён до высоты цифр лада, сами цифры лада не тронуты.
from PIL import Image, ImageDraw, ImageFont

F = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
f13 = ImageFont.truetype(F, 13)
fb13 = ImageFont.truetype(FB, 13)
fb15 = ImageFont.truetype(FB, 15)
fb9 = ImageFont.truetype(FB, 9)
fb22 = ImageFont.truetype(FB, 22)

BG = (246, 245, 242)
CARD = (255, 255, 255)
BORDER = (220, 218, 214)
INK = (32, 32, 30)
INK2 = (98, 96, 92)
LINE = (168, 166, 160)
BAD = (168, 62, 62)
GOOD = (36, 110, 66)


def staff(d, x0, y0, w=488, lines=6, step=14):
    for i in range(lines):
        d.line([(x0, y0 + i * step), (x0 + w, y0 + i * step)], fill=LINE, width=1)


def panel(d, y0, title, bad, caption):
    d.text((24, y0), title, font=fb13, fill=BAD if bad else GOOD)
    top = y0 + 24
    d.rounded_rectangle([24, top, 24 + 520, top + 205], radius=10, fill=CARD, outline=BORDER)
    d.text((36, top + 8), "Такт 1 · Доля 1 и · 6-я струна · 1/8", font=f13, fill=INK2)
    staff(d, 40, top + 62)
    d.text((36, top + 182), caption, font=f13, fill=BAD if bad else GOOD)
    return top + 62


im = Image.new("RGB", (1080, 630), BG)
d = ImageDraw.Draw(im)
d.text((24, 18), "0.901 · «4/4» в окне таб-вставки — в рост цифр лада", font=fb15, fill=INK)
d.text((24, 44), "Схема по геометрии снимка владельца 2026-12-02 21:15 (не снимок браузера)", font=f13, fill=INK2)

y = panel(d, 78, "ДО 0.901", True, "«4/4» нарисован цифрами 8 px — рядом с ладом 20 px это точки")
d.text((150, y + 2), "4", font=fb9, fill=BAD)
d.text((150, y + 44), "4", font=fb9, fill=BAD)
d.text((196, y - 14), "3", font=fb22, fill=INK)
d.text((196, y + 30), "0", font=fb22, fill=INK)
d.text((452, y - 14), "2", font=fb22, fill=INK)

y = panel(d, 330, "ПОСЛЕ 0.901", False, "«4/4» доведён до высоты цифр лада, сами цифры лада не тронуты")
d.text((150, y - 14), "4", font=fb22, fill=INK2)
d.text((150, y + 30), "4", font=fb22, fill=INK2)
d.text((196, y - 14), "3", font=fb22, fill=INK)
d.text((196, y + 30), "0", font=fb22, fill=INK)
d.text((452, y - 14), "2", font=fb22, fill=INK)

d.text((24, 592), "Служебной считается цифра мельче 70% кегля лада и левее первой ноты;", font=f13, fill=INK2)
im.save("dev/tmp/preview901_light_before_after.png")
print("dev/tmp/preview901_light_before_after.png")
