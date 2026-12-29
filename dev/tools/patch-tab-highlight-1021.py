#!/usr/bin/env python3
"""0.1021: ремонт подсветки звучащих цифр табов в сетке (B-137 п.3).

Диагноз по жалобе владельца «п3 подсветка табов во время воспроизведения
не работает» (приёмка 0.932): подсветка 0.923 красила цифры собственной
разметки (.tab-insert--digits > .tab-digits-digit[data-tab-pos]). В 0.934
карточки перевели на alphaTab («переведи ячейки и ленту на alphaTab») —
пластинка рисует цифры как обычные <text> готовой SVG-картинки, старого
класса карточки и меток data-tab-pos в живом DOM больше нет. Селектор
scheduleTabDigitHighlight потому молча не находил ничего ни в ячейках,
ни в блоках. Тест b12-tab-techniques при этом строил фейковую карточку
старого образца руками и оставался зелёным на мёртвом пути.

Ремонт по R8 владельца (final=yes, только сетка): таймеры, звук, группы
и лига из 0.923 не меняются; красим цифры alphaTab-картинки карточки
.tab-insert[data-sec][data-square][data-ei] в момент ноты. Группы —
порядковые по стартам не-пауз; на картинке цифры одной доли стоят одним
центром (центр считаем через getCTM — с последним transform/remap),
соседние доли заметно дальше; порядок групп слева направо = порядок
стартов. Пауза группу не занимает: на картинке у неё цифры нет.
Лента и окно редактора вставки не тронуты (Лента — следующим шагом
после «да» владельца). Геометрия/печать alphaTab не тронуты,
render()/innerHTML на горячем пути нет — только classList.toggle.

Страховка первого удара: смена события зовёт clearActiveHighlight с
новой карточкой-исключением — её цифры в этот же момент не гасятся
(иначе сброс мог выиграть у первой группы по порядку таймеров);
снятие по длительности делают свои paint-выкл, остановка гасит всё.
Если картинка alphaTab ещё не напечатана к ноте — один повтор краски
внутри звучания этой ноты.

Версия парой: HTML «ver 0.1021» + sw.js struchord-v1021.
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


# 1) CSS: звучащие цифры alphaTab-картинки. Только заливка, вес шрифта не
#    трогаем: у alphaTab x — левый край по своей метрике, bold сдвинул бы цифру.
rep(
    ".tab-digits-digit.is-sounding { fill: var(--color-accent); font-weight: 700; }",
    ".tab-digits-digit.is-sounding { fill: var(--color-accent); font-weight: 700; }\n"
    "/* 0.1021 (ремонт B-137 п.3): звучащие цифры alphaTab-картинки сетки —\n"
    "   класс ставит таймер scheduleTabDigitHighlight, стан не перерисовывается. */\n"
    ".tab-insert .tab-thumb svg text.is-sounding { fill: var(--color-accent); }",
    "css is-sounding alphatab",
)

# 2) Комментарий над scheduleTabDigitHighlight: старый текст описывал
#    разметку, которой с 0.934 нет в живом DOM.
rep(
    "// 0.923 (B-137 волна 2, шаг 3; решение владельца на R8): подсвечивать\n"
    "// звучащие цифры только сменой класса у уже нарисованных цифр — без\n"
    "// перерисовки стана и без innerHTML на горячем пути. Таймеры — те же, что у\n"
    "// остальных визуалов игры (schedulePlaybackVisualAt): остановка отменяет их\n"
    "// поколением, класс снимает clearActiveHighlight. По умолчанию — только\n"
    "// ячейки редактора (карточка data-tab-layout=\"cell\"); блок-строка и Лента\n"
    "// включаются тем же механизмом отдельной правкой (+S), здесь не тронуты.",
    "// 0.923 (B-137 волна 2, шаг 3): подсвечивать звучащие цифры только сменой\n"
    "// класса у уже нарисованных цифр — без перерисовки стана и без innerHTML\n"
    "// на горячем пути. Таймеры — те же, что у остальных визуалов игры\n"
    "// (schedulePlaybackVisualAt): остановка отменяет их поколением.\n"
    "// 0.1021 (B-137 п.3, ремонт по жалобе владельца «подсветка табов не\n"
    "// работает», R8 final=yes — только сетка): с 0.934 цифры рисует alphaTab,\n"
    "// старой разметки .tab-insert--digits в живом DOM нет — красим цифры\n"
    "// готовой картинки карточки (см. тело функции). Лента — следующим\n"
    "// шагом после отдельного «да» владельца, здесь не тронута.",
    "comment 0.923",
)

# 3) Тело scheduleTabDigitHighlight: перекраска с разметки 0.923 на
#    alphaTab-картинку карточки сетки (таймеры/группы/лига прежние).
NEW_FN = r"""function scheduleTabDigitHighlight(ctx, section, sq, eventIdx, isInline, perf, unit, evStart, notes) {
  // 0.1021: карточки сетки с 0.934 рисует alphaTab, поэтому прежний селектор
  // .tab-insert--digits[data-tab-pos] ничего не находил. Теперь в момент ноты
  // находим цифры на готовой картинке карточки: центр каждой цифры считаем
  // через getCTM (с последним transform после ремапа 0.940), цифры одной доли
  // стоят одним центром, группы идут слева направо в порядке стартов нот.
  // Паузы группу не занимают (на картинке у паузы цифры нет) — для запасного
  // пути старой разметки сохраняем и абсолютный pos, как было в 0.923.
  if (!ctx || !section || !sq) return;
  if (typeof schedulePlaybackVisualAt !== 'function' || !Array.isArray(perf) || !perf.length) return;
  const ei = Number.isInteger(eventIdx) ? eventIdx : 0;
  // Префикс .section-card — как у newWrapper в scheduleNextEvent: карточки
  // Ленты (.tl-cell) в выборку не попадают, иначе при переключении режимов
  // первая совпавшая карточка могла оказаться скрытой лентой выше редактора.
  const selector = `.section-card .tab-insert[data-sec="${section.id}"][data-square="${sq.id}"][data-ei="${ei}"]`;
  const byStart = (onlySounding) => {
    const map = new Map();
    const seen = new Set();
    const starts = [];
    (Array.isArray(notes) ? notes : []).forEach((n) => {
      if (!n) return;
      if (onlySounding && n.pause) return;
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
  const clusterByStart = byStart(true);
  const posByStart = byStart(false);
  const groupsOf = (card) => {
    const texts = [];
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
          if (mtx) cx = mtx.a * lx + mtx.c * ly + mtx.e;
          else if (typeof tabThumbSvgPlacementCx === 'function') cx = tabThumbSvgPlacementCx(el, lx);
          else cx = lx;
        }
      } catch (_) {}
      if (!Number.isFinite(cx)) {
        // Без метрик (например, скрытая карточка): x у alphaTab — левый край,
        // для группировки важна близость, поэтому центр оцениваем грубо.
        const x = parseFloat(el.getAttribute && el.getAttribute('x'));
        if (Number.isFinite(x)) cx = x + String(el.textContent || '').trim().length * 3;
      }
      if (Number.isFinite(cx)) texts.push({ el, cx });
    });
    texts.sort((a, b) => a.cx - b.cx);
    const groups = [];
    texts.forEach((t) => {
      const g = groups[groups.length - 1];
      // Цифры одной доли стоят одним центром (разброс — метрика шрифта, доли
      // единицы); соседняя доля заметно дальше даже в тесной клетке.
      if (g && t.cx - g.lastCx <= 6) { g.items.push(t.el); g.lastCx = t.cx; }
      else groups.push({ items: [t.el], lastCx: t.cx });
    });
    return groups.map((g) => g.items);
  };
  const paint = (cluster, legacyPos, on, offAt, retried) => {
    if (cluster == null && legacyPos == null) return;
    const card = document.querySelector(selector);
    if (!card || !card.isConnected) return;
    const groups = groupsOf(card);
    if (groups.length) {
      const els = cluster == null ? null : groups[cluster];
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
        schedulePlaybackVisualAt(ctx, retryAt, () => paint(cluster, legacyPos, true, offAt, true));
      }
    }
  };
  perf.forEach((event) => {
    if (!event || !event.note) return;
    const offAt = evStart + (event.start + event.duration) * unit;
    const segs = Array.isArray(event.segments) && event.segments.length
      ? event.segments
      : [{ note: event.note, offset: 0 }];
    segs.forEach((seg) => {
      const key = Math.round(Number(seg.note.start) * 1e6);
      const cluster = clusterByStart.get(key);
      const legacyPos = posByStart.get(key);
      if (cluster == null && legacyPos == null) return;
      schedulePlaybackVisualAt(ctx, evStart + (event.start + (Number(seg.offset) || 0)) * unit, () => paint(cluster, legacyPos, true, offAt, false));
      schedulePlaybackVisualAt(ctx, offAt, () => paint(cluster, legacyPos, false, offAt, true));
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

# 4) clearActiveHighlight: снять класс и с alphaTab-цифр; исключение для
#    текущей карточки при смене события (страховка первого удара).
rep(
    "function clearActiveHighlight() {\n"
    "  playbackState.activeElements.forEach((el) => el.classList.remove('playback-active'));\n"
    "  playbackState.activeElements = [];\n"
    "  // 0.923 (B-137 волна 2, шаг 3): подсвеченные звучащие цифры гаснут здесь же —\n"
    "  // при смене события и при остановке игры (таймеры уже отменены поколением).\n"
    "  document.querySelectorAll('.tab-digits-digit.is-sounding').forEach((el) => el.classList.remove('is-sounding'));",
    "function clearActiveHighlight(exceptCard) {\n"
    "  playbackState.activeElements.forEach((el) => el.classList.remove('playback-active'));\n"
    "  playbackState.activeElements = [];\n"
    "  // 0.923 (B-137 волна 2, шаг 3): подсвеченные звучащие цифры гаснут здесь же —\n"
    "  // при смене события и при остановке игры (таймеры уже отменены поколением).\n"
    "  // 0.1021 (B-137 п.3): при смене события вызывающий передаёт новую карточку —\n"
    "  // её цифры не гасим: краска первой группы стоит на этот же момент и могла\n"
    "  // проиграть сбросу по порядку регистрации таймеров. Снятие по длительности\n"
    "  // каждой группы делают свои paint-выкл; остановка зовёт без исключения.\n"
    "  document.querySelectorAll('.tab-thumb svg text.is-sounding, .tab-digits-digit.is-sounding').forEach((el) => {\n"
    "    if (exceptCard && exceptCard.contains && exceptCard.contains(el)) return;\n"
    "    el.classList.remove('is-sounding');\n"
    "  });",
    "clearActiveHighlight",
)

# 5) Смена события: новая карточка — исключение при сбросе цифр.
rep(
    "    if (newWrapper && newWrapper.isConnected) {\n"
    "      clearActiveHighlight();\n"
    "      newWrapper.classList.add('playback-active');",
    "    if (newWrapper && newWrapper.isConnected) {\n"
    "      clearActiveHighlight(newWrapper);\n"
    "      newWrapper.classList.add('playback-active');",
    "event change clear except",
)

# 6) Версия парой.
rep("· ver 0.1020</span>", "· ver 0.1021</span>", "html version")
assert sw.count("'struchord-v1020'") == 1, "sw cache count"
sw = sw.replace("'struchord-v1020'", "'struchord-v1021'", 1)

HTML.write_text(html, encoding="utf-8")
SW.write_text(sw, encoding="utf-8")
print("patch-tab-highlight-1021: OK", HTML.stat().st_size, SW.stat().st_size)
