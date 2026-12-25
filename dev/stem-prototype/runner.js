// B-134 prototype runner: model download (Cache Storage) + ONNX inference
// on the MAIN thread (same configuration as the public demucs-web demo).
// Runs HTDemucs 4-stem (fp16, fp32 fallback) via vendored demucs-web (MIT)
// and HTDemucs 6-stem (fp16-weights, fp32 fallback) via ./six.js.
//
// Hardened after owner's Safari runs (2026-12-24):
//  - WebGPU only attempted when navigator.gpu exists (ORT's WebGPU EP is
//    documented unsupported on Safari — probing it just wastes time);
//  - CPU path uses the pure-WASM bundle (ort.wasm.min.mjs), NOT the .all
//    bundle's jsep build, which failed to allocate in a blob worker
//    without SharedArrayBuffer;
//  - explicit numThreads=1 without cross-origin isolation;
//  - download chunks are released before session creation (peak memory);
//  - the 4-stem fp16 model (kreiners) is WebGPU-only: on the WASM CPU EP
//    it produces garbage (fp16 overflow in input normalisation — heard by
//    the owner as white noise in every stem, 2026-12-24). CPU always gets
//    the fp32 model. The 6-stem fp16-WEIGHTS file is different: weights are
//    stored fp16 but compute is fp32 (parity-verified), so CPU is fine.
//  - if failure looks like allocation/abort, the bigger fp32 fallback
//    variant is skipped (it would fail the same way after a huge download);
//  - blob-worker execution was dropped: ORT in a blob worker on Safari
//    aborted during session creation; main thread is the proven path.
//  - ht6 memory-light FIRST attempt (2026-12-24): creating the 6-stem
//    session aborted in Safari CPU — peak = JS copy of the file + fp32
//    expansion of fp16 weights + graph-optimizer copies. Light mode =
//    no graph optimisation, no CPU arena, no memory pattern. A retry
//    after an abort must use a FRESH runtime copy (unpkg mirror): an
//    aborted WASM backend stays broken for the life of the page.
//  - model byte size is verified against the known exact size; a damaged
//    Cache Storage entry is discarded and re-downloaded, never cached.
//  - after inference the session is released, so graph/weights do not
//    stay in the tab heap when the owner runs the other model next.

import { DemucsProcessor } from './vendor/demucs-web/processor.js';
import { separateSix, SIX_TRACKS } from './six.js';

const ORT_BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/';
const FOUR_TRACKS = ['drums', 'bass', 'other', 'vocals'];
const MODELS = {
  ht4: {
    tracks: FOUR_TRACKS,
    variants: [
      { label: 'HTDemucs 4 стема, fp16 · 92 МБ', url: 'https://huggingface.co/kreiners/htdemucs-fp16-web-onnx/resolve/main/htdemucs_fp16.onnx', eps: ['webgpu'], bytes: 91721923 },
      { label: 'HTDemucs 4 стема, fp32 · 172 МБ (запасной вариант)', url: 'https://huggingface.co/timcsy/demucs-web-onnx/resolve/main/htdemucs_embedded.onnx', eps: ['webgpu', 'wasm'], bytes: 180534758 },
    ],
  },
  ht6: {
    tracks: SIX_TRACKS,
    variants: [
      { label: 'HTDemucs 6 стемов, fp16-веса · 136 МБ', url: 'https://huggingface.co/StemSplitio/htdemucs-6s-onnx/resolve/main/htdemucs_6s_fp16weights.onnx', eps: ['webgpu', 'wasm'], bytes: 136428532, light: true },
      { label: 'HTDemucs 6 стемов, fp32 · 258 МБ (запасной вариант)', url: 'https://huggingface.co/StemSplitio/htdemucs-6s-onnx/resolve/main/htdemucs_6s.onnx', eps: ['webgpu', 'wasm'], bytes: 258159781, light: true },
    ],
  },
};

let ortWasmPromise = null;
let ortWasmFreshPromise = null;
let ortGpuPromise = null;
function errText(e) { return e && e.message ? e.message : String(e); }

