#!/usr/bin/env python3
"""0.1009: откат сжатия ритм-полосы (0.1007) + фон свисающего таба.

По замечанию владельца на 0.1008: стрелки боя наезжают на аккордовые
ячейки (базовая линия ударов 0.1007 поднята под ячейки), таб пересекает
линию счёта (сжатая полоса подняла линию к табам). Макет владельца этого
не просил: ряд аккордов, стрелки и линейка остаются на прежних местах.

1. Полоса .tl-rhythm полностью возвращена к значениям 0.1002: высота
   5.125rem, линейка top 3.875rem, штрихи 3.375/3.625rem, тактовая черта
   3.875rem, счёт top 4.125rem, удары bottom 2.25rem (базовая линия
   2.875rem от верха полосы), столбики перебора 0.72em; медиа-высоты
   полосы 4.625/3.5/2.75rem как были. Песня без табов — пиксель в пиксель
   как в 0.1002.
2. Единственное отличие от 0.1002 — свисающий таб (0.1006/0.1008):
   высота ряда не меняется; свисающая часть таба теперь на фоне ячейки
   (.tab-insert--lenta в таб-ячейке: background var(--tl-cell-bg)) и
   лежит поверх полосы ритма (вставка z-index 1 в стэкинг-контексте
   ячейки z-index 1 против полосы без z-index). Подсветка такта и курсор
   подняты над непрозрачной вставкой (z-index 2 и 3). Низ таба выше
   линии счёта: линия на 4rem под низом ряда, свисание упирается в clip
   -6rem только при предельном зуме, обычный запас — ярус стрелок.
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


# ------------------------------------------------------- lane tier -> 0.1002
rep(
    """  /* 0.1007: ярусы сжаты под макет владельца — пунктир линейки идёт
     сразу под низом ленты (таб-блока), а не на 3.875rem ниже:
       0..12   удары стоят базовой линией 0.75rem от верха полосы;
               одиночная стрелка заходит в нижний паддинг ячейки
               сверху, как на макете, и пересекает её нижнюю кромку;
       16..24  штрихи линейки и сама линейка (top: 1.5rem);
       28..42  счёт долей.
     Высокие столбики перебора (3 цифры) при сжатом ярусе уменьшены
     шрифтом (0.55em), чтобы не доставать до имени аккорда. */
  height: 2.75rem;""",
    """  /* Три яруса, которые НЕ ПЕРЕСЕКАЮТСЯ по вертикали:
       0..46   удары (стрелки, цифры перебора, паузы),
       50..62  штрихи линейки и сама линейка,
       66..82  счёт долей.
     Раньше ярусы наезжали друг на друга: стрелки занимали 26..46, а
     штрихи начинались с 38 — замер показал перекрытие в 0.5rem, и на
     сильных долях штрих торчал из-под стрелки.
     0.1009: сжатие 0.1007 откачено — полоса снова как в 0.1002
     (стрелки не касаются ячеек; таб свисает в зону стрелок выше линии). */
  height: 5.125rem;""",
    "lane-height-revert",
)
rep(
    """  top: 1.5rem;
  height: 0.0625rem;""",
    """  top: 3.875rem;
  height: 0.0625rem;""",
    "lane-line-revert",
)
rep(
    """  top: 1rem;
  height: 0.5rem;""",
    """  top: 3.375rem;
  height: 0.5rem;""",
    "tick-beat-revert",
)
rep(
    """  top: 0;
  height: 1.5rem;""",
    """  top: 0;
  height: 3.875rem;""",
    "tick-bar-revert",
)
rep(
    """  top: 1.25rem;
  height: 0.25rem;""",
    """  top: 3.625rem;
  height: 0.25rem;""",
    "tick-sub-revert",
)
rep(
    """  top: 1.75rem;""",
    """  top: 4.125rem;""",
    "count-top-revert",
)
rep(
    """  /* 0.1007: удары стоят базовой линией в 0.75rem от верха полосы
     (ярус штрихов начинается с 1rem, тактовая черта проходит под ними).
     Привязка к НИЖНЕЙ кромке, а не к центру: у перебора столбик из
     нескольких цифр, и при центрировании ряд «дышал» бы по вертикали в
     зависимости от того, сколько струн в шаге. */
  bottom: 2rem;""",
    """  /* Удары живут в верхнем ярусе и стоят на общей базовой линии 2.875rem
     (ярус штрихов начинается с 3.375rem, тактовая черта проходит под ними).
     Привязка к НИЖНЕЙ кромке, а не к центру: у перебора столбик из
     нескольких цифр, и при центрировании ряд «дышал» бы по вертикали в
     зависимости от того, сколько струн в шаге. */
  bottom: 2.25rem;""",
    "hit-bottom-revert",
)
rep(
    """.tl-hit.pick.is-stack3 .strum-pick-num {
  font-size: 0.55em;
}""",
    """.tl-hit.pick.is-stack3 .strum-pick-num {
  font-size: 0.72em;
}""",
    "stack3-revert",
)

# ------------------------------------------------------------- media lanes
rep(
    """  .tl-hit {
    font-size: 1rem;
  }
  .tl-rhythm {
    height: 2.75rem;
  }""",
    """  .tl-hit {
    font-size: 1rem;
  }
  .tl-rhythm {
    height: 4.625rem;
  }""",
    "media-lane-4625-revert",
)
rep(
    """  .tl-cell-name {
    font-size: 1.3125rem;
  }
  .tl-rhythm {
    height: 2.75rem;
  }""",
    """  .tl-cell-name {
    font-size: 1.3125rem;
  }
  .tl-rhythm {
    height: 3.5rem;
  }""",
    "media-lane-35-revert",
)
rep(
    """  .tl-rhythm {
    height: 2.625rem;
  }
  .tl-ticks,""",
    """  .tl-rhythm {
    height: 2.75rem;
  }
  .tl-ticks,""",
    "media-lane-275-revert",
)

# ------------------------------------------- hanging tab background + layers
rep(
    """.tl-cell.tl-cell--tab.tl-tab-gp .tab-insert {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: auto;
  z-index: 1;
}""",
    """.tl-cell.tl-cell--tab.tl-tab-gp .tab-insert {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: auto;
  z-index: 1;
}
/* 0.1009: свисающая часть таба — на фоне ячейки и поверх полосы ритма:
   вставка непрозрачна цветом ячейки (внутри ячейки тот же цвет — шва
   нет), стэкинг ячейки (z-index 1) держит её над полосой без z-index.
   Полоса при этом как в 0.1002: таб свисает в зону стрелок и не доходит
   до линии счёта. */
.tl-cell.tl-tab-gp .tab-insert--lenta {
  background: var(--tl-cell-bg);
}""",
    "hang-bg",
)
rep(
    """.tl-tab-bar-highlight {
  z-index: 0;""",
    """.tl-tab-bar-highlight {
  /* 0.1009: над непрозрачной вставкой — подсветка поверх свисающего таба. */
  z-index: 2;""",
    "highlight-z",
)
rep(
    """.tl-tab-cursor {
  z-index: 2;""",
    """.tl-tab-cursor {
  z-index: 3;""",
    "cursor-z",
)

# ------------------------------------------------------------------ version
rep("· ver 0.1008</span>", "· ver 0.1009</span>", "html-ver")
HTML.write_text(html, encoding="utf-8")

sw = SW.read_text(encoding="utf-8")
assert sw.count("const CACHE_NAME = 'struchord-v1008';") == 1, "sw cache count"
SW.write_text(
    sw.replace(
        "const CACHE_NAME = 'struchord-v1008';",
        "const CACHE_NAME = 'struchord-v1009';",
        1,
    ),
    encoding="utf-8",
)

print("OK: patched STRUCHORD.html and sw.js to 0.1009 (lane reverted to 0.1002, hanging tab on cell bg)")
