'use strict';
/*
 * sound-meter.js — единый измеритель клавишного звука для браузерных тестов.
 *
 * Почему нельзя считать звук одним способом (старая ошибка группы тестов 0.714–0.762):
 *  - у клавиш дефолтный тембр `acoustic` (0.776, модуль keyboard-audio.js): он играет
 *    записями рояля Salamander через AudioBufferSourceNode (StruChordSampleBank), а не
 *    через OscillatorNode. У тембров simple/piano вместо сэмплов работают осцилляторы.
 *  - сэмплы тембра надо сначала загрузить (`preloadTracks`/`preloadTimbre`), как это
 *    делает настоящий плеер (`playAll()` -> «Подготовка клавишных звуков…»). Пока тембр
 *    не готов (`timbreReady === false`), `scheduleEvent` не находит сэмпл (`rec == null`)
 *    и молча возвращается без `stats.notes++`, а `previewPattern` ждёт конца загрузки и
 *    ставит шаги по таймеру `tick` (горизонт 200 мс), а не синхронно весь рисунок сразу.
 *  - у одной ноты `acoustic` стартует сэмпл ноты и отдельный источник демпфера (`release`
 *    или шум 0.08 с), поэтому считать просто «все BufferSource» или «по 6 осцилляторов»
 *    — считать не ноты.
 *
 * Измеритель делает две вещи в одном месте:
 *  1) `ensureKeysSoundReady(page)` — готовит AudioContext и загружает сэмплы тембров
 *     всех клавишных дорожек через публичный `StruChordAudio.preloadTracks`, ждёт
 *     `timbreReady` и заполняет индекс музыкальных буферов банка тембра.
 *  2) `installSoundMeter(page)` ставит в страницу `window.__soundMeter` с чтением:
 *       - `notes` (приращение `StruChordAudio.stats().notes` — ровно 1 на ноту плана),
 *       - `noteSources` — источники сэмплов тембра (`keySample: true`, по 1 на ноту) с
 *         точным временем старта `t` (аргумент `src.start(t)`) и MIDI-высотой `midi`,
 *         восстановленной по `baseMidi` записи и `playbackRate` (учтён micro-detune),
 *       - `oscCount`/`bufferCount`/`sources` — все источники звука в окне измерения.
 *     Работает и внутри одного `page.evaluate` (`mark()` -> действие -> `since()`),
 *     и через Node для кликов мышью (`measureSound(page, () => page.click(...))`).
 */

const SAMPLED_MODES = ['acoustic', 'rhodes', 'organ', 'pad'];

function installMeterInPage() {
  if (window.__soundMeter) return true;
  const log = [];
  const bufferBaseMidi = new Map();
  let markLog = 0;
  let markStats = null;

  function statsSnap() {
    try {
      if (window.StruChordAudio && typeof window.StruChordAudio.stats === 'function') {
        return window.StruChordAudio.stats();
      }
    } catch (_) {}
    return { notes: 0, events: 0, capped: 0, skippedGhost: 0, skippedMuted: 0, liveVoices: 0 };
  }

  if (typeof OscillatorNode !== 'undefined' && OscillatorNode.prototype && OscillatorNode.prototype.start) {
    const oscStart = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when) {
      try {
        const ctx = this.context;
        const t = typeof when === 'number' ? when : (ctx ? ctx.currentTime : 0);
        const freq = this.frequency ? this.frequency.value : 0;
        log.push({
          kind: 'osc', t, wall: ctx ? ctx.currentTime : 0, freq,
          midi: freq > 0 ? Math.round(69 + 12 * Math.log2(freq / 440)) : null,
          rate: null, dur: null, keySample: false,
        });
      } catch (_) {}
      return oscStart.apply(this, arguments);
    };
  }

  if (typeof AudioBufferSourceNode !== 'undefined' && AudioBufferSourceNode.prototype && AudioBufferSourceNode.prototype.start) {
    const bufStart = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when) {
      try {
        const ctx = this.context;
        const t = typeof when === 'number' ? when : (ctx ? ctx.currentTime : 0);
        const b = this.buffer;
        const base = b && bufferBaseMidi.has(b) ? bufferBaseMidi.get(b) : null;
        const rate = this.playbackRate ? this.playbackRate.value : 1;
        const midi = base !== null ? Math.round(base + 12 * Math.log2(rate)) : null;
        log.push({
          kind: 'buffer', t, wall: ctx ? ctx.currentTime : 0, freq: null, midi,
          rate, dur: b ? b.duration : null, keySample: base !== null,
        });
      } catch (_) {}
      return bufStart.apply(this, arguments);
    };
  }

  function mark() {
    markLog = log.length;
    markStats = statsSnap();
    return true;
  }

  function since() {
    const cur = statsSnap();
    const base = markStats || { notes: 0, events: 0, capped: 0, skippedGhost: 0, skippedMuted: 0 };
    const slice = log.slice(markLog);
    const noteSources = slice.filter((x) => x.keySample).sort((a, b) => a.t - b.t);
    return {
      notes: (cur.notes || 0) - (base.notes || 0),
      events: (cur.events || 0) - (base.events || 0),
      capped: (cur.capped || 0) - (base.capped || 0),
      skippedGhost: (cur.skippedGhost || 0) - (base.skippedGhost || 0),
      skippedMuted: (cur.skippedMuted || 0) - (base.skippedMuted || 0),
      liveVoices: cur.liveVoices || 0,
      sources: slice.map((x) => Object.assign({}, x)),
      noteSources,
      oscCount: slice.filter((x) => x.kind === 'osc').length,
      bufferCount: slice.filter((x) => x.kind === 'buffer').length,
    };
  }

  async function rebuildBankIndex() {
    const bank = window.StruChordSampleBank;
    if (!bank) return 0;
    const ctx = typeof getAudioContext === 'function' ? getAudioContext() : null;
    const modes = ['acoustic', 'rhodes', 'organ', 'pad'];
    for (const mode of modes) {
      try {
        if (!bank.ready(mode) || !ctx) continue;
        const entries = await bank.load(mode, ctx);
        (entries || []).forEach((entry) => {
          (entry.layers || []).forEach((layer) => {
            if (layer && layer.buffer) bufferBaseMidi.set(layer.buffer, entry.midi);
          });
        });
      } catch (_) {}
    }
    return bufferBaseMidi.size;
  }

  window.__soundMeter = {
    mark, since, rebuildBankIndex,
    stats: statsSnap,
    logLength: () => log.length,
  };
  mark();
  return true;
}

