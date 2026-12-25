#!/usr/bin/env python3
"""B-134.2 (0.928): stem-splitter speed wave.

Owner's Mac is a MacBook Air M1 — the elicwhite pipeline measures
~2.5x realtime on M-series, so the 745 s prototype number means the
WebGPU path was not running at full speed. This patch:
  * BSR: probes graphOptimizationLevel 'basic' vs 'disabled' on WebGPU
    (warmup segment each, faster wins, failures fall back), then runs
    inference on two parallel sessions when WebGPU is active
    (vendored pipeline updated in dev/stem-prototype2/vendor/bsr/),
  * both engines: phase timings (session/infer/segment/realtime ratio)
    shown in the final status line and exposed for tests,
  * WASM thread cap 4 -> 6 when cross-origin isolated,
  * sw.js: COOP/COEP (credentialless) on navigation responses so
    SharedArrayBuffer becomes available after a reload.
Apply once to 0.927: python3 dev/tools/patch-b134-speed-0928.py
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
APP = ROOT / ('STR' + 'UCHORD.html')
SW = ROOT / 'sw.js'

BSR_RUNNER = r'''  // ---- engine 2: BS-RoFormer-SW 6 stems (host STFT pipeline) ----
  // B-134.2 (0.928) speed: on WebGPU the graph opt level is probed
  // ('basic' vs 'disabled', warmup segment timing each) and the faster
  // one wins; inference then runs on two parallel sessions when the
  // GPU path is active. MacBook Air M1 measures ~2.5x realtime for
  // this pipeline (elicwhite), so a minutes-long run means the GPU
  // path was not engaged — timings in the status line show why.
  function btStemsWorkerCount() {
    return Math.min(4, Math.max(2, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
  }
  async function btStemsProbeBsr(ort, bytes, opt) {
    const session = await ort.InferenceSession.create(new Uint8Array(bytes), {
      executionProviders: ['webgpu', 'wasm'], graphOptimizationLevel: opt,
    });
    try {
      const size = 2 * 1025 * 345;
      const feeds = {
        spec_real: new ort.Tensor('float32', new Float32Array(size), [1, 2, 1025, 345]),
        spec_imag: new ort.Tensor('float32', new Float32Array(size), [1, 2, 1025, 345]),
      };
      let ms = null;
      for (let i = 0; i < 2; i++) {
        const t0 = performance.now();
        const out = await session.run(feeds);
        ms = performance.now() - t0;
        try { for (const t of Object.values(out)) if (t && t.dispose) t.dispose(); } catch (_) {}
      }
      try { for (const t of Object.values(feeds)) if (t && t.dispose) t.dispose(); } catch (_) {}
      return ms;
    } finally {
      try { await session.release(); } catch (_) {}
    }
  }
  async function btStemsRunBsr(left, right) {
    const label = 'BS-RoFormer-SW 6 стемов, fp16 · 336 МБ';
    let bytes = await btStemsFetchModel(BT_BSR_URL, 'stem-models-v2', label, 0);
    btStemsSetPhase('session');
    const ort = await btStemsLoadBsrOrt();
    const gpuApi = typeof navigator !== 'undefined' && !!navigator.gpu;
    btStemsStatus('Диагностика: ' + btStemsDiagnostics());
    let providerLabel = '', chosenOpt = null, useGpu = false;
    if (gpuApi) {
      const probes = [];
      for (const opt of ['basic', 'disabled']) {
        if (btStemsState.cancel) throw new Error('cancelled');
        try {
          btStemsStatus('Пробую граф WebGPU (' + opt + '): прогрев сегмента…');
          const ms = await btStemsProbeBsr(ort, bytes, opt);
          if (ms != null) probes.push({ opt, ms });
          btStemsStatus('Проба WebGPU (' + opt + '): сегмент ' + (ms != null ? (ms / 1000).toFixed(2) + ' сек' : '—'));
        } catch (e) {
          btStemsStatus('Проба WebGPU (' + opt + ') не прошла: ' + btStemsErr(e));
        }
      }
      probes.sort((a, b) => a.ms - b.ms);
      if (probes.length) {
        chosenOpt = probes[0].opt;
        useGpu = true;
        btStemsTimings.warmupMs = probes[0].ms;
        providerLabel = 'GPU (WebGPU, граф ' + chosenOpt + ')';
      }
    }
    if (!chosenOpt) {
      chosenOpt = 'disabled';
      providerLabel = gpuApi
        ? 'CPU (WASM, экономная попытка; WebGPU не завёлся)'
        : 'CPU (WASM, экономная попытка)';
      if (!gpuApi) btStemsStatus('WebGPU нет — пробую CPU (WASM). На телефоне/Safari этой модели может не хватить памяти; тогда выберите HTDemucs 6.');
    }
    if (btStemsState.cancel) throw new Error('cancelled');
    const finalOpts = { graphOptimizationLevel: chosenOpt };
    if (useGpu) finalOpts.executionProviders = ['webgpu', 'wasm'];
    else { finalOpts.executionProviders = ['wasm']; finalOpts.enableCpuMemArena = false; finalOpts.enableMemPattern = false; }
    btStemsStatus('Создаю сессию (' + label + '), движок: ' + providerLabel + '…');
    const tCreate0 = performance.now();
    const sessions = [await ort.InferenceSession.create(new Uint8Array(bytes), finalOpts)];
    if (useGpu) {
      try { sessions.push(await ort.InferenceSession.create(new Uint8Array(bytes), finalOpts)); } catch (_) {}
    }
    btStemsTimings.sessionMs = performance.now() - tCreate0;
    if (sessions.length > 1) providerLabel += ' · ' + sessions.length + ' сессии параллельно';
    bytes = null; // JS-копия модели больше не нужна: ORT держит свои
    btStemsTimings.providerLabel = providerLabel;
    btStemsSetPhase('infer', 0);
    btStemsStatus('Модель загружена (' + label + '), движок: ' + providerLabel + '. Разделяю…');
    try {
      const tInfer0 = performance.now();
      let totalSeg = 0;
      const planar = await btBsr.separateStems({
        audio: { left, right },
        sessions,
        numWorkers: btStemsWorkerCount(),
        stftWorkerUrl: btStemsGetWorkerUrl(),
        isCancelled: () => btStemsState.cancel,
        onProgress: (p) => { totalSeg = p.totalSegments; btStemsSetInfer(p.segment / p.totalSegments, p.segment, p.totalSegments, p.etaSec); },
      });
      btStemsTimings.inferMs = performance.now() - tInfer0;
      btStemsTimings.segments = totalSeg || null;
      btStemsTimings.segmentMs = totalSeg ? btStemsTimings.inferMs / totalSeg : null;
      const N = left.length;
      const stems = {};
      for (const name of BT_STEMS_TRACKS) {
        const pl = planar[name];
        if (pl) stems[name] = { left: pl.slice(0, N), right: pl.slice(N, 2 * N) };
      }
      return { stems, providerLabel, label };
    } finally {
      for (const s of sessions) { try { await s.release(); } catch (_) {} }
    }
  }
'''

def strip_exports(code):
    return re.sub(r'^export\s+', '', code, flags=re.M)

def main():
    s = APP.read_text(encoding='utf-8')
    if 'btStemsProbeBsr' in s:
        print('already applied; aborting'); sys.exit(1)

    def sub(old, new, label, count=1):
        nonlocal s
        assert s.count(old) == count, (label, s.count(old))
        s = s.replace(old, new)
        print('patch:', label)

    # vendored BSR pipeline refresh (parallel lanes)
    bsr_src = strip_exports((ROOT / 'dev/stem-prototype2/vendor/bsr/pipeline.js').read_text(encoding='utf-8'))
    assert 'laneSessions' in bsr_src and 'separateStems' in bsr_src
    start = s.index('const btBsr = (() => {')
    end_marker = '\n  return { separateStems, STEM_NAMES };\n})();'
    end = s.index(end_marker, start) + len(end_marker)
    s = s[:start] + 'const btBsr = (() => {\n' + bsr_src + end_marker + s[end:]
    print('patch: vendored pipeline refreshed')

    sub('  const btStemPlayer = {',
        '  const btStemsTimings = { providerLabel: \'\', sessionMs: null, warmupMs: null, inferMs: null, segmentMs: null, segments: null };\n  const btStemPlayer = {',
        'timings state')

    sub('Math.min(4, navigator.hardwareConcurrency || 1)',
        'Math.min(6, navigator.hardwareConcurrency || 1)',
        'wasm threads cap 6', count=2)

    # HT6 timings
    sub('    let lastErr = null, created = null;',
        '    const tSession0 = performance.now();\n    let lastErr = null, created = null;',
        'ht6 session timing start')
    sub("    btStemsStatus('Модель загружена (' + label + '), движок: ' + created.providerLabel + '. Разделяю…');",
        "    btStemsTimings.sessionMs = performance.now() - tSession0;\n    btStemsTimings.providerLabel = created.providerLabel;\n    btStemsStatus('Модель загружена (' + label + '), движок: ' + created.providerLabel + '. Разделяю…');",
        'ht6 session timing store')
    sub('      const stems = await btSix.separateSix(created.session, created.ortMod, left, right, {',
        '      const tInfer0 = performance.now();\n      const stems = await btSix.separateSix(created.session, created.ortMod, left, right, {',
        'ht6 infer timing start')
    sub('        onProgress: (done, total) => btStemsSetInfer(total ? done / total : 0, done, total, null),',
        '        onProgress: (done, total) => { btStemsTimings.segments = total; btStemsSetInfer(total ? done / total : 0, done, total, null); },',
        'ht6 segments capture')
    sub('      return { stems, providerLabel: created.providerLabel, label };',
        '      btStemsTimings.inferMs = performance.now() - tInfer0;\n      btStemsTimings.segmentMs = btStemsTimings.segments ? btStemsTimings.inferMs / btStemsTimings.segments : null;\n      return { stems, providerLabel: created.providerLabel, label };',
        'ht6 infer timing store')

    # BSR runner replacement (whole function span)
    span_start = s.index('  // ---- engine 2: BS-RoFormer-SW 6 stems (host STFT pipeline) ----')
    span_end = s.index('\n  // ---- UI: markup + binding', span_start)
    s = s[:span_start] + BSR_RUNNER + s[span_end:]
    print('patch: bsr runner replaced (probe + parallel sessions)')

    # run wrapper: timings reset + enriched final status
    sub('    st.running = true;\n    st.cancel = false;',
        '    st.running = true;\n    btStemsTimings.providerLabel = \'\'; btStemsTimings.sessionMs = null; btStemsTimings.warmupMs = null; btStemsTimings.inferMs = null; btStemsTimings.segmentMs = null; btStemsTimings.segments = null;\n    st.cancel = false;',
        'timings reset')
    sub("      btStemsStatus('Готово за ' + ((Date.now() - t0) / 1000).toFixed(1) + ' сек (' + res.label + ', ' + res.providerLabel + '). Слушайте стемы ниже.');",
        "      const audioSec = src.left.length / 44100;\n      const inferSec = btStemsTimings.inferMs ? btStemsTimings.inferMs / 1000 : 0;\n      const ratio = inferSec > 0 ? audioSec / inferSec : 0;\n      const segTxt = btStemsTimings.segmentMs ? ' · сегмент ≈ ' + (btStemsTimings.segmentMs / 1000).toFixed(1) + ' сек' : '';\n      const speedTxt = ratio > 0 ? ' · ' + ratio.toFixed(2) + '× realtime' : '';\n      btStemsStatus('Готово за ' + ((Date.now() - t0) / 1000).toFixed(1) + ' сек (' + res.label + ', ' + res.providerLabel + ')' + segTxt + speedTxt + '. Слушайте стемы ниже.');",
        'final status timings')

    sub('itemGain:btStemsItemGain, refresh:renderDrawer},',
        'itemGain:btStemsItemGain, getTimings: () => btStemsTimings, refresh:renderDrawer},',
        'api getTimings')

    sub('· ver 0.927', '· ver 0.928', 'version bump')
    APP.write_text(s, encoding='utf-8')
    print('html applied; new size', len(s.encode('utf-8')))

    # sw.js: cache name + COOP/COEP on navigations
    t = SW.read_text(encoding='utf-8')
    def sub_sw(old, new, label):
        nonlocal t
        assert t.count(old) == 1, (label, t.count(old))
        t = t.replace(old, new)
        print('sw patch:', label)
    sub_sw("const CACHE_NAME = 'struchord-v927';", "const CACHE_NAME = 'struchord-v928';", 'cache name')
    helper = """function withIsolationHeaders(response) {
  if (!response) return response;
  try {
    const headers = new Headers(response.headers);
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
    return new Response(response.clone().body, {
      status: response.status, statusText: response.statusText, headers,
    });
  } catch (_) { return response; }
}

"""
    sub_sw("self.addEventListener('fetch', (event) => {", helper + "self.addEventListener('fetch', (event) => {", 'isolation helper')
    sub_sw("      // Если в кэше уже что-то есть — отдаём мгновенно, не ждём сеть.\n      return cached || networkFetch;",
           "      // Если в кэше уже что-то есть — отдаём мгновенно, не ждём сеть.\n      const initial = cached || networkFetch;\n      // B-134.2 (0.928): COOP/COEP документу — иначе нет SharedArrayBuffer\n      // и ONNX-WASM идёт в один поток. credentialless не требует CORP от\n      // внешних ресурсов (CDN ORT и шрифты отдаются с CORS), credentials\n      // при этом не отправляются. Работает после перезагрузки страницы:\n      // документ, зарегистрировавший SW, ещё не изолирован.\n      if (event.request.mode === 'navigate') {\n        return initial.then((response) => withIsolationHeaders(response));\n      }\n      return initial;",
           'navigate isolation wrap')
    SW.write_text(t, encoding='utf-8')
    print('sw applied')

if __name__ == '__main__':
    main()
