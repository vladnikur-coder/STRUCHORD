#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""B-137, волна 2, шаг 3 (п.7 ROADMAP | 40 |) — подсветка звучащих цифр, версия 0.923.

Решения владельца на R8 (ask_user): шаг 3 после шага 2 (техники, 0.922);
подсветка звучащих цифр таймерами по группам нот через существующий
schedulePlaybackVisualAt, меняется только класс у уже нарисованных цифр —
без перерисовки стана и без innerHTML на горячем пути. По умолчанию —
ячейки редактора (data-tab-layout="cell"); блок-строка и Лента тем же
механизмом добавляются за +S позже, здесь не включаются.

Что сделано:
  • Разметка цифры стана: добавлен data-tab-pos (индекс позиции раскладки) —
    по нему подсветка находит цифры своей группы нот. Прочие атрибуты и
    геометрия прежние.
  • CSS: .tab-digits-digit.is-sounding — акцентный цвет и полужирное
    начертание (специфичность выше обычной цифры и is-out).
  • playTabNotesAt: события tabTechPerformance, которые реально зазвучали
    (options != null), передаются в новый scheduleTabDigitHighlight сразу
    после звука — те же моменты evStart + start*unit и длительности, что у
    звука; лига подсвечена по сегментам до конца слитой ноты.
  • scheduleTabDigitHighlight: только инлайн-ячейка редактора и не режим
    Ленты; по таймерам schedulePlaybackVisualAt ставит/снимает класс
    is-sounding цифрам позиции в карточке data-tab-layout="cell" своей
    секции/квадрата/ячейки. Остановка игры отменяет таймеры (поколение),
    а уже поставленный класс снимает clearActiveHighlight вместе с
    playback-active.

Модель песни, звук, техники шага 2 и окно редактора (alphaTab) не меняются.

Тесты:
  • b12-tab-techniques.js — группа поведения 0.923: data-tab-pos в разметке,
    правило .is-sounding, живой стенд с поддельными аудиочасами (группа
    аккорда → следующая нота → лига по сегментам → снятие по длительности),
    блок-карточка не подсвечивается, clearActiveHighlight снимает класс.
    Проверок номера версии нет.

Патч применяется один раз поверх 0.922; повторно на готовом 0.923 не запускать.
"""
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))


def read(rel):
    with open(os.path.join(ROOT, rel), encoding='utf-8') as f:
        return f.read()


def write(rel, text):
    with open(os.path.join(ROOT, rel), 'w', encoding='utf-8') as f:
        f.write(text)


def sub_once(text, old, new, label):
    n = text.count(old)
    if n != 1:
        raise SystemExit(f'FAIL [{label}]: ожидалось ровно 1 вхождение old, найдено {n}')
    return text.replace(old, new, 1)


# =====================================================================
# 1. STRUCHORD.html
# =====================================================================
html = read('STRUCHORD.html')

# --- CSS звучащей цифры (после is-out: та же специфичность, позже — побеждает) ---
html = sub_once(
    html,
    '.tab-digits-digit.is-out { fill: var(--color-danger); }',
    """.tab-digits-digit.is-out { fill: var(--color-danger); }
/* 0.923 (B-137 волна 2, шаг 3): звучащая цифра при игре — акцентным цветом,
   класс ставит таймер schedulePlaybackVisualAt, стан не перерисовывается. */
