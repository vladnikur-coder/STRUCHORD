// B-134 prototype 2 runner: BS-RoFormer-SW 6-stem separation in the browser.
//
// - Separation pipeline: vendored elicwhite/bs-roformer-web (MIT, see
//   vendor/bsr/LICENSE) — JS STFT/iSTFT workers around an ONNX core that
//   takes [1,2,1025,345] spectra and returns masked per-stem spectra.
//   Local changes vs upstream: worker URL parameter + cancellation hook.
// - Model: elicwhite/bs-roformer-sw-6stem-onnx, fp16 file (336 MB).
//   Their export stores weights in fp16 but computes in fp32 (Cast nodes),
//   so the WASM CPU path does not hit the kreiners-fp16 garbage trap.
//   Weight license is unclear (unlicensed upstream) — RESEARCH LISTENING
//   ONLY; integration would need a separate owner decision.
// - Runtime: ONNX Runtime Web dev pin used by upstream
//   (1.24.0-dev.20251116-b39e144322), classic script + global `ort`.
//   WebGPU first (Chrome); WASM CPU is a best-effort fallback (Safari):
//   single economical attempt, no retry after an abort (an aborted WASM
//   backend stays broken for the page life — documented ORT behaviour).

import { separateStems } from './vendor/bsr/pipeline.js';

const ORT_VERSION = '1.24.0-dev.20251116-b39e144322';
const ORT_BASE = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
const MODEL_URL =
  'https://huggingface.co/elicwhite/bs-roformer-sw-6stem-onnx/resolve/main/bs_roformer_sw_6stem_fp16.onnx';
const MODEL_LABEL = 'BS-RoFormer-SW 6 стемов, fp16 · 336 МБ';
const DISPLAY_TRACKS = ['drums', 'bass', 'other', 'vocals', 'guitar', 'piano'];

let ortPromise = null;
function errText(e) { return e && e.message ? e.message : String(e); }

function loadClassicScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Не удалось загрузить ONNX Runtime с CDN: ' + src));
    document.head.appendChild(s);
  });
}

function loadOrt() {
  if (!ortPromise) {
    ortPromise = (async () => {
      if (!globalThis.ort) await loadClassicScript(ORT_BASE + 'ort.all.min.js');
      const ort = globalThis.ort;
      if (!ort || !ort.InferenceSession) throw new Error('ONNX Runtime не инициализировался');
      ort.env.wasm.wasmPaths = ORT_BASE;
      try {
        ort.env.wasm.numThreads = window.crossOriginIsolated
          ? Math.max(1, Math.min(4, navigator.hardwareConcurrency || 1))
          : 1;
      } catch (_) {}
      try { ort.env.logLevel = 'warning'; } catch (_) {}
      return ort;
    })();
  }
  return ortPromise;
}

// Single-file build injects STFT_WORKER_CODE (fft + stft-worker concatenated);
// multi-file mode uses the vendored worker file directly.
function getStftWorkerUrl() {
  if (typeof STFT_WORKER_CODE !== 'undefined') {
    return URL.createObjectURL(new Blob([STFT_WORKER_CODE], { type: 'text/javascript' }));
  }
  return './vendor/bsr/stft-worker.js';
}

