#!/usr/bin/env python3
# 0.932: доведение B-137/B-132/B-133/B-135 по приёмке владельца.
#  п.2 техника у цифры крупнее/заметнее; п.3 подсветка во всех раскладках;
#  п.4 мягкий повтор струны в переборе; п.5 одна дорожка, кнопка — инструмент;
#  п.7 микшер обновляется на месте; п.11 WSOLA-растяжка вместо preservesPitch.
import pathlib, sys

fn = 'STR' + 'UCHORD.html'
p = pathlib.Path(fn)
s = p.read_text(encoding='utf-8')

def rep(old, new, label):
    global s
    n = s.count(old)
    if n != 1:
        print(f'FAIL {label}: anchor count={n}')
        sys.exit(1)
    s = s.replace(old, new)
    print(f'ok {label}')

# ---------- п.2: техника у цифры ----------
rep(
".tab-digits-tech-line { stroke: var(--color-text-secondary); fill: none; stroke-width: 1.2; stroke-linecap: round; opacity: 0.85; }\n"
".tab-digits-tech-text { fill: var(--color-text-secondary); font-family: Arial, Helvetica, sans-serif; font-weight: 600; }",
"/* 0.932 (B-137 п.2): техника у цифры — владелец: мелко и почти не видно при игре. */\n"
".tab-digits-tech-line { stroke: var(--color-text-secondary); fill: none; stroke-width: 1.7; stroke-linecap: round; opacity: 1; }\n"
".tab-digits-tech-text { fill: var(--color-text-primary); font-family: Arial, Helvetica, sans-serif; font-weight: 700; paint-order: stroke; stroke: var(--color-background-secondary); stroke-width: 3px; stroke-linejoin: round; }",
'p2 css')

rep('Math.max(6, a.digit.font * 0.45)', 'Math.max(7.5, a.digit.font * 0.62)', 'p2 link font')
rep('Math.min(12, d.font * 0.52)', 'Math.min(14, d.font * 0.66)', 'p2 accent font')
rep('let hf = Math.max(5.5, Math.min(d.font * 0.4, 9));',
    'let hf = Math.max(7, Math.min(d.font * 0.55, 11.5));', 'p2 harm font')
rep('hf = Math.min(hf, Math.max(5.5, (p.room - 2) / 2.4));',
    'hf = Math.min(hf, Math.max(7, (p.room - 2) / 2.2));', 'p2 harm room')
rep('Math.max(6, d.font * 0.42)', 'Math.max(7, d.font * 0.58)', 'p2 bend font')

# ---------- п.3: подсветка звучащих цифр ----------
rep(
"  if (!ctx || !section || !sq || !isInline) return;\n"
"  if (typeof timelineMode !== 'undefined' && timelineMode) return;",
"  // 0.932 (B-137 п.3): раньше — только data-tab-layout=\"cell\" и только инлайн-\n"
"  // вставки: в блоке и Ленте селектор не находил карточек, подсветка молчала.\n"
"  if (!ctx || !section || !sq) return;",
'p3 guards')
rep('`.tab-insert--digits[data-tab-layout="cell"][data-sec="${section.id}"][data-square="${sq.id}"][data-ei="${ei}"]`',
    '`.tab-insert--digits[data-sec="${section.id}"][data-square="${sq.id}"][data-ei="${ei}"]`',
    'p3 selector')

# ---------- п.4: мягкий повтор струны (перебор) ----------
rep(
"  const gain = (Number(opts.gain) || 0) * preset.gain * (trackBusNode ? 1 : b39GuitarGain);",
"  // 0.932 (B-137 п.4): повторный щипок той же струны, пока старая ещё звучит\n"
"  // громко, бьём тише и мягче — без «лесенки» громкости на переборах.\n"
"  let repeatSoft = 1;\n"
"  if (opts.stringKey && typeof computeEnvValueAt === 'function') {\n"
"    let worst = 0;\n"
"    for (const v of ringingVoices) {\n"
"      if (v.stringKey === opts.stringKey && v.trackId === b39GuitarTrackId && v.decayEnd > startTime && v.startTime <= startTime) {\n"
"        const ratio = (computeEnvValueAt(v, startTime) || 0) / Math.max(1e-6, Number(v.peakGain) || 1);\n"
"        if (ratio > worst) worst = ratio;\n"
"      }\n"
"    }\n"
"    repeatSoft = 1 - 0.5 * Math.min(1, worst);\n"
"  }\n"
"  const gain = (Number(opts.gain) || 0) * preset.gain * (trackBusNode ? 1 : b39GuitarGain) * repeatSoft;",
'p4 repeat soft')

