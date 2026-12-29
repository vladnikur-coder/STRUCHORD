#!/usr/bin/env python3
"""0.1022: подсветка звучащих цифр табов работает и в Ленте (B-137 п.3, шаг 2).

Диагноз по повторной жалобе владельца «подсветки нет» после 0.1021
(проверено в живом Chromium): в сетке краска живая (класс ставится,
computed fill меняется на акцентный), а в Ленте видимая карточка класс
не получает никогда — выборка 0.1021 целилась только в карточку
редактора (.section-card), в Ленте краска уходила в скрытую карточку.
Плюс найден второй дефект 0.1021: alphaTab сливает лигу в одну цифру,
а нумерация групп считала связную ноту отдельной группой — после связки
в середине таба подсветка уезжала на соседнюю ноту.

Ремонт по R8 владельца (final=yes: сетка + Лента): цель выбирается по
режиму. В сетке — карточка редактора (прежний путь 0.1021). В Ленте —
видимая ячейка (.tl-cell, сначала активная tl-active — повторы идут
развёрнутыми ячейками): цифра находится по временной сетке точек
ячейки (_tabTimeline.points — её же использует курсор ленты 0.996+):
цель по старту ноты интерполируется из точек, берётся ближайшая группа
цифр на срезе полосы. Группы в обоих режимах считаются по стартам
звучащих нот без связных продолжений (perf-сегменты >0 не занимают
своей группы — на картинке их цифры нет). Сброс при смене события
пропускает цифры по ключу карточки (sec/square/ei), поэтому работает
и когда краска стоит на карточке ленты, а смена передаёт редакторскую.
Звук, печать alphaTab и модель не тронуты; на горячем пути только
classList.toggle по уже нарисованным <text>.

Версия парой: HTML «ver 0.1022» + sw.js struchord-v1022.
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


# 1) Комментарий над функцией: Лента теперь включена тем же механизмом.
rep(
    "// 0.1021 (B-137 п.3, ремонт по жалобе владельца «подсветка табов не\n"
    "// работает», R8 final=yes — только сетка): с 0.934 цифры рисует alphaTab,\n"
    "// старой разметки .tab-insert--digits в живом DOM нет — красим цифры\n"
    "// готовой картинки карточки (см. тело функции). Лента — следующим\n"
    "// шагом после отдельного «да» владельца, здесь не тронута.",
    "// 0.1021 (B-137 п.3, ремонт по жалобе владельца «подсветка табов не\n"
    "// работает», R8 final=yes — сначала сетка): с 0.934 цифры рисует alphaTab,\n"
    "// старой разметки .tab-insert--digits в живом DOM нет — красим цифры\n"
    "// готовой картинки карточки (см. тело функции).\n"
    "// 0.1022 (B-137 п.3, шаг 2 — Лента; повторная жалоба владельца «подсветки\n"
    "// нет» проверена в Chromium: в сетке краска живая, в Ленте видимая\n"
    "// карточка её не получала никогда): цель выбирается по режиму, в Ленте\n"
    "// цифра находится по точкам временной сетки ячейки (_tabTimeline).",
    "comment 0.1021",
)

# 2) Тело scheduleTabDigitHighlight.
NEW_FN = r"""function scheduleTabDigitHighlight(ctx, section, sq, eventIdx, isInline, perf, unit, evStart, notes) {
  // 0.1021: карточки с 0.934 рисует alphaTab, поэтому прежний селектор
  // .tab-insert--digits[data-tab-pos] ничего не находил. Теперь в момент ноты
  // находим цифры на готовой картинке. 0.1022: цель — по режиму (сетка —
  // .section-card, Лента — видимая .tl-cell по точкам _tabTimeline), а группы
  // считаем без связных продолжений: alphaTab лигу рисует одной цифрой, и
  // прежняя нумерация по всем стартам после связки уезжала на соседнюю ноту.
  if (!ctx || !section || !sq) return;
  if (typeof schedulePlaybackVisualAt !== 'function' || !Array.isArray(perf) || !perf.length) return;
  const ei = Number.isInteger(eventIdx) ? eventIdx : 0;
  const findCard = () => {
    const attrs = `[data-sec="${section.id}"][data-square="${sq.id}"][data-ei="${ei}"]`;
    if (typeof timelineMode !== 'undefined' && timelineMode) {
      // Сначала активная ячейка: повторы развёрнуты в несколько ячеек с теми
      // же ключами, красить надо ту, что играет сейчас.
      return document.querySelector(`.tl-cell.tl-active .tab-insert${attrs}`)
        || document.querySelector(`.tl-cell .tab-insert${attrs}`);
    }
    // Префикс .section-card — как у newWrapper в scheduleNextEvent: иначе при
    // переключении режимов первой могла оказаться скрытая карточка ленты.
    return document.querySelector(`.section-card .tab-insert${attrs}`);
  };
  const byStart = (onlySounding, skip) => {
    const map = new Map();
    const seen = new Set();
    const starts = [];
    (Array.isArray(notes) ? notes : []).forEach((n) => {
      if (!n) return;
      if (onlySounding && n.pause) return;
      if (skip && skip.has(n)) return;
      const st = Number(n.start);
      if (!Number.isFinite(st) || st < 0) return;
      const key = Math.round(st * 1e6);
      if (seen.has(key)) return;
      seen.add(key);
      starts.push([key, st]);
    });
    starts.sort((a, b) => a[1] - b[1]).forEach(([key], i) => map.set(key, i));
    return map;
  };
  // Связные продолжения (сегменты perf дальше первого) свою цифру на картинке
  // не занимают — их старты группу не получают; краска сегмента идёт в группу
  // исходной ноты события (она уже звучит, снятие — в конце слитой ноты).
  const tieDests = new Set();
  perf.forEach((ev) => {
    if (ev && Array.isArray(ev.segments)) {
      ev.segments.forEach((s, i) => { if (i > 0 && s && s.note) tieDests.add(s.note); });
    }
  });
  const clusterByStart = byStart(true, tieDests);
  const posByStart = byStart(false, null);
  const viewBoxOf = (card) => {
    const svg = card.querySelector('.tab-thumb svg');
    if (!svg || typeof svg.getAttribute !== 'function') return null;
    const parts = String(svg.getAttribute('viewBox') || '').trim().split(/\s+/).map(Number);
    return parts.length === 4 && parts.every(Number.isFinite)
      ? { x: parts[0], y: parts[1], w: parts[2], h: parts[3] } : null;
  };
  const groupsOf = (card) => {
    const texts = [];
    // 0.1022: центр из getCTM в срезе полосы отсчитывается от левого края среза,
    // а точки сетки Ленты (_tabTimeline.points) — в координатах всей полосы:
    // прибавляем viewBox.x среза, иначе ближайшая группа промахивается ровно
    // на сдвиг среза (замер в Chromium: центры 13.6/71.7 против точек 90/148).
    const vbX = (viewBoxOf(card) || {}).x || 0;
    card.querySelectorAll('.tab-thumb svg text').forEach((el) => {
      if (!tabThumbIsNoteText(el.textContent)) return;
      let cx = NaN;
      try {
        const box = el.getBBox && el.getBBox();
        if (box && box.width > 0) {
          const lx = box.x + box.width / 2;
          const ly = box.y + box.height / 2;
          let mtx = null;
          try { mtx = el.getCTM && el.getCTM(); } catch (_) {}
          if (mtx) cx = mtx.a * lx + mtx.c * ly + mtx.e + vbX;
          else if (typeof tabThumbSvgPlacementCx === 'function') cx = tabThumbSvgPlacementCx(el, lx);
          else cx = lx;
        }
      } catch (_) {}
      if (!Number.isFinite(cx)) {
        // Без метрик (например, скрытая карточка): x у alphaTab — левый край,
        // для группировки важна близость, поэтому центр оцениваем грубо.
        const x = parseFloat(el.getAttribute && el.getAttribute('x'));
        if (Number.isFinite(x)) cx = x + vbX + String(el.textContent || '').trim().length * 3;
      }
      if (Number.isFinite(cx)) texts.push({ el, cx });
    });
    texts.sort((a, b) => a.cx - b.cx);
    const groups = [];
    texts.forEach((t) => {
      const g = groups[groups.length - 1];
      // Цифры одной доли стоят одним центром (разброс — метрика шрифта, доли
      // единицы); соседняя доля заметно дальше даже в тесной клетке.
      if (g && t.cx - g.lastCx <= 4) { g.items.push(t.el); g.sumCx += t.cx; g.lastCx = t.cx; }
      else groups.push({ items: [t.el], sumCx: t.cx, lastCx: t.cx });
    });
    return groups.map((g) => ({ items: g.items, cx: g.sumCx / g.items.length }));
  };
  const xAtPoint = (points, t) => {
    const first = points[0];
    const last = points[points.length - 1];
    if (t <= first.start) return first.x;
    if (t >= last.start) return last.x;
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i], b = points[i + 1];
      if (t >= a.start && t <= b.start && b.start > a.start) {
        return a.x + (b.x - a.x) * ((t - a.start) / (b.start - a.start));
      }
    }
    return last.x;
  };
  const paint = (cluster, legacyPos, perfStart, on, offAt, retried) => {
    if (cluster == null && legacyPos == null) return;
    const card = findCard();
    if (!card || !card.isConnected) return;
    const groups = groupsOf(card);
    if (groups.length) {
      let els = null;
      const tlCell = card.closest && card.closest('.tl-cell');
      const meta = tlCell && tlCell._tabTimeline;
      if (meta && Array.isArray(meta.points) && meta.points.length && Number.isFinite(perfStart)) {
        // Лента: цель — ближайшая группа цифр к точке временной сетки ячейки
        // (те же точки, что ведут курсор ленты); чужие ячейки полосы отсекаются
        // самим расстоянием, порядковая нумерация среза не нужна.
        const tx = xAtPoint(meta.points, perfStart);
        let best = null, bd = Infinity;
        groups.forEach((g) => {
          const d = Math.abs(g.cx - tx);
          if (d < bd) { bd = d; best = g; }
        });
        if (best && bd <= 24) els = best.items;
      }
      if (!els) {
        let list = groups;
        if (tlCell) {
          const vb = viewBoxOf(card);
          if (vb) list = groups.filter((g) => g.cx >= vb.x - 2 && g.cx <= vb.x + vb.w + 2);
        }
        els = cluster == null ? null : (list[cluster] ? list[cluster].items : null);
      }
      if (els) els.forEach((el) => el.classList.toggle('is-sounding', on));
      return;
    }
    if (legacyPos != null) {
      const legacy = card.querySelectorAll(`.tab-digits-digit[data-tab-pos="${legacyPos}"]`);
      if (legacy.length) {
        legacy.forEach((el) => el.classList.toggle('is-sounding', on));
        return;
      }
    }
    // Картинка alphaTab ещё не напечатана (печать асинхронна): один повтор
    // внутри звучания этой ноты, чтобы первая группа не терялась.
    if (on && !retried) {
      const now = Number(ctx.currentTime);
      const retryAt = Math.min(now + 0.12, offAt - 0.005);
      if (Number.isFinite(now) && retryAt > now + 0.01) {
        schedulePlaybackVisualAt(ctx, retryAt, () => paint(cluster, legacyPos, perfStart, true, offAt, true));
      }
    }
  };
  perf.forEach((event) => {
    if (!event || !event.note) return;
    const offAt = evStart + (event.start + event.duration) * unit;
    const segs = Array.isArray(event.segments) && event.segments.length
      ? event.segments
      : [{ note: event.note, offset: 0 }];
    segs.forEach((seg, segIdx) => {
      const segKey = Math.round(Number(seg.note.start) * 1e6);
      const effStart = segIdx === 0 ? Number(seg.note.start) : Number(event.note.start);
      const cluster = clusterByStart.get(Math.round(effStart * 1e6));
      const legacyPos = posByStart.get(segKey);
      if (cluster == null && legacyPos == null) return;
      schedulePlaybackVisualAt(ctx, evStart + (event.start + (Number(seg.offset) || 0)) * unit, () => paint(cluster, legacyPos, effStart, true, offAt, false));
      schedulePlaybackVisualAt(ctx, offAt, () => paint(cluster, legacyPos, effStart, false, offAt, true));
    });
  });
}
"""
fn_start = "function scheduleTabDigitHighlight(ctx, section, sq, eventIdx, isInline, perf, unit, evStart, notes) {"
fn_end = "\nfunction playTabNotesAt("
assert html.count(fn_start) == 1 and html.count(fn_end) == 1, "scheduleTabDigitHighlight markers"
i0, i1 = html.index(fn_start), html.index(fn_end)
assert i0 < i1
html = html[:i0] + NEW_FN + html[i1:]

# 3) clearActiveHighlight: исключение по ключу карточки, а не только по узлу.
rep(
    "  document.querySelectorAll('.tab-thumb svg text.is-sounding, .tab-digits-digit.is-sounding').forEach((el) => {\n"
    "    if (exceptCard && exceptCard.contains && exceptCard.contains(el)) return;\n"
    "    el.classList.remove('is-sounding');\n"
    "  });",
    "  // 0.1022: исключение сравниваем и по ключу карточки (sec/square/ei): в Ленте\n"
    "  // краска стоит на карточке ленты, а смена события передаёт карточку редактора.\n"
    "  const exceptKey = exceptCard && exceptCard.dataset\n"
    "    ? [exceptCard.dataset.sec, exceptCard.dataset.square, exceptCard.dataset.ei] : null;\n"
    "  document.querySelectorAll('.tab-thumb svg text.is-sounding, .tab-digits-digit.is-sounding').forEach((el) => {\n"
    "    if (exceptCard && exceptCard.contains && exceptCard.contains(el)) return;\n"
    "    if (exceptKey) {\n"
    "      const owner = el.closest && el.closest('.tab-insert');\n"
    "      if (owner && owner.dataset.sec === exceptKey[0] && owner.dataset.square === exceptKey[1] && owner.dataset.ei === exceptKey[2]) return;\n"
    "    }\n"
    "    el.classList.remove('is-sounding');\n"
    "  });",
    "clearActiveHighlight key except",
)

# 4) Версия парой.
rep("· ver 0.1021</span>", "· ver 0.1022</span>", "html version")
assert sw.count("'struchord-v1021'") == 1, "sw cache count"
sw = sw.replace("'struchord-v1021'", "'struchord-v1022'", 1)

HTML.write_text(html, encoding="utf-8")
SW.write_text(sw, encoding="utf-8")
print("patch-tab-highlight-1022: OK", HTML.stat().st_size, SW.stat().st_size)
