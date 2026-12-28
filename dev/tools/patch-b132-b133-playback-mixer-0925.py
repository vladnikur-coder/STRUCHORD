#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""B-132 + B-133 (одна связанная волна по ROADMAP | 35 |, | 36 |) — роли кнопок
транспорта, меню «Плейбек» и микшер внутри него, версия 0.925.

Решения владельца на R8 (ask_user, final=yes):
  • Кнопка «Микшер» отвечает за выбор инструмента: панель дорожек показывает
    только список выбора активной дорожки (без ползунков/M/S), меню ⋯ дорожки
    (строй/капо/удаление) сохраняется; модель дорожек и их звук не меняются.
  • Кнопка «Плейбек» (бывш. фоновое аудио) видна всегда; пустое меню без
    записи показывает загрузку и микшер (строка плейбека серая).
  • Микшер внутри «Плейбека» — ровно 3 строки прежнего вида: инструмент
    (активная дорожка), плейбек (meta.volume/mute/solo), метроном
    (metronomeVolume/setMetronomeMuted); у каждой свои M/S. Соло метронома
    гасит гитары (живые шины + планирование), клавиши (модуль) и плейбек.
  • «Масштаб волны» — сразу под рисунком волны; подсказка жестов — одна
    короткая строка под масштабом (без спойлера).
  • Старая скорость (#btSpeed) удалена полностью, включая поле модели:
    сохранённые со скоростью ≠100% песни звучат на 100% (новая скорость —
    будущая B-135). Часы медиа и playbackRate — единица.

Тесты (ожидания приведены к новому поведению, проверок номера версии нет):
  • b122-audio-sync-0823: секции про ползунок скорости заменены контрактом
    0.925 (скорость игнорируется, буферный путь на 100%, btSpeed/btVolume нет,
    микшер в меню).
  • b122-audio-track-sync-0811: кнопка транспорта всегда видна, btMixerBlock
    нет, темп точки без «→ played».
  • b123-live-mix-0838: M/S/громкость плейбека выбираются в микшере меню.
  • b124-backing-panel-design-0839 (браузерный): замеры микшера в меню,
    масштаб сразу под волной, подсказка одной строкой без спойлера.

Патч применяется один раз поверх 0.924; повторно на готовом 0.925 не запускать.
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

# --- соло метронома: планирование и живые шины гитар ---
html = sub_once(
    html,
    """function b39TrackGain(state, track) {
  const btSolo = backingSoloActive();""",
    """function b39TrackGain(state, track) {
  if (window.__b39MetronomeSolo) return 0; // 0.925: соло метронома (микшер «Плейбека»)
  const btSolo = backingSoloActive();""",
    'metro solo track gain',
)
html = sub_once(
    html,
    """function b39TrackNodeGain(trackId) {
  const T = window.StruChordTracks;
  const state = T ? T.state() : null;
  const track = state ? state.tracks.find((t) => t.id === trackId) : null;
  if (!state || !track) return 0;""",
    """function b39TrackNodeGain(trackId) {
  if (window.__b39MetronomeSolo) return 0; // 0.925: соло метронома
  const T = window.StruChordTracks;
  const state = T ? T.state() : null;
  const track = state ? state.tracks.find((t) => t.id === trackId) : null;
  if (!state || !track) return 0;""",
    'metro solo node gain',
)

# --- метроном для микшера: тот же контур, что у транспорта ---
html = sub_once(
    html,
    """  window.b39SetTrackLiveVolume = b39SetTrackLiveVolume;
} catch (_) {}""",
    """  window.b39SetTrackLiveVolume = b39SetTrackLiveVolume;
} catch (_) {}
// 0.925 (B-132+B-133): метроном для микшера «Плейбека» — громкость и муть те
// же, что у транспорта (setMetronomeVolume/setMetronomeMuted); флаг соло
// читают живые шины гитар, клавиши и фоновая запись.
try {
  window.__b39Metronome = {
    get volume() { return metronomeVolume; },
    setVolume: setMetronomeVolume,
    get muted() { return metronomeMuted; },
    setMuted: setMetronomeMuted,
  };
  window.__b39MetronomeSolo = false;
} catch (_) {}""",
    'metronome API exposure',
)

# --- панель: выбор инструмента вместо микшера дорожек ---
html = sub_once(
    html,
    "head.appendChild(el('strong', '', 'Микшер'));",
    "head.appendChild(el('strong', '', 'Инструмент'));",
    'panel title',
)
html = sub_once(
    html,
    "if (label) label.textContent = 'Микшер';",
    "if (label) label.textContent = 'Инструмент';",
    'panel button label',
)
# строка дорожки: убираем ползунок громкости и M/S из панели выбора
html = sub_once(
    html,
    """    var vol = el('input', 'b39-vol');
    vol.type = 'range'; vol.min = '0'; vol.max = '100'; vol.step = '1';
    vol.value = String(track.volume);
    vol.setAttribute('aria-label', 'Громкость ' + track.name);
    // 0.838: протяжка — звук идёт сразу (модель не трогаем до отпускания:
    // правило 60 fps и одна запись в историю на жест).
    vol.addEventListener('input', function () {
      if (typeof HOST.b39SetTrackLiveVolume === 'function') HOST.b39SetTrackLiveVolume(track.id, vol.value);
    });
    vol.addEventListener('change', function () {
      if (typeof HOST.b39SetTrackLiveVolume === 'function') HOST.b39SetTrackLiveVolume(track.id, null);
      var t = T(); if (t) t.setVolume(track.id, vol.value);
    });

    var ms = el('div', 'b39-ms');
    var m = el('button', '', 'M');
    m.type = 'button'; m.setAttribute('aria-label', 'Мьют ' + track.name);
    m.setAttribute('aria-pressed', track.mute ? 'true' : 'false');
    m.addEventListener('click', function () {
      var t = T(); if (!t) return;
      var cur = t.track(track.id);
      t.setMute(track.id, !(cur && cur.mute));
      if (typeof HOST.applyLiveTrackMix === 'function') HOST.applyLiveTrackMix();
    });
    var s = el('button', '', 'S');
    s.type = 'button'; s.setAttribute('aria-label', 'Соло ' + track.name);
    s.setAttribute('aria-pressed', track.solo ? 'true' : 'false');
    s.addEventListener('click', function () {
      var t = T(); if (!t) return;
      var cur = t.track(track.id);
      t.setSolo(track.id, !(cur && cur.solo));
      if (typeof HOST.applyLiveTrackMix === 'function') HOST.applyLiveTrackMix();
    });
    ms.appendChild(m); ms.appendChild(s);
""",
    """    // 0.925 (B-132): громкость и M/S дорожки живут теперь в микшере
    // «Плейбека» (только активная дорожка); здесь строка лишь выбирает её.
""",
    'panel row without vol/ms',
)
html = sub_once(
    html,
    """    row.appendChild(handle);
    row.appendChild(select);
    row.appendChild(vol);
    row.appendChild(ms);
    row.appendChild(dots);""",
    """    row.appendChild(handle);
    row.appendChild(select);
    row.appendChild(dots);""",
    'panel row appends',
)
html = sub_once(
    html,
    '    panel.appendChild(btBlock);',
    '    // 0.925: btBlock в панель не ставится — плейбек живёт в своём меню.',
    'panel btBlock append',
)

# --- кнопка «Плейбек»: название (видимость — в syncMixerUi ниже) ---
html = sub_once(
    html,
    "btTransportBtn.setAttribute('title', 'Фоновое аудио: волна и синхронизация по тактам');",
    "btTransportBtn.setAttribute('title', 'Плейбек: волна и синхронизация по тактам');",
    'playback btn title',
)
html = sub_once(
    html,
    "btTransportBtn.setAttribute('aria-label', 'Открыть фоновое аудио и синхронизацию по тактам');",
    "btTransportBtn.setAttribute('aria-label', 'Открыть плейбек: волну и синхронизацию по тактам');",
    'playback btn aria',
)

# --- модель записи: поле скорости больше не сохраняется ---
html = sub_once(
    html,
    'speed: clamp(Number(input.speed) || 1, .5, 1.5),\n      ',
    '',
    'cleanMeta drops speed',
)

# --- меню «Плейбек»: пустое состояние с микшером ---
html = sub_once(
    html,
    """if(!meta){drawer.innerHTML='<div class="bt-empty"><strong>Фоновое аудио</strong><p>Загрузите аудиозапись, затем поставьте точки синхронизации на границах тактов.</p><button type="button" class="bt-btn bt-btn--accent" data-bt-action="load">Выбрать аудио</button></div>';drawer.querySelector('[data-bt-action="load"]').onclick=chooseFile;return;}""",
    """if(!meta){drawer.innerHTML='<div class="bt-empty"><strong>Плейбек</strong><p>Загрузите аудиозапись, затем поставьте точки синхронизации на границах тактов.</p><button type="button" class="bt-btn bt-btn--accent" data-bt-action="load">Выбрать аудио</button></div><section class="bt-block" aria-label="Микшер"><h3 class="bt-block-title">Микшер</h3><div id="btMixerRows"></div></section>';drawer.querySelector('[data-bt-action="load"]').onclick=chooseFile;syncMixerUi();return;}""",
    'empty drawer with mixer',
)

# --- меню «Плейбек»: масштаб под волной, подсказка одной строкой, микшер ---
html = sub_once(
    html,
    """      +`<div class="bt-wave-viewport" id="btWaveViewport"><div class="bt-wave-space" id="btWaveSpace"><canvas id="btWaveCanvas" class="bt-wave-canvas" aria-label="Звуковая волна, тактовая сетка и точки синхронизации"></canvas></div><div class="bt-wave-playhead-overlay" aria-hidden="true"><div class="bt-wave-playhead" id="btPlayheadCursor"></div></div></div>`
      +`<div class="bt-hint"><p class="bt-hint-text">Перетаскивайте верхний маркер такта, чтобы поставить или сдвинуть точку синхронизации. Масштаб меняется щипком или колесом с Ctrl.</p>`
      +`<details class="bt-hint-more"><summary>Ещё жесты</summary><p>Перетаскивание с Option/Alt сдвигает всю запись относительно сетки, в том числе за её края.</p></details></div>`
      +`<section class="bt-block" aria-label="Воспроизведение"><h3 class="bt-block-title">Воспроизведение</h3><div class="bt-row">`
      +`<button type="button" class="bt-btn" data-bt-action="preview" ${!audio||missingAudio||playbackState.isPlaying?'disabled':''}>${audio&&!audio.paused?'Пауза MP3':'▶ Прослушать MP3'}</button>`
      +`<output id="btPlayhead" class="bt-readout" aria-live="off">${secText(audio&&audio.currentTime||0)}</output>`
      +`<label class="bt-field-inline"><span>Скорость</span><input id="btSpeed" class="bt-range" type="range" min="50" max="150" value="${Math.round(meta.speed*100)}"><output>${Math.round(meta.speed*100)}%</output></label>`
      +`<label class="bt-field-inline"><span>Громкость</span><input id="btVolume" class="bt-range" type="range" min="0" max="100" value="${meta.volume}"></label>`
      +`</div></section>`
      +`<section class="bt-block" aria-label="Масштаб волны"><h3 class="bt-block-title">Масштаб волны</h3><div class="bt-row">`
      +`<input id="btZoom" class="bt-range bt-range--wide" type="range" min="50" max="10000" value="${Math.round(waveZoom*100)}" aria-label="Масштаб волны">`
      +`<output id="btZoomOut" class="bt-readout">${Math.round(waveZoom*100)}%</output>`
      +`</div></section>`""",
    """      +`<div class="bt-wave-viewport" id="btWaveViewport"><div class="bt-wave-space" id="btWaveSpace"><canvas id="btWaveCanvas" class="bt-wave-canvas" aria-label="Звуковая волна, тактовая сетка и точки синхронизации"></canvas></div><div class="bt-wave-playhead-overlay" aria-hidden="true"><div class="bt-wave-playhead" id="btPlayheadCursor"></div></div></div>`
      +`<section class="bt-block" aria-label="Масштаб волны"><h3 class="bt-block-title">Масштаб волны</h3><div class="bt-row">`
      +`<input id="btZoom" class="bt-range bt-range--wide" type="range" min="50" max="10000" value="${Math.round(waveZoom*100)}" aria-label="Масштаб волны">`
      +`<output id="btZoomOut" class="bt-readout">${Math.round(waveZoom*100)}%</output>`
      +`</div></section>`
      +`<p class="bt-hint-text">Маркер такта — точка синхронизации; масштаб — щипок или Ctrl+колесо; Option/Alt+перетаскивание сдвигает всю запись.</p>`
      +`<section class="bt-block" aria-label="Микшер"><h3 class="bt-block-title">Микшер</h3><div id="btMixerRows">${btMixerMarkup()}</div></section>`
      +`<section class="bt-block" aria-label="Воспроизведение"><h3 class="bt-block-title">Воспроизведение</h3><div class="bt-row">`
      +`<button type="button" class="bt-btn" data-bt-action="preview" ${!audio||missingAudio||playbackState.isPlaying?'disabled':''}>${audio&&!audio.paused?'Пауза MP3':'▶ Прослушать MP3'}</button>`
      +`<output id="btPlayhead" class="bt-readout" aria-live="off">${secText(audio&&audio.currentTime||0)}</output>`
      +`</div></section>`""",
    'drawer order zoom mixer',
)

# --- привязки старой скорости/громкости меню больше не нужны ---
html = sub_once(
    html,
    """    const speed=drawer.querySelector('#btSpeed');speed.oninput=()=>{meta.speed=Number(speed.value)/100;speed.nextElementSibling.value=speed.value+'%';refreshPointTempoLabels();if(playbackState.isPlaying)restartBackingForSpeed();else{applyBackingVolume();if(audio)audio.playbackRate=meta.speed;}drawWave();};speed.onchange=captureEdit;
    drawer.querySelector('#btVolume').oninput=e=>{meta.volume=Number(e.target.value);applyBackingVolume();syncMixerUi();};drawer.querySelector('#btVolume').onchange=captureEdit;""",
    """    // 0.925: громкость записи — ползунок микшера выше; старой скорости нет.""",
    'drawer old bindings removed',
)

# --- микшер: разметка и привязки трёх строк (перед syncMixerUi) ---
html = sub_once(
    html,
    '  function syncMixerUi(){',
    """  // 0.925 (B-132+B-133): микшер внутри «Плейбека» — ровно 3 строки прежнего
  // вида панели дорожек: инструмент (активная дорожка), плейбек, метроном.
  // Громкость инструмента сознательно ведёт только активную дорожку.
  function btMixerMarkup() {
    const T = window.StruChordTracks;
    const st = T && T.state ? T.state() : null;
    const active = st && st.tracks ? st.tracks.find((t) => t.id === st.activeTrackId) : null;
    const metro = window.__b39Metronome || null;
    const metroVol = metro ? Math.round((Number(metro.volume) || 0) * 100) : 80;
    const row = (kind, name, vol, mute, solo, disabled) => `<div class="b39-row bt-mixer-row" data-mix-row="${kind}">`
      +`<span class="b39-dot" aria-hidden="true"></span><span class="b39-name">${escapeHtml(name)}</span>`
      +`<input class="b39-vol" type="range" min="0" max="100" step="1" value="${vol}" data-mix-vol="${kind}" aria-label="Громкость: ${escapeHtml(name)}"${disabled ? ' disabled' : ''}>`
      +`<div class="b39-ms"><button type="button" data-mix-mute="${kind}" aria-pressed="${mute ? 'true' : 'false'}" aria-label="Мьют: ${escapeHtml(name)}"${disabled ? ' disabled' : ''}>M</button>`
      +`<button type="button" data-mix-solo="${kind}" aria-pressed="${solo ? 'true' : 'false'}" aria-label="Соло: ${escapeHtml(name)}"${disabled ? ' disabled' : ''}>S</button></div></div>`;
    return row('instrument', active ? ('Инструмент · ' + active.name) : 'Инструмент', active ? Math.round(Number(active.volume) || 0) : 100, !!(active && active.mute), !!(active && active.solo), !active)
      + row('playback', 'Плейбек', meta ? Math.round(Number(meta.volume) || 0) : 100, !!(meta && meta.mute), !!(meta && meta.solo), !meta)
      + row('metronome', 'Метроном', metroVol, !!(metro && metro.muted), !!window.__b39MetronomeSolo, false);
  }
  function bindBtMixerRows(scope) {
    if (!scope || !scope.querySelectorAll) return;
    const T = window.StruChordTracks;
    const activeTrack = () => {
      const s = T && T.state ? T.state() : null;
      return s && s.tracks ? s.tracks.find((t) => t.id === s.activeTrackId) : null;
    };
    const bindVol = (kind, onInput, onChange) => {
      const el = scope.querySelector(`[data-mix-vol="${kind}"]`);
      if (!el) return;
      el.oninput = () => onInput(Number(el.value) || 0);
      el.onchange = () => onChange(Number(el.value) || 0);
    };
    const bindMs = (kind, onMute, onSolo) => {
      const m = scope.querySelector(`[data-mix-mute="${kind}"]`);
      const s = scope.querySelector(`[data-mix-solo="${kind}"]`);
      if (m) m.onclick = () => { onMute(); syncMixerUi(); };
      if (s) s.onclick = () => { onSolo(); syncMixerUi(); };
    };
    bindVol('instrument',
      (v) => { const tr = activeTrack(); if (tr && typeof b39SetTrackLiveVolume === 'function') b39SetTrackLiveVolume(tr.id, v); },
      (v) => { const tr = activeTrack(); if (!tr) return; if (typeof b39SetTrackLiveVolume === 'function') b39SetTrackLiveVolume(tr.id, null); if (T && T.setVolume) T.setVolume(tr.id, v); });
    bindMs('instrument',
      () => { const tr = activeTrack(); if (tr && T && T.setMute) T.setMute(tr.id, !tr.mute); if (typeof applyLiveTrackMix === 'function') applyLiveTrackMix(); },
      () => { const tr = activeTrack(); if (tr && T && T.setSolo) T.setSolo(tr.id, !tr.solo); if (typeof applyLiveTrackMix === 'function') applyLiveTrackMix(); });
    bindVol('playback',
      (v) => { if (meta) { meta.volume = v; applyBackingVolume(); } },
      () => { if (meta) captureEdit(); });
    bindMs('playback',
      () => { if (meta) { meta.mute = !meta.mute; applyBackingVolume(); captureEdit(); } },
      () => { if (meta) { meta.solo = !meta.solo; applyBackingVolume(); if (typeof applyLiveTrackMix === 'function') applyLiveTrackMix(); captureEdit(); } });
    const metro = window.__b39Metronome || null;
    bindVol('metronome',
      (v) => {
        if (metro) { metro.setMuted(false); metro.setVolume(v / 100); }
        const t = document.getElementById('metronomeVolume');
        if (t) t.value = String(v);
      },
      () => {});
    bindMs('metronome',
      () => { if (metro) metro.setMuted(!metro.muted); },
      () => {
        window.__b39MetronomeSolo = !window.__b39MetronomeSolo;
        if (typeof applyLiveTrackMix === 'function') applyLiveTrackMix();
        applyBackingVolume();
      });
  }
  function syncMixerUi(){""",
    'mixer markup helpers',
)

# --- syncMixerUi: кнопка всегда видна, строки — в меню ---
old_sync_start = html.index('  function syncMixerUi(){')
old_sync_end = html.index('  function isSolo(){', old_sync_start)
old_sync = html[old_sync_start:old_sync_end]
new_sync = """  function syncMixerUi(){
    // 0.925: кнопка «Плейбек» видна всегда (пропавшая запись — только метка
    // is-missing); строки микшера живут в самом меню, не в панели дорожек.
    const btn=$('btTransportBtn');
    if(btn){ btn.hidden=false; btn.classList.toggle('is-missing', !!meta && !!missingAudio); }
    const rows=$('btMixerRows');
    if(rows){ rows.innerHTML=btMixerMarkup(); bindBtMixerRows(rows); }
  }
"""
html = html[:old_sync_start] + new_sync + html[old_sync_end:]

# --- соло метронома глушит и фоновую запись ---
html = sub_once(
    html,
    "function mainAudible(){return !!meta&&!meta.mute&&meta.volume>0&&(!hasOtherSolo()||meta.solo);}",
    "function mainAudible(){return !!meta&&!meta.mute&&meta.volume>0&&(!hasOtherSolo()||meta.solo)&&!window.__b39MetronomeSolo;}",
    'metro solo backing',
)

# --- скорость удалена из часов медиа: все оставшиеся чтения = единица ---
n_speed = html.count('meta.speed')
html = html.replace('meta.speed', '1')
assert 'meta.speed' not in html

# --- версия приложения в шапке (пара к sw.js ниже) ---
html = sub_once(html, '· ver 0.924', '· ver 0.925', 'visible version')

# =====================================================================
# 2. keyboard-audio.js — соло метронома для клавишных дорожек
# =====================================================================
ka = read('keyboard-audio.js')
ka = sub_once(
    ka,
    """    function effectiveGain(state, track) {
      if (!track || track.mute) return 0;""",
    """    function effectiveGain(state, track) {
      if (typeof window !== 'undefined' && window.__b39MetronomeSolo) return 0; // 0.925: соло метронома
      if (!track || track.mute) return 0;""",
    'keys metro solo guard',
)

# =====================================================================
# 3. sw.js — имя кэша той же версией
# =====================================================================
sw = read('sw.js')
sw = sub_once(sw, "const CACHE_NAME = 'struchord-v924';", "const CACHE_NAME = 'struchord-v925';", 'CACHE_NAME')

# =====================================================================
# 4. Тесты под новое поведение
# =====================================================================
# --- b122-audio-track-sync-0811 ---
t1 = read('dev/tests/b122-audio-track-sync-0811.js')
t1 = sub_once(
    t1,
    """    check('drawer and transport control are present; no-audio state hides transport button', () => {
      assert(w.document.getElementById('btDrawer'));
      assert(w.document.getElementById('btMixerBlock'));
      assert(w.document.getElementById('btTransportBtn').hidden);
    });""",
    """    check('drawer present; transport Playback button always visible (0.925)', () => {
      assert(w.document.getElementById('btDrawer'));
      assert.strictEqual(w.document.getElementById('btMixerBlock'), null, 'строка записи переехала в микшер меню');
      assert(!w.document.getElementById('btTransportBtn').hidden, 'кнопка «Плейбек» видна всегда');
    });""",
    'b122track button',
)
t1 = sub_once(
    t1,
    """      const speed = w.document.getElementById('btSpeed');
      speed.value = '80'; speed.dispatchEvent(new w.Event('input', { bubbles: true }));
      assert.strictEqual(intervalBpm.textContent, '80.0 → 64.0 BPM', 'tempo label reflects the selected playback rate');
      speed.value = '100'; speed.dispatchEvent(new w.Event('input', { bubbles: true }));""",
    """      assert.strictEqual(w.document.getElementById('btSpeed'), null, '0.925: ползунка скорости больше нет');
      assert.strictEqual(intervalBpm.textContent, '80.0 BPM', 'tempo label at fixed 100% rate');""",
    'b122track speed',
)

t1 = sub_once(
    t1,
    """    check('50 percent speed scales scheduler BPM and duration without pitch shifting', () => {
      const slow = bt.resolveScheduledEvent(null, 0, 0, 0, 0, 0, 10, 4, '4/4', 120);
      assert.strictEqual(slow.bpm, 40);
      assert.strictEqual(slow.dur, 6);
      assert.strictEqual(bt.isSolo(), true);
    });""",
    """    check('0.925: saved 50% speed ignored — scheduler BPM/duration at native rate', () => {
      const slow = bt.resolveScheduledEvent(null, 0, 0, 0, 0, 0, 10, 4, '4/4', 120);
      assert.strictEqual(slow.bpm, 80);
      assert.strictEqual(slow.dur, 3);
      assert.strictEqual(bt.isSolo(), true);
    });""",
    'b122track native bpm',
)

# --- b122-audio-sync-0823: шапка и секции 4–6 заменены контрактом 0.925 ---
t2 = read('dev/tests/b122-audio-sync-0823.js')
t2 = sub_once(
    t2,
    """//   4. На скорости ≠ 100 % ноль модели уточняется ИЗМЕРЕНИЕМ, а не
//      намерением: медиана проб, затем один сдвиг сетки, если опоздание
//      крупное (> 90 мс).
//   5. Догон тихий: одна поправка скорости не чаще раза в 2,5 с, шаг ±0,8 %,
//      и НИ ОДНОЙ периодической перестановки currentTime (это и было
//      причиной «диких фризов»).
//   6. Крупный разъезд (> 350 мс) — песня один раз ждёт запись (cut), запись
//      не переставляется.""",
    """//   4. 0.925 (B-132+B-133): старая скорость записи удалена полностью —
//      сохранённая speed≠100% игнорируется, запись идёт буфером на 100%,
//      ползунка #btSpeed в меню нет, громкость записи — ползунок микшера.""",
    'b122sync header',
)
sec_a = t2.index('    // ── 4. Скорость ≠ 100 %')
sec_b = t2.index("    w.eval('playbackState.isPlaying = false');", sec_a)
new_sec = """    // ── 4. 0.925 (B-132+B-133): старая скорость удалена полностью ─────────
    w.__decoded = fakeBuffer();
    await loadBacking(bt, {
      id: 'slow-0823', name: 'slow.mp3', type: 'audio/mpeg', size: 4096,
      duration: 30, speed: 0.8, volume: 80, mute: false, solo: true,
      points: [{ bar: 0, time: 0 }, { bar: 2, time: 8 }],
    });
    const launch925 = ctx.currentTime + 0.05;
    bt.preparePlaybackStart(ctx, playbackState(), launch925, launch925, true);
    check('0.925: сохранённая скорость игнорируется — запись идёт на 100% буфером', () => {
      assert.strictEqual(bt.getPathInfo().path, 'buffer', 'путь ' + bt.getPathInfo().path);
      assert(Number.isFinite(bt.getPathInfo().zero), 'плановый ноль конечен');
      assert.strictEqual(bt.sanitize({ id: 'x925', name: 'x.wav', type: 'audio/wav', size: 8, speed: 0.8 }).speed, undefined,
        'поле скорости не сохраняется в модель');
    });
    bt.toggleDrawer(true);
    check('0.925: в меню нет btSpeed/btVolume, микшер из 3 строк внутри меню', () => {
      assert.strictEqual(w.document.getElementById('btSpeed'), null);
      assert.strictEqual(w.document.getElementById('btVolume'), null);
      assert(w.document.querySelector('#btDrawer [data-mix-vol="playback"]'), 'громкость записи — ползунок микшера');
      assert(w.document.querySelector('#btDrawer [data-mix-vol="instrument"]'), 'ползунок инструмента в микшере');
      assert(w.document.querySelector('#btDrawer [data-mix-vol="metronome"]'), 'ползунок метронома в микшере');
      assert.strictEqual(w.document.querySelectorAll('#btDrawer [data-mix-row]').length, 3);
    });

"""
t2 = t2[:sec_a] + new_sec + t2[sec_b:]

# --- b123-live-mix-0838: плейбек M/S/громкость теперь в меню ---
t3 = read('dev/tests/b123-live-mix-0838.js')
t3 = sub_once(t3, "'#btMixerBlock [data-bt-solo]'", "'#btDrawer [data-mix-solo=\"playback\"]'", 'b123 solo sel')
t3 = sub_once(t3, "'#btMixerBlock [data-bt-mute]'", "'#btDrawer [data-mix-mute=\"playback\"]'", 'b123 mute sel')
t3 = sub_once(t3, "'#btMixerBlock [data-bt-volume]'", "'#btDrawer [data-mix-vol=\"playback\"]'", 'b123 vol sel')

# --- b124-backing-panel-design-0839 (браузерный) ---
t4 = read('dev/tests/b124-backing-panel-design-0839.js')
t4 = sub_once(
    t4,
    "document.querySelectorAll('#btDrawer *, #btMixerBlock *')",
    "document.querySelectorAll('#btDrawer *')",
    'b124 overflow sel',
)
t4 = sub_once(
    t4,
    """          speed: styleOf('#btSpeed', ['accent-color', 'height']),""",
    """          speedAbsent: !document.getElementById('btSpeed') && !document.getElementById('btVolume'),
          waveBottom: (() => { const el = document.querySelector('#btWaveViewport'); return el ? px(el.getBoundingClientRect().bottom) : null; })(),
          zoomTop: (() => { const el = document.querySelector('#btDrawer [aria-label="Масштаб волны"]'); return el ? px(el.getBoundingClientRect().top) : null; })(),
          mixerRows: document.querySelectorAll('#btDrawer [data-mix-row]').length,
          hintMore: !!document.querySelector('#btDrawer .bt-hint-more'),""",
    'b124 measurements speed',
)
t4 = sub_once(
    t4,
    """          mixerRow: rectOf('#btMixerBlock .bt-mixer-row'),
          mixerMute: styleOf('#btMixerBlock [data-bt-mute]', ['width', 'height', 'flex']),
          mixerSolo: styleOf('#btMixerBlock [data-bt-solo]', ['width', 'height']),
          mixerVol: styleOf('#btMixerBlock [data-bt-volume]', ['accent-color', 'flex-grow', 'width']),
          mixerMenuBtn: rectOf('#btMixerBlock [data-bt-menu]'),""",
    """          mixerRow: rectOf('#btDrawer [data-mix-row="playback"]'),
          mixerMute: styleOf('#btDrawer [data-mix-mute="playback"]', ['width', 'height', 'flex']),
          mixerSolo: styleOf('#btDrawer [data-mix-solo="playback"]', ['width', 'height']),
          mixerVol: styleOf('#btDrawer [data-mix-vol="playback"]', ['accent-color', 'flex-grow', 'width']),""",
    'b124 mixer measurements',
)
t4 = sub_once(
    t4,
    """      check('в основной подсказке нет «Sync Point» и «Option/Alt»', !!wide.hint &&
        !/sync\\s*point/i.test(wide.hint.text) && !/option|alt/i.test(wide.hint.text),
        wide.hint ? wide.hint.text.slice(0, 90) : '');""",
    """      check('0.925: подсказка — одна строка под масштабом, без спойлера «Ещё жесты»', !!wide.hint && !wide.hintMore && /Ctrl/.test(wide.hint.text),
        wide.hint ? wide.hint.text.slice(0, 90) : '');
      check('0.925: масштаб сразу под волной, микшер из 3 строк, старой скорости нет', !!wide && wide.speedAbsent &&
        wide.waveBottom != null && wide.zoomTop != null && wide.zoomTop >= wide.waveBottom - 2 && (wide.zoomTop - wide.waveBottom) <= 80 && wide.mixerRows === 3,
        wide ? JSON.stringify({ speedAbsent: wide.speedAbsent, waveBottom: wide.waveBottom, zoomTop: wide.zoomTop, mixerRows: wide.mixerRows }) : '');""",
    'b124 hint check',
)

# Проверяем, что инварианты не разорваны правками
assert 'btMixerMarkup' in html and 'data-mix-row' in html and '· ver 0.925' in html and 'struchord-v925' in sw
assert 'btSpeed' not in html.split('function renderDrawer')[1].split('function selectedPoint')[0]

# Записываем всё одним пакетом только когда все замены прошли
write('STRUCHORD.html', html)
write('keyboard-audio.js', ka)
write('sw.js', sw)
write('dev/tests/b122-audio-track-sync-0811.js', t1)
write('dev/tests/b122-audio-sync-0823.js', t2)
write('dev/tests/b123-live-mix-0838.js', t3)
write('dev/tests/b124-backing-panel-design-0839.js', t4)
print('OK: волна B-132+B-133 пропатчена (версия 0.925).')
print(f'  заменено чтений meta.speed на 1: {n_speed}')
