#!/usr/bin/env node
'use strict';

// Natural-end regression for the real transport. The song is deliberately
// short: the scheduler must not confuse "there is no next event" with
// "the last event has already finished sounding".
const path = require('path');
const puppeteer = require('puppeteer');
const { chromeOptions } = require('./helpers/chrome-options');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = path.join(ROOT, 'STRUCHORD.html');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const checks = [];
function check(name, pass, detail = '') {
  checks.push({ name, pass: !!pass, detail });
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

function song() {
  const event = (chord) => ({ chord, span: 2, timeSig: null, strumPattern: null });
  return {
    schemaVersion: 1,
    name: 'Natural end regression',
    bpm: 120,
    globalKey: 'C',
    keyMode: 'manual',
    globalTimeSig: '4/4',
    notes: '',
    sections: [{
      id: 1, type: 'Custom', customName: 'End', key: null, shift: null,
      timeSig: null, bpm: null, repeat: 1, strumPattern: null,
      squares: [{
        id: 2, repeat: 1, customBeats: null, strumPattern: null,
        events: [event('C'), event('G')],
      }],
    }],
    nextId: 3,
    userFingerings: [],
    preferredFingerings: [],
  };
}

(async () => {
  const browser = await puppeteer.launch(await chromeOptions({
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
  }));
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 800 });
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.goto(`file://${HTML}`, { waitUntil: 'networkidle0' });
    await page.evaluate((text) => {
      window.importSong(new File([new Blob([text])], 'natural-end.json'));
    }, JSON.stringify(song()));
    await wait(400);
    if (await page.$('.legacy-metadata-overlay')) {
      await page.click('#legacyMetadataConfirm');
      await wait(150);
    }

    const setup = await page.evaluate(() => {
      window.__naturalEnd = { scheduled: [], stops: [] };
      const originalPlay = window.playChordScheduled;
      window.playChordScheduled = function (chord, start, duration, posCtx) {
        const ctx = getAudioContext();
        window.__naturalEnd.scheduled.push({
          chord, start, duration, now: ctx && ctx.currentTime,
          eventIndex: posCtx && posCtx.eventIndex,
        });
        return originalPlay.apply(this, arguments);
      };
      const originalStop = window.stopPlayback;
      window.stopPlayback = function (...args) {
        const ctx = getAudioContext();
        window.__naturalEnd.stops.push({
          now: ctx && ctx.currentTime,
          nextEventTime,
          playing: playbackState.isPlaying,
          soundingEvent: playbackState.soundingCell && playbackState.soundingCell.eventIndex,
          active: !!document.querySelector('.chord-wrapper.playback-active'),
        });
        return originalStop.apply(this, args);
      };
      return {
        sections: sections.length,
        events: sections[0] && sections[0].squares[0].events.length,
        tracks: window.StruChordTracks && window.StruChordTracks.state().tracks.map((track) => track.instrument),
      };
    });
    check('short two-event fixture is imported', setup.sections === 1 && setup.events === 2, JSON.stringify(setup));

    await page.click('#btnPlay');
    await page.waitForFunction(() => window.__naturalEnd.stops.length > 0, { timeout: 7000 });
    await wait(100);
    const result = await page.evaluate(() => ({
      scheduled: window.__naturalEnd.scheduled,
      stops: window.__naturalEnd.stops,
      finalPlaying: playbackState.isPlaying,
      finalActive: !!document.querySelector('.chord-wrapper.playback-active'),
    }));
    const last = result.scheduled[result.scheduled.length - 1];
    const stop = result.stops[result.stops.length - 1];
    const expectedEnd = last ? last.start + last.duration : null;
    check('both events, including the final one, reach the sound scheduler',
      result.scheduled.length === 2 && last && last.chord === 'G', JSON.stringify(result.scheduled));
    check('transport stays alive until the final event duration ends',
      !!stop && !!last && stop.now >= expectedEnd - 0.08 && stop.now <= expectedEnd + 0.5,
      JSON.stringify({ expectedEnd, stop, last }));
    check('the final cell is the one being played when playback ends',
      !!stop && stop.soundingEvent === 1 && stop.playing && stop.active,
      JSON.stringify(stop));
    check('natural completion resets the transport and highlight',
      !result.finalPlaying && !result.finalActive,
      JSON.stringify({ playing: result.finalPlaying, active: result.finalActive }));
    check('no uncaught browser JavaScript errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  } finally {
    await browser.close();
  }
  const failed = checks.filter((result) => !result.pass);
  console.log(`\nNatural playback end checks: ${checks.length - failed.length}/${checks.length} passed`);
  process.exitCode = failed.length ? 1 : 0;
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