async function initWasmModule(url) {
  const m = await import(url);
  m.env.wasm.wasmPaths = ORT_BASE;
  try {
    m.env.wasm.numThreads = window.crossOriginIsolated
      ? Math.max(1, Math.min(4, navigator.hardwareConcurrency || 1))
      : 1;
  } catch (_) {}
  return m;
}
function loadWasmOrt() {
  if (!ortWasmPromise) ortWasmPromise = initWasmModule(ORT_BASE + 'ort.wasm.min.mjs');
  return ortWasmPromise;
}
// A fresh module copy (different CDN mirror = different module identity):
// after an abort the first copy's backend stays broken for the page life,
// so a genuine retry needs a new runtime instance.
function loadWasmOrtFresh() {
  if (!ortWasmFreshPromise) {
    ortWasmFreshPromise = initWasmModule('https://unpkg.com/onnxruntime-web@1.21.0/dist/ort.wasm.min.mjs');
  }
  return ortWasmFreshPromise;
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

async function fetchModelBuffer(url, label, cb, expectedBytes) {
  const cacheName = 'stem-models-v1';
  try {
    const cache = await caches.open(cacheName);
    const hit = await cache.match(url);
    if (hit) {
      const cached = await hit.arrayBuffer();
      if (!expectedBytes || cached.byteLength === expectedBytes) {
        cb.onStatus(`Модель ${label} — уже в кэше браузера, скачивание не нужно.`);
        return cached;
      }
      cb.onStatus(`Кэш браузера: размер модели ${cached.byteLength} вместо ожидаемых ${expectedBytes} — запись повреждена, скачиваю заново.`);
      try { await cache.delete(url); } catch (_) {}
    }
  } catch (_) { /* Cache Storage недоступен — просто скачаем заново */ }

  cb.onStatus(`Скачиваю модель: ${label}`);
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
      cb.onDownload(total ? loaded / total : 0, loaded, total);
      if (cb.isCancelled()) throw new Error('cancelled');
    }
    buffer = new ArrayBuffer(loaded);
    const u8 = new Uint8Array(buffer);
    let off = 0;
    for (const c of chunks) { u8.set(c, off); off += c.length; }
    chunks.length = 0; // отпустить вторую копию модели до создания сессии
  } else {
    buffer = await resp.arrayBuffer();
    cb.onDownload(1, buffer.byteLength, buffer.byteLength);
  }
  if (expectedBytes && buffer.byteLength !== expectedBytes) {
    throw new Error(`Модель скачалась не полностью: ${buffer.byteLength} байт вместо ${expectedBytes}`);
  }
  try {
    const cache = await caches.open(cacheName);
    await cache.put(url, new Response(buffer));
    cb.onStatus('Модель сохранена в кэш браузера — в следующий раз скачивание не понадобится.');
  } catch (_) {
    cb.onStatus('Модель не влезла в кэш браузера — в следующий раз скачается снова.');
  }
  return buffer;
}

async function createSessionWithFallbacks(buffer, variant, cb) {
  const gpuApi = typeof navigator !== 'undefined' && !!navigator.gpu;
  cb.onStatus(`Диагностика: WebGPU API ${gpuApi ? 'есть' : 'нет'}, SharedArrayBuffer ${window.crossOriginIsolated ? 'есть' : 'нет'}, ядер: ${navigator.hardwareConcurrency || '?'}.`);
  const attempts = [];
  if (variant.eps.includes('webgpu')) {
    if (gpuApi) attempts.push({ name: 'GPU (WebGPU)', load: loadGpuOrt, eps: ['webgpu'], opt: 'basic' });
    else cb.onStatus('WebGPU в этом браузере недоступен — пропускаю GPU-попытку.');
  }
  if (variant.eps.includes('wasm')) {
    if (variant.light) {
      attempts.push({ name: 'CPU (WASM, экономный режим: без оптимизаций графа и арены)', load: loadWasmOrt, eps: ['wasm'], opt: 'disabled', memArena: false, memPattern: false });
      attempts.push({ name: 'CPU (WASM, свежий рантайм)', load: loadWasmOrtFresh, eps: ['wasm'], opt: 'basic', memArena: false, memPattern: false });
    } else {
      attempts.push({ name: 'CPU (WASM)', load: loadWasmOrt, eps: ['wasm'], opt: 'basic' });
      attempts.push({ name: 'CPU (WASM, без оптимизаций графа, свежий рантайм)', load: loadWasmOrtFresh, eps: ['wasm'], opt: 'disabled' });
    }
  }
  if (!attempts.length) throw new Error('Нет подходящего движка для этого варианта модели в этом браузере');

  let lastError = null;
  for (const a of attempts) {
    try {
      const ortMod = await a.load();
      const sessionOptions = {
        executionProviders: a.eps,
        graphOptimizationLevel: a.opt,
      };
      if (a.memArena !== undefined) sessionOptions.enableCpuMemArena = a.memArena;
      if (a.memPattern !== undefined) sessionOptions.enableMemPattern = a.memPattern;
      const session = await ortMod.InferenceSession.create(new Uint8Array(buffer), sessionOptions);
      cb.onStatus(`Модель загружена (${variant.label}), движок: ${a.name}.`);
      return { session, ort: ortMod, providerLabel: a.name };
    } catch (e) {
      lastError = e;
      cb.onStatus(`Движок ${a.name} не завёлся: ${errText(e)}`);
    }
  }
  throw lastError || new Error('Не удалось создать сессию ONNX');
}