async function fetchModelBytes(cb) {
  if (cb.onPhase) cb.onPhase('download');
  const cacheName = 'stem-models-v2';
  try {
    const cache = await caches.open(cacheName);
    const hit = await cache.match(MODEL_URL);
    if (hit) {
      const buf = await hit.arrayBuffer();
      if (buf.byteLength > 300000000) {
        cb.onStatus(`Модель ${MODEL_LABEL} — уже в кэше браузера, скачивание не нужно.`);
        return buf;
      }
      cb.onStatus(`Кэш браузера: размер модели подозрительно мал (${buf.byteLength}) — скачиваю заново.`);
      try { await cache.delete(MODEL_URL); } catch (_) {}
    }
  } catch (_) { /* Cache Storage недоступен — скачаем заново */ }

  cb.onStatus(`Скачиваю модель: ${MODEL_LABEL}`);
  const resp = await fetch(MODEL_URL);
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
      cb.onDownload(loaded / total, loaded, total);
      if (cb.isCancelled()) throw new Error('cancelled');
    }
    buffer = new ArrayBuffer(loaded);
    const u8 = new Uint8Array(buffer);
    let off = 0;
    for (const c of chunks) { u8.set(c, off); off += c.length; }
    chunks.length = 0; // отпустить вторую копию байтов до создания сессии
  } else {
    buffer = await resp.arrayBuffer();
    cb.onDownload(1, buffer.byteLength, buffer.byteLength);
  }
  if (total > 0 && buffer.byteLength !== total) {
    throw new Error(`Модель скачалась не полностью: ${buffer.byteLength} байт вместо ${total}`);
  }
  try {
    const cache = await caches.open(cacheName);
    await cache.put(MODEL_URL, new Response(buffer));
    cb.onStatus('Модель сохранена в кэш браузера — в следующий раз скачивание не понадобится.');
  } catch (_) {
    cb.onStatus('Модель не влезла в кэш браузера — в следующий раз скачается снова.');
  }
  return buffer;
}

async function createSession(bytes, cb) {
  if (cb.onPhase) cb.onPhase('session');
  const ort = await loadOrt();
  const gpuApi = typeof navigator !== 'undefined' && !!navigator.gpu;
  cb.onStatus(`Диагностика: WebGPU API ${gpuApi ? 'есть' : 'нет'}, SharedArrayBuffer ${window.crossOriginIsolated ? 'есть' : 'нет'}, ядер: ${navigator.hardwareConcurrency || '?'}.`);
  const options = { graphOptimizationLevel: 'disabled' };
  let providerLabel;
  if (gpuApi) {
    options.executionProviders = ['webgpu', 'wasm'];
    providerLabel = 'GPU (WebGPU)';
    cb.onStatus('Пробую движок GPU (WebGPU), запасной — CPU…');
  } else {
    options.executionProviders = ['wasm'];
    options.enableCpuMemArena = false;
    options.enableMemPattern = false;
    providerLabel = 'CPU (WASM, экономный режим)';
    cb.onStatus('WebGPU в этом браузере нет — пробую CPU (WASM, экономный режим). Для этой модели в Safari может не хватить памяти; для прослушивания откройте файл в Chrome.');
  }
  const session = await ort.InferenceSession.create(new Uint8Array(bytes), options);
  cb.onStatus(`Модель загружена (${MODEL_LABEL}), движок: ${providerLabel}.`);
  return { session, providerLabel };
}

/**
 * Run 6-stem separation. Same callback contract as prototype 1's runner:
 * cb { onStatus, onPhase('download'|'session'|'infer'), onDownload(ratio,loaded,total), onInfer(ratio,cur,total,etaSec?), isCancelled() }
 * Returns { tracks, stems: {name:{left,right}}, meta }.
 */
export async function runSeparation(_modelKey, left, right, cb) {
  const t0 = Date.now();
  let bytes = await fetchModelBytes(cb);
  const { session, providerLabel } = await createSession(bytes, cb);
  bytes = null; // JS-копия модели больше не нужна: ORT держит свою
  cb.onStatus('Разделяю аудио на стемы…');
  try {
    if (cb.onPhase) cb.onPhase('infer');
    const planar = await separateStems({
      audio: { left, right },
      session,
      numWorkers: 2,
      stftWorkerUrl: getStftWorkerUrl(),
      isCancelled: () => cb.isCancelled(),
      onProgress: (p) => cb.onInfer(p.segment / p.totalSegments, p.segment, p.totalSegments, p.etaSec),
    });
    const N = left.length;
    const stems = {};
    for (const name of DISPLAY_TRACKS) {
      const pl = planar[name];
      if (!pl) continue;
      stems[name] = { left: pl.slice(0, N), right: pl.slice(N, 2 * N) };
    }
    return {
      tracks: DISPLAY_TRACKS.filter((n) => stems[n]),
      stems,
      meta: { variantLabel: MODEL_LABEL, providerLabel, seconds: (Date.now() - t0) / 1000 },
    };
  } finally {
    try { await session.release(); } catch (_) {}
  }
}
