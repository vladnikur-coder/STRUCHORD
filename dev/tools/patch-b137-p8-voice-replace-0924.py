#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""B-137 п.8 (отдельная волна по решению владельца, R8 final=yes) — подъём
громкости боя в конце ячейки, версия 0.924.

Наблюдение владельца (записано в 0.916): во время боя в гитарном режиме
к концу ячейки звук резко становится громче. Причина по коду: каждый удар
(D/U) — 6 голосов со звоном 1.4 с (STRUM_RING_SECONDS), а на настоящей
гитаре повторный удар по той же струне не добавляет второй голос поверх:
струна звучит заново. У нас хвосты прошлых ударов складывались с новыми
(на восьмых — примерно +40% по огибающей, на шестнадцатых — вдвое), а на
границе ячейки глушились за 40 мс — подъём с «обрубком».

Решения владельца на R8 (ask_user): объём — все голоса (бой, перебор,
табы, щелчки); способ — новый голос той же струны гасит прежний;
глушение на границе ячейки не менять. Замороженные «Партии» не трогаем.

Что сделано:
  • Голос получает stringKey (инструмент + номер струны): бой D/U и щелчок
    аккорда (strumChordDirectional/strumChord), щипок перебора
    (pluckSingleGuitarString), таб-ноты всех путей одним местом
    (tabTechSoundOptions), одиночные щелчки (playTabNote,
    tabPlayNoteAtEditor fallback).
  • pluckString: перед регистрацией нового голоса с stringKey гасит
    прежние ещё звучащие голоса той же струны ТОЙ ЖЕ дорожки за 40 мс точно
    с момента нового щипка (без джиттера граничного глушения) и пишет
    stringKey в реестр ringingVoices.
  • dampRingingVoicesAt: опциональный 6-й аргумент stringKey — строгий
    режим (та же струна + та же дорожка, trackId сравнивается строго,
    включая null превью); прежние вызовы (X, граница ячейки B-130/B-136)
    идут прежним путём без изменений.

Звук тембров, глушение на границе (keep_damp), формат песни и модель не
меняются. Партии (заморожены в B-136) свои голоса меткой не получают.

Тесты:
  • b130-guitar-player-sound-0910.js — ожидания звона внутри ячейки приведены
    к замене голоса (minSpan = шаг+фейд; порог второй ячейки > шага).
  • b12-tab-techniques.js — группа поведения 0.924: поддельные голоса в
    реестре (гасится только прежний голос той же струны и дорожки; чужая
    дорожка, чужая струна, отзвучавший и тихий хвосты не тронуты), метки
    stringKey у боя/перебора/табов в исходнике. Проверок номера версии нет.

Патч применяется один раз поверх 0.923; повторно на готовом 0.924 не запускать.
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

# --- dampRingingVoicesAt: режим замены голоса той же струны ---
html = sub_once(
    html,
    """function dampRingingVoicesAt(ctx, t, fadeTime = 0.035, trackId, onlyStrum) {
  ringingVoices.forEach((voice) => {
    // trackId null/undefined — глушим все дорожки (так работает X); иначе только указанную дорожку.
    if (trackId != null && voice.trackId !== trackId) return;""",
    """function dampRingingVoicesAt(ctx, t, fadeTime = 0.035, trackId, onlyStrum, stringKey) {
  ringingVoices.forEach((voice) => {
    // 0.924 (B-137 п.8): режим замены струны — только та же струна И та же
    // дорожка (trackId сравниваем строго, включая null превью: чужая
    // дорожка — другой инструмент, её струны не глушим).
    if (stringKey != null) {
      if (voice.stringKey !== stringKey || voice.trackId !== trackId) return;
    } else if (trackId != null && voice.trackId !== trackId) return;
    // trackId null/undefined — глушим все дорожки (так работает X); иначе только указанную дорожку.""",
    'damp stringKey filter',
)
html = sub_once(
    html,
    """    const jitter = Math.random() * 0.02;
    const localFade = fadeTime * (0.85 + Math.random() * 0.3);""",
    """    // 0.924: замена голоса — точно в момент нового щипка и ровно fadeTime,
    // без джиттера граничного глушения (иначе до 20 мс старый голос звучал
    // бы в полную силу поверх нового).
    const jitter = stringKey != null ? 0 : Math.random() * 0.02;
    const localFade = stringKey != null ? fadeTime : fadeTime * (0.85 + Math.random() * 0.3);""",
    'damp stringKey timing',
)

# --- pluckString: гашение прежнего голоса струны + stringKey в реестр ---
html = sub_once(
    html,
    """  // Регистрируем голос в реестре звенящих струн — по нему потом сможем
  // резко приглушить звук, если встретится X (глушение ладонью).
  ringingVoices.push({
    env,
    src,
    startTime,
    trackId: b39GuitarTrackId,""",
    """  // 0.924 (B-137 п.8): новый голос по той же струне той же дорожки гасит
  // прежний голос этой струны за 40 мс — на настоящей гитаре повторный удар
  // по струне не добавляет второй голос поверх, поэтому хвосты больше не
  // складываются в подъём громкости к концу ячейки.
  if (opts.stringKey) dampRingingVoicesAt(ctx, startTime, 0.04, b39GuitarTrackId, false, opts.stringKey);
  // Регистрируем голос в реестре звенящих струн — по нему потом сможем
  // резко приглушить звук, если встретится X (глушение ладонью).
  ringingVoices.push({
    env,
    src,
    startTime,
    trackId: b39GuitarTrackId,
    stringKey: opts.stringKey || null,""",
    'pluckString replace voice',
)

