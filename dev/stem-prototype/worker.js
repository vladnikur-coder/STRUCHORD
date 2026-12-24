// B-134 prototype worker: model download (Cache Storage) + ONNX inference.
// Runs HTDemucs 4-stem (fp16, fp32 fallback) via vendored demucs-web (MIT)
// and HTDemucs 6-stem (fp16-weights, fp32 fallback) via ./six.js.
//
// Session strategy (hardened after an owner's Safari run on 2026-12-24):
//  - WebGPU only attempted when navigator.gpu exists (ORT's WebGPU EP is
//    documented unsupported on Safari — probing it just wastes time);
//  - CPU path uses the pure-WASM bundle (ort.wasm.min.mjs), NOT the .all
//    bundle's jsep build, which failed to allocate in a blob worker
//    without SharedArrayBuffer;
//  - explicit numThreads=1 without cross-origin isolation;
//  - if failure looks like allocation/memory, the bigger fp32 fallback
//    variant is skipped (it would fail the same way, after a huge download).

import { DemucsProcessor } from './vendor/demucs-web/processor.js';
import { separateSix, SIX_TRACKS } from './six.js';

const ORT_BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/';
const FOUR_TRACKS = ['drums', 'bass', 'other', 'vocals'];
const MODELS = {
  ht4: {
    tracks: FOUR_TRACKS,
    variants: [
      { label: 'HTDemucs 4 стема, fp16 · 92 МБ', url: 'https://huggingface.co/kreiners/htdemucs-fp16-web-onnx/resolve/main/htdemucs_fp16.onnx' },
      { label: 'HTDemucs 4 стема, fp32 · 172 МБ (запасной вариант)', url: 'https://huggingface.co/timcsy/demucs-web-onnx/resolve/main/htdemucs_embedded.onnx' },
    ],
  },
  ht6: {
    tracks: SIX_TRACKS,
    variants: [
      { label: 'HTDemucs 6 стемов, fp16-веса · 136 МБ', url: 'https://huggingface.co/StemSplitio/htdemucs-6s-onnx/resolve/main/htdemucs_6s_fp16weights.onnx' },
      { label: 'HTDemucs 6 стемов, fp32 · 258 МБ (запасной вариант)', url: 'https://huggingface.co/StemSplitio/htdemucs-6s-onnx/resolve/main/htdemucs_6s.onnx' },
    ],
  },
};

let cancelled = false;
let busy = false;
let activeProcessor = null;
let ortWasmPromise = null;
let ortGpuPromise = null;

function post(msg, transfer) {
  self.postMessage(msg, transfer || []);
}
function status(text) { post({ type: 'status', text }); }
function errText(e) { return e && e.message ? e.message : String(e); }

function loadWasmOrt() {
  if (!ortWasmPromise) {
    ortWasmPromise = (async () => {
      const m = await import(ORT_BASE + 'ort.wasm.min.mjs');
      m.env.wasm.wasmPaths = ORT_BASE;
      try {
        m.env.wasm.numThreads = self.crossOriginIsolated
          ? Math.max(1, Math.min(4, navigator.hardwareConcurrency || 1))
          : 1;
      } catch (_) {}
      return m;
    })();
  }
  return ortWasmPromise;
}
function loadGpuOrt() {
  if (!ortGpuPromise) {
    ortGpuPromise = (async () => {
      const m = await import(ORT_BASE + 'ort.all.min.mjs');
      m.env.wasm.wasmPaths = ORT_BASE;
      return m;
    })();
  }
  return ortGpuPromise;
}

async function fetchModelBuffer(url, label) {
  const cacheName = 'stem-models-v1';
  try {
    const cache = await caches.open(cacheName);
    const hit = await cache.match(url);
    if (hit) {
      status(`Модель ${label} — уже в кэше браузера, скачивание не нужно.`);
      return await hit.arrayBuffer();
    }
  } catch (_) { /* Cache Storage недоступен — просто скачаем заново */ }

  status(`Скачиваю модель: ${label}`);
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`Не удалось скачать модель (${resp.status} ${resp.statusText})`);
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
      post({ type: 'download', ratio: total ? loaded / total : 0, loaded, total });
      if (cancelled) throw new Error('cancelled');
    }
    buffer = new ArrayBuffer(loaded);
    const u8 = new Uint8Array(buffer);
    let off = 0;
    for (const c of chunks) { u8.set(c, off); off += c.length; }
    chunks.length = 0; // отпустить вторую копию модели до создания сессии
  } else {
    buffer = await resp.arrayBuffer();
    post({ type: 'download', ratio: 1, loaded: buffer.byteLength, total: buffer.byteLength });
  }
  try {
    const cache = await caches.open(cacheName);
    await cache.put(url, new Response(buffer));
    status('Модель сохранена в кэш браузера — в следующий раз скачивание не понадобится.');
  } catch (_) {
    status('Модель не влезла в кэш браузера — в следующий раз скачается снова.');
  }
  return buffer;
}