async function loadUsableModel(modelKey, cb) {
  const def = MODELS[modelKey];
  let lastError = null;
  const gpuApi = typeof navigator !== 'undefined' && !!navigator.gpu;
  for (const variant of def.variants) {
    if (cb.isCancelled()) throw new Error('cancelled');
    if (variant.eps.includes('webgpu') && !variant.eps.includes('wasm') && !gpuApi) {
      cb.onStatus(`Вариант «${variant.label}» работает только на GPU (WebGPU), которого в этом браузере нет, — пропускаю без скачивания.`);
      continue;
    }
    try {
      const buffer = await fetchModelBuffer(variant.url, variant.label, cb, variant.bytes);
      const created = await createSessionWithFallbacks(buffer, variant, cb);
      return { ...created, variantLabel: variant.label };
    } catch (e) {
      if (e && e.message === 'cancelled') throw e;
      lastError = e;
      if (/allocat|aborted/i.test(errText(e))) {
        cb.onStatus(`Вариант «${variant.label}» не встал по памяти (${errText(e)}). Полная версия ещё больше и упадёт там же — скачивать её не буду.`);
        if (modelKey === 'ht6') {
          cb.onStatus('Подсказка: 6-стемная модель в Safari на CPU не помещается по памяти. Откройте этот же файл в Chrome — там пойдёт WebGPU (память видеокарты), и качество можно будет послушать там.');
        }
        break;
      }
      cb.onStatus(`Вариант «${variant.label}» не подошёл: ${errText(e)}. Пробую следующий…`);
    }
  }
  throw lastError || new Error('Ни один вариант модели не загрузился');
}

/**
 * Run separation on the main thread.
 * cb: { onStatus(text), onDownload(ratio,loaded,total), onInfer(ratio,current,total), isCancelled() }
 * Returns { tracks, stems, meta } ; throws Error('cancelled') on cancel.
 */
export async function runSeparation(modelKey, left, right, cb) {
  const def = MODELS[modelKey === 'ht6' ? 'ht6' : 'ht4'];
  const t0 = Date.now();
  const { session, ort, providerLabel, variantLabel } = await loadUsableModel(modelKey, cb);
  cb.onStatus('Разделяю аудио на стемы…');
  let stems;
  try {
    if (modelKey === 'ht6') {
      stems = await separateSix(session, ort, left, right, {
        onProgress: (done, total) => cb.onInfer(done / total, done, total),
        isCancelled: () => cb.isCancelled(),
      });
    } else {
      let processor = null;
      processor = new DemucsProcessor({
        ort,
        onProgress: (p) => {
          if (cb.isCancelled() && processor) processor.cancel();
          cb.onInfer(p.progress, p.currentSegment, p.totalSegments);
        },
        onLog: () => {},
      });
      processor.session = session;
      stems = await processor.separate(left, right);
    }
  } finally {
    try { await session.release(); } catch (_) {}
  }
  return {
    tracks: def.tracks,
    stems,
    meta: { variantLabel, providerLabel, seconds: (Date.now() - t0) / 1000 },
  };
}
