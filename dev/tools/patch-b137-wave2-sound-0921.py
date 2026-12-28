#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""B-137, волна 2, шаг 1 (п.5 ROADMAP | 40 |) — звук табов как перебор, версия 0.921.

Решения владельца на R8 (ask_user, явное «да» на резюме final=yes):
  • волна идёт шагами: сначала только звук (п.5), техники в цифрах (п.6) и
    подсветка звучащих цифр (п.7) — позже, своими шагами;
  • звук табов — полностью как у перебора: оба инструмента (гитара и укулеле);
  • гитара: яркость 0.45+norm*0.5, панорама -0.28+norm*0.56, громкость щипка
    плеера 0.24, звон 1.7 с (как pickDur в переборе), если написанная нота
    длиннее — её длина;
  • укулеле: яркость 0.62+norm*0.34, панорама -0.2+norm*0.4, те же 0.24 и 1.7;
  • приёмы поверх базы не меняются: pm/staccato/dead остаются короткими
    (v.damp), легато-хаммер без атаки (skipAttack), акцент/ghost домножают
    громкость, бенд/слайд/флажолет/let ring/тенуто — прежняя логика partNoteSound;
  • доменный instrument теперь передаётся голосу и из главного пути
    (раньше его добавлял только редактор-превью), иначе укулельный таб вне
    укулельного контекста звучал гитарным пресетом;
  • запасные одиночные щелчки ноты (playTabNote без редактора и fallback в
    tabPlayNoteAtEditor) приведены к тем же цифрам перебора.

Формат песни и модель не меняются: старые песни открываются как раньше,
меняется только звучание табов при игре и в предпрослушивании редактора.

Тесты:
  • b12-tab-techniques.js — добавлена группа поведения tabTechSoundOptions
    (струны по краям, укулеле, pm/staccato/dead, акцент, длинная нота, мягкий
    хаммер); проверки на номер версии не добавляются.
  • b39-ukulele-tab-0870.js — утверждение про старый PART_TIMBRE укулеле заменено
    на вызов общего переборного помощника.
  • b12-tab-insert-foundation.js — длительности в планировщике: точка/триоль
    сдвигают моменты (startTime), звон теперь переборный 1.7 с (0.921).
  • b136-sound-tab-parts.js — ожидания под намеренное поведение с 0.915:
    без явного trackId таб играет в доменном (песенном) строе/капо, а не
    активной дорожки (явный trackId дорожки — как прежде, проверяется рядом).

Патч применяется один раз поверх 0.920; повторно на готовом 0.921 не запускать.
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
# 1. STRUCHORD.html — звук таб-нот как перебора своей струны
# =====================================================================
html = read('STRUCHORD.html')

# --- общий помощник переборного тембра струны + применение в tabTechSoundOptions ---
html = sub_once(
    html,
    """function tabTechSoundOptions(event, unit, freqs, start, sound, domain) {
  const n = event.note,
    open = freqs[n.string];
  if (event.segments.some((s) => tabTechIssue(s.note))) return null;
  if (!open) return null;
  const written = event.duration * unit;
  // Используем тот же движок приёмов, что у скрытых партий, но тембр песни.
  // 0.870: у укулельной вставки тембр нейлона — тот же, что у 4-струнных «Партий».
  const timbre = domain && domain.instrument === 'ukulele'
    ? { gain: PART_TIMBRE.ukulele.gain, bright: PART_TIMBRE.ukulele.bright }
    : { gain: 0.5, bright: 0.5 };
  const v = partNoteSound(n, timbre, written, written, event.room * unit);""",
    """// 0.921 (B-137, волна 2, шаг 1; решение владельца на R8 — звук табов полностью
// как перебор): громкость, яркость, панорама и звон щипка берутся у перебора
// именно этой струны (pluckSingleGuitarString / pickDur плеера), а не плоские
// для всего стана. norm — положение струны: модель 0 (толстая) → 0, верхняя → 1.
function tabPickStringTimbre(stringIdx, domain) {
  const uke = !!(domain && domain.instrument === 'ukulele');
  const count = domain && Number.isInteger(domain.strings) && domain.strings > 1
    ? domain.strings
    : (uke ? 4 : 6);
  const norm = Math.min(1, Math.max(0, (Number(stringIdx) || 0) / (count - 1)));
  return uke
    ? { gain: 0.24, brightness: 0.62 + norm * 0.34, pan: -0.2 + norm * 0.4, duration: 1.7 }
    : { gain: 0.24, brightness: 0.45 + norm * 0.5, pan: -0.28 + norm * 0.56, duration: 1.7 };
}
function tabTechSoundOptions(event, unit, freqs, start, sound, domain) {
  const n = event.note,
    open = freqs[n.string];
  if (event.segments.some((s) => tabTechIssue(s.note))) return null;
  if (!open) return null;
  const written = event.duration * unit;
  // Используем тот же движок приёмов, что у скрытых партий, но тембр песни.
  const pick = tabPickStringTimbre(n.string, domain);
  const v = partNoteSound(n, { gain: pick.gain, bright: pick.brightness },
    written, written, event.room * unit);
  // 0.921: обычный щипок звенит как перебор (не короче 1.7 с), а приглушённые
  // приёмы (pm/staccato/dead — v.damp) остаются короткими, как были.
  const ring = v.damp ? v.ring : Math.max(v.ring, pick.duration);""",
    'tabTechSoundOptions timbre',
)

