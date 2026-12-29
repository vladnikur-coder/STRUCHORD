#!/usr/bin/env python3
"""0.1020: дуга лиги Ленты видна над ячейкой (таб-ячейка выше заголовка).

Диагноз по скриншоту владельца 16.47 (0.1019): стан встал в ряд
(верхняя линия y135, шаг 32.8 — сдвиг работает), но дуги «12—(12)» нет:
в зоне дуги тёмных пикселей выше цифр нет (только верхушки цифр
y117..124; пик дуги ожидался на y≈92). Причина — не clip (0.1019 его
разрешил вверх) и не viewBox (возвращён целиком), а слои:
.tl-section-head { position:relative; z-index:2; background: --tl-track-bg }
стоит ВЫШЕ ячеек (.tl-cell z-index:1). Дуга над верхом ячейки попадает
в полосу заголовка (тот же цвет подложки) и закрывается ею целиком;
внутри ячейки от дуги остаётся полоска у верхушек цифр — незаметна.
В макете владельца (16.20) дуга нарисована поверх полосы.

Фикс точечный: только таб-ячейкам Ленты z-index:3 (выше заголовка z2).
Аккордовые ячейки, сама полоса заголовка (z2, непрозрачная — шляпка
указателя по-прежнему под названием), черта квадрата (::before z2
против аккордовых) — без изменений. Подсветка/курсор внутри таб-ячейки
верх полосы не пересекают (top зажат в >=0, треугольник курсора у
верха ячейки top:0) — поверх заголовка рисуется только сама вставка
со станом и дугой. Цена: у стыков таб-клетка рисуется поверх черты
квадрата на её левых/правых 1-2px в строках стана (черта остаётся
видна между линиями и выше/ниже стана) — на макете стык всё равно
читается одной тёмной чертой.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / "STRUCHORD.html"
SW = ROOT / "sw.js"

html = HTML.read_text(encoding="utf-8")


def rep(old, new, label):
    global html
    n = html.count(old)
    assert n == 1, f"{label}: count={n}"
    html = html.replace(old, new, 1)


rep(
    """.tl-cell.tl-cell--tab.tl-tab-gp,
.tl-cell.tl-cell--tab.tl-tab-gp .tab-insert--lenta {
  clip-path: inset(-6rem 0 -6rem 0);
}""",
    """.tl-cell.tl-cell--tab.tl-tab-gp,
.tl-cell.tl-cell--tab.tl-tab-gp .tab-insert--lenta {
  clip-path: inset(-6rem 0 -6rem 0);
}
/* 0.1020: таб-ячейка — выше полосы заголовка секции (у неё z-index:2 и
   непрозрачный фон): дуга лиги над верхней струной рисуется в полосе
   заголовка (макет владельца 16.20), и с ячейкой на z-index:1 полоса
   закрывала дугу целиком (скриншот владельца 16.47: дуги нет, хотя
   сдвиг 0.1019 работает). Только таб-ячейкам: аккордовые, полоса
   (шляпка указателя по-прежнему под названием) и черта квадрата
   против них не меняются; подсветка/курсор полосу не пересекают
   (top>=0 в JS, треугольник курсора у верха ячейки). */
.tl-cell.tl-cell--tab.tl-tab-gp {
  z-index: 3;
}""",
    "tab-cell-z3",
)

rep("· ver 0.1019</span>", "· ver 0.1020</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1019';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1019';",
        "const CACHE_NAME = 'struchord-v1020';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1020 (timeline tab cells above section head)")