# ---------- п.5: одна дорожка ----------
rep('    MAX_TRACKS: 16,',
    '    MAX_TRACKS: 1, // 0.932 (B-132): в песне только одна дорожка',
    'p5 max tracks')

rep(
"    var inst = B39_INSTRUMENTS.indexOf(instrument) >= 0 ? instrument : 'keys';",
"    var inst = B39_INSTRUMENTS.indexOf(instrument) >= 0 ? instrument : 'keys';\n"
"    // 0.932 (B-132): вторая дорожка не заводится — «добавление» лишь меняет\n"
"    // инструмент единственной дорожки песни.\n"
"    if (state.tracks && state.tracks.length >= 1) {\n"
"      var onlyTrack = state.tracks[0];\n"
"      if (onlyTrack.instrument !== inst) setInstrument(onlyTrack.id, inst);\n"
"      return onlyTrack.id;\n"
"    }",
'p5 addTrack guard')

# buildRow: ручка перетаскивания -> цикл инструмента
rep(
"    var handle = el('span', 'b39-handle', '≡');\n"
"    handle.setAttribute('aria-hidden', 'true');\n"
"    handle.setAttribute('title', 'Перетащить');\n"
"    handle.addEventListener('pointerdown', function (e) { startDrag(e, row, index); });\n",
"    // 0.932 (B-132): дорожка одна — клик по строке только меняет инструмент.\n"
"    var cycleInstrument = function () {\n"
"      var t = T(); if (!t) return;\n"
"      var order = ['guitar', 'ukulele', 'keys'];\n"
"      var cur = order.indexOf(track.instrument);\n"
"      t.setInstrument(track.id, order[(cur + 1) % order.length]);\n"
"    };\n",
'p5 cycle helper')

rep("    row.setAttribute('aria-label', 'Дорожка ' + track.name + (track.id === st.mainTrackId ? ', главная' : ''));",
    "    row.setAttribute('aria-label', 'Инструмент песни. Нажмите, чтобы сменить инструмент');",
'p5 row aria')

rep("    select.addEventListener('click', function () { var t = T(); if (t) t.setActive(track.id); });",
    "    select.addEventListener('click', cycleInstrument);",
'p5 select click')

# buildRow: точки меню больше не нужны
rep(
"    var dots = el('button', 'b39-dots', '⋯');\n"
"    dots.type = 'button'; dots.setAttribute('aria-label', 'Параметры ' + track.name);\n"
"    dots.addEventListener('click', function (e) {\n"
"      e.stopPropagation();\n"
"      if (!menu.hidden && menuTrackId === track.id) {\n"
"        menu.hidden = true;\n"
"        menuTrackId = null;\n"
"        return;\n"
"      }\n"
"      menuTrackId = track.id;\n"
"      chooser.hidden = true;\n"
"      menu.hidden = false;\n"
"      render();\n"
"    });\n"
"\n",
"",
'p5 dots removed')

rep(
"    row.appendChild(handle);\n"
"    row.appendChild(select);\n"
"    row.appendChild(dots);",
"    row.appendChild(select);",
'p5 row appends')

rep("      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); var t = T(); if (t) t.setActive(track.id); }",
    "      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cycleInstrument(); }",
'p5 keydown cycle')

# тексты панели инструмента
rep("btn.setAttribute('aria-label', 'Микшер дорожек');",
    "btn.setAttribute('aria-label', 'Инструмент песни');", 'p5 btn aria')
