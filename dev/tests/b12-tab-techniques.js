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
    // 0.1023 (B-137 п.3, решение владельца): подсветку звучащих цифр убрать
    // полностью — вместо неё в таб-карточках сетки курсор как в Ленте:
    // плавная черта с подсветкой такта по точкам временной сетки карточки
    // (центры групп цифр готовой alphaTab-картинки, спаренные со стартами
    // звучащих нот; паузы и связные продолжения точку не занимают, лига —
    // одна цифра; центры — по экранным прямоугольникам, полоса — по
    // настоящим тактовым чертам). В режиме Ленты курсор редактора не появляется.
    {
      const htmlSrc = fs.readFileSync(path.join(__dirname, '../../STRUCHORD.html'), 'utf8');
      check('tab digit highlight function removed',
        run(`typeof scheduleTabDigitHighlight`, null), 'undefined');
      check('tab digit highlight CSS removed',
        !htmlSrc.includes('text.is-sounding') && !htmlSrc.includes('digit.is-sounding'), true);
      const curNotes = [
        note(0, 3, { string: 2 }),
        note(0, 5, { string: 1 }),
        note(1, 7, { string: 2 }),
        note(2, 3, { string: 2 }),
        note(3, 3, { string: 2, tie: true }),
      ];
      run(`(() => {
        const text = (x, label, y) => '<text x="' + x + '" y="' + y + '">' + label + '</text>';
        const host = document.createElement('div');
        host.id = '__cur77';
        host.className = 'section-card';
        host.innerHTML = '<div class="tab-insert tab-insert--cell" data-sec="77" data-square="88" data-ei="0">'
          + '<div class="tab-insert-body"><div class="tab-thumb"><svg viewBox="0 0 300 100">'
          + text(100, 3, 10) + text(100, 5, 20) + text(140, 7, 10) + text(180, 3, 10)
          + '</svg></div></div></div>';
        document.body.appendChild(host);
        playbackState.isPlaying = true;
        window.__curT0 = performance.now();
        const t0 = performance.now();
        window.__curCtx = { get currentTime() { return 1000 + (performance.now() - t0) / 1000; }, outputLatency: 0, baseLatency: 0 };
        const perf = tabTechPerformance(__tech, 4);
        scheduleEditorTabCursor(window.__curCtx, { id: 77 }, { id: 88, type: 'chord' }, 0, perf, 0.25, window.__curCtx.currentTime, __tech, 4);
      })()`, curNotes);
      const curState = () => run(`(() => {
        const card = document.querySelector('.section-card .tab-insert[data-sec="77"]');
        const cursor = card && card.querySelector('.tab-editor-cursor');
        const bar = card && card.querySelector('.tab-editor-bar-highlight');
        return {
          exists: !!cursor,
          op: cursor ? cursor.style.opacity : '',
          left: cursor ? parseFloat(cursor.style.left) || 0 : 0,
          barOp: bar ? bar.style.opacity : '',
        };
      })()`, null);
      const waitCur = async (pred, minMs = 0) => {
        const deadline = Date.now() + 3000;
        while (Date.now() < deadline) {
          const past = run(`performance.now() - window.__curT0`, null) >= minMs;
          const st = curState();
          if (past && pred(st)) return st;
          await new Promise((r) => setTimeout(r, 25));
        }
        return curState();
      };
      const first = await waitCur((s) => s.exists && s.op === '1');
      check('editor tab cursor appears on cell card', first.op, '1');
      check('editor tab cursor bar highlight on', first.barOp, '1');
      check('no digit sounding classes while cursor plays',
        run(`!document.querySelector('text.is-sounding')`, null), true);
      const later = await waitCur((s) => s.op === '1' && s.left > first.left, 650);
      check('editor tab cursor moves over time', later.left > first.left, true);
      // Остановка гасит курсор.
      run(`(() => { playbackState.isPlaying = false; clearActiveHighlight(); clearEditorTabCursorState(); })()`, null);
      check('editor tab cursor hidden after stop',
        run(`(() => {
          const c = document.querySelector('.section-card .tab-insert[data-sec="77"] .tab-editor-cursor');
          return !c || c.style.opacity === '0';
        })()`, null), true);
      // Связка в середине: точки сетки по стартам 0,1,3 + конечная точка такта
      // (связная нота свою точку не занимает — на картинке её цифры нет).
      run(`(() => {
        const host = document.createElement('div');
        host.id = '__cur81';
        host.className = 'section-card';
        host.innerHTML = '<div class="tab-insert tab-insert--cell" data-sec="81" data-square="88" data-ei="0">'
          + '<div class="tab-insert-body"><div class="tab-thumb"><svg viewBox="0 0 300 100">'
          + '<text x="100" y="10">3</text><text x="140" y="10">7</text><text x="180" y="10">5</text>'
          + '</svg></div></div></div>';
        document.body.appendChild(host);
        const card81 = host.querySelector('.tab-insert');
        card81._tabEditorBars = [{ start: 0, frac: 0.125 }, { start: 2, frac: 0.5 }, { start: 4, frac: 1 }];
        const svg81 = card81.querySelector('.tab-thumb svg');
        svg81.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 100, right: 300, bottom: 100 });
        card81.querySelectorAll('text').forEach((el) => {
          const x = parseFloat(el.getAttribute('x'));
          el.getBoundingClientRect = () => ({ left: x - 5, top: 0, width: 10, height: 10, right: x + 5, bottom: 10 });
        });
        playbackState.isPlaying = true;
        const tNotes = [
          { start: 0, dur: 1, string: 2, fret: 3 },
          { start: 1, dur: 1, string: 2, fret: 7 },
          { start: 2, dur: 1, string: 2, fret: 7, tie: true },
          { start: 3, dur: 1, string: 1, fret: 5 },
        ];
        const perf = tabTechPerformance(tNotes, 4);
        scheduleEditorTabCursor(window.__curCtx, { id: 81 }, { id: 88, type: 'chord' }, 0, perf, 0.25, window.__curCtx.currentTime, tNotes, 4);
      })()`, null);
      const tieMeta = await (async () => {
        const deadline = Date.now() + 3000;
        while (Date.now() < deadline) {
          const meta = run(`(() => {
            const card = document.querySelector('.section-card .tab-insert[data-sec="81"]');
            if (!card || !card._tabTimeline || !card._tabTimeline.points) return null;
            return {
              starts: card._tabTimeline.points.map((p) => p.start),
              xs: card._tabTimeline.points.map((p) => Math.round(p.x)),
              bars: card._tabTimeline.bars,
            };
          })()`, null);
          if (meta && meta.starts.length >= 4) return meta;
          await new Promise((r) => setTimeout(r, 25));
        }
        return null;
      })();
      check('editor cursor timeline points skip tie destination', tieMeta && tieMeta.starts, [0, 1, 3, 4]);
      check('editor cursor points from screen rects', tieMeta && tieMeta.xs, [100, 140, 180, 200]);
      check('editor cursor bars follow real barlines', tieMeta && tieMeta.bars,
        [{ start: 0, end: 2, x0: 37.5, x1: 150 }, { start: 2, end: 4, x0: 150, x1: 300 }]);
      run(`(() => { playbackState.isPlaying = false; clearActiveHighlight(); clearEditorTabCursorState(); })()`, null);
      // 0.1025: цепочка связок через тактовую черту печатается последней
      // нотой-назначением в скобках — «(7)» на черте такта. Скобочная
      // группа — якорь сетки, а не старт звучания: без этого курсор
      // уходил в равномерный ход и расходился с цифрами («Зима»).
      run(`(() => {
        const host = document.createElement('div');
        host.id = '__cur83';
        host.className = 'section-card';
        host.innerHTML = '<div class="tab-insert tab-insert--cell" data-sec="83" data-square="88" data-ei="0">'
          + '<div class="tab-insert-body"><div class="tab-thumb"><svg viewBox="0 0 400 100">'
          + '<text x="50" y="10">3</text><text x="90" y="10">5</text><text x="130" y="10">7</text>'
          + '<text x="210" y="10">(7)</text>'
          + '<text x="250" y="10">5</text><text x="290" y="10">3</text><text x="330" y="10">8</text>'
          + '</svg></div></div></div>';
        document.body.appendChild(host);
        const card82 = host.querySelector('.tab-insert');
        card82._tabEditorBars = [{ start: 0, frac: 0 }, { start: 4, frac: 0.5 }, { start: 8, frac: 1 }];
        const svg82 = card82.querySelector('.tab-thumb svg');
        svg82.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 100, right: 400, bottom: 100 });
        card82.querySelectorAll('text').forEach((el) => {
          const x = parseFloat(el.getAttribute('x'));
          el.getBoundingClientRect = () => ({ left: x - 5, top: 0, width: 10, height: 10, right: x + 5, bottom: 10 });
        });
        playbackState.isPlaying = true;
        const cNotes = [
          { start: 0, dur: 1, string: 2, fret: 3 },
          { start: 1, dur: 1, string: 1, fret: 5 },
          { start: 2, dur: 1, string: 2, fret: 7 },
          { start: 3, dur: 1, string: 2, fret: 7, tie: true },
          { start: 4, dur: 1, string: 2, fret: 7, tie: true },
          { start: 5, dur: 1, string: 1, fret: 5 },
          { start: 6, dur: 1, string: 2, fret: 3 },
          { start: 7, dur: 1, string: 3, fret: 8 },
        ];
        const cPerf = tabTechPerformance(cNotes, 8);
        scheduleEditorTabCursor(window.__curCtx, { id: 83 }, { id: 88, type: 'chord' }, 0, cPerf, 0.25, window.__curCtx.currentTime, cNotes, 8);
      })()`, null);
      const chainMeta = await (async () => {
        const deadline = Date.now() + 3000;
        while (Date.now() < deadline) {
          const meta = run(`(() => {
            const card = document.querySelector('.section-card .tab-insert[data-sec="83"]');
            if (!card || !card._tabTimeline || !card._tabTimeline.points) return null;
            return {
              starts: card._tabTimeline.points.map((p) => p.start),
              xs: card._tabTimeline.points.map((p) => Math.round(p.x)),
            };
          })()`, null);
          if (meta && meta.starts.length >= 8) return meta;
          await new Promise((r) => setTimeout(r, 25));
        }
        return null;
      })();
      check('editor cursor tie-chain paren anchor points', chainMeta && chainMeta.starts, [0, 1, 2, 4, 5, 6, 7, 8]);
      check('editor cursor tie-chain points sit on digits', chainMeta && chainMeta.xs, [50, 90, 130, 210, 250, 290, 330, 370]);
      run(`(() => { playbackState.isPlaying = false; clearActiveHighlight(); clearEditorTabCursorState(); const h = document.getElementById('__cur83'); if (h) h.remove(); })()`, null);
      // 0.1026: курсор редактора планирует scheduleTabEventEditorCursor
      // (позиционно, как бегунок Ленты) — прямой вызов ставит курсор на
      // карточку; звуковой путь playTabNotesAt курсор больше не планирует.
      run(`(() => {
        const host = document.createElement('div');
        host.id = '__cur84';
        host.className = 'section-card';
        host.innerHTML = '<div class="tab-insert tab-insert--cell" data-sec="84" data-square="89" data-ei="0">'
          + '<div class="tab-insert-body"><div class="tab-thumb"><svg viewBox="0 0 300 100">'
          + '<text x="80" y="10">3</text><text x="140" y="10">5</text><text x="200" y="10">7</text>'
          + '</svg></div></div></div>';
        document.body.appendChild(host);
        const card84 = host.querySelector('.tab-insert');
        const svg84 = card84.querySelector('.tab-thumb svg');
        svg84.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 100, right: 300, bottom: 100 });
        card84.querySelectorAll('text').forEach((el) => {
          const x = parseFloat(el.getAttribute('x'));
          el.getBoundingClientRect = () => ({ left: x - 5, top: 0, width: 10, height: 10, right: x + 5, bottom: 10 });
        });
        playbackState.isPlaying = true;
        const sq84 = { id: 89, type: 'tab', beats: 4, notes: [
          { start: 0, dur: 1, string: 2, fret: 3 },
          { start: 1, dur: 1, string: 1, fret: 5 },
          { start: 2, dur: 1, string: 2, fret: 7 },
        ] };
        scheduleTabEventEditorCursor(window.__curCtx, sq84, window.__curCtx.currentTime + 0.05, 240, '4/4', { id: 84 }, null, 0);
      })()`, null);
      const helperCursor = await (async () => {
        const deadline = Date.now() + 3000;
        while (Date.now() < deadline) {
          const op = run(`(() => {
            const c = document.querySelector('.section-card .tab-insert[data-sec="84"] .tab-editor-cursor');
            return c ? c.style.opacity : '';
          })()`, null);
          if (op === '1') return op;
          await new Promise((r) => setTimeout(r, 25));
        }
        return '';
      })();
      check('editor cursor scheduled by positional helper', helperCursor, '1');
      run(`(() => { playbackState.isPlaying = false; clearActiveHighlight(); clearEditorTabCursorState(); const h = document.getElementById('__cur84'); if (h) h.remove(); })()`, null);
      // 0.1027: паузы в сетке — якоря по глифам пауз печати (как точки
      // Ленты): при паузе в начале курсор едет от глифа паузы к первой
      // цифре, а не стоит на цифре.
      run(`(() => {
        const host = document.createElement('div');
        host.id = '__cur85';
        host.className = 'section-card';
        host.innerHTML = '<div class="tab-insert tab-insert--cell" data-sec="85" data-square="90" data-ei="0">'
          + '<div class="tab-insert-body"><div class="tab-thumb"><svg viewBox="0 0 400 100">'
          + '<text x="90" y="10">\uE4E5</text><text x="200" y="10">3</text><text x="240" y="10">5</text>'
          + '<text x="300" y="10">\uE4E5</text><text x="340" y="10">7</text><text x="380" y="10">2</text>'
          + '</svg></div></div></div>';
        document.body.appendChild(host);
        const card85 = host.querySelector('.tab-insert');
        card85._tabEditorBars = [{ start: 0, frac: 0.05 }, { start: 4, frac: 0.5 }, { start: 8, frac: 1 }];
        const svg85 = card85.querySelector('.tab-thumb svg');
        svg85.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 100, right: 400, bottom: 100 });
        card85.querySelectorAll('text').forEach((el) => {
          const x = parseFloat(el.getAttribute('x'));
          el.getBoundingClientRect = () => ({ left: x - 5, top: 0, width: 10, height: 10, right: x + 5, bottom: 10 });
        });
        playbackState.isPlaying = true;
        const pNotes = [
          { start: 0, dur: 2, pause: true },
          { start: 2, dur: 1, string: 2, fret: 3 },
          { start: 3, dur: 1, string: 1, fret: 5 },
          { start: 4, dur: 2, pause: true },
          { start: 6, dur: 1, string: 2, fret: 7 },
          { start: 7, dur: 1, string: 3, fret: 2 },
        ];
        const pPerf = tabTechPerformance(pNotes, 8);
        scheduleEditorTabCursor(window.__curCtx, { id: 85 }, { id: 90, type: 'tab' }, 0, pPerf, 0.25, window.__curCtx.currentTime, pNotes, 8);
      })()`, null);
      const pauseMeta = await (async () => {
        const deadline = Date.now() + 3000;
        while (Date.now() < deadline) {
          const meta = run(`(() => {
            const card = document.querySelector('.section-card .tab-insert[data-sec="85"]');
            if (!card || !card._tabTimeline || !card._tabTimeline.points) return null;
            return {
              starts: card._tabTimeline.points.map((p) => p.start),
              xs: card._tabTimeline.points.map((p) => Math.round(p.x)),
            };
          })()`, null);
          if (meta && meta.starts.length >= 7) return meta;
          await new Promise((r) => setTimeout(r, 25));
        }
        return null;
      })();
      check('editor cursor pause anchors from rest glyphs', pauseMeta && pauseMeta.starts, [0, 2, 3, 4, 6, 7, 8]);
      check('editor cursor pause points sit on glyphs and digits', pauseMeta && pauseMeta.xs, [90, 200, 240, 300, 340, 380, 400]);
      run(`(() => { playbackState.isPlaying = false; clearActiveHighlight(); clearEditorTabCursorState(); const h = document.getElementById('__cur85'); if (h) h.remove(); })()`, null);
      // preserveAspectRatio="none" (зум сетки): геометрия курсора — независимые
      // шкалы по осям без meet-сдвига; meet-ветка Ленты не меняется.
      run(`(() => {
        const cell = document.createElement('div');
        cell.id = '__geoPar';
        cell._tabTimeline = {
          viewBox: { x: 76, y: 0, w: 260, h: 131 },
          bars: [{ start: 0, end: 2, x0: 76, x1: 336 }],
          points: [{ start: 0, x: 76 }, { start: 2, x: 336 }],
          visualBeats: 2, beatOffset: 0, natural: false, strip: false,
        };
        cell.innerHTML = '<div class="tab-thumb"><svg viewBox="76 0 260 131" preserveAspectRatio="none"></svg></div>';
        document.body.appendChild(cell);
        const svg = cell.querySelector('svg');
        cell.getBoundingClientRect = () => ({ left: 10, top: 0, width: 232, height: 100, right: 242, bottom: 100 });
        svg.getBoundingClientRect = () => ({ left: 20, top: 5, width: 260, height: 90, right: 280, bottom: 95 });
        window.__geoCell = cell;
      })()`, null);
      check('geometry PAR none maps without meet offset',
        run(`(() => {
          const g = tabTimelineGeometry(window.__geoCell);
          return !!(g && g.points[0].x === 10 && g.points[1].x === 270 && g.bars[0].left === 10 && g.bars[0].right === 270);
        })()`, null), true);
      check('geometry meet keeps centered offset',
        run(`(() => {
          const svg = window.__geoCell.querySelector('svg');
          svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
          const g = tabTimelineGeometry(window.__geoCell);
          return !!(g && g.points[0].x > 40);
        })()`, null), true);
      run(`(() => { window.__geoCell.remove(); })()`, null);
      // Режим Ленты: курсор редактора не создаётся (там свой бегунок).
      run(`(() => {
        const host = document.createElement('div');
        host.id = '__cur82';
        host.className = 'section-card';
        host.innerHTML = '<div class="tab-insert tab-insert--cell" data-sec="82" data-square="88" data-ei="0">'
          + '<div class="tab-insert-body"><div class="tab-thumb"><svg viewBox="0 0 300 100"><text x="100" y="10">7</text></svg></div></div></div>';
        document.body.appendChild(host);
        timelineMode = true;
        playbackState.isPlaying = true;
        const n82 = [{ start: 0, dur: 1, string: 2, fret: 7 }];
        const perf = tabTechPerformance(n82, 4);
        scheduleEditorTabCursor(window.__curCtx, { id: 82 }, { id: 88, type: 'chord' }, 0, perf, 0.25, window.__curCtx.currentTime, n82, 4);
      })()`, null);
      await new Promise((r) => setTimeout(r, 400));
      check('editor cursor not created in timeline mode',
        run(`!document.querySelector('.section-card .tab-insert[data-sec="82"] .tab-editor-cursor')`, null), true);
      run(`(() => {
        timelineMode = false;
        playbackState.isPlaying = false;
        clearActiveHighlight();
        clearEditorTabCursorState();
        ['__cur77', '__cur81', '__cur82'].forEach((id) => { const h = document.getElementById(id); if (h) h.remove(); });
      })()`, null);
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
    // 0.1028: повторный щипок перебора бьётся в полную силу (repeatSoft —
    // только для боев), а шаг X паттерна глушит только стра́м-голоса —
    // щипки перебора и табы звенят сквозь «чанк», как на стыке ячеек B-130
    // и в превью паттерна. Раньше каждый повтор струны на плотном переборе
    // давал провал («микропауза и заново нота»), а X душила все голоса.
    {
      const htmlSrc1028 = fs.readFileSync(path.join(__dirname, '../../STRUCHORD.html'), 'utf8');
      check('1028 repeatSoft only for strums',
        htmlSrc1028.includes("if (opts.isStrum && opts.stringKey && typeof computeEnvValueAt === 'function')"), true);
      check('1028 pattern X damps strums only',
        htmlSrc1028.includes('dampRingingVoicesAt(ctx, t, 0.035, undefined, true);'), true);
      const res = run(`(() => {
        const mk = (o) => Object.assign({
          env: { gain: { calls: [], cancelScheduledValues(t) { this.calls.push(['cancel', t]); }, setValueAtTime(vv, t) { this.calls.push(['set', vv, t]); }, exponentialRampToValueAtTime(vv, t) { this.calls.push(['ramp', vv, t]); } } },
          src: { stops: [], stop(t) { this.stops.push(t); } },
          startTime: 0, attackEnd: 0.006, peakGain: 0.22, floorGain: 0.0006, decayEnd: 10,
          trackId: 't1', stringKey: 'guitar:2', isStrum: false,
        }, o || {});
        const saved = ringingVoices.slice();
        const pick = mk({});
        const strum = mk({ isStrum: true, stringKey: 'guitar:4' });
        ringingVoices.length = 0;
        ringingVoices.push(pick, strum);
        dampRingingVoicesAt({}, 1, 0.035, undefined, true);
        const out = { pickCalls: pick.env.gain.calls.length, strumCalls: strum.env.gain.calls.length };
        ringingVoices.length = 0;
        saved.forEach((v) => ringingVoices.push(v));
        return out;
      })()`, null);
      check('1028 X spares pick voices', res.pickCalls === 0, true);
      check('1028 X damps strum voices', res.strumCalls === 3, true);
    }
    // 0.1029: гашение восстанавливает прежнюю кривую рампой к истинному
    // voiceEnvValueAt-значению (cancel сносил decay-рампу — громкость
    // висела на пике до startAt и скачком падала), в атаке/fadeIn — линейной
    // рампой; повторное гашение идёт по рампе первого. Релиз в pluckString —
    // та же схема (исходная проверка ниже; живой рендер — в
    // b12-damp-curve-offline.js).
    {
      const htmlSrc1029 = fs.readFileSync(path.join(__dirname, '../../STRUCHORD.html'), 'utf8');
      check('1029 release reconstructs curve',
        htmlSrc1029.includes('env.gain.exponentialRampToValueAtTime(Math.max(cut, 0.0004), releaseAt);'), true);
      const res = run(`(() => {
        const mkGain = () => ({ calls: [], cancelScheduledValues(t) { this.calls.push(['cancel', t]); }, setValueAtTime(vv, t) { this.calls.push(['set', vv, t]); }, exponentialRampToValueAtTime(vv, t) { this.calls.push(['ramp', vv, t]); }, linearRampToValueAtTime(vv, t) { this.calls.push(['lin', vv, t]); } });
        const mk = (o) => Object.assign({ env: { gain: mkGain() }, src: { stops: [], stop(t) { this.stops.push(t); } }, startTime: 0, attackEnd: 0.006, peakGain: 0.22, floorGain: 0.0006, decayEnd: 10, envDecayEnd: 10, trackId: 't1', stringKey: 'guitar:2', isStrum: false }, o || {});
        const saved = ringingVoices.slice();
        const plain = mk({});
        const expectedPlain = voiceEnvValueAt(plain, 1);
        const fade = mk({ stringKey: 'guitar:3', fadeInEnd: 2.0 });
        const expectedFade = voiceEnvValueAt(fade, 1);
        const atk = mk({ stringKey: 'guitar:4', startTime: 5, attackEnd: 5.006 });
        const expectedAtk = voiceEnvValueAt(atk, 5.003);
        ringingVoices.length = 0;
        ringingVoices.push(plain, fade, atk);
        dampRingingVoicesAt({}, 1, 0.04, 't1', false, 'guitar:2');
        const plainCalls = plain.env.gain.calls.map((c) => c.slice());
        const expectedSecond = voiceEnvValueAt(plain, 1.02);
        const naturalSecond = computeEnvValueAt(mk({}), 1.02);
        dampRingingVoicesAt({}, 1.02, 0.04, 't1', false, 'guitar:2');
        const plainCalls2 = plain.env.gain.calls.map((c) => c.slice());
        dampRingingVoicesAt({}, 1, 0.04, 't1', false, 'guitar:3');
        const fadeCalls = fade.env.gain.calls.map((c) => c.slice());
        dampRingingVoicesAt({}, 5.003, 0.04, 't1', false, 'guitar:4');
        const atkCalls = atk.env.gain.calls.map((c) => c.slice());
        ringingVoices.length = 0;
        saved.forEach((v) => ringingVoices.push(v));
        return { plainCalls, plainCalls2, fadeCalls, atkCalls, expectedPlain, expectedSecond, naturalSecond, expectedFade, expectedAtk };
      })()`, null);
      check('1029 damp: exp ramp to true value, no peak-hold step',
        res.plainCalls[0][0] === 'cancel' && res.plainCalls[1][0] === 'ramp'
        && Math.abs(res.plainCalls[1][1] - res.expectedPlain) < 1e-9 && res.plainCalls[1][2] === 1
        && res.plainCalls.every((c) => c[0] !== 'set') && res.expectedPlain < 0.22 * 0.6, true);
      check('1029 re-damp follows first damp curve',
        res.plainCalls2.length === 6 && res.plainCalls2[4][0] === 'ramp'
        && Math.abs(res.plainCalls2[4][1] - res.expectedSecond) < 1e-9
        && res.expectedSecond < res.naturalSecond * 0.5, true);
      check('1029 fadeIn damp uses linear ramp',
        res.fadeCalls[1][0] === 'lin' && Math.abs(res.fadeCalls[1][1] - res.expectedFade) < 1e-9 && Math.abs(res.expectedFade - 0.11) < 1e-9, true);
      check('1029 attack-phase damp uses linear ramp',
        res.atkCalls[1][0] === 'lin' && Math.abs(res.atkCalls[1][1] - res.expectedAtk) < 1e-9, true);
    }
    console.log(`${checks} PASS / 0 FAIL`);
  } finally {
    dom.window.close();
  }
})().catch((e) => {
  console.error(e.stack);
  process.exitCode = 1;
});
