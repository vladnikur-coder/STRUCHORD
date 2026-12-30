#!/usr/bin/env node
/*
 * b12-views-step2.js — B-12.11 «Виды», шаг 2.
 *
 * Проверяем:
 *  1. Формат (условия владельца): открыть и сохранить 8 песен без
 *     правок — тот же состав ячеек, поля notes нигде нет, повторное
 *     сохранение стабильно.
 *  §§2–5 (правки нот/ритма через экран «Партии»: ввод с курсора,
 *  операции с записанными нотами) удалены в 0.1033 вместе с экраном.
 *  Сама модель записанных нот (accompCellNotes/состав ролла) жива и
 *  покрыта b12-views-step3 (§§1–4) и словарём в b12-views-roundtrip.
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(ROOT, 'STRUCHORD.html'), 'utf8');
const dom = new JSDOM(html, {
  url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true,
  beforeParse(win) {
    // jsdom ограничивает localStorage 5 МБ, а в uploads/ лежит песня на
    // 11 МБ — §1 на ней умирал по квоте (предсуществующе, ещё до 0.1033).
    // Round-trip §1 нужна только парность set/get: хранилище без квоты.
    const store = new Map();
    Object.defineProperty(win, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k) => (store.has(String(k)) ? store.get(String(k)) : null),
        setItem: (k, v) => { store.set(String(k), String(v)); },
        removeItem: (k) => { store.delete(String(k)); },
        clear: () => { store.clear(); },
        key: (i) => (Array.from(store.keys())[i] ?? null),
        get length() { return store.size; },
      },
    });
    win.requestAnimationFrame = (cb) => setTimeout(cb, 0);
    win.cancelAnimationFrame = (id) => clearTimeout(id);
    win.HTMLCanvasElement.prototype.getContext = () => ({
      font: '', measureText: () => ({ width: 10 }), clearRect() {}, beginPath() {}, arc() {},
      fill() {}, stroke() {}, moveTo() {}, lineTo() {}, closePath() {}, save() {}, restore() {},
      translate() {}, rotate() {}, fillText() {}, strokeText() {}, setTransform() {}, scale() {},
      createLinearGradient: () => ({ addColorStop() {} }),
    });
  },
});
const w = dom.window;
w.AudioContext = w.webkitAudioContext = function () {
  return { currentTime: 0, state: 'running', resume() {}, sampleRate: 44100,
    destination: {}, createGain: () => ({ gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} }),
    createBiquadFilter: () => ({ type: '', frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, Q: { value: 0 }, connect() {}, disconnect() {} }),
    createBufferSource: () => ({ buffer: null, connect() {}, start() {}, stop() {}, playbackRate: { value: 1 } }),
    createDynamicsCompressor: () => ({ threshold: { value: 0 }, connect() {}, disconnect() {} }),
    createConvolver: () => ({ buffer: null, connect() {}, disconnect() {} }),
    createDelay: () => ({ delayTime: { value: 0 }, connect() {}, disconnect() {} }),
    createStereoPanner: () => ({ pan: { value: 0 }, connect() {}, disconnect() {} }),
    createAnalyser: () => ({ fftSize: 2048, getFloatTimeDomainData() {}, connect() {}, disconnect() {} }),
    decodeAudioData: async () => ({}),
    createBuffer: (c, len) => ({ getChannelData: () => new Float32Array(len), duration: len / 44100 }) };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0;
let fail = 0;
function check(name, cond, details) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fail++; console.error('FAIL ' + name + (details ? ' — ' + details : '')); }
}

const inventory = (songObj) => {
  const out = [];
  (songObj.sections || []).forEach((sec) => (sec.squares || []).forEach((sq) => (sq.events || []).forEach((e) => {
    out.push([e.chord || '', e.span || 1, e.fingering || ''].join('|'));
  })));
  return out.join(';');
};
const savedSong = () => { w.saveCurrentSong(); const lib = JSON.parse(w.localStorage.getItem('struchord_songs')); return lib[lib.length - 1]; };
const hasNotesField = (songObj) => (songObj.sections || []).some((sec) => (sec.squares || []).some((sq) =>
  (sq.events || []).some((e) => Array.isArray(e.notes) && e.notes.length)));

w.addEventListener('load', async () => {
  const uploads = path.join(ROOT, 'uploads');
  if (!fs.existsSync(uploads) || !fs.statSync(uploads).isDirectory()) {
    // Не бросаем голый throw внутри JSDOM 'load': он уходит в jsdomError, а процесс выходит с кодом 0.
    console.error('FAIL: обязательная папка uploads/ из Git не найдена: ' + uploads);
    process.exit(1);
  }
  const files = fs.readdirSync(uploads).filter((f) => /\.struchord.*\.json$|\.struchord$/.test(f));
  if (!files.length || !fs.existsSync(path.join(uploads, 'Police - Every breath you take.struchord-2.json'))) {
    console.error('FAIL: в uploads/ из Git нет набора песен или Police - Every breath you take.struchord-2.json');
    process.exit(1);
  }

  // ---------- 1. Формат: открыть-сохранить без правок ----------
  for (const file of files) {
    const parsed = JSON.parse(fs.readFileSync(path.join(uploads, file), 'utf8'));
    const src = Array.isArray(parsed) ? parsed[0] : parsed;
    w.localStorage.setItem('struchord_songs', JSON.stringify([src]));
    w.loadSong(0);
    w.eval('render()');
    const saved1 = savedSong();
    const inv1 = inventory(saved1);
    check(file + ': состав ячеек после открытия тот же', inv1 === inventory(src), inv1.slice(0, 80));
    check(file + ': поля notes нет', !hasNotesField(saved1));
    w.localStorage.setItem('struchord_songs', JSON.stringify([saved1]));
    w.loadSong(0);
    const saved2 = savedSong();
    const stripDate = (o) => { const c = JSON.parse(JSON.stringify(o)); delete c.date; return JSON.stringify(c); };
    check(file + ': повторное сохранение стабильно (кроме метки даты)', stripDate(saved1) === stripDate(saved2));
  }

  // §§2–5 удалены в 0.1033 вместе с экраном «Партий» (см. шапку файла).

  console.log('\nИТОГО: ' + pass + ' ok, ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
});
