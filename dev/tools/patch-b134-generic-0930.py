#!/usr/bin/env python3
"""B-134.4 (0.930): generic capability-based splitter behaviour.

Owner's correction: do not tailor the splitter to his specific
hardware/browser; it must work on PC, Mac, Android, iPad, iPhone.
Removes every Safari-UA branch (0.929) and replaces device guesses
with runtime capabilities available identically everywhere:
  * default model: navigator.gpu ? BS-RoFormer : HTDemucs,
  * graph probe on WebGPU for every browser,
  * second parallel session only when the browser honestly reports
    memory headroom (navigator.deviceMemory >= 4; unknown = single),
  * WASM threads: crossOriginIsolated ? min(6, cores) : 1,
  * STFT workers: clamp(cores/2, 1, 4),
  * HTDemucs fresh-runtime fallback always single-threaded,
  * BS-RoFormer WASM fallback retries once with numThreads=1.
Kept from 0.929 (generic, not device-specific): ORT script via
crossorigin=anonymous (COEP-correct) and WebGPU-create -> WASM
fallback. Apply once to 0.929.
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
APP = ROOT / ('STR' + 'UCHORD.html')
SW = ROOT / 'sw.js'

def main():
    s = APP.read_text(encoding='utf-8')
    if 'btStemsCanParallel' in s:
        print('already applied; aborting'); sys.exit(1)

    def sub(old, new, label):
        nonlocal s
        assert s.count(old) == 1, (label, s.count(old))
        s = s.replace(old, new)
        print('patch:', label)

    # 1) drop the Safari detector entirely
    i0 = s.index('  function btStemsIsSafari() {')
    i1 = s.index('  const btStemsState = {', i0)
    s = s[:i0] + s[i1:]
    print('patch: safari detector removed')

    sub("    model: (typeof navigator !== 'undefined' && navigator.gpu && !btStemsIsSafari()) ? 'bsr' : 'ht6', // Safari: по умолчанию лёгкая HTDemucs",
        "    model: (typeof navigator !== 'undefined' && navigator.gpu) ? 'bsr' : 'ht6',",
        'default model by WebGPU capability')

    # 2) wasm module loader: optional forced single thread
    sub('  async function btStemsInitWasmModule(url) {',
        '  async function btStemsInitWasmModule(url, forceSingleThread) {',
        'wasm loader signature')
    sub("""    try {
      // Safari: многопоточный WASM в ORT ненадёжен — один поток всегда.
      m.env.wasm.numThreads = (window.crossOriginIsolated && !btStemsIsSafari())
        ? Math.max(1, Math.min(6, navigator.hardwareConcurrency || 1)) : 1;
    } catch (_) {}""",
        """    try {
      m.env.wasm.numThreads = forceSingleThread ? 1 : (window.crossOriginIsolated
        ? Math.max(1, Math.min(6, navigator.hardwareConcurrency || 1)) : 1);
    } catch (_) {}""",
        'wasm module threads by capability')
    sub("btStemsInitWasmModule('https://unpkg.com/onnxruntime-web@1.21.0/dist/ort.wasm.min.mjs')",
        "btStemsInitWasmModule('https://unpkg.com/onnxruntime-web@1.21.0/dist/ort.wasm.min.mjs', true) // запасной рантайм — всегда 1 поток",
        'fresh runtime forced single thread')

    # 3) BSR ort loader threads by capability
    sub("""        try {
          ort.env.wasm.numThreads = (window.crossOriginIsolated && !btStemsIsSafari())
            ? Math.max(1, Math.min(6, navigator.hardwareConcurrency || 1)) : 1;
        } catch (_) {}""",
        """        try {
          ort.env.wasm.numThreads = window.crossOriginIsolated
            ? Math.max(1, Math.min(6, navigator.hardwareConcurrency || 1)) : 1;
        } catch (_) {}""",
        'bsr ort threads by capability')

    # 4) capability helpers + worker count floor 1
    sub('  function btStemsWorkerCount() {',
        """  function btStemsCanParallel() {
    // Вторая сессия = вторая копия весов в памяти. Включаем только там,
    // где браузер честно сообщает запас памяти (deviceMemory >= 4 ГБ);
    // где не сообщает (Safari/iOS и др.) — одна сессия: безопасно везде.
    try { return typeof navigator.deviceMemory === 'number' && navigator.deviceMemory >= 4; }
    catch (_) { return false; }
  }
  function btStemsWorkerCount() {""",
        'canParallel by deviceMemory')
    sub('    return Math.min(4, Math.max(2, Math.floor((navigator.hardwareConcurrency || 2) / 2)));',
        '    return Math.min(4, Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 2)));',
        'worker count floor 1')

    # 5) BSR runner: probes for everyone, no safari branch, parallel by capability
    sub("    const isSafari = btStemsIsSafari();\n    if (gpuApi && !isSafari) {",
        '    if (gpuApi) {',
        'probes for all browsers')
    i0 = s.index('    if (!chosenOpt && isSafari && gpuApi) {')
    i1 = s.index('    if (!chosenOpt) {', i0)
    s = s[:i0] + s[i1:]
    print('patch: safari single-session branch removed')
    sub('      sessions = [await ort.InferenceSession.create(new Uint8Array(bytes), wasmOpts)];',
        """      try {
        sessions = [await ort.InferenceSession.create(new Uint8Array(bytes), wasmOpts)];
      } catch (e1) {
        try { ort.env.wasm.numThreads = 1; } catch (_) {}
        sessions = [await ort.InferenceSession.create(new Uint8Array(bytes), wasmOpts)];
      }""",
        'wasm fallback retries single-threaded')
    sub('    if (useGpu && !isSafari) {',
        '    if (useGpu && btStemsCanParallel()) {',
        'parallel session by capability')
    sub('        numWorkers: isSafari ? 1 : btStemsWorkerCount(),',
        '        numWorkers: btStemsWorkerCount(),',
        'workers by cores')

    sub('· ver 0.929', '· ver 0.930', 'version bump')
    assert 'btStemsIsSafari' not in s and 'isSafari' not in s, 'safari remnants left'
    APP.write_text(s, encoding='utf-8')
    print('html applied; new size', len(s.encode('utf-8')))

    t = SW.read_text(encoding='utf-8')
    assert t.count("const CACHE_NAME = 'struchord-v929';") == 1
    SW.write_text(t.replace("const CACHE_NAME = 'struchord-v929';", "const CACHE_NAME = 'struchord-v930';"), encoding='utf-8')
    print('sw cache bumped')

if __name__ == '__main__':
    main()