.tab-digits-digit.is-sounding { fill: var(--color-accent); font-weight: 700; }""",
    'sounding digit CSS',
)

# --- data-tab-pos у цифры: индекс позиции раскладки для подсветки ---
html = sub_once(
    html,
    """parts.push(`<text class="tab-digits-digit${d.out ? ' is-out' : ''}" x="${tabDigitsNum(p.x)}" y="${tabDigitsNum(d.y)}" font-size="${tabDigitsNum(d.font)}" text-anchor="middle" dominant-baseline="central">${d.label}</text>`);""",
    """parts.push(`<text class="tab-digits-digit${d.out ? ' is-out' : ''}" x="${tabDigitsNum(p.x)}" y="${tabDigitsNum(d.y)}" font-size="${tabDigitsNum(d.font)}" text-anchor="middle" dominant-baseline="central" data-tab-pos="${p.index}">${d.label}</text>`);""",
    'digit data-tab-pos',
)

# --- снятие подсветки цифр вместе с обычной подсветкой активной ячейки ---
html = sub_once(
    html,
    """function clearActiveHighlight() {
  playbackState.activeElements.forEach((el) => el.classList.remove('playback-active'));
  playbackState.activeElements = [];""",
    """function clearActiveHighlight() {
  playbackState.activeElements.forEach((el) => el.classList.remove('playback-active'));
  playbackState.activeElements = [];
  // 0.923 (B-137 волна 2, шаг 3): подсвеченные звучащие цифры гаснут здесь же —
  // при смене события и при остановке игры (таймеры уже отменены поколением).
  document.querySelectorAll('.tab-digits-digit.is-sounding').forEach((el) => el.classList.remove('is-sounding'));""",
    'clear sounding digits',
)

# --- помощник подсветки перед playTabNotesAt ---
html = sub_once(
    html,
    'function playTabNotesAt(sq, evStart, bpm, ts, section, inlineEv, eventIdx, trackId) {',
    """// 0.923 (B-137 волна 2, шаг 3; решение владельца на R8): подсвечивать
// звучащие цифры только сменой класса у уже нарисованных цифр — без
// перерисовки стана и без innerHTML на горячем пути. Таймеры — те же, что у
// остальных визуалов игры (schedulePlaybackVisualAt): остановка отменяет их
// поколением, класс снимает clearActiveHighlight. По умолчанию — только
// ячейки редактора (карточка data-tab-layout="cell"); блок-строка и Лента
// включаются тем же механизмом отдельной правкой (+S), здесь не тронуты.
function scheduleTabDigitHighlight(ctx, section, sq, eventIdx, isInline, perf, unit, evStart, notes) {
  if (!ctx || !section || !sq || !isInline) return;
  if (typeof timelineMode !== 'undefined' && timelineMode) return;
  if (typeof schedulePlaybackVisualAt !== 'function' || !Array.isArray(perf) || !perf.length) return;
  const ei = Number.isInteger(eventIdx) ? eventIdx : 0;
  const selector = `.tab-insert--digits[data-tab-layout="cell"][data-sec="${section.id}"][data-square="${sq.id}"][data-ei="${ei}"]`;
  // Индекс позиции раскладки по моменту ноты — та же группировка, что в
  // tabDigitsLayout (уникальные старты по возрастанию).
  const posByStart = new Map();
  {
    const seen = new Set();
    const starts = [];
    (Array.isArray(notes) ? notes : []).forEach((n) => {
      if (!n) return;
      const st = Number(n.start);
      if (!Number.isFinite(st) || st < 0) return;
      const key = Math.round(st * 1e6);
      if (seen.has(key)) return;
      seen.add(key);
      starts.push([key, st]);
    });
    starts.sort((a, b) => a[1] - b[1]).forEach(([key], i) => posByStart.set(key, i));
  }
  const paint = (pos, on) => {
    if (pos == null) return;
    const card = document.querySelector(selector);
    if (!card || !card.isConnected) return;
    card.querySelectorAll(`.tab-digits-digit[data-tab-pos="${pos}"]`).forEach((el) => {
      el.classList.toggle('is-sounding', on);
    });
  };
  perf.forEach((event) => {
    if (!event || !event.note) return;
    const offAt = evStart + (event.start + event.duration) * unit;
    const segs = Array.isArray(event.segments) && event.segments.length
      ? event.segments
      : [{ note: event.note, offset: 0 }];
    segs.forEach((seg) => {
      const pos = posByStart.get(Math.round(Number(seg.note.start) * 1e6));
      if (pos == null) return;
      schedulePlaybackVisualAt(ctx, evStart + (event.start + (Number(seg.offset) || 0)) * unit, () => paint(pos, true));
      schedulePlaybackVisualAt(ctx, offAt, () => paint(pos, false));
    });
  });
}

function playTabNotesAt(sq, evStart, bpm, ts, section, inlineEv, eventIdx, trackId) {""",
    'digit highlight helper',
)

# --- подключение в playTabNotesAt: те же события, что зазвучали ---
html = sub_once(
    html,
    """  const notes = tabInsertCleanNotes(rawNotes, totalBeats, parentTs, domain);
  for (const event of tabTechPerformance(notes, totalBeats)) {
    const options=tabTechSoundOptions(event,secondsPerUnit,freqs,evStart,sound,domain);
    if(options)pluckString(ctx,options);
  }
}""",
    """  const notes = tabInsertCleanNotes(rawNotes, totalBeats, parentTs, domain);
  const perf = tabTechPerformance(notes, totalBeats);
  const sounded = [];
  for (const event of perf) {
    const options=tabTechSoundOptions(event,secondsPerUnit,freqs,evStart,sound,domain);
    if(options){ pluckString(ctx,options); sounded.push(event); }
  }
  // 0.923: подсветка звучащих цифр теми же моментами, что у звука выше.
  scheduleTabDigitHighlight(ctx, section, sq, eventIdx, isInline, sounded, secondsPerUnit, evStart, notes);
}""",
    'playTabNotesAt highlight hook',
)

# --- версия приложения в шапке (пара к sw.js ниже) ---
html = sub_once(html, '· ver 0.922', '· ver 0.923', 'visible version')

# =====================================================================
# 2. sw.js — имя кэша той же версией
# =====================================================================
sw = read('sw.js')
sw = sub_once(sw, "const CACHE_NAME = 'struchord-v922';", "const CACHE_NAME = 'struchord-v923';", 'CACHE_NAME')

# =====================================================================
# 3. Тесты
# =====================================================================
t_tech = read('dev/tests/b12-tab-techniques.js')
t_tech = sub_once(
    t_tech,
    "    console.log(`${checks} PASS / 0 FAIL`);",
    r"""    // 0.923 (B-137 волна 2, шаг 3): подсветка звучащих цифр — data-tab-pos
    // в разметке, класс по таймерам schedulePlaybackVisualAt (группа, лига
    // по сегментам, снятие по длительности), блок не подсвечивается,
    // clearActiveHighlight снимает класс.
    {
      const hlNotes = [
        note(0, 3, { string: 2 }),
        note(0, 5, { string: 1 }),
        note(1, 7, { string: 2 }),
        note(2, 3, { string: 2 }),
        note(3, 3, { string: 2, tie: true }),
      ];
      const hlSvg = techMarkup(hlNotes, 'cell', 280, 96);
      check('highlight digits carry data-tab-pos',
        hlSvg.includes('data-tab-pos="0"') && hlSvg.includes('data-tab-pos="3"'), true);
      const htmlSrc = fs.readFileSync(path.join(__dirname, '../../STRUCHORD.html'), 'utf8');
      check('highlight CSS rule exists',
        htmlSrc.includes('.tab-digits-digit.is-sounding') && /fill:\s*var\(--color-accent\)/.test(htmlSrc), true);
      const hlState = () => run(`(() => {
        const q = (sec, pos) => document.querySelector('.tab-insert--digits[data-sec="' + sec + '"] .tab-digits-digit[data-tab-pos="' + pos + '"]');
        return [0, 1, 2, 3].map((p) => {
          const el = q(77, p);
          return !!(el && el.classList.contains('is-sounding'));
        });
      })()`, null);
      run(`(() => {
        const mk = (sec, layout) => {
          const host = document.createElement('div');
          host.innerHTML = '<div class="tab-insert tab-insert--digits" data-tab-layout="' + layout + '" data-sec="' + sec + '" data-square="88" data-ei="0">'
            + tabDigitsSvgMarkup(tabDigitsLayout(__tech, 4, '4/4', { strings: 6 }, { layout: 'cell', width: 280, height: 96 }))
            + '</div>';
          document.body.appendChild(host);
        };
        mk(77, 'cell');
        mk(78, 'block');
        playbackState.isPlaying = true;
        const t0 = performance.now();
        window.__hlCtx = { get currentTime() { return 1000 + (performance.now() - t0) / 1000; }, outputLatency: 0, baseLatency: 0 };
        const perf = tabTechPerformance(__tech, 4);
        scheduleTabDigitHighlight(window.__hlCtx, { id: 77 }, { id: 88, type: 'chord' }, 0, true, perf, 0.25, window.__hlCtx.currentTime, __tech);
        scheduleTabDigitHighlight(window.__hlCtx, { id: 78 }, { id: 88, type: 'chord' }, 0, true, perf, 0.25, window.__hlCtx.currentTime, __tech);
      })()`, hlNotes);
      // Опрашиваем состояние до ожидаемой картины (окна по 250 мс): стенд
      // под нагрузкой может отставать, а порядок переходов важнее миллисекунд.
      const waitState = async (want) => {
        const deadline = Date.now() + 2500;
        while (Date.now() < deadline) {
          if (JSON.stringify(hlState()) === JSON.stringify(want)) return true;
          await new Promise((r) => setTimeout(r, 25));
        }
        return JSON.stringify(hlState()) === JSON.stringify(want);
      };
      check('highlight chord group on', await waitState([true, false, false, false]), true);
      check('highlight next note on, chord off', await waitState([false, true, false, false]), true);
      check('highlight tie first segment on', await waitState([false, false, true, false]), true);
      check('highlight tie second segment on', await waitState([false, false, true, true]), true);
      check('highlight off after duration', await waitState([false, false, false, false]), true);
      check('highlight block card stays dark',
        run(`!!document.querySelector('.tab-insert--digits[data-sec="78"] .tab-digits-digit.is-sounding')`, null), false);
      run(`(() => {
        const el = document.querySelector('.tab-insert--digits[data-sec="77"] .tab-digits-digit[data-tab-pos="0"]');
        if (el) el.classList.add('is-sounding');
        clearActiveHighlight();
        playbackState.isPlaying = false;
      })()`, null);
      check('highlight cleared by clearActiveHighlight',
        run(`!document.querySelector('.tab-digits-digit.is-sounding')`, null), true);
    }
    console.log(`${checks} PASS / 0 FAIL`);""",
    'highlight checks',
)

# Проверяем, что инварианты не разорваны правками
assert 'scheduleTabDigitHighlight' in html and 'is-sounding' in html
assert '· ver 0.923' in html and 'struchord-v923' in sw

# Записываем всё одним пакетом только когда все замены прошли
write('STRUCHORD.html', html)
write('sw.js', sw)
write('dev/tests/b12-tab-techniques.js', t_tech)
print('OK: STRUCHORD.html, sw.js и тестовый файл пропатчены (B-137 волна 2, шаг 3 — подсветка цифр).')
