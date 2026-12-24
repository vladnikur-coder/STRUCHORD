// B-134 prototype pipeline test (Node, fake ONNX sessions).
// The sandbox cannot download the real models (Hugging Face is not on the
// egress allowlist), so this verifies the DSP plumbing: segmentation,
// overlap-add, iSTFT path and WAV encoding, with mock sessions that echo
// the mix scaled per stem. Real-model listening happens in the owner's
// browser via the live preview.
import assert from 'node:assert';
import { DemucsProcessor } from './vendor/demucs-web/processor.js';
import { separateSix } from './six.js';
import { encodeWav16 } from './wav.js';

class FakeTensor {
  constructor(type, data, dims) { this.type = type; this.data = data; this.dims = dims; }
}

const N = 343980;
// 4-stem mock: time branch echoes mix*0.25 into every stem; freq branch zeros.
function fakeOrt4() {
  return {
    Tensor: FakeTensor,
    InferenceSession: {
      async create() {
        return {
          inputNames: ['mix', 'mag'],
          outputNames: ['freq', 'time'],
          async run(feeds) {
            const wave = feeds.mix.data; // [1,2,N] flattened: L then R
            const time = new Float32Array(4 * 2 * N);
            for (let s = 0; s < 4; s++) {
              for (let i = 0; i < 2 * N; i++) time[s * 2 * N + i] = wave[i] * 0.25;
            }
            return {
              freq: new FakeTensor('float32', new Float32Array(4 * 4 * 2048 * 336), [1, 4, 4, 2048, 336]),
              time: new FakeTensor('float32', time, [1, 4, 2, N]),
            };
          },
        };
      },
    },
  };
}
// 6-stem mock: drums echoes full mix, others zero.
function fakeOrt6() {
  return {
    Tensor: FakeTensor,
    InferenceSession: {
      async create() {
        return {
          inputNames: ['mix'],
          outputNames: ['stems'],
          async run(feeds) {
            const wave = feeds.mix.data;
            const stems = new Float32Array(6 * 2 * N);
            for (let i = 0; i < 2 * N; i++) stems[i] = wave[i];
            return { stems: new FakeTensor('float32', stems, [1, 6, 2, N]) };
          },
        };
      },
    },
  };
}

const len = 100000;
const left = new Float32Array(len);
const right = new Float32Array(len);
for (let i = 0; i < len; i++) { left[i] = Math.sin(i * 0.01) * 0.5; right[i] = Math.cos(i * 0.008) * 0.4; }

{
  const ort = fakeOrt4();
  const processor = new DemucsProcessor({ ort });
  await processor.loadModel(new ArrayBuffer(8));
  const res = await processor.separate(left, right);
  for (const name of ['drums', 'bass', 'other', 'vocals']) {
    assert(res[name], name);
    assert.strictEqual(res[name].left.length, len);
  }
  let maxErr = 0;
  for (let i = 2000; i < len - 2000; i++) {
    maxErr = Math.max(maxErr, Math.abs(res.drums.left[i] - left[i] * 0.25));
    maxErr = Math.max(maxErr, Math.abs(res.vocals.right[i] - right[i] * 0.25));
  }
  assert(maxErr < 1e-4, '4-stem pipeline interior mismatch: ' + maxErr);
  console.log('ok   4-stem pipeline (vendored demucs-web + mock session): interior = mix*0.25, maxErr=' + maxErr.toExponential(1));
}

{
  const ort = fakeOrt6();
  const session = await ort.InferenceSession.create(new ArrayBuffer(8), {});
  const res = await separateSix(session, ort, left, right);
  let maxErr = 0;
  for (let i = 2000; i < len - 2000; i++) {
    maxErr = Math.max(maxErr, Math.abs(res.drums.left[i] - left[i]));
    maxErr = Math.max(maxErr, Math.abs(res.piano.right[i]));
  }
  assert(maxErr < 1e-5, '6-stem pipeline interior mismatch: ' + maxErr);
  console.log('ok   6-stem pipeline (six.js + mock session): drums = mix, others = 0, maxErr=' + maxErr.toExponential(1));
}

{
  const blob = encodeWav16(left, right, 44100);
  assert.strictEqual(blob.size, 44 + len * 4, 'wav size');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const dv = new DataView(bytes.buffer);
  assert.strictEqual(String.fromCharCode(...bytes.subarray(0, 4)), 'RIFF');
  assert.strictEqual(dv.getUint32(24, true), 44100);
  console.log('ok   WAV16 encoder: header + interleaved stereo, size=' + blob.size);
}

console.log('\nB-134 prototype pipeline checks completed.');
