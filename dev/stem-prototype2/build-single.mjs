// B-134 prototype 2: builds ONE self-contained HTML file from the multi-file
// prototype (index.html + runner.js + vendored bs-roformer-web pipeline +
// STFT worker from a Blob URL + embedded demo clip). Works from file://;
// ONNX Runtime still comes from the jsDelivr CDN and the model from
// Hugging Face (both fetched by the owner's browser at runtime).
// Recommended browser: Chrome (WebGPU). Safari gets a best-effort CPU try.
// Usage: node dev/stem-prototype2/build-single.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert';

const DIR = dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(join(DIR, rel), 'utf8');

function stripExports(code) {
  return code.replace(/^export\s+/gm, '');
}
function removeLine(code, line, label) {
  assert.strictEqual(code.split(line).length - 1, 1, `expected exactly 1 of: ${label}`);
  return code.replace(line + '\n', '');
}

// --- STFT worker bundle (classic worker: fft + worker glue, no imports) ---
const fft = stripExports(read('vendor/bsr/fft-radix2.js'));
let stftWorker = read('vendor/bsr/stft-worker.js');
stftWorker = removeLine(stftWorker, "import { fftRadix2InPlace } from './fft-radix2.js';", 'worker import fft');
const workerCode = fft + '\n' + stftWorker;
assert(!workerCode.includes('</script>'), 'worker code must not contain </script>');
assert(workerCode.includes("self.addEventListener('message'"), 'worker message handler present');

// --- pipeline + runner (exports stripped for inlining) ---
const pipeline = stripExports(read('vendor/bsr/pipeline.js'));
assert(pipeline.includes('separateStems'), 'pipeline present');
assert(pipeline.includes('stftWorkerUrl'), 'pipeline worker-url param present');
assert(pipeline.includes('isCancelled'), 'pipeline cancel hook present');
let runner = stripExports(read('runner.js'));
runner = removeLine(runner, "import { separateStems } from './vendor/bsr/pipeline.js';", 'runner import pipeline');
assert(runner.includes('ort.all.min.js'), 'runner loads ORT classic build');
assert(!pipeline.includes('</script>') && !runner.includes('</script>'), 'no </script> in inlined code');

// --- page assembly ---
let page = read('index.html');
page = removeLine(page, "import { encodeWav16 } from './wav.js';", 'page import wav');
page = removeLine(page, "import { runSeparation } from './runner.js';", 'page import runner');
const wav = stripExports(read('wav.js'));
const demoB64 = readFileSync(join(DIR, 'sample/test.mp3')).toString('base64');
const inject = [
  '// --- B-134 prototype2 single-file build injections ---',
  `const DEMO_MP3_B64 = '${demoB64}';`,
  'function demoMp3Buffer() {',
  '  const bin = atob(DEMO_MP3_B64);',
  '  const bytes = new Uint8Array(bin.length);',
  '  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);',
  '  return bytes.buffer;',
  '}',
  wav,
  '// --- STFT worker code (Blob URL in runner) ---',
  `const STFT_WORKER_CODE = ${JSON.stringify(workerCode)};`,
  '// --- vendored bs-roformer-web pipeline (MIT, Eli White) ---',
  pipeline,
  '// --- runner (prototype2) ---',
  runner,
].join('\n');
assert.strictEqual(page.split('<script type="module">').length - 1, 1, 'one module script');
page = page.replace('<script type="module">', '<script type="module">\n' + inject, 1);

const oldFetch = [
  "    const resp = await fetch('./sample/test.mp3');",
  "    if (!resp.ok) throw new Error('демо-клип не найден (' + resp.status + ')');",
  '    const buf = await decodeTo44100(await resp.arrayBuffer());',
].join('\n');
assert.strictEqual(page.split(oldFetch).length - 1, 1, 'demo fetch block');
page = page.replace(oldFetch, '    const buf = await decodeTo44100(demoMp3Buffer());', 1);

const out = join(DIR, 'stem-splitter-prototype2.html');
writeFileSync(out, page, 'utf8');
const size = Buffer.byteLength(page, 'utf8');
console.log(`wrote ${out} (${size} bytes)`);

// --- validation artifact: assembled page module script for a syntax check ---
const pageScript = page.split('<script type="module">')[1].split('</script>')[0];
writeFileSync('/tmp/b134p2-page-check.mjs', pageScript, 'utf8');
console.log('wrote /tmp/b134p2-page-check.mjs');
