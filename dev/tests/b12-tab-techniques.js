#!/usr/bin/env node
// Модель, реальный GP5/GPX и MIDI. Без снимков состояния в Git.
const fs = require('fs'),
  path = require('path'),
  assert = require('assert/strict');
const { JSDOM, VirtualConsole } = require('jsdom');
const { readScore, gpifZip } = require('./helpers/export-oracle');
const codec = require('../gpx-bcfz-runtime');
const dom = new JSDOM(fs.readFileSync(path.join(__dirname, '../../STRUCHORD.html'), 'utf8'), {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'https://localhost/',
  virtualConsole: new VirtualConsole(),
  beforeParse(w) {
    w.TextEncoder = TextEncoder;
    w.TextDecoder = TextDecoder;
    w.HTMLCanvasElement.prototype.getContext = () =>
      new Proxy({ measureText: () => ({ width: 10 }) }, { get: (o, k) => o[k] || (() => {}) });
    w.URL.createObjectURL = () => '';
    w.HTMLAnchorElement.prototype.click = () => {};
  },
});
const w = dom.window,
  plain = (v) => JSON.parse(JSON.stringify(v));
let checks = 0;
function check(label, actual, expected) {
  assert.deepEqual(plain(actual), expected, label);
  checks++;
}
function note(start, fret = 3, flags = {}) {
  return { start, dur: 1, string: 0, fret, ...flags };
}
function run(code, arg) {
  w.__tech = arg;
  return w.eval(code);
}
function fixture(notes, beats = 4) {
  run(
    `startNewSongFromHome();addSection('Verse');sections[0].squares=[];addTabInsert(sections[0].id);tabInsertEditorState.fresh=false;tabInsertEditorState.overlay.querySelector('[data-tab-cancel]').click();sections[0].squares[0].notes=__tech.notes;sections[0].squares[0].beats=__tech.beats;`,
    { notes, beats },
  );
}
function gpNotes(bytes, format) {
  let score;
  if (format === 'GPX') {
    const f = codec.readContainer(Uint8Array.from(bytes)).entries.find((f) => f.name === 'score.gpif');
    score = readScore(gpifZip(new TextDecoder().decode(f.data || f.bytes)));
  } else score = readScore(bytes);
  return score.tracks.flatMap((t) =>
    t.staves.flatMap((s) => s.bars.flatMap((b) => b.voices.flatMap((v) => v.beats.flatMap((b) => b.notes)))),
  );
}
(async () => {
  try {
    await new Promise((r) => setTimeout(r, 100));
    check(
      'strict fields',
      run(`tabTechClean(__tech)`, {
        pm: 'yes',
        ghost: 1,
        legato: [],
        accent: 7,
        slide: 'evil',
        vibrato: true,
        harm: { type: 'evil' },
        bend: {
          type: 'bend',
          points: [
            [0, NaN],
            [1, 2],
          ],
        },
      }),
      {},
    );
    check(
      'pause cannot carry effects',
      run('tabTechClean(__tech)', { pause: true, pm: true, legato: true }),
      {},
    );
    check(
      'bad shape bend',
      run('tabTechClean(__tech)', {
        bend: {
          type: 'bend',
          points: [
            [0, -1],
            [1, 2],
          ],
        },
      }),
      {},
    );
    check(
      'no links across pause',
      run(`tabInsertCleanNotes(__tech,4,'4/4')`, [
        note(0),
        { start: 1, pause: true, dur: 1 },
        note(2, 3, { tie: true }),
      ]),
      [note(0), { start: 1, pause: true, dur: 1 }, note(2)],
    );
    check(
      'no tie across rest gap',
      run(`tabInsertCleanNotes(__tech,4,'4/4')`, [note(0), note(2, 3, { tie: true })]),
      [note(0), note(2)],
    );
    check(
      'no H/P between same fret',
      run(`tabTechEdges(__tech).length`, [note(0, 3, { legato: true }), note(1)]),
      0,
    );
    check(
      'no tie between different harmonic pitches',
      run(`tabInsertCleanNotes(__tech,4,'4/4')`, [
        note(0, 12, { harm: { type: 'natural' } }),
        note(1, 12, { tie: true }),
      ]),
      [note(0, 12, { harm: { type: 'natural' } }), note(1, 12)],
    );
    check(
      'dead cannot carry pitched effects',
      run('tabTechClean(__tech)', {
        dead: true,
        tie: true,
        legato: true,
        slide: 'legato',
        harm: { type: 'natural' },
        bend: {
          type: 'bend',
          points: [
            [0, 0],
            [1, 2],
          ],
        },
      }),
      { dead: true },
    );
    check(
      'prebend-release retains initial bend',
      run('tabTechClean(__tech)', {
        bend: {
          type: 'prebend-release',
          points: [
            [0, 2],
            [1, 0],
          ],
        },
      }),
      {
        bend: {
          type: 'prebend-release',
          points: [
            [0, 2],
            [1, 0],
          ],
        },
      },
    );
    check(
      'bend-release shape retained',
      run('tabTechClean(__tech)', {
        bend: {
          type: 'bend-release',
          points: [
            [0, 0],
            [0.4, 2],
            [0.7, 2],
            [1, 0],
          ],
        },
      }),
      {
        bend: {
          type: 'bend-release',
          points: [
            [0, 0],
            [0.4, 2],
            [0.7, 2],
            [1, 0],
          ],
        },
      },
    );
    for (const [slide, inType, outType] of [
      ['legato', 0, 2],
      ['shift', 0, 1],
      ['in-below', 1, 0],
      ['in-above', 2, 0],
      ['out-down', 0, 4],
      ['out-up', 0, 3],
    ]) {
      fixture(
        ['legato', 'shift'].includes(slide)
          ? [note(0, 3, { slide }), note(1, 7)]
          : [note(0), note(1, 7, { slide })],
      );
      for (const format of ['GP5', 'GPX']) {
        const result = run(format === 'GP5' ? 'gpExportBytesGP5()' : 'gpExportBytes()');
        const ns = gpNotes(result.bytes, format),
          link = ['legato', 'shift'].includes(slide);
        check(format + ' ' + slide + ' input', ns[1].slideInType, inType);
        check(format + ' ' + slide + ' output', ns[link ? 0 : 1].slideOutType, outType);
        check(
          format + ' ' + slide + ' no unsupported slide loss',
          result.report.losses.some((l) => /slide.*не кодируется/.test(l.label)),
          false,
        );
      }
    }
    for (const [type, points] of [
      [
        'bend',
        [
          [0, 0],
          [1, 2],
        ],
      ],
      [
        'bend-release',
        [
          [0, 0],
          [0.4, 2],
          [0.7, 2],
          [1, 0],
        ],
      ],
      [
        'release',
        [
          [0, 2],
          [1, 0],
        ],
      ],
      [
        'prebend',
        [
          [0, 2],
          [1, 2],
        ],
      ],
      [
        'prebend-release',
        [
          [0, 2],
          [1, 0],
        ],
      ],
    ]) {
      fixture([note(0, 7, { bend: { type, points } })]);
      for (const format of ['GP5', 'GPX']) {
        const r = run(format === 'GP5' ? 'gpExportBytesGP5()' : 'gpExportBytes()'),
          ns = gpNotes(r.bytes, format);
        check(
          format + ' ' + type + ' endpoints',
          ns[0].bendPoints.map((p) => [p.offset, p.value]).filter((_, i, a) => i === 0 || i === a.length - 1),
          [
            [0, points[0][1] * 2],
            [60, points.at(-1)[1] * 2],
          ],
        );
      }
    }
    fixture([note(0, 3, { slur: true }), note(1, 7)]);
    for (const format of ['GP5', 'GPX']) {
      const r = run(format === 'GP5' ? 'gpExportBytesGP5()' : 'gpExportBytes()'),
        ns = gpNotes(r.bytes, format);
      if (format === 'GPX') check('GPX separate phrasing', ns[0].beat.isLegatoOrigin, true);
      else
        check(
          'GP5 honest separate phrasing limitation',
          r.report.losses.some((l) => /фразировочная/.test(l.label)),
          true,
        );
      check(format + ' phrase not hammer', ns[0].isHammerPullOrigin, false);
      check(format + ' phrase not tie', ns[1].isTieDestination, false);
    }
    fixture([note(0, 3, { legato: true })]);
    check(
      'unfinished source link export warning',
      run('gpExportBytes().report.losses.some(l=>/незавершённая связь/.test(l.label))'),
      true,
    );
    fixture([note(0, 12, { harm: { type: 'natural' } })]);
    for (const f of ['GP5', 'GPX']) {
      const r = run(f === 'GP5' ? 'gpExportBytesGP5()' : 'gpExportBytes()');
      check(f + ' NH', gpNotes(r.bytes, f)[0].harmonicType, 1);
    }
    // Все целочисленные узлы: настоящий звук и три независимых чтения файлов.
    for (const [fret, semitones] of [
      [2, 36],
      [3, 31],
      [4, 28],
      [5, 24],
      [7, 19],
      [8, 36],
      [9, 28],
      [10, 34],
      [12, 12],
      [14, 34],
      [15, 34],
      [16, 28],
      [17, 36],
      [19, 19],
      [21, 36],
      [22, 36],
      [24, 24],
    ]) {
      fixture([note(0, fret, { harm: { type: 'natural' } })]);
      for (const format of ['GP5', 'GPX']) {
        const result = run(format === 'GP5' ? 'gpExportBytesGP5()' : 'gpExportBytes()');
        check(
          format + ' NH pitch at fret ' + fret,
          gpNotes(result.bytes, format)[0].realValue,
          40 + semitones,
        );
      }
      const midi = require('midi-file').parseMidi(Uint8Array.from(run('midiExportBytes().bytes')));
      check(
        'MIDI NH pitch at fret ' + fret,
        midi.tracks.flat().find((e) => e.type === 'noteOn' && e.velocity > 0).noteNumber,
        40 + semitones,
      );
      check(
        'audio NH pitch at fret ' + fret,
        run(`(() => {
        const event = tabTechPerformance(sections[0].squares[0].notes, 4)[0];
        const options = tabTechSoundOptions(event, .5, [noteToFrequency('E2')], 0, 'guitar');
        return Math.round(69 + 12 * Math.log2(options.freq / 440));
      })()`),
        40 + semitones,
      );
    }
    fixture([note(0, 11)]);
    run(`(() => {
      openTabInsertEditor(sections[0].id, sections[0].squares[0].id);
      tabGpImport(tabInsertEditorState);
      renderTabInsertEditor(tabInsertEditorState);
    })()`);
    check(
      'unsupported NH node is rejected',
      run("tabTechApply(tabInsertEditorState, 'harm', {type:'natural'})"),
      false,
    );
    run(`(() => {
      const n = tabInsertEditorState.gpBars[0][0].notes[0];
      n.harm = {type:'natural'};
      tabGpSync(tabInsertEditorState);
    })()`);
    check(
      'invalid NH draft blocks Apply',
      run(`!tabGpValidate(tabInsertEditorState)
      && tabInsertEditorState.overlay.querySelector('[data-tab-apply]').disabled`),
      true,
    );
    check('invalid NH is preserved in draft', run('tabInsertEditorState.draft.notes[0].harm'), {
      type: 'natural',
    });
    check(
      'invalid NH reason is visible',
      run(`!tabInsertEditorState.overlay.querySelector('[data-tab-gp-error]').hidden
      && /флажолет/.test(tabInsertEditorState.overlay.querySelector('[data-tab-gp-error]').textContent)`),
      true,
    );
    check(
      'invalid NH is not falsely sounded',
      run(`tabTechSoundOptions(
      tabTechPerformance(tabInsertEditorState.draft.notes,4)[0], .5, [noteToFrequency('E2')], 0, 'guitar')`),
      null,
    );
    run("tabInsertEditorState.overlay.querySelector('[data-tab-cancel]').click(); tabInsertEditorState?.overlay.querySelector('[data-tab-confirm-leave]')?.click()");
    fixture([note(0, 11, { harm: { type: 'natural' } })]);
    check(
      'invalid saved NH has an export warning',
      run('gpExportBytes().report.losses.some(l=>/флажолет.*не экспортирована/.test(l.label))'),
      true,
    );
    check(
      'AH physical validation follows capo and fret',
      run("!!tabTechIssue({string:0,fret:12,harm:{type:'artificial',note:'E4'}}, ['E2'], 12)"),
      true,
    );
    fixture([note(0, 12, { harm: { type: 'artificial', note: 'E4' } })]);
    for (const f of ['GP5', 'GPX']) {
      const r = run(f === 'GP5' ? 'gpExportBytesGP5()' : 'gpExportBytes()');
      check(f + ' artificial harmonic actual pitch', gpNotes(r.bytes, f)[0].realValue, 64);
    }
    for (const [target, pitch] of [
      ['E4', 64],
      ['B4', 71],
      ['E5', 76],
      ['G#5', 80],
      ['B5', 83],
      ['D6', 86],
      ['E6', 88],
    ]) {
      fixture([note(0, 12, { harm: { type: 'artificial', note: target } })]);
      for (const format of ['GP5', 'GPX']) {
        const result = run(format === 'GP5' ? 'gpExportBytesGP5()' : 'gpExportBytes()');
        check(format + ' AH actual pitch ' + target, gpNotes(result.bytes, format)[0].realValue, pitch);
      }
      const midi = require('midi-file').parseMidi(Uint8Array.from(run('midiExportBytes().bytes')));
      check(
        'MIDI AH actual pitch ' + target,
        midi.tracks.flat().find((e) => e.type === 'noteOn' && e.velocity > 0).noteNumber,
        pitch,
      );
      check(
        'audio AH actual pitch ' + target,
        run(`(() => {
        const event=tabTechPerformance(sections[0].squares[0].notes,4)[0];
        const options=tabTechSoundOptions(event,.5,[noteToFrequency('E2')],0,'guitar');
        return Math.round(69+12*Math.log2(options.freq/440));
      })()`),
        pitch,
      );
    }
    fixture([note(0, 12, { harm: { type: 'artificial', note: 'F4' } })]);
    check(
      'GP5 unsupported AH interval explicit',
      run('gpExportBytesGP5().report.losses.some(l=>/искусственный флажолет.*октавным/.test(l.label))'),
      true,
    );
    check(
      'unsupported AH display warning',
      run('tabTechLabel(sections[0].squares[0].notes[0]).includes("SVG / GP5 / GPIF")'),
      true,
    );
    check(
      'GPX unsupported AH interval explicit',
      run('gpExportBytes().report.losses.some(l=>/искусственный флажолет/.test(l.label))'),
      true,
    );
    fixture([
      note(0, 5, {
        bend: {
          type: 'bend',
          points: [
            [0, 0],
            [0.2, 1],
            [0.4, 2],
            [0.8, 1],
            [1, 0],
          ],
        },
      }),
    ]);
    check(
      'GPX complex curve approximation explicit',
      run('gpExportBytes().report.losses.some(l=>/сложная кривая/.test(l.label))'),
      true,
    );
    const flags = {
      pm: true,
      ghost: true,
      staccato: true,
      accent: 2,
      vibrato: 'wide',
      letRing: true,
    };
    fixture([note(0, 12, flags), note(1, 12, { tie: true, ...flags })]);
    for (const f of ['GP5', 'GPX']) {
      const r = run(f === 'GP5' ? 'gpExportBytesGP5()' : 'gpExportBytes()');
      check(f + ' explicit tie destination', gpNotes(r.bytes, f)[1].isTieDestination, true);
    }
    const song = await w.exportStruchordFile();
    check('file preserves fields', song.sections[0].squares[0].notes, [
      note(0, 12, flags),
      note(1, 12, { tie: true, ...flags }),
    ]);
    check('export did not mutate model', run('sections[0].squares[0].notes'), [
      note(0, 12, flags),
      note(1, 12, { tie: true, ...flags }),
    ]);
    // Действительно MIDI noteOn/off, а не JSON-представление.
    const midi = require('midi-file').parseMidi(Uint8Array.from(run('midiExportBytes().bytes')));
    const events = midi.tracks.flat().filter((e) => e.type === 'noteOn' && e.velocity > 0);
    check('MIDI one attack for tie', events.length, 1);
    check('MIDI ghost PM velocity', events[0].velocity, 40);
    // Резервный список старых нот: сетки нет, поздний renderFinished безопасен.
    run(`(() => {
      openTabInsertEditor(sections[0].id, sections[0].squares[0].id);
      const e = tabInsertEditorState;
      e.gpBars = null;
      e.overlay.insertAdjacentHTML('beforeend', tabTechPalette());
      window.__fallbackBefore = JSON.stringify(e.draft);
    })()`);
    check('fallback has no technique targets', run('tabTechTargets(tabInsertEditorState)'), []);
    check(
      'fallback hides a late technique palette',
      run(`(() => {
      tabTechRefresh(tabInsertEditorState);
      return tabInsertEditorState.overlay.querySelector('.tab-tech').hidden;
    })()`),
      true,
    );
    check('fallback rejects technique commands', run("tabTechApply(tabInsertEditorState, 'tie')"), false);
    check(
      'fallback keeps original draft',
      run('JSON.stringify(tabInsertEditorState.draft) === __fallbackBefore'),
      true,
    );
    // 0.921 (B-137 волна 2, шаг 1): таб-нота звучит как щипок перебора своей
    // струны — громкость/яркость/панорама по струне, звон не короче переборного,
    // а приёмы (pm/staccato/dead/акцент/легато) поверх этой базы прежние.
    const pickOpts = (notes, domain, freqs, index = 0, total = 4, unit = 0.5) => run(
      `(() => {
        const ev = tabTechPerformance(__tech.notes, __tech.total)[__tech.index];
        const o = tabTechSoundOptions(ev, __tech.unit, __tech.freqs, 0, undefined, __tech.domain);
        if (!o) return null;
        const r = (v) => Math.round(v * 1e6) / 1e6;
        return { gain: r(o.gain), brightness: r(o.brightness), pan: r(o.pan), duration: r(o.duration), instrument: o.instrument || null, skipAttack: r(o.skipAttack || 0) };
      })()`,
      { notes, domain, freqs, index, total, unit },
    );
    const GTR_FREQS = [82.41, 110, 146.83, 196, 246.94, 329.63];
    const GTR_DOM = { instrument: 'guitar', strings: 6 };
    const UKE_DOM = { instrument: 'ukulele', strings: 4 };
    check('tab pick sound low string', pickOpts([note(0, 3)], GTR_DOM, GTR_FREQS),
      { gain: 0.24, brightness: 0.45, pan: -0.28, duration: 1.7, instrument: 'guitar', skipAttack: 0 });
    check('tab pick sound high string', pickOpts([note(0, 3, { string: 5 })], GTR_DOM, GTR_FREQS),
      { gain: 0.24, brightness: 0.95, pan: 0.28, duration: 1.7, instrument: 'guitar', skipAttack: 0 });
    check('tab pick sound ukulele top string', pickOpts([note(0, 3, { string: 3 })], UKE_DOM, GTR_FREQS),
      { gain: 0.24, brightness: 0.96, pan: 0.2, duration: 1.7, instrument: 'ukulele', skipAttack: 0 });
    check('tab pick sound pm stays short', pickOpts([note(0, 3, { string: 5, pm: true })], GTR_DOM, GTR_FREQS),
      { gain: 0.168, brightness: 0.475, pan: 0.28, duration: 0.175, instrument: 'guitar', skipAttack: 0 });
    check('tab pick sound staccato stays short', pickOpts([note(0, 3, { staccato: true })], GTR_DOM, GTR_FREQS),
      { gain: 0.24, brightness: 0.45, pan: -0.28, duration: 0.2, instrument: 'guitar', skipAttack: 0 });
    check('tab pick sound dead stays short', pickOpts([note(0, 3, { dead: true })], GTR_DOM, GTR_FREQS),
      { gain: 0.12, brightness: 0.95, pan: -0.28, duration: 0.07, instrument: 'guitar', skipAttack: 0 });
    check('tab pick sound heavy accent scales gain', pickOpts([note(0, 3, { accent: 2 })], GTR_DOM, GTR_FREQS),
      { gain: 0.384, brightness: 0.45, pan: -0.28, duration: 1.7, instrument: 'guitar', skipAttack: 0 });
    check('tab pick sound long written note keeps its length',
      pickOpts([note(0, 3, { dur: 8 })], GTR_DOM, GTR_FREQS, 0, 8),
      { gain: 0.24, brightness: 0.45, pan: -0.28, duration: 4, instrument: 'guitar', skipAttack: 0 });
    check('tab pick sound hammer destination is soft',
      pickOpts([note(0, 3, { string: 2, legato: true }), note(1, 5, { string: 2 })], GTR_DOM, GTR_FREQS, 1),
      { gain: 0.24, brightness: 0.65, pan: -0.056, duration: 1.7, instrument: 'guitar', skipAttack: 0.025 });
    // 0.922 (B-137 волна 2, шаг 2): приёмы у цифры в «только цифры»-стане —
    // связи h/p/лига в раскладке, знаки всех видов списка владельца в разметке
    // (cell/block/lenta), slur не рисуется, у обычных нот знаков нет.
    const techNotes = [
      note(0, 3, { string: 2, legato: true }),
      note(1, 5, { string: 2, legato: true }),
      note(2, 3, { string: 2 }),
      note(3, 3, { string: 2, tie: true }),
    ];
    check('digits tech links h/p/tie',
      run(`tabDigitsLayout(__tech, 4, '4/4', { strings: 6 }, { layout: 'cell', width: 260, height: 96 }).links.map((l) => l.kind)`, techNotes),
      ['h', 'p', 'tie']);
    check('digits tech slur is not linked',
      run(`tabDigitsLayout(__tech, 4, '4/4', { strings: 6 }, { layout: 'cell', width: 260, height: 96 }).links.map((l) => l.kind)`,
        [note(0, 3, { string: 2, slur: true }), note(1, 5, { string: 0 })]),
      []);
    const techMarkup = (notes, kind, width, height) => run(
      `tabDigitsSvgMarkup(tabDigitsLayout(__tech.notes, 6, '4/4', { strings: 6 }, { layout: __tech.kind, width: __tech.width, height: __tech.height }))`,
      { notes, kind, width, height },
    );
    const richNotes = [
      note(0, 3, { string: 0, accent: 2, pm: true }),
      note(0, 5, { string: 3, vibrato: 'slight' }),
      note(1, 7, { string: 1, harm: { type: 'natural' }, accent: 1 }),
      note(2, 5, { string: 5, bend: { type: 'bend', points: [[0, 0], [0.5, 2], [1, 0]] } }),
      note(2, 3, { string: 2, slide: 'in-below' }),
      note(3, 8, { string: 3, harm: { type: 'artificial', note: 'B4' }, slide: 'out-up' }),
      note(3, 2, { string: 4, slide: 'shift' }),
      note(4, 9, { string: 4 }),
      note(5, 4, { string: 5, pm: true }),
    ];
    for (const [kind, width, height] of [['cell', 340, 96], ['block', 440, 96], ['lenta', 440, 98]]) {
      const svg = techMarkup(richNotes, kind, width, height);
      check('digits tech marks in ' + kind,
        ['tab-digits-tech-text', 'tab-digits-pm-dot', 'tab-digits-tech-bend', 'tab-digits-tech-vibrato', 'tab-digits-tech-slide', '>2<', 'N.H.', 'A.H.', '>^<', '><']
          .every((s) => svg.includes(s)),
        true);
    }
    const hpSvg = techMarkup(techNotes, 'cell', 300, 96);
    check('digits tech h/p letters', hpSvg.includes('>h<') && hpSvg.includes('>p<'), true);
    const plainSvg = techMarkup([note(0, 3), note(1, 5, { string: 2 })], 'cell', 200, 96);
    check('digits plain notes have no tech marks',
      !plainSvg.includes('tab-digits-tech') && !plainSvg.includes('tab-digits-pm-dot'), true);
    // 0.923 (B-137 волна 2, шаг 3) + 0.1021 (ремонт B-137 п.3 по жалобе
    // владельца) + 0.1022 (Лента и связки): с 0.934 цифры рисует alphaTab,
    // старой разметки .tab-insert--digits в живом DOM нет, поэтому подсветка
    // красит цифры готовой alphaTab-картинки: в сетке — карточку редактора
    // (.section-card .tab-insert > .tab-thumb svg text), группы слева направо
    // = стартам звучащих нот (паузы и связные продолжения группу не занимают:
    // alphaTab лигу рисует ОДНОЙ цифрой — в фикстурах ниже глифов четыре,
    // а не пять); в Ленте — видимую ячейку по точкам _tabTimeline. Блок
    // красится как ячейка (0.932), снятие по длительности; остановка гасит
    // всё, смена события с исключением своей карточки (по узлу в сетке, по
    // ключу sec/square/ei в Ленте) — нет.
    {
      const hlNotes = [
        note(0, 3, { string: 2 }),
        note(0, 5, { string: 1 }),
        note(1, 7, { string: 2 }),
        note(2, 3, { string: 2 }),
        note(3, 3, { string: 2, tie: true }),
      ];
      const htmlSrc = fs.readFileSync(path.join(__dirname, '../../STRUCHORD.html'), 'utf8');
      check('highlight alphatab CSS rule exists',
        htmlSrc.includes('.tab-insert .tab-thumb svg text.is-sounding') && /fill:\s*var\(--color-accent\)/.test(htmlSrc), true);
      const hlState = () => run(`(() => {
        return [100, 140, 180].map((x) => {
          const els = document.querySelectorAll('.section-card .tab-insert[data-sec="77"] .tab-thumb svg text[x="' + x + '"]');
          return Array.from(els).some((el) => el.classList.contains('is-sounding'));
        });
      })()`, null);
      run(`(() => {
        const text = (x, label, y) => '<text x="' + x + '" y="' + y + '">' + label + '</text>';
        const mk = (sec, cls) => {
          const host = document.createElement('div');
          host.className = 'section-card';
          host.innerHTML = '<div class="tab-insert ' + cls + '" data-sec="' + sec + '" data-square="88" data-ei="0">'
            + '<div class="tab-insert-body"><div class="tab-thumb"><svg>'
            + text(100, 3, 10) + text(100, 5, 20) + text(140, 7, 10) + text(180, 3, 10)
            + '</svg></div></div></div>';
          document.body.appendChild(host);
        };
        mk(77, 'tab-insert--cell');
        mk(78, '');
        playbackState.isPlaying = true;
        const t0 = performance.now();
        window.__hlCtx = { get currentTime() { return 1000 + (performance.now() - t0) / 1000; }, outputLatency: 0, baseLatency: 0 };
        const perf = tabTechPerformance(__tech, 4);
        scheduleTabDigitHighlight(window.__hlCtx, { id: 77 }, { id: 88, type: 'chord' }, 0, true, perf, 0.25, window.__hlCtx.currentTime, __tech);
        scheduleTabDigitHighlight(window.__hlCtx, { id: 78 }, { id: 88, type: 'chord' }, 0, true, perf, 0.25, window.__hlCtx.currentTime, __tech);
      })()`, hlNotes);
      // Опрашиваем состояние до ожидаемой картины (окна по 250 мс): стенд
      // под нагрузкой может отставать, а порядок переходов важнее миллисекунд.
      const waitState = async (want) => {
        const deadline = Date.now() + 2500;
        while (Date.now() < deadline) {
          if (JSON.stringify(hlState()) === JSON.stringify(want)) return true;
          await new Promise((r) => setTimeout(r, 25));
        }
        return JSON.stringify(hlState()) === JSON.stringify(want);
      };
      check('highlight chord group on', await waitState([true, false, false]), true);
      check('highlight block card highlights too',
        run(`!!document.querySelector('.section-card .tab-insert[data-sec="78"] .tab-thumb svg text.is-sounding')`, null), true);
      check('highlight next note on, chord off', await waitState([false, true, false]), true);
      check('highlight tie first segment on merged digit', await waitState([false, false, true]), true);
      // 0.1022: второй сегмент лиги остаётся на той же единственной цифре
      // alphaTab (прежняя нумерация красила несуществующую пятую группу).
      check('highlight tie second segment stays on merged digit', await waitState([false, false, true]), true);
      check('highlight off after duration', await waitState([false, false, false]), true);
      // 0.1021: смена события не гасит цифры своей карточки, остановка — гасит.
      run(`(() => {
        const el = document.querySelector('.section-card .tab-insert[data-sec="77"] .tab-thumb svg text[x="100"]');
        if (el) el.classList.add('is-sounding');
        clearActiveHighlight(document.querySelector('.section-card .tab-insert[data-sec="77"]'));
      })()`, null);
      check('highlight survives event-change clear of its own card',
        run(`!!document.querySelector('.section-card .tab-insert[data-sec="77"] .tab-thumb svg text[x="100"].is-sounding')`, null), true);
      run(`(() => { clearActiveHighlight(); playbackState.isPlaying = false; })()`, null);
      check('highlight cleared by stop clearActiveHighlight',
        run(`!document.querySelector('.tab-thumb svg text.is-sounding')`, null), true);
      // Пауза в начале: группу занимает первая цифра, а не старт ноты.
      run(`(() => {
        const host = document.createElement('div');
        host.className = 'section-card';
        host.innerHTML = '<div class="tab-insert tab-insert--cell" data-sec="79" data-square="88" data-ei="0">'
          + '<div class="tab-insert-body"><div class="tab-thumb"><svg><text x="100" y="10">7</text></svg></div></div></div>';
        document.body.appendChild(host);
        playbackState.isPlaying = true;
        const pNotes = [{ start: 0, dur: 1, string: 2, fret: 0, pause: true }, { start: 1, dur: 1, string: 2, fret: 7 }];
        const perf = tabTechPerformance(pNotes, 4);
        scheduleTabDigitHighlight(window.__hlCtx, { id: 79 }, { id: 88, type: 'chord' }, 0, true, perf, 0.25, window.__hlCtx.currentTime, pNotes);
      })()`, null);
      const waitPause = async () => {
        const deadline = Date.now() + 2500;
        while (Date.now() < deadline) {
          if (run(`!!document.querySelector('.section-card .tab-insert[data-sec="79"] .tab-thumb svg text.is-sounding')`, null)) return true;
          await new Promise((r) => setTimeout(r, 25));
        }
        return false;
      };
      check('highlight after leading pause uses first digit group', await waitPause(), true);
      run(`(() => { clearActiveHighlight(); playbackState.isPlaying = false; })()`, null);
      // 0.1022: связка в середине таба. Глифов три (3, 7, 5): лига 7→7 рисует
      // одну цифру 7. Вторая половина лиги обязана остаться на цифре 7
      // (гейт по времени отличает от прежней нумерации, красивший цифру 5
      // раньше времени и терявший её саму), а нота после лиги — на своей.
      run(`(() => {
        const host = document.createElement('div');
        host.id = '__hl81';
        host.className = 'section-card';
        host.innerHTML = '<div class="tab-insert tab-insert--cell" data-sec="81" data-square="88" data-ei="0">'
          + '<div class="tab-insert-body"><div class="tab-thumb"><svg>'
          + '<text x="100" y="10">3</text><text x="140" y="10">7</text><text x="180" y="10">5</text>'
          + '</svg></div></div></div>';
        document.body.appendChild(host);
        playbackState.isPlaying = true;
        window.__tieT0 = performance.now();
        const tNotes = [
          { start: 0, dur: 1, string: 2, fret: 3 },
          { start: 1, dur: 1, string: 2, fret: 7 },
          { start: 2, dur: 1, string: 2, fret: 7, tie: true },
          { start: 3, dur: 1, string: 1, fret: 5 },
        ];
        const perf = tabTechPerformance(tNotes, 4);
        scheduleTabDigitHighlight(window.__hlCtx, { id: 81 }, { id: 88, type: 'chord' }, 0, true, perf, 0.25, window.__hlCtx.currentTime, tNotes);
      })()`, null);
      const tieState = () => run(`(() => {
        return [100, 140, 180].map((x) => {
          const els = document.querySelectorAll('.section-card .tab-insert[data-sec="81"] .tab-thumb svg text[x="' + x + '"]');
          return Array.from(els).some((el) => el.classList.contains('is-sounding'));
        });
      })()`, null);
      const waitTie = async (minMs, want) => {
        const deadline = Date.now() + 3000;
        while (Date.now() < deadline) {
          const past = run(`performance.now() - window.__tieT0`, null) >= minMs;
          if (past && JSON.stringify(tieState()) === JSON.stringify(want)) return true;
          await new Promise((r) => setTimeout(r, 25));
        }
        return false;
      };
      check('highlight tie-middle first note', await waitTie(0, [true, false, false]), true);
      check('highlight tie-middle tie first half on merged digit', await waitTie(300, [false, true, false]), true);
      check('highlight tie-middle tie second half stays on merged digit', await waitTie(560, [false, true, false]), true);
      check('highlight tie-middle note after tie on own digit', await waitTie(820, [false, false, true]), true);
      check('highlight tie-middle off after duration', await waitTie(1080, [false, false, false]), true);
      run(`(() => { clearActiveHighlight(); playbackState.isPlaying = false; const h = document.getElementById('__hl81'); if (h) h.remove(); })()`, null);
      // 0.1022: Лента. Видимая (активная) ячейка получает краску по точкам
      // временной сетки _tabTimeline: центры цифр из среза (viewBox.x=76)
      // сравниваются с точками полосы; неактивная ячейка с тем же ключом
      // краску не получает, а смена события с её карточкой-исключением
      // (ключ sec/square/ei совпал) звучащую группу не гасит.
      run(`(() => {
        const svg = '<svg viewBox="76 0 260 100">'
          + '<text x="24" y="10">3</text><text x="24" y="20">5</text>'
          + '<text x="64" y="10">7</text><text x="104" y="10">3</text></svg>';
        const mkCell = (active, withSvg) => {
          const cell = document.createElement('div');
          cell.className = 'tl-cell tl-cell--tab' + (active ? ' tl-active' : '');
          cell.innerHTML = '<div class="tab-insert tab-insert--lenta" data-sec="80" data-square="88" data-ei="0">'
            + '<div class="tab-insert-body">' + (withSvg ? '<div class="tab-thumb">' + svg + '</div>' : '<span>Нет нот</span>') + '</div></div>';
          document.body.appendChild(cell);
          return cell;
        };
        window.__tlIdle = mkCell(false, false);
        const act = mkCell(true, true);
        act._tabTimeline = {
          viewBox: { x: 76, y: 0, w: 260, h: 100 },
          bars: [{ start: 0, end: 4, x0: 76, x1: 336 }],
          points: [
            { start: 0, x: 103 }, { start: 1, x: 143 }, { start: 2, x: 183 },
            { start: 3, x: 263 }, { start: 4, x: 323 },
          ],
          visualBeats: 4, beatOffset: 0, natural: true, strip: true,
        };
        window.__tlActive = act;
        timelineMode = true;
        playbackState.isPlaying = true;
        window.__tlT0 = performance.now();
        const perf = tabTechPerformance(__tech, 4);
        scheduleTabDigitHighlight(window.__hlCtx, { id: 80 }, { id: 88, type: 'tab' }, 0, false, perf, 0.25, window.__hlCtx.currentTime, __tech);
      })()`, hlNotes);
      const tlState = () => run(`(() => {
        return [24, 64, 104].map((x) => {
          const els = window.__tlActive.querySelectorAll('.tab-thumb svg text[x="' + x + '"]');
          return Array.from(els).some((el) => el.classList.contains('is-sounding'));
        });
      })()`, null);
      const waitTl = async (minMs, want) => {
        const deadline = Date.now() + 3000;
        while (Date.now() < deadline) {
          const past = run(`performance.now() - window.__tlT0`, null) >= minMs;
          if (past && JSON.stringify(tlState()) === JSON.stringify(want)) return true;
          await new Promise((r) => setTimeout(r, 25));
        }
        return false;
      };
      check('highlight timeline chord group on active cell', await waitTl(0, [true, false, false]), true);
      check('highlight timeline paints only active cell',
        run(`!window.__tlIdle.querySelector('text.is-sounding')`, null), true);
      check('highlight timeline next note by timeline points', await waitTl(300, [false, true, false]), true);
      check('highlight timeline tie stays on merged digit', await waitTl(560, [false, false, true]), true);
      check('highlight timeline tie second segment same digit', await waitTl(820, [false, false, true]), true);
      check('highlight timeline off after duration', await waitTl(1080, [false, false, false]), true);
      // Исключение по ключу: карточка неактивной ячейки (другой узел, тот же
      // sec/square/ei) не гасит краску активной ячейки; полный сброс — гасит.
      run(`(() => {
        const el = window.__tlActive.querySelector('.tab-thumb svg text[x="24"]');
        if (el) el.classList.add('is-sounding');
        clearActiveHighlight(window.__tlIdle.querySelector('.tab-insert'));
      })()`, null);
      check('highlight timeline survives event-change clear by cell key',
        run(`!!window.__tlActive.querySelector('.tab-thumb svg text[x="24"].is-sounding')`, null), true);
      run(`(() => {
        clearActiveHighlight();
        timelineMode = false;
        playbackState.isPlaying = false;
        window.__tlIdle.remove();
        window.__tlActive.remove();
      })()`, null);
      check('highlight timeline cleared by stop clearActiveHighlight',
        run(`!document.querySelector('.tl-cell text.is-sounding')`, null), true);
    }
    // 0.924 (B-137 п.8): новый голос той же струны гасит прежний голос той
    // же струны и дорожки; чужие дорожки/струны и отзвучавшие хвосты не тронуты.
    {
      const htmlSrcP8 = fs.readFileSync(path.join(__dirname, '../../STRUCHORD.html'), 'utf8');
      check('p8 strum/pick/tab tag stringKey',
        htmlSrcP8.split("stringKey: (isUke ? 'ukulele' : 'guitar') + ':' + stringIndex").length === 4
        && htmlSrcP8.includes("stringKey: (domain && domain.instrument ? domain.instrument : 'guitar') + ':' + n.string"), true);
      const res = run(`(() => {
        const mk = (o) => Object.assign({
          env: { gain: { calls: [], cancelScheduledValues(t) { this.calls.push(['cancel', t]); }, setValueAtTime(vv, t) { this.calls.push(['set', vv, t]); }, exponentialRampToValueAtTime(vv, t) { this.calls.push(['ramp', vv, t]); } } },
          src: { stops: [], stop(t) { this.stops.push(t); } },
          startTime: 0, attackEnd: 0.006, peakGain: 0.22, floorGain: 0.0006, decayEnd: 10,
          trackId: 't1', stringKey: 'guitar:2', isStrum: true,
        }, o || {});
        const saved = ringingVoices.slice();
        const a = mk({});
        const b = mk({ trackId: 't2' });
        const c = mk({ stringKey: 'guitar:5' });
        const d = mk({ decayEnd: 0.5 });
        const e = mk({ decayEnd: 1.0, attackEnd: 0 });
        ringingVoices.length = 0;
        ringingVoices.push(a, b, c, d, e);
        dampRingingVoicesAt({}, 1, 0.04, 't1', false, 'guitar:2');
        const out = [a, b, c, d, e].map((v) => ({ calls: v.env.gain.calls.length, stops: v.src.stops.length, decayEnd: v.decayEnd }));
        ringingVoices.length = 0;
        saved.forEach((v) => ringingVoices.push(v));
        return out;
      })()`, null);
      check('p8 replace damps only same string+track voice',
        res[0].calls === 3 && res[0].stops === 1 && Math.abs(res[0].decayEnd - 1.04) < 1e-9, true);
      check('p8 other track untouched', res[1].calls === 0 && res[1].stops === 0, true);
      check('p8 other string untouched', res[2].calls === 0 && res[2].stops === 0, true);
      check('p8 decayed voices untouched', res[3].calls === 0 && res[4].calls === 0, true);
    }
    console.log(`${checks} PASS / 0 FAIL`);
  } finally {
    dom.window.close();
  }
})().catch((e) => {
  console.error(e.stack);
  process.exitCode = 1;
});