async function createSessionWithFallbacks(buffer, variantLabel) {
  const gpuApi = typeof navigator !== 'undefined' && !!navigator.gpu;
  status(`Диагностика: WebGPU API ${gpuApi ? 'есть' : 'нет'}, SharedArrayBuffer ${self.crossOriginIsolated ? 'есть' : 'нет'}, ядер: ${navigator.hardwareConcurrency || '?'}.`);
  const attempts = [];
  if (gpuApi) attempts.push({ name: 'GPU (WebGPU)', load: loadGpuOrt, eps: ['webgpu'], opt: 'basic' });
  else status('WebGPU в этом браузере недоступен — пробую сразу CPU.');
  attempts.push({ name: 'CPU (WASM)', load: loadWasmOrt, eps: ['wasm'], opt: 'basic' });
  attempts.push({ name: 'CPU (WASM, без оптимизаций графа)', load: loadWasmOrt, eps: ['wasm'], opt: 'disabled' });

  let lastError = null;
  for (const a of attempts) {
    try {
      const ortMod = await a.load();
      const session = await ortMod.InferenceSession.create(buffer, {
        executionProviders: a.eps,
        graphOptimizationLevel: a.opt,
      });
      status(`Модель загружена (${variantLabel}), движок: ${a.name}.`);
      return { session, ort: ortMod, providerLabel: a.name };
    } catch (e) {
      lastError = e;
      status(`Движок ${a.name} не завёлся: ${errText(e)}`);
    }
  }
  throw lastError || new Error('Не удалось создать сессию ONNX');
}

async function loadUsableModel(modelKey) {
  const def = MODELS[modelKey];
  let lastError = null;
  for (const variant of def.variants) {
    if (cancelled) throw new Error('cancelled');
    try {
      const buffer = await fetchModelBuffer(variant.url, variant.label);
      const created = await createSessionWithFallbacks(buffer, variant.label);
      return { ...created, variantLabel: variant.label };
    } catch (e) {
      if (e && e.message === 'cancelled') throw e;
      lastError = e;
      if (/allocat/i.test(errText(e))) {
        status(`Вариант «${variant.label}» не встал по памяти (${errText(e)}). Полная версия ещё больше и упадёт там же — скачивать её не буду.`);
        break;
      }
      status(`Вариант «${variant.label}» не подошёл: ${errText(e)}. Пробую следующий…`);
    }
  }
  throw lastError || new Error('Ни один вариант модели не загрузился');
}

self.onmessage = async (ev) => {
  const msg = ev.data || {};
  if (msg.type === 'cancel') {
    cancelled = true;
    if (activeProcessor) activeProcessor.cancel();
    status('Остановлено пользователем.');
    return;
  }
  if (msg.type !== 'separate') return;
  if (busy) { status('Уже работаю — дождитесь окончания или отмените текущее.'); return; }

  busy = true;
  cancelled = false;
  const t0 = Date.now();
  const modelKey = msg.model === 'ht6' ? 'ht6' : 'ht4';
  const def = MODELS[modelKey];
  const left = new Float32Array(msg.left);
  const right = new Float32Array(msg.right);
  try {
    const { session, ort, providerLabel, variantLabel } = await loadUsableModel(modelKey);
    status('Разделяю аудио на стемы…');
    let stems;
    if (modelKey === 'ht6') {
      stems = await separateSix(session, ort, left, right, {
        onProgress: (done, total) => post({ type: 'infer', ratio: done / total, current: done, total }),
        isCancelled: () => cancelled,
      });
    } else {
      const processor = new DemucsProcessor({
        ort,
        onProgress: (p) => post({ type: 'infer', ratio: p.progress, current: p.currentSegment, total: p.totalSegments }),
        onLog: (phase, text) => { /* служебные логи процессора в прототипе не показываем */ },
      });
      processor.session = session;
      activeProcessor = processor;
      const res = await processor.separate(left, right);
      activeProcessor = null;
      stems = res;
    }
    const elapsed = (Date.now() - t0) / 1000;
    const payload = { type: 'done', tracks: def.tracks, meta: { variantLabel, providerLabel, seconds: elapsed } };
    const transfers = [];
    payload.stems = {};
    for (const name of def.tracks) {
      const st = stems[name];
      if (!st) continue;
      payload.stems[name] = { left: st.left, right: st.right };
      transfers.push(st.left.buffer, st.right.buffer);
    }
    post(payload, transfers);
  } catch (e) {
    activeProcessor = null;
    if (e && e.message === 'cancelled') {
      post({ type: 'cancelled' });
    } else {
      post({ type: 'error', message: errText(e) });
    }
  } finally {
    busy = false;
  }
};