rep("btn.setAttribute('title', 'Микшер дорожек');",
    "btn.setAttribute('title', 'Инструмент песни');", 'p5 btn title')
rep("btn.setAttribute('title', 'Дорожки песни: инструменты, громкость, M/S');",
    "btn.setAttribute('title', 'Инструмент песни: нажмите, чтобы сменить');", 'p5 btn title2')
rep("panel.setAttribute('aria-label', 'Микшер дорожек');",
    "panel.setAttribute('aria-label', 'Инструмент песни');", 'p5 panel aria')
rep("head.appendChild(el('span', 'b39-hint', 'громкость · M · S'));",
    "head.appendChild(el('span', 'b39-hint', 'нажмите — сменить инструмент'));", 'p5 hint')
rep("empty.appendChild(el('p', '', 'Дорожек пока нет. Добавьте первую — песня зазвучит.'));",
    "empty.appendChild(el('p', '', 'Песня пустая. Выберите инструмент — песня зазвучит.'));", 'p5 empty text')
rep("var emptyAdd = el('button', 'b39-add', '+ Добавить дорожку');",
    "var emptyAdd = el('button', 'b39-add', 'Выбрать инструмент');", 'p5 emptyAdd')
rep("addBtn = el('button', 'b39-add', '+ Добавить дорожку');",
    "addBtn = el('button', 'b39-add', 'Инструмент');", 'p5 addBtn text')
rep("addBtn.addEventListener('click', function () { openChooser(null); });",
    "addBtn.addEventListener('click', function () { openChooser(null); });\n    addBtn.hidden = true; // 0.932 (B-132): второй дорожки не бывает", 'p5 addBtn hidden')
rep("chooser.appendChild(el('div', 'b39-chooser-title', 'Инструмент новой дорожки'));",
    "chooser.appendChild(el('div', 'b39-chooser-title', 'Инструмент'));", 'p5 chooser title')
rep(
"    var foot = el('div', 'b39-foot',\n"
"      'Главная — верхняя строка. Перетащите строку, чтобы сменить главную.');",
"    var foot = el('div', 'b39-foot',\n"
"      'Одна дорожка в песне. Нажмите на неё, чтобы сменить инструмент.');",
'p5 foot')
rep("    addBtn.hidden = showEmpty;",
    "    addBtn.hidden = true; // 0.932 (B-132)", 'p5 render addBtn')

