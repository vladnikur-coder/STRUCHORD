// B-134 prototype: 6-stem HTDemucs runner (waveform in / waveform out).
// Algorithm mirrors StemSplitio/htdemucs-6s-onnx infer.py (MIT): stereo
// segments of 343980 samples @ 44100 Hz, stride = N - N/4, linear fade
// window over the overlap region, weighted overlap-add normalised by the
// accumulated window. Input tensor "mix" [1,2,N]; output "stems" [6,2,N].
// Stem order: drums, bass, other, vocals, guitar, piano.

export const SIX_TRACKS = ['drums', 'bass', 'other', 'vocals', 'guitar', 'piano'];
export const SIX_SEGMENT = 343980;

/**
 * @param session  ort.InferenceSession for the 6-stem model
 * @param ort      onnxruntime-web module (for Tensor)
 * @param left     Float32Array mono L @44100
 * @param right    Float32Array mono R @44100
 * @param opts     { onProgress(done,total), isCancelled() }
 * @returns { drums:{left,right}, bass:..., other:..., vocals:..., guitar:..., piano:... }
 */
export async function separateSix(session, ort, left, right, opts = {}) {
  const total = left.length;
  const overlap = Math.floor(SIX_SEGMENT / 4);
  const stride = SIX_SEGMENT - overlap;
  const nChunks = Math.max(1, Math.ceil(total / stride));

  // Linear fade window (numpy linspace(0,1,overlap) semantics).
  const win = new Float32Array(SIX_SEGMENT).fill(1);
  for (let i = 0; i < overlap; i++) {
    const f = overlap > 1 ? i / (overlap - 1) : 1;
    win[i] = f;
    win[SIX_SEGMENT - overlap + i] = 1 - f;
  }

  const outputs = SIX_TRACKS.map(() => ({
    left: new Float32Array(total),
    right: new Float32Array(total),
  }));
  const weight = new Float32Array(total);

  for (let c = 0; c < nChunks; c++) {
    if (opts.isCancelled && opts.isCancelled()) throw new Error('cancelled');
    const start = c * stride;
    const end = Math.min(start + SIX_SEGMENT, total);
    const clen = end - start;

    const seg = new Float32Array(2 * SIX_SEGMENT);
    seg.set(left.subarray(start, end), 0);
    seg.set(right.subarray(start, end), SIX_SEGMENT);
    const mixTensor = new ort.Tensor('float32', seg, [1, 2, SIX_SEGMENT]);

    const feeds = {};
    feeds[session.inputNames[0] || 'mix'] = mixTensor;
    const results = await session.run(feeds);
    const stemsTensor = results[session.outputNames[0]] || results.stems;
    if (!stemsTensor) throw new Error('6-stem model: output tensor not found');
    const data = stemsTensor.data;
    const dims = stemsTensor.dims;
    const nStems = dims[1];
    const nCh = dims[2];
    const nSamp = dims[3];

    for (let s = 0; s < nStems; s++) {
      for (let i = 0; i < clen; i++) {
        const w = win[i];
        outputs[s].left[start + i] += data[(s * nCh + 0) * nSamp + i] * w;
        outputs[s].right[start + i] += data[(s * nCh + 1) * nSamp + i] * w;
      }
    }
    for (let i = 0; i < clen; i++) weight[start + i] += win[i];

    if (opts.onProgress) opts.onProgress(c + 1, nChunks);
  }

  for (let s = 0; s < SIX_TRACKS.length; s++) {
    for (let i = 0; i < total; i++) {
      const w = weight[i];
      if (w > 1e-8) {
        outputs[s].left[i] /= w;
        outputs[s].right[i] /= w;
      }
    }
  }

  const out = {};
  SIX_TRACKS.forEach((name, i) => { out[name] = outputs[i]; });
  return out;
}
