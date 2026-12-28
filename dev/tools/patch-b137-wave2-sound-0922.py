#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""B-137, волна 2, шаг 2 (п.6 ROADMAP | 40 |) — приёмы в цифровых станах, версия 0.922.

Решения владельца на R8 (ask_user): шаг 2 после шага 1 (звук, 0.921);
состав строго по списку владельца — h/p-дуги, лига, pm, слайды, бенды,
флажолеты, вибрато, акценты; место — у самой цифры, геометрию стана
(0.877–0.904: позиции, кегли, подложки, счёт) не двигая.

Что сделано:
  • tabDigitsLayout: в цифру позиции попадают только присутствующие поля
    приёма (pm/accent/vibrato/harmType/slide/bend-точки) — у обычных нот
    форма объекта цифры прежняя; рядом считается links[] — связи между
    соседними позициями по tabTechEdges (h/p — легато по росту лада, tie —
    лига, slide — сдвижной слайд; slur-фразировка в список не входит).
  • tabDigitsSvgMarkup: отдельным слоем поверх подложек и цифр рисует
    дуги h/p с буквой над парой, дугу лиги под парой, диагональ слайда между
    цифрами, входные/выходные диагонали слайда у цифры, точки pm под цифрой,
    акценты > / ^, волнистую вибрато, подписи N.H./A.H. и кривую бенда
    с числом полутонов над цифрой. Знаки — токеном второго уровня, мельче цифр;
    dead-цифра (x) приёмов не получает. Работает во всех трёх раскладках
    (cell/block/lenta) одним слоем разметки.
  • CSS: три новых класса (.tab-digits-tech-line/-text, .tab-digits-pm-dot),
    размеры только атрибутами SVG, как у цифр.

Модель песни, звук и окно редактора (alphaTab) не меняются; цифры без
приёмов рисуются побайтно как раньше. Подсветка звучащих цифр (п.7) —
шаг 3, здесь не тронута.

Тесты:
  • b12-tab-techniques.js — группа поведения 0.922: связи h/p/tie в раскладке,
    исключение slur, разметка всех приёмов в cell/block/lenta, отсутствие
    знаков у обычных нот. Проверок номера версии нет.

Патч применяется один раз поверх 0.921; повторно на готовом 0.922 не запускать.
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

# --- CSS классов знаков приёмов (рядом с меткой паузы цифрового стана) ---
html = sub_once(
    html,
    '.tab-digits-pause { stroke: var(--color-text-secondary); stroke-linecap: round; opacity: 0.6; }',
    """.tab-digits-pause { stroke: var(--color-text-secondary); stroke-linecap: round; opacity: 0.6; }
.tab-digits-tech-line { stroke: var(--color-text-secondary); fill: none; stroke-width: 1.2; stroke-linecap: round; opacity: 0.85; }
.tab-digits-tech-text { fill: var(--color-text-secondary); font-family: Arial, Helvetica, sans-serif; font-weight: 600; }
.tab-digits-pm-dot { fill: var(--color-text-secondary); opacity: 0.85; }""",
    'tech CSS classes',
)

# --- поля приёма в цифре позиции (только присутствующие) ---
html = sub_once(
    html,
    """    group.digits.push({
      string: n.string,
      fret: n.fret,
      dead: n.dead === true,
      label: n.dead === true ? 'x' : String(n.fret),
      out: n.fret < 0 || n.fret > 24,
    });""",
    """    group.digits.push({
      string: n.string,
      fret: n.fret,
      dead: n.dead === true,
      label: n.dead === true ? 'x' : String(n.fret),
      out: n.fret < 0 || n.fret > 24,
      // 0.922 (B-137 волна 2, шаг 2): поля приёма — только если они есть у ноты,
      // чтобы у обычных цифр форма объекта и разметка остались прежними.
      ...(n.pm ? { pm: true } : {}),
      ...(n.accent === 1 || n.accent === 2 ? { accent: n.accent } : {}),
      ...(n.vibrato ? { vibrato: n.vibrato } : {}),
      ...(n.harm && n.harm.type ? { harmType: n.harm.type } : {}),
      ...(n.slide ? { slide: n.slide } : {}),
      ...(n.bend && Array.isArray(n.bend.points) ? { bend: n.bend.points } : {}),
    });""",
    'digit tech fields',
)

