#!/usr/bin/env python3
# Схема «до / после» для отчёта по 0.897. Это НЕ скриншот браузера
# (chromium в песочнице нет): рисунок собран по замерам владельца и по CSS
# 0.897. Он показывает состав полос окна, место статуса, высоту стана и размер
# ключа TAB — то, что менялось.
from PIL import Image, ImageDraw, ImageFont

F = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
f10 = ImageFont.truetype(F, 10)
f11 = ImageFont.truetype(F, 11)
f12 = ImageFont.truetype(F, 12)
f13 = ImageFont.truetype(F, 13)
f14 = ImageFont.truetype(F, 14)
fb14 = ImageFont.truetype(FB, 14)
fb16 = ImageFont.truetype(FB, 16)
fb20 = ImageFont.truetype(FB, 20)

BG = (246, 245, 242)
CARD = (255, 255, 255)
INK = (32, 32, 30)
INK2 = (98, 96, 92)
LINE = (206, 203, 197)
ACC = (46, 112, 84)
DANGER = (168, 62, 62)
FILL = (238, 236, 231)
REDBG = (252, 236, 236)
REDED = (226, 190, 190)

PANEL_W, PANEL_H = 700, 830
W, H = 1500, 1370
img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img)


def window(x, y, w, h, title, color=INK):
    d.rounded_rectangle([x, y, x + w, y + h], 12, fill=CARD, outline=LINE)
    d.text((x + 18, y + 14), title, font=fb16, fill=color)


def block(x, y, w, h, label, fill=FILL, outline=LINE, fg=INK2, font=f10):
    d.rounded_rectangle([x, y, x + w, y + h], 7, fill=fill, outline=outline)
    d.text((x + 8, y + max(2, (h - font.size) / 2 - 1)), label, font=font, fill=fg)


def staff(x, y, w, h, digit_px, clef_px, bars=1, lines=1, cut_second=False, hint=False):
    """Стан: линии струн, ключ TAB, размер и цифры лада."""
    d.rounded_rectangle([x, y, x + w, y + h], 8, fill=(252, 251, 249), outline=LINE)
    row_gap = max(7, digit_px * 1.15)
    line_h = row_gap * 5
    fd = ImageFont.truetype(FB, int(digit_px))
    fc = ImageFont.truetype(FB, int(clef_px * 0.8))
    fm = ImageFont.truetype(FB, int(digit_px * 0.85))
    meter_x = x + 16 + clef_px * 1.55
    clef_w = clef_px * 1.55 + digit_px * 2.4
    start = x + 14 + clef_w
    span = (x + w - 22 - start) / max(1, 4 * bars)
    for li in range(lines):
        top = y + 16 + li * (line_h + 16)
        draw_lines = 6
        if cut_second and li == 1:
            draw_lines = 3  # нижняя строка уходит за край стана
        for i in range(draw_lines):
            ly = top + i * row_gap
            d.line([x + 10, ly, x + w - 10, ly], fill=(196, 193, 186))
        d.text((x + 16, top + line_h / 2), "TAB", font=fc, fill=INK, anchor="lm")
        d.text((meter_x, top + row_gap * 0.6), "4", font=fm, fill=INK, anchor="lm")
        d.text((meter_x, top + row_gap * 3.6), "4", font=fm, fill=INK, anchor="lm")
        for b in range(4 * bars):
            dx = start + b * span + span * 0.5
            d.text((dx, top + line_h / 2), str((b * 3) % 9), font=fd, fill=INK, anchor="mm")
        for k in range(1, bars):
            bx = start + k * 4 * span
            d.line([bx, top - row_gap * 0.4, bx, top + line_h + row_gap * 0.4], fill=INK2)
    if cut_second:
        for i in range(5):
            a = 250 - i * 6
            d.line([x + 10, y + h - 8 - i, x + w - 10, y + h - 8 - i], fill=(a, a - 2, a - 4))
        d.text((x + w / 2 - 62, y + h - 22), "второй такт обрезан", font=fb14, fill=DANGER)
    if hint:
        for i in range(7):
            a = 250 - i * 7
            d.line([x + 10, y + h - 8 - i, x + w - 10, y + h - 8 - i], fill=(a, a - 2, a - 4))
        d.rounded_rectangle([x + w / 2 - 74, y + h - 26, x + w / 2 + 74, y + h - 10], 8,
                            fill=(255, 255, 255), outline=LINE)
        d.text((x + w / 2 - 64, y + h - 24), "ниже ещё такты ↓", font=f11, fill=INK2)


# ===================== ДО =====================
LX, LY = 30, 60
window(LX, LY, PANEL_W, PANEL_H, "ДО 0.896 · «Кукла Колдуна», 1280×900, «Авто»", DANGER)
x, y, w = LX + 18, LY + 50, PANEL_W - 36
block(x, y, 180, 28, "Длина: 2 такта ▾")
block(x + 190, y, 170, 28, "Позиция: 1 ▾")
d.text((x + 378, y + 5), "≈55 px пустой полосы →", font=f11, fill=DANGER)
y += 36
block(x, y, w, 64, "слот статуса 2rem — пустой, но место занято всегда",
      fill=REDBG, outline=REDED, fg=DANGER, font=f11)
y += 70
d.rounded_rectangle([x, y, x + w, y + 392], 10, fill=(250, 249, 246), outline=LINE)
d.text((x + 10, y + 8), "такт 1, доля 1 · струна 6 · 1/4", font=f12, fill=INK2)
for i, lab in enumerate(["−", "Авто", "+"]):
    block(x + w - 98 + i * 31, y + 6, 29, 21, lab, fill=(255, 255, 255), fg=INK, font=f11)