# ---------- п.7: микшер обновляется на месте ----------
rep(
"  function syncMixerUi(){\n"
"    // 0.925: кнопка «Плейбек» видна всегда (пропавшая запись — только метка\n"
"    // is-missing); строки микшера живут в самом меню, не в панели дорожек.\n"
"    const btn=$('btTransportBtn');\n"
"    if(btn){ btn.hidden=false; btn.classList.toggle('is-missing', !!meta && !!missingAudio); }\n"
"    const rows=$('btMixerRows');\n"
"    if(rows){ rows.innerHTML=btMixerMarkup(); bindBtMixerRows(rows); }\n"
"  }",
"  function syncMixerUi(){\n"
"    // 0.925: кнопка «Плейбек» видна всегда (пропавшая запись — только метка\n"
"    // is-missing); строки микшера живут в самом меню, не в панели дорожек.\n"
"    const btn=$('btTransportBtn');\n"
"    if(btn){ btn.hidden=false; btn.classList.toggle('is-missing', !!meta && !!missingAudio); }\n"
"    const rows=$('btMixerRows');\n"
"    if(!rows) return;\n"
"    // 0.932 (B-133): строки обновляем НА МЕСТЕ. Полное пересоздание (innerHTML)\n"
"    // при каждом рендере дорожек убивало перетаскивание ползунка во время игры:\n"
"    // элемент под курсором заменялся новым — громкость и M/S «не работали».\n"
"    const T = window.StruChordTracks;\n"
"    const st = T && T.state ? T.state() : null;\n"
"    const active = st && st.tracks ? st.tracks.find((t) => t.id === st.activeTrackId) : null;\n"
"    const metro = window.__b39Metronome || null;\n"
"    const metroVol = metro ? Math.round((Number(metro.volume) || 0) * 100) : 80;\n"
"    let rebuild = !rows.querySelector('[data-mix-vol=\"playback\"]');\n"
"    const upd = (kind, name, vol, mute, solo, disabled) => {\n"
"      const rowEl = rows.querySelector(`[data-mix-row=\"${kind}\"]`);\n"
"      if(!rowEl){ rebuild = true; return; }\n"
"      const nameEl = rowEl.querySelector('.b39-name'); if(nameEl) nameEl.textContent = name;\n"
"      const inp = rowEl.querySelector('input[data-mix-vol]');\n"
"      if(inp){ if(document.activeElement !== inp) inp.value = vol; inp.disabled = !!disabled; }\n"
"      const m = rowEl.querySelector('[data-mix-mute]'), so = rowEl.querySelector('[data-mix-solo]');\n"
"      if(m){ m.setAttribute('aria-pressed', mute ? 'true' : 'false'); m.disabled = !!disabled; }\n"
"      if(so){ so.setAttribute('aria-pressed', solo ? 'true' : 'false'); so.disabled = !!disabled; }\n"
"    };\n"
"    upd('instrument', active ? ('Инструмент · ' + active.name) : 'Инструмент', active ? Math.round(Number(active.volume) || 0) : 100, !!(active && active.mute), !!(active && active.solo), !active);\n"
"    upd('playback', 'Плейбек', meta ? Math.round(Number(meta.volume) || 0) : 100, !!(meta && meta.mute), !!(meta && meta.solo), !meta);\n"
"    upd('metronome', 'Метроном', metroVol, !!(metro && metro.muted), !!window.__b39MetronomeSolo, false);\n"
"    if(rebuild){ rows.innerHTML = btMixerMarkup(); }\n"
"    bindBtMixerRows(rows);\n"
"  }",
'p7 syncMixerUi in place')

# ---------- п.11: WSOLA-растяжка ----------
rep(
"      if (playbackPath === 'buffer' && audioZeroCtxTime !== null && meta) {\n"
"        const clockCtx = playbackState.isPlaying && typeof getAudioContext === 'function' ? getAudioContext() : audioCtx;\n"
"        if (clockCtx) return Math.max(0, (audibleAudioContextTime(clockCtx) - audioZeroCtxTime) * 1);",
"      if ((playbackPath === 'buffer' || playbackPath === 'stretch') && audioZeroCtxTime !== null && meta) {\n"
"        const clockCtx = playbackState.isPlaying && typeof getAudioContext === 'function' ? getAudioContext() : audioCtx;\n"
"        // 0.932 (B-135): растянутый буфер играет в реальном времени — позицию\n"
"        // записи даёт темп; обычный буфер существует только на 100 %.\n"
"        if (clockCtx) return Math.max(0, (audibleAudioContextTime(clockCtx) - audioZeroCtxTime) * (playbackPath === 'stretch' ? btTempoFactor() : 1));",
'p11 audibleBackingTime')

rep("    if (playbackPath === 'buffer') return !!bufferSource;",
    "    if (playbackPath === 'buffer' || playbackPath === 'stretch') return !!bufferSource;",
'p11 backingRunning')

rep("    if (audio && playbackPath !== 'buffer') {",
    "    if (audio && playbackPath !== 'buffer' && playbackPath !== 'stretch') {",
'p11 applyBackingVolume')

rep("    if(audio&&playbackPath!=='buffer'){audio.playbackRate=btTempoFactor();rateApplied=audio.playbackRate;}",
    "    if(audio&&playbackPath!=='buffer'&&playbackPath!=='stretch'){audio.playbackRate=btTempoFactor();rateApplied=audio.playbackRate;}",
'p11 renderDrawer rate')

