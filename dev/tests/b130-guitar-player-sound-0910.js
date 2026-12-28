#!/usr/bin/env node
'use strict';
const { chromeOptions } = require('./helpers/chrome-options'); // учитывает process.env.PUPPETEER_EXECUTABLE_PATH и Chrome (macOS) / Chromium (Linux)

/*
 * b130-guitar-player-sound-0910.js — 0.910 (B-130), звук плеера гитары:
 *  1. Один общий посыл в ревербератор (wet-send) на узел громкости дорожки:
 *     последующие щипки той же дорожки не делают trackBusNode.connect(...) заново;
 *     сухой путь голосов через узел дорожки работает, звук слышен.
 *  2. Мягкий микс у плеера: scheduleNextEvent даёт бой D/U с силой 0.22 и щипок 0.24,
 *     при этом прямой вызов schedulePatternForEvent без softPlayerMix (и предпросмотр
 *     рисунка) остаётся на прежних 0.34 и 0.42.
 *  3. Немой визуальный проход { audio: false, visuals: true } не создаёт звуковых
 *     буферов, не зовёт щипки/бои и не глушит звенящие струны (даже шагом X).
 *  4. Звон внутри ячейки естественный, но повторный удар по той же струне гасит
 *     прежний голос этой струны за ~40 мс (0.924, B-137 п.8: без этого хвосты
 *     складывались и громкость росла к концу ячейки); на стыке ячейки старый хвост главной дорожки
 *     мягко гаснет (~40 мс: обрыв в пределах ~0,03–0,07 с от стыка), а голоса других
 *     дорожек и голоса без trackId (партии / таб-ноты) не обрываются; новые голоса
 *     следующей ячейки стартуют не раньше стыка и звенят полноценно.
 *  5. Шаг X (dampRingingVoicesAt без trackId) глушит голоса ВСЕХ дорожек и без trackId.
 *
 * Запуск: под раннером (STRUCHORD_URL передаётся раннером) или вручную
 * (без STRUCHORD_URL открывается локальный STRUCHORD.html через file://).
 * Тест не пишет файлы и не вызывает экспорт со скачиванием.
 */

const assert = require('assert');
const path = require('path');
const puppeteer = require('puppeteer');

const TARGET_URL =
  process.env.STRUCHORD_URL ||
  (process.env.BASE_URL ? process.env.BASE_URL.replace(/\/+$/, '') + '/STRUCHORD.html' : null) ||
  'file://' + path.join(__dirname, '..', '..', 'STRUCHORD.html');