staff(x + 8, y + 32, w - 16, 350, 23.8, 61, bars=1, lines=2, cut_second=True)
d.text((x + 10, y + 396), "стан 342 px · цифры 23.8 px · ключ 61 px", font=f11, fill=DANGER)
d.text((x + 10, y + 412), "один такт на строку, второй обрезан, индикатора прокрутки нет",
       font=f11, fill=DANGER)
y += 436
block(x, y, 190, 32, "Длительности ▾")
block(x + 198, y, 150, 32, "Правка ▾")
block(x + 356, y, 160, 32, "Навигация ▾")
y += 42
block(x, y, w, 32, "Приёмы — отдельная строка-карточка ради нескольких кнопок",
      fill=REDBG, outline=REDED, fg=DANGER, font=f11)
y += 42
block(x, y, w, 28, "Лады 0 1 2 3 4 5 6 7 8 9")
y += 36
d.text((x, y + 4), "Отмена    В партию    Из партии    Применить", font=f12, fill=INK2)
d.text((LX + 18, LY + PANEL_H - 26), "При «+»/«−» высота стана прыгала 342 ↔ 288 px", font=fb14, fill=DANGER)

# ===================== ПОСЛЕ =====================
RX = 770
window(RX, LY, PANEL_W, PANEL_H, "ПОСЛЕ 0.897 · то же окно, тот же экран", ACC)
x, y, w = RX + 18, LY + 50, PANEL_W - 36
block(x, y, 180, 28, "Длина: 2 такта ▾")
block(x + 190, y, 170, 28, "Позиция: 1 ▾")
d.text((x + 378, y + 5), "полосы нет — место стану", font=f11, fill=ACC)
y += 34
d.rounded_rectangle([x, y, x + w, y + 420], 10, fill=(250, 249, 246), outline=LINE)
d.text((x + 10, y + 8), "Такт 1 · Доля 1 · 6-я струна · 1/4", font=f12, fill=INK2)
block(x + 226, y + 6, 266, 21, "Такт 2: 2 из 4 — не заполнен  [Заполнить паузами]",
      fill=(255, 255, 255), fg=INK2, font=f10)
for i, lab in enumerate(["−", "Авто", "+"]):
    block(x + w - 98 + i * 31, y + 6, 29, 21, lab, fill=(255, 255, 255), fg=INK, font=f11)
staff(x + 8, y + 32, w - 16, 350, 21, 34, bars=2, lines=1)
d.text((x + 10, y + 396), "стан те же 342 px · цифры 21 px (не мельче 16) · ключ ≈1.6 высоты цифры",
       font=f11, fill=ACC)
d.text((x + 10, y + 412), "«Авто» само выбрало шаг 1.5 — оба такта в строке, прокрутки нет",
       font=f11, fill=ACC)
y += 464
block(x, y, 168, 32, "Длительности ▾")
block(x + 176, y, 128, 32, "Правка ▾")
block(x + 312, y, 132, 32, "Навигация ▾")
block(x + 452, y, 192, 32, "Приёмы ▾ лига · PM · флажолет", fill=(255, 255, 255),
      fg=INK2, font=f10)
d.text((x, y + 38), "одна полоса: «Приёмы» свёрнуты, справа видно, что внутри", font=f11, fill=ACC)
y += 64
block(x, y, w, 28, "Лады 0 1 2 3 4 5 6 7 8 9")
y += 36
d.text((x, y + 4), "Отмена    В партию    Из партии    Применить", font=f12, fill=INK2)
d.text((RX + 18, LY + PANEL_H - 26), "Высота стана одна и та же: flex-basis 0", font=fb14, fill=ACC)

# пример индикатора прокрутки (8 тактов)
sy = LY + PANEL_H + 24
d.rounded_rectangle([30, sy, 30 + PANEL_W, sy + 150], 12, fill=CARD, outline=LINE)
d.text((48, sy + 12), "8 тактов: не влезло и на читаемом минимуме → прокрутка с индикатором", font=fb14, fill=INK)
staff(38, sy + 40, PANEL_W - 16, 100, 16, 26, bars=1, lines=1, hint=True)

# ===================== список =====================
y0 = sy + 176
d.text((30, y0), "Что изменилось в окне (схема по замерам владельца и по CSS 0.897)", font=fb20, fill=INK)
items = [
    ("1. «Авто» — самый крупный шаг, при котором вставка влезает целиком; ниже 16 px цифры не опускаются, пока стан выше 250 px.", False),
    ("2. Не влезло и на читаемом минимуме (8 тактов) — масштаб по ширине одного такта и индикатор прокрутки: тень + «ниже ещё такты ↓».", False),
    ("3. Высота стана фиксирована (flex: 1 1 0): «+», «−», «Авто» и число тактов её не двигают, лишнее прокручивается внутри.", False),
    ("4. Статус «не заполнен» и «Заполнить паузами» — в шапке стана, с «Такт · Доля · Струна · Длительность»; резерв 24 px, полоса 2rem убрана.", False),
    ("5. «Приёмы» — секция общей полосы рядом с «Правка»/«Навигация»; у каждой свёрнутой секции видно, что внутри.", False),
    ("6. Цвета цифр, линий и номеров тактов — из палитры Ленты; ключ TAB и размер — 62% кегля; плашка курсора скруглена на 30% высоты.", False),
    ("НЕ проверено: настоящие скриншоты и px-замеры после правки (chromium в песочнице нет) — только CSS-инварианты и правила подбора в jsdom.", True),
]
for i, (t, warn) in enumerate(items):
    d.text((30, y0 + 34 + i * 24), t, font=fb14 if warn else f13, fill=DANGER if warn else INK)

img.save("dev/tmp/preview897_light_before_after.png")
print("saved dev/tmp/preview897_light_before_after.png")