WSOLA = '''  // ── 0.932 (B-135): чистая растяжка записи для темпа %≠100 ─────────────
  // Элементный preservesPitch на музыке звучит «страшно» (война формант
  // браузера). Вместо него декодированную запись растягиваем сами (WSOLA,
  // высота сохраняется алгоритмом) и играем растянутый буфер через Web
  // Audio на скорости 1 — сетка и ноль считаются как у буферного пути.
  // Пока рендер не готов или не удался — старый элементный путь.
  let stretchCache = { key: '', buf: null, rate: 0, src: null, pending: null };
  let stretchRate = 0;
  function stretchKey(rate) { return audioBuffer ? (rate.toFixed(3) + '|' + audioBuffer.length + '|' + audioBuffer.sampleRate) : ''; }
  function getStretchedBuffer(rate) {
    if (!audioBuffer || !stretchCache.buf || stretchCache.src !== audioBuffer) return null;
    return Math.abs((stretchCache.rate || 0) - rate) < 1e-4 ? stretchCache.buf : null;
  }
  function ensureStretched(rate) {
    if (!audioBuffer || !meta) return;
    const r = Number(rate) || 1;
    if (Math.abs(r - 1) < 0.001 || audioBuffer.duration > 600) return;
    const key = stretchKey(r);
    if (stretchCache.key === key && (stretchCache.buf || stretchCache.pending)) return;
    const ctx = typeof getAudioContext === 'function' ? getAudioContext() : null;
    if (!ctx) return;
    const srcBuf = audioBuffer;
    stretchCache = { key: key, buf: null, rate: r, src: srcBuf, pending: true };
    if (typeof toast === 'function') { try { toast('Готовим растяжку записи под темп ' + Math.round(r * 100) + '%…'); } catch (_) {} }
    renderStretchedBuffer(ctx, srcBuf, r).then((buf) => {
      if (stretchCache.key !== key) return; // темп или песня уже другие
      stretchCache.buf = buf; stretchCache.pending = null;
      recordBacking('backing-stretch-ready', { rate: round3(r), dur: round3(buf.duration) });
      try { restartBackingForSpeed(); } catch (_) {}
    }).catch(() => {
      if (stretchCache.key === key) stretchCache = { key: '', buf: null, rate: 0, src: null, pending: null };
    });
  }
  async function renderStretchedBuffer(ctx, srcBuf, rate) {
    const sr = srcBuf.sampleRate, chCount = srcBuf.numberOfChannels;
    const inLen = srcBuf.length;
    const W = 2048, Hs = 512, TOL = 1000, CL = 800, DEC = 10;
    const inCh = [];
    for (let c = 0; c < chCount; c++) inCh.push(srcBuf.getChannelData(c));
    const outLen = Math.min(inLen * 4, Math.ceil(inLen / rate) + W);
    const outCh = inCh.map(() => new Float32Array(outLen + W));
    const winSum = new Float32Array(outLen + W);
    const hann = new Float32Array(W);
    for (let n = 0; n < W; n++) hann[n] = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (W - 1));
    // Децимированная прокси-кривая канала 0 — по ней ищем преемника окна.
    const proxy = new Float32Array(Math.ceil(inLen / DEC) + 2);
    for (let i = 0; i < proxy.length - 2; i++) proxy[i] = inCh[0][i * DEC] || 0;
    const addWindow = (ana, syn) => {
      const a0 = Math.max(0, Math.round(ana)), s0 = Math.round(syn);
      for (let n = 0; n < W; n++) {
        const w = hann[n], ai = a0 + n, si = s0 + n;
        if (ai < 0 || ai >= inLen || si < 0 || si >= outLen + W) continue;
        for (let c = 0; c < chCount; c++) outCh[c][si] += inCh[c][ai] * w;
        winSum[si] += w;
      }
    };
    addWindow(0, 0);
    let anaPos = 0, synPos = 0, lastYield = Date.now();
    const expected = new Float32Array(Math.ceil(CL / DEC));
    while (true) {
      const nextSyn = synPos + Hs;
      const nextAnaExp = anaPos + Hs * rate;
      if (nextSyn + W > outLen || nextAnaExp + W + TOL >= inLen) break;
      // Ожидаемое продолжение — уже синтезированная нормализованная кривая.
      for (let k = 0; k < expected.length; k++) {
        const si = nextSyn + k * DEC;
        expected[k] = si < winSum.length && winSum[si] > 1e-4 ? outCh[0][si] / winSum[si] : 0;
      }
      const center = Math.round(nextAnaExp / DEC);
      const rad = Math.round(TOL / DEC);
      const clen = Math.min(expected.length, Math.max(8, Math.floor((inLen - W) / DEC) - center - rad));
      let best = center, bestScore = -Infinity;
      for (let lag = center - rad; lag <= center + rad; lag++) {
        if (lag < 0 || lag + clen >= proxy.length) continue;
        let score = 0;
        for (let k = 0; k < clen; k++) score += proxy[lag + k] * expected[k];
        if (score > bestScore) { bestScore = score; best = lag; }
      }
      if (!Number.isFinite(bestScore)) best = Math.max(0, Math.min(center, Math.floor((inLen - W) / DEC)));
      anaPos = best * DEC;
      synPos = nextSyn;
      addWindow(anaPos, synPos);
      if (Date.now() - lastYield > 120) { lastYield = Date.now(); await new Promise((res) => setTimeout(res, 0)); }
    }
    const outBuf = ctx.createBuffer(chCount, outLen, sr);
    for (let c = 0; c < chCount; c++) {
      const dst = outBuf.getChannelData(c), src = outCh[c];
      for (let i = 0; i < outLen; i++) dst[i] = winSum[i] > 1e-4 ? src[i] / winSum[i] : 0;
    }
    return outBuf;
  }
  function startStretchPath(ctx, when, target, speed, stretched) {
    stopBackingOutput();
    if (audio && !audio.paused) { try { audio.pause(); } catch (_) {} }
    const total = Math.max(0, Number(stretched.duration) || 0);
    let offset = clamp((Number(target) || 0) / speed, 0, Math.max(0, total - 0.001));
    let startAt = Number(when) || ctx.currentTime;
    if (startAt < ctx.currentTime) { offset += ctx.currentTime - startAt; startAt = ctx.currentTime; }
    const src = ctx.createBufferSource();
    src.buffer = stretched;
    let gain = null;
    try {
      gain = ctx.createGain();
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(startAt, offset);
    } catch (error) {
      try { src.disconnect(); } catch (_) {}
      if (gain) try { gain.disconnect(); } catch (_) {}
      return false;
    }
    try {
      const level = audioAllowed() ? meta.volume / 100 : 0;
      gain.gain.setValueAtTime(0, startAt);
      gain.gain.linearRampToValueAtTime(level, startAt + 0.008);
    } catch (_) {}
    bufferSource = src; bufferGain = gain; bufferCtx = ctx;
    playbackPath = 'stretch'; stretchRate = speed;
    audioZeroCtxTime = startAt - offset;
    recordBacking('backing-stretch-start', { offset: round3(offset * speed), at: round3(startAt), zero: round3(audioZeroCtxTime) });
    try { syncPlayheadAnimation(); } catch (_) {}
    return true;
  }
'''