html = sub_once(
    html,
    """  return {
    freq,
    startTime: start + event.start * unit,
    duration: v.ring,
    gain: v.gain,
    brightness: v.bright,
    pan: 0,
    sound,""",
    """  return {
    freq,
    startTime: start + event.start * unit,
    duration: ring,
    gain: v.gain,
    brightness: v.bright,
    pan: pick.pan,
    instrument: domain && domain.instrument ? domain.instrument : undefined,
    sound,""",
    'tabTechSoundOptions return',
)

# --- запасной одиночный щелчок ноты в редакторе (путь без найденной техники) ---
html = sub_once(
    html,
    """  const freq = base * Math.pow(2, fret / 12);
  pluckString(ctx, {
    freq,
    startTime: ctx.currentTime + 0.01,
    gain: 0.5,
    duration: 1.2,
    brightness: 0.5,
    pan: 0,
    ...(sound ? { sound } : {}),
    ...(domain && domain.instrument ? { instrument: domain.instrument } : {}),
  });""",
    """  const freq = base * Math.pow(2, fret / 12);
  // 0.921: одиночный щелчок ноты — тот же щипок перебора, что и игра таба.
  const pick = tabPickStringTimbre(stringIdx, domain);
  pluckString(ctx, {
    freq,
    startTime: ctx.currentTime + 0.01,
    gain: pick.gain,
    duration: pick.duration,
    brightness: pick.brightness,
    pan: pick.pan,
    ...(sound ? { sound } : {}),
    ...(domain && domain.instrument ? { instrument: domain.instrument } : {}),
  });""",
    'tabPlayNoteAtEditor fallback',
)

# --- одиночный щелчок ноты вне редактора (playTabNote) ---
html = sub_once(
    html,
    """  const freq = base * Math.pow(2, fret / 12);
  pluckString(ctx, { freq, startTime: ctx.currentTime + 0.01, gain: 0.5, duration: 1.2, brightness: 0.5, pan: 0, instrument: noteDomain.instrument });""",
    """  const freq = base * Math.pow(2, fret / 12);
  // 0.921: одиночный щелчок ноты — тот же щипок перебора, что и игра таба.
  const pick = tabPickStringTimbre(stringIdx, noteDomain);
  pluckString(ctx, { freq, startTime: ctx.currentTime + 0.01, gain: pick.gain, duration: pick.duration, brightness: pick.brightness, pan: pick.pan, instrument: noteDomain.instrument });""",
    'playTabNote fallback',
)

# --- версия приложения в шапке (пара к sw.js ниже) ---
html = sub_once(html, '· ver 0.920', '· ver 0.921', 'visible version')

# =====================================================================
# 2. sw.js — имя кэша той же версией
# =====================================================================
sw = read('sw.js')
sw = sub_once(sw, "const CACHE_NAME = 'struchord-v920';", "const CACHE_NAME = 'struchord-v921';", 'CACHE_NAME')

# =====================================================================
# 3. Тесты
# =====================================================================
t_uke = read('dev/tests/b39-ukulele-tab-0870.js')
t_uke = sub_once(
    t_uke,
    "assert(HTML.includes('? { gain: PART_TIMBRE.ukulele.gain, bright: PART_TIMBRE.ukulele.bright }'), 'ukulele timbre is used');",
    "assert(HTML.includes('tabPickStringTimbre(n.string, domain)'), 'ukulele tab timbre comes from the picking timbre helper');",
    'ukulele timbre assertion',
)