# --- связи-приёмы между позициями в раскладке ---
html = sub_once(
    html,
    """  const pauseStep = isLenta && rooms.length ? Math.min(...rooms) : step;
  const pauseW = Math.max(4, Math.min(pauseStep * 0.6, fontUsed * 0.7));

  return {""",
    """  const pauseStep = isLenta && rooms.length ? Math.min(...rooms) : step;
  const pauseW = Math.max(4, Math.min(pauseStep * 0.6, fontUsed * 0.7));

  // 0.922 (B-137 волна 2, шаг 2): связи-приёмы между соседними позициями —
  // h/p (легато по росту лада), лига и слайд. Соседство по времени и ту же
  // струну проверяет tabTechEdges; slur-фразировка в список владельца не
  // входит и пропускается. Координаты не считаются: разметка найдёт цифры
  // по индексу позиции и струне.
  const techLinks = [];
  if (typeof tabTechEdges === 'function') {
    const posIndexByStart = new Map(positions.map((p) => [Math.round(p.start * 1e6), p.index]));
    for (const e of tabTechEdges(Array.isArray(notes) ? notes : [])) {
      if (!e || e.key === 'slur') continue;
      const fromIndex = posIndexByStart.get(Math.round(e.from.start * 1e6));
      const toIndex = posIndexByStart.get(Math.round(e.to.start * 1e6));
      if (fromIndex == null || toIndex == null || fromIndex === toIndex) continue;
      const fromPos = positions[fromIndex], toPos = positions[toIndex];
      if (!fromPos || !toPos) continue;
      if (!fromPos.digits.some((d) => d.string === e.from.string)) continue;
      if (!toPos.digits.some((d) => d.string === e.to.string)) continue;
      techLinks.push({
        kind: e.key === 'legato' ? (e.to.fret > e.from.fret ? 'h' : 'p') : e.key,
        from: { index: fromIndex, string: e.from.string },
        to: { index: toIndex, string: e.to.string },
      });
    }
  }

  return {""",
    'tech links computation',
)

html = sub_once(
    html,
    """    ghostLabels,
    positions,
    labels,""",
    """    ghostLabels,
    positions,
    links: techLinks,
    labels,""",
    'layout links field',
)