(async () => {
  const browser = await puppeteer.launch(await chromeOptions({ args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required', '--allow-file-access-from-files'] }));
  let page;
  try {
    page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.evaluateOnNewDocument(() => {
      try { localStorage.setItem('struchord-default-instrument', 'guitar'); } catch (_) {}
    });
    await page.goto(TARGET_URL, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction('typeof schedulePatternForEvent === "function" && typeof b39WithGuitarGain === "function" && typeof window.StruChordTracks === "object"', { timeout: 30000 });
    await new Promise((r) => setTimeout(r, 500));

    const report = await page.evaluate(async () => {
      const T = window.StruChordTracks;
      const mt = T.state().mainTrackId != null ? T.state().mainTrackId : 1;
      T.setActive(mt);
      // Клавишные дорожки в этих пробах заглушаем, чтобы они не влияли на голоса/микс.
      const trState = T.state();
      trState.tracks.forEach((tr) => { if (tr.instrument === 'keys') tr.mute = true; });
      globalKey = 'C';
      globalTimeSig = '4/4';
      timelineMode = false;
      playbackState.metronomeMuted = true;
      playbackState.isLooping = false;

      // Сохраняем боевые переменные звука на время работы во временном OfflineAudioContext.
      const saved = (0, eval)(
        '({ audioCtx: typeof audioCtx !== "undefined" ? audioCtx : null, mt: null })'
      );

      function resetBusForCtx(seconds) {
        window.__b130TmpCtx = new OfflineAudioContext(2, Math.ceil(seconds * 44100), 44100);
        (0, eval)(`
          audioCtx = window.__b130TmpCtx;
          guitarMasterGain = null; guitarMasterPanner = null; masterFilters = [];
          guitarDryBus = null; guitarWetBus = null; guitarBodyConvolver = null; guitarImpulse = null;
          mixerChannels = new Map(); b39TrackBus.clear(); b39TrackLive.clear();
          pluckBufferCache.clear(); activeOscillators.clear(); ringingVoices = [];
        `);
        return (0, eval)('audioCtx');
      }

      function cleanupAudio() {
        playbackState.isPlaying = false;
        if (playbackState.schedulerTimer) { clearTimeout(playbackState.schedulerTimer); playbackState.schedulerTimer = null; }
        (0, eval)(`
          audioCtx = window.__b130SavedCtx || null;
          guitarMasterGain = null; guitarMasterPanner = null; masterFilters = [];
          guitarDryBus = null; guitarWetBus = null; guitarBodyConvolver = null; guitarImpulse = null;
          mixerChannels = new Map(); b39TrackBus.clear(); b39TrackLive.clear();
          pluckBufferCache.clear(); activeOscillators.clear(); ringingVoices = [];
        `);
      }
      window.__b130SavedCtx = saved.audioCtx;

      function makeTrackPluck(ctx, trackId, opts) {
        b39WithGuitarGain((opts && opts.outerGain) || 1, () => {
          pluckString(ctx, Object.assign({
            freq: 220,
            startTime: 0.05,
            duration: 2.0,
            gain: 0.24,
            pan: 0,
            brightness: 0.45,
            instrument: 'guitar',
          }, opts || {}));
        }, trackId);
      }

      function rmsOf(buf, t0, t1) {
        const L = buf.getChannelData(0);
        const sr = buf.sampleRate;
        const i0 = Math.max(0, Math.floor(t0 * sr));
        const i1 = Math.min(L.length, Math.floor(t1 * sr));
        let s = 0;
        for (let i = i0; i < i1; i++) s += L[i] * L[i];
        return Math.sqrt(s / Math.max(1, i1 - i0));
      }

      function setupSong(squares, pat, bpm) {
        sections = [{
          id: 1, type: 'verse', note: null, key: 'C', timeSig: '4/4', bpm: bpm || 120,
          repeat: 1, sound: 'clean', strumPattern: pat,
          squares: squares.map((q, i) => ({
            id: 1000 + i, repeat: 1, events: [{ chord: q.chord, span: q.span }], customBeats: null,
          })),
        }];
        playbackState.isPlaying = true;
        playbackState.currentSectionIndex = 0;
        playbackState.currentSquareIndex = 0;
        playbackState.currentEventIndex = 0;
        playbackState._sectionRepeatCount = {};
        playbackState._squareRepeatCount = {};
        playbackState._structureWalk = structureWalkState(null);
        nextEventTime = 0.05;
      }

      const out = {};

      // ---------- 1. Общий wet-send дорожки: нет накопления trackBusNode.connect ----------
      {
        const ctx = resetBusForCtx(2);
        // Первый голос создаёт trackBusNode и его единственный wet-send.
        makeTrackPluck(ctx, mt, { startTime: 0.02, gain: 0.3 });
        const entry = (0, eval)('b39TrackBus.get(' + JSON.stringify(mt) + ')');
        out.wetSend = { hadBus: !!entry && !!entry.node };
        if (entry && entry.node) {
          const busNode = entry.node;
          const origConnect = busNode.connect.bind(busNode);
          let busConnectCalls = 0;
          busNode.connect = function (dest) {
            busConnectCalls += 1;
            return origConnect(dest);
          };
          for (let k = 0; k < 12; k++) makeTrackPluck(ctx, mt, { startTime: 0.05 + k * 0.02, gain: 0.3 });
          busNode.connect = origConnect;
          const mainVoices = ringingVoices.filter((v) => v.trackId === mt && v.startTime >= 0.05 - 1e-6);
          out.wetSend.extraBusConnectsFor12Voices = busConnectCalls;
          out.wetSend.voicesFor12 = mainVoices.length;
          const buf = await ctx.startRendering();
          out.wetSend.rmsDryPath = Number(rmsOf(buf, 0, 0.5).toFixed(5));
        }
        cleanupAudio();
      }

      // ---------- 2. Мягкий микс в реальном scheduleNextEvent: бой 0.22, пик 0.24 ----------
      function runPlayerMixCase(pat) {
        return (async () => {
          setupSong([{ chord: 'Am', span: 4 }], pat, 120);
          const ctx = resetBusForCtx(4);
          const strumGains = [];
          const pickGains = [];
          const origStrum = strumChordDirectional;
          const origPick = pluckSingleGuitarString;
          try {
            strumChordDirectional = function (c, sh, ch, key, st, d, baseGain, dir) {
              strumGains.push(baseGain);
              return origStrum(c, sh, ch, key, st, d, baseGain, dir);
            };
            pluckSingleGuitarString = function (c, sh, ch, key, sNum, st, d, baseGain) {
              pickGains.push(baseGain);
              return origPick(c, sh, ch, key, sNum, st, d, baseGain);
            };
            scheduleNextEvent(ctx);
          } finally {
            strumChordDirectional = origStrum;
            pluckSingleGuitarString = origPick;
            playbackState.isPlaying = false;
            if (playbackState.schedulerTimer) { clearTimeout(playbackState.schedulerTimer); playbackState.schedulerTimer = null; }
          }
          const mainVoiceCount = ringingVoices.filter((v) => v.trackId === mt).length;
          cleanupAudio();
          return { strumGains, pickGains, mainVoiceCount };
        })();
      }
      out.playerStrum = await runPlayerMixCase({ mode: 'strum', subdivision: 2, steps: ['D', 'U', 'D', 'U'] });
      out.playerPick = await runPlayerMixCase({ mode: 'pick', subdivision: 2, steps: [[6], [5], [4], [3]] });

      // Прямой вызов без softPlayerMix (как b51 и прочие внешние вызовы) — прежние 0.34 / 0.42.
      {
        const ctx = resetBusForCtx(3);
        const sq = { id: 901, events: [{ chord: 'C', span: 4 }], timeSig: '4/4' };
        const sec = { id: 900, timeSig: '4/4', squares: [sq] };
        const posCtx = { secId: sec.id, squareId: sq.id, eventIndex: 0, key: 'C' };
        const strumGains = [];
        const pickGains = [];
        const origStrum = strumChordDirectional;
        const origPick = pluckSingleGuitarString;
        try {
          strumChordDirectional = function (c, sh, ch, key, st, d, baseGain, dir) {
            strumGains.push(baseGain);
            return origStrum(c, sh, ch, key, st, d, baseGain, dir);
          };
          pluckSingleGuitarString = function (c, sh, ch, key, sNum, st, d, baseGain) {
            pickGains.push(baseGain);
            return origPick(c, sh, ch, key, sNum, st, d, baseGain);
          };
          schedulePatternForEvent('C', 0.05, 1, posCtx, { mode: 'strum', subdivision: 2, steps: ['D', 'U'] },
            120, '4/4', sq, 0, 1, false, sec, { audio: true, visuals: false });
          schedulePatternForEvent('C', 1.05, 1, posCtx, { mode: 'pick', subdivision: 2, steps: [[6], [5]] },
            120, '4/4', sq, 0, 1, false, sec, { audio: true, visuals: false });
        } finally {
          strumChordDirectional = origStrum;
          pluckSingleGuitarString = origPick;
        }
        out.directPatternGains = { strumGains, pickGains };
        cleanupAudio();
      }

      // ---------- 3. Немой визуальный проход: 0 аудио-голосов, 0 буферов, 0 глушений ----------
      {
        const ctx = resetBusForCtx(2);
        const sq = { id: 911, events: [{ chord: 'C', span: 4 }], timeSig: '4/4' };
        const sec = { id: 910, timeSig: '4/4', squares: [sq] };
        const posCtx = { secId: sec.id, squareId: sq.id, eventIndex: 0, key: 'C' };
        let strumCalls = 0, pickCalls = 0, dampCalls = 0, bufferCalls = 0;
        const origStrum = strumChordDirectional;
        const origPick = pluckSingleGuitarString;
        const origDamp = dampRingingVoicesAt;
        const origBuf = ctx.createBufferSource.bind(ctx);
        try {
          strumChordDirectional = function () { strumCalls++; return origStrum.apply(null, arguments); };
          pluckSingleGuitarString = function () { pickCalls++; return origPick.apply(null, arguments); };
          dampRingingVoicesAt = function () { dampCalls++; return origDamp.apply(null, arguments); };
          ctx.createBufferSource = function () { bufferCalls++; return origBuf(); };
          schedulePatternForEvent('C', 0.05, 1, posCtx,
            { mode: 'strum', subdivision: 2, steps: ['D', 'X', 'U', 'D'] },
            120, '4/4', sq, 0, 2, false, sec, { audio: false, visuals: true });
        } finally {
          strumChordDirectional = origStrum;
          pluckSingleGuitarString = origPick;
          dampRingingVoicesAt = origDamp;
          ctx.createBufferSource = origBuf;
        }
        out.visualOnly = { strumCalls, pickCalls, dampCalls, bufferCalls, voices: ringingVoices.length };
        cleanupAudio();
      }

      // ---------- 4. Внутри ячейки естественно; стык гасит ~40 мс только главную дорожку ----------
      {
        setupSong([{ chord: 'Am', span: 2 }], { mode: 'strum', subdivision: 2, steps: ['D', null, 'D', 'U', null, 'U', 'D', 'U'] }, 120);
        const ctx = resetBusForCtx(4);
        scheduleNextEvent(ctx);
        if (playbackState.schedulerTimer) { clearTimeout(playbackState.schedulerTimer); playbackState.schedulerTimer = null; }
        playbackState.isPlaying = false;
        const voicesSix = ringingVoices.filter((v) => v.trackId === mt);
        out.sixCellNatural = {
          count: voicesSix.length,
          minSpan: voicesSix.length ? Number(Math.min(...voicesSix.map((v) => v.decayEnd - v.startTime)).toFixed(4)) : 0,
        };
        cleanupAudio();
      }

      {
        // Две ячейки по 1/4 (span = 1 доля -> 0.5 с при 120 BPM): стык на 0.55.
        setupSong([{ chord: 'Am', span: 1 }, { chord: 'F', span: 1 }], { mode: 'strum', subdivision: 2, steps: ['D', 'U'] }, 120);
        // Другая гитарная дорожка (не главная), чтобы проверить нетрогание чужих trackId.
        const ctx = resetBusForCtx(4);
        scheduleNextEvent(ctx);
        if (playbackState.schedulerTimer) { clearTimeout(playbackState.schedulerTimer); playbackState.schedulerTimer = null; }
        const boundary = nextEventTime;
        const cell1Main = ringingVoices
          .filter((v) => v.trackId === mt && v.startTime < boundary)
          .map((v) => ({ ref: v, natural: v.decayEnd, aliveAtBoundary: computeEnvValueAt(v, boundary) >= v.peakGain * 0.03 }));

        // Голос без trackId (так звучат партии и ноты таб-вставки — вне b39WithGuitarGain).
        const lenBeforeNull = ringingVoices.length;
        pluckString(ctx, { freq: 196, startTime: boundary - 0.25, duration: 3, gain: 0.24, pan: 0, brightness: 0.5, instrument: 'guitar' });
        const nullVoice = ringingVoices.slice(lenBeforeNull).find((v) => v.trackId === null) || ringingVoices[lenBeforeNull];
        const nullNatural = nullVoice && nullVoice.decayEnd;

        scheduleNextEvent(ctx);
        if (playbackState.schedulerTimer) { clearTimeout(playbackState.schedulerTimer); playbackState.schedulerTimer = null; }
        playbackState.isPlaying = false;

        const damped = cell1Main.filter((x) => x.aliveAtBoundary);
        const cell2Main = ringingVoices.filter((v) => v.trackId === mt && v.startTime >= boundary - 1e-6 && !cell1Main.some((x) => x.ref === v));
        out.boundary = {
          boundary: Number(boundary.toFixed(4)),
          cell1MainCount: cell1Main.length,
          dampedCount: damped.length,
          dampedMinAfterBoundary: damped.length ? Number(Math.min(...damped.map((x) => x.ref.decayEnd - boundary)).toFixed(4)) : null,
          dampedMaxAfterBoundary: damped.length ? Number(Math.max(...damped.map((x) => x.ref.decayEnd - boundary)).toFixed(4)) : null,
          dampedShorterThanNatural: damped.every((x) => x.ref.decayEnd < x.natural - 0.05),
          nullVoiceUntouched: !!(nullVoice && nullVoice.trackId === null && nullVoice.decayEnd === nullNatural),
          cell2MainCount: cell2Main.length,
          cell2StartsNotEarly: cell2Main.length > 0 && cell2Main.every((v) => v.startTime >= boundary - 1e-6),
          cell2NaturalRing: cell2Main.length > 0 && Math.min(...cell2Main.map((v) => v.decayEnd - v.startTime)) > 0.25,
        };
        cleanupAudio();

        // Отдельный контракт фильтра dampRingingVoicesAt(trackId): одна дорожка vs другие и без trackId.
        resetBusForCtx(3);
        makeTrackPluck(ctx, mt, { startTime: 0.05, duration: 3, gain: 0.3 });
        makeTrackPluck(ctx, 777, { startTime: 0.05, duration: 3, gain: 0.3 });
        pluckString(ctx, { freq: 196, startTime: 0.05, duration: 3, gain: 0.25, pan: 0, brightness: 0.5, instrument: 'guitar' });
        const grpMain = ringingVoices.filter((v) => v.trackId === mt).map((v) => ({ v, nat: v.decayEnd }));
        const grpOther = ringingVoices.filter((v) => v.trackId === 777).map((v) => ({ v, nat: v.decayEnd }));
        const grpNull = ringingVoices.filter((v) => v.trackId === null).map((v) => ({ v, nat: v.decayEnd }));
        dampRingingVoicesAt(ctx, 0.5, 0.04, mt);
        out.trackFilter = {
          mainShortened: grpMain.length > 0 && grpMain.every((x) => x.v.decayEnd < 0.62 && x.v.decayEnd < x.nat - 0.05),
          otherUntouched: grpOther.length > 0 && grpOther.every((x) => x.v.decayEnd === x.nat),
          nullUntouched: grpNull.length > 0 && grpNull.every((x) => x.v.decayEnd === x.nat),
        };
        cleanupAudio();
      }

      // ---------- 5. Шаг X гасит все дорожки (без trackId в dampRingingVoicesAt) ----------
      {
        const ctx = resetBusForCtx(3);
        makeTrackPluck(ctx, mt, { startTime: 0.75, duration: 2.5, gain: 0.3 });
        makeTrackPluck(ctx, 777, { startTime: 0.75, duration: 2.5, gain: 0.3 });
        pluckString(ctx, { freq: 196, startTime: 0.75, duration: 2.5, gain: 0.25, pan: 0, brightness: 0.5, instrument: 'guitar' });
        const preVoices = ringingVoices.map((v) => ({ ref: v, natural: v.decayEnd }));
        const sq = { id: 921, events: [{ chord: 'C', span: 2 }], timeSig: '4/4' };
        const sec = { id: 920, timeSig: '4/4', squares: [sq] };
        const posCtx = { secId: sec.id, squareId: sq.id, eventIndex: 0, key: 'C' };
        schedulePatternForEvent('Am', 1.0, 0.5, posCtx, { mode: 'strum', subdivision: 1, steps: ['X'] },
          120, '4/4', sq, 0, 1, false, sec, { audio: true, visuals: false });
        out.muteX = {
          preVoicesCount: preVoices.length,
          hadAllThreeTrackKinds: preVoices.some((x) => x.ref.trackId === mt) && preVoices.some((x) => x.ref.trackId === 777) && preVoices.some((x) => x.ref.trackId === null),
          allCutAfterOneSecond: preVoices.every((x) => x.ref.decayEnd < 1.15 && x.ref.decayEnd < x.natural - 0.05),
        };
        cleanupAudio();
      }

      return out;
    });

    // Внешняя проверка результатов Node-assert'ами с читаемыми сообщениями.
    assert(report.wetSend && report.wetSend.hadBus, 'узел дорожки (trackBusNode) создан');
    assert.strictEqual(report.wetSend.extraBusConnectsFor12Voices, 0, 'после первого голоса 12 новых щипков не делают новых trackBusNode.connect');
    assert.strictEqual(report.wetSend.voicesFor12, 12, 'все 12 щипков создали живые голоса главной дорожки');
    assert(report.wetSend.rmsDryPath > 0.002, `сухой путь голосов через узел дорожки звучит (RMS=${report.wetSend.rmsDryPath})`);

    const ps = report.playerStrum.strumGains;
    assert(ps.length >= 4, `плеер сыграл удары боя D/U (получено ${ps.length})`);
    assert(ps.every((g) => Math.abs(g - 0.22) < 1e-9), `плеер играет бой с силой 0.22, фактически: ${ps.join(',')}`);

    const pp = report.playerPick.pickGains;
    assert(pp.length >= 4, `плеер сыграл щипки пика (получено ${pp.length})`);
    assert(pp.every((g) => Math.abs(g - 0.24) < 1e-9), `плеер играет перебор с силой 0.24, фактически: ${pp.join(',')}`);

    const dp = report.directPatternGains;
    assert(dp.strumGains.length >= 2 && dp.strumGains.every((g) => Math.abs(g - 0.34) < 1e-9), `прямой вызов боя вне softPlayerMix остаётся 0.34: ${dp.strumGains}`);
    assert(dp.pickGains.length >= 2 && dp.pickGains.every((g) => Math.abs(g - 0.42) < 1e-9), `прямой вызов пика вне softPlayerMix остаётся 0.42: ${dp.pickGains}`);

    assert.deepStrictEqual(report.visualOnly, { strumCalls: 0, pickCalls: 0, dampCalls: 0, bufferCalls: 0, voices: 0 },
      `немой визуальный проход не создаёт звука и не глушит струны: ${JSON.stringify(report.visualOnly)}`);

    assert(report.sixCellNatural.count > 5, `в шестёрках ячейки сыграны (голосов ${report.sixCellNatural.count})`);
    // 0.924 (B-137 п.8): прежний контракт «звон без обрыва между ударами» заменён
// заменой голоса: удар по струне гасит прежний голос за 40 мс, поэтому минимум
// по span — шаг рисунка (0,25 с при 120 BPM и subdivision 2) плюс фейд.
assert(report.sixCellNatural.minSpan >= 0.27, `повторный удар заменяет голос струны по п.8: минимальный span = шаг+фейд (minSpan=${report.sixCellNatural.minSpan} с)`);

    const b = report.boundary;
    assert(b.cell1MainCount > 0 && b.dampedCount > 0, `голоса 1-й ячейки звучат к стыку (${JSON.stringify(b)})`);
    assert(b.dampedMinAfterBoundary >= 0.02 && b.dampedMaxAfterBoundary <= 0.09, `хвост главной гасится на стыке мягко ~40 мс: ${b.dampedMinAfterBoundary}..${b.dampedMaxAfterBoundary} с`);
    assert(b.dampedShorterThanNatural, 'голоса 1-й ячейки действительно сокращены по сравнению с естественным хвостом');
    assert(b.nullVoiceUntouched, 'голоса без trackId (партии / таб-ноты) в scheduleNextEvent на стыке главной не обрываются');
    assert(report.trackFilter.mainShortened && report.trackFilter.otherUntouched && report.trackFilter.nullUntouched, `dampRingingVoicesAt(trackId) гасит только указанную дорожку: ${JSON.stringify(report.trackFilter)}`);
    assert(b.cell2MainCount > 0 && b.cell2StartsNotEarly && b.cell2NaturalRing, 'голоса 2-й ячейки стартуют на стыке; D заменён U по п.8 (span>шага), последний удар звенит полноценно');

    const mx = report.muteX;
    assert(mx.preVoicesCount >= 3 && mx.hadAllThreeTrackKinds, `для проверки X подготовлены 3 типа голосов (${JSON.stringify(mx)})`);
    assert(mx.allCutAfterOneSecond, `шаг X гасит все дорожки: ${JSON.stringify(mx)}`);

    console.log('OK B-130 guitar player sound (0.910):');
    console.log('  wet-send на дорожку без накопления connect, бой плеера 0.22, пик плеера 0.24, прямые вызовы 0.34/0.42,');
    console.log('  визуальный проход немой, звон внутри ячейки естественный, стык ~40 мс только этой дорожки, X гасит все.');
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