async function installSoundMeter(page) {
  await page.evaluate(installMeterInPage);
  return true;
}

/**
 * Подготавливает звук ровно так, как его готовит приложение для пользователя перед
 * воспроизведением плеера: возобновляет AudioContext, ждёт загрузки сэмплов тембров
 * клавишных дорожек (`preloadTracks`) и проверяет `timbreReady`.
 */
async function ensureKeysSoundReady(page, { timeout = 45000, trackIds = null } = {}) {
  await installSoundMeter(page);
  const info = await page.evaluate(async (ids) => {
    const ctx = getAudioContext();
    if (!ctx) throw new Error('AudioContext недоступен');
    if (ctx.state !== 'running') await ctx.resume();
    const T = window.StruChordTracks;
    const tracks = T && T.state ? (T.state().tracks || []).filter((t) => t.instrument === 'keys') : [];
    const wanted = ids ? tracks.filter((t) => ids.includes(t.id)) : tracks;
    if (window.StruChordAudio && wanted.length) {
      await window.StruChordAudio.preloadTracks(ctx, wanted);
    }
    // Тембр по умолчанию грузим в глобальный банк сэмплов и отдельно: он переживает
    // `startNewSongFromHome()` / `StruChordAudio.reset()` внутри тестов ниже по сценарию.
    const defaultMode = window.StruChordAudio && window.StruChordAudio.getMode ? window.StruChordAudio.getMode() : 'acoustic';
    if (window.StruChordAudio && defaultMode) {
      await window.StruChordAudio.preloadTimbre(ctx, defaultMode);
    }
    return {
      ctxState: ctx.state,
      defaultMode,
      keysTracks: tracks.map((t) => ({ id: t.id, instrument: t.instrument, timbre: window.StruChordAudio ? window.StruChordAudio.timbreFor(t) : null })),
    };
  }, trackIds);

  await page.waitForFunction((items, defaultMode) => {
    const T = window.StruChordTracks, A = window.StruChordAudio;
    if (!A) return false;
    if (defaultMode && !A.timbreReady(defaultMode)) return false;
    if (!T || !T.state) return true;
    return items.every((it) => {
      const t = T.track(it.id);
      return !t || A.timbreReady(A.timbreFor(t));
    });
  }, { timeout }, info.keysTracks, info.defaultMode);

  const meterState = await page.evaluate(async () => {
    const bankSize = window.__soundMeter ? await window.__soundMeter.rebuildBankIndex() : 0;
    const ctx = getAudioContext();
    return { bankSize, ctxState: ctx ? ctx.state : 'none' };
  });

  return Object.assign({}, info, meterState);
}

/**
 * Удобная обёртка для UI-замеров (например, кнопка `#b39AccPreview`):
 * ставит маркер, выполняет действие (клик мышью и т.п.) и даёт планировщику предпрослуха
 * поставить шаги по своему таймеру, затем возвращает `since()` измерителя.
 */
async function measureSound(page, action, { timeout = 6000, minNotes = 1 } = {}) {
  if (!page) throw new Error('measureSound: нужен page');
  await page.evaluate(() => {
    if (!window.__soundMeter) throw new Error('Измеритель не установлен — вызовите installSoundMeter или ensureKeysSoundReady');
    window.__soundMeter.mark();
  });
  if (typeof action === 'function') await action(page);
  await page.waitForFunction((need) => window.__soundMeter.since().notes >= need, { timeout }, minNotes).catch(() => {});
  return page.evaluate(() => window.__soundMeter.since());
}

module.exports = {
  SAMPLED_MODES,
  installSoundMeter,
  ensureKeysSoundReady,
  measureSound,
};
