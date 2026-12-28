#!/usr/bin/env node
'use strict';

// B-135 · 0.926: процент темпа у BPM — сессионный множитель поверх базы.
// Кнопка «100%» рядом с полем BPM (пресеты + свой ввод, колесо ±1%);
// поле BPM всегда показывает базу, процент в песню не пишется;
// getEffectiveBpm умножается, сетка записи и экспорт/GP остаются в базе;
// плейбек при %≠100 — элемент с preservesPitch (playbackRate = фактор).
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
      const canvas = this;
      return {
        font: '', measureText: (t) => ({ width: String(t || '').length * 8 }),
        clearRect() { if (canvas.id === 'btWaveCanvas') { win.__btWaveXs = []; win.__btWaveHeights = []; win.__btWaveBars = []; } },
        fillRect(x, y, width, height) { if (canvas.id === 'btWaveCanvas') { (win.__btWaveHeights ||= []).push(height); (win.__btWaveBars ||= []).push({ x, height }); } },
        beginPath() {}, moveTo(x, y) { if (canvas.id === 'btWaveCanvas') { (win.__btWaveXs ||= []).push(x); } },
        lineTo() {}, stroke() {}, arc() {}, fill() {}, closePath() {}, save() {}, restore() {},
        translate() {}, rotate() {}, fillText() {}, strokeText() {}, setTransform() {}, scale() {},
        createLinearGradient: () => ({ addColorStop() {} }),
      };
    };
    win.__audioInstances = [];
    win.Audio = function () { this.paused = true; this.currentTime = 0; this.volume = 1; this.playbackRate = 1; this.addEventListener = () => {}; this.setAttribute = () => {}; this.load = () => {}; this.pause = () => { this.paused = true; }; this.play = () => { this.paused = false; return Promise.resolve(); }; win.__audioInstances.push(this); };
    win.Blob = Blob;
    win.URL.createObjectURL = () => 'blob:b135-test';
    win.URL.revokeObjectURL = () => {};
    win.HTMLAnchorElement.prototype.click = function () {};
    win.AudioContext = win.webkitAudioContext = function () { this.currentTime = 10; this.outputLatency = 0.1; this.baseLatency = 0.02; this.state = 'running'; this.close = () => Promise.resolve(); };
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
    assert(bt, 'backing module registered');
    const btn = w.document.getElementById('tempoPercentBtn');
    const menu = w.document.getElementById('tempoPercentMenu');
    const bpmInput = w.document.getElementById('bpmInput');
    const state = { currentSectionIndex: 0, currentSquareIndex: 0, currentEventIndex: 0, _sectionRepeatCount: {}, _squareRepeatCount: {} };

    check('кнопка процента стоит между полем BPM и кнопкой «Лента» (по умолчанию 100%)', () => {
      assert(btn, 'кнопка есть');
      assert.strictEqual(btn.textContent.trim(), '100%');
      const kids = Array.from(bpmInput.parentElement.children);
      const iBpm = kids.indexOf(bpmInput), iBtn = kids.indexOf(btn.closest('.tempo-percent-wrap'));
      const iMode = kids.indexOf(w.document.getElementById('btnModeToggle'));
      assert(iBpm >= 0 && iBtn > iBpm && (iMode < 0 || iBtn < iMode), `порядок в транспорте: bpm=${iBpm} btn=${iBtn} mode=${iMode}`);
    });

    check('на 100% эффективный BPM равен базе, поле не тронуто', () => {
      assert.strictEqual(w.eval('tempoPercent'), 100);
      assert.strictEqual(w.eval('getEffectiveBpm(null)'), 120);
      assert.strictEqual(bpmInput.value, '120');
    });

    w.eval('setTempoPercent(80)');
    check('80%: поле показывает базу 120, эффективно 96; кнопка подсвечена с подсказкой', () => {
      assert.strictEqual(w.eval('tempoPercent'), 80);
      assert.strictEqual(bpmInput.value, '120', 'база в поле не меняется');
      assert.strictEqual(w.eval('getEffectiveBpm(null)'), 96);
      assert.strictEqual(w.eval('getEffectiveBpm({bpm:100})'), 80, 'секционный BPM тоже ×%');
      assert.strictEqual(btn.textContent.trim(), '80%');
      assert(btn.classList.contains('is-active'), 'кнопка подсвечена при %≠100');
      assert(btn.title.includes('96'), 'подсказка показывает эффективный темп: ' + btn.title);
    });

    w.eval('setTempoPercent(999)');
    assert.strictEqual(w.eval('tempoPercent'), 150, 'кламп сверху 150');
    assert.strictEqual(w.eval('getEffectiveBpm(null)'), 180);
    w.eval('setTempoPercent(1)');
    assert.strictEqual(w.eval('tempoPercent'), 50, 'кламп снизу 50');
    assert.strictEqual(w.eval('getEffectiveBpm(null)'), 60);

    btn.click();
    check('клик по кнопке открывает меню пресетов', () => {
      assert.strictEqual(menu.hidden, false);
      assert(menu.querySelector('[data-percent="75"]'), 'пресет 75% есть');
    });
    menu.querySelector('[data-percent="75"]').click();
    check('пресет 75%: процент применён, меню закрыто', () => {
      assert.strictEqual(w.eval('tempoPercent'), 75);
      assert.strictEqual(menu.hidden, true);
    });

    btn.click();
    const custom = w.document.getElementById('tempoPercentCustom');
    custom.value = '85';
    custom.dispatchEvent(new w.Event('change', { bubbles: true }));
    check('свой ввод 85% применяется', () => {
      assert.strictEqual(w.eval('tempoPercent'), 85);
      assert.strictEqual(menu.hidden, true);
    });

    const before = w.eval('tempoPercent');
    btn.dispatchEvent(new w.WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true }));
    check('колесо вверх по кнопке: +1%', () => {
      assert.strictEqual(w.eval('tempoPercent'), before + 1);
    });
    await sleep(350); // отложенная тяжёлая часть колеса не должна падать

    w.eval('resetTempoPercent()');
    check('resetTempoPercent: снова 100%, без подсветки', () => {
      assert.strictEqual(w.eval('tempoPercent'), 100);
      assert.strictEqual(btn.textContent.trim(), '100%');
      assert(!btn.classList.contains('is-active'));
    });

    // --- плейбек с точками: множитель только в планировании, не в сетке/экспорте ---
    w.eval(`
      globalTimeSig = '4/4';
      sections = [{ id: 1, type: 'Verse', repeat: 1, timeSig: '4/4', squares: [
        { id: 1, repeat: 1, events: [{ chord: 'C', span: 4 }] },
        { id: 2, repeat: 1, events: [{ chord: 'G', span: 4 }] },
      ] }];
    `);
    await bt.importEmbedded({ backingTrack: { id: 'b135-audio', name: 'test.wav', type: 'audio/wav', size: 4, points: [], embedded: w.btoa('RIFF') } });
    await bt.loadSong({ backingTrack: {
      id: 'b135-audio', name: 'test.wav', type: 'audio/wav', size: 512,
      duration: 8, volume: 80, mute: false, solo: true,
      points: [{ bar: 0, time: 0 }, { bar: 4, time: 12 }],
    } });

    check('100%: точки дают 80 BPM и длительность 3 с (как до B-135)', () => {
      const r = bt.resolveScheduledEvent(null, 0, 0, 0, 0, 0, 10, 4, '4/4', 120);
      assert.strictEqual(Math.round(r.bpm), 80);
      assert(Math.abs(r.dur - 3) < 0.001, String(r.dur));
      assert.strictEqual(Math.round(bt.getBpmForBar(0)), 80);
      assert.strictEqual(Math.round(bt.getCountInBpm(state)), 80);
      assert.strictEqual(bt.tempoFactor(), 1);
    });

    w.eval('setTempoPercent(80)');
    check('80%: длительность ÷0.8, BPM ×0.8; экспортный темп такта остаётся базовым', () => {
      const r = bt.resolveScheduledEvent(null, 0, 0, 0, 0, 0, 10, 4, '4/4', 120);
      assert.strictEqual(Math.round(r.bpm), 64);
      assert(Math.abs(r.dur - 3.75) < 0.001, String(r.dur));
      assert.strictEqual(Math.round(bt.getBpmForBar(0)), 80, 'GP-экспорт: темп по тактам в базе, процент туда не течёт');
      assert.strictEqual(Math.round(bt.getCountInBpm(state)), 64, 'отсчёт — в эффективном темпе');
      assert(Math.abs(bt.tempoFactor() - 0.8) < 1e-9);
    });

    const fakeCtx = { currentTime: 10 };
    bt.preparePlaybackStart(fakeCtx, state, 20, 20, false);
    check('при 80% плейбек уходит в элементный путь со скоростью 0.8 (высота сохраняется)', () => {
      const el = w.__audioInstances[w.__audioInstances.length - 1];
      assert(el, 'элемент audio создан');
      assert(Math.abs(el.playbackRate - 0.8) < 1e-9, 'playbackRate=' + el.playbackRate);
      assert.strictEqual(bt.getSyncTimingDiagnostics().path, 'element');
    });

    w.eval('playbackState.isPlaying = true');
    w.eval('setTempoPercent(75)');
    check('во время игры смена % на лету меняет скорость элемента (75%)', () => {
      const el = w.__audioInstances[w.__audioInstances.length - 1];
      assert(Math.abs(el.playbackRate - 0.75) < 1e-9, 'playbackRate=' + el.playbackRate);
    });
    w.eval('playbackState.isPlaying = false');
    w.eval('setTempoPercent(100)');
    check('возврат на 100%: фактор 1, длительности как прежде', () => {
      assert.strictEqual(bt.tempoFactor(), 1);
      const r = bt.resolveScheduledEvent(null, 0, 0, 0, 0, 0, 10, 4, '4/4', 120);
      assert.strictEqual(Math.round(r.bpm), 80);
      assert(Math.abs(r.dur - 3) < 0.001, String(r.dur));
    });

    console.log('\nB-135 checks completed.');
  } catch (error) {
    console.error('FAIL сценарий B-135\n' + (error.stack || error));
    process.exitCode = 1;
  }
  try { w.close(); } catch (_) {}
  process.exit(process.exitCode || 0);
}, 400);
