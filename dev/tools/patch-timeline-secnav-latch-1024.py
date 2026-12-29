#!/usr/bin/env python3
"""0.1024: панель структуры Ленты (список секций) больше не защёлкивается.

Жалоба владельца по большом скриншоту 20.27 (29.12): «панель со
структурой в режиме ленты пропала» — в шапке Ленты слева пусто, хотя
на эталоне 21.21.34 (28.12) список секций на месте. Код списка никто
не удалял: `renderTimelineSectionNav` и CSS `.tl-secnav` байт-в-байт
как в 0.1004 (сверено), функции шапки между 0.1004 и 0.1023 не
менялись вовсе. Причина — защёлкивание `is-cramped`:

`updateTimelineSectionNavFit()` мерит `nav.getBoundingClientRect()`
и по ширине < 96 ставит `is-cramped` (display:none). Но скрытый
элемент при следующем замере даёт ширину 0 — toggle снова ставит
класс. Один раз сжавшись (узкое окно, зум браузера, замер до
раскладки), список уже никогда не показывался снова, до перезагрузки
страницы.

Фикс: перед замером снимать `is-cramped`, мерить настоящую ширину
(от переменных --tl-head-x/--tl-now-half, которые ставит
positionTimelinePanels до вызова), затем снова toggle. Панели
«Сейчас/Дальше» при этом не тронуты: на таб-ячейке на паузе они
пусты по прежнему замыслу (is-empty), список секций от них не зависит.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / "STRUCHORD.html"
SW = ROOT / "sw.js"

html = HTML.read_text(encoding="utf-8")
sw = SW.read_text(encoding="utf-8")


def rep(old, new, label):
    global html
    n = html.count(old)
    assert n == 1, f"{label}: count={n}"
    html = html.replace(old, new, 1)


rep(
    """  nav.classList.toggle('is-cramped', nav.getBoundingClientRect().width < 96);""",
    """  // 0.1024: мерить только видимый элемент. Скрытый через
  // display:none (is-cramped) nav даёт ширину 0, и toggle по такому
  // замеру защёлкивал список навсегда: стоило один раз сжаться
  // (узкое окно, зум браузера), как он уже никогда не показывался
  // снова (жалоба владельца 20.27: «панель со структурой в режиме
  // ленты пропала»). Снимаем класс, меряем настоящую ширину по
  // переменным --tl-head-x/--tl-now-half, возвращаем при нужде.
  nav.classList.remove('is-cramped');
  nav.classList.toggle('is-cramped', nav.getBoundingClientRect().width < 96);""",
    "secnav-fit-unlatch",
)

rep(
    ">· ver 0.1023</span>",
    ">· ver 0.1024</span>",
    "version-span",
)

assert sw.count("struchord-v1023") == 1, sw.count("struchord-v1023")
sw = sw.replace("struchord-v1023", "struchord-v1024", 1)

HTML.write_text(html, encoding="utf-8")
SW.write_text(sw, encoding="utf-8")
print("0.1024 patched")
