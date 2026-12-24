// B-134 prototype: builds ONE self-contained HTML file from the multi-file
// prototype (index.html + worker.js + six.js + wav.js + vendored demucs-web
// + embedded demo clip). The result works from file:// in Chrome/Safari:
// ORT runtime still comes from jsDelivr CDN and the model from Hugging Face
// (both fetched by the owner's browser at runtime).
// Usage: node dev/stem-prototype/build-single.mjs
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

// --- worker bundle: constants + fft + processor + six + glue ---
const constants = stripExports(read('vendor/demucs-web/constants.js'));
const fft = stripExports(read('vendor/demucs-web/fft.js'));
let processor = stripExports(read('vendor/demucs-web/processor.js'));
processor = removeLine(processor, "import { CONSTANTS } from './constants.js';", 'processor import constants');
processor = removeLine(processor, "import { stft, istft, reflectPad } from './fft.js';", 'processor import fft');
const six = stripExports(read('six.js'));
let glue = read('worker.js');
glue = removeLine(glue, "import { DemucsProcessor } from './vendor/demucs-web/processor.js';", 'worker import processor');
glue = removeLine(glue, "import { separateSix, SIX_TRACKS } from './six.js';", 'worker import six');

const ORT_IMPORT = "import * as ort from 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/ort.all.mjs';";
assert(glue.includes(ORT_IMPORT), 'ort CDN import present in glue');

const bundleCore = [
  '// B-134 single-file bundle: vendored demucs-web (MIT) + six.js + worker glue.',
  constants, fft, processor, six,
].join('\n');
const bundleFull = bundleCore + '\n' + glue;
assert(!bundleFull.includes('</script>'), 'bundle must not contain </script>');

// --- page assembly ---
let page = read('index.html');
page = removeLine(page, "import { encodeWav16 } from './wav.js';", 'page import wav');
const wav = stripExports(read('wav.js'));
const demoB64 = readFileSync(join(DIR, 'sample/test.mp3')).toString('base64');
const inject = [
  '// --- B-134 single-file build injections ---',
  `const WORKER_CODE = ${JSON.stringify(bundleFull)};`,
  `const DEMO_MP3_B64 = '${demoB64}';`,
  'function demoMp3Buffer() {',
  '  const bin = atob(DEMO_MP3_B64);',
  '  const bytes = new Uint8Array(bin.length);',
  '  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);',
  '  return bytes.buffer;',
  '}',
  wav,
].join('\n');
assert.strictEqual(page.split('<script type="module">').length - 1, 1, 'one module script');
page = page.replace('<script type="module">', '<script type="module">\n' + inject, 1);

const oldWorker = "worker = new Worker('./worker.js', { type: 'module' });";
assert.strictEqual(page.split(oldWorker).length - 1, 1, 'worker creation line');
page = page.replace(oldWorker,
  "worker = new Worker(URL.createObjectURL(new Blob([WORKER_CODE], { type: 'text/javascript' })), { type: 'module' });", 1);

const oldFetch = [
  "    const resp = await fetch('./sample/test.mp3');",
  "    if (!resp.ok) throw new Error('демо-клип не найден (' + resp.status + ')');",
  '    const buf = await decodeTo44100(await resp.arrayBuffer());',
].join('\n');
assert.strictEqual(page.split(oldFetch).length - 1, 1, 'demo fetch block');
page = page.replace(oldFetch, '    const buf = await decodeTo44100(demoMp3Buffer());', 1);

const out = join(DIR, 'stem-splitter-prototype.html');
writeFileSync(out, page, 'utf8');
const size = Buffer.byteLength(page, 'utf8');
console.log(`wrote ${out} (${size} bytes)`);

// --- validation artifacts ---
// 1) core bundle (no worker glue) + mock-session test code appended by caller
writeFileSync('/tmp/b134-build-check-core.mjs', bundleCore, 'utf8');
// 2) full bundle with ort import stubbed for a pure syntax check
const glueCheck = bundleFull.replace(ORT_IMPORT, 'const ort = {};');
writeFileSync('/tmp/b134-bundle-glue-check.mjs', glueCheck, 'utf8');
console.log('wrote build-check-core.mjs and /tmp/b134-bundle-glue-check.mjs');