# --- метка струны: таб-ноты (все пути через tabTechSoundOptions) ---
html = sub_once(
    html,
    """    instrument: domain && domain.instrument ? domain.instrument : undefined,
    sound,""",
    """    instrument: domain && domain.instrument ? domain.instrument : undefined,
    stringKey: (domain && domain.instrument ? domain.instrument : 'guitar') + ':' + n.string,
    sound,""",
    'tab stringKey',
)

# --- метка струны: одиночный щелчок playTabNote ---
html = sub_once(
    html,
    "pluckString(ctx, { freq, startTime: ctx.currentTime + 0.01, gain: pick.gain, duration: pick.duration, brightness: pick.brightness, pan: pick.pan, instrument: noteDomain.instrument });",
    "pluckString(ctx, { freq, startTime: ctx.currentTime + 0.01, gain: pick.gain, duration: pick.duration, brightness: pick.brightness, pan: pick.pan, instrument: noteDomain.instrument, stringKey: (noteDomain.instrument || 'guitar') + ':' + stringIdx });",
    'playTabNote stringKey',
)

# --- метка струны: запасной щелчок редактора табов ---
html = sub_once(
    html,
    """    gain: pick.gain,
    duration: pick.duration,
    brightness: pick.brightness,
    pan: pick.pan,
    ...(sound ? { sound } : {}),""",
    """    gain: pick.gain,
    duration: pick.duration,
    brightness: pick.brightness,
    pan: pick.pan,
    stringKey: ((domain && domain.instrument) || 'guitar') + ':' + stringIdx,
    ...(sound ? { sound } : {}),""",
    'editor click stringKey',
)

# --- метка струны: щелчок аккорда strumChord ---
html = sub_once(
    html,
    """      gain,
      pan,
      brightness,
      isStrum: true,
      instrument: isUke ? 'ukulele' : 'guitar',
    });
  });
}

// 0.776: звук клавишных и аккомпанемент вынесены в отдельные файлы""",
    """      gain,
      pan,
      brightness,
      isStrum: true,
      instrument: isUke ? 'ukulele' : 'guitar',
      stringKey: (isUke ? 'ukulele' : 'guitar') + ':' + stringIndex,
    });
  });
}

// 0.776: звук клавишных и аккомпанемент вынесены в отдельные файлы""",
    'strumChord stringKey',
)

# --- метка струны: бой D/U strumChordDirectional ---
html = sub_once(
    html,
    """      gain,
      pan,
      brightness,
      isStrum: true,
      instrument: isUke ? 'ukulele' : 'guitar',
    });
  });
}

// \"Глушение\" (X в бое)""",
    """      gain,
      pan,
      brightness,
      isStrum: true,
      instrument: isUke ? 'ukulele' : 'guitar',
      stringKey: (isUke ? 'ukulele' : 'guitar') + ':' + stringIndex,
    });
  });
}

// \"Глушение\" (X в бое)""",
    'strumDirectional stringKey',
)

# --- метка струны: щипок перебора pluckSingleGuitarString ---
html = sub_once(
    html,
    "pluckString(ctx, { freq, startTime, duration, gain: baseGain, pan, brightness, instrument: isUke ? 'ukulele' : 'guitar' });",
    "pluckString(ctx, { freq, startTime, duration, gain: baseGain, pan, brightness, instrument: isUke ? 'ukulele' : 'guitar', stringKey: (isUke ? 'ukulele' : 'guitar') + ':' + stringIndex });",
    'pick stringKey',
)

# --- версия приложения в шапке (пара к sw.js ниже) ---
html = sub_once(html, '· ver 0.923', '· ver 0.924', 'visible version')

# =====================================================================
# 2. sw.js — имя кэша той же версией
# =====================================================================
sw = read('sw.js')
sw = sub_once(sw, "const CACHE_NAME = 'struchord-v923';", "const CACHE_NAME = 'struchord-v924';", 'CACHE_NAME')

