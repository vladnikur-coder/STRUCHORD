#!/usr/bin/env python3
"""B-134 (0.927): stem splitter in the Playback drawer — both 6-stem models.

Adds, inside the backing-track IIFE (it already owns meta/audioBuffer/dbGet):
  * a "Стем-сплиттер" block in renderDrawer (after "Воспроизведение"),
  * model choice: BS-RoFormer-SW (better quality, WebGPU/Chrome) or
    HTDemucs 6s (lighter, WASM CPU path proven in Safari desktop),
  * on-demand model download into Cache Storage (never into the app file
    or the SW cache), exact-size checks, progress by phases
    (download -> session -> segments with %/ETA + heartbeat status),
  * a simultaneous stem player (play/pause/stop/seek/loop, per-stem
    volume + M/S) and WAV downloads. Stems are session-only.

Vendored pieces are read from the prototype folders already in the repo:
  six.js (StemSplitio infer.py port, MIT), elicwhite bs-roformer-web
  pipeline + STFT worker (MIT, see vendor/bsr/LICENSE in prototype2).
Apply once: python3 dev/tools/patch-b134-stems-0927.py
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
APP = ROOT / 'STR...html' if False else ROOT / ('STR' + 'UCHORD.html')

def read(rel):
    return (ROOT / rel).read_text(encoding='utf-8')

def strip_exports(code):
    return re.sub(r'^export\s+', '', code, flags=re.M)

six_src = strip_exports(read('dev/stem-prototype/six.js'))
bsr_src = strip_exports(read('dev/stem-prototype2/vendor/bsr/pipeline.js'))
fft_src = strip_exports(read('dev/stem-prototype2/vendor/bsr/fft-radix2.js'))
worker_src = read('dev/stem-prototype2/vendor/bsr/stft-worker.js')
worker_src = worker_src.replace("import { fftRadix2InPlace } from './fft-radix2.js';\n", '', 1)
worker_code = fft_src + '\n' + worker_src
assert '</script>' not in worker_code, 'worker code contains </script>'
assert "self.addEventListener('message'" in worker_code, 'worker handler missing'
assert 'separateSix' in six_src and 'separateStems' in bsr_src, 'vendored blocks missing'

SIX_BLOCK = "const btSix = (() => {\n" + six_src + "\n  return { separateSix, SIX_TRACKS };\n})();"
BSR_BLOCK = "const btBsr = (() => {\n" + bsr_src + "\n  return { separateStems, STEM_NAMES };\n})();"
WORKER_JSON = json.dumps(worker_code, ensure_ascii=True)

CSS = """
  .bt-stems-models { display: grid; gap: .45rem; margin: .5rem 0; }
  .bt-stems-model { display: flex; gap: .5rem; align-items: flex-start; padding: .5rem .6rem; border: 1px solid rgba(127,127,127,.35); border-radius: .6rem; cursor: pointer; }
  .bt-stems-model small { display: block; opacity: .75; margin-top: .15rem; }
  .bt-stems-model input { margin-top: .2rem; }
  .bt-stems-progress { height: 8px; border-radius: 999px; background: rgba(127,127,127,.25); overflow: hidden; margin: .5rem 0 .3rem; }
  .bt-stems-progress-fill { height: 100%; width: 0%; background: #2f6fed; transition: width .15s; }
  .bt-stems-progress.is-indeterminate .bt-stems-progress-fill { width: 35%; transition: none; animation: btStemsSlide 1.15s ease-in-out infinite; }
  @keyframes btStemsSlide { 0% { transform: translateX(-110%); } 100% { transform: translateX(310%); } }
  .bt-stems-progress.is-live .bt-stems-progress-fill { background-image: repeating-linear-gradient(45deg, rgba(255,255,255,.28) 0 8px, rgba(255,255,255,0) 8px 16px); animation: btStemsStripes .7s linear infinite; }
  @keyframes btStemsStripes { from { background-position: 0 0; } to { background-position: -23px 0; } }
  .bt-stems-status { display: block; font-size: .88rem; opacity: .9; margin: .25rem 0 .4rem; min-height: 1.25em; }
  .bt-stems-rows { display: grid; gap: .35rem; margin-top: .5rem; }
  .bt-stems-row { display: grid; grid-template-columns: minmax(74px,120px) 1fr 46px 34px 34px 44px; gap: .5rem; align-items: center; padding: .35rem 0; border-top: 1px solid rgba(127,127,127,.18); }
  .bt-stems-row:first-child { border-top: 0; }
  .bt-stems-name { font-weight: 600; }
  .bt-stems-vol { font-variant-numeric: tabular-nums; text-align: right; opacity: .85; }
  .bt-stems-row.is-dim { opacity: .45; }
  .bt-stems-ms.is-on.bt-stems-mute { background: #d33; border-color: #d33; color: #fff; }
  .bt-stems-ms.is-on.bt-stems-solo { background: #e8a400; border-color: #e8a400; color: #161616; }
  .bt-stems-dl { font-size: .85rem; text-align: right; }
  .bt-stems-seek { width: 100%; margin: .3rem 0; }
  @media (max-width: 560px) { .bt-stems-row { grid-template-columns: 68px 1fr 40px 30px 30px 38px; gap: .35rem; } }
"""

JS = r'''
  // B-134 (0.927) / STRB134STEMS: stem splitter — both 6-stem models with
  // a user choice. Models download on demand into Cache Storage (never
  // into the app file or the service-worker cache). Stems live in this
  // session only (like the B-135 tempo percent); WAV downloads keep copies.
  // WebGPU is used when offered; otherwise a memory-light WASM attempt
  // runs (best effort — on phones a 6-stem model may still not fit, and
  // the status then says so honestly instead of hanging silently).
  const BT_STEMS_MAX_SECONDS = 180;
  const BT_STEMS_TRACKS = ['drums', 'bass', 'other', 'vocals', 'guitar', 'piano'];
  const BT_STEMS_LABELS = { drums: 'Барабаны', bass: 'Бас', other: 'Остальное', vocals: 'Вокал', guitar: 'Гитара', piano: 'Пианино' };
  const BT_HT6_URL = 'https://huggingface.co/StemSplitio/htdemucs-6s-onnx/resolve/main/htdemucs_6s_fp16weights.onnx';
  const BT_HT6_BYTES = 136428532;
  const BT_BSR_URL = 'https://huggingface.co/elicwhite/bs-roformer-sw-6stem-onnx/resolve/main/bs_roformer_sw_6stem_fp16.onnx';
  const BT_ORT_121 = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/';
  const BT_ORT_BSR = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.24.0-dev.20251116-b39e144322/dist/';
  const btStemsState = {
    model: (typeof navigator !== 'undefined' && navigator.gpu) ? 'bsr' : 'ht6',
    running: false, cancel: false, status: '', phase: '', progress: -1,
    infer: null, timer: 0, startedAt: 0,
  };
  const btStemPlayer = { ctx: null, items: [], playing: false, startedAt: 0, offset: 0, raf: 0, duration: 0, modelLabel: '' };
  let btStemsWorkerUrl = '';
  let btHtWasmPromise = null, btHtWasmFreshPromise = null, btHtGpuPromise = null, btBsrOrtPromise = null, btBsrClassicLoaded = false;

  function btStemsErr(e) { return e && e.message ? e.message : String(e); }
  function btStemsFmtEta(sec) {
    sec = Math.round(sec);
    if (sec < 60) return sec + ' сек';
    return Math.floor(sec / 60) + ' мин ' + (sec % 60) + ' сек';
  }
  function btStemsFmtClock(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  }
  function btStemsStatus(text) {
    btStemsState.status = text || '';
    const el = $('btStemsStatus');
    if (el) el.textContent = btStemsState.status;
  }
  function btStemsPaintProgress() {
    const wrap = $('btStemsProgressWrap'), fill = $('btStemsProgressFill');
    if (!wrap || !fill) return;
    const st = btStemsState;
    wrap.style.display = (st.phase || st.progress >= 0) ? 'block' : 'none';
    wrap.classList.toggle('is-indeterminate', st.phase === 'session');
    wrap.classList.toggle('is-live', st.phase === 'infer');
    if (st.phase !== 'session') fill.style.width = Math.max(0, Math.min(100, (st.progress || 0) * 100)) + '%';
  }
  function btStemsRefreshControls() {
    const run = $('btStemsRun'), cancel = $('btStemsCancel');
    const hasAudio = !!(meta && audioBuffer && !missingAudio);
    if (run) run.disabled = btStemsState.running || !hasAudio;
    if (cancel) cancel.disabled = !btStemsState.running;
    btStemsPaintProgress();
  }
  function btStemsHeartbeat() {
    const st = btStemsState;
    if (!st.running || !st.infer) return;
    const wait = Math.max(0, Math.round((Date.now() - st.infer.at) / 1000));
    const total = Math.max(0, Math.round((Date.now() - st.startedAt) / 1000));
    const seg = st.infer.current > 0
      ? 'сегмент ' + st.infer.current + ' из ' + st.infer.total + ' (' + Math.round(st.infer.ratio * 100) + '%)'
      : 'первый сегмент';
    const eta = st.infer.etaSec && isFinite(st.infer.etaSec) && st.infer.etaSec >= 0 ? ', осталось ~' + btStemsFmtEta(st.infer.etaSec) : '';
    btStemsStatus('Разделяю: ' + seg + eta + ' · прошло ' + btStemsFmtEta(total) + ', текущий сегмент — ' + wait + ' сек…');
  }
  function btStemsStopHeartbeat() {
    if (btStemsState.timer) { clearInterval(btStemsState.timer); btStemsState.timer = 0; }
  }
  function btStemsStartHeartbeat() {
    btStemsStopHeartbeat();
    btStemsState.timer = setInterval(btStemsHeartbeat, 1000);
  }
  function btStemsSetPhase(phase, ratio) {
    const st = btStemsState;
    st.phase = phase || '';
    if (typeof ratio === 'number') st.progress = ratio;
    if (phase === 'infer') {
      st.infer = { current: 0, total: 0, ratio: st.progress > 0 ? st.progress : 0, etaSec: null, at: Date.now() };
      st.startedAt = Date.now();
      btStemsStartHeartbeat();
    }
    btStemsPaintProgress();
  }
  function btStemsSetInfer(ratio, current, total, etaSec) {
    const st = btStemsState;
    st.progress = ratio;
    st.infer = { current, total, ratio, etaSec, at: Date.now() };
    btStemsPaintProgress();
    const eta = etaSec && isFinite(etaSec) && etaSec >= 0 ? ', осталось ~' + btStemsFmtEta(etaSec) : '';
    btStemsStatus('Разделяю: сегмент ' + current + ' из ' + total + ' (' + Math.round(ratio * 100) + '%)' + eta + '…');
  }
  function btStemsDiagnostics() {
    const gpuApi = typeof navigator !== 'undefined' && !!navigator.gpu;
    return 'WebGPU API ' + (gpuApi ? 'есть' : 'нет') + ', SharedArrayBuffer ' + (window.crossOriginIsolated ? 'есть' : 'нет') + ', ядер: ' + (navigator.hardwareConcurrency || '?');
  }

  // ---- simultaneous stem player (session-only stems) ----
  function btStemsItemGain(it) {
    if (it.muted) return 0;
    const anySolo = btStemPlayer.items.some((x) => x.solo);
    return anySolo && !it.solo ? 0 : (it.volume || 0);
  }
  function btStemsApplyGains() {
    const ctx = btStemPlayer.ctx;
    if (!ctx) return;
    for (const it of btStemPlayer.items) {
      if (it.gain) it.gain.gain.setTargetAtTime(btStemsItemGain(it), ctx.currentTime, 0.015);
    }
  }
  function btStemsEnsureCtx() {
    const P = btStemPlayer;
    if (!P.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      P.ctx = new AC({ sampleRate: 44100 });
    }
    if (P.ctx.state === 'suspended') P.ctx.resume();
    return P.ctx;
  }
  function btStemsStopSources() {
    for (const it of btStemPlayer.items) {
      if (it.source) {
        const src = it.source;
        it.source = null;
        src.onended = null;
        try { src.stop(); } catch (_) {}
        try { src.disconnect(); } catch (_) {}
      }
    }
  }
  function btStemsPlayerPosition() {
    const P = btStemPlayer;
    if (!P.duration || !P.ctx || !P.playing) return P.offset || 0;
    let pos = P.offset + (P.ctx.currentTime - P.startedAt);
    const loopEl = $('btStemsLoop');
    if (loopEl && loopEl.checked) pos %= P.duration;
    return Math.max(0, Math.min(pos, P.duration));
  }
  function btStemsPlayerUi() {
    const P = btStemPlayer;
    const b = $('btStemsPlay');
    if (b) b.textContent = P.playing ? '❚❚ Пауза' : '▶ Играть';
    const t = $('btStemsTime');
    if (t) t.textContent = btStemsFmtClock(btStemsPlayerPosition()) + ' / ' + btStemsFmtClock(P.duration);
    const s = $('btStemsSeek');
    if (s && document.activeElement !== s) s.value = String(btStemsPlayerPosition());
  }
  function btStemsPlayerTick() {
    const P = btStemPlayer;
    if (!P.playing) return;
    const loopEl = $('btStemsLoop');
    if (!(loopEl && loopEl.checked) && P.duration && btStemsPlayerPosition() >= P.duration) { btStemsStopPlayer(); return; }
    btStemsPlayerUi();
    P.raf = requestAnimationFrame(btStemsPlayerTick);
  }
  function btStemsStartPlayer(offset) {
    const P = btStemPlayer;
    if (!P.items.length || !P.duration) return;
    const ctx = btStemsEnsureCtx();
    btStemsStopSources();
    cancelAnimationFrame(P.raf);
    const loopEl = $('btStemsLoop');
    const off = clamp(offset || 0, 0, Math.max(0, P.duration - 0.05));
    P.offset = off;
    P.startedAt = ctx.currentTime;
    P.playing = true;
    for (const it of P.items) {
      const src = ctx.createBufferSource();
      src.buffer = it.buffer;
      src.loop = !!(loopEl && loopEl.checked);
      src.connect(it.gain);
      src.onended = () => { if (it.source === src && P.playing && !(loopEl && loopEl.checked)) btStemsStopPlayer(); };
      it.source = src;
      src.start(0, off);
    }
    btStemsPlayerUi();
    P.raf = requestAnimationFrame(btStemsPlayerTick);
  }
  function btStemsPausePlayer() {
    const P = btStemPlayer;
    P.offset = btStemsPlayerPosition();
    P.playing = false;
    btStemsStopSources();
    cancelAnimationFrame(P.raf);
    btStemsPlayerUi();
  }
  function btStemsStopPlayer() {
    const P = btStemPlayer;
    P.playing = false;
    P.offset = 0;
    btStemsStopSources();
    cancelAnimationFrame(P.raf);
    btStemsPlayerUi();
  }
  function btStemsTeardownPlayer() {
    const P = btStemPlayer;
    P.playing = false;
    P.offset = 0;
    btStemsStopSources();
    cancelAnimationFrame(P.raf);
    for (const it of P.items) {
      if (it.gain) { try { it.gain.disconnect(); } catch (_) {} }
      if (it.downloadUrl) { try { URL.revokeObjectURL(it.downloadUrl); } catch (_) {} }
    }
    P.items = [];
    P.duration = 0;
  }
  function btStemsEncodeWav(left, right, sampleRate) {
    const n = Math.min(left.length, right.length);
    const buf = new ArrayBuffer(44 + n * 4);
    const dv = new DataView(buf);
    let p = 0;
    const ws = (s) => { for (let i = 0; i < s.length; i++) dv.setUint8(p++, s.charCodeAt(i)); };
    const w32 = (v) => { dv.setUint32(p, v, true); p += 4; };
    const w16 = (v) => { dv.setUint16(p, v, true); p += 2; };
    ws('RIFF'); w32(36 + n * 4); ws('WAVE'); ws('fmt '); w32(16); w16(1); w16(2);
    w32(sampleRate); w32(sampleRate * 4); w16(4); w16(16); ws('data'); w32(n * 4);
    for (let i = 0; i < n; i++) {
      let l = left[i], r = right[i];
      l = l > 1 ? 1 : l < -1 ? -1 : l;
      r = r > 1 ? 1 : r < -1 ? -1 : r;
      dv.setInt16(p, Math.round(l * 32767), true); p += 2;
      dv.setInt16(p, Math.round(r * 32767), true); p += 2;
    }
    return new Blob([buf], { type: 'audio/wav' });
  }
  function btStemsBuildPlayer(stems, modelLabel) {
    btStemsTeardownPlayer();
    const ctx = btStemsEnsureCtx();
    const P = btStemPlayer;
    P.modelLabel = modelLabel || '';
    for (const name of BT_STEMS_TRACKS) {
      const st = stems[name];
      if (!st) continue;
      const len = Math.min(st.left.length, st.right.length);
      const buffer = ctx.createBuffer(2, len, 44100);
      buffer.copyToChannel(st.left, 0);
      buffer.copyToChannel(st.right, 1);
      const gain = ctx.createGain();
      gain.gain.value = 1;
      gain.connect(ctx.destination);
      let url = '';
      try { url = URL.createObjectURL(btStemsEncodeWav(st.left, st.right, 44100)); } catch (_) {}
      P.items.push({ name, label: BT_STEMS_LABELS[name] || name, buffer, gain, source: null, volume: 1, muted: false, solo: false, downloadUrl: url });
      if (!P.duration && len) P.duration = len / 44100;
    }
  }

  // ---- vendored engines (wrapped: no scope pollution in the IIFE) ----
  /*__BT_SIX_BLOCK__*/
  /*__BT_BSR_BLOCK__*/
  const BT_BSR_WORKER_CODE = __BT_WORKER_JSON__;
  function btStemsGetWorkerUrl() {
    if (!btStemsWorkerUrl) {
      btStemsWorkerUrl = URL.createObjectURL(new Blob([BT_BSR_WORKER_CODE], { type: 'text/javascript' }));
    }
    return btStemsWorkerUrl;
  }

  // ---- model download (Cache Storage, on demand only) ----
  async function btStemsFetchModel(url, cacheName, label, expectedBytes) {
    btStemsSetPhase('download', 0);
    try {
      const cache = await caches.open(cacheName);
      const hit = await cache.match(url);
      if (hit) {
        const buf = await hit.arrayBuffer();
        const ok = expectedBytes ? buf.byteLength === expectedBytes : buf.byteLength > 300000000;
        if (ok) {
          btStemsStatus('Модель (' + label + ') — уже в кэше браузера');
          btStemsSetPhase('download', 1);
          return buf;
        }
        btStemsStatus('Кэш браузера повреждён (размер ' + buf.byteLength + ') — скачиваю модель заново');
        try { await cache.delete(url); } catch (_) {}
      }
    } catch (_) { /* Cache Storage недоступен — скачаем заново */ }
    btStemsStatus('Скачиваю модель: ' + label + ' (один раз, дальше из кэша)…');
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('Не удалось скачать модель (' + resp.status + ')');
    const total = Number(resp.headers.get('Content-Length')) || 0;
    let buffer;
    if (resp.body && total > 0) {
      const reader = resp.body.getReader();
      const chunks = [];
      let loaded = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.length;
        btStemsSetPhase('download', loaded / total);
        btStemsStatus('Скачиваю модель… ' + Math.round(loaded / total * 100) + '% (' + (loaded / 1048576).toFixed(1) + ' из ' + (total / 1048576).toFixed(1) + ' МБ)');
        if (btStemsState.cancel) throw new Error('cancelled');
      }
      buffer = new ArrayBuffer(loaded);
      const u8 = new Uint8Array(buffer);
      let off = 0;
      for (const c of chunks) { u8.set(c, off); off += c.length; }
      chunks.length = 0;
    } else {
      buffer = await resp.arrayBuffer();
      btStemsSetPhase('download', 1);
    }
    if (expectedBytes && buffer.byteLength !== expectedBytes) {
      throw new Error('Модель скачалась не полностью: ' + buffer.byteLength + ' байт вместо ' + expectedBytes);
    }
    if (!expectedBytes && total > 0 && buffer.byteLength !== total) {
      throw new Error('Модель скачалась не полностью: ' + buffer.byteLength + ' байт вместо ' + total);
    }
    try {
      const cache = await caches.open(cacheName);
      await cache.put(url, new Response(buffer));
      btStemsStatus('Модель сохранена в кэш браузера');
    } catch (_) { /* в следующий раз скачается снова */ }
    return buffer;
  }

  // ---- ONNX Runtime loaders (on demand, per engine) ----
  async function btStemsInitWasmModule(url) {
    const m = await import(url);
    m.env.wasm.wasmPaths = BT_ORT_121;
    try {
      m.env.wasm.numThreads = window.crossOriginIsolated
        ? Math.max(1, Math.min(4, navigator.hardwareConcurrency || 1)) : 1;
    } catch (_) {}
    return m;
  }
  function btStemsLoadHtWasm() {
    if (!btHtWasmPromise) btHtWasmPromise = btStemsInitWasmModule(BT_ORT_121 + 'ort.wasm.min.mjs');
    return btHtWasmPromise;
  }
  function btStemsLoadHtWasmFresh() {
    // Fresh module copy (different mirror): after an abort the first
    // copy's backend stays broken for the page life — documented ORT
    // behaviour — so a genuine retry needs a new runtime instance.
    if (!btHtWasmFreshPromise) btHtWasmFreshPromise = btStemsInitWasmModule('https://unpkg.com/onnxruntime-web@1.21.0/dist/ort.wasm.min.mjs');
    return btHtWasmFreshPromise;
  }
  function btStemsLoadHtGpu() {
    if (!btHtGpuPromise) btHtGpuPromise = btStemsInitWasmModule(BT_ORT_121 + 'ort.all.min.mjs');
    return btHtGpuPromise;
  }
  function btStemsLoadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Не удалось загрузить ONNX Runtime: ' + src));
      document.head.appendChild(s);
    });
  }
  function btStemsLoadBsrOrt() {
    if (!btBsrOrtPromise) {
      btBsrOrtPromise = (async () => {
        if (!btBsrClassicLoaded) {
          await btStemsLoadScript(BT_ORT_BSR + 'ort.all.min.js');
          btBsrClassicLoaded = true;
        }
        const ort = window.ort;
        if (!ort || !ort.InferenceSession) throw new Error('ONNX Runtime не инициализировался');
        ort.env.wasm.wasmPaths = BT_ORT_BSR;
        try {
          ort.env.wasm.numThreads = window.crossOriginIsolated
            ? Math.max(1, Math.min(4, navigator.hardwareConcurrency || 1)) : 1;
        } catch (_) {}
        try { ort.env.logLevel = 'warning'; } catch (_) {}
        return ort;
      })();
    }
    return btBsrOrtPromise;
  }

  // ---- source PCM from the loaded backing recording ----
  async function btStemsSourcePcm() {
    btStemsSetPhase('session');
    btStemsStatus('Готовлю аудио из загруженной записи…');
    let buffer = audioBuffer;
    if (!buffer) {
      const blob = meta && meta.id ? await dbGet(meta.id) : null;
      if (!blob) throw new Error('Аудиофайл записи не найден в этом браузере');
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      try { buffer = await ctx.decodeAudioData(await blob.arrayBuffer()); }
      finally { try { await ctx.close(); } catch (_) {} }
    }
    if (!buffer) throw new Error('Запись ещё не декодирована — подождите загрузки волны и попробуйте ещё раз');
    if (buffer.duration > BT_STEMS_MAX_SECONDS) {
      throw new Error('Запись длиннее ' + BT_STEMS_MAX_SECONDS + ' сек (' + Math.round(buffer.duration) + ' сек). Для сплиттера нужен фрагмент до 3 минут');
    }
    let out = buffer;
    if (buffer.sampleRate !== 44100) {
      const SR = 44100;
      const off = new OfflineAudioContext(2, Math.ceil(buffer.duration * SR), SR);
      const src = off.createBufferSource();
      src.buffer = buffer;
      src.connect(off.destination);
      src.start();
      out = await off.startRendering();
    }
    const left = new Float32Array(out.getChannelData(0));
    const right = out.numberOfChannels > 1 ? new Float32Array(out.getChannelData(1)) : new Float32Array(left);
    return { left, right };
  }

  // ---- engine 1: HTDemucs 6 stems (waveform in/out) ----
  async function btStemsRunHt6(left, right) {
    const label = 'HTDemucs 6 стемов, fp16-веса · 136 МБ';
    const bytes = await btStemsFetchModel(BT_HT6_URL, 'stem-models-v1', label, BT_HT6_BYTES);
    btStemsSetPhase('session');
    const gpuApi = typeof navigator !== 'undefined' && !!navigator.gpu;
    btStemsStatus('Диагностика: ' + btStemsDiagnostics());
    const attempts = [];
    if (gpuApi) attempts.push({ name: 'GPU (WebGPU)', load: btStemsLoadHtGpu, eps: ['webgpu'], opt: 'basic' });
    attempts.push({ name: 'CPU (WASM, экономный режим)', load: btStemsLoadHtWasm, eps: ['wasm'], opt: 'disabled', memArena: false, memPattern: false });
    attempts.push({ name: 'CPU (WASM, свежий рантайм)', load: btStemsLoadHtWasmFresh, eps: ['wasm'], opt: 'basic', memArena: false, memPattern: false });
    let lastErr = null, created = null;
    for (const a of attempts) {
      if (btStemsState.cancel) throw new Error('cancelled');
      try {
        const ortMod = await a.load();
        const opts = { executionProviders: a.eps, graphOptimizationLevel: a.opt };
        if (a.memArena !== undefined) { opts.enableCpuMemArena = a.memArena; opts.enableMemPattern = a.memPattern; }
        btStemsStatus('Пробую движок ' + a.name + '…');
        const session = await ortMod.InferenceSession.create(new Uint8Array(bytes), opts);
        created = { session, ortMod, providerLabel: a.name };
        break;
      } catch (e) {
        lastErr = e;
        btStemsStatus('Движок ' + a.name + ' не завёлся: ' + btStemsErr(e));
      }
    }
    if (!created) throw lastErr || new Error('Не удалось создать сессию HTDemucs 6');
    btStemsSetPhase('infer', 0);
    btStemsStatus('Модель загружена (' + label + '), движок: ' + created.providerLabel + '. Разделяю…');
    try {
      const stems = await btSix.separateSix(created.session, created.ortMod, left, right, {
        onProgress: (done, total) => btStemsSetInfer(total ? done / total : 0, done, total, null),
        isCancelled: () => btStemsState.cancel,
      });
      return { stems, providerLabel: created.providerLabel, label };
    } finally {
      try { await created.session.release(); } catch (_) {}
    }
  }

  // ---- engine 2: BS-RoFormer-SW 6 stems (host STFT pipeline) ----
  async function btStemsRunBsr(left, right) {
    const label = 'BS-RoFormer-SW 6 стемов, fp16 · 336 МБ';
    let bytes = await btStemsFetchModel(BT_BSR_URL, 'stem-models-v2', label, 0);
    btStemsSetPhase('session');
    const ort = await btStemsLoadBsrOrt();
    const gpuApi = typeof navigator !== 'undefined' && !!navigator.gpu;
    btStemsStatus('Диагностика: ' + btStemsDiagnostics());
    const opts = { graphOptimizationLevel: 'disabled' };
    let providerLabel;
    if (gpuApi) {
      opts.executionProviders = ['webgpu', 'wasm'];
      providerLabel = 'GPU (WebGPU)';
    } else {
      opts.executionProviders = ['wasm'];
      opts.enableCpuMemArena = false;
      opts.enableMemPattern = false;
      providerLabel = 'CPU (WASM, экономная попытка)';
      btStemsStatus('WebGPU нет — пробую CPU (WASM). На телефоне/Safari этой модели может не хватить памяти; тогда выберите HTDemucs 6.');
    }
    btStemsStatus('Создаю сессию (' + label + '), движок: ' + providerLabel + '…');
    const session = await ort.InferenceSession.create(new Uint8Array(bytes), opts);
    bytes = null; // JS-копия модели больше не нужна: ORT держит свою
    btStemsSetPhase('infer', 0);
    btStemsStatus('Модель загружена (' + label + '), движок: ' + providerLabel + '. Разделяю…');
    try {
      const planar = await btBsr.separateStems({
        audio: { left, right },
        session,
        numWorkers: 2,
        stftWorkerUrl: btStemsGetWorkerUrl(),
        isCancelled: () => btStemsState.cancel,
        onProgress: (p) => btStemsSetInfer(p.segment / p.totalSegments, p.segment, p.totalSegments, p.etaSec),
      });
      const N = left.length;
      const stems = {};
      for (const name of BT_STEMS_TRACKS) {
        const pl = planar[name];
        if (pl) stems[name] = { left: pl.slice(0, N), right: pl.slice(N, 2 * N) };
      }
      return { stems, providerLabel, label };
    } finally {
      try { await session.release(); } catch (_) {}
    }
  }

  // ---- UI: markup + binding (renderDrawer re-renders often; state lives here) ----
  function btStemsMarkup() {
    const st = btStemsState;
    const hasAudio = !!(meta && audioBuffer && !missingAudio);
    const modelRadio = (value, title, desc) =>
      '<label class="bt-stems-model"><input type="radio" name="btStemModel" value="' + value + '"' + (st.model === value ? ' checked' : '') + '><span><strong>' + title + '</strong><small>' + desc + '</small></span></label>';
    let rows = '';
    if (btStemPlayer.items.length) {
      rows = btStemPlayer.items.map((it) => {
        const dim = btStemsItemGain(it) === 0 ? ' is-dim' : '';
        return '<div class="bt-stems-row' + dim + '" data-bt-stem-row="' + it.name + '">'
          + '<span class="bt-stems-name">' + escapeHtml(it.label) + '</span>'
          + '<input type="range" class="bt-range" min="0" max="1.5" step="0.01" value="' + it.volume + '" data-bt-stem-vol aria-label="Громкость: ' + escapeHtml(it.label) + '">'
          + '<span class="bt-stems-vol" data-bt-stem-volval>' + Math.round(it.volume * 100) + '%</span>'
          + '<button type="button" class="bt-btn bt-btn--sm bt-stems-ms bt-stems-mute' + (it.muted ? ' is-on' : '') + '" data-bt-stem-mute aria-pressed="' + it.muted + '" title="Выключить дорожку">M</button>'
          + '<button type="button" class="bt-btn bt-btn--sm bt-stems-ms bt-stems-solo' + (it.solo ? ' is-on' : '') + '" data-bt-stem-solo aria-pressed="' + it.solo + '" title="Слушать только эту дорожку">S</button>'
          + '<a class="bt-stems-dl" href="' + (it.downloadUrl || '#') + '" download="' + it.name + '.wav">WAV</a>'
          + '</div>';
      }).join('');
    }
    const transport = btStemPlayer.items.length
      ? '<div class="bt-row bt-stems-transport">'
        + '<button type="button" class="bt-btn" id="btStemsPlay">' + (btStemPlayer.playing ? '❚❚ Пауза' : '▶ Играть') + '</button>'
        + '<button type="button" class="bt-btn" id="btStemsStop">■ Стоп</button>'
        + '<label class="bt-field-inline"><input id="btStemsLoop" type="checkbox"> Цикл</label>'
        + '<output class="bt-readout" id="btStemsTime">' + btStemsFmtClock(btStemsPlayerPosition()) + ' / ' + btStemsFmtClock(btStemPlayer.duration) + '</output>'
        + '</div>'
        + '<input id="btStemsSeek" class="bt-range bt-stems-seek" type="range" min="0" max="' + btStemPlayer.duration + '" step="0.1" value="' + btStemsPlayerPosition() + '" aria-label="Позиция стемов">'
        + '<div class="bt-stems-rows">' + rows + '</div>'
        + '<p class="bt-hint-text">Разделено моделью: ' + escapeHtml(btStemPlayer.modelLabel || '') + '</p>'
      : '';
    return '<section class="bt-block bt-stems-block" aria-label="Стем-сплиттер">'
      + '<h3 class="bt-block-title">Стем-сплиттер</h3>'
      + '<p class="bt-hint-text">Разделить загруженную запись на 6 дорожек: барабаны, бас, остальное, вокал, гитара, пианино. Модель скачивается один раз в браузер (не в приложение); стемы живут в этой сессии — скачайте WAV, если нужны файлы.</p>'
      + '<div class="bt-stems-models">'
      + modelRadio('bsr', 'BS-RoFormer-SW · качество выше', '336 МБ · WebGPU (Chrome/Edge); без WebGPU — медленная попытка на CPU')
      + modelRadio('ht6', 'HTDemucs 6 · легче', '136 МБ · работает и на CPU (медленно); бас может уходить в гитару')
      + '</div>'
      + '<div class="bt-row"><button type="button" class="bt-btn bt-btn--accent" id="btStemsRun" data-bt-stems-action="run"' + (st.running || !hasAudio ? ' disabled' : '') + '>' + (st.running ? 'Разделяю…' : 'Разделить на стемы') + '</button>'
      + '<button type="button" class="bt-btn" id="btStemsCancel" data-bt-stems-action="cancel"' + (st.running ? '' : ' disabled') + '>Отменить</button></div>'
      + '<div class="bt-stems-progress" id="btStemsProgressWrap" style="display:' + (st.phase || st.progress >= 0 ? 'block' : 'none') + '"><div class="bt-stems-progress-fill" id="btStemsProgressFill"></div></div>'
      + '<output class="bt-stems-status" id="btStemsStatus" aria-live="polite">' + escapeHtml(st.status || (hasAudio ? '' : 'Сначала загрузите запись выше.')) + '</output>'
      + transport
      + '</section>';
  }
  function bindBtStems(drawer) {
    if (!drawer) return;
    drawer.querySelectorAll('input[name="btStemModel"]').forEach((r) => {
      if (r.checked) btStemsState.model = r.value;
      r.onchange = () => { btStemsState.model = r.value; };
    });
    const run = drawer.querySelector('[data-bt-stems-action="run"]');
    if (run) run.onclick = () => runBtStems();
    const cancel = drawer.querySelector('[data-bt-stems-action="cancel"]');
    if (cancel) cancel.onclick = () => {
      btStemsState.cancel = true;
      btStemsStatus('Отменяю (применится между сегментами)…');
    };
    const play = $('btStemsPlay');
    if (play) play.onclick = () => {
      const P = btStemPlayer;
      if (P.playing) btStemsPausePlayer();
      else {
        if (P.duration && P.offset >= P.duration - 0.05) P.offset = 0;
        btStemsStartPlayer(P.offset);
      }
    };
    const stop = $('btStemsStop');
    if (stop) stop.onclick = () => btStemsStopPlayer();
    const loop = $('btStemsLoop');
    if (loop) loop.onchange = () => { if (btStemPlayer.playing) btStemsStartPlayer(btStemsPlayerPosition()); };
    const seek = $('btStemsSeek');
    if (seek) seek.oninput = () => {
      const t = parseFloat(seek.value) || 0;
      if (btStemPlayer.playing) btStemsStartPlayer(t);
      else { btStemPlayer.offset = t; btStemsPlayerUi(); }
    };
    drawer.querySelectorAll('[data-bt-stem-row]').forEach((row) => {
      const name = row.getAttribute('data-bt-stem-row');
      const it = btStemPlayer.items.find((x) => x.name === name);
      if (!it) return;
      const vol = row.querySelector('[data-bt-stem-vol]');
      const val = row.querySelector('[data-bt-stem-volval]');
      const mute = row.querySelector('[data-bt-stem-mute]');
      const solo = row.querySelector('[data-bt-stem-solo]');
      if (vol) vol.oninput = () => {
        it.volume = parseFloat(vol.value) || 0;
        if (val) val.textContent = Math.round(it.volume * 100) + '%';
        btStemsApplyGains();
        row.classList.toggle('is-dim', btStemsItemGain(it) === 0);
      };
      if (mute) mute.onclick = () => {
        it.muted = !it.muted;
        mute.classList.toggle('is-on', it.muted);
        mute.setAttribute('aria-pressed', String(it.muted));
        btStemsApplyGains();
        row.classList.toggle('is-dim', btStemsItemGain(it) === 0);
      };
      if (solo) solo.onclick = () => {
        it.solo = !it.solo;
        solo.classList.toggle('is-on', it.solo);
        solo.setAttribute('aria-pressed', String(it.solo));
        btStemsApplyGains();
        drawer.querySelectorAll('[data-bt-stem-row]').forEach((r2) => {
          const it2 = btStemPlayer.items.find((x) => x.name === r2.getAttribute('data-bt-stem-row'));
          r2.classList.toggle('is-dim', !!it2 && btStemsItemGain(it2) === 0);
        });
      };
    });
    btStemsRefreshControls();
    btStemsPaintProgress();
  }
  async function runBtStems() {
    const st = btStemsState;
    if (st.running) return;
    if (!meta || missingAudio) {
      btStemsStatus('Сначала загрузите запись в «Плейбек».');
      toast('Сначала загрузите запись в «Плейбек»');
      return;
    }
    st.running = true;
    st.cancel = false;
    st.startedAt = Date.now();
    st.progress = -1;
    st.infer = null;
    btStemsTeardownPlayer();
    btStemsRefreshControls();
    const t0 = Date.now();
    try {
      const src = await btStemsSourcePcm();
      if (st.cancel) throw new Error('cancelled');
      const res = st.model === 'ht6'
        ? await btStemsRunHt6(src.left, src.right)
        : await btStemsRunBsr(src.left, src.right);
      if (st.cancel) throw new Error('cancelled');
      btStemsBuildPlayer(res.stems, res.label + ', ' + res.providerLabel);
      btStemsStatus('Готово за ' + ((Date.now() - t0) / 1000).toFixed(1) + ' сек (' + res.label + ', ' + res.providerLabel + '). Слушайте стемы ниже.');
      toast('Стемы готовы');
    } catch (e) {
      if (e && e.message === 'cancelled') {
        btStemsStatus('Разделение отменено.');
      } else {
        const msg = btStemsErr(e);
        btStemsStatus('Ошибка: ' + msg);
        toast('Стем-сплиттер: ' + msg);
      }
    } finally {
      st.running = false;
      st.phase = '';
      btStemsStopHeartbeat();
      btStemsPaintProgress();
      btStemsRefreshControls();
      renderDrawer();
    }
  }

'''

JS = JS.replace('/*__BT_SIX_BLOCK__*/', SIX_BLOCK)
JS = JS.replace('/*__BT_BSR_BLOCK__*/', BSR_BLOCK)
JS = JS.replace('__BT_WORKER_JSON__', WORKER_JSON)
assert '__BT_' not in JS, 'unreplaced placeholder'
assert '</script>' not in JS, 'assembled JS contains </script>'

def main():
    s = APP.read_text(encoding='utf-8')
    if 'STRB134STEMS' in s:
        print('already applied; aborting'); sys.exit(1)
    def sub(old, new, label):
        nonlocal s
        assert s.count(old) == 1, (label, s.count(old))
        s = s.replace(old, new, 1)
        print('patch:', label)

    sub("  .bt-row + .bt-row { margin-top: 0.4rem; }",
        "  .bt-row + .bt-row { margin-top: 0.4rem; }\n" + CSS.rstrip('\n'),
        'stems css')

    sub("""`<section class="bt-block" aria-label="Точки синхронизации">""",
        """+btStemsMarkup()
      +`<section class="bt-block" aria-label="Точки синхронизации">""",
        'drawer markup after playback')

    sub("""<div id="btMixerRows"></div></section>';drawer.querySelector('[data-bt-action="load"]').onclick=chooseFile;syncMixerUi();return;""",
        """<div id="btMixerRows"></div></section>'+btStemsMarkup();drawer.querySelector('[data-bt-action="load"]').onclick=chooseFile;bindBtStems(drawer);syncMixerUi();return;""",
        'empty drawer markup')

    sub("drawer.querySelector('[data-bt-action=\"preview\"]').onclick=toggleAudioPreview;",
        "drawer.querySelector('[data-bt-action=\"preview\"]').onclick=toggleAudioPreview;bindBtStems(drawer);",
        'bind in renderDrawer')

    sub("  const api={limit:LIMIT,",
        JS + "  const api={limit:LIMIT,",
        'stems module before api')

    APP.write_text(s, encoding='utf-8')
    print('applied; new size', len(s.encode('utf-8')))

if __name__ == '__main__':
    main()