t_tech = read('dev/tests/b12-tab-techniques.js')
t_tech = sub_once(
    t_tech,
    "    console.log(`${checks} PASS / 0 FAIL`);",
    r"""    // 0.921 (B-137 волна 2, шаг 1): таб-нота звучит как щипок перебора своей
    // струны — громкость/яркость/панорама по струне, звон не короче переборного,
    // а приёмы (pm/staccato/dead/акцент/легато) поверх этой базы прежние.
    const pickOpts = (notes, domain, freqs, index = 0, total = 4, unit = 0.5) => run(
      `(() => {
        const ev = tabTechPerformance(__tech.notes, __tech.total)[__tech.index];
        const o = tabTechSoundOptions(ev, __tech.unit, __tech.freqs, 0, undefined, __tech.domain);
        if (!o) return null;
        const r = (v) => Math.round(v * 1e6) / 1e6;
        return { gain: r(o.gain), brightness: r(o.brightness), pan: r(o.pan), duration: r(o.duration), instrument: o.instrument || null, skipAttack: r(o.skipAttack || 0) };
      })()`,
      { notes, domain, freqs, index, total, unit },
    );
    const GTR_FREQS = [82.41, 110, 146.83, 196, 246.94, 329.63];
    const GTR_DOM = { instrument: 'guitar', strings: 6 };
    const UKE_DOM = { instrument: 'ukulele', strings: 4 };
    check('tab pick sound low string', pickOpts([note(0, 3)], GTR_DOM, GTR_FREQS),
      { gain: 0.24, brightness: 0.45, pan: -0.28, duration: 1.7, instrument: 'guitar', skipAttack: 0 });
    check('tab pick sound high string', pickOpts([note(0, 3, { string: 5 })], GTR_DOM, GTR_FREQS),
      { gain: 0.24, brightness: 0.95, pan: 0.28, duration: 1.7, instrument: 'guitar', skipAttack: 0 });
    check('tab pick sound ukulele top string', pickOpts([note(0, 3, { string: 3 })], UKE_DOM, GTR_FREQS),
      { gain: 0.24, brightness: 0.96, pan: 0.2, duration: 1.7, instrument: 'ukulele', skipAttack: 0 });
    check('tab pick sound pm stays short', pickOpts([note(0, 3, { string: 5, pm: true })], GTR_DOM, GTR_FREQS),
      { gain: 0.168, brightness: 0.475, pan: 0.28, duration: 0.175, instrument: 'guitar', skipAttack: 0 });
    check('tab pick sound staccato stays short', pickOpts([note(0, 3, { staccato: true })], GTR_DOM, GTR_FREQS),
      { gain: 0.24, brightness: 0.45, pan: -0.28, duration: 0.2, instrument: 'guitar', skipAttack: 0 });
    check('tab pick sound dead stays short', pickOpts([note(0, 3, { dead: true })], GTR_DOM, GTR_FREQS),
      { gain: 0.12, brightness: 0.95, pan: -0.28, duration: 0.07, instrument: 'guitar', skipAttack: 0 });
    check('tab pick sound heavy accent scales gain', pickOpts([note(0, 3, { accent: 2 })], GTR_DOM, GTR_FREQS),
      { gain: 0.384, brightness: 0.45, pan: -0.28, duration: 1.7, instrument: 'guitar', skipAttack: 0 });
    check('tab pick sound long written note keeps its length',
      pickOpts([note(0, 3, { dur: 8 })], GTR_DOM, GTR_FREQS, 0, 8),
      { gain: 0.24, brightness: 0.45, pan: -0.28, duration: 4, instrument: 'guitar', skipAttack: 0 });
    check('tab pick sound hammer destination is soft',
      pickOpts([note(0, 3, { string: 2, legato: true }), note(1, 5, { string: 2 })], GTR_DOM, GTR_FREQS, 1),
      { gain: 0.24, brightness: 0.65, pan: -0.056, duration: 1.7, instrument: 'guitar', skipAttack: 0.025 });
    console.log(`${checks} PASS / 0 FAIL`);""",
    'tab techniques pick-sound checks',
)

