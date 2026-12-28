#!/usr/bin/env python3
"""B-134.3 (0.929): Safari profile for the stem splitter.

Owner tests in Safari on a MacBook Air M1. Safari specifics:
WebGPU exists only from Safari 26 (older Safari: navigator.gpu
absent), threaded WASM/ORT is unreliable there, and two parallel
336 MB sessions plus probe sessions exceed Safari's memory budget.
Profile: default model = HTDemucs 6 in Safari; BS-RoFormer runs
single-session with the proven 'disabled' graph (no probes);
STFT workers = 1; WASM numThreads forced to 1; ORT classic script
loads with crossorigin=anonymous (passes COEP credentialless and
require-corp alike); if a WebGPU session fails to create, one
economy WASM attempt follows instead of a hard error.
Apply once to 0.928: python3 dev/tools/patch-b134-safari-0929.py
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
APP = ROOT / ('STR' + 'UCHORD.html')
SW = ROOT / 'sw.js'

HELPER = """  function btStemsIsSafari() {
    try {
      const ua = navigator.userAgent || '';
      return /Safari/.test(ua) && !/Chrome|Chromium|Edg|OPR|CriOS|FxiOS|Android/.test(ua);
    } catch (_) { return false; }
  }
"""

def main():
    s = APP.read_text(encoding='utf-8')
    if 'btStemsIsSafari' in s:
        print('already applied; aborting'); sys.exit(1)

    def sub(old, new, label):
        nonlocal s
        assert s.count(old) == 1, (label, s.count(old))
        s = s.replace(old, new)
        print('patch:', label)

    sub('  const btStemsState = {', HELPER + '  const btStemsState = {', 'safari detector')
    sub("    model: (typeof navigator !== 'undefined' && navigator.gpu) ? 'bsr' : 'ht6',",
        "    model: (typeof navigator !== 'undefined' && navigator.gpu && !btStemsIsSafari()) ? 'bsr' : 'ht6', // Safari: по умолчанию лёгкая HTDemucs",
        'safari default model ht6')
    sub("""    try {
      m.env.wasm.numThreads = window.crossOriginIsolated
        ? Math.max(1, Math.min(6, navigator.hardwareConcurrency || 1)) : 1;
    } catch (_) {}""",
        """    try {
      // Safari: многопоточный WASM в ORT ненадёжен — один поток всегда.
      m.env.wasm.numThreads = (window.crossOriginIsolated && !btStemsIsSafari())
        ? Math.max(1, Math.min(6, navigator.hardwareConcurrency || 1)) : 1;
    } catch (_) {}""",
        'wasm module threads safari guard')
    sub("""        try {
          ort.env.wasm.numThreads = window.crossOriginIsolated
            ? Math.max(1, Math.min(6, navigator.hardwareConcurrency || 1)) : 1;
        } catch (_) {}""",
        """        try {
          ort.env.wasm.numThreads = (window.crossOriginIsolated && !btStemsIsSafari())
            ? Math.max(1, Math.min(6, navigator.hardwareConcurrency || 1)) : 1;
        } catch (_) {}""",
        'bsr ort threads safari guard')
    sub("""      const s = document.createElement('script');
      s.src = src;""",
        """      const s = document.createElement('script');
      s.src = src;
      s.crossOrigin = 'anonymous'; // CORS-режим: проходит под COEP (credentialless и require-corp)""",
        'ort script crossorigin')
    sub("    let providerLabel = '', chosenOpt = null, useGpu = false;\n    if (gpuApi) {",
        "    let providerLabel = '', chosenOpt = null, useGpu = false;\n    const isSafari = btStemsIsSafari();\n    if (gpuApi && !isSafari) {",
        'bsr probes skipped in safari')
    sub("    if (!chosenOpt) {\n      chosenOpt = 'disabled';",
        "    if (!chosenOpt && isSafari && gpuApi) {\n      // Safari: проверенный граф 'disabled', одна сессия, без проб —\n      // лишние сессии по 336 МБ в Safari обычно заканчиваются abort по памяти.\n      chosenOpt = 'disabled';\n      useGpu = true;\n      providerLabel = 'GPU (WebGPU, Safari · одна сессия)';\n    }\n    if (!chosenOpt) {\n      chosenOpt = 'disabled';",
        'bsr safari single session branch')
    sub('    const sessions = [await ort.InferenceSession.create(new Uint8Array(bytes), finalOpts)];',
        """    let sessions;
    try {
      sessions = [await ort.InferenceSession.create(new Uint8Array(bytes), finalOpts)];
    } catch (e0) {
      if (!useGpu) throw e0;
      btStemsStatus('WebGPU-сессия не создалась (' + btStemsErr(e0) + ') — пробую CPU (WASM, экономно)…');
      const wasmOpts = { graphOptimizationLevel: 'disabled', executionProviders: ['wasm'], enableCpuMemArena: false, enableMemPattern: false };
      sessions = [await ort.InferenceSession.create(new Uint8Array(bytes), wasmOpts)];
      useGpu = false;
      providerLabel += ' → CPU (WASM)';
    }""",
        'bsr webgpu create fallback to wasm')
    sub('    if (useGpu) {\n      try { sessions.push(await ort.InferenceSession.create(new Uint8Array(bytes), finalOpts)); } catch (_) {}\n    }',
        '    if (useGpu && !isSafari) {\n      try { sessions.push(await ort.InferenceSession.create(new Uint8Array(bytes), finalOpts)); } catch (_) {}\n    }',
        'no parallel session in safari')
    sub('        numWorkers: btStemsWorkerCount(),',
        '        numWorkers: isSafari ? 1 : btStemsWorkerCount(),',
        'stft workers safari=1')
    sub('· ver 0.928', '· ver 0.929', 'version bump')
    APP.write_text(s, encoding='utf-8')
    print('html applied; new size', len(s.encode('utf-8')))

    t = SW.read_text(encoding='utf-8')
    assert t.count("const CACHE_NAME = 'struchord-v928';") == 1
    SW.write_text(t.replace("const CACHE_NAME = 'struchord-v928';", "const CACHE_NAME = 'struchord-v929';"), encoding='utf-8')
    print('sw cache bumped')

if __name__ == '__main__':
    main()