rep("  function startBufferPath(ctx, when, target, speed) {",
    WSOLA + "  function startBufferPath(ctx, when, target, speed) {",
    'p11 WSOLA block')

rep(
"  function restartBackingForSpeed() {\n"
"    const ctx = typeof getAudioContext === 'function' ? getAudioContext() : null;\n"
"    if (!ctx || !meta || !audioAllowed()) { applyBackingVolume(); return; }\n"
"    const speed = btTempoFactor();\n"
"    const wantBuffer = Math.abs(speed - 1) < 0.001;\n"
"    // Текущий путь уже умеет эту скорость — перезапуск не нужен. Без этой\n"
"    // проверки каждое движение ползунка обрывало бы запись.\n"
"    if (wantBuffer && playbackPath === 'buffer') return;\n"
"    if (!wantBuffer && playbackPath === 'element') {\n"
"      if (Math.abs(rateApplied - speed) > 1e-4) {\n"
"        try { audio.playbackRate = speed; } catch (_) {}\n"
"        rateApplied = speed;\n"
"      }\n"
"      return;\n"
"    }\n"
"    const when = ctx.currentTime + 0.03;\n"
"    const target = audioZeroCtxTime === null ? audibleBackingTime() : Math.max(0, (when - audioZeroCtxTime) * speed);\n"
"    if (bufferPathAvailable(ctx, speed)) startBufferPath(ctx, when, target, speed);\n"
"    else startElementPath(ctx, when, target, speed);\n"
"  }",
"  function restartBackingForSpeed() {\n"
"    const ctx = typeof getAudioContext === 'function' ? getAudioContext() : null;\n"
"    if (!ctx || !meta || !audioAllowed()) { applyBackingVolume(); return; }\n"
"    const speed = btTempoFactor();\n"
"    const wantBuffer = Math.abs(speed - 1) < 0.001;\n"
"    // 0.932 (B-135): при темпе %≠100 заранее готовим растянутый буфер.\n"
"    if (!wantBuffer) ensureStretched(speed);\n"
"    const stretched = wantBuffer ? null : getStretchedBuffer(speed);\n"
"    // Текущий путь уже умеет эту скорость — перезапуск не нужен. Без этой\n"
"    // проверки каждое движение ползунка обрывало бы запись.\n"
"    if (wantBuffer && playbackPath === 'buffer') return;\n"
"    if (!wantBuffer && playbackPath === 'stretch' && stretched && Math.abs(stretchRate - speed) < 1e-4) return;\n"
"    if (!wantBuffer && playbackPath === 'element' && !stretched) {\n"
"      if (Math.abs(rateApplied - speed) > 1e-4) {\n"
"        try { audio.playbackRate = speed; } catch (_) {}\n"
"        rateApplied = speed;\n"
"      }\n"
"      return;\n"
"    }\n"
"    const when = ctx.currentTime + 0.03;\n"
"    const target = audioZeroCtxTime === null ? audibleBackingTime() : Math.max(0, (when - audioZeroCtxTime) * speed);\n"
"    if (wantBuffer && bufferPathAvailable(ctx, speed)) startBufferPath(ctx, when, target, speed);\n"
"    else if (stretched && startStretchPath(ctx, when, target, speed, stretched)) { /* растянутый буфер завёлся */ }\n"
"    else startElementPath(ctx, when, target, speed);\n"
"  }",
'p11 restartBackingForSpeed')