t_found = read('dev/tests/b12-tab-insert-foundation.js')
t_found = sub_once(
    t_found,
    "    check('точка и триоль меняют реальную длительность', scheduled[0].duration === 0.75 && Math.abs(scheduled[1].duration - 1/6) < 1e-9);",
    "    // 0.921 (B-137 волна 2): точка/триоль сдвигают моменты нот (startTime выше),\n"
    "    // а звон ноты — переборный 1.7 с, а не написанная длительность.\n"
    "    check('точка и триоль сдвигают моменты, звон переборный 1.7 с', scheduled[0].duration === 1.7 && scheduled[1].duration === 1.7 && scheduled[0].startTime === 10);",
    'foundation dotted/triplet duration',
)
t_found = sub_once(
    t_found,
    "    check('Drop D + капо 2: шестая открытая звучит E2, четверть в 6/8 длится 0.5 с', loadAccepted && scheduled.length === 1 && Math.abs(scheduled[0].freq - 82.4068892282) < 0.001 && scheduled[0].duration === 0.5);",
    "    check('Drop D + капо 2: шестая открытая звучит E2, звон переборный 1.7 с', loadAccepted && scheduled.length === 1 && Math.abs(scheduled[0].freq - 82.4068892282) < 0.001 && scheduled[0].duration === 1.7);",
    'foundation drop-d duration',
)

t_b136 = read('dev/tests/b136-sound-tab-parts.js')
t_b136 = sub_once(
    t_b136,
    """  check('guitar tab insert from player (trackId=null, active guitar track) also uses active track tuning/capo',
    tabGuitarCheck.gotNull.length === 3 &&
    tabGuitarCheck.gotNull.every((f, i) => Math.abs(f - tabGuitarCheck.expected[i]) < 1e-6),
    JSON.stringify(tabGuitarCheck));""",
    """  // 0.915: без явного trackId вставка играет в доменном (песенном) строе, а не активной дорожки.
  check('guitar tab insert from player (trackId=null) uses domain (song) tuning/capo, not active track',
    tabGuitarCheck.gotNull.length === 3 &&
    tabGuitarCheck.gotNull.every((f, i) => Math.abs(f - tabGuitarCheck.expectedLegacyStrings[i]) < 1e-6),
    JSON.stringify(tabGuitarCheck));""",
    'b136 null trackId expectation',
)
t_b136 = sub_once(
    t_b136,
    """      playTabNote(0, 2); // строй и капо активной (гитарной dadgad, капо 3) дорожки, лад 2
      pluckString = orig;
      var expectedD2 = window.__tabExpectedOpen[0] * Math.pow(2, 2/12);""",
    """      playTabNote(0, 2); // без trackId — доменный (песенный) строй, лад 2
      pluckString = orig;
      var expectedD2 = tabInsertStringFreqs(tabInsertDomainFrom(null))[0] * Math.pow(2, 2/12);""",
    'b136 single preview expectation',
)
t_b136 = sub_once(
    t_b136,
    "  check('playTabNote single tab-note preview uses active track tuning/capo with fret offset (no double capo)',",
    "  check('playTabNote single tab-note preview uses domain (song) tuning/capo with fret offset (no double capo)',",
    'b136 single preview label',
)
t_b136 = sub_once(
    t_b136,
    "    var open1 = noteToFrequency(window.__tabOpenNotes[1]) * Math.pow(2, ${idsInfo.guitarCapoVal}/12);",
    "    var open1 = tabInsertStringFreqs(tabInsertDomainFrom(null))[1]; // 0.915: домен без trackId — песенный строй",
    'b136 editor preview expectation',
)
t_b136 = sub_once(
    t_b136,
    "  check('tab note preview while editor open (tabPlayNoteAtEditor) uses track tuning/capo of guitar domain',",
    "  check('tab note preview while editor open (tabPlayNoteAtEditor) uses guitar domain (song) tuning/capo',",
    'b136 editor preview label',
)

# Проверяем, что инварианты не разорваны правками
assert html.count('tabPickStringTimbre') == 4, html.count('tabPickStringTimbre')
assert '{ gain: PART_TIMBRE.ukulele.gain, bright: PART_TIMBRE.ukulele.bright }' not in html
assert '· ver 0.921' in html and 'struchord-v921' in sw

# Записываем всё одним пакетом только когда все замены прошли
write('STRUCHORD.html', html)
write('sw.js', sw)
write('dev/tests/b39-ukulele-tab-0870.js', t_uke)
write('dev/tests/b12-tab-techniques.js', t_tech)
write('dev/tests/b12-tab-insert-foundation.js', t_found)
write('dev/tests/b136-sound-tab-parts.js', t_b136)
print('OK: STRUCHORD.html, sw.js и 4 тестовых файла пропатчены (B-137 волна 2, шаг 1 — звук табов).')
