// B-134 prototype 2 mock checks (Node, no browser, no real model):
// runs the vendored elicwhite pipeline with a fake ONNX session and
// synchronous fake STFT workers (worker code executed in a vm context).
// The fake session returns "stem 0 (bass) = input spectrum, others = 0",
// so after STFT->session->iSTFT the bass stem must reconstruct the input
// and the other stems must stay silent. Also checks the cancellation hook.
// Run: node dev/stem-prototype2/test-pipeline2.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import assert from 'node:assert';

const DIR = dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(join(DIR, rel), 'utf8');

const fft = read('vendor/bsr/fft-radix2.js').replace(/^export\s+/gm, '');
const workerSrc = read('vendor/bsr/stft-worker.js')
  .replace("import { fftRadix2InPlace } from './fft-radix2.js';\n", '');
const workerCode = fft + '\n' + workerSrc;

class FakeWorker {
  constructor() {
    this._listeners = { message: [], error: [] };
    this._selfListeners = [];
    const self = {
      addEventListener: (_type, fn) => { this._selfListeners.push(fn); },
      postMessage: (data) => {
        const ev = { data };
        queueMicrotask(() => { for (const fn of this._listeners.message) fn(ev); });
      },
    };
    const ctx = vm.createContext({ self, console, performance });
    vm.runInContext(workerCode, ctx);
  }
  addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); }
  postMessage(msg) { for (const fn of this._selfListeners) fn({ data: msg }); }
  terminate() {}
}
globalThis.Worker = FakeWorker;

class FakeTensor {
  constructor(type, data, dims) { this.type = type; this.data = data; this.dims = dims; }
  dispose() {}
}
globalThis.ort = { Tensor: FakeTensor };

const fakeSession = {
  async run(feeds) {
    const re = feeds.spec_real.data;
    const im = feeds.spec_imag.data;
    const per = re.length;
    const outRe = new Float32Array(per * 6);
    const outIm = new Float32Array(per * 6);
    outRe.set(re, 0); // stem 0 (bass) := input spectrum
    outIm.set(im, 0);
    return {
      out_spec_real: new FakeTensor('float32', outRe, [1, 6, 2, 0, 0]),
      out_spec_imag: new FakeTensor('float32', outIm, [1, 6, 2, 0, 0]),
    };
  },
};

const { separateStems, STEM_NAMES } = await import('./vendor/bsr/pipeline.js');
assert.deepStrictEqual(STEM_NAMES, ['bass', 'drums', 'other', 'vocals', 'guitar', 'piano']);

const N = 200000; // > one 176400 chunk: exercises overlap-add of 2 segments
const left = new Float32Array(N);
const right = new Float32Array(N);
for (let i = 0; i < N; i++) {
  left[i] = Math.sin(i * 0.01) * 0.5;
  right[i] = Math.cos(i * 0.008) * 0.4;
}

let progressCalls = 0;
const stems = await separateStems({
  audio: { left, right },
  session: fakeSession,
  numWorkers: 2,
  overlapFrac: 0.25,
  onProgress: (p) => { progressCalls++; assert.ok(p.segment >= 1 && p.segment <= p.totalSegments); },
});

assert.ok(progressCalls >= 2, `expected >=2 progress calls, got ${progressCalls}`);
const bass = stems.bass;
assert.strictEqual(bass.length, 2 * N, 'bass planar length');
let maxErr = 0;
for (let i = 20000; i < N - 20000; i++) {
  maxErr = Math.max(maxErr, Math.abs(bass[i] - left[i]), Math.abs(bass[N + i] - right[i]));
}
assert.ok(maxErr < 5e-3, `bass reconstruction maxErr too large: ${maxErr}`);
for (const name of ['drums', 'other', 'vocals', 'guitar', 'piano']) {
  let rms = 0;
  for (let i = 0; i < bass.length; i += 977) rms = Math.max(rms, Math.abs(stems[name][i]));
  assert.ok(rms < 1e-6, `${name} must be silent, got ${rms}`);
}
console.log(`ok pipeline mock: bass maxErr=${maxErr.toExponential(1)} over ${progressCalls} segments`);

// Cancellation hook: immediate cancel must reject with 'cancelled'.
await assert.rejects(
  () => separateStems({
    audio: { left, right },
    session: fakeSession,
    numWorkers: 1,
    isCancelled: () => true,
  }),
  (e) => e && e.message === 'cancelled',
);
console.log('ok cancellation hook');

// Parallel lanes: two sessions must actually overlap inference and
// reconstruct identically (overlap-add is order-independent).
{
  const tracker = { active: 0, maxActive: 0 };
  const makeSession = () => ({
    async run(feeds) {
      tracker.active++;
      tracker.maxActive = Math.max(tracker.maxActive, tracker.active);
      await new Promise((r) => setTimeout(r, 15));
      tracker.active--;
      const re = feeds.spec_real.data;
      const im = feeds.spec_imag.data;
      const per = re.length;
      const outRe = new Float32Array(per * 6);
      const outIm = new Float32Array(per * 6);
      outRe.set(re, 0);
      outIm.set(im, 0);
      return {
        out_spec_real: new FakeTensor('float32', outRe, [1, 6, 2, 0, 0]),
        out_spec_imag: new FakeTensor('float32', outIm, [1, 6, 2, 0, 0]),
      };
    },
  });
  const par = await separateStems({
    audio: { left, right },
    sessions: [makeSession(), makeSession()],
    numWorkers: 2,
    overlapFrac: 0.25,
  });
  assert.strictEqual(tracker.maxActive, 2, `expected 2 concurrent runs, got ${tracker.maxActive}`);
  let parErr = 0;
  for (let i = 20000; i < N - 20000; i++) {
    parErr = Math.max(parErr, Math.abs(par.bass[i] - left[i]), Math.abs(par.bass[N + i] - right[i]));
  }
  assert.ok(parErr < 5e-3, `parallel bass maxErr too large: ${parErr}`);
  console.log(`ok parallel lanes: maxConcurrent=${tracker.maxActive}, bass maxErr=${parErr.toExponential(1)}`);
}

console.log('\nB-134 prototype2 pipeline checks completed.');