# --- слой знаков поверх цифр в разметке стана ---
html = sub_once(
    html,
    """  L.positions.forEach((p) => {
    p.digits.forEach((d) => {
      parts.push(`<text class="tab-digits-digit${d.out ? ' is-out' : ''}" x="${tabDigitsNum(p.x)}" y="${tabDigitsNum(d.y)}" font-size="${tabDigitsNum(d.font)}" text-anchor="middle" dominant-baseline="central">${d.label}</text>`);
    });
  });
  // Линейка счёта: под каждой нотой её место в доле, начало доли крупнее.""",
    """  L.positions.forEach((p) => {
    p.digits.forEach((d) => {
      parts.push(`<text class="tab-digits-digit${d.out ? ' is-out' : ''}" x="${tabDigitsNum(p.x)}" y="${tabDigitsNum(d.y)}" font-size="${tabDigitsNum(d.font)}" text-anchor="middle" dominant-baseline="central">${d.label}</text>`);
    });
  });
  // 0.922 (B-137 волна 2, шаг 2): приёмы у самой цифры — отдельным слоем поверх
  // подложек и цифр, геометрию стана не двигая. Состав строго по списку
  // владельца: h/p-дуги, лига, pm, слайды, бенды, флажолеты, вибрато, акценты.
  // Знаки приглушены токеном второго уровня и мельче цифр; dead-нота (x)
  // знаков не получает. Скоординированные слои стекаются над цифрой по одному
  // слоту lineGap*0.42, чтобы несколько знаков одной ноты не легли друг на друга.
  const techDigitAt = (ref) => {
    const pos = ref && L.positions[ref.index];
    const digit = pos && pos.digits.find((dd) => dd.string === ref.string);
    return pos && digit ? { pos, digit } : null;
  };
  (L.links || []).forEach((link) => {
    const a = techDigitAt(link.from), b = techDigitAt(link.to);
    if (!a || !b) return;
    const y = a.digit.y;
    const x1 = a.pos.x + a.digit.w / 2 - 1;
    const x2 = b.pos.x - b.digit.w / 2 + 1;
    if (!(x2 > x1)) return;
    const midX = (x1 + x2) / 2;
    if (link.kind === 'h' || link.kind === 'p') {
      parts.push(`<path class="tab-digits-tech-line" d="M ${tabDigitsNum(x1)} ${tabDigitsNum(y - L.lineGap * 0.3)} Q ${tabDigitsNum(midX)} ${tabDigitsNum(y - L.lineGap * 0.92)} ${tabDigitsNum(x2)} ${tabDigitsNum(y - L.lineGap * 0.3)}"></path>`);
      parts.push(`<text class="tab-digits-tech-text" x="${tabDigitsNum(midX)}" y="${tabDigitsNum(y - L.lineGap * 0.82)}" font-size="${tabDigitsNum(Math.max(6, a.digit.font * 0.45))}" text-anchor="middle" dominant-baseline="central">${link.kind}</text>`);
    } else if (link.kind === 'tie') {
      parts.push(`<path class="tab-digits-tech-line" d="M ${tabDigitsNum(x1)} ${tabDigitsNum(y + L.lineGap * 0.3)} Q ${tabDigitsNum(midX)} ${tabDigitsNum(y + L.lineGap * 0.92)} ${tabDigitsNum(x2)} ${tabDigitsNum(y + L.lineGap * 0.3)}"></path>`);
    } else if (link.kind === 'slide') {
      const up = b.digit.fret >= a.digit.fret;
      const dy = L.lineGap * 0.22;
      parts.push(`<line class="tab-digits-tech-line tab-digits-tech-slide" x1="${tabDigitsNum(x1)}" y1="${tabDigitsNum(y + (up ? dy : -dy))}" x2="${tabDigitsNum(x2)}" y2="${tabDigitsNum(y + (up ? -dy : dy))}"></line>`);
    }
  });
  L.positions.forEach((p, posIndex) => {
    p.digits.forEach((d) => {
      if (d.dead) return;
      const x = p.x, y = d.y, gap = L.lineGap;
      let slot = 0;
      const aboveY = () => y - gap * (0.58 + slot++ * 0.42);
      if (d.accent === 1 || d.accent === 2) {
        parts.push(`<text class="tab-digits-tech-text" x="${tabDigitsNum(x)}" y="${tabDigitsNum(aboveY())}" font-size="${tabDigitsNum(Math.max(6, Math.min(12, d.font * 0.52)))}" text-anchor="middle" dominant-baseline="central">${d.accent === 2 ? '^' : '>'}</text>`);
      }
      if (d.vibrato) {
        const vy = aboveY();
        const spanW = Math.max(d.w, d.font * 0.9);
        const segs = d.vibrato === 'wide' ? 6 : 4;
        const amp = Math.max(1, gap * 0.09);
        let vib = `M ${tabDigitsNum(x - spanW / 2)} ${tabDigitsNum(vy)}`;
        for (let s = 1; s <= segs; s += 1) {
          const off = s === segs ? 0 : (s % 2 ? -amp : amp);
          vib += ` L ${tabDigitsNum(x - spanW / 2 + (spanW * s) / segs)} ${tabDigitsNum(vy + off)}`;
        }
        parts.push(`<path class="tab-digits-tech-line tab-digits-tech-vibrato" d="${vib}"></path>`);
      }
      if (d.harmType) {
        let hf = Math.max(5.5, Math.min(d.font * 0.4, 9));
        if (p.room > 0) hf = Math.min(hf, Math.max(5.5, (p.room - 2) / 2.4));
        parts.push(`<text class="tab-digits-tech-text" x="${tabDigitsNum(x)}" y="${tabDigitsNum(aboveY())}" font-size="${tabDigitsNum(hf)}" text-anchor="middle" dominant-baseline="central">${d.harmType === 'natural' ? 'N.H.' : 'A.H.'}</text>`);
      }
      if (Array.isArray(d.bend) && d.bend.length) {
        const nextPos = L.positions[posIndex + 1];
        const endX = nextPos && nextPos.x > p.x ? nextPos.x : p.x + Math.max(18, (p.room || 18) * 0.8);
        const bendPts = d.bend.filter((pt) => Array.isArray(pt) && pt.length >= 2
          && Number.isFinite(pt[0]) && Number.isFinite(pt[1]));
        // 0.922: кривая бенда на верхней струне не должна уходить выше стана.
        const bendRiseMax = bendPts.reduce((m, pt) => Math.max(m, Math.min(3, Math.max(0, pt[1])) * gap * 0.24), 0);
        const by = Math.max(aboveY(), bendRiseMax + 2);
        if (bendPts.length) {
          let bendPath = '', maxY = 0, lastX = p.x, lastRise = 0;
          bendPts.forEach((pt, bi) => {
            const bx = p.x + Math.min(1, Math.max(0, pt[0])) * (endX - p.x) * 0.92;
            const rise = Math.min(3, Math.max(0, pt[1])) * gap * 0.24;
            maxY = Math.max(maxY, pt[1]);
            lastX = bx; lastRise = rise;
            bendPath += `${bi ? ' L' : 'M'} ${tabDigitsNum(bx)} ${tabDigitsNum(by - rise)}`;
          });
          parts.push(`<path class="tab-digits-tech-line tab-digits-tech-bend" d="${bendPath}"></path>`);
          const bendLabel = maxY <= 0 ? '0' : (Number.isInteger(maxY) ? String(maxY) : `${Math.floor(maxY)}½`);
          parts.push(`<text class="tab-digits-tech-text" x="${tabDigitsNum(lastX + 3)}" y="${tabDigitsNum(by - lastRise)}" font-size="${tabDigitsNum(Math.max(6, d.font * 0.42))}" text-anchor="middle" dominant-baseline="central">${bendLabel}</text>`);
        }
      }
      if (d.pm) {
        const cy = Math.min(y + gap * 0.62, h - 2);
        const sp = Math.max(3, d.font * 0.22);
        const r = Math.max(0.9, d.font * 0.05);
        [-sp, 0, sp].forEach((off) => {
          parts.push(`<circle class="tab-digits-pm-dot" cx="${tabDigitsNum(x + off)}" cy="${tabDigitsNum(cy)}" r="${tabDigitsNum(r)}"></circle>`);
        });
      }
      if (d.slide && d.slide !== 'legato' && d.slide !== 'shift') {
        const hw = d.w / 2;
        let sx1 = null, sy1 = 0, sx2 = 0, sy2 = 0;
        if (d.slide === 'in-below') { sx1 = x - hw - 5; sy1 = y + gap * 0.34; sx2 = x - hw - 1.5; sy2 = y - gap * 0.05; }
        else if (d.slide === 'in-above') { sx1 = x - hw - 5; sy1 = y - gap * 0.34; sx2 = x - hw - 1.5; sy2 = y + gap * 0.05; }
        else if (d.slide === 'out-up') { sx1 = x + hw + 1.5; sy1 = y + gap * 0.05; sx2 = x + hw + 5; sy2 = y - gap * 0.34; }
        else if (d.slide === 'out-down') { sx1 = x + hw + 1.5; sy1 = y - gap * 0.05; sx2 = x + hw + 5; sy2 = y + gap * 0.34; }
        if (sx1 != null) {
          parts.push(`<line class="tab-digits-tech-line tab-digits-tech-slide" x1="${tabDigitsNum(sx1)}" y1="${tabDigitsNum(sy1)}" x2="${tabDigitsNum(sx2)}" y2="${tabDigitsNum(sy2)}"></line>`);
        }
      }
    });
  });
  // Линейка счёта: под каждой нотой её место в доле, начало доли крупнее.""",
    'tech markup layer',
)

