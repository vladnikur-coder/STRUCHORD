#!/usr/bin/env node
'use strict';

// B-134 · 0.927: стем-сплиттер в «Плейбеке» — обе 6-стемные модели с
// выбором; блок виден и без записи (кнопка disabled), плеер стемов:
// одновременное воспроизведение, громкость 0–150% и M/S у каждой из
// 6 дорожек, WAV-скачивание; запуск без записи честно отказывает.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM } = require('jsdom');
const ROOT = path.resolve(__dirname, '..', '..');
const html = fs.readFileSync(path.join(ROOT, 'STRUCHORD.html'), 'utf8')
  .replace('<script src="./keyboard-audio.js"></script>', `<script>${fs.readFileSync(path.join(ROOT, 'keyboard-audio.js'), 'utf8')}</script>`)
  .replace('<script src="./keyboard-accompaniment.js"></script>', `<script>${fs.readFileSync(path.join(ROOT, 'keyboard-accompaniment.js'), 'utf8')}</script>`);
const dom = new JSDOM(html, {
  url: 'http://127.0.0.1:8080/STRUCHORD.html',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  beforeParse(win) {
    win.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    win.HTMLCanvasElement.prototype.getContext = function () {
      return {
        font: '', measureText: (t) => ({ width: String(t || '').length * 8 }),
        clearRect() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {},
        fill() {}, closePath() {}, save() {}, restore() {}, translate() {}, rotate() {}, fillText() {},
        setTransform() {}, createLinearGradient: () => ({ addColorStop() {} }),
      };
    };
    win.Audio = function () { this.paused = true; this.currentTime = 0; this.volume = 1; this.playbackRate = 1; this.addEventListener = () => {}; this.setAttribute = () => {}; this.load = () => {}; this.pause = () => { this.paused = true; }; this.play = () => { this.paused = false; return Promise.resolve(); }; };
    win.Blob = Blob;
    win.URL.createObjectURL = () => 'blob:stems-test';
    win.URL.revokeObjectURL = () => {};
    win.HTMLAnchorElement.prototype.click = function () {};
    // Rich-enough AudioContext stub for the stem player.
    win.AudioContext = win.webkitAudioContext = function () {
      this.currentTime = 0; this.state = 'running'; this.destination = {};
      this.resume = () => Promise.resolve();
      this.close = () => Promise.resolve();
      this.createGain = () => ({ gain: { value: 1, setTargetAtTime() {} }, connect() {}, disconnect() {} });
      this.createBuffer = (channels, len, rate) => ({ numberOfChannels: channels, length: len, sampleRate: rate, duration: len / rate, copyToChannel() {}, getChannelData: () => new Float32Array(len) });
      this.createBufferSource = () => ({ buffer: null, loop: false, connect() {}, disconnect() {}, start() {}, stop() {} });
    };
  },
});
const w = dom.window;
function check(name, fn) {
  try { fn(); console.log('ok   ' + name); }
  catch (error) { console.error('FAIL ' + name + '\n' + (error.stack || error)); process.exitCode = 1; }
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

setTimeout(async () => {
  try {
    const bt = w.StruChordBackingTrack;
    assert(bt && bt.stems, 'stems api registered');
    const doc = w.document;
    const $ = (id) => doc.getElementById(id);

    check('блок «Стем-сплиттер» виден в «Плейбеке» с обеими моделями; кнопка без записи disabled', () => {
      const run = $('btStemsRun');
      assert(run, 'кнопка разделения есть (пустое состояние ящика)');
      assert.strictEqual(run.disabled, true, 'без записи кнопка выключена');
      assert($('btStemsCancel').disabled, 'отмена выключена');
      const radios = Array.from(doc.querySelectorAll('input[name="btStemModel"]')).map((r) => r.value);
      assert.deepStrictEqual(radios.sort(), ['bsr', 'ht6'], 'обе 6-стемные модели на выбор');
      assert($('btStemsTitle') === null, 'нет дублей заголовков');
      const block = run.closest('.bt-stems-block');
      assert(block && block.querySelector('.bt-block-title').textContent.includes('Стем-сплиттер'), 'блок в ящике плейбека');
      assert(doc.querySelectorAll('#btStemsRun').length === 1, 'ровно одна кнопка (без дублей разметки)');
    });

    check('выбор модели переключает состояние', () => {
      const ht = doc.querySelector('input[name="btStemModel"][value="ht6"]');
      ht.checked = true;
      ht.dispatchEvent(new w.Event('change', { bubbles: true }));
      assert.strictEqual(bt.stems.state.model, 'ht6');
      const bsr = doc.querySelector('input[name="btStemModel"][value="bsr"]');
      bsr.checked = true;
      bsr.dispatchEvent(new w.Event('change', { bubbles: true }));
      assert.strictEqual(bt.stems.state.model, 'bsr');
    });

    await bt.stems.run();
    check('запуск без записи честно отказывает, а не висит', () => {
      assert($('btStemsStatus').textContent.includes('Сначала загрузите запись'), 'статус: ' + $('btStemsStatus').textContent);
      assert.strictEqual(bt.stems.state.running, false, 'флаг running сброшен');
    });

    check('WAV: заголовок RIFF/WAVE и размер 44+4n', async () => {
      const wav = bt.stems.encodeWav(new Float32Array([0, 0.5, -0.5]), new Float32Array([0, 0.25, -0.25]), 44100);
      assert.strictEqual(wav.size, 44 + 3 * 4);
    });

    // Build synthetic 6-stem set (0.1 s each) and render the drawer.
    const mk = () => new Float32Array(4410).fill(0.1);
    const stems = {};
    for (const n of ['drums', 'bass', 'other', 'vocals', 'guitar', 'piano']) stems[n] = { left: mk(), right: mk() };
    bt.stems.buildPlayer(stems, 'test-model, CPU');
    bt.stems.refresh();

    check('плеер: 6 дорожек с громкостью, M/S и WAV-ссылками', () => {
      assert.strictEqual(bt.stems.player.items.length, 6);
      const rows = doc.querySelectorAll('[data-bt-stem-row]');
      assert.strictEqual(rows.length, 6, 'шесть строк микшера стемов');
      for (const row of rows) {
        assert(row.querySelector('[data-bt-stem-vol]'), 'ползунок громкости');
        assert(row.querySelector('[data-bt-stem-mute]'), 'кнопка M');
        assert(row.querySelector('[data-bt-stem-solo]'), 'кнопка S');
        const dl = row.querySelector('a.bt-stems-dl');
        assert(dl && dl.getAttribute('download').endsWith('.wav'), 'WAV-скачивание');
      }
      assert($('btStemsPlay'), 'транспорт плеера есть');
    });

    check('M/S: mute одной дорожки гасит только её, solo — остальные', () => {
      const P = bt.stems.player;
      const drums = P.items.find((i) => i.name === 'drums');
      const bass = P.items.find((i) => i.name === 'bass');
      const drumsRow = doc.querySelector('[data-bt-stem-row="drums"]');
      drumsRow.querySelector('[data-bt-stem-mute]').click();
      assert.strictEqual(bt.stems.itemGain(drums), 0, 'drums заглушены');
      assert.strictEqual(bt.stems.itemGain(bass), 1, 'bass играет');
      assert(drumsRow.classList.contains('is-dim'), 'строка drums затемнена');
      drumsRow.querySelector('[data-bt-stem-mute]').click();
      assert.strictEqual(bt.stems.itemGain(drums), 1, 'drums снова играет');

      const bassRow = doc.querySelector('[data-bt-stem-row="bass"]');
      bassRow.querySelector('[data-bt-stem-solo]').click();
      assert.strictEqual(bt.stems.itemGain(bass), 1, 'solo: bass слышен');
      assert.strictEqual(bt.stems.itemGain(drums), 0, 'solo: drums заглушены');
      bassRow.querySelector('[data-bt-stem-solo]').click();
      assert.strictEqual(bt.stems.itemGain(drums), 1, 'solo снят — все играют');
    });

    check('громкость дорожки: ползунок меняет gain-множитель', () => {
      const P = bt.stems.player;
      const vox = P.items.find((i) => i.name === 'vocals');
      const row = doc.querySelector('[data-bt-stem-row="vocals"]');
      const vol = row.querySelector('[data-bt-stem-vol]');
      vol.value = '1.5';
      vol.dispatchEvent(new w.Event('input', { bubbles: true }));
      assert.strictEqual(vox.volume, 1.5);
      assert.strictEqual(row.querySelector('[data-bt-stem-volval]').textContent, '150%');
      assert.strictEqual(bt.stems.itemGain(vox), 1.5);
    });

    check('играть/пауза/стоп не падают на стабном AudioContext', () => {
      $('btStemsPlay').click();
      assert.strictEqual(bt.stems.player.playing, true, 'старт');
      $('btStemsPlay').click();
      assert.strictEqual(bt.stems.player.playing, false, 'пауза');
      $('btStemsPlay').click();
      assert.strictEqual(bt.stems.player.playing, true, 'продолжение');
      $('btStemsStop').click();
      assert.strictEqual(bt.stems.player.playing, false, 'стоп');
      assert.strictEqual(bt.stems.player.offset, 0, 'стоп сбрасывает позицию');
    });

    check('0.928: замеры времени существуют и сброшены до запуска', () => {
      const tm = bt.stems.getTimings();
      assert(tm && typeof tm === 'object', 'getTimings отдаёт объект');
      assert.strictEqual(tm.sessionMs, null);
      assert.strictEqual(tm.inferMs, null);
      assert.strictEqual(tm.segmentMs, null);
      assert.strictEqual(tm.providerLabel, '');
    });

    check('0.928: sw.js ставит COOP/COEP только на навигации (потоки WASM)', () => {
      const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
      assert(sw.includes("Cross-Origin-Embedder-Policy', 'credentialless'"), 'COEP credentialless');
      assert(sw.includes("Cross-Origin-Opener-Policy', 'same-origin'"), 'COOP same-origin');
      assert(sw.includes("event.request.mode === 'navigate'"), 'только документы, не все запросы');
      assert(sw.includes("const CACHE_NAME = 'struchord-v930'"), 'кэш v930 парой с HTML');
      assert.strictEqual((sw.match(/withIsolationHeaders/g) || []).length >= 2, true, 'хелпер определён и вызван');
    });

    check('0.930: поведение только по возможностям устройства, без привязки к браузеру/железу', () => {
      assert(!html.includes('btStemsIsSafari') && !html.includes('isSafari'), 'Safari-веток нет вообще');
      assert(html.includes('btStemsCanParallel'), 'параллель по deviceMemory');
      assert(html.includes("navigator.deviceMemory >= 4"), 'порог памяти 4 ГБ');
      assert(html.includes('if (useGpu && btStemsCanParallel())'), 'вторая сессия только при запасе памяти');
      assert(html.includes("s.crossOrigin = 'anonymous'"), 'скрипт ORT грузится в CORS-режиме (COEP)');
      assert(html.includes('WebGPU-сессия не создалась'), 'запасной WASM при падении WebGPU-создания');
      assert(html.includes('ort.env.wasm.numThreads = 1'), 'повтор WASM в 1 поток при падении');
      assert(html.includes("btStemsInitWasmModule('https://unpkg.com/onnxruntime-web@1.21.0/dist/ort.wasm.min.mjs', true)"), 'свежий рантайм HT6 всегда в 1 поток');
      assert(html.includes('Math.min(4, Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 2)))'), 'воркеры по числу ядер');
      const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
      assert(sw.includes("const CACHE_NAME = 'struchord-v930'"), 'кэш v930 парой с HTML');
    });

    await sleep(50);
    console.log('done');
  } catch (error) {
    console.error(error.stack || error);
    process.exitCode = 1;
  }
}, 700);