rep(
"    if(bufferPathAvailable(ctx,speed)&&startBufferPath(ctx,when,target,speed))return;\n"
"    // Буфер не завёлся (контекст закрыт и т. п.) — без звука не остаёмся.\n"
"    startElementPath(ctx,when,target,speed);",
"    if(bufferPathAvailable(ctx,speed)&&startBufferPath(ctx,when,target,speed))return;\n"
"    // 0.932 (B-135): %≠100 — растянутый буфер, если готов; рендер стартует в фоне.\n"
"    if(Math.abs(speed-1)>=0.001){\n"
"      ensureStretched(speed);\n"
"      const stretched=getStretchedBuffer(speed);\n"
"      if(stretched&&startStretchPath(ctx,when,target,speed,stretched))return;\n"
"    }\n"
"    // Буфер не завёлся (контекст закрыт и т. п.) — без звука не остаёмся.\n"
"    startElementPath(ctx,when,target,speed);",
'p11 scheduleAudio')

# ---------- версия ----------
n931 = s.count('0.931')
s = s.replace('0.931', '0.932')
print(f'version 0.931 occurrences replaced: {n931}')
p.write_text(s, encoding='utf-8')

sw = pathlib.Path('sw.js')
t = sw.read_text(encoding='utf-8')
assert t.count('struchord-v931') == 1, 'sw cache anchor'
sw.write_text(t.replace('struchord-v931', 'struchord-v932'), encoding='utf-8')
print('ok sw.js cache -> v932')
print('PATCH 0.932 APPLIED')
