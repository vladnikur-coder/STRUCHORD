#!/usr/bin/env node
// 0.1029 (OfflineAudioContext): кривая гашения не должна поднимать
// громкость гаснущей ноты до гашения.
// Сценарий: щипок в 0.1 c (длинный звон), повторный щипок той же струны
// в 0.6 c — гашение старого голоса заказывается сразу при постановке
// (за 0,5 с до щипка), как в живом планировщике с lookahead.
// До момента гашения (окно 0.30–0.55 c) громкость обязана совпадать с
// контролем без повторного щипка: с багом cancel+setValueAtTime она
// висела на пике после атаки и была заметно выше. Второй сценарий —
// та же схема в релизе pluckString (releaseAt).
const assert = require('assert/strict');
const { chromeOptions } = require('./helpers/chrome-options');
const puppeteer = require('puppeteer-core');
let chromium = null;
try { chromium = require('@sparticuz/chromium').default; } catch (e) {}

let checks = 0;
const check = (name, cond) => { assert.equal(cond, true, name); checks++; console.log('ok  ', name); };

const SCENARIO = `
  (async () => {
    const SR = 44100;
    const resetGlobals = () => {
      guitarMasterGain = null; guitarMasterPanner = null; masterFilters = [];
      mixerChannels.clear();
      guitarDryBus = null; guitarWetBus = null; guitarBodyConvolver = null;
      try { if (typeof b39TrackBusWetSend !== 'undefined') b39TrackBusWetSend.clear(); } catch (e) {}
      ringingVoices.length = 0;
    };
    const rms = (ch, a, b) => {
      let s = 0, n = 0;
      for (let i = Math.floor(a * SR); i < Math.floor(b * SR); i++) { s += ch[i] * ch[i]; n++; }
      return n ? Math.sqrt(s / n) : 0;
    };
    const base = { freq: 196.0, duration: 2.0, gain: 0.24, brightness: 0.7, pan: 0, instrument: 'guitar', stringKey: 'guitar:3' };
    async function render(setup) {
      resetGlobals();
      const ctx = new OfflineAudioContext(2, SR * 2, SR);
      setup(ctx);
      const buf = await ctx.startRendering();
      return buf.getChannelData(0);
    }
    // Контроль: один щипок. Вариант: повторный щипок той же струны в 0.6 c
    // (внутри pluckString заказывает гашение старого голоса в 0.6 c).
    const control = await render((ctx) => pluckString(ctx, { ...base, startTime: 0.1 }));
    const repl = await render((ctx) => {
      pluckString(ctx, { ...base, startTime: 0.1 });
      pluckString(ctx, { ...base, startTime: 0.6 });
    });
    const ratioRepl = rms(repl, 0.30, 0.55) / Math.max(1e-9, rms(control, 0.30, 0.55));
    // Релиз: нота с releaseAt=0.9 против контроля без релиза; окно до релиза.
    const relControl = await render((ctx) => pluckString(ctx, { ...base, startTime: 0.1 }));
    const rel = await render((ctx) => pluckString(ctx, { ...base, startTime: 0.1, releaseAt: 0.9, releaseTime: 0.03 }));
    const ratioRel = rms(rel, 0.30, 0.80) / Math.max(1e-9, rms(relControl, 0.30, 0.80));
    return { ratioRepl, ratioRel };
  })()
`;

(async () => {
  if (chromium && chromium.setGraphicsMode) chromium.setGraphicsMode = false;
  const opts = await chromeOptions({ args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
  const browser = await puppeteer.launch(opts);
  try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(require('url').pathToFileURL(require('path').join(__dirname, '../../STRUCHORD.html')).href, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => typeof pluckString === 'function' && typeof ensureGuitarBus === 'function', { timeout: 30000 });
  const res = await page.evaluate((code) => eval(code), SCENARIO);
  assert.equal(errors.length, 0, 'page errors: ' + errors.join('; '));
  console.log('ratio before re-pluck (damp):', res.ratioRepl.toFixed(3));
  console.log('ratio before releaseAt:', res.ratioRel.toFixed(3));
  check('damp orders 0.5s ahead: level before re-pluck matches control (no peak-hold swell)',
    res.ratioRepl > 0.95 && res.ratioRepl < 1.05);
  check('release: level before releaseAt matches control (no peak-hold swell)',
    res.ratioRel > 0.95 && res.ratioRel < 1.05);
  console.log(checks + ' PASS / 0 FAIL');
  } finally {
    await browser.close().catch(() => {});
  }
})().catch((e) => { console.error(e.stack || e); process.exitCode = 1; });