# --- версия приложения в шапке (пара к sw.js ниже) ---
html = sub_once(html, '· ver 0.921', '· ver 0.922', 'visible version')

# =====================================================================
# 2. sw.js — имя кэша той же версией
# =====================================================================
sw = read('sw.js')
sw = sub_once(sw, "const CACHE_NAME = 'struchord-v921';", "const CACHE_NAME = 'struchord-v922';", 'CACHE_NAME')

# =====================================================================
# 3. Тесты
# =====================================================================
t_tech = read('dev/tests/b12-tab-techniques.js')
t_tech = sub_once(
    t_tech,
    "    console.log(`${checks} PASS / 0 FAIL`);",
    r"""    // 0.922 (B-137 волна 2, шаг 2): приёмы у цифры в «только цифры»-стане —
    // связи h/p/лига в раскладке, знаки всех видов списка владельца в разметке
    // (cell/block/lenta), slur не рисуется, у обычных нот знаков нет.
    const techNotes = [
      note(0, 3, { string: 2, legato: true }),
      note(1, 5, { string: 2, legato: true }),
      note(2, 3, { string: 2 }),
      note(3, 3, { string: 2, tie: true }),
    ];
    check('digits tech links h/p/tie',
      run(`tabDigitsLayout(__tech, 4, '4/4', { strings: 6 }, { layout: 'cell', width: 260, height: 96 }).links.map((l) => l.kind)`, techNotes),
      ['h', 'p', 'tie']);
    check('digits tech slur is not linked',
      run(`tabDigitsLayout(__tech, 4, '4/4', { strings: 6 }, { layout: 'cell', width: 260, height: 96 }).links.map((l) => l.kind)`,
        [note(0, 3, { string: 2, slur: true }), note(1, 5, { string: 0 })]),
      []);
    const techMarkup = (notes, kind, width, height) => run(
      `tabDigitsSvgMarkup(tabDigitsLayout(__tech.notes, 6, '4/4', { strings: 6 }, { layout: __tech.kind, width: __tech.width, height: __tech.height }))`,
      { notes, kind, width, height },
    );
    const richNotes = [
      note(0, 3, { string: 0, accent: 2, pm: true }),
      note(0, 5, { string: 3, vibrato: 'slight' }),
      note(1, 7, { string: 1, harm: { type: 'natural' }, accent: 1 }),
      note(2, 5, { string: 5, bend: { type: 'bend', points: [[0, 0], [0.5, 2], [1, 0]] } }),
      note(2, 3, { string: 2, slide: 'in-below' }),
      note(3, 8, { string: 3, harm: { type: 'artificial', note: 'B4' }, slide: 'out-up' }),
      note(3, 2, { string: 4, slide: 'shift' }),
      note(4, 9, { string: 4 }),
      note(5, 4, { string: 5, pm: true }),
    ];
    for (const [kind, width, height] of [['cell', 340, 96], ['block', 440, 96], ['lenta', 440, 98]]) {
      const svg = techMarkup(richNotes, kind, width, height);
      check('digits tech marks in ' + kind,
        ['tab-digits-tech-text', 'tab-digits-pm-dot', 'tab-digits-tech-bend', 'tab-digits-tech-vibrato', 'tab-digits-tech-slide', '>2<', 'N.H.', 'A.H.', '>^<', '><']
          .every((s) => svg.includes(s)),
        true);
    }
    const hpSvg = techMarkup(techNotes, 'cell', 300, 96);
    check('digits tech h/p letters', hpSvg.includes('>h<') && hpSvg.includes('>p<'), true);
    const plainSvg = techMarkup([note(0, 3), note(1, 5, { string: 2 })], 'cell', 200, 96);
    check('digits plain notes have no tech marks',
      !plainSvg.includes('tab-digits-tech') && !plainSvg.includes('tab-digits-pm-dot'), true);
    console.log(`${checks} PASS / 0 FAIL`);""",
    'digits tech checks',
)

# Проверяем, что инварианты не разорваны правками
assert 'tab-digits-tech-line' in html and 'links: techLinks' in html
assert '· ver 0.922' in html and 'struchord-v922' in sw

# Записываем всё одним пакетом только когда все замены прошли
write('STRUCHORD.html', html)
write('sw.js', sw)
write('dev/tests/b12-tab-techniques.js', t_tech)
print('OK: STRUCHORD.html, sw.js и тестовый файл пропатчены (B-137 волна 2, шаг 2 — приёмы в цифрах).')