# =====================================================================
# 3. Тесты
# =====================================================================
t_tech = read('dev/tests/b12-tab-techniques.js')
t_tech = sub_once(
    t_tech,
    "    console.log(`${checks} PASS / 0 FAIL`);",
    r"""    // 0.924 (B-137 п.8): новый голос той же струны гасит прежний голос той
    // же струны и дорожки; чужие дорожки/струны и отзвучавшие хвосты не тронуты.
    {
      const htmlSrcP8 = fs.readFileSync(path.join(__dirname, '../../STRUCHORD.html'), 'utf8');
      check('p8 strum/pick/tab tag stringKey',
        htmlSrcP8.split("stringKey: (isUke ? 'ukulele' : 'guitar') + ':' + stringIndex").length === 4
        && htmlSrcP8.includes("stringKey: (domain && domain.instrument ? domain.instrument : 'guitar') + ':' + n.string"), true);
      const res = run(`(() => {
        const mk = (o) => Object.assign({
          env: { gain: { calls: [], cancelScheduledValues(t) { this.calls.push(['cancel', t]); }, setValueAtTime(vv, t) { this.calls.push(['set', vv, t]); }, exponentialRampToValueAtTime(vv, t) { this.calls.push(['ramp', vv, t]); } } },
          src: { stops: [], stop(t) { this.stops.push(t); } },
          startTime: 0, attackEnd: 0.006, peakGain: 0.22, floorGain: 0.0006, decayEnd: 10,
          trackId: 't1', stringKey: 'guitar:2', isStrum: true,
        }, o || {});
        const saved = ringingVoices.slice();
        const a = mk({});
        const b = mk({ trackId: 't2' });
        const c = mk({ stringKey: 'guitar:5' });
        const d = mk({ decayEnd: 0.5 });
        const e = mk({ decayEnd: 1.0, attackEnd: 0 });
        ringingVoices.length = 0;
        ringingVoices.push(a, b, c, d, e);
        dampRingingVoicesAt({}, 1, 0.04, 't1', false, 'guitar:2');
        const out = [a, b, c, d, e].map((v) => ({ calls: v.env.gain.calls.length, stops: v.src.stops.length, decayEnd: v.decayEnd }));
        ringingVoices.length = 0;
        saved.forEach((v) => ringingVoices.push(v));
        return out;
      })()`, null);
      check('p8 replace damps only same string+track voice',
        res[0].calls === 3 && res[0].stops === 1 && Math.abs(res[0].decayEnd - 1.04) < 1e-9, true);
      check('p8 other track untouched', res[1].calls === 0 && res[1].stops === 0, true);
      check('p8 other string untouched', res[2].calls === 0 && res[2].stops === 0, true);
      check('p8 decayed voices untouched', res[3].calls === 0 && res[4].calls === 0, true);
    }
    console.log(`${checks} PASS / 0 FAIL`);""",
    'p8 checks',
)

# Проверяем, что инварианты не разорваны правками
assert 'stringKey' in html and '· ver 0.924' in html and 'struchord-v924' in sw

# --- ожидания b130 под новую логику (контракт "звон без обрыва" заменён п.8) ---
t_b130 = read('dev/tests/b130-guitar-player-sound-0910.js')
t_b130 = sub_once(
    t_b130,
    """ *  4. Звон внутри ячейки естественный; на стыке ячейки старый хвост главной дорожки""",
    """ *  4. Звон внутри ячейки естественный, но повторный удар по той же струне гасит
 *     прежний голос этой струны за ~40 мс (0.924, B-137 п.8: без этого хвосты
 *     складывались и громкость росла к концу ячейки); на стыке ячейки старый хвост главной дорожки""",
    'b130 header note',
)
t_b130 = sub_once(
    t_b130,
    "cell2NaturalRing: cell2Main.length > 0 && Math.min(...cell2Main.map((v) => v.decayEnd - v.startTime)) > 0.3,",
    "cell2NaturalRing: cell2Main.length > 0 && Math.min(...cell2Main.map((v) => v.decayEnd - v.startTime)) > 0.25,",
    'b130 cell2 threshold',
)
t_b130 = sub_once(
    t_b130,
    """assert(report.sixCellNatural.minSpan >= 0.8, `внутри ячейки струны звенят естественно, без обрыва между ударами (minSpan=${report.sixCellNatural.minSpan} с)`);""",
    """// 0.924 (B-137 п.8): прежний контракт «звон без обрыва между ударами» заменён
// заменой голоса: удар по струне гасит прежний голос за 40 мс, поэтому минимум
// по span — шаг рисунка (0,25 с при 120 BPM и subdivision 2) плюс фейд.
assert(report.sixCellNatural.minSpan >= 0.27, `повторный удар заменяет голос струны по п.8: минимальный span = шаг+фейд (minSpan=${report.sixCellNatural.minSpan} с)`);""",
    'b130 minSpan expectation',
)
t_b130 = sub_once(
    t_b130,
    """assert(b.cell2MainCount > 0 && b.cell2StartsNotEarly && b.cell2NaturalRing, 'голоса 2-й ячейки стартуют на стыке и звенят естественно');""",
    """assert(b.cell2MainCount > 0 && b.cell2StartsNotEarly && b.cell2NaturalRing, 'голоса 2-й ячейки стартуют на стыке; D заменён U по п.8 (span>шага), последний удар звенит полноценно');""",
    'b130 cell2 message',
)

# Записываем всё одним пакетом только когда все замены прошли
write('STRUCHORD.html', html)
write('sw.js', sw)
write('dev/tests/b12-tab-techniques.js', t_tech)
write('dev/tests/b130-guitar-player-sound-0910.js', t_b130)
print('OK: STRUCHORD.html, sw.js и тестовый файл пропатчены (B-137 п.8 — замена голоса струны).')
